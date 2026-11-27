import "dotenv/config";
import assert from "node:assert/strict";
import fs from "node:fs";
const base = `http://127.0.0.1:${process.env.PORT || 4173}`;
const call = async (path, data) => {
  const r = await fetch(
    base + "/api/" + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  const body = await r.json();
  if (!r.ok) throw Error(JSON.stringify(body));
  return body;
};
await call("reset", {});
await call("pay", { amount: "10", chain: 0 });
let s = await call("state");
assert.equal(s.vaults[0].spent, "10.0");
await call("pay", { amount: "10", chain: 0, attack: true });
s = await call("state");
assert.equal(s.vaults[0].revoked, true);
assert.equal(s.vaults[1].revoked, false);
await call("relay", {});
s = await call("state");
assert.equal(s.vaults[1].revoked, true);
const denied = await fetch(base + "/api/pay", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ amount: "1", chain: 1 }),
});
assert.equal(denied.status, 400);
const forgedOrigin = await fetch(base + "/api/reset", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Origin: "https://untrusted.example",
  },
  body: "{}",
});
assert.equal(forgedOrigin.status, 403);
fs.writeFileSync(
  "docs/reports/api-smoke.json",
  JSON.stringify(
    { date: new Date().toISOString(), passed: true, evidence: s },
    null,
    2,
  ),
);
console.log(
  "API smoke: paiement, incident, propagation, refus et origine vérifiés.",
);
