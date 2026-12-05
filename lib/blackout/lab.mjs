// BLACKOUT LOCAL LAB — three in-memory Ganache EVMs with the real chain IDs.
// Contracts really execute. The Reactive transport (system contract, Cron, callback proxies) is SIMULATED here,
// step by step, so that faults can be injected deterministically (drop, delay, duplicate, replay, time travel).
import ganache from "ganache";
import { BrowserProvider, Contract, ContractFactory, Interface, id as keccakId, parseEther, AbiCoder } from "ethers";
import fs from "node:fs";
import { compile } from "../../scripts/compile.mjs";

export const CHAINS = { unichain: 1301, base: 84532, lasna: 5318007 };
export const SYSTEM = "0x8888888888888888888888888888888888888888";
export const CRON_SOURCE = "0x0000000000000000000000000000000000fffFfF";
export const CRON10 = "0x04463f7c1651e6b9774d7f85c85bb94654e3c46ca79b0c16fb16d4183307b687"; // docs: Cron10
export const DEP_ID = keccakId("demo:collateral-price:v1");
export const OP_BORROW = keccakId("BORROW");
export const OP_WITHDRAW = keccakId("WITHDRAW");
export const OBS_TOPIC = keccakId("Observation(bytes32,uint64,uint64,uint64,int256,uint8)");
export const DEFAULTS = { ttl: 120, maxFutureSkew: 30, recoveryK: 3, recoverySpacing: 20, freshnessMaxAge: 120, probeEvery: 1, ltvBps: 5000, price: 2000_00000000n };

export const readArtifact = (n) => fs.readFileSync(`artifacts/${n}.json`, "utf8");
const art = (n) => JSON.parse(readArtifact(n));
async function deploy(name, signer, args = [], value = 0n) {
  const a = art(name);
  const c = await new ContractFactory(a.abi, a.evm.bytecode.object, signer).deploy(...args, { value });
  await c.waitForDeployment();
  return c;
}

export async function boot(opts = {}) {
  const cfg = { ...DEFAULTS, ...opts };
  if (opts.compile !== false) compile();
  const net = {};
  for (const [key, chainId] of Object.entries(CHAINS)) {
    const rpc = ganache.provider({ logging: { quiet: true }, chain: { chainId, hardfork: "shanghai" }, wallet: { totalAccounts: 4, defaultBalance: 1000 } });
    // cacheTimeout -1: ethers otherwise re-serves an identical request (e.g. a refused estimateGas) for 250 ms.
    const provider = new BrowserProvider(rpc, undefined, { cacheTimeout: -1 });
    provider.pollingInterval = 20;
    // Ganache estimates gas against the current second; a write of block.timestamp mined one second later costs more.
    // Add a margin so lab transactions never fail with out-of-gas for that reason.
    const estimate = provider.estimateGas.bind(provider);
    provider.estimateGas = async (tx) => ((await estimate(tx)) * 13n) / 10n + 30000n;
    net[key] = { key, chainId, rpc, provider, owner: await provider.getSigner(0), user: await provider.getSigner(1), other: await provider.getSigner(2) };
  }
  const L = net.lasna, U = net.unichain, B = net.base;
  await L.rpc.request({ method: "evm_setAccountCode", params: [SYSTEM, "0x" + art("LocalSystem").evm.deployedBytecode.object] });
  const system = new Contract(SYSTEM, art("LocalSystem").abi, L.owner);
  const coordinator = await deploy("BlackoutCoordinator", L.owner);
  const coordAddr = await coordinator.getAddress();
  // Unichain: dependency + probe
  U.proxy = await deploy("LocalProxy", U.owner);
  const dependency = await deploy("DemoDependency", U.owner, [cfg.price]);
  const source = await deploy("ObservationSource", U.owner, [await U.proxy.getAddress(), coordAddr, await dependency.getAddress(), DEP_ID]);
  // Base: tokens, gates, pools
  B.proxy = await deploy("LocalProxy", B.owner);
  const proxyB = await B.proxy.getAddress();
  const collateral = await deploy("BlackoutToken", B.owner, ["Test Collateral", "tCOL"]);
  const debt = await deploy("BlackoutToken", B.owner, ["Test Dollar", "tUSD"]);
  const registry = await deploy("LeaseRegistry", B.owner, [proxyB, coordAddr]);
  const freshness = await deploy("FreshnessGate", B.owner, [proxyB, coordAddr, cfg.freshnessMaxAge]);
  const naive = await deploy("NaiveGate", B.owner, [proxyB, coordAddr]);
  const pools = {};
  for (const [name, gate] of [["blackout", registry], ["freshness", freshness], ["naive", naive]]) {
    pools[name] = await deploy("LendingPool", B.owner, [await gate.getAddress(), await collateral.getAddress(), await debt.getAddress(), cfg.ltvBps]);
    await (await debt.transfer(await pools[name].getAddress(), parseEther("100000"))).wait();
  }
  await (await registry.registerApp(await pools.blackout.getAddress(), DEP_ID, [OP_BORROW, OP_WITHDRAW], cfg.ttl, cfg.maxFutureSkew, cfg.recoveryK, cfg.recoverySpacing)).wait();
  await (await coordinator.configure(CHAINS.unichain, await source.getAddress(), CHAINS.base, [await registry.getAddress(), await freshness.getAddress(), await naive.getAddress()], CRON10, cfg.probeEvery)).wait();
  // user funds
  for (const p of Object.values(pools)) {
    await (await collateral.transfer(await B.user.getAddress(), parseEther("1000"))).wait();
    await (await collateral.connect(B.user).approve(await p.getAddress(), parseEther("1000000"))).wait();
    await (await debt.connect(B.user).approve(await p.getAddress(), parseEther("1000000"))).wait();
  }
  await (await debt.transfer(await B.user.getAddress(), parseEther("1000"))).wait();
  const lab = { cfg, net, system, coordinator, dependency, source, registry, freshness, naive, pools, collateral, debt, timeline: [], queue: { probe: [], renew: [] } };
  lab.log = (kind, data) => lab.timeline.push({ t: new Date().toISOString(), kind, ...data });
  return lab;
}

export async function chainTime(c) {
  const b = await c.rpc.request({ method: "eth_getBlockByNumber", params: ["latest", false] });
  return parseInt(b.timestamp, 16);
}

// Advances ALL chains by `seconds` (they share wall time in reality) and mines a block on each.
export async function advance(lab, seconds) {
  for (const c of Object.values(lab.net)) {
    await c.rpc.request({ method: "evm_increaseTime", params: [seconds] });
    await c.rpc.request({ method: "evm_mine", params: [] });
  }
}

function record(chainId, address, log, receipt) {
  return [chainId, address, ...[0, 1, 2, 3].map((i) => BigInt(log.topics[i] || 0)), log.data, receipt.blockNumber, 0, BigInt(receipt.blockHash), BigInt(receipt.hash), log.index ?? log.logIndex];
}

function requests(lab, receipt) {
  const out = [];
  for (const l of receipt.logs) {
    let p;
    try {
      p = lab.system.interface.parseLog(l);
    } catch {}
    if (p?.name === "Requested") out.push({ chainId: Number(p.args.chainId), recipient: p.args.recipient, payload: p.args.payload });
  }
  return out;
}

// The real network delivers callbacks with the fixed gas limit the coordinator requested (PROBE_GAS / RENEW_GAS in
// BlackoutCoordinator.sol), not an estimate. Estimating here made the lab flaky: Ganache mines with wall-clock time,
// so a time-dependent branch (e.g. lease lapsed -> recovery starts) could flip between estimation and mining and run
// out of gas. The extra 100k covers the local proxy's own overhead.
export const PROXY_GAS = { probe: 300_000, renew: 700_000 };

// SIMULATED Cron tick: the system contract delivers a Cron event to the coordinator; probe callbacks are queued.
export async function cronTick(lab) {
  const L = lab.net.lasna;
  const rec = [CHAINS.lasna, CRON_SOURCE, BigInt(CRON10), 0n, 0n, 0n, AbiCoder.defaultAbiCoder().encode(["uint256"], [0]), 0, 0, 0, 0, 0];
  const r = await (await lab.system.deliver(await lab.coordinator.getAddress(), rec)).wait();
  const reqs = requests(lab, r);
  lab.queue.probe.push(...reqs);
  lab.log("cron", { tx: r.hash, probeRequests: reqs.length });
  return reqs.length;
}

// SIMULATED proxy delivery of queued probe callbacks to Unichain; resulting observations are returned (not yet relayed).
export async function deliverProbes(lab) {
  const U = lab.net.unichain;
  const observations = [];
  while (lab.queue.probe.length) {
    lab.queue.probe.shift();
    const payload = lab.source.interface.encodeFunctionData("observe", [await lab.coordinator.getAddress()]);
    const r = await (await U.proxy.forward(await lab.source.getAddress(), payload, { gasLimit: PROXY_GAS.probe })).wait();
    for (const l of r.logs) {
      let p;
      try {
        p = lab.source.interface.parseLog(l);
      } catch {}
      if (p?.name === "Observation") {
        const obs = { seq: Number(p.args.seq), observedAt: Number(p.args.observedAt), sourceUpdatedAt: Number(p.args.sourceUpdatedAt), value: p.args.value, status: Number(p.args.status), record: record(CHAINS.unichain, await lab.source.getAddress(), l, r), tx: r.hash };
        observations.push(obs);
        lab.log("observation", { seq: obs.seq, sourceUpdatedAt: obs.sourceUpdatedAt, status: obs.status, tx: r.hash });
      } else if (p?.name === "ProbeSkipped") lab.log("probe-skipped", { tx: r.hash });
    }
  }
  return observations;
}

// SIMULATED: the system contract delivers an observation log to the coordinator; renew callbacks are queued.
export async function relayObservation(lab, obs) {
  const r = await (await lab.system.deliver(await lab.coordinator.getAddress(), obs.record)).wait();
  const reqs = requests(lab, r);
  lab.queue.renew.push(...reqs.map((q) => ({ ...q, seq: obs.seq })));
  lab.log("reactive", { seq: obs.seq, renewRequests: reqs.length, tx: r.hash });
  return reqs.length;
}

// SIMULATED proxy delivery of queued renew callbacks to Base (the proxy injects the coordinator address).
export async function deliverRenewals(lab, { only } = {}) {
  const B = lab.net.base;
  const coord = await lab.coordinator.getAddress();
  const iface = lab.registry.interface;
  const delivered = [];
  const keep = [];
  for (const q of lab.queue.renew) {
    if (only && !only(q)) {
      keep.push(q);
      continue;
    }
    const d = iface.decodeFunctionData("renew", q.payload);
    const payload = iface.encodeFunctionData("renew", [coord, ...d.slice(1)]);
    const r = await (await B.proxy.forward(q.recipient, payload, { gasLimit: PROXY_GAS.renew })).wait();
    delivered.push({ ...q, tx: r.hash, receipt: r });
  }
  lab.queue.renew = keep;
  lab.log("callbacks", { delivered: delivered.length });
  return delivered;
}

// One full simulated loop: Cron -> probe -> observation -> Reactive -> renew callbacks.
export async function loop(lab) {
  await cronTick(lab);
  const obs = await deliverProbes(lab);
  for (const o of obs) await relayObservation(lab, o);
  await deliverRenewals(lab);
  return obs;
}

export function registryEvents(lab, receipt) {
  const out = [];
  for (const l of receipt.logs) {
    try {
      const p = lab.registry.interface.parseLog(l);
      if (p) out.push({ name: p.name, args: p.args });
    } catch {}
  }
  return out;
}

export async function gateStatus(lab) {
  const out = {};
  for (const [name, pool] of Object.entries(lab.pools)) {
    const gate = name === "blackout" ? lab.registry : lab[name];
    const [ok, value, reason] = name === "blackout" ? await lab.registry.statusOf(await pool.getAddress(), OP_BORROW) : await gate.check(OP_BORROW);
    out[name] = { ok, value, reason: Number(reason) };
  }
  return out;
}

export async function close(lab) {
  for (const c of Object.values(lab.net)) {
    c.provider.destroy();
    await c.rpc.disconnect();
  }
}
