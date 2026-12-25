/* a surgery session corrected inside a closed accounting period: the difference it makes is posted with today's date (owner, 2026-12-24) */
/* The closed day keeps its invoice, its voucher and every amount. What the automatic invoice of that day would be now is kept beside it, on a row of its own that no list or report
   reads (fin_inv.st = 'now'), counted by the same rules as any day (rebuildAutoInvoice). A second such row keeps what the books hold of the day (cr = {day, base}): the state counted
   before the first correction, then the state of the last difference that was posted. Each correction posts the count of now less that state — so a difference that could not be posted
   (books closed up to today) comes with the next one: an invoice of today with + and - rows (fin_inv.cr = {day, n, was, now}) and its balanced voucher, doctor shares included.
   Works a person's invoice holds are only warned of; works it may hold without a link are never posted beside it (keepBookedState). */
const closedDayInvoiceId = (plan, day) => 'now:' + plan + ':' + day, bookedStateId = (plan, day) => 'base:' + plan + ':' + day;
const INVOICE_STATE_FIELDS = ['total', 'discC', 'discD', 'parts', 'net', 'fees'];
/* an invoice as it counts in the books: its lines, amounts and discounts */
const readInvoiceState = v => Object.assign({ lines: parseJsonOr(v.lines, []) || [], note: v.note || '', gdT: v.gdT === undefined ? null : v.gdT, cd: v.cd || null }, Object.fromEntries(INVOICE_STATE_FIELDS.map(k => [k, Number(v[k]) || 0])));
const isCorrectionInvoice = v => !!(v && v.cr);
/* what counts of an invoice for a figure read from its whole state (f): of a correction invoice, after less before */
const signedInvoiceFigure = (v, f) => { if (!isCorrectionInvoice(v)) return f(v); const c = parseJsonOr(v.cr, {}) || {}; return f(Object.assign({}, v, c.now, { cr: null })) - f(Object.assign({}, v, c.was, { cr: null })); };

/* the discount given on the file (surg.m52d) is not in the count of a closed day (countClosedDayInvoice): a state of the books holds it as it was posted. s with the amount a of it, taken of b */
const withCashDiscount = (s, cd) => { const a = Number((cd || {}).a) || 0; return cd ? Object.assign({}, s, { discC: s.discC + a, net: s.net - a, cd: JSON.stringify(cd) }) : s; };
const isDiscountOfFile = async (db, plan) => { const P = await getPlanCashDiscountTerms(db, plan); return !P || P.cap !== null; };

/* the last difference posted for a day → {day, n, was, now} or null; the day's automatic invoice as recorded */
const readLastDifference = async (db, plan, day) => parseJsonOr(((await db.prepare("SELECT cr FROM fin_inv WHERE plan=? AND st='ok' AND cr IS NOT NULL AND json_extract(cr,'$.day')=? ORDER BY no DESC LIMIT 1").bind(plan, day).first()) || {}).cr, null);
const readRecordedDayInvoice = (db, plan, day) => db.prepare("SELECT * FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by='خودکار' AND cr IS NULL ORDER BY no").bind(plan, day).first();
/* what the books hold of a closed day (null: not kept yet), and the statement that keeps it */
/* by: the invoices a person wrote by hand that were taken to hold works of the day (takeHandInvoices); moved: a difference was posted since */
const readBookedRow = async (db, plan, day) => { const v = await db.prepare("SELECT cr, at FROM fin_inv WHERE id=? AND st='now'").bind(bookedStateId(plan, day)).first(), c = parseJsonOr(v && v.cr, null); return c && c.base ? Object.assign(c, { at: v.at }) : null; };
const readBookedState = async (db, plan, day) => (await readBookedRow(db, plan, day) || {}).base || null;
const prepareBookedStateSave = (db, plan, day, base, by, moved) => db.prepare("INSERT OR REPLACE INTO fin_inv (id,no,day,plan,party,lines,total,discC,discD,parts,net,fees,note,by,at,st,doc,cr) VALUES (?,0,?,?,?,'[]',0,0,0,0,0,0,'','خودکار',?,'now','',?)").bind(bookedStateId(plan, day), day, plan, partyOfPlan(plan), nowIso(), JSON.stringify(Object.assign({ day, base }, by && by.length ? { by, moved: moved ? 1 : 0 } : {})));
/* the first correction of a closed day: its count before the correction (fresh) is what the books hold — unless a difference was posted already, or a session or correction of that day
   was only told and left the books as they were (its event): then the recorded invoice is. A day without an automatic invoice (recorded after the closing, or voided before it): nothing.
   So too when a session of that day is in no line of its invoice (recorded after the closing), or when the invoice holds another part of the general discount than is counted now */
const listBilledSessions = L => [...new Set(L.map(l => (/@(S[0-9a-z]+)/.exec(String(l.wk || '')) || [])[1]).filter(Boolean))];
async function findBookedState(db, plan, day, fresh) {
  const cr = await readLastDifference(db, plan, day); if (cr && cr.now) return cr.now;
  const told = await db.prepare("SELECT id FROM events WHERE plan=? AND kind='surgFix' AND title LIKE '%' || ? AND instr(detail, ?)>0 LIMIT 1").bind(plan, UNPOSTED_CORRECTION_TITLE, '(' + formatJalaliDateOrText(day) + ')').first();
  const v = await readRecordedDayInvoice(db, plan, day) || {};
  const S = readInvoiceState(v), billed = listBilledSessions(S.lines);
  return told || !v.id || getInvoiceGlobalDiscount(v) !== getInvoiceGlobalDiscount(Object.assign({ by: 'خودکار' }, fresh)) || (billed.length && listBilledSessions(fresh.lines).some(k => !billed.includes(k))) ? S : await isDiscountOfFile(db, plan) ? withCashDiscount(fresh, parseJsonOr(v.cd, null)) : fresh; }

/* the invoices a person wrote by hand, dated the closed day or later, that may hold works of it without saying so: a line without a work link, or one linked to a work of the day on an
   invoice of another day (a form of the day itself with links is taken off the count already). since: only those written after it */
async function listUnlinkedHandInvoices(db, plan, day, fresh, since) {
  const W = new Set(fresh.lines.map(l => l.wk).filter(Boolean)), pros = fresh.lines.some(l => l.cat === 'p');
  return (await db.prepare("SELECT id, no, day, lines FROM fin_inv WHERE plan=? AND st='ok' AND cr IS NULL AND by<>'خودکار' AND day>=? AND at>? ORDER BY no").bind(plan, day, since || '').all()).results
    .filter(v => (parseJsonOr(v.lines, []) || []).some(l => l && Number(l.qty) > 0 && (l.wk ? v.day !== day && W.has(l.wk) : l.cat !== 'p' || pros))); }
/* what the books hold of a closed day, kept before its correction. Works the books lack are posted with the correction — unless such an invoice of a person was written since: he may have
   billed them there, so they are never posted a second time, only the difference of this correction is. → { by, moved, told: the text that asks to check it, once } */
async function keepBookedState(db, plan, day) {
  let K = await readBookedRow(db, plan, day), told = ''; const NO = V => V.map(v => formatPersianNumber(v.no)).join('، ');
  const gone = K && K.by ? (await db.prepare(`SELECT no FROM fin_inv WHERE st<>'ok' AND id IN (${K.by.map(() => '?').join(',')})`).bind(...K.by).all()).results : [];
  if (gone.length && !K.moved) K = null; /* it was voided and nothing was posted since: as if it had never been there */
  const fresh = await countClosedDayInvoice(db, plan, day); if (!fresh) return K || {};
  let base = K ? K.base : await findBookedState(db, plan, day, fresh), by = K && K.by || [], moved = K && K.moved;
  const H = fresh.total > base.total ? await listUnlinkedHandInvoices(db, plan, day, fresh, K && K.at) : [];
  if (H.length) { told = formatPersianNumber(fresh.total - base.total) + ' تومان از کار روز ' + formatJalaliDateOrText(day) + ' در صورتحساب خودکار نیست و شاید در صورتحساب دستی شماره‌ی ' + NO(H) + ' آمده باشد؛ برای این‌که دو بار حساب نشود دوباره ثبت نشد و فقط تفاوت همین اصلاح حساب شد. به حسابدار بگویید آن را بررسی کند.';
    base = await isDiscountOfFile(db, plan) ? withCashDiscount(fresh, parseJsonOr(base.cd, null)) : fresh; by = [...new Set(by.concat(H.map(v => v.id)))]; moved = 0; }
  else if (gone.length && K) { told = 'صورتحساب دستی شماره‌ی ' + NO(gone) + ' که کار روز ' + formatJalaliDateOrText(day) + ' را داشت باطل شده است و آن کار حالا در حسابداری نیست. به حسابدار خبر بدهید.'; by = []; }
  if (!K || told) await db.batch([prepareBookedStateSave(db, plan, day, base, by, moved), ...(told ? [prepareFinanceEventInsert(db, plan, 'surgFix', 'صورتحساب دستی این پرونده بررسی شود', told, 'خودکار', ''), bumpQueueVersion(db)] : [])]);
  return { by, moved, told }; }

/* the row beside a closed day, first made from the invoice recorded there; counted again from the works of now → its state (null: it cannot be counted) */
async function countClosedDayInvoice(db, plan, day, oth) {
  await initInvoiceLinkColumns(db); const id = closedDayInvoiceId(plan, day);
  if (!await db.prepare('SELECT id FROM fin_inv WHERE id=?').bind(id).first()) {
    /* corrections posted for this day before (the row was lost, e.g. an older backup): their state after the last one */
    const cr = await readLastDifference(db, plan, day), v = await readRecordedDayInvoice(db, plan, day), s = cr && cr.now ? cr.now : readInvoiceState(v || {}), b = v || {};
    await db.prepare(`INSERT OR IGNORE INTO fin_inv (id,no,day,plan,party,pname,nid,phone,pfile,lines,total,discC,discD,parts,net,fees,note,by,at,st,doc,gdT,cd) VALUES (?,0,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'خودکار',?,'now','',?,?)`)
      .bind(id, day, plan, partyOfPlan(plan), b.pname || '', b.nid || '', b.phone || '', b.pfile || '', JSON.stringify(s.lines), ...INVOICE_STATE_FIELDS.map(k => s[k] || 0), s.note || '', nowIso(), s.gdT, s.cd).run(); }
  if (!await rebuildAutoInvoice(db, plan, day, 'خودکار', false, null, false, Object.assign({ late: 1 }, oth ? { oth } : {}))) return null;
  return readInvoiceState(await db.prepare('SELECT * FROM fin_inv WHERE id=?').bind(id).first()); }

/* before a correction is written. null: the day is open (its invoice is simply built again). The state of the books is counted with the amounts as they were billed, was with the typed
   amounts of the session (oth): an amount billed otherwise comes with this correction. lack: what the books miss of the file's cash discount already;
   gd: the general discount the invoices hold; told: keepBookedState */
async function readBooksBeforeCorrection(db, plan, day, oth) {
  if (!await isDayInClosedPeriod(db, day)) return null; const B = { day, oth, was: null, v: null, lack: 0, told: '' };
  try { B.gd = await readHeldGeneralDiscount(db, plan); Object.assign(B, await keepBookedState(db, plan, day));
    B.was = await countClosedDayInvoice(db, plan, day, oth); if (await isDiscountOfFile(db, plan)) B.lack = (await countUnbookedDiscount(db, plan)).rest; } catch (e) { console.error('closed day invoice', e && e.message); }
  try { B.v = await calculateDayWorkValue(db, plan, day); } catch (e) { console.error('closed day value', e && e.message); }
  return B; }

/* the rows of a difference: each changed row as it is now, then as it was with minus */
function listInvoiceDifferenceRows(was, now) {
  const neg = l => { const z = Object.assign({}, l); ['qty', 'amt', 'fee', 'feeNet', 'xfee'].forEach(k => { if (typeof z[k] === 'number') z[k] = -z[k] || 0; }); return z; };
  const key = l => [l.wk || l.ref || l.why || '', l.svc, l.payee || '', l.sp || ''].join('|'), sig = l => [l.qty, l.amt, l.fee, l.feeNet, l.xfee].join('|'), W = was.slice(), P = [], M = [];
  now.forEach(l => { let i = W.findIndex(z => key(z) === key(l) && sig(z) === sig(l)); if (i < 0) i = W.findIndex(z => key(z) === key(l)); const z = i < 0 ? null : W.splice(i, 1)[0]; if (z && sig(z) === sig(l)) return; P.push(l); if (z) M.push(neg(z)); });
  return P.concat(M, W.map(neg)); }

/* n: the number of the session, 0: only the general discount another day let go of (moveGeneralDiscount).
   → {t: gross amount, f: {doctor: share}, warn} of what this correction changed on the automatic invoice (warn: '' when the books hold it already and nothing was posted);
   null when it could not be posted */
async function postCorrectionDifference(db, plan, B, now, n, by, role) {
  const day = B.day, was = await readBookedState(db, plan, day), out = { t: now.total - B.was.total, f: {}, warn: '' }; if (!was) return null;
  const addShares = (f, s, k) => { s.lines.forEach(l => { const d = String(l.sp || l.payee || ''); if (d) f[d] = (f[d] || 0) + k * (Number(l.fee) || 0); }); return f; }; addShares(addShares(out.f, now, 1), B.was, -1);
  const ofFile = await isDiscountOfFile(db, plan), cd0 = ofFile ? parseJsonOr(was.cd, null) : null, before = withCashDiscount(B.was, cd0); now = withCashDiscount(now, cd0);
  const none = !was.lines.length && B.was.lines.length > 0; /* the books hold nothing of this day */
  const lack = B.lack > 0 || (B.lack < 0 && Number((cd0 || {}).a) > 0); /* a discount taken off or given that the books of this day do not follow */
  const earlier = lack || INVOICE_STATE_FIELDS.some(k => before[k] !== was[k]) || listInvoiceDifferenceRows(was.lines, B.was.lines).length > 0; /* earlier corrections of this day the books do not hold yet */
  const rows = listInvoiceDifferenceRows(was.lines, now.lines); if (!rows.length && !lack && INVOICE_STATE_FIELDS.every(k => now[k] === was[k])) return out;
  /* the discount of the corrected work: what the books lack of it with these rows, on this day never below 0 nor above its amount; the rest is a voucher (cashDiscountInvoices) */
  if (ofFile) { const x = await countUnbookedDiscount(db, plan, rows), a0 = Number((cd0 || {}).a) || 0, a = Math.min(Math.max(0, a0 + x.rest), Math.max(a0, now.net + a0)), b = surgeryDiscountLines(rows, await clinicIncomeKeys(db, plan));
    if (cd0 || a) now = withCashDiscount(withCashDiscount(now, cd0 ? { a: -a0 } : null), { a, b: (Number((cd0 || {}).b) || 0) + b, p: x.P ? x.P.pct : (cd0 || {}).p, f: 1 }); }
  const D = Object.fromEntries(INVOICE_STATE_FIELDS.map(k => [k, now[k] - was[k]])); if (!rows.length && !Object.values(D).some(Boolean)) return out;
  const o = await getRow(db, plan), pname = (o && o.name) || '', party = partyOfPlan(plan), set = await readAccountingSettings(db), id = uuid(), today = tehranDay(), A = new Map();
  [[now, 1], [was, -1]].forEach(([s, k]) => listInvoiceVoucherLines(s, party, pname).forEach(l => { const key = l.acc + '|' + (l.party || ''), a = A.get(key) || Object.assign({}, l, { b: 0 }); a.b += k * ((l.dr || 0) - (l.cr || 0)); A.set(key, a); }));
  const L = [...A.values()].filter(a => a.b).map(a => ({ acc: a.acc, party: a.party, pname: a.pname, dr: a.b > 0 ? a.b : 0, cr: a.b < 0 ? -a.b : 0, note: 'تفاوت اصلاح جلسه' })), title = (n ? 'اصلاح جلسه‌ی ' + n : 'تخفیف کلی مشاور،') + ' روز ' + formatJalaliDateOrText(day) + ' (دوره‌ی بسته)';
  const doc = L.length ? buildVoucherStatements(db, { day: today, desc: 'صورتحساب ' + pname + ' — ' + title, src: 'inv', ref: id, by: 'خودکار', lines: L }, set) : { id: '', ops: [] }; if (doc.error) { console.error('correction difference', plan, day, doc.error); return null; }
  const c = [now, was].map(s => parseJsonOr(s.cd, null) || {}), cd = c[0].a || c[1].a || c[0].b || c[1].b ? JSON.stringify({ a: (Number(c[0].a) || 0) - (Number(c[1].a) || 0), b: (Number(c[0].b) || 0) - (Number(c[1].b) || 0), p: c[0].p || c[1].p, ...(c[0].f || c[1].f ? { f: 1 } : {}) }) : null;
  const g = [now, was].map(s => getInvoiceGlobalDiscount(Object.assign({ by: 'خودکار' }, s)) || 0), gd = [now, was].some(s => s.gdT !== null && s.gdT !== '') ? g[0] - g[1] : null, h = (parseJsonOr(o && o.data, {}) || {}).h || {}, f = addShares(addShares({}, now, 1), was, -1);
  const N = {}; (await db.prepare("SELECT id, name FROM fin_payee WHERE kind<>'clinic'").all()).results.forEach(p => { N[p.id] = p.name; }); const F = Object.keys(f).filter(k => N[k] && Math.round(f[k])), money = x => formatPersianNumber(Math.abs(x)) + ' تومان ' + (x > 0 ? 'بیشتر' : 'کمتر');
  const say = fig => (n ? 'این جلسه (' : 'روز دیگر این پرونده که باقی تخفیف کلی مشاور به آن رسید (') + formatJalaliDateOrText(day) + ') در دوره‌ی بسته‌ی حسابداری است' + (none ? ' و کار این روز صورتحسابی نداشت: همه‌ی آن، با این اصلاح،' : ': صورتحساب و دفتر آن روز عوض نشد و تفاوت ' + (n ? 'این اصلاح' : 'آن') + (n && earlier ? '، همراه اصلاح‌های قبلی این روز که در حسابداری نیامده بود،' : '')) + ' با تاریخ امروز ثبت شد' + (D.net ? ': ' + money(D.net) : '') + '.' + (F.length ? ' سهم پزشک هم با تاریخ امروز اصلاح شد: ' + F.map(k => N[k] + (fig ? ' ' + money(Math.round(f[k])) : '')).join('، ') + '.' : '');
  await db.batch([...doc.ops, db.prepare(`INSERT INTO fin_inv (id,no,day,plan,party,pname,nid,phone,pfile,lines,total,discC,discD,parts,net,fees,note,by,at,st,doc,gdT,cd,cr) VALUES (?,${getNextNumberSql('fin_inv')},?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'خودکار',?,'ok',?,?,?,?)`)
    .bind(id, today, plan, party, pname, (o && o.nid) || h.nid || '', h.phone || '', h.file || '', JSON.stringify(rows), ...INVOICE_STATE_FIELDS.map(k => D[k]), title, nowIso(), doc.id, gd, cd, JSON.stringify({ day, n, was, now })), prepareBookedStateSave(db, plan, day, now, B.by, 1),
    prepareFinanceEventInsert(db, plan, 'surgFix', title + ': تفاوت با تاریخ امروز ثبت شد', say(false), by, role), bumpQueueVersion(db)]);
  OUTSIDE_PLAN_TOTALS = null; out.warn = say(role === 'manager'); return out; }

/* after the correction was written → the text for the person who made it ('' when the books did not change) */
async function postBooksAfterCorrection(db, plan, B, n, by, role) {
  let P = null; if (B.was) try { const now = await countClosedDayInvoice(db, plan, B.day, B.oth); if (now) P = await postCorrectionDifference(db, plan, B, now, n, by, role); } catch (e) { console.error('correction difference', e && e.message); }
  let gd = ''; try { gd = await moveGeneralDiscount(db, plan, B.gd, B.day, by, role); } catch (e) { console.error('general discount of another day', e && e.message); }
  const rest = B.v ? await closedDayWarning(db, plan, B.day, B.v, n, by, role, P) : ''; return [B.told, P && P.warn, gd, rest].filter(Boolean).join(' '); }

/* the day is open again and its invoice was built from the works of now: the differences posted for it are in that invoice, so they are voided */
async function dropPostedDifferences(db, plan, day) {
  const V = (await db.prepare("SELECT id, doc FROM fin_inv WHERE plan=? AND st='ok' AND cr IS NOT NULL AND json_extract(cr,'$.day')=?").bind(plan, day).all()).results, lock = (await readAccountingSettings(db)).lockDay || '', why = 'دوره باز شد و تفاوت در صورتحساب همان روز آمد', ops = []; if (lock && day <= lock) return;
  V.forEach(v => ops.push(...(v.doc ? buildVoucherVoidStatements(db, v.doc, 'خودکار', why) : []), db.prepare("UPDATE fin_inv SET st='void', note=COALESCE(note,'')||' — باطل: '||? WHERE id=?").bind(why, v.id)));
  ops.push(db.prepare("DELETE FROM fin_inv WHERE id IN (?,?) AND st='now'").bind(closedDayInvoiceId(plan, day), bookedStateId(plan, day))); await db.batch(ops); if (V.length) OUTSIDE_PLAN_TOTALS = null; }

/* the period of a corrected day is open again and a person opens or writes an invoice of that day: the day's automatic invoice is built first, with the corrections in it — else his
   form, made from the invoice as it was, would hold the works at the old amounts and the posted differences would be lost. → true when the day was built now */
async function bringDifferencesIntoDay(db, plan, day) {
  if (!plan || String(plan).startsWith('x:') || !isDay(day)) return false; await initInvoiceLinkColumns(db);
  const held = () => db.prepare("SELECT id FROM fin_inv WHERE id=? OR (plan=? AND st='ok' AND cr IS NOT NULL AND json_extract(cr,'$.day')=?) LIMIT 1").bind(bookedStateId(plan, day), plan, day).first();
  if (!await held() || await isDayInClosedPeriod(db, day)) return false;
  await rebuildAutoInvoice(db, plan, day, 'خودکار'); await settlePostedDiscount(db, plan, 'خودکار', ''); return !await held(); }
/* finInvSave of a person, for the day of the form and the day the invoice is on now */
async function savePersonInvoice(db, req, role) {
  const x = (req && req.inv) || {}, o = x.id ? await db.prepare('SELECT plan, day FROM fin_inv WHERE id=?').bind(String(x.id)).first() : null; let built = false;
  for (const [plan, day] of [[String(x.plan || ''), x.day], o ? [o.plan, o.day] : []]) if (plan && await bringDifferencesIntoDay(db, plan, day)) built = true;
  if (built) return { ok: false, error: 'جلسه‌ی این روز وقتی دوره بسته بود اصلاح شده و صورتحساب آن حالا به‌روز شد؛ فرم را ببندید و دوباره باز کنید. چیزی ثبت نشد.' };
  return saveInvoice(db, req, role); }
