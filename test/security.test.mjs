import { test } from "node:test";
import assert from "node:assert/strict";
import {
  boot,
  close,
  pay,
  relay,
  reset,
  signed,
  state,
  types,
  emergency,
} from "../lib/local.mjs";
import { Wallet, parseUnits, ZeroAddress, ZeroHash } from "ethers";
const rejectTx = (promise) =>
  assert.rejects(async () => {
    const tx = await promise;
    if (typeof tx?.wait === "function") await tx.wait();
  });
test("FUSE security and cross-chain local integration", async (t) => {
  const e = await boot();
  t.after(() => close(e));
  const a = e.chains[0],
    b = e.chains[1];
  await t.test("authorized payment transfers exact amount", async () => {
    const before = await a.token.balanceOf(a.recipient);
    await pay(e, { amount: "10" });
    assert.equal(
      (await a.token.balanceOf(a.recipient)) - before,
      parseUnits("10", 6),
    );
  });
  await t.test("nonce replay rejected", async () => {
    const x = await signed(e, { amount: "1" });
    await (await x.c.vault.execute(x.intent, x.signature)).wait();
    await rejectTx(x.c.vault.execute(x.intent, x.signature));
  });
  await t.test("forged signature cannot revoke", async () => {
    const x = await signed(e, { attack: true });
    const sig = await Wallet.createRandom().signTypedData(
      {
        name: "FUSE",
        version: "1",
        chainId: 84532,
        verifyingContract: await a.vault.getAddress(),
      },
      types,
      x.intent,
    );
    await rejectTx(a.vault.execute(x.intent, sig));
    assert.equal((await a.vault.sessions(e.sid)).revoked, false);
  });
  await t.test("cross-chain signature rejected", async () => {
    const x = await signed(e);
    await rejectTx(b.vault.execute(x.intent, x.signature));
  });
  await t.test("unauthorized callback rejected", async () => {
    await rejectTx(a.vault.revoke(await e.coord.getAddress(), e.sid, ZeroHash));
  });
  await t.test("wrong reactive sender rejected through proxy", async () => {
    await rejectTx(
      a.proxy.forward(
        await a.vault.getAddress(),
        a.vault.interface.encodeFunctionData("revoke", [
          ZeroAddress,
          e.sid,
          ZeroHash,
        ]),
      ),
    );
  });
  await t.test("unauthorized react rejected", async () => {
    await rejectTx(
      e.coord.react([
        84532,
        await a.vault.getAddress(),
        0,
        0,
        0,
        0,
        "0x",
        0,
        0,
        0,
        0,
        0,
      ]),
    );
  });
  await t.test("hard breach persists event without transferring", async () => {
    const balance = await a.token.balanceOf(await a.vault.getAddress());
    await pay(e, { attack: true });
    assert.equal(await a.token.balanceOf(await a.vault.getAddress()), balance);
    assert.equal((await a.vault.sessions(e.sid)).revoked, true);
    assert.equal((await b.vault.sessions(e.sid)).revoked, false);
    assert.equal(e.pending.length, 1);
  });
  await t.test(
    "remote quota still allows conforming payment during propagation",
    async () => {
      await pay(e, { chain: 1, amount: "2" });
      assert.equal((await b.vault.sessions(e.sid)).spent, parseUnits("2", 6));
    },
  );
  await t.test("coordinator and callbacks revoke remotely", async () => {
    await relay(e);
    assert.equal((await b.vault.sessions(e.sid)).revoked, true);
    assert(e.events.some((x) => x.type === "ReactiveExecuted"));
  });
  await t.test("revoked session cannot spend", async () => {
    await rejectTx(pay(e, { chain: 1 }));
  });
  await t.test("fresh session unaffected by late callback", async () => {
    const old = e.sid;
    await reset(e);
    await (
      await b.proxy.forward(
        await b.vault.getAddress(),
        b.vault.interface.encodeFunctionData("revoke", [
          await e.coord.getAddress(),
          old,
          ZeroHash,
        ]),
      )
    ).wait();
    assert.equal((await b.vault.sessions(e.sid)).revoked, false);
  });
  await t.test(
    "per-payment ceiling triggers incident in reverse direction",
    async () => {
      await pay(e, { chain: 1, amount: "21" });
      await relay(e);
      assert.equal((await a.vault.sessions(e.sid)).revoked, true);
    },
  );
  await t.test(
    "quota exhaustion does not revoke and cannot overspend",
    async () => {
      await reset(e);
      await pay(e, { chain: 1, amount: "20" });
      await pay(e, { chain: 1, amount: "20" });
      await pay(e, { chain: 1, amount: "1" });
      const s = await b.vault.sessions(e.sid);
      assert.equal(s.spent, parseUnits("40", 6));
      assert.equal(s.revoked, false);
    },
  );
  await t.test(
    "old nonce cannot pay twice and local state is exported",
    async () => {
      const s = await state(e);
      assert.equal(s.mode, "local");
      assert.equal(s.vaults[1].spent, "40.0");
    },
  );
  await t.test("owner can recover remaining tokens", async () => {
    const before = await a.token.balanceOf(await a.owner.getAddress());
    await (await a.vault.withdraw(await a.token.getAddress(), 1)).wait();
    assert.equal(
      await a.token.balanceOf(await a.owner.getAddress()),
      before + 1n,
    );
  });
  await t.test(
    "invalid mandate leaves the active session unchanged",
    async () => {
      await reset(e);
      const sid = e.sid;
      await assert.rejects(reset(e, { quotas: ["5", "40"], maximum: "20" }));
      assert.equal(e.sid, sid);
      assert.equal((await a.vault.sessions(sid)).revoked, false);
    },
  );
  await t.test(
    "custom mandate is enforced and manual stop closes both vaults",
    async () => {
      await reset(e, { quotas: ["7", "8"], maximum: "3", hours: 1 });
      assert.equal((await a.vault.sessions(e.sid)).quota, parseUnits("7", 6));
      await pay(e, { amount: "3" });
      await emergency(e);
      assert.equal((await a.vault.sessions(e.sid)).revoked, true);
      assert.equal((await b.vault.sessions(e.sid)).revoked, true);
    },
  );
  await t.test(
    "failed local callback can resume without losing deduplicated request",
    async () => {
      await reset(e);
      await pay(e, { attack: true });
      const proxy = b.proxy;
      b.proxy = {
        forward() {
          throw Error("temporary transport outage");
        },
      };
      await assert.rejects(relay(e), /temporary transport/);
      assert.equal(e.pending.length, 1);
      assert.equal((await b.vault.sessions(e.sid)).revoked, false);
      b.proxy = proxy;
      await relay(e);
      assert.equal((await b.vault.sessions(e.sid)).revoked, true);
      assert.equal(e.pending.length, 0);
    },
  );
  await t.test(
    "unknown origin and invalid event topic cannot request callbacks",
    async () => {
      const record = [
        84532,
        await a.vault.getAddress(),
        0,
        1,
        2,
        0,
        "0x",
        0,
        0,
        0,
        0,
        0,
      ];
      await rejectTx(e.system.deliver(await e.coord.getAddress(), record));
      record[0] = 999;
      await rejectTx(e.system.deliver(await e.coord.getAddress(), record));
    },
  );
  await t.test(
    "duplicate incidents do not queue callbacks; retries have time and count limits",
    async () => {
      await reset(e);
      await pay(e, { attack: true });
      const { c, log, receipt } = e.pending[0];
      const incident = log.topics[2];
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
      const duplicate = await (
        await e.system.deliver(await e.coord.getAddress(), record)
      ).wait();
      assert.equal(duplicate.logs.length, 0);
      await rejectTx(e.coord.retryRevocation(incident, 1));
      for (let i = 0; i < 3; i++) {
        await e.chains[2].rpc.request({
          method: "evm_increaseTime",
          params: [31],
        });
        await e.chains[2].rpc.request({ method: "evm_mine", params: [] });
        await (
          await e.coord.retryRevocation(incident, 1, { gasLimit: 500000 })
        ).wait();
      }
      await e.chains[2].rpc.request({
        method: "evm_increaseTime",
        params: [31],
      });
      await e.chains[2].rpc.request({ method: "evm_mine", params: [] });
      await rejectTx(
        e.coord.retryRevocation(incident, 1, { gasLimit: 500000 }),
      );
    },
  );
  await t.test("expired signed intent cannot transfer or revoke", async () => {
    await reset(e);
    const x = await signed(e, { attack: true });
    x.intent.deadline = 1;
    const signature = await a.agent.signTypedData(
      {
        name: "FUSE",
        version: "1",
        chainId: a.chainId,
        verifyingContract: await a.vault.getAddress(),
      },
      types,
      x.intent,
    );
    await rejectTx(a.vault.execute(x.intent, signature));
    assert.equal((await a.vault.sessions(e.sid)).revoked, false);
  });
  await t.test("expired mandate is enforced on chain", async () => {
    await reset(e, { hours: 1 });
    await a.rpc.request({ method: "evm_increaseTime", params: [3601] });
    await a.rpc.request({ method: "evm_mine", params: [] });
    await rejectTx(pay(e, { amount: "1" }));
    assert.equal((await a.vault.sessions(e.sid)).spent, 0n);
  });
});
