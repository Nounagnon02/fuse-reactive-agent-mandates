// OWNER ADMIN TOOL (testnet). The only component that loads OWNER_KEY.
// Usage: npm run admin -- <command> [options]
//   status
//   fund-lreact <baseEth>              request lREACT from the official Reactive faucet contract on Base Sepolia
//   fund-relayer <baseEth> <uniEth>    send gas to the relayer account
//   create-session [--quota-base 60] [--quota-unichain 40] [--max 20] [--hours 24] [--recipient 0x..]
//   revoke                             owner manual stop of the current session on both vaults
//   retry <incidentId> <0|1>           coordinator retryRevocation (max 3, >= 30 s apart)
//   reannounce <base|unichain> <incidentId>
//   deposit-fees <base|unichain> <eth> callback-fee deposit for a vault via the official proxy
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { JsonRpcProvider, Wallet, Contract, NonceManager, parseEther, parseUnits, formatEther, randomBytes, hexlify, isAddress } from "ethers";
import { loadOwnerEnv, RPC, NETWORKS } from "../lib/config.mjs";
import { loadManifest, SESSION_FILE } from "../lib/testnet.mjs";
import { readSession } from "../lib/protocol.mjs";

// Official faucet contract on Base Sepolia, listed at https://dev.reactive.network/reactive-mainnet (1 ETH -> 100 lREACT, max 5 ETH/tx).
export const LREACT_FAUCET_BASE = "0x2afaFD298b23b62760711756088F75B7409f5967";
export const DEFAULT_VENDOR = "0x8f3a5c2e9b1d4f6a7c0e2b4d6f8a1c3e5b7d9f20";
const abi = (n) => JSON.parse(fs.readFileSync(`artifacts/${n}.json`)).abi;
const writeJson = (f, v) => {
  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync(f, JSON.stringify(v, null, 2));
};

export async function ownerContext({ needManifest = true } = {}) {
  loadOwnerEnv();
  const rpc = RPC();
  const ctx = { chains: {}, manifest: needManifest ? loadManifest() : null };
  for (const key of ["base", "unichain", "lasna"]) {
    const provider = new JsonRpcProvider(rpc[key], NETWORKS[key].chainId, { staticNetwork: true });
    const owner = new NonceManager(new Wallet(process.env.OWNER_KEY, provider));
    ctx.chains[key] = { key, provider, owner, ...NETWORKS[key] };
    if (needManifest && key !== "lasna") {
      const m = ctx.manifest.networks[key];
      ctx.chains[key].vault = new Contract(m.vault, abi("FuseVault"), owner);
      ctx.chains[key].token = new Contract(m.token, abi("TestToken"), owner);
    }
  }
  if (needManifest) ctx.coord = new Contract(ctx.manifest.coordinator, abi("FuseCoordinator"), ctx.chains.lasna.owner);
  ctx.ownerAddress = new Wallet(process.env.OWNER_KEY).address;
  return ctx;
}

export async function revokeSession(ctx, sid, note = "owner manual stop") {
  const out = {};
  for (const key of ["base", "unichain"]) {
    const c = ctx.chains[key];
    const s = await readSession(c, sid);
    if (s.exists && !s.revoked) {
      const r = await (await c.vault.emergencyRevoke(sid)).wait();
      out[key] = { tx: r.hash, block: r.blockNumber, note };
    }
  }
  return out;
}

export async function createSession(ctx, { quotas = ["60", "40"], maximum = "20", hours = 24, recipients, agent } = {}) {
  if (!agent) throw Error("agent (session key address) required");
  recipients = recipients ?? [DEFAULT_VENDOR, DEFAULT_VENDOR];
  if (!recipients.every(isAddress)) throw Error("invalid recipient");
  const previous = fs.existsSync(SESSION_FILE()) ? JSON.parse(fs.readFileSync(SESSION_FILE(), "utf8")) : null;
  if (previous?.sessionId && previous.coordinator?.toLowerCase() === ctx.manifest.coordinator.toLowerCase())
    await revokeSession(ctx, previous.sessionId, "previous mandate closed before replacement");
  const sid = hexlify(randomBytes(32));
  const now = Number((await ctx.chains.base.provider.getBlock("latest")).timestamp);
  const expiry = now + hours * 3600;
  const session = {
    sessionId: sid,
    coordinator: ctx.manifest.coordinator,
    createdAt: new Date().toISOString(),
    createdLasnaBlock: await ctx.chains.lasna.provider.getBlockNumber(),
    agent,
    policy: { quotas, maximum, hours, expiry },
    recipients,
    networks: {},
  };
  writeJson(SESSION_FILE(), session);
  for (const [i, key] of ["base", "unichain"].entries()) {
    const c = ctx.chains[key];
    try {
      const r = await (
        await c.vault.createSession(sid, agent, await c.token.getAddress(), [recipients[i]], parseUnits(quotas[i], 6), parseUnits(maximum, 6), expiry)
      ).wait();
      session.networks[key] = { status: "created", tx: r.hash, block: r.blockNumber };
    } catch (err) {
      // A partial session stays recorded and visible; it is never silently discarded.
      session.networks[key] = { status: "failed", error: err.shortMessage || err.message };
    }
    writeJson(SESSION_FILE(), session);
  }
  return session;
}

async function status(ctx) {
  const out = { owner: ctx.ownerAddress };
  for (const key of ["base", "unichain", "lasna"]) out[key + "Balance"] = formatEther(await ctx.chains[key].provider.getBalance(ctx.ownerAddress));
  if (ctx.manifest) {
    const sys = new Contract(NETWORKS.lasna.system, ["function debt(address) view returns (uint256)"], ctx.chains.lasna.provider);
    out.coordinator = { address: ctx.manifest.coordinator, balance: formatEther(await ctx.chains.lasna.provider.getBalance(ctx.manifest.coordinator)), debt: formatEther(await sys.debt(ctx.manifest.coordinator)) };
    const s = fs.existsSync(SESSION_FILE()) ? JSON.parse(fs.readFileSync(SESSION_FILE(), "utf8")) : null;
    if (s) for (const key of ["base", "unichain"]) out[key + "Session"] = await readSession(ctx.chains[key], s.sessionId).then((x) => ({ exists: x.exists, revoked: x.revoked, spent: x.spent?.toString() }));
  }
  return out;
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  const opt = (name, d) => {
    const i = args.indexOf("--" + name);
    return i >= 0 ? args[i + 1] : d;
  };
  const needManifest = !["fund-lreact", "fund-relayer", "balances"].includes(cmd);
  const ctx = await ownerContext({ needManifest: needManifest && cmd !== undefined });
  let result;
  switch (cmd) {
    case "status":
    case "balances":
      result = await status(ctx);
      break;
    case "fund-lreact": {
      const base = ctx.chains.base;
      if ((await base.provider.getCode(LREACT_FAUCET_BASE)) === "0x") throw Error("Faucet contract has no code on Base Sepolia");
      const faucet = new Contract(LREACT_FAUCET_BASE, ["function request(address) payable"], base.owner);
      const r = await (await faucet.request(ctx.ownerAddress, { value: parseEther(args[0] || "0.05") })).wait();
      result = { faucetTx: r.hash, block: r.blockNumber, note: "lREACT is credited on Lasna by the faucet; check the balance with status" };
      break;
    }
    case "fund-relayer": {
      const relayer = process.env.RELAYER_ADDRESS || args[2];
      if (!isAddress(relayer)) throw Error("Set RELAYER_ADDRESS or pass the relayer address as third argument");
      result = {};
      for (const [key, amt] of [["base", args[0] || "0.01"], ["unichain", args[1] || "0.01"]]) {
        const r = await (await ctx.chains[key].owner.sendTransaction({ to: relayer, value: parseEther(amt) })).wait();
        result[key] = r.hash;
      }
      break;
    }
    case "create-session": {
      const agent = process.env.AGENT_ADDRESS || opt("agent");
      if (!isAddress(agent)) throw Error("Set AGENT_ADDRESS (public address of the session key) or --agent");
      const recipient = opt("recipient", DEFAULT_VENDOR);
      result = await createSession(ctx, {
        quotas: [opt("quota-base", "60"), opt("quota-unichain", "40")],
        maximum: opt("max", "20"),
        hours: Number(opt("hours", "24")),
        recipients: [recipient, recipient],
        agent,
      });
      break;
    }
    case "revoke": {
      const s = JSON.parse(fs.readFileSync(SESSION_FILE(), "utf8"));
      result = await revokeSession(ctx, s.sessionId);
      break;
    }
    case "retry": {
      const r = await (await ctx.coord.retryRevocation(args[0], Number(args[1]), { gasLimit: 900000 })).wait();
      result = { tx: r.hash, block: r.blockNumber, note: "explicit operator retry (not a re-announcement)" };
      break;
    }
    case "reannounce": {
      const r = await (await ctx.chains[args[0]].vault.reannounce(args[1])).wait();
      result = { tx: r.hash, block: r.blockNumber, note: "re-announcement: ignored by the coordinator if already processed" };
      break;
    }
    case "deposit-fees": {
      const c = ctx.chains[args[0]];
      const proxy = new Contract(c.proxy, ["function depositTo(address) payable"], c.owner);
      const r = await (await proxy.depositTo(await c.vault.getAddress(), { value: parseEther(args[1] || "0.002") })).wait();
      result = { tx: r.hash };
      break;
    }
    default:
      throw Error("Unknown command. See the header of scripts/admin.mjs");
  }
  console.log(JSON.stringify(result, (k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
