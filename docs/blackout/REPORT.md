> Historical report. The December 4 corrections, current comparison and acceptance status are documented in [COMPLETION.md](COMPLETION.md). Older comparison numbers used a weaker freshness-only control.

# BLACKOUT — test report

Every result below is labelled with its environment. **No public transaction exists yet**: the dedicated test owner
`0x274c9605409A52a474CD29D5c608E067208B559b` has 0 ETH on Base Sepolia and Unichain Sepolia and 0 lREACT on Lasna
(checked 2026-11-30 and 2026-12-01). Faucets require a human login/CAPTCHA. Public stages are therefore **not completed**.

| Label | Meaning |
|---|---|
| LOCAL TEST | automated test on local Ganache EVMs; Reactive transport simulated step by step |
| SIMULATION | deterministic campaign on local EVMs with simulated time |
| REHEARSAL | real-time run of the *public* scripts against local nodes with test doubles at the official addresses and a simulated Cron/callback relay — **not evidence** |
| PUBLIC | public testnet transaction — **none yet** |

## 1. Automated tests (LOCAL TEST) — `npm test`

84 tests pass (35 FUSE + 49 BLACKOUT) on Node 24.16 (2026-12-01), including 6 regression tests for the independent review ([REVIEW.md](REVIEW.md)). BLACKOUT suites:

| Suite | What it checks |
|---|---|
| `blackout-lease` (15) | closed until K observations; R2 exact expiry instant (block at `expiresAt` refused, before accepted); R3 late old data; stale data with live probe; R4 duplicate / older seq / source time backwards / same datum; future timestamps (rejected **before** any state update — bug found and fixed); invalid status closes; R6 config change; R5 scoping; access control; admin can close but never open |
| `blackout-loop` (15) | full Cron→probe→observation→Reactive→renew loop; stale data; K distinct spaced observations; flapping does not reopen; outage during recovery restarts the count; lost, delayed (after expiry) and duplicated callbacks; duplicated observation; forged origin; probe access and disabled probe; coordinator renewal stopped; source clock ahead of Base; destination halted then resumed |
| `blackout-lending` (8) | LTV; expired lease refuses borrow and in-debt withdraw; repay and debt-free withdraw allowed during the outage; rogue app cannot reuse a lease; config change mid-session; naive control gate lends on a stale price |
| `blackout-property` (3 seeds × 45 steps) | random sequences of publish / loop / drop / hold / replay / duplicate / invalid / config / pause / borrow with invariants after every step |

Wider exploration (`docs/blackout/reports/property-exploration.txt`): 10 seeds × 60 steps, 0 invariant violation,
18 accepted borrows each verified at its block (lease valid, source data younger than ttl, current config) and 89 refusals.
Several fault-heavy seeds produced no accepted borrow, so invariant 1 was exercised on 4 of 10 seeds only.

## 2. Three-gate comparison (SIMULATION) — `npm run blackout:compare`

Full table: [reports/comparison-local.md](reports/comparison-local.md). Summary (re-run after the review fixes): the naive relay allows up to 40 unsafe borrows
per scenario; the freshness check allows 7 when the dependency is flagged INVALID (it ignores status) and none otherwise;
BLACKOUT allows none in all 9 scenarios. On silence (probe stopped, renewal stopped, callbacks lost/delayed, stale data)
BLACKOUT and the freshness check react essentially **identically** (~30 s window). BLACKOUT's cost: recovery hysteresis blocks safe
borrows (8 at start-up, ~40 s to reopen after each incident, ~41 steps during flapping) **without a measured safety
benefit** under the age+status ground truth. Its measured advantages: immediate close on authenticated INVALID data,
config binding, per-app scoping, strict ordering.

## 3. Public scripts run end-to-end (REHEARSAL — not evidence)

Re-run on the contracts after the review fixes (2026-12-01, deployment `data/blackout-rehearsal-deployment-1796107949887.json`);
same `deploy.mjs`, `ops.mjs`, `campaign-public.mjs` and testnet server runtime as for the public run; TTL 30 s, K 3,
spacing 6 s, simulated Cron every 3 s. Reports: `reports/rehearsal/`.

| Scenario | Lease closed after fault | Gate reason | Borrow during incident | Repay during incident | Reopened after restore | Borrow after recovery |
|---|---|---|---|---|---|---|
| stop-observations (probe off) | 30.2 s | expired | mined, status 0 | confirmed | 21.1 s | confirmed |
| stale-data (feeder stopped, probe alive) | 30.2 s | recovering (stale datum seen) | mined, status 0 | confirmed | 21.1 s | confirmed |
| renewal-stopped (coordinator lever) | 30.2 s | expired | mined, status 0 | confirmed | 24.2 s | confirmed |
| invalid (dependency flagged INVALID) | 3.0 s | recovering (closed) | mined, status 0 | confirmed | 24.2 s | confirmed |

Two harness defects were found by these runs and fixed: ethers' `NonceManager` left a nonce gap after a refused gas
estimate (blocked all later transactions), and the campaign's feeder and levers shared one nonce manager (the dependency
stopped being published; the protocol correctly stayed closed). Latency and fee figures from the rehearsal are
meaningless (shared clock, doubles do not charge fees) and are not reported.

## 4. Browser (LOCAL TEST, Chrome)

Full section-6 scenario in the control room (see [DEMO.md](DEMO.md)); width 500 px (Chrome minimum): no horizontal
overflow, no text below 13 px, all inputs labelled, logical tab order; server outage shows "STATE NOT VERIFIED".
Found and fixed: views on an idle local chain read a frozen timestamp (lab now mines a block per tick); refusal reasons
were not decoded (now explained by a gate read, labelled as such); wallet result shown as confirmed before the receipt
(now waits for the receipt); `hidden` ignored by a flex rule. Wallet connection, wrong network and signature refusal
are implemented but **not verified** (no wallet extension in the test browser, no testnet deployment).

## 5. Not done / not verifiable yet

| Item | Status | Why |
|---|---|---|
| Public deployment, verified sources (Sourcify) | blocked | no test funds |
| ≥ 30 public renewals: latency median/p95, costs (Cron ticks, callbacks) | blocked | no test funds |
| Public fault scenarios and recovery timeline | blocked | no test funds |
| Insufficient funding / debt on Reactive | not testable locally | local doubles do not charge; needs a public run |
| Reorgs on origin chains | not addressed | sequence numbers do not solve reorgs; Lasna claims instant finality (docs) |
| Video | backup only | `media/blackout-local-backup.mp4` (72 s): screenshots of the local-lab scenario assembled with captions, permanently labelled LOCAL SIMULATION / not a live run / not public evidence. The submission video needs the public run |
| Reproduction by another person | not done | requires a second person |
