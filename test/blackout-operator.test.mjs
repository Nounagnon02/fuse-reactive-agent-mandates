import { test } from "node:test";
import assert from "node:assert/strict";
import { userOp } from "../scripts/blackout/ops.mjs";

test("operator receipt is the authority, including an estimate that becomes valid before mining", async () => {
  let calls = 0;
  const borrow = async () => {
    if (++calls === 1) throw { code: "CALL_EXCEPTION", action: "estimateGas" };
    return {
      hash: "0x123",
      wait: async () => ({ hash: "0x123", status: 1, blockNumber: 3 }),
    };
  };
  const r = await userOp(
    { c: { pools: { blackout: { borrow } } } },
    "borrow",
    "blackout",
    "1",
  );
  assert.equal(calls, 2);
  assert.equal(r.status, "confirmed");
});
test("operator never resends a submitted transaction after a receipt timeout", async () => {
  let calls = 0;
  const borrow = async () => {
    calls++;
    return {
      hash: "0x123",
      wait: async () => {
        throw Error("timeout");
      },
    };
  };
  const r = await userOp(
    { c: { pools: { blackout: { borrow } } } },
    "borrow",
    "blackout",
    "1",
  );
  assert.equal(calls, 1);
  assert.equal(r.status, "unverified");
  assert.equal(r.tx, "0x123");
});
test("operator reports a mined revert without sending a second transaction", async () => {
  let calls = 0;
  const borrow = async () => {
    calls++;
    return {
      hash: "0x123",
      wait: async () => {
        throw { receipt: { status: 0, hash: "0x123", blockNumber: 4 } };
      },
    };
  };
  const r = await userOp(
    { c: { pools: { blackout: { borrow } } } },
    "borrow",
    "blackout",
    "1",
  );
  assert.equal(calls, 1);
  assert.equal(r.status, "refused-on-chain");
});
