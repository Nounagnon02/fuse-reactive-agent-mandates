# BLACKOUT — completion and acceptance report

Date: 4 December 2026. Starting revision: `0804baefd68ed3c659655c582588c8b4120a904a`.

## Delivery status

The local application has been redesigned and the independently reproduced defects have been corrected. The deployment and campaign scripts have also been exercised against three local HTTP networks with a simulated Reactive relay. **Public deployment and a real browser-wallet extension on public networks remain pending test funding.** No public transaction is claimed here.

The default `npm start` now launches BLACKOUT at `http://127.0.0.1:4180`. The earlier FUSE application remains available as `npm run fuse:start`.

## Changes

| Area | Result |
| --- | --- |
| Recovery identity | Future source timestamps do not establish recovery until their time has occurred on Base; repeated arrivals cannot manufacture distinct recovery data. Honest non-future data can still progress. |
| Recovery policy | A stronger pending K survives repeated configuration changes, INVALID, emergency closure and stale-data resets. |
| Configuration | Spacing equal to TTL is rejected when the effective pending threshold requires more than one observation. |
| Wallet operations | Deposit/repay check allowance, obtain exact-amount approval if needed, await its receipt, and then submit the pool operation. Existing sufficient allowance avoids a redundant approval. |
| Wallet identity | Account/network changes are detected before subsequent transactions. A change while awaiting a submitted transaction reports its hash and unknown outcome rather than inviting a blind retry. |
| Account data | The public runtime exposes read-only balances and positions for a validated address, plus the token addresses needed by the wallet. |
| Fault controls | Drop/delay toggles send the correct desired state. Buttons retain focus across unchanged polling updates. Delayed delivery timers are cleared on shutdown. |
| Unavailable state | A request timeout or stale read removes authorization claims and hides unverified positions and metrics. A real server suspension/resume was exercised in the browser. |
| Validation | Zero, negative, malformed, overly precise and overflowing amounts are rejected with useful explanations. Unknown contract reverts are no longer invented as collateral shortages. |
| Transaction tools | A mined receipt determines success/refusal. Submitted transactions are not resent after receipt timeouts. |
| Campaign evidence | Incomplete campaigns return failure; scenarios assert expected receipts; observation campaigns count actual `LeaseRenewed` events. Faults are restored after failures where possible. |
| Comparison | The freshness control now checks valid status, sequence, clock skew and expiry. It intentionally omits recovery and configuration binding. |

## Design

The interface uses a forest-green navigation rail, light workspace, restrained lime accents and a custom SVG mark. The overview explains the safety boundary and shows a three-network signal path. Position management, fault injection and evidence each have their own section. Technical diagnostics are expandable; financial feedback stays visible, and notifications can be dismissed.

Desktop (1440 × 1000) and mobile (390 × 844) layouts were inspected with no horizontal document overflow. Keyboard focus styling, labelled controls, reduced-motion support and a skip link are included. This is not a comprehensive accessibility certification.

![Desktop](reports/completion/desktop.jpg)

## Automated verification

- Full suite after the contract, runtime and operator changes: **119 tests reported, 119 passed**, no skipped or cancelled tests. [Output](reports/completion/tests.txt).
- The final client suite, including two additional wallet cases and the last presentation changes: **18 reported tests, 18 passed**. It overlaps with the full suite above; these numbers must not be added together. [Output](reports/completion/client-final.txt).
- Independent regressions cover the three original contract defects, threshold persistence through closure/reset, honest recovery after clock skew, valid-status controls, fresh-wallet ERC20 flows, rejected/failed approvals, account changes, amount validation and both fault toggle directions.
- HTTP tests cover actual local contract updates, expiration/recovery, invalid input, Host/Origin checks, JSON/body limits and export provenance.
- JavaScript syntax and Git whitespace checks passed. Source formatting is applied with the repository's installed formatter.

The wallet client tests execute the actual client in a Node VM. Deposit and repayment use actual local EVM contracts through a simulated EIP-1193 provider. They do **not** assert that a real wallet extension has been tested on public networks.

## Browser verification

The application was operated in the integrated browser. Deposit, borrow, repay and withdraw were confirmed through displayed receipts and updated positions. After expiration, borrowing and withdrawal with debt were refused; repayment and withdrawal after clearing debt succeeded. Callback loss/delay, probe, renewal, feeder, INVALID/valid, historical replay and configuration controls were exercised. Evidence filters, amount errors, notification dismissal, navigation and JSON download were checked.

The local preview process was suspended to cause a real read timeout. Authorization cards, metrics and positions became unverified. Resuming the process restored verified reads and an OPEN authorization.

[Browser checklist](reports/completion/browser-checks.json) · [Downloaded export](reports/completion/browser-export.json) · [Mobile screenshot](reports/completion/mobile.jpg).

The downloaded export is from the final resumed browser session. It is not a single recording of every earlier interactive check. The checklist records observations made across the testing sessions.

## Local deployment rehearsal

Fresh disposable accounts and three local HTTP EVMs were used. The production deployment script ran against those RPCs, with real chain IDs and simulated Reactive infrastructure. **These are not public network receipts or latency measurements.** No private keys are included in this report or in Git.

- **31 complete lease renewals** confirmed, exceeding the requested 30.
- All four complete incident scenarios passed: stop observations, stale data, stop renewal and INVALID.
- Each scenario confirmed borrowing before the fault, a mined borrowing refusal during the fault, repayment during the incident, and successful borrowing after recovery.
- The public-runtime account endpoint returned the expected funded test account balances and all three pool positions; invalid addresses were refused.

[Rehearsal summary](reports/completion/rehearsal-summary.json) · [Detailed reports](reports/completion/rehearsal/) · [Account endpoint check](reports/completion/account-check.json).

## Comparison and limits of the claim

[All nine scenarios](reports/completion/comparison-local.md) were rerun with the stronger freshness + status control. Both BLACKOUT and that control allowed zero operations classified unsafe by this simulation. This does **not** establish that BLACKOUT is universally safer than a well-built freshness check.

BLACKOUT adds deliberate recovery friction: in the flapping scenario it blocked 40 otherwise safe attempts, versus zero for the strengthened control; recovery after several outages took an additional 40 seconds in that campaign. The product's claim is expiring permission with explicit recovery policy and configuration binding, not free availability or an invented safety advantage.

These deterministic-step simulations still execute transactions and therefore can exhibit small timing differences between runs. The ground truth is specifically source age >= TTL or INVALID status at the borrowing block, not every economic or oracle risk.

## Remaining external acceptance

1. Fund the test deployment and borrower accounts on Base Sepolia, Unichain Sepolia and Reactive Lasna.
2. Deploy the corrected contracts; record addresses, receipts and explorer links. Historical manifests are not proof of this revision.
3. Exercise a real browser wallet with zero allowances, approval rejection, account/network changes and all four operations.
4. Run the public 30-renewal campaign and the four public scenarios. Measure actual fees and transport delays before choosing production-like timing parameters.

Until those checks pass, describe the deliverable as a tested local prototype with rehearsed deployment tooling, **not a publicly validated deployment or production-ready lending protocol**.
