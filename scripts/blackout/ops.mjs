// BLACKOUT operator + test-borrower tool (testnet or tagged rehearsal).
//   status
//   publish <price>              dependency operator publishes a fresh datum
//   feeder <everySec> <minutes>  publish periodically (the dependency's own operator, not our keeper)
//   dep-status valid|invalid     flag the dependency (does not refresh updatedAt)
//   probe on|off                 fault lever: probe emits or skips observations
//   renewal pause|resume         fault lever: coordinator stops forwarding observations
//   probe-requests pause|resume  fault lever: coordinator stops requesting probes on Cron
//   config <ttl>                 configuration change (invalidates leases, restarts recovery)
//   observe                      owner-triggered probe (labelled manual)
//   fund-user <baseEth>          gas for the test borrower
//   fund-coordinator <lREACT>    refill the coordinator on Lasna (pays Cron ticks and callbacks)
//   cover-debt                   settle the coordinator's Reactive debt after a refill
//   user <deposit|borrow|repay|withdraw> <pool> <amount>   test borrower; refusals are MINED (fixed gas) for evidence
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { Wallet, NonceManager, parseEther, formatEther } from "ethers";
import {
  loadKeys,
  providers,
  contracts,
  ownerSigners,
  loadManifest,
  reportDir,
} from "../../lib/blackout/net.mjs";
import { readState } from "../../lib/blackout/view.mjs";

export async function context({ owner = true, user = true } = {}) {
  loadKeys({ owner, user });
  const p = providers();
  const m = loadManifest();
  const s = owner ? ownerSigners(p) : {};
  if (user && process.env.BLACKOUT_USER_KEY)
    s.user = new NonceManager(
      new Wallet(process.env.BLACKOUT_USER_KEY, p.base),
    );
  return { p, m, s, c: contracts(p, m, s) };
}

export function record(entry) {
  fs.mkdirSync(reportDir(), { recursive: true });
  fs.appendFileSync(
    `${reportDir()}/ops-log.jsonl`,
    JSON.stringify({ time: new Date().toISOString(), ...entry }) + "\n",
  );
}

export async function userOp(ctx, op, pool, amount) {
  if (
    !["deposit", "borrow", "repay", "withdraw"].includes(op) ||
    !ctx.c.pools[pool]
  )
    throw Error("Unknown operation or pool");
  const c = ctx.c.pools[pool];
  const value = parseEther(String(amount));
  if (value <= 0n) throw Error("Amount must be positive");
  const result = (r, hash) => ({
    op,
    pool,
    amount,
    status: r
      ? Number(r.status) === 1
        ? "confirmed"
        : "refused-on-chain"
      : "unverified",
    tx: r?.hash ?? hash,
    block: r?.blockNumber,
    receiptStatus: r?.status,
  });
  let submitted;
  try {
    submitted = await c[op](value);
    return result(await submitted.wait(), submitted.hash);
  } catch (e) {
    if (e.receipt) return result(e.receipt, submitted?.hash);
    // Never resend an operation whose broadcast status is unknown: that could borrow twice.
    if (
      !submitted &&
      e.code === "CALL_EXCEPTION" &&
      e.action === "estimateGas" &&
      (op === "borrow" || op === "withdraw")
    ) {
      c.runner?.reset?.();
      let retry;
      try {
        retry = await c[op](value, { gasLimit: 250000 });
        return result(await retry.wait(), retry.hash);
      } catch (err) {
        return {
          ...result(err.receipt, retry?.hash),
          error: err.shortMessage || err.message,
        };
      }
    }
    return {
      ...result(null, submitted?.hash),
      error: e.shortMessage || e.message,
    };
  }
}

async function main() {
  const [cmd, ...a] = process.argv.slice(2);
  // Levers send a transaction: refuse to run without an explicit value instead of silently using a default.
  const LEVER_VALUES = {
    probe: ["on", "off"],
    renewal: ["pause", "resume"],
    "probe-requests": ["pause", "resume"],
    "dep-status": ["valid", "invalid"],
  };
  if (LEVER_VALUES[cmd] && !LEVER_VALUES[cmd].includes(a[0]))
    throw Error(`usage: ${cmd} ${LEVER_VALUES[cmd].join("|")} (sends a transaction)`);
  const ctx = await context();
  const { c } = ctx;
  const send = async (label, f) => {
    const r = await (await f()).wait();
    const out = {
      cmd: label,
      tx: r.hash,
      block: r.blockNumber,
      label: [
        "probe",
        "renewal",
        "probe-requests",
        "dep-status",
        "config",
      ].includes(cmd)
        ? "injected-fault"
        : "operator",
    };
    record(out);
    return out;
  };
  let res;
  switch (cmd) {
    case "status":
      res = await readState({
        base: { provider: ctx.p.base },
        unichain: { provider: ctx.p.unichain },
        ...c,
        userAddress: ctx.m.user,
      });
      res.balances = {};
      for (const k of ["unichain", "base", "lasna"])
        res.balances[k] = formatEther(await ctx.p[k].getBalance(ctx.m.owner));
      // Cron ticks are paid from this balance; when it runs out, renewals stop and the lease expires.
      res.balances.coordinatorLasna = formatEther(
        await ctx.p.lasna.getBalance(ctx.m.lasna.coordinator),
      );
      break;
    case "fund-coordinator":
      if (!(Number(a[0]) > 0))
        throw Error("usage: fund-coordinator <lREACT> (sends a transaction)");
      res = await send("fund-coordinator " + a[0], () =>
        ctx.s.lasna.sendTransaction({
          to: ctx.m.lasna.coordinator,
          value: parseEther(a[0]),
        }),
      );
      break;
    case "cover-debt":
      res = await send("coverDebt", () => c.coordinator.coverDebt());
      break;
    case "publish":
      res = await send("publish", () =>
        c.dependency.publish(BigInt(Math.round(Number(a[0] || 2000) * 1e8))),
      );
      break;
    case "feeder": {
      const every = Number(a[0] || 60) * 1000,
        until = Date.now() + Number(a[1] || 10) * 60000;
      let price = 2000;
      while (Date.now() < until) {
        price += Math.random() * 2 - 1;
        console.log(
          JSON.stringify(
            await send("publish", () =>
              c.dependency.publish(BigInt(Math.round(price * 1e8))),
            ),
          ),
        );
        await new Promise((r) => setTimeout(r, every));
      }
      res = { done: true };
      break;
    }
    case "dep-status":
      res = await send("dep-status " + a[0], () =>
        c.dependency.setStatus(a[0] === "invalid" ? 2 : 1),
      );
      break;
    case "probe":
      res = await send("probe " + a[0], () =>
        c.source.setProbeEnabled(a[0] !== "off"),
      );
      break;
    case "renewal":
      res = await send("renewal " + a[0], () =>
        c.coordinator.setRenewalPaused(a[0] === "pause"),
      );
      break;
    case "probe-requests":
      res = await send("probe-requests " + a[0], () =>
        c.coordinator.setProbePaused(a[0] === "pause"),
      );
      break;
    case "config": {
      const cfg = await c.registry.configs(ctx.m.base.pools.blackout);
      res = await send("config ttl " + a[0], () =>
        c.registry.setConfig(
          ctx.m.base.pools.blackout,
          Number(a[0]),
          Number(cfg.maxFutureSkew),
          Number(cfg.recoveryK),
          Number(cfg.recoverySpacing),
        ),
      );
      break;
    }
    case "observe":
      res = await send("observe-manual", () => c.source.observeManual());
      break;
    case "fund-user":
      res = await send("fund-user", () =>
        ctx.s.base.sendTransaction({
          to: ctx.m.user,
          value: parseEther(a[0] || "0.003"),
        }),
      );
      break;
    case "user": {
      const [op, pool = "blackout", amount = "10"] = a;
      if (op === "deposit" || op === "repay") {
        const tok = op === "deposit" ? c.collateral : c.debt;
        await (
          await tok
            .connect(ctx.s.user)
            .approve(ctx.m.base.pools[pool], parseEther("1000000"))
        ).wait();
      }
      res = await userOp(
        {
          c: {
            pools: Object.fromEntries(
              Object.entries(c.pools).map(([k, x]) => [
                k,
                x.connect(ctx.s.user),
              ]),
            ),
          },
        },
        op,
        pool,
        amount,
      );
      record({ cmd: "user " + op, ...res, label: "public-or-rehearsal" });
      break;
    }
    default:
      throw Error(
        "unknown command; see the header of scripts/blackout/ops.mjs",
      );
  }
  console.log(
    JSON.stringify(
      res,
      (k, v) => (typeof v === "bigint" ? v.toString() : v),
      2,
    ),
  );
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
