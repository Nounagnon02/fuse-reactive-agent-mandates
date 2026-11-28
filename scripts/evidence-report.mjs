// Builds docs/PUBLIC_EVIDENCE.md from public loop reports (docs/reports/public/loops-*.json).
//   node scripts/evidence-report.mjs [reports...] [--out docs/PUBLIC_EVIDENCE.md]
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const oi = args.indexOf("--out");
const out = oi >= 0 ? args[oi + 1] : "docs/PUBLIC_EVIDENCE.md";
let files = args.filter((a, i) => a.endsWith(".json") && i !== oi + 1);
if (!files.length) files = fs.readdirSync("docs/reports/public").filter((f) => f.startsWith("loops-")).map((f) => path.join("docs/reports/public", f));
const EXP = { 84532: "https://sepolia.basescan.org", 1301: "https://sepolia.uniscan.xyz", 5318007: "https://lasna.reactscan.net" };
const reports = files.map((f) => ({ file: f, ...JSON.parse(fs.readFileSync(f, "utf8")) }));
const loops = reports.flatMap((r) => r.loops.map((l) => ({ ...l, file: r.file, tag: r.tag || "testnet" })));
const tag = [...new Set(loops.map((l) => l.tag))];
const link = (s) => (s?.tx && EXP[s.chainId] ? `[${s.tx.slice(0, 10)}…](${EXP[s.chainId]}/tx/${s.tx})` : s?.tx ? s.tx.slice(0, 10) + "…" : "—");
const q = (xs, p) => {
  const v = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b);
  if (!v.length) return null;
  return v[Math.min(v.length - 1, Math.ceil(p * v.length) - 1)];
};
const med = (xs) => {
  const v = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b);
  if (!v.length) return null;
  return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
};
let md = `# Public evidence\n\nGenerated ${new Date().toISOString()} from ${files.map((f) => "`" + f + "`").join(", ")}.\n`;
if (tag.some((t) => t !== "testnet")) md += `\n> **WARNING: these loops come from \`${tag.join(", ")}\` (local rehearsal with a simulated relay). They are NOT public evidence.**\n`;
const dirs = [...new Set(loops.map((l) => l.direction))];
md += `\n## Measurements\n\nWall-clock times are measured by the harness machine (polling every ${reports[0]?.pollMs ?? "?"} ms, so resolution ≈ poll interval + RPC latency). Block times are seconds from each chain's own block timestamps; comparing timestamps across chains assumes their clocks agree (they are independent networks).\n\n| Direction | Loops | Complete | Failures | Incident → revoked read (wall, median / p95) | Incident → Lasna (block s, median) | Incident → callback (block s, median) | Max exposure per loop | Transferred during window (total) |\n|---|---|---|---|---|---|---|---|---|\n`;
for (const d of dirs) {
  const L = loops.filter((l) => l.direction === d);
  const ok = L.filter((l) => !l.errors.length && l.latency?.wallIncidentToRevokedReadMs);
  const w = ok.map((l) => l.latency.wallIncidentToRevokedReadMs);
  md += `| ${d} | ${L.length} | ${ok.length} | ${L.length - ok.length} | ${med(w) ?? "—"} ms / ${q(w, 0.95) ?? "—"} ms | ${med(ok.map((l) => l.latency.blockTimeIncidentToLasnaS)) ?? "—"} | ${med(ok.map((l) => l.latency.blockTimeIncidentToCallbackS)) ?? "—"} | ${[...new Set(L.map((l) => l.exposure?.remoteQuotaRemainingAtIncident))].join(", ")} FUSD (remaining remote quota, a bound, not a loss) | ${L.reduce((s, l) => s + Number(l.exposure?.transferredDuringWindow || 0), 0)} FUSD over ${L.length} race probes |\n`;
}
const fail = loops.filter((l) => l.errors.length);
if (fail.length) md += `\nFailures and anomalies:\n\n${fail.map((l) => `- loop ${l.n} (${l.direction}, session \`${l.sid?.slice(0, 12)}…\`): ${l.errors.join("; ")}`).join("\n")}\n`;
md += `\n## Step-by-step evidence (first complete loop per direction)\n`;
for (const d of dirs) {
  const l = loops.find((x) => x.direction === d && !x.errors.length) || loops.find((x) => x.direction === d);
  if (!l) continue;
  md += `\n### ${d} — session \`${l.sid}\`\n\n| Step | Network | Transaction | Block | Result |\n|---|---|---|---|---|\n`;
  const s = l.steps;
  const row = (name, st, result) => (st ? `| ${name} | ${st.network ?? ""} | ${link(st)} | ${st.block ?? "—"} | ${result} |\n` : "");
  md += row("Conforming payment", s.payment, s.payment?.status);
  md += row("Signed violation (test scenario) → SecurityIncident, no transfer", s.incident, `${s.incident?.status} (${s.incident?.reason})`);
  md += row("Remote conforming payment during the window (race probe)", s.raceProbe, s.raceProbe?.status);
  md += row("Reactive coordinator react() → RevocationRequested", s.reactive, `${s.reactive?.requests ?? "?"} callback request(s)`);
  md += row("Callback revoke() on the remote vault → SessionRevoked", s.callback, "delivered");
  if (s.revokedRead) md += `| Remote \`sessions(sid).revoked\` read | ${s.revokedRead.network} | contract read | — | true |\n`;
  if (s.refusedBeforeSignature) md += `| New payment through the service | ${s.refusedBeforeSignature.network} | none (no signature) | — | ${s.refusedBeforeSignature.status}: ${s.refusedBeforeSignature.precheck} |\n`;
  md += row("Signed retry sent on-chain anyway", s.refusedOnChain, `receipt status ${s.refusedOnChain?.receiptStatus} (reverted)`);
}
md += `\nA callback request is not a delivery; a successful receipt is not necessarily a payment: each row above is backed by a decoded event or a contract read.\n`;
fs.writeFileSync(out, md);
console.log("Wrote " + out + " (" + loops.length + " loops)");
