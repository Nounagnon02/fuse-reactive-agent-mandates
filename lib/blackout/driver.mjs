// LOCAL LAB DRIVER (real time). Runs the lab like a live system: a SIMULATED Reactive transport ticks Cron every few
// seconds and delivers callbacks; the dependency's own operator publishes new data periodically. Demo levers are
// labelled "injected-fault". Nothing here is public evidence.
import * as L from "./lab.mjs";
import { createScanner, readState } from "./view.mjs";

export const LAB_DEMO = {
  ttl: 45,
  maxFutureSkew: 30,
  recoveryK: 3,
  recoverySpacing: 8,
  freshnessMaxAge: 45,
  probeEvery: 1,
};

export async function startLab({ cronMs = 4000, feederMs = 7000 } = {}) {
  const lab = await L.boot(LAB_DEMO);
  const d = {
    lab,
    mode: "local",
    flags: { feeder: true, dropCallbacks: false, delayCallbacksMs: 0 },
    faults: [],
    held: [],
    delayedTimers: new Set(),
    stopped: false,
    busy: false,
  };
  const B = lab.net.base;
  const sources = [
    {
      key: "unichain:dep",
      name: "DemoDependency",
      chainId: 1301,
      provider: lab.net.unichain.provider,
      contract: lab.dependency,
      fromBlock: 0,
    },
    {
      key: "unichain:src",
      name: "ObservationSource",
      chainId: 1301,
      provider: lab.net.unichain.provider,
      contract: lab.source,
      fromBlock: 0,
    },
    {
      key: "lasna:coord",
      name: "BlackoutCoordinator",
      chainId: 5318007,
      provider: lab.net.lasna.provider,
      contract: lab.coordinator,
      fromBlock: 0,
    },
    {
      key: "base:reg",
      name: "LeaseRegistry",
      chainId: 84532,
      provider: B.provider,
      contract: lab.registry,
      fromBlock: 0,
    },
    {
      key: "base:pool",
      name: "LendingPool(BLACKOUT)",
      chainId: 84532,
      provider: B.provider,
      contract: lab.pools.blackout,
      fromBlock: 0,
    },
  ];
  d.scanner = createScanner(sources, {
    labelFor: (src, p, l) =>
      d.replayedTx?.has(l.transactionHash) ? "replayed" : "local-simulation",
  });
  d.replayedTx = new Set();
  d.contracts = {
    base: B,
    unichain: lab.net.unichain,
    dependency: lab.dependency,
    source: lab.source,
    coordinator: lab.coordinator,
    registry: lab.registry,
    naive: lab.naive,
    freshness: lab.freshness,
    pools: lab.pools,
    userAddress: await B.user.getAddress(),
  };
  const exclusive = async (f) => {
    while (d.busy) await new Promise((r) => setTimeout(r, 25));
    if (d.stopped) return;
    d.busy = true;
    try {
      return await f();
    } finally {
      d.busy = false;
    }
  };
  d.exclusive = exclusive;
  d.fault = (lever, detail) => {
    d.faults.push({
      time: Math.floor(Date.now() / 1000),
      lever,
      detail,
      label: detail.label === "replayed" ? "replayed" : "injected-fault",
    });
    if (d.faults.length > 1000) d.faults.shift();
  };
  // Simulated Reactive transport, real time.
  d.cronTimer = setInterval(
    () =>
      exclusive(async () => {
        // Real chains keep producing blocks; the local nodes only mine on transactions. Mine an empty block on each
        // chain so that view calls see the current time (otherwise an idle chain shows a frozen "latest" timestamp).
        for (const c of Object.values(lab.net))
          await c.rpc.request({ method: "evm_mine", params: [] });
        await L.cronTick(lab);
        for (const o of await L.deliverProbes(lab))
          await L.relayObservation(lab, o);
        if (d.flags.dropCallbacks) {
          d.held.push(
            ...lab.queue.renew.splice(0).map((q) => ({ ...q, dropped: true })),
          );
          if (d.held.length > 50) d.held.splice(0, d.held.length - 50);
          return;
        }
        if (d.flags.delayCallbacksMs > 0) {
          const batch = lab.queue.renew.splice(0);
          const timer = setTimeout(() => {
            d.delayedTimers.delete(timer);
            exclusive(async () => {
              if (d.flags.dropCallbacks) return;
              lab.queue.renew.push(...batch);
              await L.deliverRenewals(lab);
            }).catch((e) => {
              d.lastError = e.message;
            });
          }, d.flags.delayCallbacksMs);
          d.delayedTimers.add(timer);
          return;
        }
        d.held.push(...lab.queue.renew.map((q) => ({ ...q })));
        if (d.held.length > 50) d.held.splice(0, d.held.length - 50);
        await L.deliverRenewals(lab);
      }).catch((e) => (d.lastError = e.message)),
    cronMs,
  );
  // The dependency's own operator publishes fresh data (stopping it = data goes stale while the probe stays alive).
  let price = 2000_00000000n;
  d.feederTimer = setInterval(
    () =>
      d.flags.feeder &&
      exclusive(async () => {
        price += BigInt(Math.floor(Math.random() * 2_00000000) - 1_00000000);
        await (await lab.dependency.publish(price)).wait();
      }).catch((e) => (d.lastError = e.message)),
    feederMs,
  );
  // user funds for the demo
  for (const p of Object.values(lab.pools))
    await (await p.connect(B.user).deposit(10n ** 19n)).wait();
  return d;
}

export async function labState(d) {
  await d.scanner.scan();
  const s = await readState(d.contracts);
  return {
    mode: "local",
    flags: d.flags,
    faults: d.faults,
    events: d.scanner.events,
    ...s,
    lastError: d.lastError ?? null,
  };
}

export async function stopLab(d) {
  clearInterval(d.cronTimer);
  clearInterval(d.feederTimer);
  d.stopped = true;
  for (const timer of d.delayedTimers) clearTimeout(timer);
  d.delayedTimers.clear();
  while (d.busy) await new Promise((r) => setTimeout(r, 25));
  await L.close(d.lab);
}
