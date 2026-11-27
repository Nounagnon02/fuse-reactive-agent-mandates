import { performance } from "node:perf_hooks";
import fs from "node:fs";
import { boot, reset, pay, relay, close } from "../lib/local.mjs";
const e = await boot();
const rows = [];
try {
  for (let i = 0; i < 30; i++) {
    await reset(e);
    const source = await pay(e, { chain: i % 2, attack: true });
    const start = performance.now();
    await relay(e);
    rows.push({
      direction: i % 2 ? "Unichain → Base" : "Base → Unichain",
      sourceHash: source.hash,
      localRelayMs: performance.now() - start,
      events: e.events.slice(-3),
    });
    console.log("Boucle locale " + (i + 1) + "/30");
  }
  const sorted = rows.map((r) => r.localRelayMs).sort((a, b) => a - b);
  fs.mkdirSync("docs/reports", { recursive: true });
  fs.writeFileSync(
    "docs/reports/local-benchmark.json",
    JSON.stringify(
      {
        mode: "LOCAL ONLY - not Reactive public latency",
        date: new Date().toISOString(),
        n: 30,
        medianMs: (sorted[14] + sorted[15]) / 2,
        p95Ms: sorted[28],
        rows,
      },
      null,
      2,
    ),
  );
} finally {
  await close(e);
}
