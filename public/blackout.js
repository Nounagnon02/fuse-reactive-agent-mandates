"use strict";
// BLACKOUT client. Server data is inserted with textContent only.
const $ = (s) => document.querySelector(s);
const CHAINS = {
  1301: "Unichain Sepolia",
  84532: "Base Sepolia",
  5318007: "Reactive Lasna",
};
const EXPLORERS = {
  1301: "https://sepolia.uniscan.xyz",
  84532: "https://sepolia.basescan.org",
  5318007: "https://lasna.reactscan.net",
};
const GATE = {
  ok: "Authorized",
  "unknown-app": "Unknown app",
  "no-lease": "No lease yet",
  expired: "Expired",
  recovering: "Recovering",
  "config-mismatch": "Config changed",
  "invalid-status": "Invalid data",
};
const REASON_CODES = {
  0: "ok",
  1: "unknown app",
  2: "no lease",
  3: "lease expired",
  4: "recovering",
  5: "config changed",
  6: "invalid dependency data",
};
const REJECT = {
  1: "duplicate or old sequence",
  2: "unknown dependency",
  3: "future timestamp",
  4: "source time backwards",
  5: "stale data",
  6: "invalid status",
  7: "no new data",
};
const CAUSE = {
  0: "never opened",
  3: "lease expired",
  5: "stale data",
  6: "invalid status",
  8: "config change",
  9: "owner close",
};
let state = null,
  verified = false,
  busy = false,
  fetchedAt = 0,
  wallet = null;
let walletEpoch = 0,
  leverSignature = "",
  refreshing = false;
const el = (t, x, c) => {
  const n = document.createElement(t);
  if (x !== undefined && x !== null) n.textContent = x;
  if (c) n.className = c;
  return n;
};
const short = (h) => (h ? h.slice(0, 8) + "…" + h.slice(-6) : "—");
const price = (v) =>
  v
    ? (Number(BigInt(v)) / 1e8).toLocaleString("en-GB", {
        maximumFractionDigits: 2,
      })
    : "—";
const tok = (v) =>
  v
    ? (Number(BigInt(v)) / 1e18).toLocaleString("en-GB", {
        maximumFractionDigits: 4,
      })
    : "0";
const isTestnet = () => state?.mode === "testnet";
function notify(m, err) {
  const n = $("#notice");
  n.hidden = false;
  n.replaceChildren(el("span", m));
  const close = el("button", "×", "notice-dismiss");
  close.type = "button";
  close.setAttribute("aria-label", "Dismiss notification");
  close.addEventListener("click", () => {
    n.hidden = true;
  });
  n.append(close);
  n.className = "notice" + (err ? " error" : "");
}
function dl(target, rows) {
  const d = $(target);
  d.replaceChildren();
  for (const [k, v, cls] of rows) {
    d.append(el("dt", k));
    d.append(el("dd", v, cls));
  }
}
function lbl(l) {
  const s = el(
    "span",
    {
      "public-confirmed": "Public confirmed",
      "local-simulation": "Local simulation",
      "injected-fault": "Injected fault",
      replayed: "Replayed",
      unverified: "Not verifiable",
    }[l] || l,
    "lbl",
  );
  s.dataset.l = l;
  return s;
}
function txLink(hash, chainId) {
  if (!hash) return el("span", "—");
  if (isTestnet() && EXPLORERS[chainId]) {
    const a = el("a", short(hash));
    a.href = `${EXPLORERS[chainId]}/tx/${hash}`;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  }
  return el("span", short(hash), "mono");
}
const baseNow = () =>
  state?.now?.base
    ? state.now.base + Math.floor((Date.now() - fetchedAt) / 1000)
    : null;

async function api(path, body) {
  const options =
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        };
  if (typeof AbortSignal !== "undefined" && AbortSignal.timeout)
    options.signal = AbortSignal.timeout(10000);
  const r = await fetch(path, options);
  const j = await r.json().catch(() => ({ error: "HTTP " + r.status }));
  if (!r.ok) throw Error(j.error || "HTTP " + r.status);
  return j;
}

async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    state = await api("/api/state");
    fetchedAt = Date.now();
    verified = !state.stale && !(state.errors && state.errors.length);
    if (isTestnet()) {
      state.position = null;
      if (wallet) {
        const account = wallet,
          epoch = walletEpoch;
        try {
          const info = await api(`/api/account/${account}`);
          if (wallet === account && walletEpoch === epoch) {
            state.position = info.position;
            state.balances = info.balances;
          }
        } catch {
          state.accountError =
            "Wallet balances could not be verified. Try again shortly.";
        }
      }
    }
  } catch (e) {
    verified = false;
    state = state ? { ...state, stale: true } : null;
    notify(
      "Control server unreachable: " +
        e.message +
        ". All states shown as not verified.",
      true,
    );
  }
  refreshing = false;
  render();
}

function render() {
  const env = !state || state.stale || !verified ? "unknown" : state.mode;
  const envEl = $("#env");
  envEl.dataset.env = env === "local" || env === "testnet" ? env : "unknown";
  envEl.textContent =
    env === "local"
      ? "LOCAL SIMULATION"
      : env === "testnet"
        ? "PUBLIC TESTNETS"
        : "STATE NOT VERIFIED";
  const note = $("#env-note");
  note.dataset.env = envEl.dataset.env;
  note.textContent =
    env === "local"
      ? "Local lab: real contracts on three local EVMs; the Reactive transport (Cron, callbacks) is SIMULATED and time is real. Nothing here is public evidence."
      : env === "testnet"
        ? "Public testnets: Unichain Sepolia → Reactive Lasna → Base Sepolia. Values are read from the contracts; each event links to its explorer."
        : "State cannot be verified right now. Nothing on this page should be read as a security guarantee.";
  if (!state || state.stale || !verified) {
    $("#lease-big").textContent = "Not verified";
    $("#lease-big").dataset.s = "unknown";
  }
  if (state?.rehearsal)
    note.textContent =
      "Local deployment rehearsal: simulated Reactive delivery. This dashboard is read-only; use the local lab for interactive operations. Nothing here is public evidence.";
  if (!state) {
    renderSummary();
    return;
  }
  const ttl = state.lease?.config?.ttl ?? 0;
  const dep = state.dependency;
  const now = baseNow();
  const lastObs = [...(state.events || [])]
    .reverse()
    .find((e) => e.type === "Observation");
  const staleData =
    lastObs &&
    Number(lastObs.args.observedAt) - Number(lastObs.args.sourceUpdatedAt) >=
      ttl;
  dl("#dep", [
    ["Value", dep ? price(dep.value) + " (test price)" : "unverified"],
    [
      "Data time",
      dep && now ? `${Math.max(0, now - dep.updatedAt)} s ago` : "—",
    ],
    [
      "Status",
      dep ? (dep.status === 1 ? "OK" : "INVALID") : "—",
      dep?.status === 2 ? "warnline" : "",
    ],
    [
      "Probe",
      state.probe
        ? `${state.probe.enabled ? "enabled" : "DISABLED"} · seq ${state.probe.seq}`
        : "—",
      state.probe && !state.probe.enabled ? "warnline" : "",
    ],
    [
      "Last observation",
      lastObs
        ? `probe ${Math.max(0, now - Number(lastObs.args.observedAt))} s ago · data ${Math.max(0, now - Number(lastObs.args.sourceUpdatedAt))} s old`
        : "none",
    ],
    [
      "Probe vs data",
      staleData ? "probe alive, data STALE" : "consistent",
      staleData ? "warnline" : "",
    ],
  ]);
  const co = state.coordinator;
  dl("#coord", [
    ["Cron ticks", co ? String(co.ticks) : "—"],
    [
      "Probe requests",
      co ? (co.probePaused ? "PAUSED" : `every ${co.probeEvery} tick(s)`) : "—",
      co?.probePaused ? "warnline" : "",
    ],
    [
      "Renewal forwarding",
      co ? (co.renewalPaused ? "STOPPED (fault lever)" : "running") : "—",
      co?.renewalPaused ? "warnline" : "",
    ],
    ["Last forwarded seq", co ? String(co.lastSeqForwarded) : "—"],
    [
      "Transport",
      state.mode === "local" ? "simulated (local)" : "Reactive Network",
    ],
  ]);
  const l = state.lease;
  if (l && verified && !state.stale) {
    const big = $("#lease-big");
    big.textContent = l.ok
      ? "OPEN"
      : l.reason === "recovering"
        ? `RECOVERING ${l.recovery.count}/${l.recovery.needed || l.config.recoveryK}`
        : (GATE[l.reason] || l.reason).toUpperCase();
    big.dataset.s = l.ok ? "ok" : l.reason === "recovering" ? "warn" : "bad";
    dl("#lease", [
      [
        "Source time",
        l.sourceUpdatedAt ? `${now - l.sourceUpdatedAt} s ago` : "—",
      ],
      ["Sequence", String(l.seq)],
      [
        "Config",
        `v${l.config.version} (lease v${l.configVersion}) · ttl ${l.config.ttl} s · K ${l.config.recoveryK} · spacing ${l.config.recoverySpacing} s`,
      ],
      [
        "Recovery",
        l.recovery.active
          ? `active: ${l.recovery.count}/${l.recovery.needed || l.config.recoveryK} distinct fresh observations`
          : "not needed",
      ],
    ]);
  }
  const gates = $("#gates");
  gates.replaceChildren(
    ...["naive", "freshness", "blackout"].map((g) => {
      let s = verified && !state.stale ? state.gates?.[g] : null;
      if (g === "blackout" && s?.ok && state.lease.expiresAt <= baseNow())
        s = { ...s, ok: false, reason: "expired" };
      const d = el("div", null, "gate");
      d.dataset.ok = String(Boolean(s?.ok) && verified);
      d.append(
        el(
          "strong",
          {
            naive: "Naive relay (no expiry)",
            freshness: "Freshness + valid status",
            blackout: "BLACKOUT lease",
          }[g],
        ),
        el(
          "span",
          s
            ? s.ok
              ? "authorizes borrowing"
              : "refuses: " + (GATE[s.reason] || s.reason)
            : "unverified",
        ),
        el("div", s?.ok ? "price " + price(s.value) : "", "sub"),
      );
      return d;
    }),
  );
  const pos = $("#position");
  pos.replaceChildren(
    ...Object.entries(state.position || {}).map(([k, p]) => {
      const d = el("div");
      d.append(
        el("strong", k),
        el(
          "div",
          `collateral ${tok(p?.collateral)} tCOL · debt ${tok(p?.debt)} tUSD`,
        ),
      );
      return d;
    }),
  );
  if (isTestnet() && !state.position)
    pos.append(
      el(
        "p",
        wallet
          ? state.accountError || "Reading your position…"
          : "Connect your wallet to view your position.",
        "sub",
      ),
    );
  $("#account-note").textContent = isTestnet()
    ? state.balances
      ? `Wallet balance: ${tok(state.balances.collateral)} tCOL · ${tok(state.balances.debt)} tUSD`
      : "Your wallet signs on Base Sepolia. Token approval may be requested before a deposit or repayment."
    : "Local demo account · real local contract transactions, simulated cross-chain delivery.";
  $("#wallet-row").hidden = !isTestnet();
  if (state.rehearsal) {
    $("#account-note").textContent =
      "Read-only deployment rehearsal. Interactive operations are available in the local lab.";
    document.querySelectorAll("[data-op]").forEach((button) => {
      button.disabled = true;
    });
  }
  renderLevers();
  renderEvents();
  if (!verified || state.stale) {
    for (const target of ["#dep", "#coord", "#lease"])
      dl(target, [["Current state", "Not verified"]]);
    pos.replaceChildren(
      el("p", "Position cannot be verified right now.", "sub"),
    );
  }
  tick();
  renderSummary();
}

function tick() {
  if (verified && Date.now() - fetchedAt > 15000) {
    verified = false;
    render();
    return;
  }
  const l = state?.lease;
  const c = $("#countdown");
  if (!l || !verified || state.stale || !l.expiresAt) {
    c.textContent = "—";
    return;
  }
  const left = l.expiresAt - baseNow();
  c.textContent =
    left > 0
      ? `Expires in ${left} s · Base block time`
      : `Expired ${-left} s ago`;
  if (left <= 0 && l.ok) {
    l.ok = false;
    l.reason = "expired";
    render();
  }
  $("#lease-ring").setAttribute(
    "stroke-dashoffset",
    String(320.45 * (1 - Math.max(0, Math.min(1, left / l.config.ttl)))),
  );
}

function renderLevers() {
  const box = $("#levers");
  const s = state;
  const signature = JSON.stringify([
    s?.levers,
    s?.flags,
    s?.probe?.enabled,
    s?.coordinator?.renewalPaused,
    s?.dependency?.status,
    s?.mode,
  ]);
  if (signature === leverSignature) return;
  leverSignature = signature;
  if (!s?.levers?.length) {
    box.replaceChildren(
      el(
        "p",
        isTestnet()
          ? "Demo controls are disabled on this public deployment."
          : "No levers available.",
        "sub",
      ),
    );
    return;
  }
  const def = [
    [
      "feeder",
      s.flags?.feeder !== false,
      "Stop dependency updates",
      "Resume dependency updates",
    ],
    [
      "probe",
      s.probe?.enabled !== false,
      "Disable probe (stop observations)",
      "Enable probe",
    ],
    [
      "renewal",
      !s.coordinator?.renewalPaused,
      "Stop Reactive renewal",
      "Resume Reactive renewal",
    ],
    [
      "status",
      s.dependency?.status !== 2,
      "Flag dependency INVALID",
      "Flag dependency valid",
    ],
    [
      "drop-callbacks",
      !s.flags?.dropCallbacks,
      "Drop callbacks",
      "Deliver callbacks again",
    ],
    [
      "delay-callbacks",
      !s.flags?.delayCallbacksMs,
      "Delay callbacks 60 s",
      "Stop delaying",
    ],
  ].filter(([k]) => s.levers.includes(k));
  const btns = def.map(([k, active, offText, onText]) => {
    const b = el("button", active ? offText : onText, "btn danger");
    b.type = "button";
    b.dataset.active = String(!active);
    b.addEventListener("click", () =>
      act(b, async () => {
        await api(`/api/inject/${k}`, {
          on:
            k === "drop-callbacks" || k === "delay-callbacks"
              ? active
              : !active,
        });
        notify(
          `${active ? offText : onText}: applied. Follow the protection state and evidence timeline.`,
        );
      }),
    );
    return b;
  });
  if (s.levers.includes("replay-old")) {
    const b = el("button", "Replay an old observation", "btn danger");
    b.type = "button";
    b.addEventListener("click", () =>
      act(b, async () => {
        const r = await api("/api/inject/replay-old", {});
        notify(
          `Replayed historical observation seq ${r.seq}: see the timeline (label "Replayed").`,
        );
      }),
    );
    btns.push(b);
  }
  if (s.levers.includes("config")) {
    const b = el(
      "button",
      `Change configuration (ttl +${isTestnet() ? 60 : 15} s)`,
      "btn danger",
    );
    b.type = "button";
    b.addEventListener("click", () =>
      act(b, () => api("/api/inject/config", {})),
    );
    btns.push(b);
  }
  box.replaceChildren(...btns);
}

function detail(e) {
  const a = e.args || {};
  switch (e.type) {
    case "DependencyUpdated":
      return `value ${price(a.value)} · status ${a.status === "1" || a.status === 1 ? "OK" : "INVALID"}`;
    case "Observation":
      return `seq ${a.seq} · data age ${Number(a.observedAt) - Number(a.sourceUpdatedAt)} s · status ${Number(a.status) === 1 ? "OK" : "INVALID"}`;
    case "ProbeRequested":
      return `tick ${a.tick}`;
    case "RenewalRequested":
      return `seq ${a.seq} → ${a.destinations} destination(s)`;
    case "ObservationDropped":
      return `seq ${a.seq} · ${Number(a.why) === 2 ? "renewal stopped" : "old/duplicate"}`;
    case "ObservationRejected":
    case "AppRejected":
      return `seq ${a.seq} · ${REJECT[a.reason] || a.reason}`;
    case "LeaseRenewed":
      return `seq ${a.seq} · expires +${Number(a.expiresAt) - Number(a.sourceUpdatedAt)} s after source time`;
    case "RecoveryStarted":
      return CAUSE[a.cause] || a.cause;
    case "RecoveryProgress":
      return `${a.count}/${a.needed}`;
    case "Reopened":
      return `seq ${a.seq}`;
    case "Closed":
      return CAUSE[a.cause] || a.cause;
    case "Borrowed":
      return `${tok(a.amount)} tUSD at ${price(a.price)}`;
    case "Repaid":
      return `${tok(a.amount)} tUSD`;
    case "Deposited":
    case "Withdrawn":
      return `${tok(a.amount)} tCOL`;
    case "FaultInjection":
      return `${a.lever}: ${a.active ? "on" : "off"}`;
    default:
      return "";
  }
}

function renderEvents() {
  const filter = $("#event-filter").value || "all";
  const rows = [
    ...(state.events || []),
    ...(state.faults || []).map((f) => ({
      time: f.time,
      type: "Demo lever: " + f.lever,
      chainId: null,
      label: f.label === "replayed" ? "replayed" : "injected-fault",
      argsText: JSON.stringify(f.detail),
    })),
  ]
    .sort((a, b) => b.time - a.time)
    .filter(
      (e) =>
        filter === "all" ||
        (filter === "financial" &&
          ["Borrowed", "Repaid", "Deposited", "Withdrawn"].includes(e.type)) ||
        (filter === "safety" &&
          /Lease|Recovery|Reopened|Closed|Rejected/.test(e.type)) ||
        (filter === "faults" &&
          ["injected-fault", "replayed"].includes(e.label)),
    )
    .slice(0, 150);
  $("#event-count").textContent = `${rows.length} recent events · newest first`;
  $("#events").replaceChildren(
    ...rows.map((e) => {
      const tr = el("tr");
      const label = ["TickIgnored"].includes(e.type) ? null : e.label;
      const lab = el("td");
      lab.append(
        lbl(
          e.type === "FaultInjection"
            ? "injected-fault"
            : label || "local-simulation",
        ),
      );
      const tx = el("td");
      tx.append(txLink(e.tx, e.chainId));
      tr.append(
        el("td", new Date(e.time * 1000).toLocaleTimeString("en-GB")),
        el("td", CHAINS[e.chainId] || "demo"),
        el("td", e.type),
        el("td", e.argsText || detail(e)),
        lab,
        tx,
      );
      return tr;
    }),
  );
  if (!rows.length) {
    const row = el("tr"),
      cell = el(
        "td",
        "No matching events yet. Activity will appear here as it happens.",
      );
    cell.setAttribute("colspan", "6");
    row.append(cell);
    $("#events").append(row);
  }
}

async function act(btn, fn) {
  if (busy) return;
  busy = true;
  btn?.setAttribute("aria-busy", "true");
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try {
    await fn();
  } catch (e) {
    notify(e.message, true);
  } finally {
    busy = false;
    btn?.removeAttribute("aria-busy");
    document.querySelectorAll("button").forEach((b) => (b.disabled = false));
    await refresh();
  }
}

function showResult(r, op, pool) {
  const box = $("#op-result");
  box.replaceChildren();
  if (r.status === "confirmed") {
    box.append(
      el("span", `${op} confirmed on the ${pool} pool `, "ok"),
      lbl(r.label),
      document.createTextNode(" "),
      txLink(r.tx, 84532),
    );
  } else {
    const d = r.decoded;
    const why =
      d?.name === "Refused"
        ? `no valid authorization (${REASON_CODES[Number(d.args[1])] || d.args[1]})`
        : d?.name === "Undercollateralised"
          ? "not enough collateral for this amount"
          : r.error || "refused by the contract";
    box.append(
      el("span", `${op} refused on the ${pool} pool: ${why} `, "bad"),
      lbl(r.label || "local-simulation"),
    );
    if (r.explainedBy)
      box.append(el("span", ` (reason from ${r.explainedBy})`, "sub"));
  }
}

$("#op-form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const op = ev.submitter?.dataset.op;
  const pool = $("#pool").value;
  const amount = $("#amount").value.trim();
  $("#op-result").replaceChildren();
  act(ev.submitter, async () => {
    if (state?.rehearsal)
      throw Error(
        "This deployment rehearsal is read-only. Use the local lab for interactive operations.",
      );
    toWei(amount);
    if (isTestnet()) return walletOp(op, pool, amount);
    showResult(await api(`/api/user/${op}`, { pool, amount }), op, pool);
  });
});

// ---- testnet: browser wallet (EIP-1193). Exact-amount approvals, with a confirmed receipt before the pool call.
function toWei(s) {
  if (!/^\d+(\.\d{1,18})?$/.test(String(s)) || String(s).length > 100)
    throw Error("Enter a positive amount with at most 18 decimal places.");
  const [i, f = ""] = String(s).split(".");
  const value = BigInt(i) * 10n ** 18n + BigInt(f.padEnd(18, "0"));
  if (value <= 0n || value >= 2n ** 256n)
    throw Error(
      "Amount must be greater than zero and fit within the token limit.",
    );
  return value;
}
const word = (v) => BigInt(v).toString(16).padStart(64, "0");
const addressWord = (v) => v.slice(2).toLowerCase().padStart(64, "0");
function changeWallet(accounts) {
  walletEpoch++;
  wallet = accounts?.[0] || null;
  if (state && isTestnet()) {
    state.position = null;
    state.balances = null;
  }
  $("#wallet").textContent = wallet
    ? "Connected " + short(wallet)
    : "Base Sepolia required";
  $("#connect").textContent = wallet ? "Change / reconnect" : "Connect wallet";
  if (state) render();
}
$("#connect").addEventListener("click", async () => {
  if (!window.ethereum)
    return notify(
      "No browser wallet found. Open this page in a browser with an Ethereum wallet extension.",
      true,
    );
  try {
    changeWallet(
      await window.ethereum.request({ method: "eth_requestAccounts" }),
    );
    await refresh();
  } catch (e) {
    notify(
      e.code === 4001 ? "Wallet connection refused by the user." : e.message,
      true,
    );
  }
});
if (window.ethereum?.on) {
  window.ethereum.on("accountsChanged", (accounts) => {
    changeWallet(accounts);
    refresh();
  });
  window.ethereum.on("chainChanged", () => {
    walletEpoch++;
    if (state) {
      state.position = null;
      state.balances = null;
    }
    notify("Wallet network changed. Operations require Base Sepolia.");
    refresh();
  });
  window.ethereum.on("disconnect", () => {
    changeWallet([]);
    notify("Wallet disconnected.", true);
  });
}
async function walletOp(op, pool, amount) {
  if (!wallet) throw Error("Connect a wallet first.");
  if (!["deposit", "borrow", "repay", "withdraw"].includes(op))
    throw Error("Choose an operation.");
  const value = toWei(amount);
  const chain = await window.ethereum.request({ method: "eth_chainId" });
  if (parseInt(chain, 16) !== 84532) {
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0x14a34" }],
      });
    } catch {
      throw Error("Wrong network: switch the wallet to Base Sepolia (84532).");
    }
  }
  const account = wallet,
    epoch = walletEpoch;
  const sel = state.selectors?.[op],
    to = state.contracts?.pools?.[pool];
  if (!sel || !to) throw Error("Contract data unavailable.");
  const sameWallet = async () => {
    const accounts = await window.ethereum.request({ method: "eth_accounts" });
    const network = await window.ethereum.request({ method: "eth_chainId" });
    if (
      epoch !== walletEpoch ||
      wallet !== account ||
      accounts[0]?.toLowerCase() !== account.toLowerCase() ||
      parseInt(network, 16) !== 84532
    )
      throw Error(
        "Wallet account or network changed. Review your position and submit again.",
      );
  };
  const send = async (target, data, title) => {
    await sameWallet();
    const hash = await window.ethereum.request({
      method: "eth_sendTransaction",
      params: [{ from: account, to: target, data }],
    });
    notify(`${title} sent (${short(hash)}). Waiting for confirmation…`);
    for (let i = 0; i < 90; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        await sameWallet();
      } catch {
        throw Error(
          `${title} was submitted (${hash}), but the wallet account or network changed. Check the original transaction before retrying; its outcome is unknown.`,
        );
      }
      const receipt = await window.ethereum.request({
        method: "eth_getTransactionReceipt",
        params: [hash],
      });
      if (receipt) {
        if (BigInt(receipt.status) !== 1n)
          throw Error(
            `${title}: transaction mined but reverted. No successful operation was confirmed.`,
          );
        return hash;
      }
    }
    throw Error(
      `${title}: no receipt after 3 minutes. Transaction state is unknown. Check your wallet before retrying (${hash}).`,
    );
  };
  try {
    await sameWallet();
    if (op === "deposit" || op === "repay") {
      const token = state.contracts?.[op === "deposit" ? "collateral" : "debt"];
      if (!token)
        throw Error(
          "Token contract data unavailable. Refresh before trying again.",
        );
      const allowance = BigInt(
        await window.ethereum.request({
          method: "eth_call",
          params: [
            {
              to: token,
              data: "0xdd62ed3e" + addressWord(account) + addressWord(to),
            },
            "latest",
          ],
        }),
      );
      if (allowance < value) {
        notify(
          `Token approval required for ${amount}. Confirm the approval, then the ${op} in your wallet.`,
        );
        if (allowance > 0n)
          await send(
            token,
            "0x095ea7b3" + addressWord(to) + word(0),
            "Reset token approval",
          );
        await send(
          token,
          "0x095ea7b3" + addressWord(to) + word(value),
          "Token approval",
        );
      }
    }
    const hash = await send(to, sel + word(value), op);
    showResult(
      { status: "confirmed", label: "public-confirmed", tx: hash },
      op,
      pool,
    );
  } catch (e) {
    if (e.code === 4001)
      throw Error(
        "Signature refused in the wallet. No further operation was sent; any earlier confirmed approval remains valid.",
      );
    throw e;
  }
}

function renderSummary() {
  const l = state?.lease,
    good = verified && !state?.stale && l;
  const needed = l?.recovery?.active
    ? l.recovery.needed || l.config.recoveryK
    : l?.config?.recoveryK;
  $("#verification-label").textContent = good
    ? "VERIFIED READ"
    : "NOT VERIFIED";
  $("#status-description").textContent = !good
    ? "Current contract state cannot be verified. Do not rely on the last known authorization."
    : l.ok
      ? "Fresh evidence permits new borrowing. The contract enforces the boundary."
      : l.recovery.active
        ? "Waiting for distinct, fresh observations before allowing new risk."
        : "New borrowing is paused. You can still repay your debt.";
  $("#recovery-summary").textContent = good
    ? `Recovery: ${l.recovery.active ? l.recovery.count + "/" : ""}${needed} observations`
    : "Recovery state unknown";
  $("#metric-price").textContent =
    good && state.dependency ? "$" + price(state.dependency.value) : "—";
  $("#metric-age").textContent =
    good && state.dependency
      ? `${Math.max(0, baseNow() - state.dependency.updatedAt)} s since source update`
      : "Source state not verified";
  $("#metric-ttl").textContent = good ? `${l.config.ttl} s` : "—";
  $("#metric-recovery").textContent = good
    ? `${needed} observation${needed === 1 ? "" : "s"}`
    : "—";
  $("#metric-spacing").textContent = good
    ? `At least ${l.config.recoverySpacing} s apart`
    : "Recovery policy not verified";
  $("#source-signal").textContent = !good
    ? "Not verified"
    : !state.probe?.enabled
      ? "Probe stopped"
      : state.dependency?.status !== 1
        ? "Invalid data"
        : "Observing";
  $("#renewal-signal").textContent = !good
    ? "Not verified"
    : state.coordinator?.renewalPaused
      ? "Renewal stopped"
      : state.flags?.dropCallbacks
        ? "Delivery stopped"
        : state.flags?.delayCallbacksMs
          ? "Delivery delayed"
          : "Renewing";
  $("#destination-signal").textContent = !good
    ? "Not verified"
    : l.ok
      ? "Authorized"
      : "Risk paused";
}
$("#event-filter").addEventListener("change", () => {
  if (state) renderEvents();
});
document.querySelectorAll(".nav-link").forEach((link) =>
  link.addEventListener("click", () => {
    document
      .querySelectorAll(".nav-link")
      .forEach((item) => item.classList.toggle("active", item === link));
    $(".breadcrumb strong").textContent = link.textContent
      .trim()
      .replace(/^[^A-Za-z]+/, "");
  }),
);
setInterval(tick, 1000);
setInterval(() => {
  if (!busy) refresh();
}, 2000);
refresh();
