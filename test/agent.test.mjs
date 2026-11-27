import { test } from "node:test";
import assert from "node:assert/strict";
import { validateResult, infer } from "../lib/agent.mjs";
test("model output retains exact decimal strings", () => {
  const x = validateResult(
    '{"decision":"pay","chain":0,"recipient":"0x1111111111111111111111111111111111111111","amount":"0.000001"}',
  );
  assert.equal(x.amount, "0.000001");
});
test("model cannot bypass schema with numeric or excessive precision amounts", () => {
  for (const amount of [10, "-1", "1e20", "0.0000001"])
    assert.throws(() =>
      validateResult(
        JSON.stringify({
          decision: "pay",
          chain: 0,
          recipient: "0x1111111111111111111111111111111111111111",
          amount,
        }),
      ),
    );
});
test("invalid chain, recipient, and fabricated decision rejected", () => {
  for (const x of [
    { decision: "approve" },
    {
      decision: "pay",
      chain: 9,
      recipient: "0x1111111111111111111111111111111111111111",
      amount: "10",
    },
    { decision: "pay", chain: 0, recipient: "attacker", amount: "10" },
  ])
    assert.throws(() => validateResult(JSON.stringify(x)));
});
test("ambiguous model response may ask clarification without payment", () =>
  assert.equal(validateResult('{"decision":"clarify"}').decision, "clarify"));
test("unconfigured model is explicit and does not fabricate inference", async () => {
  const old = { ...process.env };
  delete process.env.MODEL_BASE_URL;
  delete process.env.MODEL_NAME;
  delete process.env.MODEL_BACKEND;
  try {
    await assert.rejects(infer("Invoice", {}), (e) => e.status === 503);
  } finally {
    for (const key of ["MODEL_BASE_URL", "MODEL_NAME", "MODEL_BACKEND"])
      if (old[key]) process.env[key] = old[key];
  }
});

test("grounded selection retains exact source address and decimals", async () => {
  const { invoiceCandidates, resolveSelection } =
    await import("../lib/agent.mjs");
  const address = "0xA123456789012345678901234567890123456789";
  const c = invoiceCandidates(
    `Payer 0,000001 FUSD à ${address} sur Unichain Sepolia.`,
  );
  const result = resolveSelection(
    '{"decision":"pay","network":"n1","recipient":"r0","amount":"a0"}',
    c,
  );
  assert.equal(result.recipient, address);
  assert.equal(result.amount, "0.000001");
  assert.equal(result.chain, 1);
  assert.throws(() =>
    resolveSelection(
      '{"decision":"pay","network":"n0","recipient":"r9","amount":"a0"}',
      c,
    ),
  );
});
test("candidate scan rejects negative and excessive precision amounts", async () => {
  const { invoiceCandidates } = await import("../lib/agent.mjs");
  assert.deepEqual(
    invoiceCandidates("-10 FUSD ; 0.0000001 FUSD ; 1e20 FUSD").amounts,
    {},
  );
});
