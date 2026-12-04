// Mode-independent BLACKOUT state: incremental event scan on the three chains + current contract reads.
// Every event carries a provenance label: "public-confirmed" (testnet receipt), "local-simulation",
// "injected-fault" (one of our demo levers) or "replayed" (historical data re-sent on purpose).
import { OP_BORROW } from "./lab.mjs";

const REASONS = {
  1: "duplicate-or-old-seq",
  2: "unknown-dependency",
  3: "future-timestamp",
  4: "source-time-backwards",
  5: "stale-data",
  6: "invalid-status",
  7: "no-new-data",
};
const GATE = {
  0: "ok",
  1: "unknown-app",
  2: "no-lease",
  3: "expired",
  4: "recovering",
  5: "config-mismatch",
  6: "invalid-status",
};
const CAUSES = {
  0: "never-opened",
  3: "expired",
  5: "stale-data",
  6: "invalid-status",
  8: "config-change",
  9: "owner-close",
};
export { REASONS, GATE, CAUSES };

const ts = async (provider) =>
  parseInt(
    (await provider.send("eth_getBlockByNumber", ["latest", false])).timestamp,
    16,
  );

export function createScanner(sources, { chunk = 2000, labelFor } = {}) {
  const st = { cursors: {}, events: [], keys: new Set(), times: new Map() };
  st.scan = async (budgetMs = 2500) => {
    st.errors = [];
    const t0 = Date.now();
    for (const src of sources) {
      try {
        const head = await src.provider.getBlockNumber();
        let cur =
          st.cursors[src.key] ?? (src.fromBlock ?? Math.max(0, head - 500)) - 1;
        const address = await src.contract.getAddress();
        while (cur < head && Date.now() - t0 < budgetMs) {
          const to = Math.min(head, cur + chunk);
          for (const l of await src.provider.getLogs({
            address,
            fromBlock: cur + 1,
            toBlock: to,
          })) {
            let p;
            try {
              p = src.contract.interface.parseLog(l);
            } catch {}
            if (!p) continue;
            const key = `${src.chainId}:${l.transactionHash}:${l.index}`;
            if (st.keys.has(key)) continue;
            st.keys.add(key);
            const tk = src.chainId + ":" + l.blockNumber;
            if (!st.times.has(tk))
              st.times.set(
                tk,
                Number((await src.provider.getBlock(l.blockNumber)).timestamp),
              );
            const args = Object.fromEntries(
              p.fragment.inputs.map((inp, i) => [
                inp.name,
                typeof p.args[i] === "bigint"
                  ? p.args[i].toString()
                  : p.args[i],
              ]),
            );
            st.events.push({
              key,
              chainId: src.chainId,
              contract: src.name,
              type: p.name,
              args,
              tx: l.transactionHash,
              block: l.blockNumber,
              time: st.times.get(tk),
              label: labelFor ? labelFor(src, p, l) : "local-simulation",
            });
          }
          cur = to;
        }
        st.cursors[src.key] = cur;
      } catch (e) {
        st.errors.push(`${src.key}: ${e.shortMessage || e.message}`);
      }
    }
    st.events.sort((a, b) => a.time - b.time || a.block - b.block);
    if (st.events.length > 4000) st.events.splice(0, st.events.length - 4000);
    st.keys = new Set(st.events.map((e) => e.key));
    const activeTimes = new Set(
      st.events.map((e) => `${e.chainId}:${e.block}`),
    );
    for (const key of st.times.keys())
      if (!activeTimes.has(key)) st.times.delete(key);
  };
  return st;
}

export async function readState(c) {
  const out = { now: {}, errors: [] };
  const safe = async (name, f) => {
    try {
      return await f();
    } catch (e) {
      out.errors.push(`${name}: ${e.shortMessage || e.message}`);
      return null;
    }
  };
  out.now.base = await safe("base time", () => ts(c.base.provider));
  out.now.unichain = await safe("unichain time", () => ts(c.unichain.provider));
  const app = await c.pools.blackout.getAddress();
  out.dependency = await safe("dependency", async () => ({
    value: (await c.dependency.value()).toString(),
    updatedAt: Number(await c.dependency.updatedAt()),
    status: Number(await c.dependency.status()),
  }));
  out.probe = await safe("probe", async () => ({
    seq: Number(await c.source.seq()),
    enabled: await c.source.probeEnabled(),
  }));
  out.coordinator = await safe("coordinator", async () => ({
    ticks: Number(await c.coordinator.ticks()),
    probePaused: await c.coordinator.probePaused(),
    renewalPaused: await c.coordinator.renewalPaused(),
    lastSeqForwarded: Number(await c.coordinator.lastSeqForwarded()),
    probeEvery: Number(await c.coordinator.probeEvery()),
  }));
  out.lease = await safe("lease", async () => {
    const l = await c.registry.leases(app, OP_BORROW);
    const cfg = await c.registry.configs(app);
    const r = await c.registry.recovery(app);
    const [ok, value, reason] = await c.registry.statusOf(app, OP_BORROW);
    return {
      ok,
      reason: GATE[Number(reason)],
      value: value.toString(),
      sourceUpdatedAt: Number(l.sourceUpdatedAt),
      expiresAt: Number(l.expiresAt),
      seq: Number(l.seq),
      configVersion: Number(l.configVersion),
      config: {
        version: Number(cfg.version),
        ttl: Number(cfg.ttl),
        maxFutureSkew: Number(cfg.maxFutureSkew),
        recoveryK: Number(cfg.recoveryK),
        recoverySpacing: Number(cfg.recoverySpacing),
      },
      recovery: {
        active: r.active,
        count: Number(r.count),
        lastCounted: Number(r.lastCounted),
        needed: Number(r.needed),
      },
    };
  });
  out.gates = {};
  for (const [name, gate] of [
    ["naive", c.naive],
    ["freshness", c.freshness],
  ]) {
    out.gates[name] = await safe(name, async () => {
      const [ok, value, reason] = await gate.check(OP_BORROW);
      return { ok, value: value.toString(), reason: GATE[Number(reason)] };
    });
  }
  if (out.lease)
    out.gates.blackout = {
      ok: out.lease.ok,
      value: out.lease.value,
      reason: out.lease.reason,
    };
  if (c.userAddress) {
    out.position = {};
    for (const [name, pool] of Object.entries(c.pools))
      out.position[name] = await safe("position " + name, async () => ({
        collateral: (await pool.collateralOf(c.userAddress)).toString(),
        debt: (await pool.debtOf(c.userAddress)).toString(),
      }));
  }
  return out;
}
