# BLACKOUT — demo script (under 3 minutes)

Two ways to present it. The recorded video (`media/blackout-public-demo.mp4`) is a **time-lapse of a real public run**:
every frame is a capture of the dashboard reading the public testnet contracts, compressed in time and captioned. It is
labelled as such in the video. For a live presentation, use the same order with the commands at the end.

| Time | On screen | Say / caption |
|---|---|---|
| 0:00–0:12 | Title card | "BLACKOUT — safety that stays on. Recorded on Unichain Sepolia, Reactive Lasna and Base Sepolia. Faults are injected by us and labelled." |
| 0:12–0:30 | Problem card | "A lending pool on Base depends on data from Unichain. If the relay or keeper goes silent, a naive pool keeps lending on the last value. A stop order cannot help: the component that would send it is the one that failed." |
| 0:30–0:50 | Loop card | "BLACKOUT makes permission expire. Reactive Cron on Lasna → callback to the Unichain probe → `Observation` → `react()` on Lasna → callback `renew()` on Base. No observation, no renewal; the lease runs out by itself." |
| 0:50–1:15 | Dashboard: OPEN; evidence table; Reactscan + Unichain + Base explorer pages | "Public, end to end: the Reactive transaction, its three confirmed callbacks on Base, and the callback on Unichain delivered through the official proxy. ⟨N⟩ renewals measured, median ⟨m⟩ s from Unichain observation to Base renewal." |
| 1:15–2:20 | Time-lapse of the public `stop-observations` scenario | "Borrow confirmed. We disable the probe (injected fault). The lease counts down; no stop transaction is sent. It closes; the naive control still authorizes borrowing on a stale price. A new borrow is mined and refused. Repay still works. We restore the probe: recovery needs three distinct fresh observations 90 s apart — 1/3, 2/3, OPEN. Borrow confirmed again." |
| 2:20–2:45 | Numbers card | Renewals, latency, cost per renewal, scenarios, 11 contracts verified on Sourcify, 119 tests. |
| 2:45–2:58 | Limits + links | "Test tokens, demo feed, demo timing; wallet operations in this run signed from the CLI. Repo, evidence and reproduction steps in the README." |

## Live commands (public testnets)

```sh
export UNICHAIN_RPC=https://unichain-sepolia-rpc.publicnode.com BASE_RPC=https://base-sepolia-rpc.publicnode.com
export NODE_OPTIONS="--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000"
BLACKOUT_MODE=testnet npm start                                  # dashboard, read-only, http://127.0.0.1:4180
npm run blackout:ops -- status                                   # same state from the CLI
npm run blackout:campaign -- scenario stop-observations --feed 60   # owner key + borrower key, ~15 min
```

The coordinator must hold lREACT for Cron ticks (≈0.029 lREACT per tick, one tick ≈108 s). If it ran out, refund it on
Lasna and call `coverDebt()`; the lease reopens after K fresh observations.
