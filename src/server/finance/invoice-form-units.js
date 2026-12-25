/* prices the lines of a person's form from the recorded units they hold */
/* audit2 money W17 (verifier round 16, D1): what ONE recorded unit u bills on a person's form line l of work w (w: the work's suggested line): its
   recorded amount whenever the unit is of the line's service (or the same work code on the work's own row) — WHOEVER the line pays (a unit's amount is
   the patient's, never re-priced because the line names another doctor / assistant); the share: the unit's recorded share when the line pays the
   person it was recorded for, else that person's own recorded share of this unit (pf, a corrected person) or today's table for the line's service
   and payee; a no-share unit (fee0): today's table, as before. An implant corrected to another kind (isUnitOfLineKind) is no longer the recorded one. null: no recorded unit of this line (a new unit: today's tariff and share).
   One rule for saveInvoice (priceFormLinesFromWorkUnits), rebuildAutoInvoice (the units a form records) and the page (getRecordedUnitAmounts). */
const getRecordedUnitPricing = (u, l, w, FEE) => { if (!u || !u.svc || !(Number(u.n) >= 1) || !l || (w && !isUnitOfLineKind(u, w))) return null; w = w || {};
  if (!(u.svc === l.svc || (!!w.wkc && u.wkc === w.wkc && (l.svc === w.svc || l.svc === w.wkns)))) return null;
  const fT = (FEE || {})[l.svc + '|' + l.payee] || 0, P = u.payee === l.payee ? null : readUnitShares(u);
  return { a: Number(u.amt) || 0, f: Number(u.fee0) ? fT : !P ? Number(u.fee) || 0 : P.f[l.payee] !== undefined ? Number(P.f[l.payee]) || 0 : fT }; };
/* a recorded total split over n units without losing a rial (the remainder on the last unit) */
const splitAmountOverUnits = (t, n) => { t = Math.round(Number(t) || 0); if (n <= 0) return []; const b = Math.trunc(t / n), a = Array(n).fill(b); a[n - 1] = t - b * (n - 1); return a; };
/* audit2 money W9 (fa1-d; verifier T1) + W10: a person's form line linked to a work takes units of it — the units assignWorkUnits hands this form (its own
   units first, then the free ones; see wk_unit) as the save will leave them, each line of the work in turn; exactly what rebuildAutoInvoice records after the save.
   A unit the ledger already recorded keeps its recorded amount and share on the form too (same payee; the same service, or the same work code on the
   work's own row): a line without a typed price or amount (the page sends the tariff as «no price») gets amtFix = the recorded units' amounts +
   today's tariff for the others, and every linked line without a sent share (feeFix) gets the recorded units' shares + today's share for the others —
   so moving a recorded unit from the automatic invoice to a form (or saving a form again from the list / Excel form) never re-prices it with today's
   tables. W10 (verifier defects 1 / B): a form opened from the list sends its STORED unit price back; when only the quantity changed, that price is
   not the person's — it is taken as «no price» when the stored line was exactly its recorded units (same work, service, payee and unit price, and
   its stored amount = the recorded amounts of the units it held), so a raised or lowered quantity never multiplies a stored (or averaged) unit price.
   A typed price / amount is the person's own (kept). Server-priced services (svpk*) keep their own rules. Lines of days before m1from never get here. */
/* audit2 money W17 (verifier round 16, D1 / D2): the unit ledger as the save will leave it — the per-tooth placement (placeUnitsByTooth, the function rebuildAutoInvoice runs
   after the save) on a copy of the ledger, with every live form of the day and THIS form as it will be saved. A unit this save releases (a line relinked
   from the assistant who held it to the one who now does its tooth) is placed exactly as rebuildAutoInvoice will place it — it follows its tooth at its recorded
   amount — so the relinked line takes that recorded unit (priceFormLinesFromWorkUnits) and the cover of the other forms' held units is read from what they really hold.
   sg: suggestInvoice of the day; null when the day has no ledger rows. */
async function previewWorkUnitsAfterSave(db, plan, day, x, oth, sg) {
  const LG = await loadWorkUnits(db, plan, day); if (!Object.keys(LG).length) return null;
  const old = x.id ? await db.prepare('SELECT no, by, lines, fr FROM fin_inv WHERE id=?').bind(String(x.id)).first() : null, myNo = old ? Number(old.no) : Infinity, me = String(x.id || '') || '\u0001new';
  const O = oth.map(v => ({ h: String(v.id), no: Number(v.no) || 0, lines: parseJsonOr(v.lines, []) || [], fr: parseJsonOr(v.fr, []) || [] })), srt = L => L.slice().sort((p, q) => p.no - q.no);
  const HN = collectFormUnitHolders(srt(O.concat([{ h: me, no: myNo, lines: Array.isArray(x.lines) ? x.lines : [], fr: Array.isArray(x.fr) ? x.fr : [] }])));
  const V = await previewUnitPlacement(db, LG, sg, HN, { plan, day });
  return { LG, LP: V.LP, HN, HW: V.P.HW, TK: V.TK, CT: V.P.CT, COV: V.CV.cov || {}, old, me, myNo, O, srt }; }
/* audit2 money W20: the per-tooth placement (placeUnitsByTooth) of a day on a COPY of its ledger — HN: the holders of every live form (collectFormUnitHolders), sg: suggestInvoice
   of the day. saveInvoice (previewWorkUnitsAfterSave, with the form being saved) and suggestInvoice (the live forms) read held units, extra units and covers from it, exactly
   as rebuildAutoInvoice will place them */
async function previewUnitPlacement(db, LG, sg, HN, pd) {
  const [fe, pe] = await db.batch([db.prepare('SELECT svc, payee, amount FROM fin_fee'), db.prepare('SELECT id, kind FROM fin_payee WHERE active=1')]), FEE = {}; fe.results.forEach(r => { FEE[r.svc + '|' + r.payee] = Number(r.amount) || 0; });
  const cl = (pe.results.find(p => p.kind === 'clinic') || {}).id || '', SL = ((sg && sg.lines) || []).filter(l => l && l.qty > 0), TK = {}, SQ = {}, L0M = {}, MS = new Set(((sg && sg.wkMiss) || []).map(m => m && m.wk));
  SL.forEach(l => { if (l.wk && typeof l.wkt === 'string') TK[l.wk] = l.wkt.split(',').filter(Boolean); if (!l.svc) { MS.add(l.wk); return; } if (!l.wk) return; SQ[l.wk] = (SQ[l.wk] || 0) + (Number(l.qty) || 0);
    if (!L0M[l.wk]) L0M[l.wk] = Object.assign({ payee: l.payee || cl, init: l.init || l.payee || cl, wkn: l.wkn || '', why: (l.why || '') + (l.payee ? '' : ' · پزشک مشخص نشد') }, typeof l.wkp === 'string' ? { wkp: l.wkp } : {}); });
  const LP = JSON.parse(JSON.stringify(LG));
  if (pd) { const PK = await loadKeptUnitRecords(db, pd.plan, pd.day), nx = k => Math.max(0, ...Object.keys(LP[k] || {}).map(Number)) + 1; restoreKeptUnits(LP, PK, SQ, TK, nx, () => {}, HN, null); } /* audit2 money: as rebuildAutoInvoice will */
  const P = placeUnitsByTooth(LP, { TK, SQ, L0M, HF: HN, FEE, DN: {}, isMiss: k => MS.has(k) });
  /* audit2 money W23: which held units are orphans (w.orf) — exactly rebuildAutoInvoice's cover over every live form (coverSiblingWorks; only the identity cover is left) */
  const HA = {}; Object.keys(HN || {}).forEach(k => { HA[k] = (HN[k] || []).reduce((a, x) => a + (Number(x.d) || 0), 0); });
  const CV = coverSiblingWorks(SQ, HA, j => !hasTypedPrice(SL.find(l => l.wk === j)), k => P.HWJ[k] || [], k => P.HW.filter(w => w.k === k).length), ix = {};
  P.HW.forEach(w => { if (w.j) { const i = ix[w.k] || 0; ix[w.k] = i + 1; if ((CV.tk[w.k] || [])[i]) return; } w.orf = 1; });
  return { LP, P, TK, CV }; }
async function priceFormLinesFromWorkUnits(db, plan, day, x, W, oth, PL) {
  if (!PL) return; const { LG, LP, HN, old, me, myNo, O, srt } = PL;
  const oL = old ? parseJsonOr(old.lines, []) || [] : [], oA = !!old && old.by === 'خودکار', HO = collectFormUnitHolders(srt(O.concat(old && !oA ? [{ h: me, no: myNo, lines: oL, fr: parseJsonOr(old.fr, []) || [] }] : [])));
  if (oA) oL.forEach((z, i) => { if (z && z.wk && z.svc && parseQuantity(z.qty) > 0) (HO[z.wk] = HO[z.wk] || []).push({ h: getLineHolderId(me, z, i), d: Math.round(parseQuantity(z.qty)), keep: 0 }); }); /* the automatic invoice edited in place: it held the units nobody keeps */
  const AN = {}, AO = {}; Object.keys(LP).forEach(k => { AN[k] = assignWorkUnits(LP[k], (HN[k] || []).concat((PL.COV || {})[k] > 0 ? [buildCoverHolder(LP[k], (PL.CT || {})[k], PL.COV[k])] : []), 0, (PL.TK || {})[k]); }); /* W26: the cover's units reserved first, as rebuildAutoInvoice */ Object.keys(LG).forEach(k => { AO[k] = assignWorkUnits(LG[k], HO[k] || []); }); /* W17: the new form on the ledger as placed (LP), the stored form on the ledger now */
  const NL = listUnitsPerInvoiceLine(x.lines, AN, me), OL = listUnitsPerInvoiceLine(oL, AO, me), usedO = new Set();
  const [sv, fe, pe] = await db.batch([db.prepare('SELECT id, price FROM fin_svc'), db.prepare('SELECT svc, payee, amount FROM fin_fee'), db.prepare('SELECT id, kind FROM fin_payee')]);
  const SVP = {}, FEE = {}, CL = new Set(); sv.results.forEach(r => { SVP[r.id] = Number(r.price) || 0; }); fe.results.forEach(r => { FEE[r.svc + '|' + r.payee] = Number(r.amount) || 0; }); pe.results.forEach(r => { if (r.kind === 'clinic') CL.add(r.id); });
  const nil = v => v === undefined || v === null || v === '';
  const FEEm = FEE, on1 = (u, l) => getRecordedUnitPricing(u, l, W[l.wk], FEEm), usedP = new Set(), TP0 = new Map(); /* F7: the plan-tariff price taken off a line, put back when no unit priced it */
  (Array.isArray(x.lines) ? x.lines : []).forEach((l, li) => { const N = NL[li]; if (!N || SVP[l.svc] === undefined || /^svpk/.test(l.svc)) return; const k = l.wk, U = LP[k] || {}, U0 = LG[k] || {}, fk = l.sp && CL.has(l.payee) && !CL.has(l.sp) ? String(l.sp) : l.payee /* td4: a clinic-income line's share is its doctor's */, fT = FEE[l.svc + '|' + fk] || 0;
    const kn = l.svc === (W[k] || {}).svc && N.some(n => U[n] && U[n].svc && !isUnitOfLineKind(U[n], W[k])); /* the implant is of another kind now: priced again at the tariff of its new kind */
    /* verifier round 4 (F7): a price that is exactly the suggestion's plan tariff (tp) of this work is no typed price — the page copies it from suggestInvoice;
       the units are priced from the ledger (a recorded unit keeps its amount) and a new unit at the plan tariff (getNewUnitPrice), never the tariff over a record */
    if (W[k] && W[k].tp && l.svc === W[k].svc /* round 5 (F8): only on the work's own service — a changed service keeps the typed price */ && !nil(l.price) && nil(l.amtFix) && Math.round(Number(String(l.price).replace(/[^0-9.]/g, ''))) === Math.round(Number(W[k].price))) { TP0.set(l, l.price); l.price = ''; }
    /* audit2 money W20 (owner policy P5): an unchanged line is unchanged money — a re-save (the list / Excel form; no share or a share / amount equal to the
       stored one sent) of a stored line of this person's form whose link (work + line key), service, payee and quantity did not change keeps the stored
       line's amount AND share exactly, whoever it pays; only a changed line is priced again from the ledger / the new-unit rule below */
    if (old && !oA && nil(l.feeFix)) { const j = oL.findIndex((z, i) => !usedP.has(i) && z && z.wk === k && z.svc === l.svc && z.payee === l.payee && String(z.sp || '') === String(l.sp || '') /* td4: a clinic-income line's doctor */ && Number(z.qty) === parseQuantity(l.qty) && !!z.fee0 === !!l.fee0
        && (!l.wkl || !z.wkl || z.wkl === l.wkl) && (nil(l.price) || Number(l.price) === Number(z.price)) && (nil(l.amtFix) || Number(l.amtFix) === Number(z.amt)));
      /* audit2 money W27: a stored line still billing the record a cover took from it (pf.lx, rebuildAutoInvoice's lasting warning) whose price the accountant cleared
         (no price, no amount sent) is priced again from the units it holds now — exactly what the page shows; sent unchanged it keeps its stored money (P5) */
      /* the same for a line still billing the amount recorded for the kind of implant the session no longer has (getServiceChangeWarning) */
      const stale = j >= 0 && nil(l.price) && nil(l.amtFix) && ((kn && N.every(n => U[n]) && N.reduce((t, n) => t + (Number(U[n].amt) || 0), 0) === Number(oL[j].amt)) || (() => { const z = oL[j], on = N || [], U1 = LP[k] || {}, hl = getLineHolderId(me, z, j), X = on.filter(n => U1[n] && (getReplacedUnit(U1[n]) || {}).h === hl);
        return X.length > 0 && on.every(n => U1[n]) && on.reduce((t, n) => t + (X.includes(n) ? Number(getReplacedUnit(U1[n]).a) || 0 : Number(U1[n].amt) || 0), 0) === Number(z.amt); })());
      if (j >= 0 && stale) usedP.add(j);
      else if (j >= 0) { usedP.add(j); const z = oL[j]; l.price = z.price; l.amtFix = z.amt; if (!l.fee0 && (!CL.has(l.payee) || (l.sp && !CL.has(l.sp)))) l.feeFix = z.fee; /* td4 review: a clinic-income line keeps its doctor's share too */ return; } }
    /* W10: the stored unit price sent back with a changed quantity (no amount sent) — the stored line was its recorded units, so it is no typed price */
    if (!nil(l.price) && nil(l.amtFix)) { const j = oL.findIndex((z, i) => !usedO.has(i) && OL[i] && z.wk === k && z.svc === l.svc && z.payee === l.payee && Number(z.price) === Number(l.price) && (!l.wkl || !z.wkl || z.wkl === l.wkl));
      if (j >= 0) { usedO.add(j); const z = oL[j], on = OL[j]; if (on.length && on.every(n => on1(U0[n], z)) && on.reduce((t, n) => t + (Number(U0[n].amt) || 0), 0) === Number(z.amt)) l.price = ''; } }
    let m = 0, ra = 0, rf = 0; const P = [];
    N.forEach(n => { const r = on1(U[n], l); if (r) { m++; ra += r.a; rf += fk !== l.payee && (Number(U[n].fee0) || String(U[n].sp || '') !== fk) ? fT : r.f; /* td4: a clinic-income unit's recorded share only for its own doctor (as rebuildAutoInvoice) */ P.push(r.a); } else { const p0 = getNewUnitPrice(W[l.wk], l.svc, SVP); ra += p0; rf += fT; P.push(p0); } });
    if (!m && !kn) { if (TP0.has(l)) l.price = TP0.get(l); return; } /* round 6 note: no recorded unit priced it — the plan tariff sent stays */ const q = N.length || 1;
    if (nil(l.price) && nil(l.amtFix)) { l.amtFix = ra; l.price = P.every(p => p === P[0]) ? P[0] : Math.round(ra / q); }
    if (!l.fee0 && (!CL.has(l.payee) || fk !== l.payee) && nil(l.feeFix)) l.feeFix = rf; }); }
