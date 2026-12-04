// BLACKOUT public campaign (testnet, or tagged rehearsal — the report says which).
//   observe --renewals 30 [--feed 60]      renewal latency + costs (publishes data every --feed s as dependency operator)
//   scenario stop-observations|stale-data|renewal-stopped|invalid [--feed 60] [--timeout 1800]
import fs from "node:fs";
import { formatEther, id as keccakId } from "ethers";
import { context, userOp, record } from "./ops.mjs";
import { reportDir, TAG } from "../../lib/blackout/net.mjs";
import { OP_BORROW } from "../../lib/blackout/lab.mjs";

const args = process.argv.slice(2);
const opt = (k, d) =>
  args.includes("--" + k) ? args[args.indexOf("--" + k) + 1] : d;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await context();
const { c, p, m } = ctx;
const app = m.base.pools.blackout;
const feedEvery = Number(opt("feed", "60")) * 1000;
const TIMEOUT = Number(opt("timeout", "1800")) * 1000;
const blockTime = async (prov, n) => Number((await prov.getBlock(n)).timestamp);
const balances = async () => ({
  coordinator: formatEther(await p.lasna.getBalance(m.lasna.coordinator)),
  source: formatEther(await p.unichain.getBalance(m.unichain.source)),
  registry: formatEther(await p.base.getBalance(m.base.registry)),
  freshness: formatEther(await p.base.getBalance(m.base.freshness)),
  naive: formatEther(await p.base.getBalance(m.base.naive)),
});
// All owner transactions (feeder + levers) go through one queue; a failure re-syncs the nonce manager.
let ownerQueue = Promise.resolve();
const ownerTx = (f) => {
  const run = ownerQueue.then(async () => {
    try {
      return await (await f()).wait();
    } catch (e) {
      ctx.s.unichain?.reset?.();
      ctx.s.base?.reset?.();
      ctx.s.lasna?.reset?.();
      throw e;
    }
  });
  ownerQueue = run.catch(() => {});
  return run;
};
let feeding = true,
  publishing = true,
  pendingRestore = null;
const feeder = (async () => {
  let price = 2000;
  while (feeding) {
    price += Math.random() - 0.5;
    try {
      if (publishing)
        await ownerTx(() =>
          c.dependency.publish(BigInt(Math.round(price * 1e8))),
        );
    } catch (e) {
      console.error("feeder", e.shortMessage || e.message);
    }
    for (let t = 0; t < feedEvery && feeding; t += 1000) await sleep(1000);
  }
})();
async function setupUser() {
  const u = ctx.s.user;
  if (!u) throw Error("BLACKOUT_USER_KEY not loaded");
  const pool = m.base.pools.blackout;
  for (const tok of [c.collateral, c.debt])
    await (await tok.connect(u).approve(pool, 10n ** 30n)).wait();
  if ((await c.pools.blackout.collateralOf(m.user)) === 0n)
    await (await c.pools.blackout.deposit(10n ** 19n)).wait();
}
const status = async () => {
  const [ok, , reason] = await c.registry.statusOf(app, OP_BORROW);
  return { ok, reason: Number(reason) };
};
const out = {
  tag: TAG(),
  environment:
    TAG() === "testnet"
      ? "PUBLIC TESTNETS"
      : "LOCAL REHEARSAL (simulated relay) — NOT PUBLIC EVIDENCE",
  started: new Date().toISOString(),
  manifest: {
    coordinator: m.lasna.coordinator,
    source: m.unichain.source,
    registry: m.base.registry,
  },
  params: m.params,
};
const file = `${reportDir()}/${args[0]}-${args[1] && !args[1].startsWith("--") ? args[1] + "-" : ""}${out.started.replace(/[:.]/g, "-")}.json`;
const save = () => {
  fs.mkdirSync(reportDir(), { recursive: true });
  fs.writeFileSync(
    file,
    JSON.stringify(
      out,
      (k, v) => (typeof v === "bigint" ? v.toString() : v),
      2,
    ),
  );
};

async function waitFor(pred, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < TIMEOUT) {
    if (await pred()) return Date.now() - t0;
    await sleep(3000);
  }
  throw Error("timeout waiting for " + label);
}

try {
  if (args[0] === "observe") {
    const N = Number(opt("renewals", "30"));
    out.balancesBefore = await balances();
    const fromU = await p.unichain.getBlockNumber(),
      fromB = await p.base.getBlockNumber(),
      fromL = await p.lasna.getBlockNumber();
    out.renewals = [];
    const seen = new Map();
    const t0 = Date.now();
    while (
      out.renewals.filter((r) => r.base).length < N &&
      Date.now() - t0 < TIMEOUT
    ) {
      await sleep(5000);
      for (const l of await c.source.queryFilter(
        c.source.filters.Observation(),
        fromU,
        "latest",
      )) {
        const seq = Number(l.args.seq);
        if (!seen.has(seq))
          seen.set(seq, {
            seq,
            unichainTx: l.transactionHash,
            unichainBlock: l.blockNumber,
            observedAt: Number(l.args.observedAt),
            sourceUpdatedAt: Number(l.args.sourceUpdatedAt),
            seenWall: Date.now(),
          });
      }
      for (const l of await c.coordinator.queryFilter(
        c.coordinator.filters.RenewalRequested(),
        fromL,
        "latest",
      )) {
        const r = seen.get(Number(l.args.seq));
        if (r && !r.lasna)
          r.lasna = {
            tx: l.transactionHash,
            block: l.blockNumber,
            time: await blockTime(p.lasna, l.blockNumber),
          };
      }
      for (const l of await c.registry.queryFilter(
        c.registry.filters.LeaseRenewed(),
        fromB,
        "latest",
      )) {
        const r = seen.get(Number(l.args.seq));
        if (r && !r.base)
          r.base = {
            tx: l.transactionHash,
            block: l.blockNumber,
            time: await blockTime(p.base, l.blockNumber),
            seenWall: Date.now(),
          };
      }
      out.renewals = [...seen.values()];
      save();
      console.log(
        `observations ${seen.size}, delivered to Base ${out.renewals.filter((r) => r.base).length}/${N}`,
      );
    }
    const lat = out.renewals
      .filter((r) => r.base)
      .map((r) => r.base.time - r.observedAt)
      .sort((a, b) => a - b);
    const q = (x) =>
      lat[Math.min(lat.length - 1, Math.ceil(x * lat.length) - 1)];
    out.latencyBlockTimeS = {
      n: lat.length,
      median: lat.length
        ? lat.length % 2
          ? lat[(lat.length - 1) / 2]
          : (lat[lat.length / 2 - 1] + lat[lat.length / 2]) / 2
        : null,
      p95: lat.length ? q(0.95) : null,
      max: lat.at(-1) ?? null,
    };
    if (lat.length < N)
      throw Error(`Only ${lat.length}/${N} renewals confirmed before timeout`);
    out.notDelivered = out.renewals.filter((r) => !r.base).map((r) => r.seq);
    out.balancesAfter = await balances();
  } else if (args[0] === "scenario") {
    const name = args[1];
    out.scenario = name;
    out.steps = [];
    const stepRec = (s) => {
      out.steps.push({ wall: new Date().toISOString(), ...s });
      record({ scenario: name, ...s });
      save();
      if (s.step === "borrow-refused" && s.status !== "refused-on-chain")
        throw Error("Expected a mined refusal, got " + s.status);
      if (
        [
          "borrow-authorized",
          "repay-during-incident",
          "borrow-after-recovery",
        ].includes(s.step) &&
        s.status !== "confirmed"
      )
        throw Error(s.step + " was not confirmed: " + s.status);
      console.log(JSON.stringify(s));
    };
    await setupUser();
    stepRec({
      step: "wait-open",
      ms: await waitFor(async () => (await status()).ok, "lease open"),
    });
    stepRec({
      step: "borrow-authorized",
      ...(await userOp(ctx, "borrow", "blackout", "10")),
    });
    const lever = {
      "stop-observations": [
        () => c.source.setProbeEnabled(false),
        () => c.source.setProbeEnabled(true),
      ],
      "renewal-stopped": [
        () => c.coordinator.setRenewalPaused(true),
        () => c.coordinator.setRenewalPaused(false),
      ],
      invalid: [
        () => c.dependency.setStatus(2),
        () => c.dependency.setStatus(1),
      ],
      "stale-data": [async () => null, async () => null],
    }[name];
    if (!lever) throw Error("unknown scenario");
    const l0 = await c.registry.leases(app, OP_BORROW);
    if (name === "stale-data" || name === "invalid") publishing = false;
    await ownerQueue;
    pendingRestore =
      name === "stale-data"
        ? async () => {
            publishing = true;
          }
        : async () => {
            await ownerTx(lever[1]);
            publishing = true;
          };
    const injR = name === "stale-data" ? null : await ownerTx(lever[0]);
    const tInject = Date.now();
    stepRec({
      step: "fault-injected",
      label: "injected-fault",
      lever: name,
      tx: injR?.hash,
      leaseExpiresAt: Number(l0.expiresAt),
    });
    const closeMs = await waitFor(
      async () => !(await status()).ok,
      "lease closed",
    );
    stepRec({
      step: "lease-closed",
      msAfterInjection: closeMs,
      reason: (await status()).reason,
    });
    stepRec({
      step: "borrow-refused",
      ...(await userOp(ctx, "borrow", "blackout", "10")),
    });
    stepRec({
      step: "repay-during-incident",
      ...(await userOp(ctx, "repay", "blackout", "5")),
    });
    const restR = name === "stale-data" ? null : await ownerTx(lever[1]);
    publishing = true;
    pendingRestore = null;
    const tRestore = Date.now();
    stepRec({ step: "restored", tx: restR?.hash, label: "injected-fault" });
    const reopenMs = await waitFor(
      async () => (await status()).ok,
      "lease reopened",
    );
    stepRec({ step: "reopened", msAfterRestore: reopenMs });
    stepRec({
      step: "borrow-after-recovery",
      ...(await userOp(ctx, "borrow", "blackout", "10")),
    });
    out.summary = {
      windowAfterInjectionMs: closeMs,
      recoveryMs: reopenMs,
      incidentMs: tRestore - tInject,
    };
  } else throw Error("usage: observe | scenario <name>");
} catch (e) {
  process.exitCode = 1;
  out.error = e.shortMessage || e.message;
  console.error(out.error);
} finally {
  feeding = false;
  if (pendingRestore) {
    try {
      await pendingRestore();
      out.restoredAfterFailure = true;
    } catch (e) {
      out.restoreError = e.shortMessage || e.message;
      process.exitCode = 1;
    }
  }
  out.finished = new Date().toISOString();
  save();
  await feeder.catch(() => {});
  console.log("report:", file);
}
