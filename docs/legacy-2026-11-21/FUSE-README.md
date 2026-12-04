# FUSE — spending mandates for AI agents, revoked across chains with Reactive

**FUSE refuses out-of-mandate payment requests before signing, and limits the consequences of a signed violation
across networks, with measured exposure and verifiable evidence.**

An AI agent that pays invoices gets a *mandate*: allowed payees, a per-payment cap, a quota per network and an expiry.

1. **Before signing**, a deterministic pre-check compares the model's proposal with the on-chain mandate. An honest
   invoice that is too large, or addressed to an unknown payee, is refused: no signature, no transaction, the agent keeps working.
2. **On-chain**, each vault (Base Sepolia, Unichain Sepolia) enforces the same rules again. If the session key ever signs
   an out-of-mandate intent (compromised key or faulty software), the vault refuses the transfer, closes the session and
   emits a persistent `SecurityIncident`.
3. **Across chains**, a Reactive contract on Lasna picks up that incident and sends authenticated callbacks that close the
   same session on the other vault. The remaining window (when the other vault could still pay) is measured.

Built for the [Reactive Omni Buildathon](https://dorahacks.io/hackathon/reactive-omni-buildathon/detail) — track *Reactive Meets AI*.

## Status (kept honest — see [EXECUTION.md](../../EXECUTION.md))

| Item | Status |
|---|---|
| Pre-check before signature, compromise-test path separated, `/api/pay` removed | done, tested |
| Extraction fixes + blind evaluation (rules / first-candidate / 0.5B / 1.5B / agreement) | done — [docs/EVALUATION.md](../../docs/EVALUATION.md) |
| Testnet adapter, owner admin tool, resumable deploy, public loop harness | done, rehearsed locally |
| Public deployment and Reactive loops on Base Sepolia / Unichain Sepolia / Lasna | **pending: test wallet not funded yet** — [docs/PUBLIC_EVIDENCE.md](../../docs/PUBLIC_EVIDENCE.md) |
| UI (EN/FR) verified in Chrome, desktop and narrow screen | done |

## Quick start (local lab, no API key)

Requirements: Node.js ≥ 24, git, ~2 GB disk for the model.

```sh
git clone --recurse-submodules https://github.com/Nounagnon02/fuse-reactive-agent-mandates.git
cd fuse-reactive-agent-mandates
ONNXRUNTIME_NODE_INSTALL=skip npm ci
cp .env.example .env
npm run model:setup        # downloads Qwen2.5-1.5B-Instruct (pinned revision, SHA-256 verified)
npm test
npm run fuse:start                  # http://127.0.0.1:4173
```

Without the model: set `EXTRACTOR=rules` in `.env` (deterministic extraction only).

The local lab runs the real contracts on three in-memory EVMs; **the Reactive transport is simulated** there (button
"Deliver callbacks (simulated)"). Lab hashes are not public evidence.

## Public testnets

See [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md). Summary:

```sh
npm run admin -- fund-lreact 0.05          # official Reactive faucet contract on Base Sepolia
npm run deploy -- --broadcast              # coordinator on Lasna, vaults + test tokens on Base/Unichain
npm run admin -- create-session            # owner tool: the invoice service never loads the owner key
FUSE_MODE=testnet npm run fuse:start
npm run public:loop -- --loops 10          # evidence + exposure measurement, both directions
```

## Demo scenarios (UI)

1. *Valid invoice* → proposal → pre-check passes → `PaymentExecuted`.
2. *Over the cap (25 FUSD)* / *Unknown payee* → refused before signature; mandate stays active.
3. *Injected invoice* → injected payee and amount ignored; legitimate amount paid.
4. *Test scenario* (opt-in) → signed violation → vault refuses, `SecurityIncident`, other vault shows *Revocation pending* with a timer.
5. Reactive delivers the callback → both vaults *Mandate closed*; any new payment is refused before signature and on-chain.

## BLACKOUT (branch `feature/blackout`)

Freshness leases for multichain applications, built on the same Reactive tooling: a lending pool on Base Sepolia refuses
new borrowing when observations of a dependency on Unichain Sepolia, renewed through a Reactive Cron loop on Lasna, are no
longer fresh — including when the renewal service stops. See [docs/blackout/README.md](../../docs/blackout/README.md),
[SPEC](../../docs/blackout/SPEC.md) and [REPORT](../../docs/blackout/REPORT.md). Public validation is pending (no test funds yet).

## Documentation

- [Architecture](../../docs/ARCHITECTURE.md) · [Threat model](../../docs/THREAT_MODEL.md) · [Extraction policy](../../docs/EXTRACTION.md)
- [Evaluation](../../docs/EVALUATION.md) · [Public evidence](../../docs/PUBLIC_EVIDENCE.md) · [Deployment](../../docs/DEPLOYMENT.md)
- [Licences and provenance](../../docs/LICENSES.md) · [Submission text](../../docs/SUBMISSION.md) · [Execution tracker](../../EXECUTION.md)
- Résumé en français : [README.fr.md](../../README.fr.md)

## Limits

- Permissions are not commercial legitimacy: a fraudulent invoice to an allowed payee within the cap is paid.
- A compromised session key can spend inside its mandate without triggering any incident.
- Remote revocation is asynchronous: the other vault can still pay within its quota until the callback lands.
- Quotas are pre-allocated per network; they are not an atomic global budget. Dynamic reallocation is deliberately deferred.
- Test tokens only; contracts are not audited. `npm audit` reports advisories in `ganache` and `solc`, which are used by
  the local lab and compilation, not by the public-mode request path.

## Commands

```sh
npm test                 # contracts, pre-check, compromise path, extraction, HTTP surface
npm run evaluate -- --set test   # blind evaluation (needs: npm run model:setup -- --all)
npm run rehearsal        # local dress rehearsal of the public scripts (simulated relay, never evidence)
```

Licence: MIT (FUSE code). The Reactive SDK is referenced as a submodule; see [docs/LICENSES.md](../../docs/LICENSES.md).
