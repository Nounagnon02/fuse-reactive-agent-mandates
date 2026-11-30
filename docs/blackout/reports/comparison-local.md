# Local comparison (simulation)

LOCAL SIMULATION (Ganache, simulated Reactive transport, simulated time). Generated 2026-11-30T22:53:34.034Z. Step 5 s, probe every 10 s, ttl/maxAge 60 s, recovery K=3, spacing 15 s. Ground truth: unsafe = dependency data age >= ttl OR dependency status invalid, at the borrow block.

| Scenario | Unsafe steps | Gate | Unsafe borrows allowed | Safe borrows blocked | Window after incident start (s) | Reopen delay after end (s) |
|---|---|---|---|---|---|---|
| healthy | 0 | naive | 0 | 0 | — | — |
| healthy | 0 | freshness | 0 | 0 | — | — |
| healthy | 0 | blackout | 0 | 8 | — | — |
| observations-stopped | 0 | naive | 0 | 0 | never refused | 0 |
| observations-stopped | 0 | freshness | 0 | 32 | 40 | 0 |
| observations-stopped | 0 | blackout | 0 | 48 | 40 | 40 |
| data-stale-probe-alive | 32 | naive | 32 | 0 | never refused | 0 |
| data-stale-probe-alive | 32 | freshness | 0 | 0 | 40 | 0 |
| data-stale-probe-alive | 32 | blackout | 0 | 16 | 40 | 40 |
| reactive-renewal-stopped | 0 | naive | 0 | 0 | never refused | 0 |
| reactive-renewal-stopped | 0 | freshness | 0 | 32 | 40 | 0 |
| reactive-renewal-stopped | 0 | blackout | 0 | 48 | 40 | 40 |
| callbacks-lost | 0 | naive | 0 | 0 | never refused | 0 |
| callbacks-lost | 0 | freshness | 0 | 32 | 40 | 0 |
| callbacks-lost | 0 | blackout | 0 | 48 | 40 | 40 |
| callbacks-delayed-90s | 0 | naive | 0 | 0 | never refused | 0 |
| callbacks-delayed-90s | 0 | freshness | 0 | 32 | 40 | 0 |
| callbacks-delayed-90s | 0 | blackout | 0 | 48 | 40 | 40 |
| dependency-invalid | 40 | naive | 40 | 0 | never refused | 0 |
| dependency-invalid | 40 | freshness | 8 | 0 | 40 | 0 |
| dependency-invalid | 40 | blackout | 0 | 16 | 0 | 40 |
| flapping | 16 | naive | 16 | 0 | never refused | 0 |
| flapping | 16 | freshness | 0 | 0 | 40 | 0 |
| flapping | 16 | blackout | 0 | 40 | 40 | 20 |
| old-message-replayed | 32 | naive | 32 | 0 | never refused | 0 |
| old-message-replayed | 32 | freshness | 0 | 0 | 40 | 0 |
| old-message-replayed | 32 | blackout | 0 | 16 | 40 | 40 |

## Reading (honest)

- **Naive relay** allows unsafe borrows whenever the data is old or invalid (up to 40 per run): stale-data, invalid, flapping and replay scenarios.
- **Freshness check vs BLACKOUT on silence** (observations stopped, renewal stopped, callbacks lost/delayed, stale data): identical
  window (40 s here, set by ttl and the last datum) — BLACKOUT does **not** detect silence faster.
- **Measured advantage of BLACKOUT**: an authenticated INVALID observation closes immediately (window 0 s, 0 unsafe borrows) while the
  freshness check keeps lending on the last valid datum until it ages out (8 unsafe borrows here).
- **Measured cost of BLACKOUT**: recovery hysteresis blocks safe borrows — 8 at start-up, ~40 s to reopen after each incident (vs 0 s), and
  40 safe steps during flapping. Under this ground truth (age + status), the hysteresis shows **no safety benefit**; it would only pay off
  if instability itself were considered risky, which this campaign does not measure.
- "Safe borrows blocked" during pipeline outages are expected fail-closed behaviour: the gate cannot know the data is fresh.
- Deterministic simulation: one run per scenario; it says nothing about public-network latency, fees or delivery reliability.
