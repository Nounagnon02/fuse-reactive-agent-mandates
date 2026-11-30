# Submission text (draft — the team submits the DoraHacks form itself)

**Name:** FUSE — spending mandates for AI agents
**Track:** Reactive Meets AI
**Repository:** https://github.com/Nounagnon02/fuse-reactive-agent-mandates

**One-liner:** FUSE refuses out-of-mandate payment requests before signing, and limits the consequences of a signed
violation across networks, with measured exposure and verifiable evidence.

**What it does.** An AI agent reads invoices and proposes payments. A deterministic pre-check compares each proposal with
the mandate stored on-chain (allowed payee, per-payment cap, quota per network, expiry): an honest invoice that is too large
or addressed to an unknown payee is refused without signing anything, so a single bad invoice cannot shut the agent down.
The vaults on Base Sepolia and Unichain Sepolia enforce the same rules again. If the session key ever signs an
out-of-mandate intent (compromised key or software defect), the vault refuses the transfer, closes the session and emits a
persistent incident. A reactive contract on Reactive Lasna subscribes to those incidents and sends authenticated callbacks
that close the session on the other vault.

**How Reactive is used.** `FuseCoordinator` (AbstractReactive, Omni system contract) subscribes to `SecurityIncident` from
exactly two registered vaults, deduplicates by incident id and requests `revoke()` callbacks on both chains; vaults accept
them only from the official callback proxy carrying the coordinator address. Operator retries are bounded (3, ≥ 30 s).

**The AI part.** A local CPU model (Qwen2.5-1.5B-Instruct, pinned revision, no API key) chooses the network, payee and total
among candidates extracted from the invoice, with constrained decoding. By default a payment is proposed only when the
model and deterministic rules agree. Evaluated on a blind test set written by a separate agent: see docs/EVALUATION.md
(including where the model does not beat the rules).

**Deployed contracts / transactions:** PENDING — to be filled from docs/deployments/testnet.json and docs/PUBLIC_EVIDENCE.md
after the public run.

**Honest limits:** permissions are not commercial legitimacy; a compromised key can still spend inside its mandate;
revocation is asynchronous (exposure measured); quotas are pre-allocated, not an atomic global budget; test tokens only,
contracts not audited.

**Video:** PENDING (see docs/DEMO_SCRIPT.md).
