# BLACKOUT demo guide (section 6 scenario)

The screen always labels each item: **Public transaction confirmed**, **Local simulation**, **Fault injected by our demo**,
**Historical data replayed**, **Currently not verifiable**. A recording may be used as a backup but is never presented as live.

| # | Step | Local lab (`npm run blackout`) | Public testnets (`BLACKOUT_MODE=testnet BLACKOUT_DEMO_OPERATOR=1`) |
|---|---|---|---|
| 1 | Contracts, networks, last observation | header badge LOCAL SIMULATION; Dependency card shows probe time vs data time | badge PUBLIC TESTNETS; explorer links on every event |
| 2 | Authorized borrow | Lending → Borrow (BLACKOUT pool) | Connect wallet (Base Sepolia) → Borrow; result waits for the receipt |
| 3 | Interrupt observations | "Disable probe (stop observations)" | same lever (owner key), recorded as injected fault |
| 4 | Remaining lease, then expiry | countdown on the Lease card; no stop order is sent | same |
| 5 | New borrow refused | result shows "no valid authorization (lease expired)" | wallet tx mined with status 0, or refused before signing |
| 6 | Repay during the incident | Repay → confirmed | Repay → confirmed |
| 7 | Replay an old observation | "Replay an old observation" → timeline label *Replayed*, lease stays closed | not injectable on public networks (Reactive delivers callbacks); covered by local tests |
| 8 | Restore observations | "Enable probe" | same |
| 9 | Recovery, then borrow accepted | Lease card shows RECOVERING k/K, then OPEN | same, timings depend on Cron interval |
| 10 | Evidence and report | "Export report (JSON)" | same |

Observed in Chrome on the local lab (2026-11-30): lease expired 42 s after the probe was disabled (TTL 45 s); borrow refused
on BLACKOUT and on the freshness gate while the naive gate still lent on a stale price; repay accepted; replayed observation
did not reopen; reopened 31 s after the probe returned (K=3, spacing 8 s); borrow accepted. Screenshot:
`screens/01-local-renewal-stopped-desktop.png`.
