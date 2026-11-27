import fs from "node:fs";
import { JsonRpcProvider, Wallet, Contract, ZeroAddress } from "ethers";
import {
  reset as localReset,
  pay as localPay,
  state as localState,
  emergency,
} from "./local.mjs";
export { emergency };
const abi = (n) => JSON.parse(fs.readFileSync(`artifacts/${n}.json`)).abi;
const sessionPath = "data/testnet-session.json";
export async function boot() {
  const path = process.env.DEPLOYMENT_FILE;
  if (!path || !process.env.DEPLOYER_KEY || !process.env.SESSION_KEY)
    throw Error(
      "DEPLOYMENT_FILE, DEPLOYER_KEY et SESSION_KEY requis en mode testnet",
    );
  const manifest = JSON.parse(fs.readFileSync(path));
  if (!manifest.configured) throw Error("Déploiement non finalisé");
  const chains = [];
  for (const [name, rpc, id] of [
    ["base", process.env.BASE_RPC, 84532],
    ["unichain", process.env.UNICHAIN_RPC, 1301],
  ]) {
    if (!rpc) throw Error("RPC absent");
    const provider = new JsonRpcProvider(rpc);
    if (Number((await provider.getNetwork()).chainId) !== id)
      throw Error("Réseau incorrect");
    const owner = new Wallet(process.env.DEPLOYER_KEY, provider),
      agent = new Wallet(process.env.SESSION_KEY);
    if (owner.address === agent.address)
      throw Error(
        "La clé de session doit être distincte de la clé propriétaire",
      );
    const config = manifest.networks[name];
    const vault = new Contract(config.vault, abi("FuseVault"), owner),
      token = new Contract(config.token, abi("TestToken"), owner);
    if ((await vault.owner()).toLowerCase() !== owner.address.toLowerCase())
      throw Error("Propriétaire incorrect");
    const recipient =
      process.env[name === "base" ? "BASE_RECIPIENT" : "UNICHAIN_RECIPIENT"];
    if (!recipient) throw Error("Bénéficiaires testnet absents");
    chains.push({
      name,
      chainId: id,
      provider,
      owner,
      agent,
      recipient,
      vault,
      token,
      cursor: config.vaultTx
        ? (await provider.getTransactionReceipt(config.vaultTx)).blockNumber - 1
        : await provider.getBlockNumber(),
    });
  }
  const rp = new JsonRpcProvider(process.env.LASNA_RPC);
  if (Number((await rp.getNetwork()).chainId) !== 5318007)
    throw Error("Lasna incorrect");
  const coord = new Contract(
    manifest.coordinator,
    abi("FuseCoordinator"),
    new Wallet(process.env.DEPLOYER_KEY, rp),
  );
  const e = {
    mode: "testnet",
    chains,
    coord,
    events: [],
    pending: [],
    nonce: Date.now(),
    sid: null,
    manifest,
  };
  e.log = (type, chain, receipt, message) => {
    const event = {
      time: new Date().toISOString(),
      type,
      chain,
      hash: receipt?.hash || "",
      message,
    };
    if (
      !e.events.some(
        (x) => x.hash === event.hash && x.type === type && x.chain === chain,
      )
    )
      e.events.push(event);
  };
  if (fs.existsSync(sessionPath)) {
    const saved = JSON.parse(fs.readFileSync(sessionPath));
    if (saved.coordinator === manifest.coordinator && saved.sessionId) {
      e.sid = saved.sessionId;
      if (saved.recipients)
        chains.forEach((c, i) => {
          c.recipient = saved.recipients[i];
        });
      for (const c of chains) {
        const s = await c.vault.sessions(e.sid);
        if (
          s.agent !== ZeroAddress &&
          s.agent.toLowerCase() !== c.agent.address.toLowerCase()
        )
          throw Error("Clé incompatible avec la session sauvegardée");
      }
    }
  }
  return e;
}
export async function reset(e, policy) {
  try {
    return await localReset(e, policy);
  } finally {
    // Even a partial cross-chain failure must remain visible after restart.
    fs.mkdirSync("data", { recursive: true });
    fs.writeFileSync(
      sessionPath,
      JSON.stringify({
        coordinator: e.manifest.coordinator,
        sessionId: e.sid,
        recipients: e.chains.map((c) => c.recipient),
      }),
    );
  }
}
export async function pay(e, options) {
  if (!e.sid) throw Error("Créer une session testnet avant de payer");
  return localPay(e, options);
}
export async function relay() {
  throw Object.assign(
    Error(
      "Les callbacks publics sont livrés par Reactive. Aucun relais simulé en mode testnet.",
    ),
    { status: 409 },
  );
}
export async function state(e) {
  for (const c of e.chains) {
    const head = await c.provider.getBlockNumber();
    if (head > c.cursor) {
      const end = Math.min(head, c.cursor + 1000);
      const logs = await c.provider.getLogs({
        address: await c.vault.getAddress(),
        fromBlock: c.cursor + 1,
        toBlock: end,
      });
      for (const l of logs) {
        let p;
        try {
          p = c.vault.interface.parseLog(l);
        } catch {}
        if (p)
          e.log(
            p.name,
            c.chainId,
            { hash: l.transactionHash },
            "Événement confirmé sur testnet public",
          );
      }
      c.cursor = end;
    }
  }
  if (!e.sid)
    return {
      mode: "testnet",
      sessionId: null,
      owner: await e.chains[0].owner.getAddress(),
      agentAddress: e.chains[0].agent.address,
      recipient: e.chains[0].recipient,
      vaults: [],
      events: e.events,
    };
  const s = await localState(e);
  s.mode = "testnet";
  s.pending = s.vaults.some((v) => v.revoked)
    ? s.vaults.filter((v) => !v.revoked && v.available).length
    : 0;
  s.vaults.forEach((v, i) => {
    v.name = i ? "Unichain Sepolia" : "Base Sepolia";
  });
  return s;
}
