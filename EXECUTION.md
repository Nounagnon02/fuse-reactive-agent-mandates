# FUSE — execution tracker

Source of truth for the buildathon delivery. Deadline verified on the official page on 2026-11-27 22:19 UTC:
**2026-12-05 21:00 UTC+1 (20:00 UTC)**. Judging gate (official): "We want to see the reactive transactions and the
callbacks they trigger on-chain. Entries without them aren't scored further."

Status values: `todo`, `doing`, `done` (acceptance met, proof linked), `blocked` (external dependency named).

| ID | Task | Depends on | Acceptance criterion | Status | Proof | Blocker |
|---|---|---|---|---|---|---|
| T01 | Git baseline, SDK as pinned submodule, no vendored SDK files | — | `git log` shows baseline import; `.gitmodules` pins reactive-lib-omni 3ade0dc | done | commit 33e645f | — |
| T02 | Regression tests reproducing audit defects (honest over-cap invoice revokes mandate; `1,000` misread; `/api/pay` signs arbitrary intents) | T01 | Tests fail on baseline, pass after fixes | todo | | |
| T03 | Deterministic pre-check before signature | T02 | 25 FUSD > cap 20 and unauthorised payee: no signature, no tx, no revocation | todo | | |
| T04 | Separate normal path from compromise-test path; close `/api/pay` | T03 | Public mode exposes no arbitrary-signing endpoint; compromise test is explicit and opt-in | todo | | |
| T05 | Key separation: owner key only in admin tool | T04 | Invoice service process never loads the owner key in testnet mode | todo | | |
| T06 | Extraction fixes (separators, currency position, totals, reference addresses, network context) | T02 | Unit tests for each confirmed bug; ambiguous `1,000` -> clarification | todo | | |
| T07 | Blind dev/test corpus, test set frozen by hash before final comparison | — | `eval/test-set.json` SHA-256 committed before any final run | todo | | |
| T08 | Model comparison: first-candidate, deterministic, Qwen 0.5B, larger local model; pinned revisions | T06, T07 | Raw outputs + metrics per category in `docs/reports/eval-v2/` | todo | | |
| T09 | Testnet adapter: persistent cursors, Lasna coordinator events, partial sessions, debts/balances | T05 | Journal recovers in seconds after restart; Lasna tx shown | todo | | |
| T10 | Test wallets (owner / session signer / relayer) stored outside the repo | — | Keys in `~/.config/fuse-testnet` (0600), never printed | done | addresses in `docs/DEPLOYMENT.md` | — |
| T11 | Fund owner on Base Sepolia + Unichain Sepolia; lREACT via official faucet contract | T10 | Non-zero balances on 3 networks | blocked | | Testnet faucets need a human (login/CAPTCHA) |
| T12 | Deploy coordinator + vaults + tokens; verify sources | T11 | Manifest with addresses and tx hashes; explorer links | todo | | |
| T13 | Public loops both directions with evidence (payment, signed violation, incident, Reactive tx, callback, revoked read, refused retry) | T12 | `docs/PUBLIC_EVIDENCE.md` with tx/block/explorer per step | todo | | |
| T14 | Exposure measurement (>=10 loops per direction if feasible) | T13 | Sample size, latencies, failures, exposure vs transferred | todo | | |
| T15 | UI fixes (closed mandate, pending revocation, timer, readable refusals/reasons, local labels, decision card, hostile preset, fonts/CSP, favicon, EN/FR) | T03 | Verified in Chrome desktop + small screen, console clean | todo | | |
| T16 | English README, architecture, threat model, limits | T13 | Docs match code and evidence | todo | | |
| T17 | Public GitHub repo, secret scan, CI green on GitHub | T16 | Remote commit + green workflow run URL | todo | | |
| T18 | Licence situation documented; question to Reactive drafted (not sent) | T01 | `docs/LICENSES.md` | todo | | |
| T19 | Demo video < 3 min (EN) or exact remaining steps | T13, T15 | File duration checked | todo | | |
| T20 | Submission text + final archive + launch instructions | all | `docs/SUBMISSION.md`, archive rebuilt | todo | | |

## Log

- 2026-11-27 22:19 UTC — Official page re-read: deadline and judging gate unchanged.
- 2026-11-27 — Audit findings reproduced earlier: honest 25 FUSD invoice with a 20 FUSD cap revokes both vaults; `1,000 FUSD` parsed as 1; model picks first candidate.
- 2026-11-27 — Three dedicated test accounts created locally; balances 0 on Base Sepolia, Unichain Sepolia, Lasna.
- 2026-11-27 — Reactive SDK licence: repository has no licence file, sources carry `UNLICENSED`; official demos (GPL-2.0-or-later) consume it as a git submodule. FUSE references it the same way and does not redistribute its files. Legal status still unconfirmed (see T18).
