# FUSE — execution tracker

Source of truth for the buildathon delivery. Deadline verified on the official page on 2026-11-27 22:19 UTC:
**2026-12-05 21:00 UTC+1 (20:00 UTC)**. Judging gate (official): "We want to see the reactive transactions and the
callbacks they trigger on-chain. Entries without them aren't scored further."

Status values: `todo`, `doing`, `done` (acceptance met, proof linked), `blocked` (external dependency named).

| ID | Task | Depends on | Acceptance criterion | Status | Proof | Blocker |
|---|---|---|---|---|---|---|
| T01 | Git baseline, SDK as pinned submodule, no vendored SDK files | — | `git log` shows baseline import; `.gitmodules` pins reactive-lib-omni 3ade0dc | done | commit 33e645f | — |
| T02 | Regression tests reproducing audit defects (honest over-cap invoice revokes mandate; `1,000` misread; `/api/pay` signs arbitrary intents) | T01 | Tests fail on baseline, pass after fixes | done | baseline behaviour reproduced by the audit scripts on 33e645f; regression tests in test/security.test.mjs, test/extract.test.mjs, test/server.test.mjs (35/35) | — |
| T03 | Deterministic pre-check before signature | T02 | 25 FUSD > cap 20 and unauthorised payee: no signature, no tx, no revocation | done | lib/protocol.mjs precheck(); tests assert unchanged block heights | — |
| T04 | Separate normal path from compromise-test path; close `/api/pay` | T03 | Public mode exposes no arbitrary-signing endpoint; compromise test is explicit and opt-in | done | /api/pay → 404 (test/server.test.mjs); /api/test/violation gated by FUSE_COMPROMISE_TEST | — |
| T05 | Key separation: owner key only in admin tool | T04 | Invoice service process never loads the owner key in testnet mode | done | lib/config.mjs refuses to start with OWNER_KEY; scripts/admin.mjs holds owner ops; verified in rehearsal | — |
| T06 | Extraction fixes (separators, currency position, totals, reference addresses, network context) | T02 | Unit tests for each confirmed bug; ambiguous `1,000` -> clarification | done | lib/extract.mjs, test/extract.test.mjs | — |
| T07 | Blind dev/test corpus, test set frozen by hash before final comparison | — | `eval/test-set.json` SHA-256 committed before any final run | done | commit ad3094f, sha256 c75f8b7f…; pre-registration a517941 | — |
| T08 | Model comparison: first-candidate, deterministic, Qwen 0.5B, larger local model; pinned revisions | T06, T07 | Raw outputs + metrics per category in `docs/reports/eval-v2/` | doing | dev reports committed; test run in progress (first attempt killed, likely out of memory; now checkpointed) | — |
| T09 | Testnet adapter: persistent cursors, Lasna coordinator events, partial sessions, debts/balances | T05 | Journal recovers in seconds after restart; Lasna tx shown | done (rehearsal) | rehearsal: state rebuilt in 95 ms with Lasna events; public confirmation pending T12 | — |
| T10 | Test wallets (owner / session signer / relayer) stored outside the repo | — | Keys in `~/.config/fuse-testnet` (0600), never printed | done | addresses in `docs/DEPLOYMENT.md` | — |
| T11 | Fund owner on Base Sepolia + Unichain Sepolia; lREACT via official faucet contract | T10 | Non-zero balances on 3 networks | blocked | | Testnet faucets need a human (login/CAPTCHA) |
| T12 | Deploy coordinator + vaults + tokens; verify sources | T11 | Manifest with addresses and tx hashes; explorer links | todo | | |
| T13 | Public loops both directions with evidence (payment, signed violation, incident, Reactive tx, callback, revoked read, refused retry) | T12 | `docs/PUBLIC_EVIDENCE.md` with tx/block/explorer per step | todo | | |
| T14 | Exposure measurement (>=10 loops per direction if feasible) | T13 | Sample size, latencies, failures, exposure vs transferred | todo | | |
| T15 | UI fixes (closed mandate, pending revocation, timer, readable refusals/reasons, local labels, decision card, hostile preset, fonts/CSP, favicon, EN/FR) | T03 | Verified in Chrome desktop + small screen, console clean | done (local) | Chrome 1440 px and 500 px (Chrome minimum width): no overflow, no text < 13 px, console clean, degraded state verified; testnet-mode screens pending T12 | — |
| T16 | English README, architecture, threat model, limits | T13 | Docs match code and evidence | todo | | |
| T17 | Public GitHub repo, secret scan, CI green on GitHub | T16 | Remote commit + green workflow run URL | done (branch) | https://github.com/Nounagnon02/fuse-reactive-agent-mandates — PR #1; CI success on 09fcf05: actions/runs/46121958358 | final docs pending T13 |
| T18 | Licence situation documented; question to Reactive drafted (not sent) | T01 | `docs/LICENSES.md` | done | docs/LICENSES.md (submodule ≠ legal clearance; question drafted, not sent) | confirmation from Reactive |
| T19 | Demo video < 3 min (EN) or exact remaining steps | T13, T15 | File duration checked | todo | | |
| T20 | Submission text + final archive + launch instructions | all | `docs/SUBMISSION.md`, archive rebuilt | todo | | |

## Log

- 2026-11-27 22:19 UTC — Official page re-read: deadline and judging gate unchanged.
- 2026-11-27 — Audit findings reproduced earlier: honest 25 FUSD invoice with a 20 FUSD cap revokes both vaults; `1,000 FUSD` parsed as 1; model picks first candidate.
- 2026-11-27 — Three dedicated test accounts created locally; balances 0 on Base Sepolia, Unichain Sepolia, Lasna.
- 2026-11-27 — Reactive SDK licence: repository has no licence file, sources carry `UNLICENSED`; official demos (GPL-2.0-or-later) consume it as a git submodule. FUSE references it the same way and does not redistribute its files. Legal status still unconfirmed (see T18).

## Pre-registration before the test-set run (2026-11-28, before opening eval/test-set.json)

Development-set results (30 cases, rules written while looking at this set, hence optimistic):
first-candidate 16/30 (6 wrong payments executed even with the pre-check), rules 30/30, legacy 0.5B 7/30 (14 invalid outputs),
0.5B constrained 7/30 (abstains), 1.5B constrained 23/30 (7 wrong proposals), agreement rules+1.5B 26/30 (0 wrong proposals).

Product default chosen now: `EXTRACTOR=agreement` with Qwen2.5-1.5B (pinned). Rationale: the model is an independent second
reader; a payment is proposed only when the deterministic rules and the model agree exactly.

Hypotheses evaluated on the frozen test set (families B–F = "semantic selection" subset):
- H1: the 1.5B model alone beats the first-candidate rule on the semantic subset (correct decisions).
- H2: the agreement strategy proposes fewer wrong payments than the rules alone (the model catches rule errors).
  If the rules make no wrong proposal on the test set, H2 cannot be demonstrated and is reported as not shown.
- H3: the 1.5B model alone is at least as accurate as the rules (expected to be false; reported either way).
No prompt, rule or code change between this note and the test run.

- 2026-11-28 — CI failed once on GitHub (stale cached block in ethers after evm_mine in the expiry test); fixed by reading chain time via raw RPC (09fcf05); CI green.
- 2026-11-28 — Owner account still unfunded on Base Sepolia and Unichain Sepolia (checked several times). Public deployment blocked.
