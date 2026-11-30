# Architecture

```
invoice (untrusted text)
   │
   ▼
lib/extract.mjs      deterministic analysis: FUSD amounts (explicit number-format policy), addresses,
   │                 networks, each with the line where it appears; rules decision
   ▼
lib/agent.mjs        local model (Qwen2.5-1.5B, pinned) chooses one option per field with constrained
   │                 decoding; strategy "agreement" pays only if rules and model agree exactly
   ▼
lib/service.mjs      deterministic PRE-CHECK against the on-chain session (lib/protocol.mjs):
   │                 session exists, agent matches, not revoked, not expiring, token, payee allowlist,
   │                 per-payment cap, remaining quota, vault balance  ── refused? → no signature, no tx
   ▼
EIP-712 intent signed by the session key, relayed by a separate gas account
   │
   ▼
FuseVault (Base Sepolia / Unichain Sepolia)
   ├─ conforming      → transfer, PaymentExecuted
   ├─ quota/balance   → PaymentRejected (operational, no revocation)
   └─ token / payee / cap violation by a VALID signature
                      → no transfer, session revoked locally, SecurityIncident (no revert, so it persists)
                              │
                              ▼  Reactive Network subscription
                      FuseCoordinator (Reactive Lasna): origin check, dedup by incidentId,
                      requestCallbackV_1_0 → both vaults
                              │
                              ▼  official callback proxy (injects the coordinator address)
                      FuseVault.revoke(): onlyServiceProvider + onlyCallbackSender → SessionRevoked
```

## Two paths, never mixed

| Path | Entry | Signs? | Purpose |
|---|---|---|---|
| Normal | `POST /api/invoice` | only after extraction, validation and pre-check | pay legitimate invoices; refuse out-of-mandate ones without touching the chain |
| Compromise test | `POST /api/test/violation` (opt-in `FUSE_COMPROMISE_TEST=1`), `scripts/public-loop.mjs` | yes, deliberately out of mandate | simulate a compromised or faulty signer to exercise the incident → Reactive → revocation loop |

There is no endpoint that signs an arbitrary intent (`/api/pay` was removed). A signed out-of-mandate intent is an
**authenticated violation**: it proves the session key signed something the mandate forbids. It can come from a key
compromise or from a software defect; FUSE treats both the same way (close the mandate everywhere).

## Keys and processes (public mode)

| Key | Where | Loaded by | Can do |
|---|---|---|---|
| Owner | `~/.config/fuse-testnet/owner.env` (0600) | `scripts/admin.mjs`, `scripts/deploy.mjs`, `scripts/public-loop.mjs` (test harness) | deploy, create/close mandates, withdraw, operator retries |
| Session (agent) | `~/.config/fuse-testnet/service.env` | invoice service (`server.mjs`) | sign intents (cannot change rules, cannot move funds outside the mandate) |
| Relayer | same file | invoice service | pay gas for `execute()`; no authority (the vault checks the session signature) |

The invoice service refuses to start in testnet mode if an owner key is present in its environment. In the local lab
one process holds all keys (documented lab exception).

## Contracts

- `contracts/FuseVault.sol` — session = {agent, token, quota, spent, maximum, expiry, policyHash, revoked}; recipients
  allowlist; EIP-712 domain bound to chain and vault; nonce per session; `execute` order: signature → policy/replay →
  active/deadline → classification (violation → incident, operational → rejection, else transfer); `revoke` callback;
  owner `emergencyRevoke`, `reannounce`, `withdraw`, `coverDebt`.
- `contracts/FuseCoordinator.sol` — `AbstractReactive` (Reactive Omni system `0x8888…8888`), subscribes to
  `SecurityIncident` of exactly two registered vaults, locked registry, dedup by incidentId, `requestCallbackV_1_0`
  (gas limit 500 000) to both vaults, owner `retryRevocation` (max 3 per destination, ≥ 30 s apart).
- SDK: `reactive-lib-omni` pinned at `3ade0dcf` as a git submodule (`vendor/reactive`), see `docs/LICENSES.md`.

## Testnet adapter (`lib/testnet.mjs`)

Reads session state directly from the vaults; scans vault and coordinator logs incrementally with persisted cursors
(`data/testnet-cursors.json`) and an event cache keyed by `chainId:tx:logIndex` (duplicates ignored); starts from the
current session's creation blocks, so a restart resumes in seconds. Shows partial sessions, older-session events,
fee balances and debts (vault callback debt on the proxy, coordinator debt on the system contract), each read
independently. A "revocation pending" state is derived from an observed `SecurityIncident` on the other vault and
ends only when the contract read returns `revoked = true`.

## Local lab (`lib/local.mjs`)

Three in-memory Ganache EVMs with the real chain IDs run the real contracts. `LocalSystem`/`LocalProxy` stand in for
the Reactive system contract and callback proxy; the "Deliver callbacks (simulated)" action plays the transport.
Lab hashes are not public evidence.
