// Independent audit: assertions express the documented guarantees.
// These tests intentionally FAIL when the delivered implementation violates them.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as H from "./blackout-helpers.mjs";

test("AUDIT: one future-dated source datum must not count as three distinct recovery data", async (t) => {
  const lab = await H.boot({
    ttl: 120,
    maxFutureSkew: 30,
    recoveryK: 3,
    recoverySpacing: 8,
  });
  t.after(() => H.close(lab));
  const base = await H.now(lab),
    source = base + 25;
  for (let i = 0; i < 3; i++) {
    await H.setTime(lab, base + i * 9);
    await H.renew(lab, { seq: i + 1, sourceUpdatedAt: source });
  }
  const app = await lab.pools.blackout.getAddress();
  const r = await lab.registry.recovery(app);
  console.log("AUDIT future datum", {
    distinctSourceTimes: 1,
    count: Number(r.count),
    allowed: (await H.status(lab)).ok,
  });
  assert.equal(
    (await H.status(lab)).ok,
    false,
    "A single unchanged source timestamp reopened the app",
  );
});

test("AUDIT: repeating a configuration change must not erase the stronger recovery requirement", async (t) => {
  const lab = await H.boot();
  t.after(() => H.close(lab));
  const app = await lab.pools.blackout.getAddress();
  let seq = await H.open(lab);
  await (await lab.registry.setConfig(app, 120, 30, 1, 0)).wait();
  const first = Number((await lab.registry.recovery(app)).needed);
  await (await lab.registry.setConfig(app, 120, 30, 1, 0)).wait();
  const second = Number((await lab.registry.recovery(app)).needed);
  await H.renew(lab, { seq, sourceUpdatedAt: await H.now(lab) });
  console.log("AUDIT config", {
    first,
    second,
    allowedAfterOne: (await H.status(lab)).ok,
  });
  assert.equal(
    (await H.status(lab)).ok,
    false,
    "Repeated config change weakened pending recovery from K=3 to K=1",
  );
});

test("AUDIT: spacing equal to TTL with K>1 must be rejected as unrecoverable", async (t) => {
  const lab = await H.boot();
  t.after(() => H.close(lab));
  const app = await lab.pools.blackout.getAddress();
  let rejected = false;
  try {
    await (await lab.registry.setConfig(app, 30, 0, 3, 30)).wait();
  } catch {
    rejected = true;
  }
  if (!rejected) {
    let ts = await H.now(lab);
    for (let i = 0; i < 5; i++) {
      await H.setTime(lab, ts + i * 30);
      await H.renew(lab, { seq: i + 1, sourceUpdatedAt: await H.now(lab) });
    }
    console.log("AUDIT spacing", {
      configAccepted: true,
      countAfterFiveSpacedData: Number(
        (await lab.registry.recovery(app)).count,
      ),
      open: (await H.status(lab)).ok,
    });
  }
  assert.equal(
    rejected,
    true,
    "Configuration accepted although the counter expires exactly when the next datum can count",
  );
});

test("pending recovery threshold survives INVALID, emergency close and stale observations", async (t) => {
  const lab = await H.boot();
  t.after(() => H.close(lab));
  const app = await lab.pools.blackout.getAddress();
  let seq = await H.open(lab);
  await (await lab.registry.setConfig(app, 120, 30, 1, 0)).wait();
  await H.renew(lab, {
    seq: seq++,
    sourceUpdatedAt: await H.now(lab),
    status: 2,
  });
  assert.equal(Number((await lab.registry.recovery(app)).needed), 3);
  await (await lab.registry.emergencyClose(app)).wait();
  assert.equal(Number((await lab.registry.recovery(app)).needed), 3);
  const source = await H.now(lab);
  await H.renew(lab, { seq: seq++, sourceUpdatedAt: source });
  await H.advance(lab, 121);
  await H.renew(lab, { seq: seq++, sourceUpdatedAt: source });
  assert.equal(Number((await lab.registry.recovery(app)).needed), 3);
  await H.renew(lab, { seq: seq++, sourceUpdatedAt: await H.now(lab) });
  assert.equal((await H.status(lab)).ok, false);
  await H.expectRevert(lab.registry.setConfig(app, 30, 0, 1, 30));
});

test("future observations cannot establish recovery, but honest source data can still recover", async (t) => {
  const lab = await H.boot({
    ttl: 120,
    maxFutureSkew: 30,
    recoveryK: 3,
    recoverySpacing: 8,
  });
  t.after(() => H.close(lab));
  let ts = await H.now(lab);
  await H.renew(lab, { seq: 1, sourceUpdatedAt: ts + 25 });
  for (let i = 0; i < 3; i++) {
    await H.setTime(lab, ts + 1 + i * 9);
    await H.renew(lab, { seq: i + 2, sourceUpdatedAt: await H.now(lab) });
  }
  assert.equal((await H.status(lab)).ok, true);
});

test("strengthened freshness control closes on INVALID and rejects stale replay", async (t) => {
  const lab = await H.boot();
  t.after(() => H.close(lab));
  const target = await lab.freshness.getAddress(),
    ts = await H.now(lab);
  await H.renew(lab, { target, seq: 1, sourceUpdatedAt: ts });
  assert.equal((await lab.freshness.check(H.OP_BORROW))[0], true);
  await H.renew(lab, { target, seq: 2, sourceUpdatedAt: ts, status: 2 });
  assert.equal((await lab.freshness.check(H.OP_BORROW))[0], false);
  await H.renew(lab, { target, seq: 1, sourceUpdatedAt: ts, status: 1 });
  assert.equal((await lab.freshness.check(H.OP_BORROW))[0], false);
  await H.setTime(lab, ts + 1);
  await H.renew(lab, { target, seq: 3, sourceUpdatedAt: await H.now(lab) });
  assert.equal((await lab.freshness.check(H.OP_BORROW))[0], true);
});
