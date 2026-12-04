> Historical report. The December 4 corrections, current comparison and acceptance status are documented in [COMPLETION.md](COMPLETION.md). Older comparison numbers used a weaker freshness-only control.

# BLACKOUT — stage tracker

| Stage | Scope | Local tests | Browser | Public validation | Status |
|---|---|---|---|---|---|
| A — Foundation | SPEC (rules R1–R8, inconsistencies, comparison hypothesis), separate envs (local / rehearsal / testnet tags), keys outside the repo, CI | invalid configs rejected (`_validate`, deploy checks), no secrets in history | env badge local / testnet / not verified | — | done (CI pending push) |
| B — Local leases | create, expire, renew, invalidate, read | 15 tests | lease card, countdown | blocked (funds) | done locally |
| C — Source observations | probe vs data time, invalid state, wrong source, future time, reused seq | in loop suite | dependency card shows probe vs data | blocked | done locally |
| D — Reactive loop | Cron → probe → observation → renew; callback auth; failures | simulated transport tests + rehearsal | timeline | **blocked (funds)** | tooling ready, rehearsed |
| E — Lending | deposit, gated borrow, repay always, solvency-checked withdraw | 8 tests | lending panel, readable refusals | blocked | done locally |
| F — Recovery | K distinct spaced fresh observations; reset on outage; config change | in loop suite + property tests | RECOVERING k/K | blocked | done locally |
| G — UI & evidence | labels, timeline, countdown, refusal reasons, export, levers | — | Chrome: scenario, 500 px, keyboard, outage | wallet flows unverified | done locally |
| H — Comparison & delivery | measurements, report, docs, repo, video | 9-scenario simulation | — | blocked | partial: simulation + report + labelled local backup video; no public measures, no public video |

Public prerequisite: fund `0x274c9605409A52a474CD29D5c608E067208B559b` (owner) with test ETH on Base Sepolia and Unichain
Sepolia, then `npm run admin -- fund-lreact 0.05` for lREACT; the borrower `0x4590D6B61190B7A9ca5E82893520C3ea63F5Ad71`
is funded by `npm run blackout:ops -- fund-user`.
