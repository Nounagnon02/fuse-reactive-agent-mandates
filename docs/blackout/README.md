# BLACKOUT — freshness leases for multichain applications

A multichain application refuses new risk-increasing operations when its security information is no longer recent
enough — including when the service that renews its permissions stops working. Demonstrated on a test-token lending pool.

**Loop (keeper-free):** Reactive Cron tick (Lasna) → callback `observe()` (Unichain Sepolia probe reads the dependency
on-chain) → `Observation` event → `react()` (Lasna) → callback `renew()` (Base Sepolia lease registry). The lending pool
on Base asks the registry before `borrow` (and `withdraw` while in debt). Leases expire on their own: no stop order.

Specification and rules: [SPEC.md](SPEC.md). Current results: [COMPLETION.md](COMPLETION.md). Historical results: [REPORT.md](REPORT.md). Demo guide: [DEMO.md](DEMO.md).

## Reproduce (local, no funds)

```sh
git clone --recurse-submodules -b feature/blackout https://github.com/Nounagnon02/fuse-reactive-agent-mandates.git
cd fuse-reactive-agent-mandates
ONNXRUNTIME_NODE_INSTALL=skip npm ci
npm test                                   # FUSE + BLACKOUT suites
npm run blackout:compare                   # local three-gate comparison (simulation) -> docs/blackout/reports
npm run blackout                           # control room http://127.0.0.1:4180 (LOCAL SIMULATION)
```

## Public testnets (needs funded test keys in ~/.config/fuse-testnet, see docs/DEPLOYMENT.md)

```sh
BLACKOUT_CRON=100 npm run blackout:deploy                     # checks only
BLACKOUT_CRON=100 npm run blackout:deploy -- --broadcast      # Lasna coordinator, Unichain probe, Base registry/gates/pools
npm run blackout:ops -- fund-user 0.003
npm run blackout:campaign -- observe --renewals 30 --feed 60  # >= 30 complete renewals, latency + costs
npm run blackout:campaign -- scenario stop-observations       # also: stale-data, renewal-stopped, invalid
BLACKOUT_MODE=testnet npm run blackout                        # read-only UI; wallet signs user operations
BLACKOUT_MODE=testnet BLACKOUT_DEMO_OPERATOR=1 npm run blackout   # adds LABELLED fault levers (owner key)
```

Cron is billed on every tick (dev.reactive.network/reactive-contracts): `BLACKOUT_CRON=100` (~2 min) is the default;
the TTL (420 s), recovery K (3) and spacing (90 s) must be re-tuned from the measured renewal latency.

## Rehearsal (local, never evidence)

`FUSE_STATE_TAG=rehearsal FUSE_SECRETS_DIR=<throwaway> npm run blackout:rehearsal` starts three local nodes with the real
chain IDs, test doubles at the official proxy/system addresses and a simulated Cron/callback relay; run the deploy/ops/
campaign commands with the printed RPC URLs and `FUSE_STATE_TAG=rehearsal`. Reports go to `data/blackout-rehearsal-*`.

The rehearsal dashboard is read-only. Use the local lab for interactive UI tests and the operator scripts for rehearsal transactions.
