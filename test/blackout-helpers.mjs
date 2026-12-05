// Shared helpers for BLACKOUT tests (local lab, simulated Reactive transport).
import * as L from "../lib/blackout/lab.mjs";
export * from "../lib/blackout/lab.mjs";

export const now = (lab, key = "base") => L.chainTime(lab.net[key]);

// Mines a block at an exact timestamp on every chain (keeps chains aligned).
export async function setTime(lab, t) {
  for (const c of Object.values(lab.net)) {
    const cur = await L.chainTime(c);
    await c.rpc.request({ method: "evm_mine", params: [{ timestamp: Math.max(t, cur) }] });
  }
}

// Direct authenticated renew through the (simulated) Base proxy, bypassing the coordinator, for precise sequences.
export async function renew(lab, { seq, sourceUpdatedAt, observedAt, value = 2000_00000000n, status = 1, target, sender }) {
  const B = lab.net.base;
  const to = target ?? (await lab.registry.getAddress());
  const coord = sender ?? (await lab.coordinator.getAddress());
  const payload = lab.registry.interface.encodeFunctionData("renew", [coord, L.DEP_ID, seq, observedAt ?? sourceUpdatedAt, sourceUpdatedAt, value, status]);
  const r = await (await B.proxy.forward(to, payload, { gasLimit: L.PROXY_GAS.renew })).wait();
  return L.registryEvents(lab, r);
}

export const names = (events) => events.map((e) => e.name + (e.args?.reason !== undefined ? ":" + Number(e.args.reason) : ""));

// Opens the BLACKOUT app with K distinct, spaced, fresh observations. Returns the next free seq.
export async function open(lab, startSeq = 1) {
  let seq = startSeq;
  for (let i = 0; i < lab.cfg.recoveryK; i++) {
    const t = await now(lab);
    const ev = await renew(lab, { seq: seq++, sourceUpdatedAt: t });
    if (process.env.BLACKOUT_DEBUG) console.log("open", seq - 1, t, names(ev).join(","));
    await setTime(lab, t + lab.cfg.recoverySpacing + 1);
  }
  return seq;
}

export async function status(lab, app) {
  const [ok, value, reason] = await lab.registry.statusOf(app ?? (await lab.pools.blackout.getAddress()), L.OP_BORROW);
  return { ok, value, reason: Number(reason) };
}

export async function lease(lab, app) {
  return lab.registry.leases(app ?? (await lab.pools.blackout.getAddress()), L.OP_BORROW);
}

export async function expectRevert(promise) {
  try {
    const tx = await promise;
    if (tx?.wait) await tx.wait();
  } catch {
    return true;
  }
  throw Error("expected a revert");
}
