# Local comparison (simulation)

LOCAL SIMULATION (Ganache, simulated Reactive transport, simulated time). Generated 2026-12-01T06:16:35.747Z. Step 5 s, probe every 10 s, ttl/maxAge 60 s, recovery K=3, spacing 15 s. Ground truth: unsafe = dependency data age >= ttl OR dependency status invalid, at the borrow block.

| Scenario | Unsafe steps | Gate | Unsafe borrows allowed | Safe borrows blocked | Window after incident start (s) | Reopen delay after end (s) |
|---|---|---|---|---|---|---|
| healthy | 0 | naive | 0 | 0 | — | — |
| healthy | 0 | freshness | 0 | 0 | — | — |
| healthy | 0 | blackout | 0 | 8 | — | — |
| observations-stopped | 0 | naive | 0 | 0 | never refused | 0 |
| observations-stopped | 0 | freshness | 0 | 34 | 30 | 0 |
| observations-stopped | 0 | blackout | 0 | 49 | 35 | 40 |
| data-stale-probe-alive | 34 | naive | 34 | 0 | never refused | 0 |
| data-stale-probe-alive | 34 | freshness | 0 | 0 | 30 | 0 |
| data-stale-probe-alive | 34 | blackout | 0 | 16 | 30 | 40 |
| reactive-renewal-stopped | 0 | naive | 0 | 0 | never refused | 0 |
| reactive-renewal-stopped | 0 | freshness | 0 | 34 | 30 | 0 |
| reactive-renewal-stopped | 0 | blackout | 0 | 50 | 30 | 40 |
| callbacks-lost | 0 | naive | 0 | 0 | never refused | 0 |
| callbacks-lost | 0 | freshness | 0 | 34 | 30 | 0 |
| callbacks-lost | 0 | blackout | 0 | 50 | 30 | 40 |
| callbacks-delayed-90s | 0 | naive | 0 | 0 | never refused | 0 |
| callbacks-delayed-90s | 0 | freshness | 0 | 34 | 30 | 0 |
| callbacks-delayed-90s | 0 | blackout | 0 | 50 | 30 | 40 |
| dependency-invalid | 40 | naive | 40 | 0 | never refused | 0 |
| dependency-invalid | 40 | freshness | 7 | 0 | 35 | 0 |
| dependency-invalid | 40 | blackout | 0 | 16 | 0 | 40 |
| flapping | 22 | naive | 22 | 0 | never refused | 0 |
| flapping | 22 | freshness | 0 | 2 | 30 | 0 |
| flapping | 22 | blackout | 0 | 41 | 30 | 20 |
| old-message-replayed | 33 | naive | 33 | 0 | never refused | 0 |
| old-message-replayed | 33 | freshness | 0 | 1 | 30 | 0 |
| old-message-replayed | 33 | blackout | 0 | 17 | 30 | 40 |

## Reading (honest)

- **Naive relay** allows unsafe borrows whenever the data is old or invalid (22–40 per run): stale-data, invalid, flapping and replay.
- **Freshness check vs BLACKOUT on silence** (observations stopped, renewal stopped, callbacks lost/delayed, stale data): the same
  ~30 s window here (set by ttl and the last datum; 35 s once for BLACKOUT) — BLACKOUT does **not** detect silence faster.
- **Measured advantage of BLACKOUT**: an authenticated INVALID observation closes immediately (0 s, 0 unsafe borrows) while the
  freshness check keeps lending on the last valid datum until it ages out (7 unsafe borrows here).
- **Measured cost of BLACKOUT**: recovery hysteresis blocks safe borrows — 8 at start-up, ~40 s to reopen after each incident
  (vs 0 s), ~41 safe steps during flapping. Under this ground truth (age + status), the hysteresis shows **no safety benefit**.
- "Safe borrows blocked" during pipeline outages is expected fail-closed behaviour: the gate cannot know the data is fresh.
- Not perfectly deterministic: the local nodes' clocks follow wall time, so counts vary slightly between runs (previous run:
  window 40 s, 8 unsafe freshness borrows on INVALID). One run per scenario; nothing here measures public latency or fees.
