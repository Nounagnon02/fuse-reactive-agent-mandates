# BLACKOUT — demo video with voice-over

| File | Use |
|---|---|
| [blackout-public-demo-narrated.mp4](blackout-public-demo-narrated.mp4) · [YouTube](https://youtu.be/CA-m6bz2P9o) | **Submission video** (2 min 38 s, under the buildathon's 3-minute limit): the captioned time-lapse with English voice-over and a quiet music bed. |
| [blackout-public-demo.mp4](blackout-public-demo.mp4) | Same pictures, no sound (2 min 18 s), for presenting while speaking live. |
| [blackout-demo-music.m4a](blackout-demo-music.m4a) | Music bed alone (5 min, fades in and out), to play quietly under a live presentation. |

How the sound was made:

- Voice: text-to-speech (Microsoft Edge neural voice `en-US-AndrewNeural`, 8 % faster than default, via the open-source `edge-tts` client). It is a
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
| 0:00–0:08 | BLACKOUT: cross-chain permissions that expire on their own. A time-lapse of a real run on three public testnets. |
| 0:08–0:21 | A lending pool on Base depends on data from Unichain. If the keeper or relayer goes silent, a classic pool keeps lending on the last value. A stop order cannot help: the component that would send it is the one that failed. |
| 0:21–0:40 | BLACKOUT flips the default: permission must be renewed, or it expires. A Reactive Cron tick on Lasna probes Unichain. The observation triggers Reactive again, which renews the lease on Base. No fresh observation, no renewal: borrowing stops by itself. Repayment stays open. |
| 0:40–0:47 | The dashboard reads the deployed contracts. The lease is open, with a seven-minute TTL. |
| 0:47–0:54 | Every hop of one loop is public. About four seconds, end to end. |
| 0:54–1:00 | Reactscan shows react running on the Unichain observation... |
| 1:00–1:06 | ...and three confirmed callbacks to Base. |
| 1:06–1:11 | On Unichain, the official proxy calls observe. |
| 1:11–1:16 | On Base, it calls renew. |
| 1:16–1:25 | A real incident. A borrow is confirmed, then we pause Reactive renewal. No stop transaction is sent to Base. |
| 1:25–1:31 | The lease is still valid, so all three gates still authorize. |
| 1:31–1:36 | Fifty seconds left. Nobody has to notice. |
| 1:36–1:42 | The lease expired by itself. Base now refuses new borrowing. |
| 1:42–1:50 | The naive relay still authorizes. A real borrow is refused on chain, while repayment goes through. |
| 1:50–1:57 | Renewal resumes. Recovery starts: one of three. BLACKOUT keeps refusing. |
| 1:57–2:02 | It needs three fresh observations, ninety seconds apart. |
| 2:02–2:06 | Two of three. |
| 2:06–2:11 | Three of three: the lease reopened. |
| 2:11–2:18 | Borrowing works again. The same check passed for stopped observations and for an invalid status. |
| 2:18–2:28 | Thirty keeper-free renewals on Base. Median latency one second, p95 four seconds. Three public incident scenarios passed. |
| 2:28–2:38 | A test-token prototype, not a production market. Code, limits and every transaction hash are in the repository. |

The machine-readable script used for synthesis is [scripts/blackout/media/narration.tsv](../../../scripts/blackout/media/narration.tsv).
