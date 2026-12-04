// BLACKOUT control room server (127.0.0.1 only).
//   BLACKOUT_MODE=local   (default) real contracts on local EVMs, SIMULATED Reactive transport, live driver
//   BLACKOUT_MODE=testnet reads public contracts from docs/blackout/deployments/testnet.json; user operations are
//                         signed in the browser wallet; demo levers need BLACKOUT_DEMO_OPERATOR=1 (owner key)
import express from "express";
import { pathToFileURL } from "node:url";
import { parseEther, Interface } from "ethers";
import * as L from "./lib/blackout/lab.mjs";
import { startLab, labState } from "./lib/blackout/driver.mjs";

const poolIface = () =>
  new Interface(JSON.parse(L.readArtifact("LendingPool")).abi);

export function createBlackoutApp(rt, { port }) {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) =>
    hosts.includes(req.headers.host) ? next() : res.sendStatus(403),
  );
  app.use((req, res, next) =>
    req.method === "POST" && !req.is("application/json")
      ? res.status(415).json({ error: "JSON required" })
      : next(),
  );
  app.use(express.json({ limit: "16kb" }));
  app.use((req, res, next) => {
    if (
      req.method !== "GET" &&
      req.headers.origin &&
      !hosts.map((h) => "http://" + h).includes(req.headers.origin)
    )
      return res.sendStatus(403);
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Referrer-Policy", "no-referrer");
    res.set(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    next();
  });
  app.get("/", (req, res) => res.redirect("/blackout.html"));
  app.use(express.static("public"));
  const wrap = (fn) => (req, res) =>
    Promise.resolve()
      .then(() => fn(req))
      .then((x) => res.json(x ?? { ok: true }))
      .catch((e) =>
        res
          .status(e.status || 400)
          .json({ error: e.shortMessage || e.message, decoded: e.decoded }),
      );

  app.get(
    "/api/state",
    wrap(() => rt.state()),
  );
  app.get(
    "/api/account/:address",
    wrap((req) => {
      if (!/^0x[0-9a-fA-F]{40}$/.test(req.params.address))
        throw Error("Invalid wallet address");
      if (!rt.account)
        throw Error("Wallet account reads are available in testnet mode only");
      return rt.account(req.params.address);
    }),
  );
  app.post(
    "/api/user/:op",
    wrap((req) => rt.user(req.params.op, req.body)),
  );
  app.post(
    "/api/inject/:lever",
    wrap((req) => rt.inject(req.params.lever, req.body)),
  );
  app.get("/api/export", async (req, res) => {
    try {
      res
        .attachment("blackout-evidence.json")
        .json({ exportedAt: new Date().toISOString(), ...(await rt.state()) });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });
  return app;
}

function decodeRevert(e) {
  if (e.revert?.name)
    return {
      name: e.revert.name,
      args: e.revert.args.map((x) =>
        typeof x === "bigint" ? x.toString() : x,
      ),
    };
  const data = e.data ?? e.info?.error?.data ?? e.error?.data ?? e.revert?.data;
  try {
    const p = poolIface().parseError(data);
    const args = p.args.map((x) => (typeof x === "bigint" ? x.toString() : x));
    return { name: p.name, args };
  } catch {
    return null;
  }
}

export async function localRuntime() {
  const d = await startLab();
  const lab = d.lab;
  const user = lab.net.base.user;
  const pools = lab.pools;
  return {
    d,
    async state() {
      const s = await labState(d);
      return {
        ...s,
        explorers: null,
        contracts: {
          dependency: await lab.dependency.getAddress(),
          source: await lab.source.getAddress(),
          coordinator: await lab.coordinator.getAddress(),
          registry: await lab.registry.getAddress(),
          pools: Object.fromEntries(
            await Promise.all(
              Object.entries(pools).map(async ([k, p]) => [
                k,
                await p.getAddress(),
              ]),
            ),
          ),
        },
        user: await user.getAddress(),
        levers: [
          "feeder",
          "probe",
          "renewal",
          "status",
          "drop-callbacks",
          "delay-callbacks",
          "replay-old",
          "config",
        ],
      };
    },
    async user(op, { pool = "blackout", amount = "1" } = {}) {
      if (
        !["deposit", "borrow", "repay", "withdraw"].includes(op) ||
        !pools[pool]
      )
        throw Error("unknown operation");
      if (
        !/^\d+(\.\d{1,18})?$/.test(String(amount)) ||
        String(amount).length > 100
      )
        throw Error("Enter a positive amount with at most 18 decimal places.");
      const value = parseEther(String(amount));
      if (value <= 0n || value >= 2n ** 256n)
        throw Error(
          "Amount must be greater than zero and fit within the token limit.",
        );
      return d.exclusive(async () => {
        try {
          const r = await (await pools[pool].connect(user)[op](value)).wait();
          return {
            status: "confirmed",
            label: "local-simulation",
            tx: r.hash,
            block: r.blockNumber,
          };
        } catch (e) {
          let decoded = decodeRevert(e);
          let explainedBy = decoded ? "revert data" : null;
          if (!decoded && (op === "borrow" || op === "withdraw")) {
            // The local node does not return revert data: explain the refusal with a read of the gate right after it.
            const opId = op === "borrow" ? L.OP_BORROW : L.OP_WITHDRAW;
            const poolAddr = await pools[pool].getAddress();
            const [ok, , reason] =
              pool === "blackout"
                ? await lab.registry.statusOf(poolAddr, opId)
                : await lab[pool].check(opId);
            if (!ok) {
              decoded = { name: "Refused", args: [opId, Number(reason)] };
              explainedBy = "gate read after the refusal";
            }
          }
          return {
            status: "refused",
            label: "local-simulation",
            decoded,
            explainedBy,
            error: decoded ? null : e.shortMessage || e.message,
          };
        }
      });
    },
    async inject(lever, body = {}) {
      if (body.on !== undefined && typeof body.on !== "boolean")
        throw Error("on must be a boolean");
      const on = body.on !== false;
      return d.exclusive(async () => {
        switch (lever) {
          case "feeder":
            d.flags.feeder = on;
            break;
          case "probe":
            await (await lab.source.setProbeEnabled(on)).wait();
            break;
          case "renewal":
            await (await lab.coordinator.setRenewalPaused(!on)).wait();
            break;
          case "status":
            await (await lab.dependency.setStatus(on ? 1 : 2)).wait();
            break;
          case "drop-callbacks":
            d.flags.dropCallbacks = !on ? false : true;
            break;
          case "delay-callbacks":
            const delay = Number(body.ms ?? 60000);
            if (!Number.isInteger(delay) || delay < 1 || delay > 300000)
              throw Error("Delay must be between 1 and 300000 ms.");
            d.flags.delayCallbacksMs = on ? delay : 0;
            break;
          case "replay-old": {
            const old = d.held.shift();
            if (!old) throw Error("no historical callback held");
            lab.queue.renew.push(old);
            const delivered = await L.deliverRenewals(lab);
            for (const x of delivered) d.replayedTx.add(x.tx);
            d.fault("replay-old", { seq: old.seq, label: "replayed" });
            return {
              status: "replayed",
              label: "replayed",
              seq: old.seq,
              tx: delivered.map((x) => x.tx),
            };
          }
          case "config": {
            const app = await pools.blackout.getAddress();
            const c = await lab.registry.configs(app);
            await (
              await lab.registry.setConfig(
                app,
                Number(body.ttl || Number(c.ttl) + 15),
                Number(c.maxFutureSkew),
                Number(c.recoveryK),
                Number(c.recoverySpacing),
              )
            ).wait();
            break;
          }
          default:
            throw Error("unknown lever");
        }
        d.fault(lever, { on });
        return { status: "applied", label: "injected-fault", lever, on };
      });
    },
  };
}

async function main() {
  const port = Number(process.env.BLACKOUT_PORT || 4180);
  const mode = process.env.BLACKOUT_MODE || "local";
  const rt =
    mode === "testnet"
      ? await (await import("./lib/blackout/testnet.mjs")).testnetRuntime()
      : await localRuntime();
  createBlackoutApp(rt, { port }).listen(port, "127.0.0.1", () =>
    console.log(`BLACKOUT: http://127.0.0.1:${port} — mode ${mode}`),
  );
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
