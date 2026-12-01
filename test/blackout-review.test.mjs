// Regression tests for the independent security review findings (local lab, simulated transport).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ContractFactory, id as keccakId } from "ethers";
import * as H from "./blackout-helpers.mjs";

test("BLACKOUT review fixes", async (t) => {
  const lab = await H.boot();
  t.after(() => H.close(lab));
  const app = await lab.pools.blackout.getAddress();
  let seq = 1;

  await t.test("a recovery count older than one ttl is discarded (no reopening on observations hours apart)", async () => {
    let tNow = await H.now(lab);
    await H.renew(lab, { seq: seq++, sourceUpdatedAt: tNow });
    await H.setTime(lab, tNow + lab.cfg.recoverySpacing + 1);
    tNow = await H.now(lab);
    await H.renew(lab, { seq: seq++, sourceUpdatedAt: tNow });
    assert.equal(Number((await lab.registry.recovery(app)).count), 2);
    await H.setTime(lab, tNow + 3 * 3600); // silent coordinator for hours
    tNow = await H.now(lab);
    const ev = await H.renew(lab, { seq: seq++, sourceUpdatedAt: tNow });
    assert.ok(H.names(ev).includes("RecoveryStarted"), H.names(ev).join());
    assert.equal(Number((await lab.registry.recovery(app)).count), 1);
    assert.equal((await H.status(lab)).ok, false);
  });

  await t.test("a configuration change cannot weaken the recovery that follows it (max of old and new K)", async () => {
    seq = await H.open(lab, seq);
    await (await lab.registry.setConfig(app, lab.cfg.ttl, lab.cfg.maxFutureSkew, 1, 0)).wait(); // K 3 -> 1
    const r = await lab.registry.recovery(app);
    assert.equal(Number(r.needed), lab.cfg.recoveryK);
    let tNow = await H.now(lab);
    await H.renew(lab, { seq: seq++, sourceUpdatedAt: tNow });
    assert.equal((await H.status(lab)).ok, false, "one observation must not reopen after a weakening change");
    for (let i = 0; i < 2; i++) {
      await H.setTime(lab, tNow + 2);
      tNow = await H.now(lab);
      await H.renew(lab, { seq: seq++, sourceUpdatedAt: tNow });
    }
    assert.equal((await H.status(lab)).ok, true);
  });

  await t.test("recovery spacing larger than ttl is rejected (no overflow, recovery stays achievable)", async () => {
    await H.expectRevert(lab.registry.setConfig(app, 100, 30, 3, 101));
    await H.expectRevert(lab.registry.setConfig(app, 100, 30, 3, 2n ** 63n));
  });

  await t.test("an accepted future-dated datum does not block later honest data", async () => {
    seq = await H.open(lab, seq);
    const tNow = await H.now(lab);
    await H.renew(lab, { seq: seq++, sourceUpdatedAt: tNow + 20 }); // within skew
    await H.setTime(lab, tNow + 3);
    const ev = await H.renew(lab, { seq: seq++, sourceUpdatedAt: tNow + 3 });
    assert.ok(!H.names(ev).includes("ObservationRejected:4"), H.names(ev).join());
    assert.ok(H.names(ev).includes("LeaseRenewed"), H.names(ev).join());
  });

  await t.test("worst case 4 apps x 4 ops: renew and INVALID close fit the 600k callback gas limit", async () => {
    const a = JSON.parse(fs.readFileSync("artifacts/LendingPool.json"));
    const ops = ["BORROW", "WITHDRAW", "X3", "X4"].map(keccakId);
    for (let i = 0; i < 3; i++) {
      const pool = await new ContractFactory(a.abi, a.evm.bytecode.object, lab.net.base.owner).deploy(await lab.registry.getAddress(), await lab.collateral.getAddress(), await lab.debt.getAddress(), 5000);
      await pool.waitForDeployment();
      await (await lab.registry.registerApp(await pool.getAddress(), H.DEP_ID, ops, 120, 30, 1, 0)).wait();
    }
    await H.expectRevert(lab.registry.registerApp(await lab.net.base.other.getAddress(), H.DEP_ID, ops, 120, 30, 1, 0)); // 5th subscriber
    const B = lab.net.base;
    const coord = await lab.coordinator.getAddress();
    const tNow = await H.now(lab);
    for (const status of [1, 2]) {
      const payload = lab.registry.interface.encodeFunctionData("renew", [coord, H.DEP_ID, seq++, tNow, tNow, 2000_00000000n, status]);
      const r = await (await B.proxy.forward(await lab.registry.getAddress(), payload, { gasLimit: 1_000_000 })).wait();
      assert.ok(r.gasUsed < 600000n, `status ${status}: gas ${r.gasUsed}`);
    }
  });

  await t.test("a failing dependency read yields an INVALID observation (fast fail-closed)", async () => {
    const art = JSON.parse(fs.readFileSync("artifacts/ObservationSource.json"));
    const U = lab.net.unichain;
    // point a probe at a contract without latest(): the read reverts and is caught
    const bad = await new ContractFactory(art.abi, art.evm.bytecode.object, U.owner).deploy(await U.proxy.getAddress(), await lab.coordinator.getAddress(), await U.proxy.getAddress(), H.DEP_ID);
    await bad.waitForDeployment();
    const r = await (await bad.observeManual()).wait();
    const ev = r.logs.map((l) => bad.interface.parseLog(l)).find((x) => x?.name === "Observation");
    assert.equal(Number(ev.args.status), 2);
  });
});
