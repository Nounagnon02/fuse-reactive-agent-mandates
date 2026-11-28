// Mode-independent view of a vault session for the UI and the evidence export.
import { formatUnits } from "ethers";
import { DECIMALS } from "./protocol.mjs";

const fmt = (x) => formatUnits(x, DECIMALS);

export function vaultView({ name, network, chainId, address, recipient, s, held, now, pendingSince }) {
  const base = { name, network, chainId, address, recipient, held: held === undefined ? null : fmt(held) };
  if (!s || !s.exists) return { ...base, status: "absent", sessionExists: false, authorisedRemaining: "0" };
  const remaining = s.quota - s.spent;
  let status = "active";
  if (s.revoked) status = "closed";
  else if (s.expiry <= now) status = "expired";
  else if (pendingSince) status = "pending-revocation";
  const open = status === "active" || status === "pending-revocation";
  return {
    ...base,
    sessionExists: true,
    status,
    revoked: s.revoked,
    expired: s.expiry <= now,
    quota: fmt(s.quota),
    spent: fmt(s.spent),
    maximum: fmt(s.maximum),
    expiry: s.expiry,
    policyHash: s.policyHash,
    // What the agent can still spend under the mandate (0 once closed/expired).
    authorisedRemaining: open ? fmt(remaining) : "0",
    // Maximum additional exposure while a remote revocation is pending (quota-bound, not a loss).
    exposure: status === "pending-revocation" ? fmt(remaining) : "0",
    pendingSince: status === "pending-revocation" ? pendingSince : null,
  };
}

// A vault is "pending revocation" when an incident for the same session was observed on another vault
// and this vault still accepts payments.
export function pendingSinceFor(chainId, incidents, sid) {
  const relevant = incidents.filter((i) => i.sid === sid && i.chainId !== chainId);
  if (!relevant.length) return null;
  return Math.min(...relevant.map((i) => i.observedAt));
}
