// Configuration loading with key separation.
// - .env (project): non-secret settings (mode, port, RPC URLs, deployment file).
// - service.env (outside the repo): SESSION_KEY + RELAYER_KEY, loaded by the invoice service.
// - owner.env (outside the repo): OWNER_KEY, loaded ONLY by the admin/deploy tools.
import dotenv from "dotenv";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const secretsDir = () => process.env.FUSE_SECRETS_DIR || path.join(os.homedir(), ".config", "fuse-testnet");

function load(file) {
  if (file && fs.existsSync(file)) dotenv.config({ path: file, quiet: true });
}

export function loadProjectEnv() {
  load(path.resolve(".env"));
}

export function loadServiceEnv() {
  loadProjectEnv();
  if (process.env.FUSE_MODE === "testnet") {
    load(process.env.FUSE_SERVICE_ENV || path.join(secretsDir(), "service.env"));
    if (process.env.OWNER_KEY || process.env.DEPLOYER_KEY)
      throw Error("Refusing to start: the invoice service must not load the owner key (OWNER_KEY/DEPLOYER_KEY).");
  }
}

export function loadOwnerEnv({ withService = false } = {}) {
  loadProjectEnv();
  load(process.env.FUSE_OWNER_ENV || path.join(secretsDir(), "owner.env"));
  if (withService) load(process.env.FUSE_SERVICE_ENV || path.join(secretsDir(), "service.env"));
  if (!process.env.OWNER_KEY) throw Error("OWNER_KEY not found (expected in " + secretsDir() + "/owner.env)");
}

export const RPC = () => ({
  base: process.env.BASE_RPC || "https://sepolia.base.org",
  unichain: process.env.UNICHAIN_RPC || "https://sepolia.unichain.org",
  lasna: process.env.LASNA_RPC || "https://lasna-rpc.rnk.dev/",
});

// Official testnet values (https://dev.reactive.network/origins-and-destinations, read 2026-11-27).
export const NETWORKS = {
  base: { chainId: 84532, name: "Base Sepolia", proxy: "0x476F44b11F5C942c58f4c8E3d0300E5710743585", explorer: "https://sepolia.basescan.org" },
  unichain: { chainId: 1301, name: "Unichain Sepolia", proxy: "0x775c9B990ADe401060B78D0e98684eEf8d2466C1", explorer: "https://sepolia.uniscan.xyz" },
  lasna: { chainId: 5318007, name: "Reactive Lasna", system: "0x8888888888888888888888888888888888888888", explorer: "https://lasna.reactscan.net" },
};
