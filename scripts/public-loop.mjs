// Public evidence + exposure measurement on Base Sepolia / Unichain Sepolia / Reactive Lasna.
// TEST HARNESS: loads the owner key (admin tool) AND the service keys. The invoice service never does.
//   node scripts/public-loop.mjs --loops 10 --directions base,unichain [--kind recipient-not-allowed]
// Per loop: create mandate -> conforming payment -> signed violation (test scenario) -> race probe on the
// remote vault -> Reactive coordinator execution -> remote callback -> revoked read -> refused retries.
import fs from "node:fs";
import { id as keccakId, zeroPadValue } from "ethers";
import { loadOwnerEnv, NETWORKS } from "../lib/config.mjs";
import { boot } from "../lib/testnet.mjs";
import { ownerContext, createSession, DEFAULT_VENDOR } from "./admin.mjs";
import { payProposal, signedViolation, onchainRetryProbe } from "../lib/service.mjs";
import { readSession } from "../lib/protocol.mjs";
import { formatUnits } from "ethers";

const arg = (n, d) => {
  const i = process.argv.indexOf("--" + n);
  return i > 0 ? process.argv[i + 1] : d;
};
const LOOPS = Number(arg("loops", "1"));
const DIRECTIONS = arg("directions", "base,unichain").split(",");
const KIND = arg("kind", "recipient-not-allowed");
const TIMEOUT = Number(arg("timeout", "300")) * 1000;
const POLL = 300;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RR_TOPIC = keccakId("RevocationRequested(bytes32,bytes32,uint256,address)");
const REVOKED_TOPIC = keccakId("SessionRevoked(bytes32,bytes32)");

loadOwnerEnv({ withService: true });
const ctx = await ownerContext();
const e = await boot();
e.features.compromiseTest = true; // explicit test harness
const out = { started: new Date().toISOString(), kind: KIND, coordinator: e.manifest.coordinator, pollMs: POLL, loops: [] };
const tag = process.env.FUSE_STATE_TAG || "testnet";
const dirOut = tag === "testnet" ? "docs/reports/public" : `data/${tag}-reports`;
out.tag = tag;
const file = `${dirOut}/loops-${out.started.replace(/[:.]/g, "-")}.json`;
fs.mkdirSync(dirOut, { recursive: true });
const save = () => fs.writeFileSync(file, JSON.stringify(out, (k, v) => (typeof v === "bigint" ? v.toString() : v), 2));

async function step(c, receiptLike, name) {
  const block = receiptLike.block ?? receiptLike.blockNumber;
  const ts = block ? Number((await c.provider.getBlock(block)).timestamp) : null;
  return { name, network: c.name ?? c.key, chainId: c.chainId, tx: receiptLike.hash ?? receiptLike.tx, block, blockTime: ts, wallMs: Date.now() };
}

for (let n = 0; n < LOOPS; n++) {
  for (const dir of DIRECTIONS) {
    const src = dir === "base" ? 0 : 1;
    const dst = 1 - src;
    const S = e.chains[src],
      D = e.chains[dst];
    const loop = { n, direction: `${S.name} -> ${D.name}`, steps: {}, errors: [] };
    out.loops.push(loop);
    try {
      const session = await createSession(ctx, { agent: e.agent.address, recipients: [DEFAULT_VENDOR, DEFAULT_VENDOR] });
      e.sid = session.sessionId;
      e.session = session;
      loop.sid = session.sessionId;
      loop.session = session.networks;
      if (Object.values(session.networks).some((x) => x.status !== "created")) throw Error("partial session: " + JSON.stringify(session.networks));
      const pay = await payProposal(e, { chain: src, amount: "1", recipient: DEFAULT_VENDOR });
      loop.steps.payment = { ...(await step(S, pay, "conforming payment")), status: pay.status };
      const before = await readSession(D, e.sid);
      loop.exposure = { remoteQuotaRemainingAtIncident: formatUnits(before.quota - before.spent, 6) };
      const lasnaFrom = await e.lasna.provider.getBlockNumber();
      const v = await signedViolation(e, { chain: src, kind: KIND });
      loop.steps.incident = { ...(await step(S, v, "signed violation -> SecurityIncident")), status: v.status, reason: v.outcome.reason, incidentId: v.outcome.incidentId };
      const tIncident = Date.now();
      // Race probe: a conforming payment on the remote vault right after the incident.
      const race = await payProposal(e, { chain: dst, amount: "1", recipient: DEFAULT_VENDOR });
      loop.steps.raceProbe = { ...(await step(D, race.hash ? race : { hash: null }, "remote conforming payment during the window")), status: race.status, precheck: race.precheck };
      loop.exposure.transferredDuringWindow = race.status === "executed" ? "1" : "0";
      let lasnaLog = null,
        cbLog = null,
        revokedAt = null;
      const incidentTopic = v.outcome.incidentId;
      while (Date.now() - tIncident < TIMEOUT && (!revokedAt || !lasnaLog || !cbLog)) {
        if (!lasnaLog) {
          const logs = await e.lasna.provider.getLogs({ address: e.manifest.coordinator, fromBlock: lasnaFrom, toBlock: "latest", topics: [RR_TOPIC, incidentTopic] });
          const toDst = logs.find((l) => BigInt("0x" + l.data.slice(2, 66)) === BigInt(D.chainId));
          if (logs.length) lasnaLog = { logs, toDst, wallMs: Date.now() };
        }
        if (!cbLog) {
          const logs = await D.provider.getLogs({ address: await D.vault.getAddress(), fromBlock: before.exists ? Number(session.networks[D.key].block) : 0, toBlock: "latest", topics: [REVOKED_TOPIC, zeroPadValue(e.sid, 32)] });
          if (logs.length) cbLog = { log: logs[0], wallMs: Date.now() };
        }
        if (!revokedAt && (await readSession(D, e.sid)).revoked) revokedAt = Date.now();
        if (!revokedAt || !lasnaLog || !cbLog) await sleep(POLL);
      }
      if (lasnaLog) {
        const l = lasnaLog.toDst ?? lasnaLog.logs[0];
        loop.steps.reactive = { ...(await step({ ...e.lasna, name: "Reactive Lasna" }, { hash: l.transactionHash, block: l.blockNumber }, "coordinator react() -> RevocationRequested")), wallMs: lasnaLog.wallMs, requests: lasnaLog.logs.length };
      } else loop.errors.push("no RevocationRequested observed on Lasna before timeout");
      if (cbLog) loop.steps.callback = { ...(await step(D, { hash: cbLog.log.transactionHash, block: cbLog.log.blockNumber }, "callback revoke() -> SessionRevoked")), wallMs: cbLog.wallMs };
      else loop.errors.push("no SessionRevoked callback observed on the remote vault before timeout");
      if (revokedAt) {
        loop.steps.revokedRead = { name: "remote sessions(sid).revoked == true (contract read)", network: D.name, chainId: D.chainId, wallMs: revokedAt };
        const refused = await payProposal(e, { chain: dst, amount: "1", recipient: DEFAULT_VENDOR });
        loop.steps.refusedBeforeSignature = { name: "service pre-check refusal", network: D.name, status: refused.status, precheck: refused.precheck, wallMs: Date.now() };
        const probe = await onchainRetryProbe(e, dst, "1");
        loop.steps.refusedOnChain = { ...(await step(D, probe, "signed retry mined and reverted (inactive)")), receiptStatus: probe.status };
      }
      const st = loop.steps;
      loop.latency = {
        wallIncidentToRevokedReadMs: revokedAt ? revokedAt - tIncident : null,
        blockTimeIncidentToLasnaS: st.reactive && st.incident ? st.reactive.blockTime - st.incident.blockTime : null,
        blockTimeIncidentToCallbackS: st.callback && st.incident ? st.callback.blockTime - st.incident.blockTime : null,
        raceProbeLandedBeforeCallback: st.raceProbe?.block && st.callback ? st.raceProbe.blockTime <= st.callback.blockTime : null,
      };
    } catch (err) {
      loop.errors.push(err.shortMessage || err.message);
    }
    save();
    console.log(JSON.stringify({ n, direction: loop.direction, latency: loop.latency, exposure: loop.exposure, errors: loop.errors }));
  }
}
out.finished = new Date().toISOString();
save();
console.log("Report: " + file);
