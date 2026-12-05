# BLACKOUT — demo script (under 3 minutes)

Two ways to present it. The recorded video is a **time-lapse of a real public run** — with text-to-speech voice-over and
music in `media/blackout-public-demo-narrated.mp4` (3 min 50 s, script in [media/VOICEOVER.md](media/VOICEOVER.md)), or
silent in `media/blackout-public-demo.mp4` (2 min 18 s, timings below) for a presenter speaking live, optionally over
`media/blackout-demo-music.m4a` at low volume:
every frame is a capture of the dashboard reading the public testnet contracts, compressed in time and captioned. It is
labelled as such in the video. For a live presentation, use the same order with the commands at the end.

| Time | On screen | Say / caption |
|---|---|---|
| 0:00–0:06 | Title card | "BLACKOUT — safety that stays on. Recorded on Unichain Sepolia, Reactive Lasna and Base Sepolia, 4–5 December 2026. Faults are injected by us and labelled." |
| 0:06–0:15 | Problem card | "A lending pool on Base depends on data from Unichain. If the relay or keeper goes silent, a naive pool keeps lending on the last value. A stop order cannot help: the component that would send it is the one that failed." |
| 0:15–0:26 | Loop card | "BLACKOUT makes permission expire. Reactive Cron on Lasna → callback to the Unichain probe → `Observation` → `react()` on Lasna → callback `renew()` on Base. No observation, no renewal; the lease runs out by itself." |
| 0:26–1:01 | Dashboard OPEN; evidence table; Reactscan react + 3 callbacks; Uniscan callback; Base callback | "Public, end to end: the Reactive transaction, its three confirmed callbacks on Base, and the callback on Unichain delivered through the official proxy. About 4 s from Cron tick to Base renewal." |
| 1:01–2:00 | Captioned time-lapse of the public `renewal-stopped` scenario (01:38–01:51 UTC, 5 Dec) | "Borrow confirmed. We pause Reactive renewal on Lasna (injected fault). The lease counts down; no stop transaction is sent. After 377 s it expires; the naive control still authorizes. A borrow is mined and refused; repay still works. We resume renewal: recovery needs three distinct fresh observations 90 s apart — 1/3, 2/3, OPEN after 341 s. Borrow confirmed again." |
| 2:00–2:09 | Numbers card | 30 renewals; median 1 s, p95 4 s; 3/3 public scenarios; ≈0.045 lREACT per renewal; 11 contracts exact_match; 377 s / 341 s. |
| 2:09–2:18 | Limits + links | "Test tokens, demo feed, demo timing; wallet operations signed from the CLI; stale-data scenario not run publicly. Repo, evidence and hashes in `docs/blackout/PUBLIC_EVIDENCE.md`." |

Dashboard times in the captures are shown in UTC+1 (the capture machine's zone); captions use UTC.

## Live commands (public testnets)

```sh
export UNICHAIN_RPC=https://unichain-sepolia-rpc.publicnode.com BASE_RPC=https://base-sepolia-rpc.publicnode.com
export NODE_OPTIONS="--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000"
BLACKOUT_MODE=testnet npm start                                  # dashboard, read-only, http://127.0.0.1:4180
npm run blackout:ops -- status                                   # same state from the CLI
npm run blackout:campaign -- scenario stop-observations --feed 60   # owner key + borrower key, ~15 min
```

**Before any live demo, check the coordinator balance** (`npm run blackout:ops -- status`). It must hold lREACT for Cron
ticks (≈0.029 lREACT per tick, one tick ≈108 s, so ≈1 lREACT per hour). On 5 December after the scenarios it held
about 0.008 lREACT, i.e. it is about to stop: the lease will then be closed (by design). To bring it back, send lREACT to
the coordinator on Lasna (`npm run blackout:ops -- fund-coordinator <amount>`), call `coverDebt()`
(`npm run blackout:ops -- cover-debt`), and restart the demo feed (`npm run blackout:ops -- feeder 60 30`); the lease reopens after K = 3 fresh observations
(≈5–6 minutes). Without a refund, present the recorded video and the explorer links instead.
