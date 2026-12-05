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
const first = best?.r.renewals.find((r) => r.base && r.lasna);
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
  L.push("Latency from the Unichain observation block to the Base renewal block (block timestamps of different chains, ±1–2 s):", "");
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
  L.push("<details><summary>All renewals</summary>", "", "| seq | Unichain observation | Lasna react | Base renewal | latency |", "|---|---|---|---|---|");
  for (const x of r.renewals)
    L.push(
      `| ${x.seq} | ${tx("unichain", x.unichainTx)} | ${tx("lasna", x.lasna?.tx)} | ${tx("base", x.base?.tx)} | ${x.base ? x.base.time - x.observedAt + " s" : "not delivered"} |`,
    );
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
          ? `after ${secs(s.msAfterInjection)}, reason code ${s.reason}`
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
