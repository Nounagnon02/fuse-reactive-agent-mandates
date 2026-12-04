// Client logic exercised in a Node VM, NOT a browser-wallet/public-network test.
// Actual LendingPool/token contracts run on the local lab EVM.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
import { parseEther } from "ethers";
import * as H from "./blackout-helpers.mjs";

function client(request) {
  const elements = new Map();
  class Element {
    constructor() {
      this.children = [];
      this.dataset = {};
      this.listeners = {};
      this.textContent = "";
      this.hidden = false;
    }
    append(...xs) {
      this.children.push(...xs);
    }
    replaceChildren(...xs) {
      this.children = xs;
      this.textContent = "";
    }
    addEventListener(name, fn) {
      this.listeners[name] = fn;
    }
    setAttribute() {}
    removeAttribute() {}
  }
  const get = (sel) => {
    if (!elements.has(sel)) elements.set(sel, new Element());
    return elements.get(sel);
  };
  const ctx = vm.createContext({
    document: {
      querySelector: get,
      querySelectorAll: () => [],
      createElement: () => new Element(),
      createTextNode: (x) => ({ textContent: x, children: [] }),
    },
    window: { ethereum: { request } },
    fetch: () => new Promise(() => {}),
    setInterval: () => 0,
    setTimeout: (f) => setTimeout(f, 0),
    console,
    Date,
  });
  vm.runInContext(fs.readFileSync("public/blackout.js", "utf8"), ctx);
  const text = (e) => e.textContent + e.children.map(text).join(" ");
  return {
    ctx,
    get,
    text: (sel) => text(get(sel)),
    run: (s) => vm.runInContext(s, ctx),
  };
}

test("AUDIT client wallet paths (provider simulated, no browser extension)", async (t) => {
  await t.test("no connected wallet refuses before sending", async () => {
    const c = client(async () => {
      throw Error("must not call provider");
    });
    await assert.rejects(
      c.run('walletOp("borrow","blackout","1")'),
      /Connect a wallet/,
    );
  });
  await t.test(
    "wrong network and refused switch give an actionable error",
    async () => {
      const c = client(async ({ method }) => {
        if (method === "eth_chainId") return "0x1";
        throw { code: 4001 };
      });
      c.run('wallet="0x1111111111111111111111111111111111111111"');
      await assert.rejects(
        c.run('walletOp("borrow","blackout","1")'),
        /Wrong network/,
      );
    },
  );
  await t.test("wallet connection refusal is displayed", async () => {
    const c = client(async () => {
      throw { code: 4001 };
    });
    await c.get("#connect").listeners.click();
    assert.match(c.text("#notice"), /connection refused/);
  });
  await t.test(
    "signature refusal is not claimed as a confirmed transaction",
    async () => {
      const c = client(async ({ method }) => {
        if (method === "eth_chainId") return "0x14a34";
        if (method === "eth_accounts")
          return ["0x1111111111111111111111111111111111111111"];
        throw { code: 4001 };
      });
      c.run(
        'wallet="0x1111111111111111111111111111111111111111"; state={selectors:{borrow:"0xc5ebeaec"},contracts:{pools:{blackout:wallet}}}',
      );
      await assert.rejects(
        c.run('walletOp("borrow","blackout","1")'),
        /Signature refused/,
      );
    },
  );
  await t.test("receipt failure is not claimed as success", async () => {
    const c = client(async ({ method }) =>
      method === "eth_chainId"
        ? "0x14a34"
        : method === "eth_accounts"
          ? ["0x1111111111111111111111111111111111111111"]
          : method === "eth_sendTransaction"
            ? "0x" + "1".repeat(64)
            : { status: "0x0" },
    );
    c.run(
      'wallet="0x1111111111111111111111111111111111111111"; state={selectors:{borrow:"0xc5ebeaec"},contracts:{pools:{blackout:wallet}}}',
    );
    await assert.rejects(
      c.run('walletOp("borrow","blackout","1")'),
      /mined but reverted/,
    );
  });
});

test("AUDIT: browser deposit/repay path must handle the ERC20 allowance of a newly funded wallet", async (t) => {
  const lab = await H.boot();
  t.after(() => H.close(lab));
  const actor = lab.net.base.other,
    address = await actor.getAddress(),
    pool = lab.pools.blackout;
  const poolAddress = await pool.getAddress();
  await (await lab.collateral.transfer(address, parseEther("10"))).wait();
  await (await lab.debt.transfer(address, parseEther("100"))).wait();
  await H.open(lab);
  const calls = [];
  const c = client(async ({ method, params }) => {
    calls.push({ method, params });
    if (method === "eth_chainId") return "0x14a34";
    if (method === "eth_accounts") return [address];
    if (method === "eth_call")
      return lab.net.base.rpc.request({ method, params });
    if (method === "eth_sendTransaction") {
      const tx = await actor.sendTransaction({
        to: params[0].to,
        data: params[0].data,
      });
      await tx.wait();
      return tx.hash;
    }
    if (method === "eth_getTransactionReceipt")
      return lab.net.base.rpc.request({ method, params });
    throw Error("Unexpected provider method " + method);
  });
  c.ctx.fixture = {
    mode: "testnet",
    selectors: Object.fromEntries(
      ["deposit", "borrow", "repay", "withdraw"].map((x) => [
        x,
        pool.interface.getFunction(x).selector,
      ]),
    ),
    contracts: {
      collateral: await lab.collateral.getAddress(),
      debt: await lab.debt.getAddress(),
      pools: { blackout: poolAddress },
    },
  };
  c.run(`wallet=${JSON.stringify(address)};state=fixture;`);
  await t.test(
    "new wallet deposits from UI without manual pre-approval",
    async () => {
      calls.length = 0;
      let error;
      try {
        await c.run('walletOp("deposit","blackout","1")');
      } catch (e) {
        error = e.shortMessage || e.message;
      }
      console.log("AUDIT wallet deposit", {
        allowance: String(await lab.collateral.allowance(address, poolAddress)),
        collateral: String(await pool.collateralOf(address)),
        sent: calls
          .filter((x) => x.method === "eth_sendTransaction")
          .map((x) => ({
            to: x.params[0].to,
            selector: x.params[0].data.slice(0, 10),
          })),
        error,
      });
      assert.equal(
        await pool.collateralOf(address),
        parseEther("1"),
        "Deposit UI did not obtain ERC20 approval",
      );
    },
  );
  // Prepare collateral explicitly OUTSIDE the UI to isolate repayment.
  await (
    await lab.collateral.connect(actor).approve(poolAddress, parseEther("10"))
  ).wait();
  await (await pool.connect(actor).borrow(parseEther("10"))).wait();
  await t.test(
    "new wallet repays from UI without manual debt-token pre-approval",
    async () => {
      calls.length = 0;
      let error;
      try {
        await c.run('walletOp("repay","blackout","1")');
      } catch (e) {
        error = e.shortMessage || e.message;
      }
      console.log("AUDIT wallet repay", {
        allowance: String(await lab.debt.allowance(address, poolAddress)),
        debt: String(await pool.debtOf(address)),
        error,
      });
      assert.equal(
        await pool.debtOf(address),
        parseEther("9"),
        "Repay UI did not obtain ERC20 approval",
      );
    },
  );
});

test("AUDIT: unverified state must not keep saying borrowing is authorized", async () => {
  const c = client(async () => {});
  c.run(
    'state={mode:"local",stale:true,errors:[],now:{base:1},gates:{blackout:{ok:true,value:"100000000"}},events:[],levers:[]};verified=false;render();',
  );
  console.log("AUDIT unverified gates:", c.text("#gates"));
  assert.doesNotMatch(c.text("#gates"), /authorizes borrowing/);
});

test("client amount validation rejects malformed, nonpositive and uint256-overflow input", () => {
  const c = client(async () => {});
  for (const s of [
    "0",
    "-1",
    "1.2.3",
    "abc",
    "1e3",
    "0.0000000000000000001",
    "9".repeat(100),
  ])
    assert.throws(() => c.run(`toWei(${JSON.stringify(s)})`));
  assert.equal(c.run('toWei("0.000000000000000001")'), 1n);
});

test("drop and delay buttons enable and disable the actual requested flag", async () => {
  const c = client(async () => {}),
    calls = [];
  const state = {
    mode: "local",
    errors: [],
    now: { base: 1 },
    events: [],
    flags: { dropCallbacks: false, delayCallbacksMs: 0 },
    levers: ["drop-callbacks", "delay-callbacks"],
  };
  c.ctx.fixture = state;
  c.run("refreshing=false;state=fixture;renderLevers()");
  c.ctx.fetch = async (path, options) => {
    if (options?.body) {
      const body = JSON.parse(options.body);
      calls.push({ path, ...body });
      if (path.endsWith("drop-callbacks")) state.flags.dropCallbacks = body.on;
      else state.flags.delayCallbacksMs = body.on ? 60000 : 0;
    }
    return { ok: true, json: async () => state };
  };
  for (const [name, index] of [
    ["drop-callbacks", 0],
    ["delay-callbacks", 1],
  ]) {
    await c.get("#levers").children[index].listeners.click();
    assert.deepEqual(calls.at(-1), { path: "/api/inject/" + name, on: true });
    await c.get("#levers").children[index].listeners.click();
    assert.deepEqual(calls.at(-1), { path: "/api/inject/" + name, on: false });
  }
});

test("failed approval prevents the pool call; account change after approval also stops the operation", async (t) => {
  for (const scenario of [
    "approval-reverted",
    "account-changed",
    "approval-rejected",
  ])
    await t.test(scenario, async () => {
      let sends = 0,
        account = "0x1111111111111111111111111111111111111111";
      const c = client(async ({ method }) => {
        if (method === "eth_chainId") return "0x14a34";
        if (method === "eth_accounts") return [account];
        if (method === "eth_call") return "0x0";
        if (method === "eth_sendTransaction") {
          if (scenario === "approval-rejected") throw { code: 4001 };
          sends++;
          return "0x" + "2".repeat(64);
        }
        if (method === "eth_getTransactionReceipt") {
          if (scenario === "account-changed")
            account = "0x2222222222222222222222222222222222222222";
          return { status: scenario === "approval-reverted" ? "0x0" : "0x1" };
        }
        throw Error("Unexpected " + method);
      });
      c.run(
        'wallet="0x1111111111111111111111111111111111111111";state={selectors:{deposit:"0xb6b55f25"},contracts:{collateral:wallet,pools:{blackout:wallet}}}',
      );
      await assert.rejects(
        c.run('walletOp("deposit","blackout","1")'),
        scenario === "approval-rejected"
          ? /Signature refused/
          : scenario === "account-changed"
            ? /account or network changed/
            : /mined but reverted/,
      );
      assert.equal(
        sends,
        scenario === "approval-rejected" ? 0 : 1,
        "Must not send a pool transaction after an interrupted approval",
      );
    });
});

test("sufficient allowance skips approval and sends only the requested deposit", async () => {
  let sent = 0;
  const account = "0x1111111111111111111111111111111111111111";
  const c = client(async ({ method, params }) => {
    if (method === "eth_chainId") return "0x14a34";
    if (method === "eth_accounts") return [account];
    if (method === "eth_call") return "0xffffffffffffffffffff";
    if (method === "eth_sendTransaction") {
      sent++;
      assert.equal(params[0].data.slice(0, 10), "0xb6b55f25");
      return "0x" + "3".repeat(64);
    }
    if (method === "eth_getTransactionReceipt") return { status: "0x1" };
    throw Error(method);
  });
  c.run(
    'wallet="' +
      account +
      '";state={selectors:{deposit:"0xb6b55f25"},contracts:{collateral:wallet,pools:{blackout:wallet}}}',
  );
  await c.run('walletOp("deposit","blackout","1")');
  assert.equal(sent, 1);
  assert.match(c.text("#op-result"), /deposit confirmed/);
});

test("account change while a transaction is pending reports its hash and never invites a blind retry", async () => {
  let sent = 0;
  const c = client(async ({ method }) => {
    if (method === "eth_chainId") return "0x14a34";
    if (method === "eth_accounts")
      return [
        sent
          ? "0x2222222222222222222222222222222222222222"
          : "0x1111111111111111111111111111111111111111",
      ];
    if (method === "eth_sendTransaction") {
      sent++;
      return "0x" + "4".repeat(64);
    }
    throw Error(method);
  });
  c.run(
    'wallet="0x1111111111111111111111111111111111111111";state={selectors:{borrow:"0xc5ebeaec"},contracts:{pools:{blackout:wallet}}}',
  );
  await assert.rejects(
    c.run('walletOp("borrow","blackout","1")'),
    /was submitted.*0x444.*outcome is unknown/,
  );
  assert.equal(sent, 1);
});

test("dashboard distinguishes a pending stronger threshold from the next recovery policy", () => {
  const c = client(async () => {});
  c.run(
    'state={mode:"local",now:{base:1},lease:{ok:true,config:{ttl:120,recoveryK:1,recoverySpacing:0},recovery:{active:false,count:3,needed:3}}};verified=true;fetchedAt=Date.now();renderSummary()',
  );
  assert.equal(c.text("#metric-recovery"), "1 observation");
  c.run(
    "state.lease.recovery.active=true;state.lease.ok=false;renderSummary()",
  );
  assert.equal(c.text("#metric-recovery"), "3 observations");
});
