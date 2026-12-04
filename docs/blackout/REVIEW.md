> Historical report. The December 4 corrections, current comparison and acceptance status are documented in [COMPLETION.md](COMPLETION.md). Older comparison numbers used a weaker freshness-only control.

# Independent security review of the BLACKOUT contracts (2026-12-01)

Reviewer: a separate review agent that did not write the code (read-only, no execution). Verdict: no directly exploitable
critical/high vulnerability in the Solidity logic. Dispositions:

| # | Finding (reviewer severity) | Disposition | Evidence |
|---|---|---|---|
| 1 | Coordinator config would not reach a separate ReactVM instance (high, unverified) | **Rejected for Omni, kept as a public check**: the official Omni docs state "Reactive Network no longer runs RVMs … contracts no longer carry dual state" and drop the `vm` modifier (dev.reactive.network, read 2026-11-27). To be confirmed by the first public loop | — |
| 2 | Callback sender may be the deployer (RVM ID), not the contract (medium, unverified) | **Rejected for Omni, kept as a public check**: Omni docs: the proxy "overwrites the first 160 bits of the payload with the address of the reactive contract that requested the callback" | — |
| 3 | Recovery counts never expire (medium) | **Fixed**: a count older than one ttl is discarded before counting | `blackout-review` test 1 |
| 4 | Owner can weaken hysteresis (K=1) right after a close (low) | **Fixed**: recovery after a config change needs max(old K, new K) | test 2 |
| 5 | `recoverySpacing` unbounded → overflow revert blocks all subscribers (low) | **Fixed**: spacing ≤ ttl; comparison by subtraction | test 3 |
| 6 | Accepted future-dated datum blocks honest data for up to the skew (low) | **Fixed**: ordering reference and lease source time use min(source, now) | test 4 |
| 7 | Subscribers × operations can exceed the 600k callback gas (low) | **Fixed and measured**: one lease per app (ops share it), caps 4 apps × 4 ops; worst-case renew and INVALID close stay below 600k | test 5 |
| 8 | `renewalPaused` also drops INVALID; global `lastSeqForwarded` (low/info) | Accepted (documented): the pause lever simulates a stopped coordinator; one fixed source per coordinator | — |
| 9 | Probe reads the dependency with three ungas-capped calls (low) | **Fixed**: one `latest()` read with a 50k gas cap in try/catch; failure emits an INVALID observation | test 6 |
| 10 | LendingPool (info): no bypass found; decimals/fee-on-transfer/unbounded price are trust limits | Accepted (documented in SPEC limits) | — |
