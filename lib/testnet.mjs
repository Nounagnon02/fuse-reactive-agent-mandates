// PUBLIC TESTNET ADAPTER (Base Sepolia, Unichain Sepolia, Reactive Lasna).
// The invoice service holds only the session key (signs intents) and a relayer key (pays gas).
// It never loads the owner key: mandates are created/revoked with scripts/admin.mjs.
// Callbacks are delivered by Reactive Network; there is no simulated relay in this mode.
import fs from "node:fs";
import { JsonRpcProvider, Wallet, Contract, NonceManager, formatEther, ZeroAddress } from "ethers";
import { RPC, NETWORKS } from "./config.mjs";
import { readSession, REASONS } from "./protocol.mjs";
import { vaultView, pendingSinceFor } from "./view.mjs";
import { compile } from "../scripts/compile.mjs";

// State files are tagged so that a local rehearsal can never overwrite public-testnet state.
const TAG = () => process.env.FUSE_STATE_TAG || "testnet";
export const SESSION_FILE = () => process.env.SESSION_FILE || `data/${TAG()}-session.json`;
const CURSOR_FILE = () => `data/${TAG()}-cursors.json`;
const EVENTS_FILE = () => `data/${TAG()}-events.json`;
const CHUNK = { 84532: 2000, 1301: 2000, 5318007: 2000 };
const PAYER_ABI = ["function debt(address) view returns (uint256)"];
const readJson = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : d);
const writeJson = (f, v) => {
  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync(f, JSON.stringify(v, null, 2));
};

export function loadManifest() {
  const path = process.env.DEPLOYMENT_FILE || (TAG() === "testnet" ? "docs/deployments/testnet.json" : `data/${TAG()}-manifest.json`);
  const manifest = readJson(path, null);
  if (!manifest?.configured) throw Error(`Deployment manifest missing or not finalised: ${path}`);
  return manifest;
}

export async function boot() {
  if (!fs.existsSync("artifacts/FuseVault.json")) compile();
  const abi = (n) => JSON.parse(fs.readFileSync(`artifacts/${n}.json`)).abi;
  const manifest = loadManifest();
  if (!process.env.SESSION_KEY || !process.env.RELAYER_KEY) throw Error("SESSION_KEY and RELAYER_KEY are required in testnet mode");
  const agent = new Wallet(process.env.SESSION_KEY);
  const rpc = RPC();
  const chains = [];
  for (const key of ["base", "unichain"]) {
    const net = NETWORKS[key];
    const provider = new JsonRpcProvider(rpc[key], net.chainId, { staticNetwork: true });
    if (Number((await provider.getNetwork()).chainId) !== net.chainId) throw Error("Wrong network for " + key);
    const m = manifest.networks[key];
    const relayer = new NonceManager(new Wallet(process.env.RELAYER_KEY, provider));
    if ((await relayer.getAddress()).toLowerCase() === agent.address.toLowerCase()) throw Error("Relayer and session keys must differ");
    chains.push({
      key,
      chainId: net.chainId,
      name: net.name,
      explorer: net.explorer,
      provider,
      relayer,
      vault: new Contract(m.vault, abi("FuseVault"), provider),
      token: new Contract(m.token, abi("TestToken"), provider),
      altToken: m.altToken,
      proxy: new Contract(m.proxy, PAYER_ABI, provider),
      deployBlock: m.vaultBlock ?? 0,
    });
  }
  const lasnaProvider = new JsonRpcProvider(rpc.lasna, NETWORKS.lasna.chainId, { staticNetwork: true });
  const lasna = {
    chainId: NETWORKS.lasna.chainId,
    provider: lasnaProvider,
    coord: new Contract(manifest.coordinator, abi("FuseCoordinator"), lasnaProvider),
    system: new Contract(NETWORKS.lasna.system, PAYER_ABI, lasnaProvider),
    deployBlock: manifest.coordinatorBlock ?? 0,
  };
  const e = {
    mode: "testnet",
    features: { adminInApp: false, compromiseTest: process.env.FUSE_COMPROMISE_TEST === "1", relaySimulated: false },
    chains,
    lasna,
    agent,
    manifest,
    sid: null,
    session: null,
    cursors: readJson(CURSOR_FILE(), {}),
    events: readJson(EVENTS_FILE(), []),
    blockTimes: new Map(),
    fees: null,
    feesAt: 0,
  };
  e.relayerFor = (c) => c.relayer;
  e.recipientFor = (c) => e.session?.recipients?.[e.chains.indexOf(c)];
  e.otherToken = async (c) => c.altToken;
  e.log = (type, chainId, receipt, message, extra = {}) =>
    addEvent(e, { key: `svc:${Date.now()}:${Math.random()}`, time: new Date().toISOString(), type, chainId, hash: receipt?.hash || "", block: receipt?.blockNumber ?? null, message, sid: e.sid, source: "service", ...extra });
  e.record = () => {}; // vault events are read back from the chain by scan()
  loadSession(e);
  return e;
}

export function loadSession(e) {
  const s = readJson(SESSION_FILE(), null);
  if (s && s.coordinator?.toLowerCase() === e.manifest.coordinator.toLowerCase()) {
    e.session = s;
    e.sid = s.sessionId;
  }
}

function addEvent(e, ev) {
  if (e.events.some((x) => x.key === ev.key)) return false;
  e.events.push(ev);
  e.events.sort((a, b) => (a.time < b.time ? -1 : 1));
  if (e.events.length > 3000) e.events.splice(0, e.events.length - 3000);
  return true;
}

async function blockTime(e, provider, chainId, block) {
  const k = chainId + ":" + block;
  if (!e.blockTimes.has(k)) e.blockTimes.set(k, Number((await provider.getBlock(block)).timestamp));
  return e.blockTimes.get(k);
}

function startBlock(e, src) {
  const created = e.session?.networks?.[src.key]?.block;
  if (created) return created - 1;
  if (src.key === "lasna" && e.session?.createdLasnaBlock) return e.session.createdLasnaBlock - 1;
  return src.deployBlock ? src.deployBlock - 1 : null;
}

// Incremental, persisted log scan with a time budget. Duplicate logs are ignored by key.
export async function scan(e, budgetMs = 2500) {
  const t0 = Date.now();
  const sources = [
    ...e.chains.map((c) => ({ key: c.key, chainId: c.chainId, provider: c.provider, contract: c.vault, deployBlock: c.deployBlock })),
    { key: "lasna", chainId: e.lasna.chainId, provider: e.lasna.provider, contract: e.lasna.coord, deployBlock: e.lasna.deployBlock },
  ];
  let changed = false;
  for (const src of sources) {
    try {
      const head = await src.provider.getBlockNumber();
      let cursor = e.cursors[src.chainId];
      if (cursor === undefined || cursor === null) cursor = startBlock(e, src) ?? head - 200;
      const address = await src.contract.getAddress();
      while (cursor < head && Date.now() - t0 < budgetMs) {
        const to = Math.min(head, cursor + CHUNK[src.chainId]);
        const logs = await src.provider.getLogs({ address, fromBlock: cursor + 1, toBlock: to });
        for (const l of logs) {
          let p;
          try {
            p = src.contract.interface.parseLog(l);
          } catch {}
          if (!p) continue;
          const ts = await blockTime(e, src.provider, src.chainId, l.blockNumber);
          const sid = p.args.sessionId ?? null;
          changed =
            addEvent(e, {
              key: `${src.chainId}:${l.transactionHash}:${l.index}`,
              time: new Date(ts * 1000).toISOString(),
              type: src.key === "lasna" && p.name === "RevocationRequested" ? "ReactiveRevocationRequested" : p.name,
              chainId: src.chainId,
              hash: l.transactionHash,
              block: l.blockNumber,
              sid,
              incidentId: p.args.incidentId ?? p.args.incident ?? null,
              target: p.name === "RevocationRequested" ? Number(p.args.chainId) : undefined,
              reason: p.args.reason !== undefined ? REASONS[Number(p.args.reason)] : p.name === "SessionRevoked" && p.args.incidentId === "0x" + "0".repeat(64) ? "owner-stop" : undefined,
              message: p.name,
              source: src.key === "lasna" ? "reactive" : "vault",
            }) || changed;
        }
        cursor = to;
        e.cursors[src.chainId] = cursor;
      }
      e.cursors[src.chainId] = cursor;
    } catch (err) {
      e.scanError = `${src.key}: ${err.shortMessage || err.message}`;
    }
  }
  writeJson(CURSOR_FILE(), e.cursors);
  if (changed) writeJson(EVENTS_FILE(), e.events);
}

async function fees(e) {
  if (Date.now() - e.feesAt < 15000 && e.fees) return e.fees;
  // Each read is independent: one unavailable value never hides the others (it shows as null + error).
  const read = async (f) => {
    try {
      return { value: formatEther(await f()) };
    } catch (err) {
      return { value: null, error: (err.shortMessage || err.message).slice(0, 120) };
    }
  };
  const out = { vaults: [], relayers: [], coordinator: null };
  for (const c of e.chains) {
    const v = await c.vault.getAddress();
    const r = await c.relayer.getAddress();
    out.vaults.push({ chainId: c.chainId, balance: await read(() => c.provider.getBalance(v)), callbackDebt: await read(() => c.proxy.debt(v)) });
    out.relayers.push({ chainId: c.chainId, address: r, balance: await read(() => c.provider.getBalance(r)) });
  }
  const coord = await e.lasna.coord.getAddress();
  out.coordinator = { address: coord, balance: await read(() => e.lasna.provider.getBalance(coord)), debt: await read(() => e.lasna.system.debt(coord)) };
  e.fees = out;
  e.feesAt = Date.now();
  return out;
}

export async function state(e) {
  loadSession(e);
  await scan(e);
  const incidents = e.events
    .filter((x) => x.type === "SecurityIncident")
    .map((x) => ({ sid: x.sid, chainId: x.chainId, incidentId: x.incidentId, observedAt: Date.parse(x.time), hash: x.hash }));
  const vaults = await Promise.all(
    e.chains.map(async (c, i) => {
      const s = await readSession(c, e.sid);
      const now = Number((await c.provider.getBlock("latest")).timestamp);
      return vaultView({
        name: c.name,
        network: "testnet",
        chainId: c.chainId,
        address: await c.vault.getAddress(),
        recipient: e.session?.recipients?.[i],
        s,
        held: await c.token.balanceOf(await c.vault.getAddress()),
        now,
        pendingSince: pendingSinceFor(c.chainId, incidents, e.sid),
      });
    }),
  );
  const exists = vaults.map((v) => v.sessionExists);
  return {
    mode: "testnet",
    features: e.features,
    owner: e.manifest.owner,
    coordinator: e.manifest.coordinator,
    sessionId: e.sid,
    agentAddress: e.agent.address,
    partialSession: exists.some(Boolean) && !exists.every(Boolean),
    sessionNetworks: e.session?.networks ?? null,
    vaults,
    pending: incidents
      .filter((i) => vaults.some((v) => v.chainId !== i.chainId && v.status === "pending-revocation"))
      .map((i) => ({ ...i, currentSession: i.sid === e.sid })),
    fees: await fees(e),
    scanError: e.scanError ?? null,
    events: e.events.map((x) => ({ ...x, current: !x.sid || x.sid === e.sid })),
  };
}

export async function reset() {
  throw Object.assign(Error("Use the owner admin tool: npm run admin -- create-session"), { status: 409 });
}
export async function emergency() {
  throw Object.assign(Error("Use the owner admin tool: npm run admin -- revoke"), { status: 409 });
}
export async function relay() {
  throw Object.assign(Error("Public callbacks are delivered by Reactive Network; there is no simulated relay."), { status: 409 });
}
export { ZeroAddress };
