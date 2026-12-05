// Builds docs/blackout/PUBLIC_EVIDENCE.md from the public manifest, the Sourcify results and the public campaign
// reports. Read-only: it queries public RPCs to trace one complete loop and to identify callback senders.
//   node scripts/blackout/public-evidence.mjs
import fs from "node:fs";
import { providers, contracts, loadManifest } from "../../lib/blackout/net.mjs";
import { NETWORKS } from "../../lib/config.mjs";

const DIR = "docs/blackout/reports/public";
const OUT = "docs/blackout/PUBLIC_EVIDENCE.md";
const m = loadManifest();
if (m.tag !== "testnet") throw Error("public evidence requires the testnet manifest");
const p = providers();
const c = contracts(p, m, {});
const ex = { unichain: NETWORKS.unichain.explorer, base: NETWORKS.base.explorer, lasna: NETWORKS.lasna.explorer };
const NAME = { unichain: "Unichain Sepolia", base: "Base Sepolia", lasna: "Reactive Lasna" };
const short = (h) => `${h.slice(0, 10)}…${h.slice(-6)}`;
const tx = (net, h) => (h ? `[${short(h)}](${ex[net]}/tx/${h})` : "—");
const addr = (net, a) => `[\`${a}\`](${ex[net]}/address/${a})`;
const utc = (s) => new Date(s * 1000).toISOString().replace(".000Z", "Z");
const read = (f) => JSON.parse(fs.readFileSync(`${DIR}/${f}`, "utf8"));
const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => f.endsWith(".json")).sort() : [];
const observes = files.filter((f) => f.startsWith("observe-")).map((f) => ({ f, r: read(f) }));
const scenarios = files.filter((f) => f.startsWith("scenario-")).map((f) => ({ f, r: read(f) }));
const best = observes
  .filter((o) => o.r.latencyBlockTimeS?.n)
  .sort((a, b) => b.r.latencyBlockTimeS.n - a.r.latencyBlockTimeS.n)[0];
const verification = fs.existsSync("docs/blackout/deployments/source-verification.json")
  ? JSON.parse(fs.readFileSync("docs/blackout/deployments/source-verification.json", "utf8"))
  : null;
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return null;
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const secs = (ms) => `${Math.round(ms / 1000)} s`;

const L = [];
L.push("# BLACKOUT — public testnet evidence", "");
L.push(
  `Generated ${new Date().toISOString()} by \`npm run blackout:evidence\` from the public manifest, the public campaign ` +
    "reports and public RPC reads. Every hash below is a transaction on a public test network (Unichain Sepolia, " +
    "Reactive Lasna, Base Sepolia). Test tokens only. Local rehearsal results are reported separately in " +
    "[COMPLETION.md](COMPLETION.md) and are not repeated here.",
  "",
  "Demo video: [YouTube](https://youtu.be/CA-m6bz2P9o) · file [media/blackout-public-demo-narrated.mp4](media/blackout-public-demo-narrated.mp4) " +
    "(2 min 38 s with " +
    "text-to-speech voice-over; silent 2 min 18 s cut: [media/blackout-public-demo.mp4](media/blackout-public-demo.mp4)). " +
    "It shows explanatory cards, explorer screenshots of the loop below, and a captioned time-lapse of the public " +
    "renewal-stopped scenario captured from the read-only dashboard.",
  "",
);

L.push("## Deployment", "");
L.push(`Deployed ${m.created} from branch \`feature/blackout\` (Reactive SDK \`${m.sdk}\`). Owner test account: ${addr("base", m.owner)}.`, "");
L.push(
  `Parameters: Cron${m.params.cron} (one tick every ≈108 s measured on Lasna), TTL ${m.params.ttl} s counted from the source ` +
    `timestamp, recovery K = ${m.params.k} distinct observations at least ${m.params.spacing} s apart, future skew ≤ ${m.params.skew} s.`,
  "",
);
L.push("| Network | Contract | Address | Creation tx | Sourcify |", "|---|---|---|---|---|");
const vmap = new Map((verification?.results || []).map((r) => [`${r.net}:${r.address}`.toLowerCase(), r]));
for (const [key, info] of Object.entries(m.txs)) {
  const [net, name, address] = key.split(":");
  const v = vmap.get(`${net}:${address}`.toLowerCase());
  L.push(`| ${NAME[net]} | ${name} | ${addr(net, address)} | ${tx(net, info.tx)} | ${v ? `[${v.status}](${v.link})` : "—"} |`);
}
L.push("");
L.push(
  `Coordinator configuration on Lasna: ${tx("lasna", m.lasna.configureTx)}. App registration on Base: ${tx("base", m.base.registerTx)}. ` +
    "The same address appears on two networks because the owner account had equal nonces there; they are distinct contracts.",
  "",
);

// One complete loop, traced end to end with the callback senders read from the chain.
const first = best?.r.renewals.find((r) => r.base && r.lasna && r.unichainTx);
if (first) {
  const probes = await c.coordinator.queryFilter(c.coordinator.filters.ProbeRequested(), first.lasna.block - 30, first.lasna.block);
  const probe = probes.at(-1);
  const uTx = await p.unichain.getTransaction(first.unichainTx);
  const bTx = await p.base.getTransaction(first.base.tx);
  const pTime = probe ? Number((await p.lasna.getBlock(probe.blockNumber)).timestamp) : null;
  L.push("## One complete loop: Reactive → callback → origin event → Reactive → callback", "");
  L.push("| # | Network | What happens | Transaction | Block time (UTC) |", "|---|---|---|---|---|");
  if (probe)
    L.push(`| 1 | Reactive Lasna | Cron tick → \`react()\` → \`ProbeRequested\` and a callback request | ${tx("lasna", probe.transactionHash)} | ${utc(pTime)} |`);
  L.push(
    `| 2 | Unichain Sepolia | **Callback** \`observe()\` through the Reactive callback proxy (\`to\` = \`${uTx.to}\`) → \`Observation\` seq ${first.seq} | ${tx("unichain", first.unichainTx)} | ${utc(first.observedAt)} |`,
  );
  L.push(`| 3 | Reactive Lasna | \`react()\` on that \`Observation\` log → \`RenewalRequested\` and a callback request | ${tx("lasna", first.lasna.tx)} | ${utc(first.lasna.time)} |`);
  L.push(
    `| 4 | Base Sepolia | **Callback** \`renew()\` through the Reactive callback proxy (\`to\` = \`${bTx.to}\`) → \`LeaseRenewed\` seq ${first.seq} | ${tx("base", first.base.tx)} | ${utc(first.base.time)} |`,
  );
  L.push("");
  L.push(
    `Official callback proxies (dev.reactive.network): Unichain Sepolia \`${NETWORKS.unichain.proxy}\`, Base Sepolia \`${NETWORKS.base.proxy}\`. ` +
      "The destination contracts accept a callback only from that proxy and only when its injected first argument is the BLACKOUT coordinator.",
    "",
  );
}

if (best) {
  const r = best.r;
  const done = r.renewals.filter((x) => x.base);
  const lat = r.latencyBlockTimeS;
  const legs = done.filter((x) => x.lasna).map((x) => ({ a: x.lasna.time - x.observedAt, b: x.base.time - x.lasna.time }));
  L.push("## Renewal campaign", "");
  L.push(
    `Report: [${best.f}](reports/public/${best.f}), ${r.started} → ${r.finished}. ` +
      `**${done.length} renewals confirmed on Base** (\`LeaseRenewed\` events counted on chain)` +
      (r.notDelivered?.length ? `; observations without a Base renewal: ${r.notDelivered.join(", ")}` : "") +
      ".",
    "",
  );
  L.push("Latency from the Unichain observation block to the Base renewal block (block timestamps of different chains: clocks differ by ±1–2 s, which is why a leg can read negative):", "");
  L.push("| n | median | p95 | max | median Unichain → Lasna | median Lasna → Base |", "|---|---|---|---|---|---|");
  L.push(`| ${lat.n} | ${lat.median} s | ${lat.p95} s | ${lat.max} s | ${median(legs.map((x) => x.a))} s | ${median(legs.map((x) => x.b))} s |`, "");
  if (r.balancesBefore && r.balancesAfter) {
    const spent = Number(r.balancesBefore.coordinator) - Number(r.balancesAfter.coordinator);
    L.push(
      `Coordinator balance on Lasna: ${r.balancesBefore.coordinator} → ${r.balancesAfter.coordinator} lREACT ` +
        `(${spent.toFixed(4)} lREACT during the campaign, ≈ ${(spent / done.length).toFixed(4)} lREACT per renewal including Cron ticks). ` +
        `Callback deposits: Unichain source ${r.balancesBefore.source} → ${r.balancesAfter.source} ETH; ` +
        `Base registry ${r.balancesBefore.registry} → ${r.balancesAfter.registry} ETH.`,
      "",
    );
  }
  // Why an observation did not renew: read the registry's own verdict on Base.
  const REASON = { 1: "duplicate/old seq", 2: "unknown dependency", 3: "future timestamp", 4: "source time backwards", 5: "stale data", 6: "invalid status", 7: "no new source data" };
  const verdict = new Map();
  const bBlocks = done.map((x) => x.base.block);
  if (bBlocks.length) {
    const from = Math.min(...bBlocks) - 3000,
      to = Math.max(...bBlocks) + 3000;
    const accepted = new Map();
    const progress = [];
    for (let a = from; a <= to; a += 2000)
      for (const l of await c.registry.queryFilter("*", a, Math.min(a + 1999, to))) {
        if (l.eventName === "AppRejected") verdict.set(Number(l.args.seq), `refused: ${REASON[Number(l.args.reason)] || l.args.reason}`);
        if (l.eventName === "ObservationAccepted") accepted.set(l.transactionHash, Number(l.args.seq));
        if (l.eventName === "RecoveryProgress") progress.push([l.transactionHash, `recovery step ${l.args[1]}/${l.args[2]}`]);
      }
    for (const [h, v] of progress) if (accepted.has(h) && !verdict.has(accepted.get(h))) verdict.set(accepted.get(h), v);
  }
  const why = (x) => (x.base ? `${x.base.time - x.observedAt} s` : verdict.get(x.seq) || "not delivered");
  const counts = {};
  for (const x of r.renewals.filter((y) => !y.base)) counts[why(x)] = (counts[why(x)] || 0) + 1;
  if (Object.keys(counts).length)
    L.push(
      `Observations without a renewal, as decided on Base: ${Object.entries(counts).map(([k, v]) => `${v} × ${k}`).join("; ")}. ` +
        "\"No new source data\" means the probe was alive but the demo feed had not published since the previous observation " +
        "(some feeder transactions timed out on our network); the registry correctly refuses to renew on unchanged data.",
      "",
    );
  L.push("<details><summary>All observations</summary>", "", "| seq | Unichain observation | Lasna react | Base renewal | latency or verdict |", "|---|---|---|---|---|");
  for (const x of r.renewals) L.push(`| ${x.seq} | ${tx("unichain", x.unichainTx)} | ${tx("lasna", x.lasna?.tx)} | ${tx("base", x.base?.tx)} | ${why(x)} |`);
  L.push("", "</details>", "");
}
const failed = [...observes, ...scenarios].filter((o) => o.r.error);
if (failed.length) {
  L.push("Failed or interrupted runs are kept, not hidden:", "");
  for (const o of failed) L.push(`- [${o.f}](reports/public/${o.f}): ${o.r.error}`);
  L.push("");
}

L.push("## Incident scenarios", "");
L.push(
  "Faults are injected by our own owner key and labelled `injected-fault`; nothing here is a real outage of Reactive or of a " +
    "data provider. User operations are signed by the borrower test key from the command line.",
  "",
);
if (!scenarios.length) L.push("No public scenario report yet.", "");
const leverNet = { "stop-observations": "unichain", invalid: "unichain", "renewal-stopped": "lasna", "stale-data": "unichain" };
// IGate.sol GateReasons (what statusOf returns), distinct from the registry's AppRejected codes above.
const GATE_REASON = { 1: "UNKNOWN_APP", 2: "NO_LEASE", 3: "EXPIRED", 4: "RECOVERING", 5: "CONFIG_MISMATCH", 6: "INVALID_STATUS" };
if (!scenarios.some(({ r }) => r.scenario === "stale-data"))
  L.push(
    "The scripted **stale-data** scenario was not run publicly: the test lREACT budget ran out after the three scenarios below. " +
      "The stale-data path did run on chain unscripted; see [Unscripted public episodes](#unscripted-public-episodes).",
    "",
  );
for (const { f, r } of scenarios) {
  L.push(`### ${r.scenario}: ${r.error ? "FAILED (" + r.error + ")" : "passed"}`, "", `Report: [${f}](reports/public/${f}).`, "");
  if (r.summary)
    L.push(
      `Lease closed ${secs(r.summary.windowAfterInjectionMs)} after the fault was injected, without any stop transaction; ` +
        `the fault lasted ${secs(r.summary.incidentMs)}; the lease reopened ${secs(r.summary.recoveryMs)} after restoration (K = ${m.params.k}).`,
      "",
    );
  L.push("| Step | Result | Transaction |", "|---|---|---|");
  for (const s of r.steps || []) {
    const net = ["fault-injected", "restored"].includes(s.step) ? leverNet[r.scenario] : "base";
    const res =
      s.status !== undefined
        ? s.status + (s.reason ? ` (${s.reason})` : "")
        : s.msAfterInjection !== undefined
          ? `after ${secs(s.msAfterInjection)}, gate reason ${GATE_REASON[s.reason] ?? s.reason}`
          : s.msAfterRestore !== undefined
            ? `after ${secs(s.msAfterRestore)}`
            : s.ms !== undefined
              ? `after ${secs(s.ms)}`
              : s.lever || "";
    const h = s.tx || s.hash;
    L.push(`| ${s.step} | ${res} | ${h ? tx(net, h) : "—"} |`);
  }
  L.push("");
}

// Historical facts read once from the registry (AppRejected / RecoveryStarted / ObservationAccepted on Base) and the ops log.
L.push("## Unscripted public episodes", "");
L.push(
  "Not injected faults and not scripted: what happened on chain after the renewal campaign, when we stopped feeding the demo source.",
  "",
  `- **Stale data.** The last source update was at 22:42:31 UTC on 4 December (source timestamp 1796424151). Probes kept ` +
    `observing, so the lease could not be renewed on unchanged data and expired at 22:49:31 (source time + 420 s). The next ` +
    `observation, seq 66, was refused by the registry with reason 5 \`STALE_DATA\` and started recovery: ` +
    `${tx("base", "0xce22c5a30f71c595497c54bf787d026d70237e9a35ba5dae7629052cd1258f17")} (22:49:53). Seq 66–83 were all refused ` +
    `as stale (18 refusals, e.g. seq 67 ${tx("base", "0xbea4ed9c0ad2d85967ab4d8419990242dfaa9b5f6aa0d6de63100d80af1444b4")}). ` +
    "No borrow was attempted during this episode, so it is evidence for the registry decision, not for a pool refusal.",
  `- **Budget exhaustion.** Observations stopped after seq 81 (23:17:02 UTC): the coordinator had spent its lREACT and Cron ` +
    `callbacks stopped. The lease stayed closed. We refunded the coordinator ` +
    `(${tx("lasna", "0x56656f7018dee736567395e0a217c339c06917acfbaae8c40603b8abc1769bfc")}) and called \`coverDebt()\` ` +
    `(${tx("lasna", "0x2c10b28461a997398f565a3e1624a8d8b29d518d3dc3bb20eecc5f3523a43a5c")}) at 01:07 UTC on 5 December; ` +
    `seq 82 followed within seconds.`,
  "",
);

L.push("## Operator log and mistakes", "");
L.push(
  "[ops-log.jsonl](reports/public/ops-log.jsonl) lists every owner transaction sent with the operator tool. On 2026-12-04 four " +
    "lever commands were sent without an argument by mistake; each set the nominal value (status valid, probe on, not paused), " +
    "so the state did not change. They appear on chain as `FaultInjection(…, false)` / `ProbeEnabled(true)` events and are " +
    "annotated `operator-error-no-op` in the log. The tool now refuses levers without an explicit value.",
  "",
);
L.push("## What this evidence does not show", "");
L.push(
  "- A browser-wallet extension on public networks: scenario user operations were signed by a test key from the command line.",
  "- Production timing: TTL, K and spacing were chosen for a short demo, not tuned for a real market.",
  "- Economic safety of the lending pool: test tokens, unaudited contracts, a demo dependency fed by our own key.",
  "- Continuous liveness: Cron ticks are billed continuously. When the coordinator balance runs out, renewals stop and the " +
    "lease expires by design (borrowing stops, repayment stays open) until the coordinator is refunded.",
  "",
);
fs.writeFileSync(OUT, L.join("\n"));
console.log("wrote", OUT);
process.exit(0);
