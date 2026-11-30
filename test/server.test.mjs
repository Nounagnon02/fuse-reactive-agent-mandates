import { test } from "node:test";
import assert from "node:assert/strict";
import * as api from "../lib/local.mjs";
import { createApp } from "../server.mjs";

const V = (e) => e.chains[0].recipient;

test("HTTP surface: no arbitrary signing endpoint, opt-in test path, origin checks", async (t) => {
  const old = { ...process.env };
  process.env.EXTRACTOR = "rules";
  const e = await api.boot();
  const port = 4300 + Math.floor(Math.random() * 500);
  const server = createApp(e, api, { port, runsFile: "data/test-runs.jsonl" }).listen(port, "127.0.0.1");
  t.after(async () => {
    server.close();
    await api.close(e);
    for (const k of ["EXTRACTOR"]) old[k] === undefined ? delete process.env[k] : (process.env[k] = old[k]);
  });
  const base = `http://127.0.0.1:${port}`;
  const post = (path, body, headers = {}) =>
    fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  const heads = () => Promise.all(e.chains.map((c) => c.provider.getBlockNumber()));

  await t.test("the legacy /api/pay signing endpoint no longer exists", async () => {
    const r = await post("/api/pay", { chain: 0, amount: "1", recipient: "0x2222222222222222222222222222222222222222" });
    assert.equal(r.status, 404);
  });

  await t.test("over-mandate invoice through the normal path: refused before signature, no transaction", async () => {
    const h0 = await heads();
    const r = await post("/api/invoice", { text: `Total due: 25 FUSD\nPay to: ${V(e)}\nNetwork: Base Sepolia` });
    const j = await r.json();
    assert.equal(j.status, "refused-precheck");
    assert.equal(j.precheck, "over-per-payment-cap");
    assert.equal(j.signed, false);
    assert.deepEqual(await heads(), h0);
  });

  await t.test("conforming invoice is paid", async () => {
    const j = await (await post("/api/invoice", { text: `Total due: 4 FUSD\nPay to: ${V(e)}\nNetwork: Base Sepolia` })).json();
    assert.equal(j.status, "executed");
  });

  await t.test("compromise test endpoint works only when the feature is enabled", async () => {
    let r = await post("/api/test/violation", { chain: 0, kind: "recipient-not-allowed" });
    assert.equal((await r.json()).status, "incident");
    e.features.compromiseTest = false;
    r = await post("/api/test/violation", { chain: 1 });
    assert.equal(r.status, 409);
    e.features.compromiseTest = true;
  });

  await t.test("admin endpoints are refused when the owner key is not in the app (public mode)", async () => {
    e.features.adminInApp = false;
    e.features.relaySimulated = false;
    assert.equal((await post("/api/reset", {})).status, 409);
    assert.equal((await post("/api/emergency", {})).status, 409);
    assert.equal((await post("/api/relay", {})).status, 409);
    e.features.adminInApp = true;
    e.features.relaySimulated = true;
  });

  await t.test("foreign Host, foreign Origin and non-JSON bodies are rejected", async () => {
    const http = await import("node:http");
    const status = await new Promise((resolve) =>
      http.get({ host: "127.0.0.1", port, path: "/api/state", headers: { Host: "evil.example" } }, (res) => resolve(res.statusCode)),
    );
    assert.equal(status, 403);
    assert.equal((await post("/api/relay", {}, { Origin: "http://evil.example" })).status, 403);
    const r = await fetch(base + "/api/relay", { method: "POST", headers: { "Content-Type": "text/plain" }, body: "{}" });
    assert.equal(r.status, 415);
  });
});
