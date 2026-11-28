// DRESS REHEARSAL ONLY — NOT PUBLIC EVIDENCE.
// Starts three local Ganache HTTP nodes with the real chain IDs, installs test doubles at the official
// callback-proxy and system-contract addresses, and runs a SIMULATED Reactive relay. This lets
// deploy.mjs, admin.mjs, the testnet adapter and public-loop.mjs run unchanged before funds exist.
//   FUSE_SECRETS_DIR=<throwaway dir> node scripts/rehearsal.mjs
import ganache from "ganache";
import fs from "node:fs";
import { JsonRpcProvider, Wallet, Contract, ContractFactory, parseEther, id as keccakId } from "ethers";
import { compile } from "./compile.mjs";
import { NETWORKS } from "../lib/config.mjs";

compile();
const art = (n) => JSON.parse(fs.readFileSync(`artifacts/${n}.json`));
const ports = { base: 18545, unichain: 18546, lasna: 18547 };
const dir = process.env.FUSE_SECRETS_DIR;
if (!dir || dir.includes(".config/fuse-testnet")) throw Error("Use a throwaway FUSE_SECRETS_DIR for the rehearsal");
fs.mkdirSync(dir, { recursive: true });
const owner = Wallet.createRandom(), agent = Wallet.createRandom(), relayer = Wallet.createRandom();
fs.writeFileSync(`${dir}/owner.env`, `OWNER_KEY=${owner.privateKey}\n`, { mode: 0o600 });
fs.writeFileSync(`${dir}/service.env`, `SESSION_KEY=${agent.privateKey}\nRELAYER_KEY=${relayer.privateKey}\n`, { mode: 0o600 });
fs.writeFileSync(`${dir}/addresses.env`, `AGENT_ADDRESS=${agent.address}\nRELAYER_ADDRESS=${relayer.address}\n`);
const nodes = {};
for (const key of Object.keys(ports)) {
  const server = ganache.server({ logging: { quiet: true }, chain: { chainId: NETWORKS[key].chainId, hardfork: "shanghai" }, wallet: { totalAccounts: 2, defaultBalance: 1000 }, miner: { blockTime: key === "base" ? 0 : 0 } });
  await server.listen(ports[key]);
  const provider = new JsonRpcProvider(`http://127.0.0.1:${ports[key]}`, NETWORKS[key].chainId, { staticNetwork: true });
  const funder = await provider.getSigner(0);
  for (const a of [owner.address, relayer.address]) await (await funder.sendTransaction({ to: a, value: parseEther("10") })).wait();
  nodes[key] = { provider, funder };
}
// Test doubles at the official addresses.
for (const key of ["base", "unichain"]) {
  const tpl = await new ContractFactory(art("LocalProxy").abi, art("LocalProxy").evm.bytecode.object, nodes[key].funder).deploy();
  await tpl.waitForDeployment();
  const code = await nodes[key].provider.getCode(await tpl.getAddress());
  await nodes[key].provider.send("evm_setAccountCode", [NETWORKS[key].proxy, code]);
  nodes[key].proxy = new Contract(NETWORKS[key].proxy, art("LocalProxy").abi, nodes[key].funder);
}
await nodes.lasna.provider.send("evm_setAccountCode", [NETWORKS.lasna.system, "0x" + art("LocalSystem").evm.deployedBytecode.object]);
const system = new Contract(NETWORKS.lasna.system, art("LocalSystem").abi, nodes.lasna.funder);
console.log(`REHEARSAL nodes up. BASE_RPC=http://127.0.0.1:${ports.base} UNICHAIN_RPC=http://127.0.0.1:${ports.unichain} LASNA_RPC=http://127.0.0.1:${ports.lasna}`);
console.log(`AGENT_ADDRESS=${agent.address} RELAYER_ADDRESS=${relayer.address}`);

// SIMULATED Reactive relay: watches SecurityIncident on both vaults, calls react() through the system double,
// then forwards the requested callbacks through the proxy doubles (injecting the coordinator address).
const INCIDENT = keccakId("SecurityIncident(bytes32,bytes32,uint256,uint8)");
const seen = new Set();
const cursors = { base: 0, unichain: 0 };
const vaultIface = new ContractFactory(art("FuseVault").abi, "0x").interface;
setInterval(async () => {
  try {
    if (!fs.existsSync("data/rehearsal-manifest.json")) return;
    const m = JSON.parse(fs.readFileSync("data/rehearsal-manifest.json", "utf8"));
    if (!m.configured) return;
    for (const key of ["base", "unichain"]) {
      const p = nodes[key].provider;
      const head = await p.getBlockNumber();
      const logs = await p.getLogs({ address: m.networks[key].vault, fromBlock: cursors[key], toBlock: head, topics: [INCIDENT] });
      cursors[key] = head + 1;
      for (const l of logs) {
        const k = l.transactionHash + l.index;
        if (seen.has(k)) continue;
        seen.add(k);
        const blk = await p.getBlock(l.blockNumber);
        await new Promise((r) => setTimeout(r, 700)); // emulate propagation delay
        const rec = [NETWORKS[key].chainId, m.networks[key].vault, ...[0, 1, 2, 3].map((i) => BigInt(l.topics[i] || 0)), l.data, l.blockNumber, 0, BigInt(blk.hash), BigInt(l.transactionHash), l.index];
        const r = await (await system.deliver(m.coordinator, rec)).wait();
        for (const lg of r.logs) {
          let ev;
          try {
            ev = system.interface.parseLog(lg);
          } catch {}
          if (ev?.name !== "Requested") continue;
          const dest = Number(ev.args.chainId) === NETWORKS.base.chainId ? "base" : "unichain";
          const d = vaultIface.decodeFunctionData("revoke", ev.args.payload);
          const payload = vaultIface.encodeFunctionData("revoke", [m.coordinator, d[1], d[2]]);
          await (await nodes[dest].proxy.forward(ev.args.recipient, payload)).wait();
        }
      }
    }
  } catch (err) {
    console.error("relay error", err.shortMessage || err.message);
  }
}, 500);
