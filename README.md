# BLACKOUT — safety that stays on

Expiring cross-chain authorizations for applications that must stop taking new risk when their security data goes silent.

Unichain observations → Reactive Cron and callbacks on Lasna → an expiring authorization on Base. A test-token lending pool refuses new borrowing after expiry, while repayment and debt-free withdrawal remain available.

## Run the application

Node.js 24 or later is required. No model, API key or test funds are needed for the local lab.

```sh
git clone --recurse-submodules -b feature/blackout https://github.com/Nounagnon02/fuse-reactive-agent-mandates.git
cd fuse-reactive-agent-mandates
ONNXRUNTIME_NODE_INSTALL=skip npm ci
npm test
npm start
```

Open **http://127.0.0.1:4180**. Override the port with `BLACKOUT_PORT=4186 npm start`.
The interface contains Overview, Your position, Resilience lab and Evidence. Local contracts execute on Ganache; **Reactive transport is simulated**. Local hashes are not public evidence.

## What is implemented

- Authenticated renewals, source-data expiry, replay resistance, configuration binding and recovery from distinct observations.
- Deposit, borrow, repay and withdraw on test-token pools, with ERC20 approvals and account-change protection in the wallet flow.
- Responsive dashboard, explicit unverified states, controlled fault injection and filterable/exportable evidence.
- A naive control and a stronger freshness + valid-status control. The latter intentionally has no recovery hysteresis.
- Resumable deployment, read-only public runtime, operator tools and campaign scripts that fail on incomplete evidence.

## Verification and limits

See [completion report](docs/blackout/COMPLETION.md), [current comparison](docs/blackout/reports/completion/comparison-local.md), [specification](docs/blackout/SPEC.md) and [deployment guide](docs/blackout/README.md).

**Deployed on public testnets on 4 December 2026** (Reactive Lasna, Unichain Sepolia, Base Sepolia; 11 contracts, all `exact_match` on Sourcify). The full keeper-free loop — Cron `react()` on Lasna → callback on Unichain → `react()` on Lasna → callback on Base — is traced with transaction hashes, renewal latency and costs in **[PUBLIC_EVIDENCE.md](docs/blackout/PUBLIC_EVIDENCE.md)**: 30 renewals (median 1 s, p95 4 s from Unichain observation to Base renewal) and 3 public incident scenarios passed (stop observations, INVALID, Reactive renewal stopped). Demo video (time-lapse of a real public run, with voice-over): **[watch on YouTube](https://youtu.be/CA-m6bz2P9o)** · file: [blackout-public-demo-narrated.mp4](docs/blackout/media/blackout-public-demo-narrated.mp4) · silent cut: [blackout-public-demo.mp4](docs/blackout/media/blackout-public-demo.mp4). Submission text: [SUBMISSION.md](docs/blackout/SUBMISSION.md) · demo script: [DEMO_SCRIPT.md](docs/blackout/DEMO_SCRIPT.md).

Not shown publicly: a browser-wallet extension on public networks (scenario user operations were signed by a test key from the command line) and the scripted stale-data scenario (test budget ran out). Cron ticks are paid continuously from the coordinator's test balance: when it is empty the lease closes by design until it is refunded (`npm run blackout:ops -- fund-coordinator <amount>` then `cover-debt`). This is a test-token prototype, not a production lending market.

```sh
npm run blackout:compare                # local three-gate comparison (simulation)
npm run blackout:deploy                 # public checks only; no broadcast
BLACKOUT_MODE=testnet npm start         # dashboard reading the public deployment (read-only)
npm run blackout:evidence               # rebuild PUBLIC_EVIDENCE.md from public reports and RPC reads
```

Public RPCs that worked best from our side: `BASE_RPC=https://base-sepolia-rpc.publicnode.com` (the default `sepolia.base.org` rejects wide `eth_getLogs` ranges with HTTP 413) and `UNICHAIN_RPC=https://unichain-sepolia-rpc.publicnode.com`.

## Repository history

The earlier FUSE invoice-agent project remains available with `npm run fuse:start` and its original tests. [FUSE documentation](docs/legacy-2026-11-21/FUSE-README.md). BLACKOUT is the default application on this branch; no language model is required.

[Résumé en français](README.fr.md) · [Reactive Omni Buildathon](https://dorahacks.io/hackathon/reactive-omni-buildathon/detail)
