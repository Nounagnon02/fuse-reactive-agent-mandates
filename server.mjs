import "dotenv/config";
import express from "express";
import fs from "node:fs";
const { boot, pay, relay, reset, state, emergency } = await import(
  process.env.FUSE_MODE === "testnet" ? "./lib/testnet.mjs" : "./lib/local.mjs"
);
import { infer, configured } from "./lib/agent.mjs";
const e = await boot();
const port = Number(process.env.PORT || 4173);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw Error("PORT invalide");
const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  if (!allowedHosts.includes(req.headers.host)) return res.sendStatus(403);
  next();
});
app.use((req, res, next) => {
  if (req.method === "POST" && !req.is("application/json"))
    return res.status(415).json({ error: "Une requête JSON est requise." });
  next();
});
app.use(express.json({ limit: "24kb" }));
app.use((req, res, next) => {
  if (
    req.method !== "GET" &&
    req.headers.origin &&
    !allowedHosts.map((host) => "http://" + host).includes(req.headers.origin)
  )
    return res.sendStatus(403);
  res.set("X-Content-Type-Options", "nosniff");
  res.set(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
  );
  next();
});
app.use(express.static("public"));
let queue = Promise.resolve();
const mutate = (fn) => (req, res) => {
  const work = queue.then(() => fn(req));
  queue = work.catch(() => {});
  work
    .then((x) => res.json(x ?? { ok: true }))
    .catch((err) =>
      res
        .status(err.status || 400)
        .json({ error: err.shortMessage || err.message }),
    );
};
app.get("/api/state", async (req, res) =>
  res.json({ ...(await state(e)), aiConfigured: configured() }),
);
app.post(
  "/api/reset",
  mutate((req) => reset(e, req.body)),
);
app.post(
  "/api/emergency",
  mutate(() => emergency(e)),
);
app.post(
  "/api/pay",
  mutate(async (req) => {
    const r = await pay(e, req.body);
    return { hash: r.hash };
  }),
);
app.post(
  "/api/relay",
  mutate(() => relay(e)),
);
app.post(
  "/api/invoice",
  mutate(async (req) => {
    fs.mkdirSync("data", { recursive: true });
    const record = (run) =>
      fs.appendFileSync(
        "data/ai-runs.jsonl",
        JSON.stringify({
          time: new Date().toISOString(),
          sessionId: e.sid,
          invoice: req.body.text,
          ...run,
        }) + "\n",
      );
    let run;
    try {
      run = await infer(req.body.text, await state(e));
    } catch (error) {
      e.log("ModelRejected", "IA", null, error.message);
      record({
        error: error.message,
        raw: error.raw,
        model: error.model,
        durationMs: error.durationMs,
      });
      throw error;
    }
    e.log(
      "ModelDecision",
      "IA",
      null,
      run.result.explanation || run.result.decision,
    );
    if (run.result.decision === "pay") {
      try {
        const receipt = await pay(e, run.result);
        run.hash = receipt.hash;
        const names = receipt.logs.map((log) => {
          try {
            return e.chains[run.result.chain].vault.interface.parseLog(log)
              ?.name;
          } catch {
            return null;
          }
        });
        run.paymentStatus = names.includes("PaymentExecuted")
          ? "executed"
          : names.includes("SecurityIncident")
            ? "revoked"
            : "rejected";
      } catch (error) {
        run.paymentStatus = "rejected";
        run.paymentError = error.shortMessage || error.message;
        e.log(
          "PaymentBlocked",
          e.chains[run.result.chain].chainId,
          null,
          run.paymentError,
        );
      }
    } else run.paymentStatus = "clarification";
    record(run);
    return run;
  }),
);
app.get("/api/export", async (req, res) => {
  const runs = fs.existsSync("data/ai-runs.jsonl")
    ? fs
        .readFileSync("data/ai-runs.jsonl", "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line))
        .filter((run) => run.sessionId === e.sid)
    : [];
  res
    .attachment("fuse-evidence.json")
    .json({ ...(await state(e)), aiRuns: runs });
});
app.use((err, req, res, next) =>
  res
    .status(err.status || 500)
    .json({ error: err.shortMessage || err.message }),
);
app.listen(port, "127.0.0.1", (error) => {
  if (error) throw error;
  console.log(
    `FUSE: http://127.0.0.1:${port} — mode ${process.env.FUSE_MODE || "local"}`,
  );
});
