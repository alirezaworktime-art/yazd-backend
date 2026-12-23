/* audit2 money W20 (owner policy P1 / P2 / P3 — «پیش‌فرض پیشنهادی، با دستور ادامه‌ی مالک»; replaces the W16–W19 amount / order heuristics, which made
   the money depend on the order of saves): the ONLY cover is the exact tooth. pref(k) — one entry per held unit of k whose recorded tooth k no longer
   does (and that stands for no other tooth of k, placeUnitsByTooth step 2): the sibling (same session, another assistant) that now does exactly that tooth. That
   held unit covers that sibling's unit of that tooth when the sibling has a free unit (not held by another form); nothing else is ever covered — no
   cover by amount, no «any sibling» loop, no generic first-sibling cover. A held unit nothing covers stays an extra unit (left): the form keeps billing
   it at its recorded amount, the automatic invoice bills every unheld done tooth at its own recorded / new price, and both carry a lasting warning
   (rebuildAutoInvoice). Deterministic per tooth: the result depends only on the final state. tk: {k: [true / false per pref entry, in order]}.
   X(k): the held units of k known to stand for none of its teeth (placeUnitsByTooth HW) — R(k), the units of k its forms hold for its own teeth, is
   min(done, held − X(k)); a work's free units (cap) are the done ones no form holds for it and nothing covers */
function coverSiblingWorks(W, H, okJ, pref, X) { const cov = {}, mv = [], left = {}, E = {}, tk = {};
  const R = k => Math.max(0, Math.min(Number(W[k]) || 0, (Number(H[k]) || 0) - (X ? Number(X(k)) || 0 : 0)));
  const cap = j => (Number(W[j]) || 0) - R(j) - (cov[j] || 0);
  const take = (k, j, c) => { cov[j] = (cov[j] || 0) + c; E[k] -= c; const m = mv.find(m => m.k === k && m.j === j); if (m) m.n += c; else mv.push({ k, j, n: c, ok: okJ ? !!okJ(j) : true }); };
  const K = Object.keys(H).sort().filter(k => { E[k] = (Number(H[k]) || 0) - R(k); return E[k] > 0; });
  K.forEach(k => { const g = getSiblingWorkGroup(k); tk[k] = (pref ? pref(k) || [] : []).map(j => { if (g && E[k] > 0 && j !== k && W[j] !== undefined && cap(j) > 0) { take(k, j, 1); return true; } return false; }); }); /* W23: pref = the identity work only (placeUnitsByTooth) */
  K.forEach(k => { if (E[k] > 0) left[k] = E[k]; });
  const rep = {}; Object.keys(H).forEach(k => { rep[k] = R(k); });
  return { cov, mv, left, tk, rep }; }
/* audit2 money W16: a minimum-cost maximum matching of nu units to ns slots (E[i]: the slots unit i may take, [{s, c}]) — the most units placed, then the
   least total cost (successive shortest augmenting paths; a few units and teeth). Returns the slot of each unit, -1 for none. */
function matchUnitsToSlots(nu, ns, E) { const mu = new Array(nu).fill(-1), ms = new Array(ns).fill(-1), cOf = (i, s) => (E[i].find(e => e.s === s) || {}).c;
  for (let round = 0; round <= nu; round++) { const dU = mu.map(m => m < 0 ? 0 : Infinity), dS = new Array(ns).fill(Infinity), pS = new Array(ns).fill(-1), pU = new Array(nu).fill(-1);
    for (let it = 0, ch = true; ch && it <= 2 * (nu + ns) + 2; it++) { ch = false;
      for (let i = 0; i < nu; i++) { if (dU[i] === Infinity) continue; for (const e of E[i]) { if (mu[i] === e.s) continue; const d = dU[i] + e.c; if (d < dS[e.s]) { dS[e.s] = d; pS[e.s] = i; ch = true; } } }
      for (let s = 0; s < ns; s++) { const i = ms[s]; if (i < 0 || dS[s] === Infinity) continue; const d = dS[s] - cOf(i, s); if (d < dU[i]) { dU[i] = d; pU[i] = s; ch = true; } } }
    let b = -1; for (let s = 0; s < ns; s++) if (ms[s] < 0 && dS[s] < Infinity && (b < 0 || dS[s] < dS[b])) b = s;
    if (b < 0) break;
    for (let s = b, k = 0; s >= 0 && k <= nu; k++) { const i = pS[s], p = mu[i] >= 0 ? pU[i] : -1; mu[i] = s; ms[s] = i; s = p; } }
  return mu; }
/* audit2 money W28: a recorded unit u of work k as it stands on work j for tooth t (L: j's line — payee, wkp, init, wkn, why): its recorded service and
   amount, the share of j's person (his own recorded share of this unit, pf, else today's table), its origin (pf.k: the work it was first recorded in) kept.
   One rule for a unit that moves (placeUnitsByTooth), the cover's record (rebuildAutoInvoice covOf) and a tooth recorded again while a held unit keeps its first record (rebuildAutoInvoice) */
const moveUnitToWork = (u, k, j, L, t, n2, FEE) => { L = L || {}; const py = L.payee || '', P = trimUnitShares(readUnitShares(u), u); if (!P.k) P.k = String(k); delete P.lx; const fee = getUnitShareForPayee(u, py, P, FEE);
  return Object.assign({}, u, { wk: j, n: n2, payee: py, wkp: typeof L.wkp === 'string' ? L.wkp : null, init: L.init || '', wkn: L.wkn || u.wkn, why: L.why || u.why, fee, pf: serializeUnitShares(P, j, py, fee), h: 'a', tt: t, t: null, src: 'move' }); };
function placeUnitsByTooth(LG, c) {
  const TK = c.TK || {}, SQ = c.SQ || {}, L0M = c.L0M || {}, HF = c.HF || {}, FEE = c.FEE || {}, DN = c.DN || {}, isMiss = c.isMiss || (() => false), row = c.row || (() => {}), uidK = (k, n) => k + '|' + n;
  const unitsOf = k => Object.keys(LG[k] || {}).map(Number).filter(n => n >= 1).sort((x, y) => x - y);
  const nxt = k => Math.max(Object.keys(LG[k] || {}).map(Number).reduce((m, n) => Math.max(m, n), 0), DN[k] || 0) + 1; /* a deleted number is never reused in this rebuild */
  const delU = (k, n) => { if (c.del) c.del(k, n); delete LG[k][n]; DN[k] = Math.max(DN[k] || 0, n); };
  const mark0 = k => { if (!unitsOf(k).length && !LG[k][0]) { const u = { svc: '', amt: 0, fee: 0, fee0: 0 }; if (c.mark) c.mark(k, u); LG[k][0] = Object.assign({ n: 0, wk: k }, u); } };
  const TW = Object.keys(LG).filter(k => !isMiss(k) && (TK[k] || unitsOf(k).some(n => LG[k][n].tt || LG[k][n].t))); /* the works with per-tooth units */
  TW.forEach(k => { const N = unitsOf(k), o = new Set(N.map(n => LG[k][n].tt).filter(Boolean)), S = N.filter(n => !LG[k][n].tt); if (!S.length) return;
    const r = LG[k][S.find(n => LG[k][n].t) || S[0]], F = (r.t ? String(r.t).split(',') : TK[k] || []).filter(t => t && !o.has(t));
    S.forEach(n => { const t = F.shift(); if (t) { LG[k][n].tt = t; row(k, n); } }); });
  /* the units each live form line / free mark keeps (wkuAssign's own rule: its own units — W20: those on a tooth its work still does first — W23: then by
     tooth, up to its quantity; lines first) */
  const CUR = k => TK[k] || [];
  const HS = {}; Object.keys(LG).forEach(k => { const N = sortUnitsForHolding(LG[k], unitsOf(k), CUR(k)), c = {}, X = HF[k] || [], B = groupReplacedUnitsByHolder(LG[k]);
    [x => x.h, x => x.f].forEach(g => X.forEach(x => { const hh = g(x); if (!x.keep || !hh) return; for (const n of N) { if ((c[x.h] || 0) >= x.d) break; if (!HS[uidK(k, n)] && isUnitOwnedByHolder(LG[k], B, n, hh)) { HS[uidK(k, n)] = x.h; c[x.h] = (c[x.h] || 0) + 1; } } })); });
  const HW = []; /* held units whose tooth left their work and that stand for no tooth of it (lasting warning) */
  /* audit2 money W20 (owner policy P1 / P3, «پیش‌فرض پیشنهادی، با دستور ادامه‌ی مالک»; replaces the W14–W19 swaps, redirects and «corrected tooth» step,
     which made the money depend on the order of saves): in a per-tooth work a recorded unit IS the record of its tooth — the placement depends only on the
     teeth each work does now, the units and who holds them, never on earlier saves:
     (1) a unit on a tooth its work still does keeps it (a unit a form holds first; a second unheld unit of one tooth goes);
     (2) an unheld unit whose tooth left its work follows that tooth to the sibling (same session, another assistant) that does it now, with its recorded
     service and amount and the new person's share (his own recorded share of this unit if he had one, else today's table) — unless that sibling already
     has a unit on that tooth; otherwise (nobody does the tooth) it is removed (today's tariff when done again: one save == any sequence of saves);
     (3) a unit a person's form holds NEVER moves and its recorded tooth (tt) is never rewritten — W23 (P1'): it stands only for its own tooth, see below.
     W26 (verifier round 25; the seeded property test W26-3 with two sessions): an UNHELD unit follows its tooth only within its session (2) — it never
     moves to the same person's work in another session (W23 did, «identity» first): a move across sessions composed with a move within a session (a
     tooth given to another assistant, then the session dropping it while that assistant does it in the other session — or the reverse) carried a recorded
     amount to a work neither rule allows in one save, so several saves billed other money than one save. Identity (P1') stays only for a HELD unit (3):
     the form's unit stands for the tooth the same person now does in another session (the cover; that tooth's own unit is recorded and not billed) */
  const sk = (j, t) => j + '|' + t, CL = {}, HL = [], HAD = new Set(), CV1 = {};
  /* audit2 money W23 (P1' identity): the work of the SAME person and service (another session of the day) that now does tooth t — the same (person +
     service, tooth), so the same unit */
  const idw = (k, t) => { const g = getWorkServicePersonKey(k); return g ? Object.keys(SQ).sort().find(j => j !== k && SQ[j] > 0 && getWorkServicePersonKey(j) === g && L0M[j] && CUR(j).includes(t)) || '' : ''; };
  /* audit2 money W27 (verifier round 26, V1 / V6 / H1b — production and W25 parity; P3 kept): an UNHELD unit is the record of its (person + service,
     tooth) — where it stands depends only on the work it was first recorded in (its origin, pf.k; a unit never moved: its own work) and on the final
     state, never on where earlier saves put it: (0) its origin work if that still does the tooth; else (1) the work of the SAME person and service in
     another session of the day that does it (identity — a corrected session row: same person, same service, same tooth, so the same record; W26 had
     dropped it and re-priced the tooth at today's tariff); else (2) the work of another person in the origin's session that does it (W6 / W20: a
     corrected person). The candidates depend on the origin only, so one save and any sequence of saves reach the same works (W26-3 found that W23's
     «identity first» from the CURRENT work composed with a move within a session reached a work no single save allows — a person AND a session
     changed). Several units for one (work, tooth): the lower step first, then (step 0) the lowest recorded amount and share as sortUnitsForHolding, (steps 1-2) the
     highest recorded amount, the lowest share, then the work and number; a unit that gets no work goes (today's tariff when the tooth is done again) */
  /* audit2 money W28 (verifier round 27, O1 / D: a person AND a session changed in one intermediate save — A s1 → B s2 → A s1 billed the tooth again at
     today's tariff, because B s2 was no candidate and the record was deleted on the way): (3) else ANY other work of the day of the same service code that
     does the tooth (another person in another session) — the record of a tooth is (service code, tooth): its amount is the patient's and never changes
     because the doer was corrected (his share: his own recorded share of this unit, else today's table, as every move). So the candidates are every work
     that does the tooth with that service — one save and any sequence of saves reach the same record; the steps only rank the works when several do it.
     A unit is removed only when nobody does its tooth with that service (W9: today's tariff when it is done again) */
  const UN = [];
  TW.slice().sort().forEach(k => sortUnitsForHolding(LG[k], unitsOf(k), CUR(k)).forEach(n => { const u = LG[k][n], t = u.tt; if (!t) return; HAD.add(k);
    if (HS[uidK(k, n)]) { if (CUR(k).includes(t) && !CL[sk(k, t)]) CL[sk(k, t)] = { k, n }; else HL.push({ k, n }); return; }
    UN.push({ k, n }); }));
  const place = (k, n, j, t) => { const u = LG[k][n];
    delU(k, n); const G = LG[j] = LG[j] || {}, n2 = nxt(j); CL[sk(j, t)] = { k: j, n: n2 }; /* W27: the origin stays the work it was first recorded in */
    G[n2] = Object.assign(moveUnitToWork(u, k, j, L0M[j], t, n2, FEE), { id: uidK(j, n2) });
    row(j, n2); };
  /* (2): one unit per tooth — several leaving units of one tooth (rare: a held unit released while a sibling's own unit of that tooth exists) — the one with
     the highest recorded amount, then the lowest share, then the work and number (a stable order of the units themselves) */
  { const PR = [], ix = {}; UN.forEach((x, i) => { const u = LG[x.k][x.n], t = u.tt, o = getOriginalWorkOfUnit(x.k, u), g = getWorkServicePersonKey(o), b = stripWorkPerson(o), cd = getWorkServiceKey(o); ix[x.k + '|' + x.n] = i;
      Object.keys(SQ).concat(x.k).filter((j, q, a) => a.indexOf(j) === q).sort().forEach(j => { if (!CUR(j).includes(t) || (j !== x.k && !(SQ[j] > 0 && L0M[j]))) return;
        const r = j === o ? 0 : g && getWorkServicePersonKey(j) === g ? 1 : b !== o && stripWorkPerson(j) === b ? 2 : cd && getWorkServiceKey(j) === cd ? 3 : -1; if (r >= 0) PR.push({ k: x.k, n: x.n, j, r, t, i }); }); });
    PR.sort((p, q) => { if (p.r !== q.r) return p.r - q.r; const u = LG[p.k][p.n], v = LG[q.k][q.n]; if (p.t !== q.t) return String(p.t) < String(q.t) ? -1 : 1;
      if (p.j !== q.j) return p.j < q.j ? -1 : 1; if (p.r === 0) return p.i - q.i; /* step 0: sortUnitsForHolding within the work */
      return (Number(v.amt) || 0) - (Number(u.amt) || 0) || (Number(u.fee) || 0) - (Number(v.fee) || 0) || (p.k < q.k ? -1 : p.k > q.k ? 1 : p.n - q.n); });
    const done = new Set(); PR.forEach(p => { const id = p.k + '|' + p.n; if (done.has(id) || CL[sk(p.j, p.t)]) return; done.add(id); if (p.j === p.k) CL[sk(p.k, p.t)] = { k: p.k, n: p.n }; else place(p.k, p.n, p.j, p.t); });
    UN.forEach(x => { if (!done.has(x.k + '|' + x.n)) { if (c.park) c.park(x.k, x.n, LG[x.k][x.n]); delU(x.k, x.n); } }); } /* audit2 money: its record is kept (wk_rec) */
  /* (3) audit2 money W23 (owner policy P1' «فقط دندان خودش», decided 2026-12-11; replaces W14's «a held unit stands for a spare tooth of its work», the
     W20 exact-tooth cover of a sibling and the W21 / W22 set-aside of another unit — they made the money depend on the order of saves): a unit a person's
     form line or free mark holds stands ONLY for its own recorded tooth (tt) in its own work. It never stands for another tooth of its work or a sibling's
     tooth, and it never sets aside, displaces or deletes any other recorded unit. Only identity is kept: when the SAME person still does that tooth for
     the same service in another work row of the day (idw), the held unit is that tooth — it covers it there (one held unit per tooth, not a tooth another
     form holds). Every other held unit whose tooth its work no longer does is an orphan (HW without j): its form keeps billing it at what the line bills,
     the automatic invoice bills every unheld done tooth at its own recorded (or today's) price, and both carry the lasting warning (rebuildAutoInvoice) */
  const HLS = HL.slice().sort((x, y) => x.k < y.k ? -1 : x.k > y.k ? 1 : String(LG[x.k][x.n].tt) < String(LG[y.k][y.n].tt) ? -1 : String(LG[x.k][x.n].tt) > String(LG[y.k][y.n].tt) ? 1 : x.n - y.n);
  HLS.forEach(({ k, n }) => { const u = LG[k][n], t = u.tt, j0 = CUR(k).includes(t) ? '' : idw(k, t), c0 = j0 && CL[sk(j0, t)]; let j = '';
    /* audit2 money W27 (verifier round 26): the cover stands also when that tooth's unit is held by a line of the covering work (saved before the cover
       arose) — the line gives it up and takes a free unit of its work (assignWorkUnits: the cover's units are reserved first), exactly as a line saved after the
       cover; so one rule for every order of saves */
    if (j0 && !CV1[sk(j0, t)]) { CV1[sk(j0, t)] = 1; j = j0; if (!c0) CL[sk(j0, t)] = { k, n }; }
    HW.push(Object.assign({ k, n, t, h: HS[uidK(k, n)], wkn: (L0M[k] || {}).wkn || u.wkn || '' }, j ? { j } : {})); });
  HAD.forEach(k => mark0(k));
  /* audit2 money W9 (one rule) for every other work that left the day: all its units go (a per-tooth unit a form holds stays, see above) */
  Object.keys(LG).forEach(k => { if (SQ[k] > 0 || isMiss(k)) return; const g = unitsOf(k).filter(n => !(TW.includes(k) && HS[uidK(k, n)])); if (!g.length) return; g.forEach(n => { if (c.park) c.park(k, n, LG[k][n]); delU(k, n); }); mark0(k); }); /* audit2 money: the records are kept (wk_rec) */
  /* the teeth a held unit stands for in another work of the same person (identity, P1'): the cover of that work takes that tooth's unit (or a new unit for
     it; the unit is kept in the ledger, only not billed while covered); HWJ: per work, that work of each held unit (HW order); REP: the held units of a work
     that stand for one of its own teeth (the rest are extra) */
  const CT = {}, HWJ = {}, REP = {}; HW.forEach(w => { if (w.j) { (CT[w.j] = CT[w.j] || []).push(w.t); (HWJ[w.k] = HWJ[w.k] || []).push(w.j); } });
  Object.keys(HS).forEach(x => { const k = x.slice(0, x.lastIndexOf('|')); REP[k] = (REP[k] || 0) + 1; }); HW.forEach(w => { REP[w.k]--; });
  return { HW, HS, CT, HWJ, REP }; }
