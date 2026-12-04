// BLACKOUT deployment on Unichain Sepolia (source), Reactive Lasna (coordinator), Base Sepolia (registry, gates, pools).
//   node scripts/blackout/deploy.mjs              checks networks, proxies, balances (no transaction)
//   node scripts/blackout/deploy.mjs --broadcast  deploys; manifest written after every step; --resume <file> continues
// Parameters (env): BLACKOUT_CRON=100|10 (Cron interval topic; every tick is billed), BLACKOUT_TTL, BLACKOUT_K, BLACKOUT_SPACING.
import fs from "node:fs";
import {
  ContractFactory,
  Contract,
  parseEther,
  formatEther,
  id as keccakId,
} from "ethers";
import { compile } from "../compile.mjs";
import { NETWORKS } from "../../lib/config.mjs";
import {
  loadKeys,
  providers,
  ownerSigners,
  manifestPath,
  TAG,
} from "../../lib/blackout/net.mjs";

loadKeys({ owner: true, user: true });
const CRON = {
  10: "0x04463f7c1651e6b9774d7f85c85bb94654e3c46ca79b0c16fb16d4183307b687",
  100: "0xb49937fb8970e19fd46d48f7e3fb00d659deac0347f79cd7cb542f0fc1503c70",
};
const cron = process.env.BLACKOUT_CRON || "100";
const P = {
  ttl: Number(process.env.BLACKOUT_TTL || 420),
  skew: 30,
  k: Number(process.env.BLACKOUT_K || 3),
  spacing: Number(process.env.BLACKOUT_SPACING || 90),
  maxAge: Number(process.env.BLACKOUT_TTL || 420),
  probeEvery: Number(process.env.BLACKOUT_PROBE_EVERY || 1),
};
const DEP = {
  coord: process.env.COORD_DEPOSIT || "2",
  source: process.env.SOURCE_DEPOSIT || "0.003",
  dest: process.env.DEST_DEPOSIT || "0.003",
};
const DEP_ID = keccakId("demo:collateral-price:v1");
const OPS = [keccakId("BORROW"), keccakId("WITHDRAW")];
const p = providers();
const s = ownerSigners(p);
for (const key of ["unichain", "base", "lasna"]) {
  if (
    Number(BigInt(await p[key].send("eth_chainId", []))) !==
    NETWORKS[key].chainId
  )
    throw Error("wrong network " + key);
  if (
    NETWORKS[key].proxy &&
    (await p[key].getCode(NETWORKS[key].proxy)) === "0x"
  )
    throw Error("callback proxy has no code: " + key);
  console.log(
    `${NETWORKS[key].name}: owner ${formatEther(await p[key].getBalance(await s[key].getAddress()))}`,
  );
}
if (!process.argv.includes("--broadcast"))
  process.exit(console.log("Checks done. Add --broadcast to deploy.") ?? 0);
compile();
const ri = process.argv.indexOf("--resume");
const file =
  ri > 0
    ? process.argv[ri + 1]
    : `data/blackout-${TAG()}-deployment-${Date.now()}.json`;
const m = fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file, "utf8"))
  : {
      created: new Date().toISOString(),
      tag: TAG(),
      sdk: "reactive-lib-omni@3ade0dc",
      params: { ...P, cron },
      owner: await s.base.getAddress(),
      unichain: {},
      lasna: {},
      base: { pools: {} },
      txs: {},
    };
const save = () => {
  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync(file, JSON.stringify(m, null, 2));
};
const art = (n) => JSON.parse(fs.readFileSync(`artifacts/${n}.json`, "utf8"));
async function deploy(key, name, args = [], value = "0") {
  const a = art(name);
  const c = await new ContractFactory(
    a.abi,
    a.evm.bytecode.object,
    s[key],
  ).deploy(...args, { value: parseEther(value) });
  const r = await c.deploymentTransaction().wait();
  m.txs[`${key}:${name}:${await c.getAddress()}`] = {
    tx: r.hash,
    block: r.blockNumber,
    args: args.map(String),
  };
  return c.getAddress();
}
const step = async (obj, k, f) => {
  if (!obj[k]) {
    obj[k] = await f();
    save();
  }
  return obj[k];
};
await step(m.lasna, "coordinator", () =>
  deploy("lasna", "BlackoutCoordinator", [], DEP.coord),
);
await step(m.unichain, "dependency", () =>
  deploy("unichain", "DemoDependency", [2000_00000000n]),
);
await step(m.unichain, "source", () =>
  deploy(
    "unichain",
    "ObservationSource",
    [
      NETWORKS.unichain.proxy,
      m.lasna.coordinator,
      m.unichain.dependency,
      DEP_ID,
    ],
    DEP.source,
  ),
);
await step(m.base, "collateral", () =>
  deploy("base", "BlackoutToken", ["Test Collateral", "tCOL"]),
);
await step(m.base, "debt", () =>
  deploy("base", "BlackoutToken", ["Test Dollar", "tUSD"]),
);
await step(m.base, "registry", () =>
  deploy(
    "base",
    "LeaseRegistry",
    [NETWORKS.base.proxy, m.lasna.coordinator],
    DEP.dest,
  ),
);
await step(m.base, "freshness", () =>
  deploy(
    "base",
    "FreshnessGate",
    [NETWORKS.base.proxy, m.lasna.coordinator, P.maxAge],
    DEP.dest,
  ),
);
await step(m.base, "naive", () =>
  deploy(
    "base",
    "NaiveGate",
    [NETWORKS.base.proxy, m.lasna.coordinator],
    DEP.dest,
  ),
);
for (const [k, gate] of [
  ["blackout", m.base.registry],
  ["freshness", m.base.freshness],
  ["naive", m.base.naive],
])
  await step(m.base.pools, k, () =>
    deploy("base", "LendingPool", [gate, m.base.collateral, m.base.debt, 5000]),
  );
const registry = new Contract(
  m.base.registry,
  art("LeaseRegistry").abi,
  s.base,
);
const debt = new Contract(m.base.debt, art("BlackoutToken").abi, s.base);
const collateral = new Contract(
  m.base.collateral,
  art("BlackoutToken").abi,
  s.base,
);
await step(
  m.base,
  "registerTx",
  async () =>
    (
      await (
        await registry.registerApp(
          m.base.pools.blackout,
          DEP_ID,
          OPS,
          P.ttl,
          P.skew,
          P.k,
          P.spacing,
        )
      ).wait()
    ).hash,
);
for (const k of Object.keys(m.base.pools))
  await step(
    m.base,
    "fund_" + k,
    async () =>
      (
        await (
          await debt.transfer(m.base.pools[k], parseEther("100000"))
        ).wait()
      ).hash,
  );
const user = process.env.BLACKOUT_USER_KEY
  ? new (await import("ethers")).Wallet(process.env.BLACKOUT_USER_KEY).address
  : null;
if (user) {
  await step(
    m.base,
    "userCollateralTx",
    async () =>
      (await (await collateral.transfer(user, parseEther("1000"))).wait()).hash,
  );
  await step(
    m.base,
    "userDebtTx",
    async () =>
      (await (await debt.transfer(user, parseEther("1000"))).wait()).hash,
  );
  m.user = user;
}
const coord = new Contract(
  m.lasna.coordinator,
  art("BlackoutCoordinator").abi,
  s.lasna,
);
await step(
  m.lasna,
  "configureTx",
  async () =>
    (
      await (
        await coord.configure(
          NETWORKS.unichain.chainId,
          m.unichain.source,
          NETWORKS.base.chainId,
          [m.base.registry, m.base.freshness, m.base.naive],
          CRON[cron],
          P.probeEvery,
        )
      ).wait()
    ).hash,
);
m.configured = true;
save();
fs.mkdirSync("docs/blackout/deployments", { recursive: true });
fs.writeFileSync(manifestPath(), JSON.stringify(m, null, 2));
console.log("BLACKOUT manifest:", file, "->", manifestPath());
