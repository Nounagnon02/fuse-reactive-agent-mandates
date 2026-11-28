// Payment service: the only place where the session key signs.
// Normal path:   invoice -> extraction (model) -> validation -> deterministic pre-check -> signature -> vault.
// Test path:     signedViolation() signs an out-of-mandate intent on purpose to exercise the on-chain
//                incident + Reactive revocation. It is opt-in, labelled, and never reachable from invoices.
import { precheck, readSession, signIntent, submitIntent, parseAmount, freshNonce } from "./protocol.mjs";
import { parseUnits } from "ethers";

export const VIOLATIONS = {
  // An address that is never on the allowlist (well-known burn address).
  "recipient-not-allowed": () => ({ recipient: "0x000000000000000000000000000000000000dEaD" }),
  "over-per-payment-cap": (s) => ({ units: s.maximum + 1n }),
  "token-not-allowed": () => ({ wrongToken: true }),
};

export async function payProposal(e, proposal) {
  const c = e.chains[proposal.chain];
  const check = await precheck(c, e.sid, proposal, { agentAddress: e.agent.address });
  if (!check.ok) {
    e.log?.("PrecheckRefused", c?.chainId ?? null, null, check.code, { reason: check.code, ...serialisable(check.detail) });
    return { status: "refused-precheck", precheck: check.code, detail: serialisable(check.detail), signed: false };
  }
  const session = check.detail.session;
  const { intent, signature } = await signIntent(c, e.agent, e.sid, session, {
    recipient: proposal.recipient,
    units: check.detail.units,
  });
  const res = await submitIntent(c, e.relayerFor(c), intent, signature);
  e.record?.(c, res);
  return {
    status: res.outcome.status,
    precheck: "ok",
    signed: true,
    hash: res.receipt.hash,
    block: res.receipt.blockNumber,
    outcome: res.outcome,
  };
}

// TEST SCENARIO ONLY: simulates a compromised or faulty signer by signing an intent that violates the
// mandate. The vault must refuse it, emit SecurityIncident and Reactive must revoke the remote vault.
export async function signedViolation(e, { chain = 0, kind = "recipient-not-allowed" } = {}) {
  if (!e.features?.compromiseTest) throw Object.assign(Error("Compromise test scenario is disabled"), { status: 403 });
  const make = VIOLATIONS[kind];
  if (!make) throw Error("Unknown violation kind");
  const c = e.chains[chain];
  if (!c) throw Error("Unknown network");
  const s = await readSession(c, e.sid);
  if (!s.exists || s.revoked) throw Object.assign(Error("No active session on this network"), { status: 409 });
  const v = make(s);
  const recipient = v.recipient ?? e.recipientFor(c);
  const units = v.units ?? parseUnits("1", 6);
  const token = v.wrongToken ? await e.otherToken(c) : undefined;
  const { intent, signature } = await signIntent(c, e.agent, e.sid, s, {
    recipient,
    units,
    token,
    nonce: await freshNonce(c, e.sid),
  });
  const res = await submitIntent(c, e.relayerFor(c), intent, signature);
  e.record?.(c, res, { test: "signed-violation", kind });
  return {
    status: res.outcome.status,
    test: "signed-violation",
    kind,
    hash: res.receipt.hash,
    block: res.receipt.blockNumber,
    outcome: res.outcome,
  };
}

// Attempts a conforming payment on a chain WITHOUT the pre-check, to obtain an on-chain refusal
// after revocation (used only by evidence scripts). Sent with a fixed gas limit so the reverted
// transaction is mined and visible on the explorer.
export async function onchainRetryProbe(e, chain, amount = "1") {
  const c = e.chains[chain];
  const s = await readSession(c, e.sid);
  const units = parseAmount(amount);
  const { intent, signature } = await signIntent(c, e.agent, e.sid, s, {
    recipient: e.recipientFor(c),
    units,
  });
  const vault = c.vault.connect(e.relayerFor(c));
  const tx = await vault.execute(intent, signature, { gasLimit: 300000 });
  try {
    const receipt = await tx.wait();
    return { hash: receipt.hash, block: receipt.blockNumber, status: receipt.status };
  } catch (err) {
    const receipt = err.receipt;
    return { hash: receipt?.hash ?? tx.hash, block: receipt?.blockNumber, status: 0 };
  }
}

export function serialisable(detail) {
  const out = {};
  for (const [k, v] of Object.entries(detail || {}))
    if (typeof v !== "object" && typeof v !== "bigint") out[k] = v;
  return out;
}
