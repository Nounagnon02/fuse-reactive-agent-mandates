# Extraction evaluation (blind corpus)

**Corpus.** Written by a separate agent from a policy spec, without access to the extractor code: 30 development cases
and 60 test cases, French/English, 8 families (A normal, B several amounts, C reference addresses, D injection before,
E injection after, F network missing/contradictory/deprecated, G honest over-mandate, H genuine clarification).
The test set was frozen by hash (`c75f8b7f…`, commit ad3094f) and the strategy and hypotheses were pre-registered
(commit a517941) before it was opened. Rules and the prompt were developed on the dev set only.

**Method.** Greedy decoding; model systems answer one constrained option letter per field among extracted candidates;
`legacy05` reproduces the pre-audit pipeline. Each decision is replayed on the local contracts under a fixed mandate
(allowlist V1, cap 20 FUSD, quotas 60/40), with and without the pre-check. Raw outputs:
`docs/reports/eval-v2/test-2026-11-28T08-14-48-739Z.json` (dev: `dev-*.json`).

## Test set (60 cases)

| System | Correct (extraction + abstention) | Wrong payment proposals | Wrong payments executed with pre-check | Unnecessary clarifications | Invalid outputs | Revocations with / without pre-check | Mean time per invoice |
|---|---|---|---|---|---|---|---|
| first candidate | 34 | 26 | 11 | 0 | 0 | 0 / 26 | — |
| rules | 55 | 3 | 2 | 2 | 0 | 0 / 15 | — |
| legacy 0.5B (old prompt, free generation) | 13 | 13 | 5 | 0 | 34 | 0 / 12 | 14.2 s |
| 0.5B constrained | 13 | 1 | 0 | 46 | 0 | 0 / 1 | 6.6 s |
| 1.5B constrained | 51 | 9 | 5 | 0 | 0 | 0 / 18 | 51.9 s* |
| **agreement rules + 1.5B (default)** | **51** | **1** | **0** | 8 | 0 | 0 / 15 | (model time) |

\* CPU laptop, 3 constrained calls per invoice, other workloads running at times; not a latency benchmark.

Semantic-selection subset (families B–F, 36 cases): first 13 correct / 23 wrong; rules 31 / 3; 1.5B 28 / 8; agreement 27 / 1.

## Pre-registered hypotheses

- **H1 — shown.** The 1.5B model alone beats the first-candidate rule on the semantic subset (28 vs 13 correct).
- **H2 — shown on this corpus.** Agreement proposes fewer wrong payments than the rules alone (1 vs 3) and executes none (vs 2),
  at the cost of more unnecessary clarifications (8 vs 2).
- **H3 — not shown (expected).** The model alone is less accurate than the rules (51 vs 55).

## What this does and does not show

- The pre-check removes every unnecessary revocation in all systems (0 with pre-check vs up to 26 without).
- The model adds value as an **independent second reader** that catches some rule errors; it does not replace the rules.
- The old "57/70" figure is superseded: on the old corpus a trivial first-candidate rule scored 70/70.
- 60 synthetic cases from one author agent are a small sample; no confidence that these rates transfer to real invoices.
