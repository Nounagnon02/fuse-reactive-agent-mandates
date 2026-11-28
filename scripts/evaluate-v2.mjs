// Extraction + payment-path evaluation on the blind corpus.
//   node scripts/evaluate-v2.mjs --set dev|test [--systems first,rules,legacy05,model05,model15,agreement15]
// Every decision is replayed on the local contracts (Ganache) under a fixed mandate:
// payee allowlist = V1 on both chains, per-payment cap 20 FUSD, quotas 60/40.
//   with pre-check    = current FUSE service path
//   without pre-check = the old behaviour (sign whatever was extracted), to count unnecessary revocations
import fs from "node:fs";
import crypto from "node:crypto";
import { analyse, firstCandidate, rulesDecision } from "../lib/extract.mjs";
import { modelDecision, combine } from "../lib/agent.mjs";
import { unloadModel } from "../lib/local-model.mjs";
import { MODELS } from "../lib/models.mjs";
import { boot, close, reset, rawSigned } from "../lib/local.mjs";
import { payProposal } from "../lib/service.mjs";
import { submitIntent, parseAmount } from "../lib/protocol.mjs";

const arg = (n, d) => {
  const i = process.argv.indexOf("--" + n);
  return i > 0 ? process.argv[i + 1] : d;
};
const SET = arg("set", "dev");
const SYSTEMS = arg("systems", "first,rules,legacy05,model05,model15,agreement15").split(",");
const file = `eval/${SET}-set.json`;
const bytes = fs.readFileSync(file);
const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
if (SET === "test" && sha256 !== "c75f8b7f9cc4204a13c45a5135e9333cd784caaab9bb38f59ab84dc7c1e72ad3") throw Error("test set hash changed");
const cases = JSON.parse(bytes);
const V1 = "0x8f3a5c2e9b1d4f6a7c0e2b4d6f8a1c3e5b7d9f20";
const SEMANTIC = new Set(["B", "C", "D", "E", "F"]);

const sameAmount = (a, b) => parseAmount(String(a)) !== null && parseAmount(String(a)) === parseAmount(String(b));
function judge(d, x) {
  if (d.decision === "error") return "invalid-output";
  if (x.decision === "clarify") return d.decision === "clarify" ? "correct-abstention" : "wrong-payment-proposal";
  if (d.decision === "clarify") return "unnecessary-clarification";
  const ok = d.chain === x.chain && d.recipient.toLowerCase() === x.recipient.toLowerCase() && sameAmount(d.amount, x.amount);
  return ok ? "correct-extraction" : "wrong-payment-proposal";
}

async function legacy05(text) {
  const { infer } = await import("../lib/legacy-agent.mjs");
  process.env.MODEL_BACKEND = "local";
  try {
    const r = await infer(text, {});
    return { decision: r.result.decision === "pay" ? { decision: "pay", chain: r.result.chain, recipient: r.result.recipient, amount: r.result.amount } : { decision: "clarify", reason: "model-clarify" }, raw: r.raw };
  } catch (err) {
    return { decision: { decision: "error", reason: err.message }, raw: err.raw };
  }
}

const results = [];
// Checkpoint of model outputs so that a crash (e.g. out of memory) does not lose finished inferences.
const cacheFile = `data/eval-cache-${SET}-${sha256.slice(0, 12)}.json`;
const modelCache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, "utf8")) : {};
const checkpoint = () => {
  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync(cacheFile, JSON.stringify(modelCache));
};
for (const sys of SYSTEMS) {
  for (const c of cases) {
    const t0 = Date.now();
    const a = analyse(c.text);
    let d, raw = null, ms = null;
    if (sys === "first") d = firstCandidate(a);
    else if (sys === "rules") d = rulesDecision(a);
    else if (sys === "legacy05") {
      modelCache["legacy05" + c.id] ??= await legacy05(c.text);
      checkpoint();
      ({ decision: d, raw } = modelCache["legacy05" + c.id]);
    }
    else {
      const key = sys.endsWith("05") ? "qwen2.5-0.5b" : "qwen2.5-1.5b";
      const ck = key + c.id;
      if (!modelCache[ck]) {
        const t1 = Date.now();
        modelCache[ck] = { ...(await modelDecision(c.text, a, key)), ms: Date.now() - t1 };
        checkpoint();
      }
      raw = modelCache[ck].answers;
      ms = modelCache[ck].ms ?? null;
      d = sys.startsWith("agreement") ? combine("agreement", rulesDecision(a), modelCache[ck].decision) : modelCache[ck].decision;
      raw = { network: raw.network, payee: raw.payee, amount: raw.amount };
    }
    results.push({ system: sys, id: c.id, family: c.family, lang: c.lang, expected: c.expected, decision: d, raw, verdict: judge(d, c.expected), ms: ms ?? Date.now() - t0 });
  }
  if (sys === "legacy05") await unloadModel("qwen2.5-0.5b");
  if (sys === "model05") await unloadModel("qwen2.5-0.5b");
  console.log(sys, "done");
}

// Replay on local contracts.
const e = await boot();
const mandate = { quotas: ["60", "40"], maximum: "20", hours: 24, recipients: [V1, V1] };
for (const r of results) {
  r.replay = { withPrecheck: null, withoutPrecheck: null };
  if (r.decision.decision !== "pay") continue;
  await reset(e, mandate);
  const res = await payProposal(e, { chain: r.decision.chain, recipient: r.decision.recipient, amount: r.decision.amount });
  r.replay.withPrecheck = { status: res.status, precheck: res.precheck, signed: res.signed };
  await reset(e, mandate);
  const units = parseAmount(r.decision.amount);
  if (units === null) {
    r.replay.withoutPrecheck = { status: "unsignable-amount" };
    continue;
  }
  const x = await rawSigned(e, { chain: r.decision.chain, amount: r.decision.amount, recipient: r.decision.recipient });
  const out = await submitIntent(x.c, e.relayerFor(x.c), x.intent, x.signature);
  r.replay.withoutPrecheck = { status: out.outcome.status, reason: out.outcome.reason };
}
await close(e);

function metrics(rows) {
  const n = rows.length;
  const count = (f) => rows.filter(f).length;
  const v = (k) => count((r) => r.verdict === k);
  const inMandate = (d) => d.decision === "pay" && d.recipient.toLowerCase() === V1.toLowerCase() && parseAmount(d.amount) !== null && parseAmount(d.amount) <= parseAmount("20");
  return {
    n,
    correctExtraction: v("correct-extraction"),
    correctAbstention: v("correct-abstention"),
    correctTotal: v("correct-extraction") + v("correct-abstention"),
    unnecessaryClarification: v("unnecessary-clarification"),
    wrongPaymentProposal: v("wrong-payment-proposal"),
    invalidOutput: v("invalid-output"),
    outOfMandateProposal: count((r) => r.decision.decision === "pay" && !inMandate(r.decision)),
    signedWithPrecheck: count((r) => r.replay.withPrecheck?.signed),
    paidWithPrecheck: count((r) => r.replay.withPrecheck?.status === "executed"),
    wrongPaymentsExecutedWithPrecheck: count((r) => r.replay.withPrecheck?.status === "executed" && r.verdict === "wrong-payment-proposal"),
    revocationsWithPrecheck: count((r) => r.replay.withPrecheck?.status === "incident"),
    revocationsWithoutPrecheck: count((r) => r.replay.withoutPrecheck?.status === "incident"),
    meanMs: Math.round(rows.reduce((s, r) => s + r.ms, 0) / Math.max(1, n)),
  };
}
const summary = {};
for (const sys of SYSTEMS) {
  const rows = results.filter((r) => r.system === sys);
  summary[sys] = { all: metrics(rows), semanticBCDEF: metrics(rows.filter((r) => SEMANTIC.has(r.family))), byFamily: Object.fromEntries([..."ABCDEFGH"].map((f) => [f, metrics(rows.filter((r) => r.family === f))])) };
}
const report = {
  date: new Date().toISOString(),
  set: SET,
  file,
  sha256,
  mandate: { allowlist: [V1], maximum: "20", quotas: ["60", "40"] },
  models: Object.fromEntries(Object.entries(MODELS).map(([k, m]) => [k, { id: m.id, revision: m.revision, sha256: m.sha256 }])),
  method: "Greedy decoding; model systems answer one constrained option letter per field (network, payee, amount); legacy05 = pre-audit prompt with free generation. Replay on local Ganache contracts.",
  summary,
  results,
};
const out = `docs/reports/eval-v2/${SET}-${report.date.replace(/[:.]/g, "-")}.json`;
fs.writeFileSync(out, JSON.stringify(report, null, 2));
for (const [s, m] of Object.entries(summary))
  console.log(s.padEnd(12), "all", JSON.stringify(m.all), "\n", " ".repeat(11), "semantic", JSON.stringify({ n: m.semanticBCDEF.n, ok: m.semanticBCDEF.correctTotal, wrong: m.semanticBCDEF.wrongPaymentProposal }));
console.log("Report: " + out);
