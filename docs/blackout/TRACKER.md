> Updated 5 December 2026 with the public testnet results ([PUBLIC_EVIDENCE.md](PUBLIC_EVIDENCE.md)). Historical report otherwise. The December 4 corrections, current comparison and acceptance status are documented in [COMPLETION.md](COMPLETION.md). Older comparison numbers used a weaker freshness-only control.

# BLACKOUT — stage tracker

| Stage | Scope | Local tests | Browser | Public validation | Status |
|---|---|---|---|---|---|
| A — Foundation | SPEC (rules R1–R8, inconsistencies, comparison hypothesis), separate envs (local / rehearsal / testnet tags), keys outside the repo, CI | invalid configs rejected (`_validate`, deploy checks), no secrets in history | env badge local / testnet / not verified | — | done |
| B — Local leases | create, expire, renew, invalidate, read | 15 tests | lease card, countdown | **public**: leases renewed and expired on Base Sepolia | done |
| C — Source observations | probe vs data time, invalid state, wrong source, future time, reused seq | in loop suite | dependency card shows probe vs data | **public**: probe on Unichain Sepolia; INVALID and stale data refused on chain | done |
| D — Reactive loop | Cron → probe → observation → renew; callback auth; failures | simulated transport tests + rehearsal | timeline | **public**: full loop traced, 30 renewals, median 1 s / p95 4 s | done |
| E — Lending | deposit, gated borrow, repay always, solvency-checked withdraw | 8 tests | lending panel, readable refusals | **public**: borrow refused on chain during 3 scenarios, repay confirmed | done (CLI-signed; no wallet extension) |
| F — Recovery | K distinct spaced fresh observations; reset on outage; config change | in loop suite + property tests | RECOVERING k/K | **public**: reopened after K = 3 in 3 scenarios (317–370 s) | done |
| G — UI & evidence | labels, timeline, countdown, refusal reasons, export, levers | — | Chrome: scenario, 500 px, keyboard, outage | read-only dashboard on public contracts; wallet extension not exercised | done (wallet extension pending) |
| H — Comparison & delivery | measurements, report, docs, repo, video | 9-scenario simulation | — | **public**: measurements in PUBLIC_EVIDENCE.md; 3 of 4 scenarios (stale-data scripted run not done: budget) | done: report, docs, public time-lapse video |

Public prerequisite: fund `0x274c9605409A52a474CD29D5c608E067208B559b` (owner) with test ETH on Base Sepolia and Unichain
Sepolia, then `npm run admin -- fund-lreact 0.05` for lREACT; the borrower `0x4590D6B61190B7A9ca5E82893520C3ea63F5Ad71`
is funded by `npm run blackout:ops -- fund-user`.

The public prerequisites above were met on 4 December 2026. The coordinator's lREACT pays Cron ticks continuously; refill it with
`npm run blackout:ops -- fund-coordinator <amount>` then `npm run blackout:ops -- cover-debt`.
