/* a surgery session corrected inside a closed accounting period: the difference it makes is posted with today's date (owner, 2026-12-24) */
/* The closed day keeps its invoice, its voucher and every amount. What the automatic invoice of that day would be now is kept beside it, on a row of its own that no list or report
   reads (fin_inv.st = 'now'); it is counted once before and once after each correction, by the same rules as any day (rebuildAutoInvoice), so only what this correction changed is
   posted: an invoice of today with + and - rows (fin_inv.cr = {day, n, was, now}) and its balanced voucher, doctor shares included. Works a person's invoice holds are only warned of. */
const closedDayInvoiceId = (plan, day) => 'now:' + plan + ':' + day;
const INVOICE_STATE_FIELDS = ['total', 'discC', 'discD', 'parts', 'net', 'fees'];
/* an invoice as it counts in the books: its lines, amounts and discounts */
const readInvoiceState = v => Object.assign({ lines: parseJsonOr(v.lines, []) || [], note: v.note || '', gdT: v.gdT === undefined ? null : v.gdT, cd: v.cd || null }, Object.fromEntries(INVOICE_STATE_FIELDS.map(k => [k, Number(v[k]) || 0])));
const isCorrectionInvoice = v => !!(v && v.cr);
/* what counts of an invoice for a figure read from its whole state (f): of a correction invoice, after less before */
const signedInvoiceFigure = (v, f) => { if (!isCorrectionInvoice(v)) return f(v); const c = parseJsonOr(v.cr, {}) || {}; return f(Object.assign({}, v, c.now, { cr: null })) - f(Object.assign({}, v, c.was, { cr: null })); };

/* the row beside a closed day, first made from the invoice recorded there; counted again from the works of now → its state (null: it cannot be counted) */
async function countClosedDayInvoice(db, plan, day, oth) {
  await initInvoiceLinkColumns(db); const id = closedDayInvoiceId(plan, day);
  if (!await db.prepare('SELECT id FROM fin_inv WHERE id=?').bind(id).first()) {
    /* corrections posted for this day before (the row was lost, e.g. an older backup): their state after the last one */
    const cr = parseJsonOr(((await db.prepare("SELECT cr FROM fin_inv WHERE plan=? AND st='ok' AND cr IS NOT NULL AND json_extract(cr,'$.day')=? ORDER BY no DESC LIMIT 1").bind(plan, day).first()) || {}).cr, null);
    const v = await db.prepare("SELECT * FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by='خودکار' AND cr IS NULL ORDER BY no").bind(plan, day).first(), s = cr && cr.now ? cr.now : readInvoiceState(v || {}), b = v || {};
    await db.prepare(`INSERT OR IGNORE INTO fin_inv (id,no,day,plan,party,pname,nid,phone,pfile,lines,total,discC,discD,parts,net,fees,note,by,at,st,doc,gdT,cd) VALUES (?,0,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'خودکار',?,'now','',?,?)`)
      .bind(id, day, plan, partyOfPlan(plan), b.pname || '', b.nid || '', b.phone || '', b.pfile || '', JSON.stringify(s.lines), ...INVOICE_STATE_FIELDS.map(k => s[k] || 0), s.note || '', nowIso(), s.gdT, s.cd).run(); }
  if (!await rebuildAutoInvoice(db, plan, day, 'خودکار', false, null, false, Object.assign({ late: 1 }, oth ? { oth } : {}))) return null;
  return readInvoiceState(await db.prepare('SELECT * FROM fin_inv WHERE id=?').bind(id).first()); }

/* before a correction is written. null: the day is open (its invoice is simply built again) */
async function readBooksBeforeCorrection(db, plan, day, oth) {
  if (!await isDayInClosedPeriod(db, day)) return null; const B = { day, oth, was: null, v: null };
  try { B.was = await countClosedDayInvoice(db, plan, day, oth); } catch (e) { console.error('closed day invoice', e && e.message); }
  try { B.v = await calculateDayWorkValue(db, plan, day); } catch (e) { console.error('closed day value', e && e.message); }
  return B; }

/* the rows of a difference: each changed row as it is now, then as it was with minus */
function listInvoiceDifferenceRows(was, now) {
  const neg = l => { const z = Object.assign({}, l); ['qty', 'amt', 'fee', 'feeNet', 'xfee'].forEach(k => { if (typeof z[k] === 'number') z[k] = -z[k] || 0; }); return z; };
  const key = l => [l.wk || l.ref || l.why || '', l.svc, l.payee || '', l.sp || ''].join('|'), sig = l => [l.qty, l.amt, l.fee, l.feeNet, l.xfee].join('|'), W = was.slice(), P = [], M = [];
  now.forEach(l => { let i = W.findIndex(z => key(z) === key(l) && sig(z) === sig(l)); if (i < 0) i = W.findIndex(z => key(z) === key(l)); const z = i < 0 ? null : W.splice(i, 1)[0]; if (z && sig(z) === sig(l)) return; P.push(l); if (z) M.push(neg(z)); });
  return P.concat(M, W.map(neg)); }

/* → {t: gross amount, f: {doctor: share}, warn} of the posted difference; t = 0 and f = {} when nothing changed; null when it could not be posted */
async function postCorrectionDifference(db, plan, B, now, n, by, role) {
  const was = B.was, day = B.day, out = { t: 0, f: {}, warn: '' }, D = Object.fromEntries(INVOICE_STATE_FIELDS.map(k => [k, now[k] - was[k]])), rows = listInvoiceDifferenceRows(was.lines, now.lines);
  if (!rows.length && INVOICE_STATE_FIELDS.every(k => !D[k])) return out;
  const o = await getRow(db, plan), pname = (o && o.name) || '', party = partyOfPlan(plan), set = await readAccountingSettings(db), id = uuid(), today = tehranDay(), A = new Map();
  [[now, 1], [was, -1]].forEach(([s, k]) => listInvoiceVoucherLines(s, party, pname).forEach(l => { const key = l.acc + '|' + (l.party || ''), a = A.get(key) || Object.assign({}, l, { b: 0 }); a.b += k * ((l.dr || 0) - (l.cr || 0)); A.set(key, a); }));
  const L = [...A.values()].filter(a => a.b).map(a => ({ acc: a.acc, party: a.party, pname: a.pname, dr: a.b > 0 ? a.b : 0, cr: a.b < 0 ? -a.b : 0, note: 'تفاوت اصلاح جلسه' })), title = 'اصلاح جلسه‌ی ' + n + ' روز ' + formatJalaliDateOrText(day) + ' (دوره‌ی بسته)';
  const doc = L.length ? buildVoucherStatements(db, { day: today, desc: 'صورتحساب ' + pname + ' — ' + title, src: 'inv', ref: id, by: 'خودکار', lines: L }, set) : { id: '', ops: [] }; if (doc.error) { console.error('correction difference', plan, day, doc.error); return null; }
  const c = [now, was].map(s => parseJsonOr(s.cd, null) || {}), cd = c[0].a || c[1].a || c[0].b || c[1].b ? JSON.stringify({ a: (Number(c[0].a) || 0) - (Number(c[1].a) || 0), b: (Number(c[0].b) || 0) - (Number(c[1].b) || 0), p: c[0].p || c[1].p }) : null;
  const g = [now, was].map(s => getInvoiceGlobalDiscount(Object.assign({ by: 'خودکار' }, s)) || 0), gd = [now, was].some(s => s.gdT !== null && s.gdT !== '') ? g[0] - g[1] : null, h = (parseJsonOr(o && o.data, {}) || {}).h || {};
  [now, was].forEach((s, i) => s.lines.forEach(l => { const d = String(l.sp || l.payee || ''); if (d) out.f[d] = (out.f[d] || 0) + (i ? -1 : 1) * (Number(l.fee) || 0); })); out.t = D.total;
  const N = {}; (await db.prepare("SELECT id, name FROM fin_payee WHERE kind<>'clinic'").all()).results.forEach(p => { N[p.id] = p.name; }); const F = Object.keys(out.f).filter(k => N[k] && Math.round(out.f[k])), money = x => formatPersianNumber(Math.abs(x)) + ' تومان ' + (x > 0 ? 'بیشتر' : 'کمتر');
  const say = fig => 'این جلسه (' + formatJalaliDateOrText(day) + ') در دوره‌ی بسته‌ی حسابداری است: صورتحساب و دفتر آن روز عوض نشد و تفاوت این اصلاح با تاریخ امروز ثبت شد' + (D.net ? ': ' + money(D.net) : '') + '.' + (F.length ? ' سهم پزشک هم با تاریخ امروز اصلاح شد: ' + F.map(k => N[k] + (fig ? ' ' + money(Math.round(out.f[k])) : '')).join('، ') + '.' : '');
  await db.batch([...doc.ops, db.prepare(`INSERT INTO fin_inv (id,no,day,plan,party,pname,nid,phone,pfile,lines,total,discC,discD,parts,net,fees,note,by,at,st,doc,gdT,cd,cr) VALUES (?,${getNextNumberSql('fin_inv')},?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'خودکار',?,'ok',?,?,?,?)`)
    .bind(id, today, plan, party, pname, (o && o.nid) || h.nid || '', h.phone || '', h.file || '', JSON.stringify(rows), ...INVOICE_STATE_FIELDS.map(k => D[k]), title, nowIso(), doc.id, gd, cd, JSON.stringify({ day, n, was, now })),
    prepareFinanceEventInsert(db, plan, 'surgFix', title + ': تفاوت با تاریخ امروز ثبت شد', say(false), by, role), bumpQueueVersion(db)]);
  OUTSIDE_PLAN_TOTALS = null; out.warn = say(role === 'manager'); return out; }

/* after the correction was written → the text for the person who made it ('' when the books did not change) */
async function postBooksAfterCorrection(db, plan, B, n, by, role) {
  let P = null; if (B.was) try { const now = await countClosedDayInvoice(db, plan, B.day, B.oth); if (now) P = await postCorrectionDifference(db, plan, B, now, n, by, role); } catch (e) { console.error('correction difference', e && e.message); }
  const rest = B.v ? await closedDayWarning(db, plan, B.day, B.v, n, by, role, P) : ''; return [P && P.warn, rest].filter(Boolean).join(' '); }

/* the day is open again and its invoice was built from the works of now: the differences posted for it are in that invoice, so they are voided */
async function dropPostedDifferences(db, plan, day) {
  const V = (await db.prepare("SELECT id, doc FROM fin_inv WHERE plan=? AND st='ok' AND cr IS NOT NULL AND json_extract(cr,'$.day')=?").bind(plan, day).all()).results, lock = (await readAccountingSettings(db)).lockDay || '', why = 'دوره باز شد و تفاوت در صورتحساب همان روز آمد', ops = []; if (lock && day <= lock) return;
  V.forEach(v => ops.push(...(v.doc ? buildVoucherVoidStatements(db, v.doc, 'خودکار', why) : []), db.prepare("UPDATE fin_inv SET st='void', note=COALESCE(note,'')||' — باطل: '||? WHERE id=?").bind(why, v.id)));
  ops.push(db.prepare("DELETE FROM fin_inv WHERE id=? AND st='now'").bind(closedDayInvoiceId(plan, day))); await db.batch(ops); if (V.length) OUTSIDE_PLAN_TOTALS = null; }
