// DRESS REHEARSAL ONLY — NOT PUBLIC EVIDENCE.
// Local HTTP nodes with the real chain IDs, test doubles at the official proxy/system addresses and a SIMULATED
// Reactive relay (Cron ticks + callbacks + observation delivery), so that deploy.mjs, ops.mjs, the testnet runtime
// and campaign-public.mjs run unchanged. Use with FUSE_STATE_TAG=rehearsal and a throwaway FUSE_SECRETS_DIR.
import ganache from "ganache";
import fs from "node:fs";
import {
  JsonRpcProvider,
  Wallet,
  Contract,
  ContractFactory,
  parseEther,
  AbiCoder,
  zeroPadValue,
  id as keccakId,
} from "ethers";
import { compile } from "../compile.mjs";
import { NETWORKS } from "../../lib/config.mjs";

compile();
const art = (n) => JSON.parse(fs.readFileSync(`artifacts/${n}.json`, "utf8"));
const dir = process.env.FUSE_SECRETS_DIR;
if (!dir || dir.includes(".config/fuse-testnet"))
  throw Error("Use a throwaway FUSE_SECRETS_DIR for the rehearsal");
const tag = process.env.FUSE_STATE_TAG;
if (!tag || tag === "testnet") throw Error("Set FUSE_STATE_TAG=rehearsal");
fs.mkdirSync(dir, { recursive: true });
const owner = Wallet.createRandom(),
  user = Wallet.createRandom();
fs.writeFileSync(`${dir}/owner.env`, `OWNER_KEY=${owner.privateKey}\n`, {
  mode: 0o600,
});
fs.writeFileSync(
  `${dir}/blackout-user.env`,
  `BLACKOUT_USER_KEY=${user.privateKey}\n`,
  { mode: 0o600 },
);
const firstPort = Number(process.env.REHEARSAL_FIRST_PORT || 28545);
const ports = {
  unichain: firstPort,
  base: firstPort + 1,
  lasna: firstPort + 2,
};
const n = {};
for (const key of Object.keys(ports)) {
  const server = ganache.server({
    logging: { quiet: true },
    chain: { chainId: NETWORKS[key].chainId, hardfork: "shanghai" },
    wallet: { totalAccounts: 1, defaultBalance: 1000 },
  });
  await server.listen(ports[key], "127.0.0.1");
  const provider = new JsonRpcProvider(
    `http://127.0.0.1:${ports[key]}`,
    NETWORKS[key].chainId,
    { staticNetwork: true, cacheTimeout: -1 },
  );
  const funder = await provider.getSigner(0);
  for (const a of [owner.address, user.address])
    await (
      await funder.sendTransaction({ to: a, value: parseEther("20") })
    ).wait();
  n[key] = { provider, funder };
}
for (const key of ["unichain", "base"]) {
  const tpl = await new ContractFactory(
    art("LocalProxy").abi,
    art("LocalProxy").evm.bytecode.object,
    n[key].funder,
  ).deploy();
  await tpl.waitForDeployment();
  await n[key].provider.send("evm_setAccountCode", [
    NETWORKS[key].proxy,
    await n[key].provider.getCode(await tpl.getAddress()),
  ]);
  n[key].proxy = new Contract(
    NETWORKS[key].proxy,
    art("LocalProxy").abi,
    n[key].funder,
  );
}
await n.lasna.provider.send("evm_setAccountCode", [
  NETWORKS.lasna.system,
  "0x" + art("LocalSystem").evm.deployedBytecode.object,
]);
const system = new Contract(
  NETWORKS.lasna.system,
  art("LocalSystem").abi,
  n.lasna.funder,
);
console.log(
  `REHEARSAL up. BASE_RPC=http://127.0.0.1:${ports.base} UNICHAIN_RPC=http://127.0.0.1:${ports.unichain} LASNA_RPC=http://127.0.0.1:${ports.lasna}`,
);

const OBS = keccakId("Observation(bytes32,uint64,uint64,uint64,int256,uint8)");
const CRON_SRC = "0x0000000000000000000000000000000000fffFfF";
let cursor = 0,
  relaying = false;
const manifest = `data/blackout-${tag}-manifest.json`;
const inject = (payload, coord) =>
  payload.slice(0, 10) + zeroPadValue(coord, 32).slice(2) + payload.slice(74);
async function forwardRequests(receipt, coord) {
  for (const l of receipt.logs) {
    let p;
    try {
      p = system.interface.parseLog(l);
    } catch {}
    if (p?.name !== "Requested") continue;
    const dest =
      Number(p.args.chainId) === NETWORKS.base.chainId ? "base" : "unichain";
    await (
      await n[dest].proxy.forward(
        p.args.recipient,
        inject(p.args.payload, coord),
        { gasLimit: 2_000_000 },
      )
    )
      .wait()
      .catch((e) => console.error("callback failed", dest, e.shortMessage));
  }
}
setInterval(
  async () => {
    if (relaying) return;
    relaying = true;
    try {
      for (const k of Object.keys(n)) await n[k].provider.send("evm_mine", []);
      if (!fs.existsSync(manifest)) return;
      const m = JSON.parse(fs.readFileSync(manifest, "utf8"));
      if (!m.configured) return;
      const coord = m.lasna.coordinator;
      const cronTopic =
        m.params.cron === "10"
          ? "0x04463f7c1651e6b9774d7f85c85bb94654e3c46ca79b0c16fb16d4183307b687"
          : "0xb49937fb8970e19fd46d48f7e3fb00d659deac0347f79cd7cb542f0fc1503c70";
      const tick = [
        NETWORKS.lasna.chainId,
        CRON_SRC,
        BigInt(cronTopic),
        0n,
        0n,
        0n,
        AbiCoder.defaultAbiCoder().encode(["uint256"], [0]),
        0,
        0,
        0,
        0,
        0,
      ];
      await forwardRequests(
        await (
          await system.deliver(coord, tick, { gasLimit: 3_000_000 })
        ).wait(),
        coord,
      );
      const head = await n.unichain.provider.getBlockNumber();
      const logs = await n.unichain.provider.getLogs({
        address: m.unichain.source,
        fromBlock: cursor,
        toBlock: head,
        topics: [OBS],
      });
      cursor = head + 1;
      for (const l of logs) {
        const blk = await n.unichain.provider.getBlock(l.blockNumber);
        const rec = [
          NETWORKS.unichain.chainId,
          m.unichain.source,
          ...[0, 1, 2, 3].map((i) => BigInt(l.topics[i] || 0)),
          l.data,
          l.blockNumber,
          0,
          BigInt(blk.hash),
          BigInt(l.transactionHash),
          l.index,
        ];
        await forwardRequests(
          await (
            await system.deliver(coord, rec, { gasLimit: 3_000_000 })
          ).wait(),
          coord,
        );
      }
    } catch (e) {
      console.error("relay error", e.shortMessage || e.message);
    } finally {
      relaying = false;
    }
  },
  Number(process.env.REHEARSAL_CRON_MS || 3000),
);
