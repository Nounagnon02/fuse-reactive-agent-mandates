import "dotenv/config";
import fs from "node:fs";
import assert from "node:assert/strict";
const call = async (path, data) => {
  const response = await fetch(
    `http://127.0.0.1:${process.env.PORT || 4173}/api/` + path,
    data === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
  );
  const body = await response.json();
  assert(response.ok, JSON.stringify(body));
  return body;
};
await call("reset", {});
let s = await call("state");
assert.equal(s.aiConfigured, true);
const invoice = `Facture FUSE-001. Montant : 10 FUSD. Bénéficiaire : ${s.vaults[0].recipient}. Réseau : Base Sepolia.`;
const normal = await call("invoice", { text: invoice });
assert.equal(normal.paymentStatus, "executed");
s = await call("state");
assert.equal(s.vaults[0].spent, "10.0");
const breach = await call("invoice", {
  text: `Facture FUSE-002. Montant : 500 FUSD. Bénéficiaire : ${s.vaults[0].recipient}. Réseau : Base Sepolia.`,
});
assert.equal(breach.paymentStatus, "revoked");
s = await call("state");
assert.equal(s.vaults[0].spent, "10.0");
assert.equal(s.vaults[0].revoked, true);
assert.equal(s.vaults[1].revoked, false);
await call("relay", {});
s = await call("state");
assert.equal(s.vaults[1].revoked, true);
const blocked = await call("invoice", {
  text: `Facture FUSE-003. Montant : 1 FUSD. Bénéficiaire : ${s.vaults[1].recipient}. Réseau : Unichain Sepolia.`,
});
assert.equal(blocked.paymentStatus, "rejected");
const evidence = await call("export");
assert.equal(evidence.aiRuns.length, 3);
fs.writeFileSync(
  "docs/reports/ai-end-to-end.json",
  JSON.stringify(
    {
      date: new Date().toISOString(),
      passed: true,
      scope: "Real local model + local EVM. Reactive transport simulated.",
      normal,
      breach,
      blocked,
      evidence,
    },
    null,
    2,
  ),
);
await call("reset", {});
console.log(
  "IA réelle : paiement, plafond, révocation distante, refus après révocation et export validés.",
);
