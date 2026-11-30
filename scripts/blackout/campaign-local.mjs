// Section 7 — LOCAL deterministic comparison of three gates on identical message sequences (SIMULATED transport,
// simulated time in 5 s steps). Compares RULES, not network latency.
//   node scripts/blackout/campaign-local.mjs [--out docs/blackout/reports]
import fs from "node:fs";
import { parseEther } from "ethers";
import * as L from "../../lib/blackout/lab.mjs";

const STEP = 5, PROBE_EVERY_STEPS = 2, TTL = 60, K = 3, SPACING = 15;
const CFG = { ttl: TTL, maxFutureSkew: 30, recoveryK: K, recoverySpacing: SPACING, freshnessMaxAge: TTL, probeEvery: 1 };
const out = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : "docs/blackout/reports";

// Each scenario: number of steps and a function(step) -> { publish, probe, renewal, deliver: "now"|"drop"|"delay", status, replayOld, config }
const S = (steps, f, incident) => ({ steps, f, incident });
const scenarios = {
  healthy: S(120, (i) => ({ publish: i % 4 === 0 })),
  "observations-stopped": S(120, (i) => ({ publish: i % 4 === 0, probe: !(i >= 40 && i < 80) }), [40, 80]),
  "data-stale-probe-alive": S(120, (i) => ({ publish: i % 4 === 0 && !(i >= 40 && i < 80) }), [40, 80]),
  "reactive-renewal-stopped": S(120, (i) => ({ publish: i % 4 === 0, renewal: !(i >= 40 && i < 80) }), [40, 80]),
  "callbacks-lost": S(120, (i) => ({ publish: i % 4 === 0, deliver: i >= 40 && i < 80 ? "drop" : "now" }), [40, 80]),
  "callbacks-delayed-90s": S(120, (i) => ({ publish: i % 4 === 0, deliver: i >= 40 && i < 80 ? "delay" : "now" }), [40, 80]),
  "dependency-invalid": S(120, (i) => ({ publish: i % 4 === 0 && !(i >= 40 && i < 80), status: i >= 40 && i < 80 ? 2 : 1 }), [40, 80]),
  flapping: S(120, (i) => ({ publish: (i % 4 === 0 && (Math.floor(i / 12) % 2 === 0)) || i >= 100 }), [12, 100]),
  "old-message-replayed": S(120, (i) => ({ publish: i % 4 === 0 && !(i >= 40 && i < 80), replayOld: i >= 60 && i < 80 && i % 4 === 0 }), [40, 80]),
};

async function run(name, sc) {
  const lab = await L.boot({ ...CFG, compile: false });
  const users = lab.net.base.user;
  for (const p of Object.values(lab.pools)) await (await p.connect(users).deposit(parseEther("100"))).wait();
  const rows = [];
  const held = [], delayed = [];
  let lastStatus = 1, probeOn = true, renewalOn = true;
  for (let i = 0; i < sc.steps; i++) {
    const a = { probe: true, renewal: true, deliver: "now", status: 1, ...sc.f(i) };
    if (a.status !== lastStatus) {
      await (await lab.dependency.setStatus(a.status)).wait();
      lastStatus = a.status;
    }
    if (a.publish && a.status === 1) await (await lab.dependency.publish(2000_00000000n + BigInt(i))).wait();
    if (a.probe !== probeOn) {
      await (await lab.source.setProbeEnabled(a.probe)).wait();
      probeOn = a.probe;
    }
    if (a.renewal !== renewalOn) {
      await (await lab.coordinator.setRenewalPaused(!a.renewal)).wait();
      renewalOn = a.renewal;
    }
    if (i % PROBE_EVERY_STEPS === 0) {
      await L.cronTick(lab);
      for (const o of await L.deliverProbes(lab)) await L.relayObservation(lab, o);
      const batch = lab.queue.renew.splice(0);
      held.push(...batch.map((q) => ({ ...q })));
      if (a.deliver === "now") lab.queue.renew.push(...batch);
      else if (a.deliver === "delay") delayed.push(...batch.map((q) => ({ ...q, at: i + 90 / STEP })));
    }
    lab.queue.renew.push(...delayed.filter((q) => q.at <= i));
    for (let k = delayed.length - 1; k >= 0; k--) if (delayed[k].at <= i) delayed.splice(k, 1);
    if (a.replayOld && held.length > 6) lab.queue.renew.push(held[0], held[1], held[2]);
    if (lab.queue.renew.length) await L.deliverRenewals(lab);
    // ground truth at this step (Unichain dependency state vs Base block time)
    const t = await L.chainTime(lab.net.base);
    const age = t - Number(await lab.dependency.updatedAt());
    const status = Number(await lab.dependency.status());
    const unsafe = age >= TTL || status !== 1;
    const res = { step: i, t: i * STEP, age, status, unsafe };
    for (const [g, pool] of Object.entries(lab.pools)) {
      try {
        await (await pool.connect(users).borrow(parseEther("1"))).wait();
        res[g] = true;
      } catch {
        res[g] = false;
      }
    }
    rows.push(res);
    await L.advance(lab, STEP);
  }
  await L.close(lab);
  return rows;
}

function summarise(name, sc, rows) {
  const g = {};
  for (const gate of ["naive", "freshness", "blackout"]) {
    const unsafeAllowed = rows.filter((r) => r.unsafe && r[gate]).length;
    const safeBlocked = rows.filter((r) => !r.unsafe && !r[gate]).length;
    let windowAfterLoss = null, recoveryDelay = null;
    if (sc.incident) {
      const [start, end] = sc.incident;
      const firstRefusal = rows.find((r) => r.step >= start && !r[gate]);
      windowAfterLoss = firstRefusal ? (firstRefusal.step - start) * STEP : "never refused";
      const reopen = rows.find((r) => r.step >= end && r[gate]);
      recoveryDelay = reopen ? (reopen.step - end) * STEP : "not reopened in run";
    }
    g[gate] = { unsafeAllowed, safeBlocked, windowAfterLossS: windowAfterLoss, recoveryDelayS: recoveryDelay };
  }
  return { scenario: name, steps: rows.length, stepSeconds: STEP, unsafeSteps: rows.filter((r) => r.unsafe).length, gates: g };
}

const results = [];
for (const [name, sc] of Object.entries(scenarios)) {
  const rows = await run(name, sc);
  const s = summarise(name, sc, rows);
  results.push({ ...s, rows });
  console.log(name.padEnd(26), JSON.stringify(s.gates));
}
L.boot; // keep import side effects explicit
fs.mkdirSync(out, { recursive: true });
const meta = { date: new Date().toISOString(), environment: "LOCAL SIMULATION (Ganache, simulated Reactive transport, simulated time)", params: { STEP, PROBE_EVERY_STEPS, TTL, K, SPACING }, groundTruth: "unsafe = dependency data age >= ttl OR dependency status invalid, at the borrow block" };
fs.writeFileSync(`${out}/comparison-local.json`, JSON.stringify({ ...meta, results }, null, 2));
let md = `# Local comparison (simulation)\n\n${meta.environment}. Generated ${meta.date}. Step ${STEP} s, probe every ${PROBE_EVERY_STEPS * STEP} s, ttl/maxAge ${TTL} s, recovery K=${K}, spacing ${SPACING} s. Ground truth: ${meta.groundTruth}.\n\n| Scenario | Unsafe steps | Gate | Unsafe borrows allowed | Safe borrows blocked | Window after incident start (s) | Reopen delay after end (s) |\n|---|---|---|---|---|---|---|\n`;
for (const r of results) for (const [gate, v] of Object.entries(r.gates)) md += `| ${r.scenario} | ${r.unsafeSteps} | ${gate} | ${v.unsafeAllowed} | ${v.safeBlocked} | ${v.windowAfterLossS ?? "—"} | ${v.recoveryDelayS ?? "—"} |\n`;
fs.writeFileSync(`${out}/comparison-local.md`, md);
console.log("written", `${out}/comparison-local.{json,md}`);
