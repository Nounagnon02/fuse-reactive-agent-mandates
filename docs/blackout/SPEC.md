# BLACKOUT — specification (v1, fixed before development)

**Goal.** A multichain application refuses new risk-increasing operations when its security information is no longer
recent enough — including when the service that renews its permissions stops working. Demonstrated on a test-token
lending pool. No real funds, no cross-chain collateral transfer, no AI security decision.

## Components

| Network | Contract | Role |
|---|---|---|
| Unichain Sepolia (1301) | `DemoDependency` | controllable demo dependency (a price feed with `value`, `updatedAt`, `status`) |
| Unichain Sepolia | `ObservationSource` | probe: reads the dependency on-chain and emits a numbered, timestamped `Observation` |
| Reactive Lasna (5318007) | `BlackoutCoordinator` | Cron-driven probe requests (callback to Unichain) + forwards observations (callback to Base) |
| Base Sepolia (84532) | `LeaseRegistry` | BLACKOUT leases per (application, operation); the only writer is the authenticated callback |
| Base Sepolia | `LendingPool` | deposit / borrow / repay / withdraw; borrow and risky withdraw require a valid lease |
| Base Sepolia | `FreshnessGate`, `NaiveGate` | control versions behind the same pool code, for comparison |

Keeper-free loop: **Cron tick (Lasna) → callback `observe()` (Unichain) → `Observation` event → `react()` (Lasna) →
callback `renew()` (Base)**. Reactive Cron is emitted by the legacy system contract `0x…fffFfF` at block intervals and is
billed on every tick (dev.reactive.network/reactive-contracts); the probe period is a coordinator parameter chosen from cost.

## Lease content

`app, op, dependencyId, sourceUpdatedAt, expiresAt, seq, configVersion, value`.

## Rules (contract-enforced, independent of any UI)

| # | Rule | Enforcement |
|---|---|---|
| R1 | Without a valid lease a risk-increasing operation is refused | `LendingPool.borrow`, and `withdraw` while debt > 0, call `gate.check(op)` |
| R2 | At the exact expiry instant the lease is invalid | valid iff `block.timestamp < expiresAt` |
| R3 | A late old observation gets no new validity | `expiresAt = min(sourceUpdatedAt, now) + ttl` — computed from the **source** timestamp, never from arrival time |
| R4 | Duplicate or older messages never reactivate | per-dependency `seq` must strictly increase; `sourceUpdatedAt` must not go backwards; neither re-opens a closed app |
| R5 | A lease for one application does not work for another | leases stored per `msg.sender` app; `check()` reads `leases[msg.sender][op]` |
| R6 | A configuration change invalidates incompatible leases | each app config has a `version`; a lease is valid only if `lease.configVersion == config.version`; a change also restarts recovery |
| R7 | Repayment stays possible during an outage | `repay` never calls the gate |
| R8 | A UI failure never changes contract rules | the UI only reads; no contract trusts the UI |

Time bounds: an observation with `sourceUpdatedAt > now + maxFutureSkew` is rejected (`FUTURE_TIMESTAMP`). The expiry uses
`min(sourceUpdatedAt, now)`, so an accepted future timestamp never extends validity. An observation whose computed expiry
is already in the past is rejected (`STALE_DATA`) even though the probe is alive.

## Recovery (stage F)

An app is *recovering* when it has never been opened, after an invalid-status observation, after its lease expired
(detected on the next observation), or after a configuration change. While recovering, no lease is valid. Recovery
counts only observations that are fresh, valid, under the current config, and whose `sourceUpdatedAt` is **distinct and at
least `recoverySpacing` seconds after** the last counted one. After `recoveryK` such observations the lease is granted.
Owner functions can close (`emergencyClose`, config change) but **cannot open**: no function other than the authenticated
callback writes a lease.

## Inconsistencies found in the plan and how they are resolved

1. *"Vérification périodique" by Reactive*: a reactive contract cannot read Unichain state. Periodicity therefore comes
   from Cron on Lasna, which triggers a callback to the Unichain probe; the probe reads the dependency on-chain.
2. *"Observation récente" vs "donnée fraîche"*: the observation carries both `observedAt` (probe time) and
   `sourceUpdatedAt` (data time). Only `sourceUpdatedAt` drives expiry.
3. *Sequence numbers do not solve reorgs*: they order messages from one source. Reorg handling relies on the networks'
   guarantees (Lasna: instant finality per docs; origin chains: not covered) and is documented as a limit.
4. *Stopping the coordinator does not need a "stop" order*: leases simply run out (dead-man switch).
5. *Withdraw*: a collateral withdrawal is risk-increasing only while debt is outstanding; with zero debt it is always allowed.
6. *Clock comparison across chains*: `sourceUpdatedAt` (Unichain clock) is compared with Base `block.timestamp`;
   `maxFutureSkew` bounds the tolerated difference.

## What BLACKOUT adds over a simple freshness check (to be measured, not assumed)

A simple freshness gate (`now - sourceUpdatedAt < maxAge`, latest timestamp wins) already **fails closed on silence**.
BLACKOUT shares that property; it does not detect staleness faster. Its additional properties are:

- **Recovery hysteresis**: after an incident it reopens only after K distinct, spaced, fresh observations. A freshness
  gate reopens on the first fresh datum, including during flapping.
- **Fail-closed on authenticated invalid status**: an `INVALID` observation closes immediately; a freshness gate that
  ignores status keeps the previous valid datum until it ages out.
- **Config binding (R6)** and **per-app/per-operation scoping (R5)**.
- **Strict ordering by sequence and source time (R4)** with explicit rejection reasons as on-chain evidence.

The comparison campaign (`docs/blackout/REPORT.md`) measures unsafe operations allowed and healthy operations blocked
for: naive relay without expiry, freshness gate, BLACKOUT — on identical message sequences.

## Explicit limits

BLACKOUT does not prove a dependency is safe; it enforces minimum freshness of precisely defined observations. It relies
on Reactive Network and the official callback proxies. A compromised dependency publishing fresh wrong values passes.


## December 4 implementation clarifications

- Recovery never counts source timestamps that are still in the future on Base. Clock skew within the configured bound may refresh an already open authorization, but cannot establish recovery by repeatedly advancing arrival time. Honest non-future data can still make progress after a tolerated future observation.
- Pending recovery preserves the greatest required K through repeated configuration changes, INVALID, emergency close and stale-data resets. A new configuration is validated against that pending threshold as well as its requested K.
- When more than one observation is required, recovery spacing must be strictly less than TTL. Delivery latency requires additional operational headroom.
- The current freshness control checks valid status, monotonic sequence, bounded future time and expiry. Comparisons made before this change are historical and should not be used as current results.
