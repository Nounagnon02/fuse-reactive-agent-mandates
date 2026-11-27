import ganache from "ganache";
import {
  BrowserProvider,
  Wallet,
  ContractFactory,
  Contract,
  parseUnits,
  formatUnits,
  randomBytes,
  hexlify,
  isAddress,
  ZeroAddress,
} from "ethers";
import fs from "node:fs";
import { compile } from "../scripts/compile.mjs";
const SYSTEM = "0x8888888888888888888888888888888888888888";
export const types = {
  Intent: [
    ["sessionId", "bytes32"],
    ["token", "address"],
    ["recipient", "address"],
    ["amount", "uint256"],
    ["nonce", "uint256"],
    ["deadline", "uint256"],
    ["policyHash", "bytes32"],
  ].map(([name, type]) => ({ name, type })),
};
const artifact = (n) => JSON.parse(fs.readFileSync("artifacts/" + n + ".json"));
async function deploy(n, signer, args = []) {
  const a = artifact(n);
  const c = await new ContractFactory(
    a.abi,
    a.evm.bytecode.object,
    signer,
  ).deploy(...args);
  await c.waitForDeployment();
  return c;
}
export async function boot() {
  compile();
  const chains = [];
  for (const chainId of [84532, 1301, 5318007]) {
    const rpc = ganache.provider({
      logging: { quiet: true },
      chain: { chainId, hardfork: "shanghai" },
      wallet: { totalAccounts: 5 },
    });
    const provider = new BrowserProvider(rpc);
    provider.pollingInterval = 50;
    const keys = Object.values(rpc.getInitialAccounts());
    const owner = await provider.getSigner(0);
    const agent = new Wallet(keys[1].secretKey);
    const recipient = new Wallet(keys[2].secretKey).address;
    chains.push({ chainId, rpc, provider, owner, agent, recipient });
  }
  const reactive = chains[2];
  await reactive.rpc.request({
    method: "evm_setAccountCode",
    params: [
      SYSTEM,
      "0x" + artifact("LocalSystem").evm.deployedBytecode.object,
    ],
  });
  const system = new Contract(
    SYSTEM,
    artifact("LocalSystem").abi,
    reactive.owner,
  );
  const coord = await deploy("FuseCoordinator", reactive.owner);
  for (const c of chains.slice(0, 2)) {
    c.proxy = await deploy("LocalProxy", c.owner);
    c.token = await deploy("TestToken", c.owner);
    c.vault = await deploy("FuseVault", c.owner, [
      await c.owner.getAddress(),
      await c.proxy.getAddress(),
      await coord.getAddress(),
    ]);
    await (
      await c.token.transfer(await c.vault.getAddress(), parseUnits("10000", 6))
    ).wait();
    await (await coord.configure(c.chainId, await c.vault.getAddress())).wait();
  }
  await (await coord.lock()).wait();
  const engine = {
    chains,
    coord,
    system,
    events: [],
    pending: [],
    nonce: 0,
    sid: null,
  };
  engine.log = (type, chain, receipt, message) =>
    engine.events.push({
      time: new Date().toISOString(),
      type,
      chain,
      hash: receipt?.hash || "",
      message,
    });
  await reset(engine);
  return engine;
}
export function validatePolicy(e, input = {}) {
  const quotas = input.quotas ?? ["60", "40"];
  const maximum = input.maximum ?? "20";
  const hours = input.hours ?? 24;
  const recipients =
    input.recipients ?? e.chains.slice(0, 2).map((c) => c.recipient);
  const amount = (x) =>
    typeof x === "string" &&
    x.length <= 30 &&
    /^\d+(\.\d{1,6})?$/.test(x) &&
    parseUnits(x, 6) > 0n;
  if (
    !Array.isArray(quotas) ||
    quotas.length !== 2 ||
    !quotas.every(amount) ||
    !amount(maximum) ||
    quotas.some((q) => parseUnits(q, 6) < parseUnits(maximum, 6))
  )
    throw Error(
      "Quotas positifs requis ; le plafond doit être inférieur à chaque quota.",
    );
  if (!Number.isInteger(hours) || hours < 1 || hours > 168)
    throw Error("Durée attendue : 1 à 168 heures.");
  if (
    !Array.isArray(recipients) ||
    recipients.length !== 2 ||
    recipients.some((r) => !isAddress(r) || r.toLowerCase() === ZeroAddress)
  )
    throw Error("Deux bénéficiaires Ethereum valides sont requis.");
  return { quotas, maximum, hours, recipients };
}
export async function emergency(e) {
  if (!e.sid) throw Error("Aucune session à révoquer");
  for (const c of e.chains.slice(0, 2)) {
    const s = await c.vault.sessions(e.sid);
    if (s.agent !== ZeroAddress && !s.revoked) {
      const receipt = await (await c.vault.emergencyRevoke(e.sid)).wait();
      e.log(
        "SessionRevoked",
        c.chainId,
        receipt,
        "Arrêt manuel par le propriétaire",
      );
    }
  }
}
export async function reset(e, input = {}) {
  const policy = validatePolicy(e, input);
  for (const c of e.chains.slice(0, 2)) {
    if (e.sid && (await c.vault.sessions(e.sid)).agent !== ZeroAddress) {
      const receipt = await (await c.vault.emergencyRevoke(e.sid)).wait();
      e.log(
        "SessionRevoked",
        c.chainId,
        receipt,
        "Clôture du mandat précédent",
      );
    }
  }
  e.sid = hexlify(randomBytes(32));
  e.nonce = 0;
  const expiry = Math.floor(Date.now() / 1000) + policy.hours * 3600;
  for (const [i, c] of e.chains.slice(0, 2).entries()) {
    const receipt = await (
      await c.vault.createSession(
        e.sid,
        c.agent.address,
        await c.token.getAddress(),
        [policy.recipients[i]],
        parseUnits(policy.quotas[i], 6),
        parseUnits(policy.maximum, 6),
        expiry,
      )
    ).wait();
    c.recipient = policy.recipients[i];
    e.log("SessionCreated", c.chainId, receipt, "Nouveau mandat confirmé");
  }
  return e.sid;
}
export async function signed(
  e,
  {
    chain = 0,
    amount = "10",
    recipient,
    attack = false,
    sid = e.sid,
    nonce,
  } = {},
) {
  if (chain !== 0 && chain !== 1) throw Error("Réseau invalide");
  const c = e.chains[chain];
  if (
    typeof amount !== "string" ||
    !/^\d+(\.\d{1,6})?$/.test(amount) ||
    amount.length > 30
  )
    throw Error("Montant invalide");
  const s = await c.vault.sessions(sid);
  const intent = {
    sessionId: sid,
    token: await c.token.getAddress(),
    recipient: attack ? ZeroAddress : recipient || c.recipient,
    amount: parseUnits(amount, 6),
    nonce: nonce ?? e.nonce++,
    deadline: Math.floor(Date.now() / 1000) + 300,
    policyHash: s.policyHash,
  };
  const domain = {
    name: "FUSE",
    version: "1",
    chainId: c.chainId,
    verifyingContract: await c.vault.getAddress(),
  };
  return {
    c,
    intent,
    signature: await c.agent.signTypedData(domain, types, intent),
  };
}
export async function pay(e, opts) {
  const { c, intent, signature } = await signed(e, opts);
  const receipt = await (await c.vault.execute(intent, signature)).wait();
  for (const log of receipt.logs) {
    let parsed;
    try {
      parsed = c.vault.interface.parseLog(log);
    } catch {}
    if (!parsed) continue;
    e.log(
      parsed.name,
      c.chainId,
      receipt,
      parsed.name === "PaymentExecuted"
        ? "Paiement exécuté"
        : parsed.name === "SecurityIncident"
          ? "Violation grave : session révoquée localement"
          : parsed.name,
    );
    if (parsed.name === "SecurityIncident") e.pending.push({ c, log, receipt });
  }
  return receipt;
}
export async function relay(e) {
  const pending = [...e.pending];
  for (const item of pending) {
    const { c, log, receipt } = item;
    const record = [
      c.chainId,
      await c.vault.getAddress(),
      ...Array.from({ length: 4 }, (_, i) => BigInt(log.topics[i] || 0)),
      log.data,
      receipt.blockNumber,
      0,
      BigInt(receipt.blockHash),
      BigInt(receipt.hash),
      log.index,
    ];
    if (!item.callbacks) {
      const r = await (
        await e.system.deliver(await e.coord.getAddress(), record)
      ).wait();
      e.log(
        "ReactiveExecuted",
        5318007,
        r,
        "Coordinateur exécuté sur EVM locale ; transport Reactive simulé",
      );
      item.callbacks = [];
      for (const l of r.logs) {
        let p;
        try {
          p = e.system.interface.parseLog(l);
        } catch {}
        if (p?.name === "Requested") item.callbacks.push(p.args);
      }
    }
    while (item.callbacks.length) {
      const p = item.callbacks[0];
      const dest = e.chains.find((x) => x.chainId === Number(p.chainId));
      const decoded = dest.vault.interface.decodeFunctionData(
        "revoke",
        p.payload,
      );
      const payload = dest.vault.interface.encodeFunctionData("revoke", [
        await e.coord.getAddress(),
        decoded[1],
        decoded[2],
      ]);
      const callback = await (
        await dest.proxy.forward(p.recipient, payload)
      ).wait();
      e.log(
        "CallbackDelivered",
        dest.chainId,
        callback,
        "Révocation confirmée par le coffre local",
      );
      item.callbacks.shift();
    }
    e.pending.splice(e.pending.indexOf(item), 1);
  }
  return pending.length;
}
export async function state(e) {
  return {
    mode: e.mode || "local",
    owner: await e.chains[0].owner.getAddress(),
    sessionId: e.sid,
    agentAddress: e.chains[0].agent.address,
    recipient: e.chains[0].recipient,
    pending: e.pending.length,
    vaults: await Promise.all(
      e.chains.slice(0, 2).map(async (c, i) => {
        const s = await c.vault.sessions(e.sid);
        return {
          name: i ? "Unichain Sepolia (local)" : "Base Sepolia (local)",
          chainId: c.chainId,
          address: await c.vault.getAddress(),
          recipient: c.recipient,
          quota: formatUnits(s.quota, 6),
          spent: formatUnits(s.spent, 6),
          revoked: s.revoked,
          available: s.agent !== ZeroAddress,
          maximum: formatUnits(s.maximum, 6),
          expiry: Number(s.expiry),
          expired:
            Number(s.expiry) <=
            Number((await c.provider.getBlock("latest")).timestamp),
          policyHash: s.policyHash,
          balance: formatUnits(
            await c.token.balanceOf(await c.vault.getAddress()),
            6,
          ),
        };
      }),
    ),
    events: e.events,
  };
}
export async function close(e) {
  for (const c of e.chains) {
    c.provider.destroy();
    await c.rpc.disconnect();
  }
}
