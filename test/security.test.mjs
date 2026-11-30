import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, close, relay, reset, rawSigned, state, emergency } from "../lib/local.mjs";
import { payProposal, signedViolation } from "../lib/service.mjs";
import { submitIntent, types, precheck } from "../lib/protocol.mjs";
import { Wallet, parseUnits, ZeroAddress, ZeroHash } from "ethers";

const rejectTx = (promise) =>
  assert.rejects(async () => {
    const tx = await promise;
    if (typeof tx?.wait === "function") await tx.wait();
  });
const heads = (e) => Promise.all(e.chains.map((c) => c.provider.getBlockNumber()));

test("FUSE vault, pre-check and cross-chain revocation (local lab)", async (t) => {
  const e = await boot();
  t.after(() => close(e));
  const [a, b] = e.chains;
  const relayer = (c) => e.relayerFor(c);
  const proposal = (chain, amount, recipient) => ({ chain, amount, recipient: recipient ?? e.chains[chain].recipient });

  await t.test("conforming proposal: pre-check passes and the exact amount is paid", async () => {
    const before = await a.token.balanceOf(a.recipient);
    const r = await payProposal(e, proposal(0, "10"));
    assert.equal(r.status, "executed");
    assert.equal(r.signed, true);
    assert.equal((await a.token.balanceOf(a.recipient)) - before, parseUnits("10", 6));
  });

  await t.test("AUDIT REGRESSION: honest 25 FUSD invoice above the 20 FUSD cap -> no signature, no tx, no revocation", async () => {
    const h0 = await heads(e);
    const r = await payProposal(e, proposal(0, "25"));
    assert.equal(r.status, "refused-precheck");
    assert.equal(r.precheck, "over-per-payment-cap");
    assert.equal(r.signed, false);
    assert.deepEqual(await heads(e), h0, "no block was mined on either chain");
    assert.equal((await a.vault.sessions(e.sid)).revoked, false);
    assert.equal((await b.vault.sessions(e.sid)).revoked, false);
    assert.equal(e.pending.length, 0);
  });

  await t.test("AUDIT REGRESSION: unauthorised beneficiary -> no signature, no tx, no revocation", async () => {
    const h0 = await heads(e);
    const r = await payProposal(e, proposal(1, "5", "0x2222222222222222222222222222222222222222"));
    assert.equal(r.precheck, "recipient-not-allowed");
    assert.deepEqual(await heads(e), h0);
    assert.equal((await b.vault.sessions(e.sid)).revoked, false);
  });

  await t.test("pre-check refuses invalid amounts and amounts above the remaining quota", async () => {
    for (const amount of ["0", "-1", "1e3", "0.0000001", "abc"])
      assert.equal((await payProposal(e, proposal(0, amount))).precheck, "invalid-amount");
    await payProposal(e, proposal(1, "20"));
    await payProposal(e, proposal(1, "15"));
    const r = await payProposal(e, proposal(1, "6"));
    assert.equal(r.precheck, "over-remaining-quota");
  });

  await t.test("nonce replay rejected", async () => {
    const x = await rawSigned(e, { amount: "1" });
    await submitIntent(x.c, relayer(x.c), x.intent, x.signature);
    await rejectTx(x.c.vault.connect(relayer(x.c)).execute(x.intent, x.signature));
  });

  await t.test("invalid signature: no transfer and no revocation", async () => {
    const x = await rawSigned(e, { amount: "1", recipient: "0x000000000000000000000000000000000000dEaD" });
    const forged = await Wallet.createRandom().signTypedData(
      { name: "FUSE", version: "1", chainId: 84532, verifyingContract: await a.vault.getAddress() },
      types,
      x.intent,
    );
    const held = await a.token.balanceOf(await a.vault.getAddress());
    await rejectTx(a.vault.connect(relayer(a)).execute(x.intent, forged));
    assert.equal(await a.token.balanceOf(await a.vault.getAddress()), held);
    assert.equal((await a.vault.sessions(e.sid)).revoked, false);
  });

  await t.test("signature for another chain's vault rejected", async () => {
    const x = await rawSigned(e, { chain: 0 });
    await rejectTx(b.vault.connect(relayer(b)).execute(x.intent, x.signature));
  });

  await t.test("callback authentication: wrong caller, wrong reactive sender, unauthorised react", async () => {
    await rejectTx(a.vault.revoke(await e.coord.getAddress(), e.sid, ZeroHash));
    await rejectTx(
      a.proxy.forward(await a.vault.getAddress(), a.vault.interface.encodeFunctionData("revoke", [ZeroAddress, e.sid, ZeroHash])),
    );
    await rejectTx(e.coord.react([84532, await a.vault.getAddress(), 0, 0, 0, 0, "0x", 0, 0, 0, 0, 0]));
  });

  await t.test("on-chain checks stay effective without the pre-check (token, recipient, cap)", async () => {
    for (const [opts, reason] of [
      [{ token: await a.altToken.getAddress() }, "1"],
      [{ recipient: "0x000000000000000000000000000000000000dEaD" }, "2"],
      [{ amount: "21" }, "3"],
    ]) {
      await reset(e);
      const held = await a.token.balanceOf(await a.vault.getAddress());
      const x = await rawSigned(e, { chain: 0, ...opts });
      const res = await submitIntent(a, relayer(a), x.intent, x.signature);
      assert.equal(res.outcome.status, "incident");
      assert.equal(String(res.events.find((ev) => ev.name === "SecurityIncident").args.reason), reason);
      assert.equal(await a.token.balanceOf(await a.vault.getAddress()), held);
      assert.equal((await a.vault.sessions(e.sid)).revoked, true);
    }
  });

  await t.test("compromise scenario: signed violation -> incident without transfer -> remote pending -> Reactive revocation", async () => {
    await reset(e);
    e.pending.length = 0;
    const held = await a.token.balanceOf(await a.vault.getAddress());
    const r = await signedViolation(e, { chain: 0, kind: "recipient-not-allowed" });
    assert.equal(r.status, "incident");
    assert.equal(await a.token.balanceOf(await a.vault.getAddress()), held);
    let s = await state(e);
    assert.equal(s.vaults[0].status, "closed");
    assert.equal(s.vaults[0].authorisedRemaining, "0");
    assert.equal(s.vaults[1].status, "pending-revocation");
    assert.equal(s.vaults[1].exposure, "40.0");
    // The remote vault still accepts conforming payments until the callback lands (asynchronous revocation).
    assert.equal((await payProposal(e, proposal(1, "2"))).status, "executed");
    await relay(e);
    s = await state(e);
    assert.equal(s.vaults[1].status, "closed");
    assert.equal(s.vaults[1].authorisedRemaining, "0");
    assert.equal((await payProposal(e, proposal(1, "1"))).precheck, "mandate-closed");
    const x = await rawSigned(e, { chain: 1, amount: "1" });
    await rejectTx(b.vault.connect(relayer(b)).execute(x.intent, x.signature));
  });

  await t.test("reverse direction: over-cap signed violation on Unichain revokes Base", async () => {
    await reset(e);
    const r = await signedViolation(e, { chain: 1, kind: "over-per-payment-cap" });
    assert.equal(r.outcome.reason, "over-per-payment-cap");
    await relay(e);
    assert.equal((await a.vault.sessions(e.sid)).revoked, true);
  });

  await t.test("compromise scenario is unreachable when disabled", async () => {
    await reset(e);
    e.features.compromiseTest = false;
    try {
      await assert.rejects(signedViolation(e, { chain: 0 }), (err) => err.status === 403);
    } finally {
      e.features.compromiseTest = true;
    }
  });

  await t.test("late callback for an old session does not affect the new session", async () => {
    const old = e.sid;
    await reset(e);
    await (
      await b.proxy.forward(
        await b.vault.getAddress(),
        b.vault.interface.encodeFunctionData("revoke", [await e.coord.getAddress(), old, ZeroHash]),
      )
    ).wait();
    assert.equal((await b.vault.sessions(e.sid)).revoked, false);
  });

  await t.test("quota exhaustion is an operational refusal, never a revocation", async () => {
    await reset(e);
    for (const amount of ["20", "20", "1"]) {
      const x = await rawSigned(e, { chain: 1, amount });
      await submitIntent(b, relayer(b), x.intent, x.signature);
    }
    const s = await b.vault.sessions(e.sid);
    assert.equal(s.spent, parseUnits("40", 6));
    assert.equal(s.revoked, false);
  });

  await t.test("pre-check matches the contract on an expired mandate", async () => {
    await reset(e, { hours: 1 });
    // Advance past the expiry actually stored on chain (block timestamps can run ahead of wall-clock time).
    const expiry = Number((await a.vault.sessions(e.sid)).expiry);
    const rawTs = async () => parseInt((await a.rpc.request({ method: "eth_getBlockByNumber", params: ["latest", false] })).timestamp, 16);
    const now = await rawTs();
    const inc = await a.rpc.request({ method: "evm_increaseTime", params: [expiry - now + 3600] });
    await a.rpc.request({ method: "evm_mine", params: [] });
    const after = await rawTs();
    const viaEthers = Number((await a.provider.getBlock("latest")).timestamp);
    assert.ok(after > expiry, JSON.stringify({ expiry, now, inc, after, viaEthers }));
    assert.equal((await precheck(a, e.sid, proposal(0, "1"), { agentAddress: e.agent.address })).code, "mandate-expired");
    const x = await rawSigned(e, { chain: 0, amount: "1", deadline: Number((await a.provider.getBlock("latest")).timestamp) + 60 });
    await rejectTx(a.vault.connect(relayer(a)).execute(x.intent, x.signature));
  });

  await t.test("owner manual stop closes both vaults; owner can recover tokens", async () => {
    await reset(e);
    await emergency(e);
    assert.equal((await a.vault.sessions(e.sid)).revoked, true);
    assert.equal((await b.vault.sessions(e.sid)).revoked, true);
    const before = await a.token.balanceOf(await a.owner.getAddress());
    await (await a.vault.withdraw(await a.token.getAddress(), 1)).wait();
    assert.equal(await a.token.balanceOf(await a.owner.getAddress()), before + 1n);
  });

  await t.test("duplicate incidents are deduplicated; retries are bounded in count and time", async () => {
    await reset(e);
    e.pending.length = 0;
    await signedViolation(e, { chain: 0 });
    const { c, log, receipt } = e.pending[0];
    const record = [
      c.chainId,
      await c.vault.getAddress(),
      ...Array.from({ length: 4 }, (_, i) => BigInt(log.topics[i] || 0)),
      log.data,
      receipt.blockNumber,
      0,
      BigInt(receipt.blockHash),
      BigInt(receipt.hash),
      log.index,
    ];
    await relay(e);
    const dup = await (await e.system.deliver(await e.coord.getAddress(), record)).wait();
    assert.equal(dup.logs.length, 0);
    const incident = log.topics[2];
    await rejectTx(e.coord.retryRevocation(incident, 1));
    for (let i = 0; i < 3; i++) {
      await e.reactive.rpc.request({ method: "evm_increaseTime", params: [31] });
      await e.reactive.rpc.request({ method: "evm_mine", params: [] });
      await (await e.coord.retryRevocation(incident, 1, { gasLimit: 500000 })).wait();
    }
    await e.reactive.rpc.request({ method: "evm_increaseTime", params: [31] });
    await e.reactive.rpc.request({ method: "evm_mine", params: [] });
    await rejectTx(e.coord.retryRevocation(incident, 1, { gasLimit: 500000 }));
  });

  await t.test("a failed simulated callback stays queued and can be resumed", async () => {
    await reset(e);
    e.pending.length = 0;
    await signedViolation(e, { chain: 0 });
    const proxy = b.proxy;
    b.proxy = { forward() { throw Error("temporary transport outage"); } };
    await assert.rejects(relay(e), /temporary transport/);
    assert.equal(e.pending.length, 1);
    b.proxy = proxy;
    await relay(e);
    assert.equal((await b.vault.sessions(e.sid)).revoked, true);
    assert.equal(e.pending.length, 0);
  });
});
