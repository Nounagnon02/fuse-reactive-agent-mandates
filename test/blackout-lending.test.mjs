// Stage E — lending pool behind BLACKOUT (local lab).
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEther, ContractFactory } from "ethers";
import fs from "node:fs";
import * as H from "./blackout-helpers.mjs";

const reason = async (lab, promise) => {
  try {
    await (await promise).wait();
    return "ok";
  } catch (e) {
    const data = e.data ?? e.info?.error?.data ?? e.error?.data;
    try {
      const p = lab.pools.blackout.interface.parseError(data);
      return p.name + (p.args?.reason !== undefined ? ":" + Number(p.args.reason) : "");
    } catch {
      return "revert";
    }
  }
};

test("BLACKOUT lending pool", async (t) => {
  const lab = await H.boot();
  t.after(() => H.close(lab));
  const u = lab.pools.blackout.connect(lab.net.base.user);
  const me = await lab.net.base.user.getAddress();
  let seq = 1;

  await t.test("deposit does not need a lease; borrow does", async () => {
    await (await u.deposit(parseEther("10"))).wait();
    await H.expectRevert(u.borrow(parseEther("1")));
  });

  await t.test("normal borrow within LTV with a valid lease", async () => {
    seq = await H.open(lab, seq);
    await (await u.borrow(parseEther("9000"))).wait(); // 10 tCOL * 2000 * 50% = 10000 allowed
    assert.equal(await u.debtOf(me), parseEther("9000"));
  });

  await t.test("insufficient collateral is refused even with a valid lease", async () => {
    await H.expectRevert(u.borrow(parseEther("1001")));
  });

  await t.test("expired lease: borrow and in-debt withdraw refused; repay accepted (R7)", async () => {
    const exp = Number((await H.lease(lab)).expiresAt);
    await H.setTime(lab, exp + 1);
    await H.expectRevert(u.borrow(parseEther("1")));
    await H.expectRevert(u.withdraw(parseEther("1")));
    await (await u.repay(parseEther("9000"))).wait();
    assert.equal(await u.debtOf(me), 0n);
  });

  await t.test("withdraw with zero debt is risk-free and allowed during the outage", async () => {
    await (await u.withdraw(parseEther("1"))).wait();
    assert.equal(await u.collateralOf(me), parseEther("9"));
  });

  await t.test("bypass attempts: another app cannot reuse the pool's lease; a direct gate call grants nothing", async () => {
    seq = await H.open(lab, seq);
    const a = JSON.parse(fs.readFileSync("artifacts/LendingPool.json"));
    const rogue = await new ContractFactory(a.abi, a.evm.bytecode.object, lab.net.base.other).deploy(
      await lab.registry.getAddress(), await lab.collateral.getAddress(), await lab.debt.getAddress(), 9000,
    );
    await rogue.waitForDeployment();
    const [ok, , r] = await lab.registry.statusOf(await rogue.getAddress(), H.OP_BORROW);
    assert.equal(ok, false);
    assert.equal(Number(r), 1); // UNKNOWN_APP: leases are scoped to the registered pool
    const [ok2] = await lab.registry.connect(lab.net.base.user).check(H.OP_BORROW);
    assert.equal(ok2, false);
  });

  await t.test("config change mid-session refuses borrow until recovery", async () => {
    await (await u.borrow(parseEther("10"))).wait();
    await (await lab.registry.setConfig(await lab.pools.blackout.getAddress(), 300, 30, 3, 20)).wait();
    await H.expectRevert(u.borrow(parseEther("10")));
    await (await u.repay(parseEther("10"))).wait(); // repay still works
  });

  await t.test("control versions: the naive gate still lends on a stale price after the outage", async () => {
    // feed one observation to the control gates, then let it age
    await (await lab.dependency.publish(2000_00000000n)).wait();
    await H.loop(lab);
    const naive = lab.pools.naive.connect(lab.net.base.user);
    const fresh = lab.pools.freshness.connect(lab.net.base.user);
    await (await naive.deposit(parseEther("1"))).wait();
    await (await fresh.deposit(parseEther("1"))).wait();
    await H.advance(lab, lab.cfg.ttl + 30);
    await (await naive.borrow(parseEther("10"))).wait(); // UNSAFE: price is old
    await H.expectRevert(fresh.borrow(parseEther("10")));
  });
});
