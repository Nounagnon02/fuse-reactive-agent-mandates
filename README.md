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

**Public deployment and public end-to-end evidence are pending test funding.** An actual browser-wallet extension on public networks remains an external acceptance check. The local rehearsal does not substitute for it. This is a test-token prototype, not a production lending market.

```sh
npm run blackout:compare
npm run blackout:deploy                 # public checks only; no broadcast
BLACKOUT_MODE=testnet npm start         # requires a completed public manifest
```

## Repository history

The earlier FUSE invoice-agent project remains available with `npm run fuse:start` and its original tests. [FUSE documentation](docs/legacy-2026-11-21/FUSE-README.md). BLACKOUT is the default application on this branch; no language model is required.

[Résumé en français](README.fr.md) · [Reactive Omni Buildathon](https://dorahacks.io/hackathon/reactive-omni-buildathon/detail)
