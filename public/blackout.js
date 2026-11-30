"use strict";
// BLACKOUT client. Server data is inserted with textContent only.
const $ = (s) => document.querySelector(s);
const CHAINS = { 1301: "Unichain Sepolia", 84532: "Base Sepolia", 5318007: "Reactive Lasna" };
const EXPLORERS = { 1301: "https://sepolia.uniscan.xyz", 84532: "https://sepolia.basescan.org", 5318007: "https://lasna.reactscan.net" };
const GATE = { ok: "Authorized", "unknown-app": "Unknown app", "no-lease": "No lease yet", expired: "Expired", recovering: "Recovering", "config-mismatch": "Config changed", "invalid-status": "Invalid data" };
const REASON_CODES = { 0: "ok", 1: "unknown app", 2: "no lease", 3: "lease expired", 4: "recovering", 5: "config changed", 6: "invalid dependency data" };
const REJECT = { 1: "duplicate or old sequence", 2: "unknown dependency", 3: "future timestamp", 4: "source time backwards", 5: "stale data", 6: "invalid status", 7: "no new data" };
const CAUSE = { 0: "never opened", 3: "lease expired", 5: "stale data", 6: "invalid status", 8: "config change", 9: "owner close" };
let state = null, verified = false, busy = false, fetchedAt = 0, wallet = null;
const el = (t, x, c) => { const n = document.createElement(t); if (x !== undefined && x !== null) n.textContent = x; if (c) n.className = c; return n; };
const short = (h) => (h ? h.slice(0, 8) + "…" + h.slice(-6) : "—");
const price = (v) => (v ? (Number(BigInt(v)) / 1e8).toLocaleString("en-GB", { maximumFractionDigits: 2 }) : "—");
const tok = (v) => (v ? (Number(BigInt(v)) / 1e18).toLocaleString("en-GB", { maximumFractionDigits: 4 }) : "0");
const isTestnet = () => state?.mode === "testnet";
function notify(m, err) { const n = $("#notice"); n.hidden = false; n.textContent = m; n.className = "notice" + (err ? " error" : ""); }
function dl(target, rows) { const d = $(target); d.replaceChildren(); for (const [k, v, cls] of rows) { d.append(el("dt", k)); d.append(el("dd", v, cls)); } }
function lbl(l) { const s = el("span", { "public-confirmed": "Public confirmed", "local-simulation": "Local simulation", "injected-fault": "Injected fault", replayed: "Replayed", unverified: "Not verifiable" }[l] || l, "lbl"); s.dataset.l = l; return s; }
function txLink(hash, chainId) {
  if (!hash) return el("span", "—");
  if (isTestnet() && EXPLORERS[chainId]) { const a = el("a", short(hash)); a.href = `${EXPLORERS[chainId]}/tx/${hash}`; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; }
  return el("span", short(hash), "mono");
}
const baseNow = () => (state?.now?.base ? state.now.base + Math.floor((Date.now() - fetchedAt) / 1000) : null);

async function api(path, body) {
  const r = await fetch(path, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: "HTTP " + r.status }));
  if (!r.ok) throw Error(j.error || "HTTP " + r.status);
  return j;
}

async function refresh() {
  try {
    state = await api("/api/state");
    fetchedAt = Date.now();
    verified = !(state.errors && state.errors.length);
  } catch (e) {
    verified = false;
    state = state ? { ...state, stale: true } : null;
    notify("Control server unreachable: " + e.message + ". All states shown as not verified.", true);
  }
  render();
}

function render() {
  const env = !state || state.stale ? "unknown" : state.mode;
  const envEl = $("#env");
  envEl.dataset.env = env === "local" || env === "testnet" ? env : "unknown";
  envEl.textContent = env === "local" ? "LOCAL SIMULATION" : env === "testnet" ? "PUBLIC TESTNETS" : "STATE NOT VERIFIED";
  const note = $("#env-note");
  note.dataset.env = envEl.dataset.env;
  note.textContent = env === "local"
    ? "Local lab: real contracts on three local EVMs; the Reactive transport (Cron, callbacks) is SIMULATED and time is real. Nothing here is public evidence."
    : env === "testnet" ? "Public testnets: Unichain Sepolia → Reactive Lasna → Base Sepolia. Values are read from the contracts; each event links to its explorer."
    : "State cannot be verified right now. Nothing on this page should be read as a security guarantee.";
  if (!state || state.stale || !verified) {
    $("#lease-big").textContent = "Not verified";
    $("#lease-big").dataset.s = "unknown";
  }
  if (!state) return;
  const ttl = state.lease?.config?.ttl ?? 0;
  const dep = state.dependency;
  const now = baseNow();
  const lastObs = [...(state.events || [])].reverse().find((e) => e.type === "Observation");
  const staleData = lastObs && Number(lastObs.args.observedAt) - Number(lastObs.args.sourceUpdatedAt) >= ttl;
  dl("#dep", [
    ["Value", dep ? price(dep.value) + " (test price)" : "unverified"],
    ["Data time", dep && now ? `${Math.max(0, now - dep.updatedAt)} s ago` : "—"],
    ["Status", dep ? (dep.status === 1 ? "OK" : "INVALID") : "—", dep?.status === 2 ? "warnline" : ""],
    ["Probe", state.probe ? `${state.probe.enabled ? "enabled" : "DISABLED"} · seq ${state.probe.seq}` : "—", state.probe && !state.probe.enabled ? "warnline" : ""],
    ["Last observation", lastObs ? `probe ${Math.max(0, now - Number(lastObs.args.observedAt))} s ago · data ${Math.max(0, now - Number(lastObs.args.sourceUpdatedAt))} s old` : "none"],
    ["Probe vs data", staleData ? "probe alive, data STALE" : "consistent", staleData ? "warnline" : ""],
  ]);
  const co = state.coordinator;
  dl("#coord", [
    ["Cron ticks", co ? String(co.ticks) : "—"],
    ["Probe requests", co ? (co.probePaused ? "PAUSED" : `every ${co.probeEvery} tick(s)`) : "—", co?.probePaused ? "warnline" : ""],
    ["Renewal forwarding", co ? (co.renewalPaused ? "STOPPED (fault lever)" : "running") : "—", co?.renewalPaused ? "warnline" : ""],
    ["Last forwarded seq", co ? String(co.lastSeqForwarded) : "—"],
    ["Transport", state.mode === "local" ? "simulated (local)" : "Reactive Network"],
  ]);
  const l = state.lease;
  if (l && verified && !state.stale) {
    const big = $("#lease-big");
    big.textContent = l.ok ? "OPEN" : l.reason === "recovering" ? `RECOVERING ${l.recovery.count}/${l.config.recoveryK}` : (GATE[l.reason] || l.reason).toUpperCase();
    big.dataset.s = l.ok ? "ok" : l.reason === "recovering" ? "warn" : "bad";
    dl("#lease", [
      ["Source time", l.sourceUpdatedAt ? `${now - l.sourceUpdatedAt} s ago` : "—"],
      ["Sequence", String(l.seq)],
      ["Config", `v${l.config.version} (lease v${l.configVersion}) · ttl ${l.config.ttl} s · K ${l.config.recoveryK} · spacing ${l.config.recoverySpacing} s`],
      ["Recovery", l.recovery.active ? `active: ${l.recovery.count}/${l.config.recoveryK} distinct fresh observations` : "not needed"],
    ]);
  }
  tick();
  const gates = $("#gates");
  gates.replaceChildren(...["naive", "freshness", "blackout"].map((g) => {
    const s = state.gates?.[g];
    const d = el("div", null, "gate");
    d.dataset.ok = String(Boolean(s?.ok) && verified);
    d.append(el("strong", { naive: "Naive relay (no expiry)", freshness: "Freshness check", blackout: "BLACKOUT lease" }[g]), el("span", s ? (s.ok ? "authorizes borrowing" : "refuses: " + (GATE[s.reason] || s.reason)) : "unverified"), el("div", s?.ok ? "price " + price(s.value) : "", "sub"));
    return d;
  }));
  const pos = $("#position");
  pos.replaceChildren(...Object.entries(state.position || {}).map(([k, p]) => { const d = el("div"); d.append(el("strong", k), el("div", `collateral ${tok(p?.collateral)} tCOL · debt ${tok(p?.debt)} tUSD`)); return d; }));
  $("#wallet-row").hidden = !isTestnet();
  renderLevers();
  renderEvents();
}

function tick() {
  const l = state?.lease;
  const c = $("#countdown");
  if (!l || !verified || state.stale || !l.expiresAt) { c.textContent = "—"; return; }
  const left = l.expiresAt - baseNow();
  c.textContent = left > 0 ? `Expires in ${left} s (Base block time; no stop order needed)` : `Expired ${-left} s ago`;
}

function renderLevers() {
  const box = $("#levers");
  const s = state;
  if (!s?.levers?.length) { box.replaceChildren(el("p", isTestnet() ? "Demo levers disabled (set BLACKOUT_DEMO_OPERATOR=1 to enable labelled faults on testnets)." : "No levers available.", "sub")); return; }
  const def = [
    ["feeder", s.flags?.feeder !== false, "Stop dependency updates", "Resume dependency updates"],
    ["probe", s.probe?.enabled !== false, "Disable probe (stop observations)", "Enable probe"],
    ["renewal", !s.coordinator?.renewalPaused, "Stop Reactive renewal", "Resume Reactive renewal"],
    ["status", s.dependency?.status !== 2, "Flag dependency INVALID", "Flag dependency valid"],
    ["drop-callbacks", !s.flags?.dropCallbacks, "Drop callbacks", "Deliver callbacks again"],
    ["delay-callbacks", !s.flags?.delayCallbacksMs, "Delay callbacks 60 s", "Stop delaying"],
  ].filter(([k]) => s.levers.includes(k));
  const btns = def.map(([k, active, offText, onText]) => {
    const b = el("button", active ? offText : onText, "btn danger");
    b.type = "button";
    b.addEventListener("click", () => act(b, () => api(`/api/inject/${k}`, { on: !active })));
    return b;
  });
  if (s.levers.includes("replay-old")) { const b = el("button", "Replay an old observation", "btn danger"); b.type = "button"; b.addEventListener("click", () => act(b, async () => { const r = await api("/api/inject/replay-old", {}); notify(`Replayed historical observation seq ${r.seq}: see the timeline (label "Replayed").`); })); btns.push(b); }
  if (s.levers.includes("config")) { const b = el("button", "Change configuration (ttl +15 s)", "btn danger"); b.type = "button"; b.addEventListener("click", () => act(b, () => api("/api/inject/config", {}))); btns.push(b); }
  box.replaceChildren(...btns);
}

function detail(e) {
  const a = e.args || {};
  switch (e.type) {
    case "DependencyUpdated": return `value ${price(a.value)} · status ${a.status === "1" || a.status === 1 ? "OK" : "INVALID"}`;
    case "Observation": return `seq ${a.seq} · data age ${Number(a.observedAt) - Number(a.sourceUpdatedAt)} s · status ${Number(a.status) === 1 ? "OK" : "INVALID"}`;
    case "ProbeRequested": return `tick ${a.tick}`;
    case "RenewalRequested": return `seq ${a.seq} → ${a.destinations} destination(s)`;
    case "ObservationDropped": return `seq ${a.seq} · ${Number(a.why) === 2 ? "renewal stopped" : "old/duplicate"}`;
    case "ObservationRejected": case "AppRejected": return `seq ${a.seq} · ${REJECT[a.reason] || a.reason}`;
    case "LeaseRenewed": return `seq ${a.seq} · expires +${Number(a.expiresAt) - Number(a.sourceUpdatedAt)} s after source time`;
    case "RecoveryStarted": return CAUSE[a.cause] || a.cause;
    case "RecoveryProgress": return `${a.count}/${a.needed}`;
    case "Reopened": return `seq ${a.seq}`;
    case "Closed": return CAUSE[a.cause] || a.cause;
    case "Borrowed": return `${tok(a.amount)} tUSD at ${price(a.price)}`;
    case "Repaid": return `${tok(a.amount)} tUSD`;
    case "Deposited": case "Withdrawn": return `${tok(a.amount)} tCOL`;
    case "FaultInjection": return `${a.lever}: ${a.active ? "on" : "off"}`;
    default: return "";
  }
}

function renderEvents() {
  const rows = [...(state.events || []), ...(state.faults || []).map((f) => ({ time: f.time, type: "Demo lever: " + f.lever, chainId: null, label: f.label === "replayed" ? "replayed" : "injected-fault", argsText: JSON.stringify(f.detail) }))]
    .sort((a, b) => b.time - a.time).slice(0, 150);
  $("#events").replaceChildren(...rows.map((e) => {
    const tr = el("tr");
    const label = ["TickIgnored"].includes(e.type) ? null : e.label;
    const lab = el("td"); lab.append(lbl(e.type === "FaultInjection" ? "injected-fault" : label || "local-simulation"));
    const tx = el("td"); tx.append(txLink(e.tx, e.chainId));
    tr.append(el("td", new Date(e.time * 1000).toLocaleTimeString("en-GB")), el("td", CHAINS[e.chainId] || "demo"), el("td", e.type), el("td", e.argsText || detail(e)), lab, tx);
    return tr;
  }));
}

async function act(btn, fn) {
  if (busy) return;
  busy = true;
  btn?.setAttribute("aria-busy", "true");
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try { await fn(); } catch (e) { notify(e.message, true); }
  finally { busy = false; btn?.removeAttribute("aria-busy"); document.querySelectorAll("button").forEach((b) => (b.disabled = false)); await refresh(); }
}

function showResult(r, op, pool) {
  const box = $("#op-result");
  box.replaceChildren();
  if (r.status === "confirmed") {
    box.append(el("span", `${op} confirmed on the ${pool} pool `, "ok"), lbl(r.label), document.createTextNode(" "), txLink(r.tx, 84532));
  } else {
    const d = r.decoded;
    const why = d?.name === "Refused" ? `no valid authorization (${REASON_CODES[Number(d.args[1])] || d.args[1]})` : d?.name === "Undercollateralised" ? "not enough collateral for this amount" : r.error || "refused by the contract";
    box.append(el("span", `${op} refused on the ${pool} pool: ${why} `, "bad"), lbl(r.label || "local-simulation"));
    if (r.explainedBy) box.append(el("span", ` (reason from ${r.explainedBy})`, "sub"));
  }
}

$("#op-form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const op = ev.submitter?.dataset.op;
  const pool = $("#pool").value;
  const amount = $("#amount").value.trim();
  act(ev.submitter, async () => {
    if (isTestnet()) return walletOp(op, pool, amount);
    showResult(await api(`/api/user/${op}`, { pool, amount }), op, pool);
  });
});

// ---- testnet: browser wallet (EIP-1193)
function toWei(s) { const [i, f = ""] = String(s).split("."); if (!/^\d+$/.test(i) || !/^\d*$/.test(f) || f.length > 18) throw Error("invalid amount"); return BigInt(i) * 10n ** 18n + BigInt((f + "0".repeat(18)).slice(0, 18)); }
$("#connect").addEventListener("click", async () => {
  if (!window.ethereum) return notify("No browser wallet found.", true);
  try { const [a] = await window.ethereum.request({ method: "eth_requestAccounts" }); wallet = a; $("#wallet").textContent = "Connected " + short(a); }
  catch (e) { notify(e.code === 4001 ? "Wallet connection refused by the user." : e.message, true); }
});
async function walletOp(op, pool, amount) {
  if (!wallet) throw Error("Connect a wallet first.");
  const chain = await window.ethereum.request({ method: "eth_chainId" });
  if (parseInt(chain, 16) !== 84532) {
    try { await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x14a34" }] }); }
    catch { throw Error("Wrong network: switch the wallet to Base Sepolia (84532)."); }
  }
  const sel = state.selectors?.[op];
  const to = state.contracts?.pools?.[pool];
  if (!sel || !to) throw Error("Contract data unavailable.");
  const data = sel + toWei(amount).toString(16).padStart(64, "0");
  try {
    const hash = await window.ethereum.request({ method: "eth_sendTransaction", params: [{ from: wallet, to, data }] });
    notify(`${op} sent (${short(hash)}): waiting for the receipt — not confirmed yet.`);
    let receipt = null;
    for (let i = 0; i < 90 && !receipt; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      receipt = await window.ethereum.request({ method: "eth_getTransactionReceipt", params: [hash] });
    }
    if (!receipt) return showResult({ status: "refused", label: "unverified", error: "no receipt after 3 minutes (state unknown)" }, op, pool);
    if (receipt.status === "0x1") showResult({ status: "confirmed", label: "public-confirmed", tx: hash }, op, pool);
    else showResult({ status: "refused", label: "public-confirmed", error: "transaction mined but reverted by the contract (no authorization or not enough collateral)" }, op, pool);
  } catch (e) {
    if (e.code === 4001) throw Error("Signature refused in the wallet: nothing was sent.");
    throw e;
  }
}

setInterval(tick, 1000);
setInterval(() => { if (!busy) refresh(); }, 2000);
refresh();
