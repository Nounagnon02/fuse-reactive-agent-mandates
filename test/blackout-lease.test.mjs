// Stage B — lease registry rules (R1–R6, admin cannot open). Local lab, simulated transport.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEther } from "ethers";
import * as H from "./blackout-helpers.mjs";

test("BLACKOUT lease registry", async (t) => {
  const lab = await H.boot();
  t.after(() => H.close(lab));
  const pool = await lab.pools.blackout.getAddress();
  const user = lab.pools.blackout.connect(lab.net.base.user);
  await (await user.deposit(parseEther("10"))).wait();
  let seq = 1;

  await t.test("a new app is closed until K distinct spaced observations arrive", async () => {
    assert.equal((await H.status(lab)).reason, 2); // NO_LEASE
    const t0 = await H.now(lab);
    await H.renew(lab, { seq: seq++, sourceUpdatedAt: t0 });
    assert.equal((await H.status(lab)).ok, false);
    seq = await H.open(lab, seq);
    assert.equal((await H.status(lab)).ok, true);
  });

  await t.test("R2: valid just before expiry, invalid at the exact expiry instant (no stop order)", async () => {
    const tNow = await H.now(lab);
    await H.renew(lab, { seq: seq++, sourceUpdatedAt: tNow });
    const exp = Number((await H.lease(lab)).expiresAt);
    assert.equal(exp, tNow + lab.cfg.ttl);
    await H.setTime(lab, exp - 5);
    await (await user.borrow(parseEther("1"))).wait(); // block time < expiresAt
    await H.setTime(lab, exp);
    assert.equal((await H.status(lab)).reason, 3); // EXPIRED at the exact instant
    await H.expectRevert(user.borrow(parseEther("1")));
  });

  await t.test("R3: a late old observation gets no new validity", async () => {
    const tNow = await H.now(lab);
    const ev = await H.renew(lab, { seq: seq++, sourceUpdatedAt: tNow - lab.cfg.ttl - 1, observedAt: tNow });
    assert.deepEqual(H.names(ev), ["ObservationRejected:4"]); // older than the newest accepted source time
    assert.equal((await H.status(lab)).ok, false);
  });

  await t.test("probe alive but data stale: a new observation of the same old datum is rejected (STALE_DATA)", async () => {
    const l = await H.lease(lab);
    const ev = await H.renew(lab, { seq: seq++, sourceUpdatedAt: Number(l.sourceUpdatedAt), observedAt: await H.now(lab) });
    assert.ok(H.names(ev).includes("AppRejected:5"), H.names(ev).join());
    assert.equal((await H.status(lab)).ok, false);
  });

  await t.test("recovery after expiry needs K fresh observations again", async () => {
    seq = await H.open(lab, seq);
    assert.equal((await H.status(lab)).ok, true);
  });

  await t.test("R4: duplicate and older sequence numbers are rejected and do not extend", async () => {
    const tNow = await H.now(lab);
    const before = Number((await H.lease(lab)).expiresAt);
    const dup = await H.renew(lab, { seq: seq - 1, sourceUpdatedAt: tNow });
    assert.deepEqual(H.names(dup), ["ObservationRejected:1"]);
    const old = await H.renew(lab, { seq: 1, sourceUpdatedAt: tNow });
    assert.deepEqual(H.names(old), ["ObservationRejected:1"]);
    assert.equal(Number((await H.lease(lab)).expiresAt), before);
  });

  await t.test("R4: source time going backwards is rejected even with a new sequence", async () => {
    const l = await H.lease(lab);
    const ev = await H.renew(lab, { seq: seq++, sourceUpdatedAt: Number(l.sourceUpdatedAt) - 1 });
    assert.deepEqual(H.names(ev), ["ObservationRejected:4"]);
  });

  await t.test("same datum observed again does not extend the lease", async () => {
    const l = await H.lease(lab);
    const ev = await H.renew(lab, { seq: seq++, sourceUpdatedAt: Number(l.sourceUpdatedAt) });
    assert.ok(H.names(ev).includes("AppRejected:7")); // NO_NEW_DATA
    assert.equal(Number((await H.lease(lab)).expiresAt), Number(l.expiresAt));
  });

  await t.test("future timestamps: beyond skew rejected; within skew never extends past now + ttl", async () => {
    const tNow = await H.now(lab);
    const far = await H.renew(lab, { seq: seq++, sourceUpdatedAt: tNow + lab.cfg.maxFutureSkew + 60 });
    assert.deepEqual(H.names(far), ["ObservationRejected:3"]); // rejected before any state update
    const after = await H.renew(lab, { seq: seq++, sourceUpdatedAt: tNow + 1 }); // honest observation still accepted
    assert.ok(H.names(after).includes("ObservationAccepted"), H.names(after).join());
    await H.renew(lab, { seq: seq++, sourceUpdatedAt: tNow + 10 });
    const exp = Number((await H.lease(lab)).expiresAt);
    const blockT = await H.now(lab);
    assert.ok(exp <= blockT + lab.cfg.ttl, `expiry ${exp} must not exceed block time + ttl ${blockT + lab.cfg.ttl}`);
    await H.setTime(lab, tNow + 15); // let real time pass the accepted future source timestamp
  });

  await t.test("authenticated INVALID status closes immediately", async () => {
    const l = await H.lease(lab);
    const ev = await H.renew(lab, { seq: seq++, sourceUpdatedAt: Number(l.sourceUpdatedAt), status: 2 }); // setStatus does not refresh updatedAt
    assert.ok(H.names(ev).includes("Closed"));
    assert.equal((await H.status(lab)).ok, false);
  });

  await t.test("R6: a configuration change invalidates the lease and restarts recovery", async () => {
    seq = await H.open(lab, seq);
    assert.equal((await H.status(lab)).ok, true);
    await (await lab.registry.setConfig(pool, lab.cfg.ttl + 60, lab.cfg.maxFutureSkew, lab.cfg.recoveryK, lab.cfg.recoverySpacing)).wait();
    assert.equal((await H.status(lab)).ok, false);
    seq = await H.open(lab, seq);
    const l = await H.lease(lab);
    assert.equal(Number(l.configVersion), 2);
    assert.equal(Number(l.expiresAt) - Number(l.sourceUpdatedAt), lab.cfg.ttl + 60);
  });

  await t.test("R5: a lease for one application does not work for another", async () => {
    const stranger = await lab.net.base.other.getAddress();
    const [ok, , reason] = await lab.registry.statusOf(stranger, H.OP_BORROW);
    assert.equal(ok, false);
    assert.equal(Number(reason), 1); // UNKNOWN_APP
    // a contract calling check() gets its OWN status, never the pool's
    const [ok2] = await lab.registry.connect(lab.net.base.user).check(H.OP_BORROW);
    assert.equal(ok2, false);
  });

  await t.test("access: only the proxy with the coordinator as injected sender can renew", async () => {
    const tNow = await H.now(lab);
    await H.expectRevert(lab.registry.renew(await lab.coordinator.getAddress(), H.DEP_ID, seq++, tNow, tNow, 1n, 1)); // not via proxy
    await H.expectRevert(H.renew(lab, { seq: seq++, sourceUpdatedAt: tNow, sender: await lab.net.base.other.getAddress() })); // wrong reactive sender
    await H.expectRevert(lab.registry.connect(lab.net.base.user).setConfig(pool, 100, 10, 1, 1)); // not owner
  });

  await t.test("admin can close but never open", async () => {
    await (await lab.registry.emergencyClose(pool)).wait();
    assert.equal((await H.status(lab)).ok, false);
    const fns = lab.registry.interface.fragments.filter((f) => f.type === "function" && f.stateMutability !== "view" && f.stateMutability !== "pure").map((f) => f.name).sort();
    assert.deepEqual(fns, ["coverDebt", "emergencyClose", "pay", "registerApp", "renew", "setConfig"]);
    await H.expectRevert(lab.registry.registerApp(pool, H.DEP_ID, [H.OP_BORROW], 100, 10, 1, 1)); // cannot re-register to reset
  });
});
