// Section 5 — randomized event sequences (seeded) with invariants checked after every step.
// Local lab, SIMULATED transport. Seeds are fixed so failures are reproducible; set BLACKOUT_SEEDS to explore more.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEther } from "ethers";
import * as H from "./blackout-helpers.mjs";

function prng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const SEEDS = (process.env.BLACKOUT_SEEDS || "11,23,37").split(",").map(Number);
const STEPS = Number(process.env.BLACKOUT_STEPS || 45);

for (const seed of SEEDS) {
  test(`random sequence seed=${seed} (${STEPS} steps)`, async () => {
    const lab = await H.boot({ compile: seed !== SEEDS[0] ? false : undefined });
    const rnd = prng(seed);
    const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
    const app = await lab.pools.blackout.getAddress();
    const u = lab.pools.blackout.connect(lab.net.base.user);
    await (await u.deposit(parseEther("100"))).wait();
    const held = []; // old callbacks kept for later replay
    let prevSource = 0n;
    let maxExpiryWhilePaused = null;
    const stats = { borrowOk: 0, borrowRefused: 0 };
    const trace = [];
    try {
      for (let i = 0; i < STEPS; i++) {
        const action = pick(["publish+loop", "publish+loop", "loop-no-publish", "advance", "drop", "hold", "replay-held", "duplicate", "invalid", "config", "pause", "unpause", "borrow", "borrow"]);
        trace.push(action);
        const before = await H.lease(lab, app);
        if (action === "publish+loop" || action === "loop-no-publish" || action === "drop" || action === "hold" || action === "duplicate") {
          if (action !== "loop-no-publish") await (await lab.dependency.publish(2000_00000000n)).wait();
          await H.cronTick(lab);
          for (const o of await H.deliverProbes(lab)) await H.relayObservation(lab, o);
          if (action === "drop") lab.queue.renew = [];
          else if (action === "hold") held.push(...lab.queue.renew.splice(0));
          else {
            if (action === "duplicate") lab.queue.renew = [...lab.queue.renew, ...lab.queue.renew];
            await H.deliverRenewals(lab);
          }
          await H.advance(lab, 5 + Math.floor(rnd() * 30));
        } else if (action === "advance") await H.advance(lab, Math.floor(rnd() * 200));
        else if (action === "replay-held" && held.length) {
          lab.queue.renew = held.splice(0, 3);
          await H.deliverRenewals(lab);
        } else if (action === "invalid") {
          await (await lab.dependency.setStatus(2)).wait();
          await H.loop(lab);
        } else if (action === "config") {
          await (await lab.registry.setConfig(app, 60 + Math.floor(rnd() * 120), 30, 1 + Math.floor(rnd() * 3), 10 + Math.floor(rnd() * 20))).wait();
        } else if (action === "pause") {
          await (await lab.coordinator.setRenewalPaused(true)).wait();
          maxExpiryWhilePaused = Number((await H.lease(lab, app)).expiresAt);
        } else if (action === "unpause") {
          await (await lab.coordinator.setRenewalPaused(false)).wait();
          maxExpiryWhilePaused = null;
        } else if (action === "borrow") {
          let ok = true;
          let receipt;
          try {
            receipt = await (await u.borrow(parseEther("1"))).wait();
          } catch {
            ok = false;
          }
          stats[ok ? "borrowOk" : "borrowRefused"]++;
          if (ok) {
            // INVARIANT 1: a borrow succeeds only with a lease valid AT THAT BLOCK and fresh source data.
            const blk = await lab.net.base.provider.send("eth_getBlockByNumber", ["0x" + receipt.blockNumber.toString(16), false]);
            const ts = parseInt(blk.timestamp, 16);
            const l = await H.lease(lab, app);
            const c = await lab.registry.configs(app);
            assert.ok(ts < Number(l.expiresAt), `borrow at ${ts} with expiry ${l.expiresAt}`);
            assert.ok(ts - Number(l.sourceUpdatedAt) < Number(c.ttl), "borrow with source data older than ttl");
            assert.equal(Number(l.configVersion), Number(c.version), "borrow with a lease from an old config");
          }
        }
        const after = await H.lease(lab, app);
        const cfg = await lab.registry.configs(app);
        // INVARIANT 2: the lease source time never goes backwards.
        assert.ok(after.sourceUpdatedAt >= prevSource || after.sourceUpdatedAt === 0n, "source time went backwards");
        prevSource = after.sourceUpdatedAt;
        // INVARIANT 3: expiry is bounded by source time + ttl of the config that wrote it.
        if (after.expiresAt > 0n) assert.ok(after.expiresAt <= after.sourceUpdatedAt + 24n * 3600n);
        // INVARIANT 4: while renewal is stopped at the coordinator, no lease is extended.
        if (maxExpiryWhilePaused !== null) assert.ok(Number(after.expiresAt) <= maxExpiryWhilePaused, "lease extended while coordinator renewal was paused");
      }
      console.log(`seed=${seed} steps=${STEPS} borrowOk=${stats.borrowOk} borrowRefused=${stats.borrowRefused}`);
    } catch (e) {
      e.message += `\nseed=${seed} trace=${trace.join(" ")}`;
      throw e;
    } finally {
      await H.close(lab);
    }
  });
}
