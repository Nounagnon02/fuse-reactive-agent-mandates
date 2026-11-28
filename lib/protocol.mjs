// Shared vault protocol: session reads, deterministic pre-check, signing and receipt decoding.
// Used by the local lab, the testnet adapter, the admin tool and the tests. No network-specific code here.
import { parseUnits, formatUnits, ZeroAddress, randomBytes, toBigInt, hexlify } from "ethers";

export const DECIMALS = 6;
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

// On-chain reason codes emitted by FuseVault (SecurityIncident / PaymentRejected).
export const REASONS = {
  1: "token-not-allowed",
  2: "recipient-not-allowed",
  3: "over-per-payment-cap",
  4: "operational-refusal",
  5: "incident-reannounced",
};

export const AMOUNT_RE = /^\d+(\.\d{1,6})?$/;
export function parseAmount(value) {
  if (typeof value !== "string" || value.length > 30 || !AMOUNT_RE.test(value)) return null;
  const units = parseUnits(value, DECIMALS);
  return units > 0n ? units : null;
}

export async function readSession(c, sid) {
  if (!sid) return { exists: false };
  const s = await c.vault.sessions(sid);
  return {
    exists: s.agent !== ZeroAddress,
    agent: s.agent,
    token: s.token,
    quota: s.quota,
    spent: s.spent,
    maximum: s.maximum,
    expiry: Number(s.expiry),
    policyHash: s.policyHash,
    revoked: s.revoked,
  };
}

// Raw RPC read: ethers may serve a cached "latest" block, which would make the expiry check lag.
export async function chainTime(c) {
  const b = await c.provider.send("eth_getBlockByNumber", ["latest", false]);
  return parseInt(b.timestamp, 16);
}

// Deterministic pre-check run by the signing service BEFORE any signature.
// It mirrors the vault rules so that an out-of-mandate invoice is refused without a signature,
// a transaction or a revocation. It does not replace the on-chain checks and offers no
// protection if the signing service itself is compromised.
export async function precheck(c, sid, proposal, { agentAddress, safetySeconds = 60 } = {}) {
  const fail = (code, detail = {}) => ({ ok: false, code, detail });
  if (!c?.vault) return fail("unknown-network");
  const units = parseAmount(proposal?.amount);
  if (units === null) return fail("invalid-amount", { amount: proposal?.amount });
  if (typeof proposal.recipient !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(proposal.recipient))
    return fail("invalid-recipient");
  const s = await readSession(c, sid);
  if (!s.exists) return fail("no-session-on-network");
  if (agentAddress && s.agent.toLowerCase() !== agentAddress.toLowerCase())
    return fail("signer-not-session-agent");
  if (s.revoked) return fail("mandate-closed");
  const now = await chainTime(c);
  if (s.expiry <= now + safetySeconds) return fail("mandate-expired", { expiry: s.expiry });
  const token = await c.token.getAddress();
  if (s.token.toLowerCase() !== token.toLowerCase()) return fail("token-not-allowed");
  if (!(await c.vault.recipients(sid, proposal.recipient)))
    return fail("recipient-not-allowed", { recipient: proposal.recipient });
  if (units > s.maximum)
    return fail("over-per-payment-cap", { amount: proposal.amount, maximum: formatUnits(s.maximum, DECIMALS) });
  const remaining = s.quota - s.spent;
  if (units > remaining)
    return fail("over-remaining-quota", { amount: proposal.amount, remaining: formatUnits(remaining, DECIMALS) });
  const held = await c.token.balanceOf(await c.vault.getAddress());
  if (units > held) return fail("vault-underfunded", { held: formatUnits(held, DECIMALS) });
  return { ok: true, code: "ok", detail: { units, session: s, now } };
}

export async function freshNonce(c, sid) {
  for (let i = 0; i < 5; i++) {
    const n = toBigInt(hexlify(randomBytes(8)));
    if (!(await c.vault.used(sid, n))) return n;
  }
  throw Error("Could not allocate a fresh nonce");
}

// Builds and signs an EIP-712 intent. `session` must come from readSession.
export async function signIntent(c, signer, sid, session, { recipient, units, token, nonce, deadline }) {
  const now = await chainTime(c);
  const intent = {
    sessionId: sid,
    token: token ?? (await c.token.getAddress()),
    recipient,
    amount: units,
    nonce: nonce ?? (await freshNonce(c, sid)),
    deadline: deadline ?? Math.min(now + 300, Math.max(now + 1, session.expiry - 1)),
    policyHash: session.policyHash,
  };
  const domain = {
    name: "FUSE",
    version: "1",
    chainId: c.chainId,
    verifyingContract: await c.vault.getAddress(),
  };
  return { intent, signature: await signer.signTypedData(domain, types, intent) };
}

export function decodeVault(c, receipt) {
  const out = [];
  for (const log of receipt.logs) {
    let p = null;
    try {
      p = c.vault.interface.parseLog(log);
    } catch {}
    if (p) out.push({ name: p.name, args: p.args, index: log.index ?? log.logIndex });
  }
  return out;
}

// Classifies a mined execute() receipt. A successful receipt is not necessarily a payment.
export function outcome(events) {
  const pay = events.find((e) => e.name === "PaymentExecuted");
  if (pay) return { status: "executed", amount: formatUnits(pay.args.amount, DECIMALS) };
  const inc = events.find((e) => e.name === "SecurityIncident");
  if (inc)
    return {
      status: "incident",
      reason: REASONS[Number(inc.args.reason)] || String(inc.args.reason),
      incidentId: inc.args.incidentId,
    };
  const rej = events.find((e) => e.name === "PaymentRejected");
  if (rej) return { status: "rejected-onchain", reason: REASONS[Number(rej.args.reason)] };
  return { status: "no-business-event" };
}

// Submits a signed intent through the relayer (any account can relay; the vault checks the signature).
export async function submitIntent(c, relayer, intent, signature, overrides = {}) {
  const vault = c.vault.connect(relayer);
  const tx = await vault.execute(intent, signature, overrides);
  const receipt = await tx.wait();
  const events = decodeVault(c, receipt);
  return { receipt, events, outcome: outcome(events) };
}
