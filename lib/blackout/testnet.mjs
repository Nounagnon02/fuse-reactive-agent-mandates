// BLACKOUT server runtime on public testnets (or a tagged rehearsal). Read-only by default: user operations are signed
// in the browser wallet. With BLACKOUT_DEMO_OPERATOR=1 the owner key is loaded to expose LABELLED fault levers
// (dependency feeder/status, probe, coordinator renewal, config). Callback drop/delay/replay cannot be injected on
// public networks (Reactive delivers them) and are not offered.
import { Interface } from "ethers";
import {
  loadKeys,
  providers,
  contracts,
  ownerSigners,
  loadManifest,
  TAG,
} from "./net.mjs";
import { createScanner, readState } from "./view.mjs";
import { readArtifact } from "./lab.mjs";

export async function testnetRuntime() {
  const operator = process.env.BLACKOUT_DEMO_OPERATOR === "1";
  loadKeys({ owner: operator });
  const p = providers();
  const m = loadManifest();
  const s = operator ? ownerSigners(p) : {};
  const c = contracts(p, m, s);
  const from = (key) =>
    Math.min(
      ...Object.values(m.txs)
        .filter((x, i) => Object.keys(m.txs)[i].startsWith(key))
        .map((x) => x.block),
    );
  const label = TAG() === "testnet" ? "public-confirmed" : "local-simulation";
  const scanner = createScanner(
    [
      {
        key: "u:dep",
        name: "DemoDependency",
        chainId: 1301,
        provider: p.unichain,
        contract: c.dependency,
        fromBlock: from("unichain"),
      },
      {
        key: "u:src",
        name: "ObservationSource",
        chainId: 1301,
        provider: p.unichain,
        contract: c.source,
        fromBlock: from("unichain"),
      },
      {
        key: "l:coord",
        name: "BlackoutCoordinator",
        chainId: 5318007,
        provider: p.lasna,
        contract: c.coordinator,
        fromBlock: from("lasna"),
      },
      {
        key: "b:reg",
        name: "LeaseRegistry",
        chainId: 84532,
        provider: p.base,
        contract: c.registry,
        fromBlock: from("base"),
      },
      {
        key: "b:pool",
        name: "LendingPool(BLACKOUT)",
        chainId: 84532,
        provider: p.base,
        contract: c.pools.blackout,
        fromBlock: from("base"),
      },
    ],
    {
      labelFor: (src, ev) =>
        ev.name === "FaultInjection" ? "injected-fault" : label,
    },
  );
  const faults = [];
  let feeder = null,
    operatorError = null,
    queue = Promise.resolve();
  const ownerTx = (f) => {
    const next = queue.then(async () => (await f()).wait());
    queue = next.catch(() => {});
    return next;
  };
  const pool = new Interface(JSON.parse(readArtifact("LendingPool")).abi);
  const selectors = Object.fromEntries(
    ["deposit", "borrow", "repay", "withdraw"].map((k) => [
      k,
      pool.getFunction(k).selector,
    ]),
  );
  const send = async (lever, f) => {
    if (!operator)
      throw Object.assign(
        Error("Demo levers are disabled (BLACKOUT_DEMO_OPERATOR=1 required)."),
        { status: 409 },
      );
    const r = await ownerTx(f);
    faults.push({
      time: Math.floor(Date.now() / 1000),
      lever,
      detail: { tx: r.hash },
      label: "injected-fault",
    });
    return { status: "applied", label: "injected-fault", tx: r.hash };
  };
  return {
    async state() {
      await scanner.scan();
      const st = await readState({
        base: { provider: p.base },
        unichain: { provider: p.unichain },
        ...c,
        userAddress: null,
      });
      return {
        mode: TAG() === "testnet" ? "testnet" : "local",
        rehearsal: TAG() !== "testnet",
        ...st,
        errors: [
          ...st.errors,
          ...(scanner.errors || []),
          ...(operatorError ? [operatorError] : []),
        ],
        events: scanner.events,
        faults,
        flags: { feeder: Boolean(feeder) },
        contracts: {
          collateral: m.base.collateral,
          debt: m.base.debt,
          dependency: m.unichain.dependency,
          source: m.unichain.source,
          coordinator: m.lasna.coordinator,
          registry: m.base.registry,
          pools: m.base.pools,
        },
        selectors,
        levers: operator
          ? ["feeder", "probe", "renewal", "status", "config"]
          : [],
      };
    },
    async account(address) {
      const position = {};
      for (const [name, pool] of Object.entries(c.pools)) {
        const [collateral, debt] = await Promise.all([
          pool.collateralOf(address),
          pool.debtOf(address),
        ]);
        position[name] = { collateral: String(collateral), debt: String(debt) };
      }
      const [collateral, debt] = await Promise.all([
        c.collateral.balanceOf(address),
        c.debt.balanceOf(address),
      ]);
      return {
        address,
        position,
        balances: { collateral: String(collateral), debt: String(debt) },
      };
    },
    async user() {
      throw Object.assign(
        Error("On public networks, operations are signed in your wallet."),
        { status: 409 },
      );
    },
    async inject(lever, body = {}) {
      const on = body.on !== false;
      switch (lever) {
        case "feeder":
          if (!operator) return send("feeder");
          if (on && !feeder)
            feeder = setInterval(
              () =>
                ownerTx(() =>
                  c.dependency.publish(
                    2000_00000000n + BigInt(Math.floor(Math.random() * 1e8)),
                  ),
                )
                  .then(() => {
                    operatorError = null;
                  })
                  .catch((e) => {
                    operatorError =
                      "Dependency update failed: " +
                      (e.shortMessage || e.message);
                  }),
              60000,
            );
          if (!on && feeder) (clearInterval(feeder), (feeder = null));
          faults.push({
            time: Math.floor(Date.now() / 1000),
            lever: "feeder",
            detail: { on },
            label: "injected-fault",
          });
          return { status: "applied", label: "injected-fault" };
        case "probe":
          return send("probe " + on, () => c.source.setProbeEnabled(on));
        case "renewal":
          return send("renewal " + on, () =>
            c.coordinator.setRenewalPaused(!on),
          );
        case "status":
          return send("status " + on, () => c.dependency.setStatus(on ? 1 : 2));
        case "config": {
          const cfg = await c.registry.configs(m.base.pools.blackout);
          return send("config", () =>
            c.registry.setConfig(
              m.base.pools.blackout,
              Number(cfg.ttl) + 60,
              Number(cfg.maxFutureSkew),
              Number(cfg.recoveryK),
              Number(cfg.recoverySpacing),
            ),
          );
        }
        default:
          throw Object.assign(
            Error("This lever is not available on public networks."),
            { status: 409 },
          );
      }
    },
  };
}
