# BLACKOUT — demo video with voice-over

| File | Use |
|---|---|
| [blackout-public-demo-narrated.mp4](blackout-public-demo-narrated.mp4) | **Submission video** (3 min 50 s): the captioned time-lapse with English voice-over and a quiet music bed. |
| [blackout-public-demo.mp4](blackout-public-demo.mp4) | Same pictures, no sound (2 min 18 s), for presenting while speaking live. |
| [blackout-demo-music.m4a](blackout-demo-music.m4a) | Music bed alone (5 min, fades in and out), to play quietly under a live presentation. |

How the sound was made:

- Voice: text-to-speech (Microsoft Edge neural voice `en-US-AndrewNeural`, via the open-source `edge-tts` client). It is a
  synthetic voice, not a team member. The script below says nothing that is not in the captions or in
  [PUBLIC_EVIDENCE.md](../PUBLIC_EVIDENCE.md).
- Music: synthesized for this video by [scripts/blackout/media/music.py](../../../scripts/blackout/media/music.py) — a soft
  Am–F–C–G pad and a quiet clock tick every second. No third-party recording is used. The music is lowered automatically
  while the voice speaks.
- Pictures: unchanged from the silent video. Segments were held on their last frame where the voice needs more time.
  The time-lapse is still a compressed capture of a real public run, as its captions state.

## Voice-over script

| Time | Narration |
|---|---|
| 0:00–0:13 | BLACKOUT. Cross-chain permissions that expire on their own. What follows is a time-lapse of a real run on three public testnets: Unichain Sepolia, Reactive Lasna, and Base Sepolia. |
| 0:13–0:31 | The problem. A lending pool on Base depends on data that lives on Unichain. If the keeper, the relayer or the oracle goes silent, a classic pool keeps the last value, and keeps lending. A stop order cannot help: the component that would send it is the one that failed. |
| 0:31–0:54 | BLACKOUT flips the default. Permission must be renewed, or it expires. A Reactive Cron tick on Lasna requests a probe on Unichain. The observation log triggers Reactive again, which calls renew on Base. Expiry is the source time plus a time to live. No fresh observation means no renewal, and borrowing stops by itself. Repayment always stays open. |
| 0:54–1:06 | This dashboard reads the deployed contracts. The lease is open, with a TTL of four hundred and twenty seconds. Recovery needs three distinct fresh observations. |
| 1:06–1:19 | One loop, with every hop public. Probe requested on Lasna, observation on Unichain, renewal requested, lease renewed on Base. About four seconds, end to end. |
| 1:19–1:26 | On Reactscan, the system contract runs react on the Unichain observation log. |
| 1:26–1:34 | That triggers three callbacks to Base Sepolia: the BLACKOUT registry and two control gates. All confirmed. |
| 1:34–1:40 | On Unichain, the official callback proxy calls observe on our probe. |
| 1:40–1:47 | On Base, the official callback proxy calls renew, which extends the lease. |
| 1:47–1:57 | Now, a real incident. A borrow is confirmed. Then we pause Reactive renewal on Lasna. No stop transaction is ever sent to Base. |
| 1:57–2:04 | Renewal is paused, but the lease is still valid. All three gates still authorize. |
| 2:04–2:10 | Expires in fifty seconds. Nobody has to notice the outage. |
| 2:10–2:19 | The lease expired by itself, three hundred and seventy-seven seconds after the fault. Base now refuses new borrowing. |
| 2:19–2:31 | Same observation, different decisions. The naive relay still authorizes. A real borrow is refused on chain, while repayment is confirmed. Repayment is never blocked. |
| 2:31–2:42 | Renewal resumes. The next fresh observation starts recovery: one of three. BLACKOUT keeps refusing, while the other gates have already reopened. |
| 2:42–2:49 | Recovery needs three distinct fresh observations, at least ninety seconds apart. |
| 2:49–2:53 | Two of three. |
| 2:53–3:00 | Three of three. The lease reopened, three hundred and forty-one seconds after the restore. |
| 3:00–3:10 | Borrowing is confirmed again. Every row links to a public explorer. The same check passed for stopped observations, and for an invalid status. |
| 3:10–3:29 | The numbers. Thirty keeper-free renewals on Base. Median latency, one second; ninety-fifth percentile, four seconds. About zero point zero four five test REACT per renewal. Three public incident scenarios passed, and eleven contracts are verified on Sourcify. |
| 3:29–3:50 | The honest limits. This is a test-token prototype, not a production lending market. A browser wallet and the scripted stale-data scenario were not shown publicly, and recovery friction can block otherwise safe borrowing. Code, evidence and every transaction hash are in the repository. |

The machine-readable script used for synthesis is [scripts/blackout/media/narration.tsv](../../../scripts/blackout/media/narration.tsv).
