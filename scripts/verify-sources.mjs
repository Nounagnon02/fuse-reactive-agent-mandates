// Verifies deployed sources on Sourcify (supports Base Sepolia 84532, Unichain Sepolia 1301, Reactive Lasna 5318007).
//   npm run verify:sources [-- docs/deployments/testnet.json]
// Uses the exact standard-JSON input produced by scripts/compile.mjs and the creation transaction hashes.
import fs from "node:fs";
import solc from "solc";
import { compile } from "./compile.mjs";

const manifest = JSON.parse(fs.readFileSync(process.argv[2] || "docs/deployments/testnet.json", "utf8"));
compile();
const stdJsonInput = JSON.parse(fs.readFileSync("artifacts/build-input.json", "utf8"));
const compilerVersion = solc.version().replace(/\.Emscripten.*$/, "");
const API = "https://sourcify.dev/server";
const targets = [{ chainId: 5318007, address: manifest.coordinator, tx: manifest.coordinatorTx, id: "contracts/FuseCoordinator.sol:FuseCoordinator" }];
for (const [, m] of Object.entries(manifest.networks)) {
  targets.push({ chainId: m.chainId, address: m.vault, tx: m.vaultTx, id: "contracts/FuseVault.sol:FuseVault" });
  targets.push({ chainId: m.chainId, address: m.token, tx: m.tokenTx, id: "contracts/TestToken.sol:TestToken" });
}
const results = [];
for (const t of targets) {
  const res = await fetch(`${API}/v2/verify/${t.chainId}/${t.address}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stdJsonInput, compilerVersion, contractIdentifier: t.id, creationTransactionHash: t.tx }),
  });
  const body = await res.json().catch(() => ({}));
  let status = body.verificationId ? "pending" : body.customCode || `HTTP ${res.status}`;
  if (body.verificationId) {
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const j = await (await fetch(`${API}/v2/verify/${body.verificationId}`)).json();
      if (j.isJobCompleted) {
        status = j.contract?.match || j.error?.customCode || "completed";
        break;
      }
    }
  }
  results.push({ ...t, status, link: `https://repo.sourcify.dev/${t.chainId}/${t.address}` });
  console.log(t.chainId, t.address, t.id, "->", status);
}
fs.mkdirSync("docs/deployments", { recursive: true });
fs.writeFileSync("docs/deployments/source-verification.json", JSON.stringify({ date: new Date().toISOString(), compilerVersion, results }, null, 2));
