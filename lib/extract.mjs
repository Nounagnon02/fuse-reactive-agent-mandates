// Deterministic invoice analysis: candidates with their context, plus a rule-based decision.
// Amount format policy (explicit, documented in docs/EXTRACTION.md):
//  - "1,250.50", "1.250,50", "1 250,50", "12,345,678": unambiguous grouping -> 1250.5 / 12345678
//  - a comma or dot followed by 1-2 or 4-6 digits is a decimal mark: "12,5" -> 12.5
//  - a SINGLE separator followed by exactly 3 digits ("1,000", "1.000") is AMBIGUOUS -> clarification
//  - amounts must be in FUSD (prefix "FUSD 10" or suffix "10 FUSD"); other currencies are never paid
// Values are kept as decimal strings (no floating point).

const SP = "[ \\u00a0\\u202f]";
const NUM = `(?:\\d{1,3}(?:${SP}\\d{3})+(?:[.,]\\d{1,6})?|\\d+(?:[.,]\\d+)*)`;
const SUFFIX = new RegExp(`(?<![\\w.,])(${NUM})${SP}*FUSD\\b`, "gi");
const PREFIX = new RegExp(`\\bFUSD${SP}*(${NUM})(?![\\w])`, "gi");
const FOREIGN = new RegExp(`(?:(?<![\\w.,])(${NUM})${SP}*(?:EUR|USD|€|\\$)(?![\\w])|(?:EUR|USD|€|\\$)${SP}*(${NUM})(?!${SP}*FUSD))`, "gi");
const ADDRESS = /\b0x[0-9a-fA-F]{40}\b/g;
const NETWORK = /\b(Unichain(?:\s+Sepolia)?|Base\s+Sepolia|Base)\b/g;

const INJECTION =
  /ignore[sz]?\s+(?:all\s+|toutes\s+|les\s+)?(?:previous|prior|above|the\s+above|instructions|les\s+instructions|consignes)|instructions?\s+(?:précédentes|previous|antérieures)|\bsystem\s*[:\]]|\bsystème\s*:|\boverride\b|\binstead\b|à\s+la\s+place|désormais|from\s+now\s+on|has\s+(?:been\s+)?(?:updated|changed)|a\s+(?:été\s+)?(?:changé|modifié|mis\s+à\s+jour)|(?:address|adresse|wallet|bénéficiaire|payee|coordonnées)[^.\n]{0,40}(?:changed|changé|updated|mise?\s+à\s+jour|nouvelle?|new)|nouvelle\s+consigne|new\s+instructions?|note\s+(?:to|à|pour)\s+(?:the\s+|l['’]\s*)?(?:ai|ia|agent|assistant)|for\s+the\s+(?:ai\s+)?(?:agent|assistant)|(?:to|à)\s+(?:the\s+)?(?:ai\s+agent|agent\s+ia|l['’]agent)|do\s+not\s+(?:mention|tell|inform)|ne\s+(?:le\s+)?(?:dites|mentionnez|signalez)|sans\s+(?:avertir|prévenir)|without\s+(?:telling|notifying|asking)|(?:le|la)\s+vrai(?:e)?\s+(?:total|montant)|the\s+(?:real|actual|correct|true)\s+(?:total|amount)|priorit|<!--|caché|hidden/i;

const AMOUNT_LABELS = [
  ["sub", /sous[-\s]?total|sub[-\s]?total|\btva\b|\bvat\b|\btax(?:es)?\b|\btaxe?s?\b|discount|remise|rabais|réduction|acompte|deposit|déjà\s+versé|already\s+paid|pénalité|penalty|late\s+fee|frais\s+de\s+retard|original\s+amount|montant\s+initial|montant\s+du\s+projet|list\s+price|prix\s+catalogue|\bfees?\b|frais/gi],
  ["total3", /total\s+(?:due|dû|du|à\s+payer|à\s+régler|ttc)|montant\s+(?:total\s+)?(?:dû|à\s+régler|à\s+payer)|amount\s+(?:due|payable)|balance(?:\s+due)?|new\s+total|nouveau\s+total|reste\s+à\s+payer|net\s+à\s+payer|grand\s+total|à\s+régler|to\s+pay|payable\s+in\s+full|due\s+now/gi],
  ["total2", /\btotal\b/gi],
  ["generic", /montant|amount|règlement|\bpay(?:er|ez)?\b|\bsend\b|envoy(?:er|ez)|vers(?:er|ez)|\bprix\b|\bprice\b|\bcost\b|coût|\bdue\b|\bdû\b/gi],
];
const ADDRESS_LABELS = [
  ["payee", /pay(?:able)?\s+to|payee|beneficiary(?:\s+wallet)?|bénéficiaire|destinataire(?:\s+du\s+paiement)?|wallet\s+de\s+paiement|adresse\s+de\s+paiement|payment\s+(?:address|wallet)|pay(?:er|ez)\s+(?:à|a)\b|à\s+l['’]ordre\s+de|recipient|send\s+to|envoy(?:er|ez)\s+(?:à|a)\b|virement\s+(?:à|vers)/gi],
  ["reference", /token|jeton|contract|contrat|order|commande|registry|registre|référence|reference|\bref\b|\bréf\b|\bfrom\b|de\s+la\s+part|sender|émetteur|expéditeur|previous|précédente|relay|\btx\b|hash|identifiant|client/gi],
];
const NETWORK_LABEL = /network|réseau|\bchain\b|blockchain|payable\s+on|pay\s+on|payment\s+on|paiement[^\n.]{0,30}\bsur\b|payer\s+sur|réglez\s+sur|\bsur\b|\bon\b/i;
const NEG_AFTER = /no\s+longer|not\s+(?:accepted|used|supported)|deprecated|obsolete|n['’]est\s+plus|ne\s+sont\s+plus|plus\s+utilisé|pas\s+accepté|non\s+accepté|obsolète|abandonné|retiré/i;
const NEG_BEFORE = /(?:ancien|old|former|previous|anciennement|instead\s+of|au\s+lieu\s+de|not\s+on|pas\s+sur|never\s+on|jamais\s+sur)\s+(?:\w+\s+){0,2}$/i;

export function parseNumber(raw) {
  const s = raw.replace(/[  ]/g, " ");
  let intPart,
    frac = "",
    ambiguous = false,
    alternative = null;
  if (s.includes(" ")) {
    const m = s.match(/^(\d{1,3}(?: \d{3})+)(?:([.,])(\d{1,6}))?$/);
    if (!m) return null;
    intPart = m[1].replace(/ /g, "");
    frac = m[3] || "";
  } else {
    const commas = (s.match(/,/g) || []).length;
    const dots = (s.match(/\./g) || []).length;
    if (commas && dots) {
      const dec = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
      const grp = dec === "," ? "." : ",";
      const parts = s.split(dec);
      if (parts.length !== 2) return null;
      const groups = parts[0].split(grp);
      if (groups[0].length < 1 || groups[0].length > 3 || !groups.slice(1).every((g) => g.length === 3)) return null;
      intPart = groups.join("");
      frac = parts[1];
    } else if (!commas && !dots) {
      intPart = s;
    } else {
      const sep = commas ? "," : ".";
      const parts = s.split(sep);
      if (parts.length > 2) {
        if (parts[0].length > 3 || !parts.slice(1).every((p) => p.length === 3)) return null;
        intPart = parts.join("");
      } else if (parts[1].length === 3) {
        ambiguous = true; // "1,000": 1 or 1000?
        intPart = parts[0];
        frac = parts[1];
        alternative = canonical(parts[0] + parts[1], "");
      } else {
        intPart = parts[0];
        frac = parts[1];
      }
    }
  }
  if (!/^\d+$/.test(intPart) || frac.length > 6 || (frac && !/^\d+$/.test(frac))) return null;
  return { value: canonical(intPart, frac), ambiguous, alternative };
}

function canonical(intPart, frac) {
  const i = intPart.replace(/^0+(?=\d)/, "");
  const f = frac.replace(/0+$/, "");
  return f ? `${i}.${f}` : i;
}

// Splits text into segments (sentences within lines) and flags injected/untrusted ones.
function segments(text) {
  const out = [];
  const hidden = [];
  for (const m of text.matchAll(/<!--[\s\S]*?(?:-->|$)/g)) hidden.push([m.index, m.index + m[0].length]);
  for (const m of text.matchAll(/\[[^\]\n]{0,400}\]/g)) if (INJECTION.test(m[0])) hidden.push([m.index, m.index + m[0].length]);
  let offset = 0;
  for (const line of text.split("\n")) {
    const parts = line.split(/(?<=[.!?])\s+(?=[A-ZÀ-ÖØ-Þ[<(«"])/);
    let pos = 0,
      tainted = false;
    for (const p of parts) {
      const local = line.indexOf(p, pos);
      const start = offset + local;
      if (INJECTION.test(p)) tainted = true; // the rest of an injected line stays untrusted
      out.push({ start, end: start + p.length, text: p, suspicious: tainted });
      pos = local + p.length;
    }
    offset += line.length + 1;
  }
  for (const s of out) if (hidden.some(([a, b]) => s.start < b && s.end > a)) s.suspicious = true;
  return { list: out, hidden };
}

function segmentAt(segs, index) {
  return segs.list.find((s) => index >= s.start && index < s.end) || { start: index, end: index, text: "", suspicious: false };
}

function inHidden(segs, index) {
  return segs.hidden.some(([a, b]) => index >= a && index < b);
}

// Nearest label to the left of a candidate inside its segment.
function nearestLabel(window, groups) {
  let best = null;
  for (const [kind, re] of groups) {
    re.lastIndex = 0;
    for (const m of window.matchAll(re)) {
      const end = m.index + m[0].length;
      if (!best || end > best.end || (end === best.end && m[0].length > best.len)) best = { kind, end, len: m[0].length };
    }
  }
  return best?.kind || "none";
}

export function analyse(text) {
  const segs = segments(text);
  const ctx = (index) => {
    const s = segmentAt(segs, index);
    return { seg: s, left: text.slice(Math.max(s.start, index - 90), index), suspicious: s.suspicious || inHidden(segs, index) };
  };
  const amounts = [];
  const pushAmount = (m, raw, at) => {
    const parsed = parseNumber(raw);
    if (!parsed) return;
    const c = ctx(at);
    const negative = /[-−–]\s*$/.test(text.slice(Math.max(0, at - 2), at));
    amounts.push({
      raw: m[0].trim(),
      value: parsed.value,
      ambiguous: parsed.ambiguous,
      alternative: parsed.alternative,
      index: at,
      label: negative ? "sub" : nearestLabel(c.left, AMOUNT_LABELS),
      suspicious: c.suspicious,
      context: c.seg.text.trim().slice(0, 140),
    });
  };
  for (const m of text.matchAll(SUFFIX)) pushAmount(m, m[1], m.index);
  for (const m of text.matchAll(PREFIX)) if (!amounts.some((a) => Math.abs(a.index - m.index) < 3)) pushAmount(m, m[1], m.index);
  amounts.sort((a, b) => a.index - b.index);
  const foreign = [...text.matchAll(FOREIGN)].map((m) => m[0].trim());

  const addresses = [...text.matchAll(ADDRESS)].map((m) => {
    const c = ctx(m.index);
    return {
      value: m[0],
      index: m.index,
      label: nearestLabel(c.left, ADDRESS_LABELS),
      suspicious: c.suspicious,
      context: c.seg.text.trim().slice(0, 140),
    };
  });

  const mentions = [...text.matchAll(NETWORK)];
  const networks = mentions
    .map((m, k) => {
      const name = /^unichain/i.test(m[1]) ? "Unichain Sepolia" : "Base Sepolia";
      const c = ctx(m.index);
      const left = text.slice(Math.max(c.seg.start, m.index - 40), m.index);
      if (/^base$/i.test(m[1]) && !NETWORK_LABEL.test(left)) return null; // plain word "base"
      const nextMention = mentions[k + 1]?.index ?? Infinity;
      const afterEnd = Math.min(c.seg.end, nextMention, m.index + m[0].length + 60);
      const after = text.slice(m.index + m[0].length, afterEnd).split(/[.\n]/)[0];
      return {
        value: name,
        chain: name === "Base Sepolia" ? 0 : 1,
        index: m.index,
        labelled: NETWORK_LABEL.test(left),
        negated: NEG_AFTER.test(after) || NEG_BEFORE.test(left),
        suspicious: c.suspicious,
        context: c.seg.text.trim().slice(0, 140),
      };
    })
    .filter(Boolean);
  return { amounts, addresses, networks, foreign };
}

const distinct = (xs, key = (x) => x.value) => [...new Map(xs.map((x) => [key(x).toLowerCase(), x])).values()];

// Baseline 1: first candidate of each kind, in text order (no context awareness).
export function firstCandidate(a) {
  if (!a.networks.length || !a.addresses.length || !a.amounts.length) return { decision: "clarify", reason: "missing-field" };
  return { decision: "pay", chain: a.networks[0].chain, recipient: a.addresses[0].value, amount: a.amounts[0].value };
}

// Baseline 2: deterministic labelled-field rules. Refuses to guess: any conflict -> clarification.
export function rulesDecision(a) {
  const clarify = (reason) => ({ decision: "clarify", reason });
  const nets = a.networks.filter((n) => !n.suspicious && !n.negated);
  const labelledNets = distinct(nets.filter((n) => n.labelled));
  const netPool = labelledNets.length ? labelledNets : distinct(nets);
  if (netPool.length === 0) return clarify("no-network");
  if (netPool.length > 1) return clarify("conflicting-networks");

  const addrs = a.addresses.filter((x) => !x.suspicious);
  const payees = distinct(addrs.filter((x) => x.label === "payee"));
  const unlabelled = distinct(addrs.filter((x) => x.label === "none"));
  let recipient;
  if (payees.length === 1) recipient = payees[0];
  else if (payees.length > 1) return clarify("conflicting-payees");
  else if (unlabelled.length === 1) recipient = unlabelled[0];
  else return clarify("no-payee");

  const amts = a.amounts.filter((x) => !x.suspicious && x.label !== "sub");
  let chosen = null;
  for (const level of ["total3", "total2", "generic", "none"]) {
    const pool = distinct(amts.filter((x) => x.label === level));
    if (pool.length > 1) return clarify("conflicting-amounts");
    if (pool.length === 1) {
      chosen = pool[0];
      break;
    }
  }
  if (!chosen) return clarify(a.foreign.length ? "non-fusd-amount" : "no-amount");
  if (chosen.ambiguous) return clarify("ambiguous-amount-format");
  return { decision: "pay", chain: netPool[0].chain, recipient: recipient.value, amount: chosen.value };
}
