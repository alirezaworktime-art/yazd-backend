/* wrong doctor shares and impacted teeth of recorded invoices, corrected once at the first opening of accounting after the release (owner, 2026-12-28) */
/* correctRecordedInvoices, once per database (kv fixInv2812, written at the end). By rule, never by a number; a row that is right matches no rule, so a run that was stopped half way
   goes on where it was:
   (a) a share on an invoice saved by a person that is exactly ten times the share table (it was in rial then) → the amount of the table;
   (b) impacted teeth billed at the price list although the plan has a tariff for the quadrant of that tooth (listImpactedWorks) → that tariff, with the work's own key;
   (c) a share recorded as 0 because the doctor's name was written in another spelling → his share of the table, for the one payee (listSamePersonPayees). An extraction recorded under
       the earlier service «EXT IMPLANT» stays as that rule had it.
   Every other row, amount and discount stays as recorded; the patient's file and the payments are not touched. One batch per invoice: the voucher is voided and written again on its day,
   with the recorded units of its works. In a closed period the invoice stays and the difference is an invoice of today (prepareDifferenceInvoice); of an invoice written by a person it is
   kept under its number (cr.of) and moves into that invoice when the period is opened (moveDifferencesIntoInvoices). */
const RECORDED_INVOICE_CORRECTION_KEY = 'fixInv2812', differenceOfInvoiceId = id => 'fix:' + id;
const IMPACTED_WORK_PART = /\.k([cw])(?=#|$)/;
let RECORDED_INVOICE_CORRECTION_RUN = null;
const correctRecordedInvoicesOnce = db => RECORDED_INVOICE_CORRECTION_RUN || (RECORDED_INVOICE_CORRECTION_RUN = correctRecordedInvoices(db).catch(e => { RECORDED_INVOICE_CORRECTION_RUN = null; console.error('recorded invoices', e && e.message); }));

/* what the rules read: S services, P payees, F shares of the table in force, ONE: payee → the one that stands for the person */
async function loadShareRules(db) { const [sv, pe, fe] = await db.batch([db.prepare('SELECT * FROM fin_svc'), preparePayeeList(db), db.prepare('SELECT * FROM fin_fee')]);
  return { S: Object.fromEntries(sv.results.map(s => [s.id, s])), P: Object.fromEntries(pe.results.map(p => [p.id, p])), ONE: listSamePersonPayees(pe.results), F: fillSamePersonShares(Object.fromEntries(fe.results.map(f => [f.svc + '|' + f.payee, Number(f.amount) || 0])), pe.results) }; }
const isEarlierExtraction = (R, svc, wk) => normalizeName((R.S[svc] || {}).name) === normalizeName(OLD_EXTRACTION_SERVICE) && !String(wk || '').includes(EXT_IMPLANT_KEY_PART);
/* rule (c): the payee that stands for a second spelling with a share in the table, or null */
const findPersonOfSpelling = (R, svc, id, wk) => { const p = R.P[id], one = p && p.kind !== 'clinic' ? R.ONE.get(id) : null; return one && one.id !== id && R.F[svc + '|' + one.id] > 0 && !isEarlierExtraction(R, svc, wk) ? one : null; };

/* the lines of an invoice after the rules → { lines, a, b, c: how many rows, units: statements for their recorded units, left: rows of (b) that cannot be told apart }.
   byHand: rule (a) too. W: the impacted works of the sessions of the day ([{ key: the session's key, works }]) */
function correctInvoiceLines(db, v, L, R, W, byHand) {
  const out = { lines: [], a: 0, b: 0, c: 0, units: [], left: 0 }, share = l => Math.round((R.F[l.svc + '|' + (l.sp || l.payee)] || 0) * Number(l.qty)), at = [v.plan, v.day];
  const setShare = (l, f) => { if (l.feeNet === l.fee) l.feeNet = f; l.fee = f; }; /* the share after the doctor's discount is counted again with the invoice */
  const isImpacted = l => normalizeName(l.name) === normalizeName('دندان نهفته'), kindOf = l => (IMPACTED_WORK_PART.exec(String(l.wk || '')) || [])[1] || '', sessionOf = l => (/@(S[0-9a-z]+)/.exec(String(l.wk || '')) || [])[1] || '';
  const group = l => sessionOf(l) + '|' + kindOf(l), T = {}; L.forEach(l => { if (l && isImpacted(l)) (T[group(l)] = T[group(l)] || []).push(l); });
  /* the works the rows of one group stand for: of their session and kind; of a row without a link: of the whole day */
  const worksOf = l => { const s = sessionOf(l), k = kindOf(l); return [].concat(...W.filter(x => !s || x.key === s).map(x => x.works)).filter(w => !k || w.kd === k); };
  const quadrantPrices = l => { if (!l.wk && v.by !== 'خودکار') return null; if (l.wk && !kindOf(l)) return null; const list = Number((R.S[l.svc] || {}).price) || 0; if (!(Number(l.qty) > 0) || Number(l.price) !== list || Number(l.amt) !== Math.round(list * Number(l.qty))) return null;
    const G = T[group(l)], w = worksOf(l); if (!w.some(x => x.price !== '' && x.price !== list)) return null;
    if (w.reduce((n, x) => n + x.keys.length, 0) !== G.reduce((n, x) => n + Number(x.qty), 0) || (w.length > 1 && (G.length > 1 || v.by !== 'خودکار'))) { out.left++; return null; } return w; };
  for (const l0 of L) { if (!l0) { out.lines.push(l0); continue; } let l = Object.assign({}, l0); const who = l.sp || l.payee, table = share(l), fee = Number(l.fee) || 0;
    if (byHand && !l.fee0 && table > 0 && fee === 10 * table) { setShare(l, table); out.a++; const f = R.F[l.svc + '|' + who]; if (l.wk) out.units.push(db.prepare('UPDATE wk_unit SET fee=? WHERE plan=? AND day=? AND wk=? AND svc=? AND fee=?').bind(f, ...at, l.wk, l.svc, 10 * f)); }
    const one = fee === 0 && !l.fee0 && l.xfee === undefined && !l.shOnly ? findPersonOfSpelling(R, l.svc, who, l.wk) : null;
    if (one) { const id = who; if (l.sp) Object.assign(l, { sp: one.id, spn: one.name }); else Object.assign(l, { payee: one.id, pname: one.name }); if (l.init === id) Object.assign(l, { init: one.id, initName: one.name }); if (l.wkn) l.wkn = l.wkn.replace(R.P[id].name, one.name); setShare(l, share(l)); out.c++; }
    const w = isImpacted(l) ? quadrantPrices(l) : null; if (!w) { out.lines.push(l); continue; }
    out.b++; const list = (R.S[l.svc] || {}).price, n = Number(l.qty), parts = []; let left = l.fee;
    w.forEach((x, i) => { const q = w.length === 1 ? n : x.keys.length, price = x.price === '' ? Number(list) : x.price, f = i === w.length - 1 ? left : Math.round(l.fee * q / n); left -= f;
      parts.push(Object.assign({}, l, { qty: q, price, amt: Math.round(price * q), fee: f }, l.feeNet === l.fee ? { feeNet: f } : {}, l.wk ? { wk: l.wk.replace(IMPACTED_WORK_PART, x.part) } : {}, l.wkn && q !== n ? { wkn: l.wkn.replace(/ × \d+$/, '') + (q > 1 ? ' × ' + q : '') } : {})); });
    out.lines.push(...parts); if (l.wk) { let skip = 0; parts.forEach(p => { out.units.push({ from: l.wk, to: p.wk, skip, take: p.qty, price: p.price }); skip += p.qty; }); } }
  return out; }
/* the recorded units of a row of (b) under the key and the price of the quadrant */
async function prepareImpactedUnits(db, v, x) { if (!x.from) return [x];
  const U = (await db.prepare('SELECT id, n FROM wk_unit WHERE plan=? AND day=? AND wk=? ORDER BY n').bind(v.plan, v.day, x.from).all()).results.slice(x.skip, x.skip + x.take);
  return U.map((u, i) => db.prepare('UPDATE wk_unit SET id=?, wk=?, n=?, amt=? WHERE id=?').bind([v.plan, v.day, x.to, i + 1].join('|'), x.to, i + 1, x.price, u.id)); }

/* the state of an invoice (lines, amounts) after the rules: X from correctInvoiceLines → the state, or null when it does not add up */
async function countCorrectedState(db, s, X) {
  const c = await calculateInvoice(db, { lines: await keepRecordedAmounts(db, X.lines.filter(Boolean)), discC: s.discC, discD: s.discD, parts: s.parts }); if (c.err || c.lines.length !== X.lines.filter(Boolean).length || (!X.b && c.net !== s.net)) return null;
  return Object.assign({}, s, { lines: X.lines.filter(Boolean).map((l, i) => Object.assign({}, l, { feeNet: c.lines[i].feeNet })), total: c.total, net: c.net, fees: c.fees }); }

async function correctRecordedInvoices(db) {
  if (await kvGet(db, RECORDED_INVOICE_CORRECTION_KEY)) return null; await initDayWorkTable(db); await initInvoiceLinkColumns(db); await initWorkUnitTables(db);
  const R = await loadShareRules(db), lock = (await readAccountingSettings(db)).lockDay || '', done = [], left = [];
  /* (c) the recorded units of works, billed or not, and the units kept of works taken out */
  { const ops = [], two = [...R.ONE].filter(([id, p]) => p.id !== id).map(([id]) => id);
    for (const id of two) for (const k of ['payee', 'sp']) for (const u of (await db.prepare(`SELECT DISTINCT svc, wk FROM wk_unit WHERE ${k}=? AND fee=0 AND COALESCE(fee0,0)=0`).bind(id).all()).results) { const one = findPersonOfSpelling(R, u.svc, id, u.wk); if (!one) continue;
      ops.push(db.prepare(`UPDATE wk_unit SET ${k}=?, init=CASE WHEN init=? THEN ? ELSE init END, wkn=REPLACE(COALESCE(wkn,''),?,?), fee=? WHERE ${k}=? AND svc=? AND wk=? AND fee=0 AND COALESCE(fee0,0)=0`).bind(one.id, id, one.id, R.P[id].name, one.name, R.F[u.svc + '|' + one.id], id, u.svc, u.wk)); }
    if (two.length) for (const r of (await db.prepare('SELECT id, k, u FROM wk_rec').all()).results) { const u = parseJsonOr(r.u, null), one = u && !Number(u.fee) && !u.fee0 ? findPersonOfSpelling(R, u.svc, u.payee, r.k) : null; if (one) ops.push(db.prepare('UPDATE wk_rec SET u=? WHERE id=?').bind(JSON.stringify(Object.assign({}, u, { payee: one.id, fee: R.F[u.svc + '|' + one.id] })), r.id)); }
    for (let i = 0; i < ops.length; i += 50) await db.batch(ops.slice(i, i + 50)); }
  for (const { id } of (await db.prepare("SELECT id FROM fin_inv WHERE st='ok' AND cr IS NULL ORDER BY no").all()).results) {
    try { const x = await correctRecordedInvoice(db, id, R, lock); if (x) (x.left ? left : done).push(x); } catch (e) { left.push({ error: String((e && e.message) || e).slice(0, 120) }); console.error('recorded invoice', e && e.message); } }
  await db.batch([kvSet(db, RECORDED_INVOICE_CORRECTION_KEY, JSON.stringify({ at: nowIso(), st: 'done', inv: done, left }))]); if (done.length) { VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; OUTSIDE_PLAN_TOTALS = null; }
  console.log('recorded invoices corrected:', done.length, 'left:', left.length); return done; }
/* invoice v with the lines and amounts of now: its voucher is voided and written again on the same day → {ops} or {error} */
function prepareInvoiceRewrite(db, v, now, set) {
  const L = listInvoiceVoucherLines(now, v.party || partyOfPlan(String(v.plan || '')), v.pname || ''), doc = L.some(l => l.dr || l.cr) ? buildVoucherStatements(db, { day: v.day, desc: 'صورتحساب ' + (v.pname || '') + (v.note ? ' — ' + v.note : ''), src: 'inv', ref: v.id, by: 'خودکار', lines: L }, set) : { id: '', ops: [] }; if (doc.error) return doc;
  return { ops: [...(v.doc ? buildVoucherVoidStatements(db, v.doc, 'خودکار', 'اصلاح سهم پزشک یا تعرفه') : []), ...doc.ops, db.prepare('UPDATE fin_inv SET lines=?, total=?, net=?, fees=?, doc=?, at=? WHERE id=?').bind(JSON.stringify(now.lines), now.total, now.net, now.fees, doc.id, nowIso(), v.id)] }; }
/* → null when no rule fits; { no, day, a, b, c, net, fees: [before, after], today: 1 when the difference is dated today }, or { no, left } when it has to be looked at by a person */
async function correctRecordedInvoice(db, id, R, lock) {
  const v = await db.prepare("SELECT * FROM fin_inv WHERE id=? AND st='ok' AND cr IS NULL").bind(id).first(); if (!v) return null; const auto = v.by === 'خودکار', shut = !!lock && v.day <= lock, plan = String(v.plan || ''), site = plan && !plan.startsWith('x:');
  if (shut && !auto && await db.prepare("SELECT id FROM fin_inv WHERE id=? AND st='ok'").bind(differenceOfInvoiceId(id)).first()) return null;
  const own = readInvoiceState(v), kept = shut && auto && site ? await readBookedDay(db, plan, v.day) : null, was = kept ? kept.base || (await readLastDifference(db, plan, v.day) || {}).now || own : own;
  const o = site && was.lines.some(l => l && normalizeName(l.name) === normalizeName('دندان نهفته')) ? await getRow(db, plan) : null, d = parseJsonOr(o && o.data, {}) || {};
  const W = (((parseJsonOr(o && o.surg, {}) || {}).sessions) || []).filter(s => s && s.at && tehranDay(s.at) === v.day).map(s => ({ key: getSurgerySessionKey(s), works: listImpactedWorks(d, s) }));
  const X = correctInvoiceLines(db, v, was.lines, R, W, !auto); if (!X.a && !X.b && !X.c) return X.left ? { no: v.no, left: 'impacted' } : null;
  const now = await countCorrectedState(db, was, X); if (!now) return { no: v.no, left: 'amounts' };
  const set = await readAccountingSettings(db), party = v.party || partyOfPlan(plan), ops = [], file = x => formatPersianNumber(x) + ' تومان'; for (const u of X.units) ops.push(...await prepareImpactedUnits(db, v, u));
  /* the automatic invoice a person's form replaced comes back when the form is voided: the same rules for it */
  const m = v.m1a ? parseJsonOr(v.m1a, null) : null; if (m && Array.isArray(m.lines)) { m.lines = correctInvoiceLines(db, Object.assign({}, v, { by: 'خودکار' }), m.lines, R, W, true).lines; ops.push(db.prepare('UPDATE fin_inv SET m1a=? WHERE id=?').bind(JSON.stringify(m), id)); }
  if (shut) { const x = { id: differenceOfInvoiceId(id), plan, party, pname: v.pname, nid: v.nid, phone: v.phone, pfile: v.pfile, was, now, title: 'اصلاح صورتحساب شماره‌ی ' + formatPersianNumber(v.no) + ' روز ' + formatJalaliDateOrText(v.day) + ' (دوره‌ی بسته)', note: 'تفاوت اصلاح صورتحساب', cr: auto ? { day: v.day, n: 0, was, now } : { day: '', of: id, was, now } };
    const D = prepareDifferenceInvoice(db, x, set); if (D.error) return { no: v.no, left: D.error }; ops.push(...D.ops); if (auto && site) ops.push(prepareBookedStateSave(db, plan, v.day, now, kept.svc)); }
  else { const w = prepareInvoiceRewrite(db, v, now, set); if (w.error) return { no: v.no, left: w.error }; ops.push(...w.ops); }
  if (site) ops.push(prepareFinanceEventInsert(db, plan, 'finFix', 'صورتحساب شماره‌ی ' + formatPersianNumber(v.no) + ' اصلاح شد', [X.a || X.c ? 'سهم پزشک طبق جدول سهم حساب شد' : '', X.b ? 'دندان نهفته با تعرفه‌ی همان ناحیه در طرح: مبلغ صورتحساب از ' + file(was.net) + ' به ' + file(now.net) : '', shut ? 'دوره‌ی حسابداری این روز بسته است: صورتحساب آن روز عوض نشد و تفاوت با تاریخ امروز ثبت شد' : ''].filter(Boolean).join('؛ ') + '.', 'خودکار', ''));
  await db.batch([...ops, bumpQueueVersion(db)]); if (X.b && site && v.cd) await cashDiscountInvoices(db, plan, 'خودکار', '');
  return Object.assign({ no: v.no, day: v.day, a: X.a, b: X.b, c: X.c, net: [was.net, now.net], fees: [was.fees, now.fees] }, shut ? { today: 1 } : {}); }
/* the period is open again: the difference posted for a person's invoice becomes that invoice's own amounts, on its own day. id: one invoice; without id every one of them */
async function moveDifferencesIntoInvoices(db, id) {
  const X = (await db.prepare("SELECT id, doc, cr FROM fin_inv WHERE st='ok' AND cr IS NOT NULL AND " + (id ? 'id=?' : "id LIKE ? AND json_extract(cr,'$.of') IS NOT NULL")).bind(differenceOfInvoiceId(id || '%')).all()).results, set = await readAccountingSettings(db);
  for (const x of X) { const cr = parseJsonOr(x.cr, {}) || {}, v = cr.of ? await db.prepare("SELECT * FROM fin_inv WHERE id=? AND st='ok'").bind(cr.of).first() : null; if (!v || (set.lockDay && v.day <= set.lockDay)) continue;
    const w = prepareInvoiceRewrite(db, v, cr.now, set); if (w.error) { console.error('reopened period', w.error); continue; } await db.batch([...w.ops, ...await prepareDropOfDifference(db, v.id)]); VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; OUTSIDE_PLAN_TOTALS = null; } }
/* takes the difference of invoice id out of the books: it is in the invoice, or the invoice is voided */
async function prepareDropOfDifference(db, id) { const x = await db.prepare("SELECT id, doc FROM fin_inv WHERE id=? AND st='ok'").bind(differenceOfInvoiceId(id)).first(), why = 'در خود صورتحساب آمد یا آن صورتحساب باطل شد';
  return !x ? [] : [...(x.doc ? buildVoucherVoidStatements(db, x.doc, 'خودکار', why) : []), db.prepare("UPDATE fin_inv SET st='void', note=COALESCE(note,'')||' — باطل: '||? WHERE id=?").bind(why, x.id)]; }
