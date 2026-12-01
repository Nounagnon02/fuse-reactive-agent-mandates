// Verifies BLACKOUT sources on Sourcify (Unichain Sepolia 1301, Base Sepolia 84532, Reactive Lasna 5318007).
//   node scripts/blackout/verify-sources.mjs [manifest]   (default docs/blackout/deployments/testnet.json)
import fs from "node:fs";
import solc from "solc";
import { compile } from "../compile.mjs";

const m = JSON.parse(fs.readFileSync(process.argv[2] || "docs/blackout/deployments/testnet.json", "utf8"));
compile();
const stdJsonInput = JSON.parse(fs.readFileSync("artifacts/build-input.json", "utf8"));
const compilerVersion = solc.version().replace(/\.Emscripten.*$/, "");
const chain = { unichain: 1301, base: 84532, lasna: 5318007 };
const file = (n) => (["FreshnessGate", "NaiveGate"].includes(n) ? "ControlGates" : n);
const results = [];
for (const [key, info] of Object.entries(m.txs)) {
  const [net, name, address] = key.split(":");
  const res = await fetch(`https://sourcify.dev/server/v2/verify/${chain[net]}/${address}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stdJsonInput, compilerVersion, contractIdentifier: `contracts/blackout/${file(name)}.sol:${name}`, creationTransactionHash: info.tx }),
  });
  const body = await res.json().catch(() => ({}));
  let status = body.verificationId ? "pending" : body.customCode || `HTTP ${res.status}`;
  for (let i = 0; body.verificationId && i < 40; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const j = await (await fetch(`https://sourcify.dev/server/v2/verify/${body.verificationId}`)).json();
    if (j.isJobCompleted) {
      status = j.contract?.match || j.error?.customCode || "completed";
      break;
    }
  }
  results.push({ net, name, address, status, link: `https://repo.sourcify.dev/${chain[net]}/${address}` });
  console.log(net, name, address, "->", status);
}
fs.writeFileSync("docs/blackout/deployments/source-verification.json", JSON.stringify({ date: new Date().toISOString(), compilerVersion, results }, null, 2));
