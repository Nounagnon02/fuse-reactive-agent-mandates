import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createBlackoutApp, localRuntime } from "../blackout-server.mjs";
import { stopLab } from "../lib/blackout/driver.mjs";
import * as H from "./blackout-helpers.mjs";

test("AUDIT BLACKOUT HTTP / real local contracts / controlled transport", async (t) => {
  const rt = await localRuntime(),
    lab = rt.d.lab;
  clearInterval(rt.d.cronTimer);
  clearInterval(rt.d.feederTimer);
  const port = 4184,
    base = "http://127.0.0.1:" + port;
  const server = createBlackoutApp(rt, { port }).listen(port, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(async () => {
    await new Promise((r) => server.close(r));
    await stopLab(rt.d);
  });
  const post = async (path, body) => {
    const r = await fetch(base + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const raw = await r.text();
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = { raw };
    }
    return { status: r.status, body: parsed };
  };
  const operation = (op, amount, pool = "blackout") =>
    post("/api/user/" + op, { amount, pool });
  const feed = async () => {
    await H.setTime(lab, (await H.now(lab)) + 9);
    await (await lab.dependency.publish(2000_00000000n)).wait();
    await H.loop(lab);
  };
  const recover = async () => {
    for (let i = 0; i < 3; i++) await feed();
  };
  await t.test(
    "state and export return explicit local provenance",
    async () => {
      const s = await (await fetch(base + "/api/state")).json();
      assert.equal(s.mode, "local");
      assert.equal(s.lease.ok, false);
      const r = await fetch(base + "/api/export"),
        j = await r.json();
      assert.match(
        r.headers.get("content-disposition"),
        /blackout-evidence.json/,
      );
      assert.equal(j.mode, "local");
      assert.ok(j.exportedAt);
    },
  );
  await t.test(
    "Host, Origin, non-JSON, oversized payload and unknown operations rejected",
    async () => {
      const hostStatus = await new Promise((resolve, reject) => {
        const req = http.request(
          base + "/api/state",
          { headers: { Host: "evil.invalid" } },
          (res) => {
            res.resume();
            res.on("end", () => resolve(res.statusCode));
          },
        );
        req.on("error", reject);
        req.end();
      });
      assert.equal(hostStatus, 403);
      assert.equal(
        (
          await fetch(base + "/api/user/borrow", {
            method: "POST",
            headers: {
              origin: "https://evil.invalid",
              "content-type": "application/json",
            },
            body: "{}",
          })
        ).status,
        403,
      );
      assert.equal(
        (await fetch(base + "/api/user/borrow", { method: "POST", body: "x" }))
          .status,
        415,
      );
      assert.equal(
        (await post("/api/user/borrow", { blob: "a".repeat(20000) })).status,
        413,
      );
      assert.equal((await operation("arbitrary-call", "1")).status, 400);
      assert.equal((await operation("borrow", "1", "unknown")).status, 400);
      assert.equal((await post("/api/inject/arbitrary", {})).status, 400);
    },
  );
  await t.test(
    "normal lending actions cross HTTP and update actual contracts",
    async () => {
      await recover();
      for (const [op, amount] of [
        ["deposit", "1"],
        ["borrow", "20"],
        ["repay", "5"],
        ["withdraw", "1"],
      ])
        assert.equal(
          (await operation(op, amount)).body.status,
          "confirmed",
          op,
        );
      assert.equal(
        String(
          await lab.pools.blackout.debtOf(await lab.net.base.user.getAddress()),
        ),
        "15000000000000000000",
      );
    },
  );
  await t.test("invalid and excessive amounts cannot change debt", async () => {
    const debt = await lab.pools.blackout.debtOf(
      await lab.net.base.user.getAddress(),
    );
    for (const amount of [
      "0",
      "-1",
      "abc",
      "1e3",
      "0.0000000000000000001",
      "100000000000000000000",
    ]) {
      const r = await operation("borrow", amount);
      assert.notEqual(r.body.status, "confirmed", amount);
    }
    assert.equal(
      await lab.pools.blackout.debtOf(await lab.net.base.user.getAddress()),
      debt,
    );
  });
  await t.test(
    "probe off / expired borrow refused / repay allowed / recovery",
    async () => {
      await post("/api/inject/probe", { on: false });
      assert.equal(await lab.source.probeEnabled(), false);
      await H.advance(lab, 46);
      await H.loop(lab);
      assert.equal((await operation("borrow", "1")).body.status, "refused");
      assert.equal((await operation("repay", "1")).body.status, "confirmed");
      await post("/api/inject/probe", { on: true });
      await recover();
      assert.equal((await operation("borrow", "1")).body.status, "confirmed");
    },
  );
  await t.test(
    "renewal off blocks after expiry and recovery needs new observations",
    async () => {
      await post("/api/inject/renewal", { on: false });
      assert.equal(await lab.coordinator.renewalPaused(), true);
      await H.advance(lab, 46);
      await feed();
      assert.equal((await operation("borrow", "1")).body.status, "refused");
      await post("/api/inject/renewal", { on: true });
      await feed();
      assert.equal((await H.status(lab)).ok, false);
      await feed();
      await feed();
      assert.equal((await H.status(lab)).ok, true);
    },
  );
  await t.test(
    "INVALID closes and config change invalidates the old lease",
    async () => {
      await post("/api/inject/status", { on: false });
      await H.loop(lab);
      assert.equal((await H.status(lab)).ok, false);
      await post("/api/inject/status", { on: true });
      await recover();
      assert.equal((await H.status(lab)).ok, true);
      const prev = (
        await lab.registry.configs(await lab.pools.blackout.getAddress())
      ).version;
      await post("/api/inject/config", {});
      assert.equal((await H.status(lab)).ok, false);
      assert.equal(
        (await lab.registry.configs(await lab.pools.blackout.getAddress()))
          .version,
        prev + 1n,
      );
    },
  );
  await t.test(
    "backend feeder, drop and delay flags work with explicit on=true",
    async () => {
      for (const [lever, key, value] of [
        ["feeder", "feeder", false],
        ["drop-callbacks", "dropCallbacks", true],
        ["delay-callbacks", "delayCallbacksMs", 60000],
      ]) {
        const on = lever !== "feeder";
        const r = await post("/api/inject/" + lever, { on });
        assert.equal(r.status, 200);
        assert.equal(rt.d.flags[key], value);
      }
      await post("/api/inject/drop-callbacks", { on: false });
      await post("/api/inject/delay-callbacks", { on: false });
      assert.equal(rt.d.flags.dropCallbacks, false);
      assert.equal(rt.d.flags.delayCallbacksMs, 0);
    },
  );
  await t.test(
    "export contains actual contract events and fault records",
    async () => {
      const j = await (await fetch(base + "/api/export")).json();
      assert.ok(j.events.some((e) => e.type === "Borrowed"));
      assert.ok(j.events.some((e) => e.type === "Repaid"));
      assert.ok(j.faults.length >= 8);
      assert.ok(j.events.every((e) => e.label !== "public-confirmed"));
    },
  );
});
