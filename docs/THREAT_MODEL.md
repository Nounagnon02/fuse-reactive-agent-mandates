# Threat model

**Assets**: FUSD held by the vaults; availability of the agent's mandate; owner, session and relayer keys; integrity of evidence.

**Actors**: owner (root of trust); invoice service (session signer + relayer); local model (untrusted output); invoice
author (untrusted); any on-chain account; Reactive Network system contract and callback proxies (trusted transport);
operator.

| Threat | Control | Residual risk |
|---|---|---|
| Invoice injection changes payee/amount/network | deterministic analysis ignores injected segments; model is a second reader; agreement strategy; pre-check vs on-chain mandate | a fraudulent invoice to an allowed payee within the cap is paid (permissions ≠ legitimacy) |
| Honest invoice above the mandate | pre-check refuses before signature: no tx, no revocation | the invoice must be handled by a human |
| Model error | constrained decoding (valid option or abstain); agreement with rules; pre-check | wrong-but-in-mandate payment if rules and model agree on the same mistake |
| Forged signature / wrong domain / replay | EIP-712 domain (chainId + vault), policyHash, per-session nonces, deadline; invalid signatures revert before any state change | — |
| Third party tries to trigger a revocation | incidents require a valid session signature | — |
| Session key or service compromised | on-chain allowlist, cap, quota, expiry; any out-of-mandate signature closes the mandate on both chains | attacker can spend up to the remaining quotas with conforming payments, without any incident |
| Remote vault pays during propagation | measured exposure window; quotas bound the loss | revocation is asynchronous, not atomic |
| Forged callback | proxy check (`onlyServiceProvider`) + injected reactive address check (`onlyCallbackSender`) | trust in Reactive transport |
| Duplicate / late events | coordinator dedup by incidentId; session ids never reused; revoke is idempotent | — |
| Callback fees exhausted (debt) | fee panel shows debts; `coverDebt`, proxy deposits; operator `retryRevocation` (bounded) | "Any debt blocks execution" (Reactive docs): no delivery until funded |
| Partial session creation | recorded in the session file and flagged in the UI | the absent vault reverts a callback (charged) |
| Owner key compromise | out of scope; owner key never loaded by the invoice service | total loss of test funds |
| Local admin server abuse | binds 127.0.0.1, Host/Origin checks, JSON-only POST, CSP; no arbitrary signing endpoint | anyone with local access to the machine |
| Supply chain | lockfile; pinned model revision + SHA-256; SDK pinned commit | `npm audit` reports issues in ganache/solc (lab tooling), see README |
| Non-standard ERC-20 | only the test FUSD token is supported | fee-on-transfer tokens would desync `spent` |

Base Sepolia produces 200 ms blocks: all timers (expiry, deadlines, retry spacing) use timestamps, never block counts.
