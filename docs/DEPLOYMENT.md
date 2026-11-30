# Deployment on public testnets (Base Sepolia, Unichain Sepolia, Reactive Lasna)

Official values (https://dev.reactive.network/origins-and-destinations, read 2026-11-27):

| Network | Chain ID | Callback proxy / system | Explorer |
|---|---|---|---|
| Base Sepolia | 84532 | proxy `0x476F44b11F5C942c58f4c8E3d0300E5710743585` | sepolia.basescan.org |
| Unichain Sepolia | 1301 | proxy `0x775c9B990ADe401060B78D0e98684eEf8d2466C1` | sepolia.uniscan.xyz |
| Reactive Lasna | 5318007 | system `0x8888888888888888888888888888888888888888` | lasna.reactscan.net |

## Accounts (test only)

Three separate keys are generated locally and stored outside the repository in `~/.config/fuse-testnet/` (mode 0600):
`owner.env` (OWNER_KEY), `service.env` (SESSION_KEY, RELAYER_KEY). Keys are never printed, committed or sent anywhere.
Public addresses used by the team deployment:

| Role | Address |
|---|---|
| Owner (deployer, admin tool) | `0x274c9605409A52a474CD29D5c608E067208B559b` |
| Session key (agent signer) | `0xd4b6B6dD0a8C1DedA03936668697D46777eDC57d` |
| Relayer (gas only) | `0x82ff80C189270BAA9C25c38b201673b489F1d6c9` |

## Steps

1. Fund the **owner** with test ETH on Base Sepolia (~0.15) and Unichain Sepolia (~0.05) from an official faucet
   (Base: docs.base.org/base-chain/tools/network-faucets; Unichain: docs.unichain.org/docs/tools/faucets).
2. lREACT for Lasna: `npm run admin -- fund-lreact 0.05` sends Base Sepolia ETH to the Reactive faucet contract
   `0x2afaFD298b23b62760711756088F75B7409f5967` (`request(address)`, 1 ETH → 100 lREACT, listed in the Reactive docs).
3. `RELAYER_ADDRESS=0x82ff… npm run admin -- fund-relayer 0.01 0.01`
4. `npm run deploy` (checks networks, proxies, balances) then `npm run deploy -- --broadcast`. The manifest is written
   after every step (`data/testnet-deployment-<ts>.json`) and copied to `docs/deployments/testnet.json`.
   After an interruption: `npm run deploy -- --broadcast --resume <manifest>`.
5. `AGENT_ADDRESS=0xd4b6… npm run admin -- create-session --quota-base 60 --quota-unichain 40 --max 20 --hours 24`
6. `FUSE_MODE=testnet npm start` (add `FUSE_COMPROMISE_TEST=1` only for the demo of the test scenario).
7. Evidence and measurements: `npm run public:loop -- --loops 10 --directions base,unichain`.

## Operations

- Fees: the UI fee panel shows coordinator balance/debt on Lasna and vault callback debt on each proxy. Any debt blocks
  Reactive execution. `coverDebt()` exists on both contracts; `npm run admin -- deposit-fees <base|unichain> <eth>`.
- A callback that did not arrive: `npm run admin -- retry <incidentId> <0|1>` (explicit operator retry, max 3, ≥ 30 s apart).
  `npm run admin -- reannounce <chain> <incidentId>` only helps if the coordinator never processed the incident.
- Manual stop: `npm run admin -- revoke`. Partial sessions are recorded in `data/testnet-session.json` and flagged in the UI.

## Local dress rehearsal (not evidence)

`FUSE_SECRETS_DIR=<throwaway dir> npm run rehearsal` starts three local nodes with the real chain IDs, test doubles at
the official proxy/system addresses and a simulated relay; run the same deploy/admin/loop commands with
`FUSE_STATE_TAG=rehearsal` and the printed RPC URLs. State files are tagged and never overwrite public state.
