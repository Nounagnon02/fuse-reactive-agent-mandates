// Stages C, D, F — probe, Reactive loop (SIMULATED transport) with injected faults, recovery.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEther, AbiCoder } from "ethers";
import * as H from "./blackout-helpers.mjs";

const evNames = (lab, delivered) => delivered.flatMap((d) => H.names(H.registryEvents(lab, d.receipt)));
const toRegistry = (lab) => async (q) => q.recipient.toLowerCase() === (await lab.registry.getAddress()).toLowerCase();

async function cycle(lab, { publish = true, spacing } = {}) {
  if (publish) await (await lab.dependency.publish(2000_00000000n)).wait();
  await H.cronTick(lab);
  const obs = await H.deliverProbes(lab);
  for (const o of obs) await H.relayObservation(lab, o);
  const reg = (await lab.registry.getAddress()).toLowerCase();
  const delivered = await H.deliverRenewals(lab);
  await H.advance(lab, spacing ?? lab.cfg.recoverySpacing + 1);
  return { obs, events: evNames(lab, delivered.filter((d) => d.recipient.toLowerCase() === reg)) };
}
async function openViaLoop(lab) {
  for (let i = 0; i < lab.cfg.recoveryK; i++) await cycle(lab);
  assert.equal((await H.status(lab)).ok, true, "app should be open after K loops");
}

test("BLACKOUT loop, probe and recovery (local lab, simulated Reactive transport)", async (t) => {
  const lab = await H.boot();
  t.after(() => H.close(lab));

  await t.test("D: full loop Cron -> probe (Unichain) -> Observation -> Reactive -> renew (Base)", async () => {
    const { obs, events } = await cycle(lab);
    assert.equal(obs.length, 1);
    assert.ok(events.includes("ObservationAccepted"), events.join());
    assert.ok(lab.timeline.some((x) => x.kind === "cron") && lab.timeline.some((x) => x.kind === "reactive"));
    await openViaLoop(lab);
  });

  await t.test("C: data stale while the probe is alive -> no renewal from stale data, lease runs out", async () => {
    const before = Number((await H.lease(lab)).expiresAt);
    const seen = [];
    for (let i = 0; i < 8; i++) seen.push(...(await cycle(lab, { publish: false })).events);
    assert.equal(Number((await H.lease(lab)).expiresAt), before, "expiry never extended by re-observing the same datum");
    assert.ok(seen.includes("AppRejected:7") && seen.includes("AppRejected:5"), seen.join()); // NO_NEW_DATA then STALE_DATA
    assert.equal((await H.status(lab)).reason, 4); // RECOVERING (expiry detected on a stale observation)
  });

  await t.test("F: reopening requires K distinct, spaced, fresh observations", async () => {
    const r1 = await cycle(lab);
    assert.ok(r1.events.includes("RecoveryProgress"));
    assert.equal((await H.status(lab)).ok, false);
    await cycle(lab);
    assert.equal((await H.status(lab)).ok, false);
    const r3 = await cycle(lab);
    assert.ok(r3.events.includes("Reopened"), r3.events.join());
  });

  await t.test("F: observations closer than the recovery spacing do not count", async () => {
    await (await lab.dependency.setStatus(2)).wait();
    await cycle(lab, { publish: false, spacing: 2 });
    assert.equal((await H.status(lab)).ok, false);
    for (let i = 0; i < 4; i++) await cycle(lab, { spacing: 3 }); // fresh but only 3 s apart (< 21 s spacing)
    assert.equal((await H.status(lab)).ok, false, "rapid flapping observations must not reopen");
    for (let i = 0; i < 3; i++) await cycle(lab);
    assert.equal((await H.status(lab)).ok, true);
  });

  await t.test("C: authenticated INVALID dependency state closes immediately", async () => {
    await (await lab.dependency.setStatus(2)).wait();
    const { events } = await cycle(lab, { publish: false });
    assert.ok(events.includes("AppRejected:6") && events.includes("Closed"), events.join());
  });

  await t.test("F: an outage during recovery restarts the stabilisation count", async () => {
    await cycle(lab); // count 1
    await cycle(lab); // count 2
    for (let i = 0; i < 7; i++) await cycle(lab, { publish: false }); // dependency stops -> stale observations
    const { events } = await cycle(lab); // fresh again: counting restarts at 1
    assert.ok(events.includes("RecoveryProgress"));
    const [, count] = await lab.registry.recovery(await lab.pools.blackout.getAddress());
    assert.equal(Number(count), 1);
    await cycle(lab);
    await cycle(lab);
    assert.equal((await H.status(lab)).ok, true);
  });

  await t.test("D: a lost callback keeps the old expiry; it is never extended", async () => {
    await (await lab.dependency.publish(2000_00000000n)).wait();
    const before = Number((await H.lease(lab)).expiresAt);
    await H.cronTick(lab);
    for (const o of await H.deliverProbes(lab)) await H.relayObservation(lab, o);
    lab.queue.renew = []; // injected fault: callbacks never delivered
    assert.equal(Number((await H.lease(lab)).expiresAt), before);
    await H.setTime(lab, before);
    assert.equal((await H.status(lab)).reason, 3); // EXPIRED, no stop order needed
  });

  await t.test("D: a delayed callback delivered after expiry does not reopen", async () => {
    for (let i = 0; i < 3; i++) await cycle(lab);
    await (await lab.dependency.publish(2000_00000000n)).wait();
    await H.cronTick(lab);
    for (const o of await H.deliverProbes(lab)) await H.relayObservation(lab, o);
    const held = lab.queue.renew; // injected delay
    lab.queue.renew = [];
    await H.advance(lab, lab.cfg.ttl + 5);
    assert.equal((await H.status(lab)).reason, 3);
    lab.queue.renew = held;
    const events = evNames(lab, await H.deliverRenewals(lab));
    assert.ok(events.includes("AppRejected:5"), events.join()); // STALE_DATA: computed from source time
    assert.equal((await H.status(lab)).ok, false);
  });

  await t.test("D: duplicated callback and duplicated observation are not double-counted", async () => {
    await (await lab.dependency.publish(2000_00000000n)).wait();
    await H.cronTick(lab);
    const [o] = await H.deliverProbes(lab);
    await H.relayObservation(lab, o);
    const dupObs = await (await lab.system.deliver(await lab.coordinator.getAddress(), o.record)).wait();
    const dropped = dupObs.logs.map((l) => { try { return lab.coordinator.interface.parseLog(l)?.name; } catch { return null; } });
    assert.ok(dropped.includes("ObservationDropped"));
    const q = lab.queue.renew.filter((x) => true);
    lab.queue.renew = [...q, ...q]; // the same callback twice
    const events = evNames(lab, await H.deliverRenewals(lab));
    assert.ok(events.includes("ObservationRejected:1"), events.join()); // second copy rejected by sequence
    const [, count] = await lab.registry.recovery(await lab.pools.blackout.getAddress());
    assert.equal(Number(count), 1);
  });

  await t.test("D: forged origin (log from another contract) is refused by the coordinator", async () => {
    const fake = [H.CHAINS.unichain, await lab.net.unichain.other.getAddress(), BigInt(H.OBS_TOPIC), BigInt(H.DEP_ID), 999n, 0n, AbiCoder.defaultAbiCoder().encode(["uint64", "uint64", "int256", "uint8"], [1, 1, 1, 1]), 0, 0, 0, 0, 0];
    await H.expectRevert(lab.system.deliver(await lab.coordinator.getAddress(), fake));
    await H.expectRevert(lab.coordinator.react(fake)); // not the system contract
  });

  await t.test("C: probe access control and disabled probe", async () => {
    await H.expectRevert(lab.source.connect(lab.net.unichain.other).observeManual());
    await H.expectRevert(lab.source.observe(await lab.coordinator.getAddress())); // not via the proxy
    await (await lab.source.setProbeEnabled(false)).wait();
    await H.cronTick(lab);
    assert.equal((await H.deliverProbes(lab)).length, 0);
    assert.ok(lab.timeline.some((x) => x.kind === "probe-skipped"));
    await (await lab.source.setProbeEnabled(true)).wait();
  });

  await t.test("D: renewal stopped at the coordinator (fault lever) -> local protection still expires", async () => {
    for (let i = 0; i < 3; i++) await cycle(lab);
    assert.equal((await H.status(lab)).ok, true);
    await (await lab.coordinator.setRenewalPaused(true)).wait();
    const before = Number((await H.lease(lab)).expiresAt);
    for (let i = 0; i < 7; i++) await cycle(lab);
    assert.equal(Number((await H.lease(lab)).expiresAt), before);
    assert.equal((await H.status(lab)).reason, 3);
    await (await lab.coordinator.setRenewalPaused(false)).wait();
  });

  await t.test("C: source clock ahead of Base beyond the skew -> observation rejected", async () => {
    const U = lab.net.unichain;
    await U.rpc.request({ method: "evm_increaseTime", params: [lab.cfg.maxFutureSkew + 120] });
    await U.rpc.request({ method: "evm_mine", params: [] });
    const { events } = await cycle(lab);
    assert.ok(events.includes("ObservationRejected:3"), events.join());
  });

  await t.test("destination chain halted then resumed: expired leases stay unusable", async () => {
    const lab2 = await H.boot({ compile: false });
    try {
      for (let i = 0; i < 3; i++) await cycle(lab2);
      assert.equal((await H.status(lab2)).ok, true);
      const exp = Number((await H.lease(lab2)).expiresAt);
      // Base "halted": no block, no callback while time passes on the other chains; then it resumes.
      for (const k of ["unichain", "lasna"]) await lab2.net[k].rpc.request({ method: "evm_increaseTime", params: [lab2.cfg.ttl * 3] });
      await lab2.net.base.rpc.request({ method: "evm_mine", params: [{ timestamp: exp + lab2.cfg.ttl * 2 }] });
      const pool = lab2.pools.blackout.connect(lab2.net.base.user);
      await (await pool.deposit(parseEther("1"))).wait();
      await H.expectRevert(pool.borrow(parseEther("1")));
    } finally {
      await H.close(lab2);
    }
  });
});
