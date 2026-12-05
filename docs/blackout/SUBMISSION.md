# BLACKOUT — DoraHacks submission text (draft; the team submits the form itself)

Copy the fields below into the Reactive Omni Buildathon form. Everything quoted here is backed by
[PUBLIC_EVIDENCE.md](PUBLIC_EVIDENCE.md) (public transactions) or labelled as local.

**Project name:** BLACKOUT — safety that stays on

**Track (recommended):** Every Second Counts — latency-sensitive DeFi on Base Sepolia + Unichain Sepolia, with latency
measured across the full loop. (Alternative: Set It and Forget It. Not "Reactive Meets AI": BLACKOUT has no AI component.)

**Repository / branch:** https://github.com/Nounagnon02/fuse-reactive-agent-mandates/tree/feature/blackout
(the repository's default branch still holds the earlier FUSE project; BLACKOUT is on `feature/blackout`).

**Video (< 3 min):** `docs/blackout/media/blackout-public-demo.mp4` in the repository — upload it (YouTube/Drive) and paste the link.

## One-liner

Cross-chain permissions that expire on their own: a lending pool on Base stops new borrowing when the data it depends on
(on Unichain) stops being observed — even when the relay that should warn it is the thing that failed.

## Problem

Cross-chain DeFi apps act on information from another chain: a price, a pause flag, a risk status. The usual design is
"push an update when something changes". Its failure mode is silence: if the keeper, relayer or oracle stops, the app
keeps the last value and keeps lending against it. Stop orders do not help, because the component that would send them
is the one that is down.

## What BLACKOUT does

BLACKOUT inverts the default. The pool on Base holds an **authorization lease** with an expiry, and that lease is only
extended by fresh, authenticated observations of the source chain. No observation → the lease runs out → `borrow` (and
`withdraw` while in debt) is refused by the contract. Repayment is never blocked. No transaction is needed to stop new
risk; a transaction is needed to keep taking it.

Rules enforced on-chain (SPEC R1–R8): expiry computed from the **source** timestamp (`min(sourceUpdatedAt, now) + ttl`),
strictly increasing sequence numbers, no time travel, future timestamps bounded, leases bound to one app and one config
version, recovery only after K distinct fresh observations spaced in time, owner can close but can never open.

## How Reactive is used (the reactive contract does the work)

A keeper-free loop on three public networks:

1. **Reactive Lasna** — `BlackoutCoordinator` subscribes to Cron100. Each tick, `react()` requests a callback.
2. **Unichain Sepolia** — the callback calls `ObservationSource.observe()`, which reads the dependency on-chain and emits
   a numbered `Observation` (probe time + source data time + status).
3. **Reactive Lasna** — the coordinator also subscribes to `Observation`; `react()` validates ordering and requests a
   `renew()` callback for every registered destination.
4. **Base Sepolia** — `LeaseRegistry.renew()` accepts the callback only from the official callback proxy with the
   coordinator as injected sender, applies R1–R8 and extends (or refuses to extend) the lease.

If Reactive, the Cron, the probe, the data source or the callback path stops, renewals stop and the lease expires by
itself. That is the point of the design: the reactive contract is the liveness signal, not an add-on.

## Public evidence (testnets, 2026-12-04)

- 11 contracts deployed on Lasna, Unichain Sepolia and Base Sepolia — all **exact_match** on Sourcify. Addresses and
  creation transactions: [PUBLIC_EVIDENCE.md § Deployment](PUBLIC_EVIDENCE.md#deployment).
- Full loop traced with hashes: Cron `react()` on Lasna → callback on Unichain → `react()` on Lasna → callback on Base:
  [PUBLIC_EVIDENCE.md § One complete loop](PUBLIC_EVIDENCE.md).
- Renewal campaign: **⟨N⟩ renewals confirmed on Base**; latency from the Unichain observation to the Base renewal:
  median **⟨m⟩ s**, p95 **⟨p⟩ s**, max **⟨x⟩ s** (block timestamps). Cost ≈ **⟨c⟩ lREACT per renewal**, Cron included.
- Incident scenarios on public networks (faults injected by our own key, labelled): ⟨scenario results⟩.

Key addresses: coordinator (Lasna) `0xC49418A7A3eCDddc73EBd72c34899f0EcDDf0076`; probe (Unichain)
`0x402944B795C93ef90E2b351C21DED0B34977D9Fd`; lease registry (Base) `0x91d38b17FD8F92149c222361935CE7390022DE15`;
BLACKOUT lending pool (Base) `0xcCFd94F1Cd1E2Bbe7717Fc6533D42FA8BE5e457F`.

## Craft

- 119 automated tests (contracts, runtime, HTTP, wallet client, regressions found in review), CI on GitHub.
- A dashboard that labels every item as public / local simulation / injected fault, and degrades to "not verified"
  instead of showing stale authorization when reads fail.
- Comparison with two controls behind the same pool code: a naive relay (no expiry) and a freshness + valid-status gate.
  We report where BLACKOUT is *not* better: it adds deliberate recovery friction (it blocked otherwise-safe borrowing
  during flapping in the local comparison).
- Reproducible: local lab without funds (`npm test`, `npm start`), resumable public deployment, campaign scripts that
  fail on incomplete evidence, evidence generator.

## Honest limits

Test tokens and unaudited contracts; the dependency is a demo feed controlled by our key; parameters (TTL 420 s, K = 3,
spacing 90 s) are chosen for a short demo, not tuned for a market. User operations in the public scenarios were signed
from the command line; a browser-wallet extension on public networks was not exercised. Cron is billed every tick: when
the coordinator's test balance runs out, the lease expires by design until it is refunded. Origin-chain reorgs are not
handled beyond the networks' own guarantees.
