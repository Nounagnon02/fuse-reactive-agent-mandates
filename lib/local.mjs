// LOCAL LAB: three in-memory Ganache EVMs. Contracts really execute; the Reactive transport
// (system contract + callback proxy) is SIMULATED by LocalSystem/LocalProxy and the "Relay" action.
// In this lab one process holds the owner (admin), session and relayer keys; the public mode does not.
import ganache from "ganache";
import {
  BrowserProvider,
  Wallet,
  ContractFactory,
  Contract,
  parseUnits,
  randomBytes,
  hexlify,
  isAddress,
  ZeroAddress,
} from "ethers";
import fs from "node:fs";
import { compile } from "../scripts/compile.mjs";
import { readSession, signIntent, parseAmount, REASONS } from "./protocol.mjs";
import { vaultView, pendingSinceFor } from "./view.mjs";

const SYSTEM = "0x8888888888888888888888888888888888888888";
export const NAMES = { 84532: "Base Sepolia", 1301: "Unichain Sepolia", 5318007: "Reactive Lasna" };
const artifact = (n) => JSON.parse(fs.readFileSync("artifacts/" + n + ".json"));
async function deploy(n, signer, args = []) {
  const a = artifact(n);
  const c = await new ContractFactory(a.abi, a.evm.bytecode.object, signer).deploy(...args);
  await c.waitForDeployment();
  return c;
}

export async function boot({ compileContracts = true } = {}) {
  if (compileContracts) compile();
  const chains = [];
  for (const chainId of [84532, 1301, 5318007]) {
    const rpc = ganache.provider({
      logging: { quiet: true },
      chain: { chainId, hardfork: "shanghai" },
      wallet: { totalAccounts: 6 },
    });
    const provider = new BrowserProvider(rpc);
    provider.pollingInterval = 50;
    const keys = Object.values(rpc.getInitialAccounts());
    chains.push({
      chainId,
      name: NAMES[chainId],
      rpc,
      provider,
      owner: await provider.getSigner(0),
      agentKey: keys[1].secretKey,
      recipient: new Wallet(keys[2].secretKey).address,
      relayer: await provider.getSigner(3),
    });
  }
  const reactive = chains[2];
  await reactive.rpc.request({
    method: "evm_setAccountCode",
    params: [SYSTEM, "0x" + artifact("LocalSystem").evm.deployedBytecode.object],
  });
  const system = new Contract(SYSTEM, artifact("LocalSystem").abi, reactive.owner);
  const coord = await deploy("FuseCoordinator", reactive.owner);
  for (const c of chains.slice(0, 2)) {
    c.proxy = await deploy("LocalProxy", c.owner);
    c.token = await deploy("TestToken", c.owner);
    c.altToken = await deploy("TestToken", c.owner);
    c.vault = await deploy("FuseVault", c.owner, [
      await c.owner.getAddress(),
      await c.proxy.getAddress(),
      await coord.getAddress(),
    ]);
    await (await c.token.transfer(await c.vault.getAddress(), parseUnits("10000", 6))).wait();
    await (await c.altToken.transfer(await c.vault.getAddress(), parseUnits("10000", 6))).wait();
    await (await coord.configure(c.chainId, await c.vault.getAddress())).wait();
  }
  await (await coord.lock()).wait();
  const e = {
    mode: "local",
    features: { adminInApp: true, compromiseTest: true, relaySimulated: true },
    chains: chains.slice(0, 2),
    reactive,
    coord,
    system,
    agent: new Wallet(chains[0].agentKey),
    events: [],
    pending: [],
    incidents: [],
    sid: null,
  };
  e.relayerFor = (c) => c.relayer;
  e.recipientFor = (c) => c.recipient;
  e.otherToken = (c) => c.altToken.getAddress();
  e.log = (type, chainId, receipt, message, extra = {}) =>
    e.events.push({
      time: new Date().toISOString(),
      type,
      chainId,
      hash: receipt?.hash || "",
      block: receipt?.blockNumber ?? null,
      message,
      sid: extra.sid ?? e.sid,
      ...extra,
    });
  e.record = (c, res, meta = {}) => {
    for (const ev of res.events) {
      const reason = ev.args?.reason !== undefined ? REASONS[Number(ev.args.reason)] : undefined;
      e.log(ev.name, c.chainId, res.receipt, ev.name, { reason, ...meta });
      if (ev.name === "SecurityIncident") {
        const raw = res.receipt.logs.find((l) => (l.index ?? l.logIndex) === ev.index);
        e.incidents.push({ sid: e.sid, chainId: c.chainId, incidentId: ev.args.incidentId, observedAt: Date.now(), hash: res.receipt.hash });
        e.pending.push({ sid: e.sid, c, log: raw, receipt: res.receipt, incidentId: ev.args.incidentId });
      }
    }
  };
  await reset(e);
  return e;
}

export function validatePolicy(e, input = {}) {
  const quotas = input.quotas ?? ["60", "40"];
  const maximum = input.maximum ?? "20";
  const hours = input.hours ?? 24;
  const recipients = input.recipients ?? e.chains.map((c) => c.recipient);
  if (
    !Array.isArray(quotas) ||
    quotas.length !== 2 ||
    !quotas.every((q) => parseAmount(q) !== null) ||
    parseAmount(maximum) === null ||
    quotas.some((q) => parseAmount(q) < parseAmount(maximum))
  )
    throw Error("Positive quotas required; the per-payment cap must not exceed any quota.");
  if (!Number.isInteger(hours) || hours < 1 || hours > 168) throw Error("Duration must be 1 to 168 hours.");
  if (
    !Array.isArray(recipients) ||
    recipients.length !== 2 ||
    recipients.some((r) => !isAddress(r) || r.toLowerCase() === ZeroAddress)
  )
    throw Error("Two valid beneficiary addresses are required.");
  return { quotas, maximum, hours, recipients };
}

export async function emergency(e, note = "Manual stop by the owner") {
  if (!e.sid) throw Error("No session to stop");
  for (const c of e.chains) {
    const s = await readSession(c, e.sid);
    if (s.exists && !s.revoked) {
      const receipt = await (await c.vault.emergencyRevoke(e.sid)).wait();
      e.log("SessionRevoked", c.chainId, receipt, note, { reason: "owner-stop" });
    }
  }
}

export async function reset(e, input = {}) {
  const policy = validatePolicy(e, input);
  if (e.sid) await emergency(e, "Previous mandate closed before replacement");
  e.sid = hexlify(randomBytes(32));
  const now = Number((await e.chains[0].provider.getBlock("latest")).timestamp);
  const expiry = now + policy.hours * 3600;
  for (const [i, c] of e.chains.entries()) {
    const receipt = await (
      await c.vault.createSession(
        e.sid,
        e.agent.address,
        await c.token.getAddress(),
        [policy.recipients[i]],
        parseUnits(policy.quotas[i], 6),
        parseUnits(policy.maximum, 6),
        expiry,
      )
    ).wait();
    c.recipient = policy.recipients[i];
    e.log("SessionCreated", c.chainId, receipt, "Mandate created");
  }
  return e.sid;
}

// TEST HELPER: raw signature without pre-check (used by contract tests only).
export async function rawSigned(e, { chain = 0, amount = "1", recipient, token, nonce, deadline, sid = e.sid } = {}) {
  const c = e.chains[chain];
  const s = await readSession(c, sid);
  const signed = await signIntent(c, e.agent, sid, s, {
    recipient: recipient ?? c.recipient,
    units: parseUnits(amount, 6),
    token,
    nonce,
    deadline,
  });
  return { c, ...signed };
}

// SIMULATED Reactive transport: delivers queued incidents to the coordinator, then its callbacks.
export async function relay(e) {
  const queue = [...e.pending];
  for (const item of queue) {
    const { c, log, receipt } = item;
    const record = [
      c.chainId,
      await c.vault.getAddress(),
      ...Array.from({ length: 4 }, (_, i) => BigInt(log.topics[i] || 0)),
      log.data,
      receipt.blockNumber,
      0,
      BigInt(receipt.blockHash),
      BigInt(receipt.hash),
      log.index ?? log.logIndex,
    ];
    if (!item.callbacks) {
      const r = await (await e.system.deliver(await e.coord.getAddress(), record)).wait();
      e.log("ReactiveExecuted", 5318007, r, "Coordinator executed (local EVM, simulated transport)", { sid: item.sid, simulated: true });
      item.callbacks = [];
      for (const l of r.logs) {
        let p;
        try {
          p = e.system.interface.parseLog(l);
        } catch {}
        if (p?.name === "Requested") item.callbacks.push(p.args);
      }
    }
    while (item.callbacks.length) {
      const p = item.callbacks[0];
      const dest = e.chains.find((x) => x.chainId === Number(p.chainId));
      const decoded = dest.vault.interface.decodeFunctionData("revoke", p.payload);
      const payload = dest.vault.interface.encodeFunctionData("revoke", [
        await e.coord.getAddress(),
        decoded[1],
        decoded[2],
      ]);
      const cb = await (await dest.proxy.forward(p.recipient, payload)).wait();
      e.log("CallbackDelivered", dest.chainId, cb, "Revocation callback delivered (simulated proxy)", { sid: item.sid, simulated: true });
      item.callbacks.shift();
    }
    e.pending.splice(e.pending.indexOf(item), 1);
  }
  return queue.length;
}

export async function state(e) {
  const vaults = await Promise.all(
    e.chains.map(async (c) => {
      const s = await readSession(c, e.sid);
      const now = Number((await c.provider.getBlock("latest")).timestamp);
      return vaultView({
        name: c.name,
        network: "local",
        chainId: c.chainId,
        address: await c.vault.getAddress(),
        recipient: c.recipient,
        s,
        held: await c.token.balanceOf(await c.vault.getAddress()),
        now,
        pendingSince: pendingSinceFor(c.chainId, e.incidents, e.sid),
      });
    }),
  );
  return {
    mode: "local",
    features: e.features,
    owner: await e.chains[0].owner.getAddress(),
    sessionId: e.sid,
    agentAddress: e.agent.address,
    vaults,
    pending: e.pending.map((p) => ({ sid: p.sid, chainId: p.c.chainId, incidentId: p.incidentId, currentSession: p.sid === e.sid })),
    events: e.events,
  };
}

export async function close(e) {
  for (const c of [...e.chains, e.reactive]) {
    c.provider.destroy();
    await c.rpc.disconnect();
  }
}
