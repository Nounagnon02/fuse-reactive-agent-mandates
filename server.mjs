// FUSE local control server (binds to 127.0.0.1 only).
// The invoice service signs ONLY after extraction, validation and the deterministic pre-check.
// There is no endpoint that signs an arbitrary intent. The compromise scenario is a separate,
// explicitly labelled and opt-in test endpoint.
import express from "express";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { loadServiceEnv } from "./lib/config.mjs";
import { infer, configured, strategy, modelKey } from "./lib/agent.mjs";
import { MODELS } from "./lib/models.mjs";
import { payProposal, signedViolation } from "./lib/service.mjs";

export function createApp(e, api, { port, runsFile = "data/ai-runs.jsonl" } = {}) {
  const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    if (!allowedHosts.includes(req.headers.host)) return res.sendStatus(403);
    next();
  });
  app.use((req, res, next) => {
    if (req.method === "POST" && !req.is("application/json"))
      return res.status(415).json({ error: "A JSON request is required." });
    next();
  });
  app.use(express.json({ limit: "24kb" }));
  app.use((req, res, next) => {
    if (req.method !== "GET" && req.headers.origin && !allowedHosts.map((h) => "http://" + h).includes(req.headers.origin))
      return res.sendStatus(403);
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Referrer-Policy", "no-referrer");
    res.set(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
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
      .catch((err) => res.status(err.status || 400).json({ error: err.shortMessage || err.message, code: err.code }));
  };
  const feature = (name, message) => (req, res, next) =>
    e.features?.[name] ? next() : res.status(409).json({ error: message, code: "feature-disabled" });

  app.get("/api/state", async (req, res, next) => {
    try {
      const m = MODELS[modelKey()];
      res.json({ ...(await api.state(e)), aiConfigured: configured(), extractor: strategy(), model: strategy() === "rules" ? null : { id: m.id, revision: m.revision } });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    "/api/reset",
    feature("adminInApp", "Mandates are created with the owner admin tool in public mode: npm run admin -- create-session"),
    mutate((req) => api.reset(e, req.body)),
  );
  app.post(
    "/api/emergency",
    feature("adminInApp", "Manual stop uses the owner admin tool in public mode: npm run admin -- revoke"),
    mutate(() => api.emergency(e)),
  );
  app.post(
    "/api/relay",
    feature("relaySimulated", "Public callbacks are delivered by Reactive Network; there is no simulated relay."),
    mutate(() => api.relay(e)),
  );
  app.post(
    "/api/test/violation",
    feature("compromiseTest", "The compromise test scenario is disabled (set FUSE_COMPROMISE_TEST=1 to enable it)."),
    mutate((req) =>
      signedViolation(e, {
        chain: Number(req.body.chain) === 1 ? 1 : 0,
        kind: String(req.body.kind || "recipient-not-allowed"),
      }),
    ),
  );

  app.post(
    "/api/invoice",
    mutate(async (req) => {
      const text = req.body.text;
      const record = (run) => {
        fs.mkdirSync("data", { recursive: true });
        fs.appendFileSync(
          runsFile,
          JSON.stringify({ time: new Date().toISOString(), mode: e.mode, sessionId: e.sid, invoice: text, ...run }) + "\n",
        );
      };
      let run;
      try {
        run = await infer(text);
      } catch (error) {
        e.log?.("ModelRejected", null, null, error.message, { reason: "invalid-model-output" });
        const failed = { status: "invalid-model-output", error: error.message, raw: error.raw, model: error.model, durationMs: error.durationMs };
        record(failed);
        if (error.status) throw error;
        return failed;
      }
      const response = {
        strategy: run.strategy,
        rules: run.rules,
        modelDecision: run.modelDecision,
        model: run.model,
        durationMs: run.durationMs,
        raw: run.raw,
        candidates: run.candidates,
        proposal: run.result,
      };
      if (run.result.decision !== "pay") {
        e.log?.("Clarification", null, null, run.result.explanation || "clarification requested", { reason: run.result.reason || "clarify" });
        Object.assign(response, { status: "clarification", signed: false });
      } else {
        e.log?.("ModelProposal", e.chains[run.result.chain]?.chainId ?? null, null, `${run.result.amount} FUSD -> ${run.result.recipient}`);
        Object.assign(response, await payProposal(e, run.result));
      }
      record(response);
      return response;
    }),
  );

  app.get("/api/export", async (req, res, next) => {
    try {
      const runs = fs.existsSync(runsFile)
        ? fs
            .readFileSync(runsFile, "utf8")
            .trim()
            .split("\n")
            .filter(Boolean)
            .map((line) => JSON.parse(line))
            .filter((run) => run.sessionId === e.sid)
        : [];
      res.attachment("fuse-evidence.json").json({ exportedAt: new Date().toISOString(), ...(await api.state(e)), aiRuns: runs });
    } catch (err) {
      next(err);
    }
  });
  app.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.shortMessage || err.message }));
  return app;
}

async function main() {
  loadServiceEnv();
  const mode = process.env.FUSE_MODE === "testnet" ? "testnet" : "local";
  const api = await import(mode === "testnet" ? "./lib/testnet.mjs" : "./lib/local.mjs");
  const e = await api.boot();
  const port = Number(process.env.PORT || 4173);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error("Invalid PORT");
  createApp(e, api, { port }).listen(port, "127.0.0.1", (error) => {
    if (error) throw error;
    console.log(`FUSE: http://127.0.0.1:${port} — mode ${mode}`);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
