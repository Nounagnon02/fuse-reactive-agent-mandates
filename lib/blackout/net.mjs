// Network context for BLACKOUT public scripts (testnet or tagged rehearsal). Owner key only when asked.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import dotenv from "dotenv";
import { JsonRpcProvider, FetchRequest, Wallet, NonceManager, Contract } from "ethers";
import { RPC, NETWORKS, loadProjectEnv } from "../config.mjs";

export const TAG = () => process.env.FUSE_STATE_TAG || "testnet";
export const manifestPath = () => process.env.BLACKOUT_MANIFEST || (TAG() === "testnet" ? "docs/blackout/deployments/testnet.json" : `data/blackout-${TAG()}-manifest.json`);
export const reportDir = () => (TAG() === "testnet" ? "docs/blackout/reports/public" : `data/blackout-${TAG()}-reports`);
const secrets = () => process.env.FUSE_SECRETS_DIR || path.join(os.homedir(), ".config", "fuse-testnet");
const abi = (n) => JSON.parse(fs.readFileSync(`artifacts/${n}.json`, "utf8")).abi;

export function loadKeys({ owner = false, user = false } = {}) {
  loadProjectEnv();
  if (owner) dotenv.config({ path: path.join(secrets(), "owner.env"), quiet: true });
  if (user) dotenv.config({ path: path.join(secrets(), "blackout-user.env"), quiet: true });
}

export function providers() {
  const rpc = RPC();
  const out = {};
  // ethers waits 300 s by default on a stalled request; fail fast so callers can retry.
  const timeout = Number(process.env.BLACKOUT_RPC_TIMEOUT_MS || 30000);
  for (const key of ["unichain", "base", "lasna"]) {
    const req = new FetchRequest(rpc[key]);
    req.timeout = timeout;
    out[key] = new JsonRpcProvider(req, NETWORKS[key].chainId, { staticNetwork: true, cacheTimeout: -1 });
  }
  return out;
}

export function contracts(p, m, signers = {}) {
  const run = (key) => signers[key] ?? p[key];
  return {
    dependency: new Contract(m.unichain.dependency, abi("DemoDependency"), run("unichain")),
    source: new Contract(m.unichain.source, abi("ObservationSource"), run("unichain")),
    coordinator: new Contract(m.lasna.coordinator, abi("BlackoutCoordinator"), run("lasna")),
    registry: new Contract(m.base.registry, abi("LeaseRegistry"), run("base")),
    freshness: new Contract(m.base.freshness, abi("FreshnessGate"), run("base")),
    naive: new Contract(m.base.naive, abi("NaiveGate"), run("base")),
    pools: Object.fromEntries(Object.entries(m.base.pools).map(([k, a]) => [k, new Contract(a, abi("LendingPool"), signers.user ?? run("base"))])),
    collateral: new Contract(m.base.collateral, abi("BlackoutToken"), run("base")),
    debt: new Contract(m.base.debt, abi("BlackoutToken"), run("base")),
  };
}

export function ownerSigners(p) {
  if (!process.env.OWNER_KEY) throw Error("OWNER_KEY not loaded");
  return Object.fromEntries(Object.entries(p).map(([k, prov]) => [k, new NonceManager(new Wallet(process.env.OWNER_KEY, prov))]));
}

export function loadManifest() {
  const f = manifestPath();
  if (!fs.existsSync(f)) throw Error("BLACKOUT manifest not found: " + f);
  const m = JSON.parse(fs.readFileSync(f, "utf8"));
  if (!m.configured) throw Error("BLACKOUT deployment not finalised: " + f);
  return m;
}
