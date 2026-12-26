/* a surgery session corrected inside a closed accounting period: the difference it makes is posted with today's date (owner, 2026-12-24) */
/* The closed day keeps its invoice, its voucher and every amount. What the automatic invoice of that day would be now is kept beside it, on a row of its own that no list or report
   reads (fin_inv.st = 'now'), counted by the same rules as any day (rebuildAutoInvoice). A second such row keeps what the books hold of the day (cr = {day, base, svc}): the state counted
   before the first correction, then the state of the last difference that was posted; svc: the services of works that were missing from the books at some time since (keepMissingServices). Each correction posts the count of now less that state — so a difference that could not be posted
   (books closed up to today) comes with the next one: an invoice of today with + and - rows (fin_inv.cr = {day, n, was, now}) and its balanced voucher, doctor shares included.
   Works a person's invoice holds are only warned of; works missing from the books that such an invoice may hold without a link are told on every save and not posted (listUnbookedWorks). */
const closedDayInvoiceId = (plan, day) => 'now:' + plan + ':' + day, bookedStateId = (plan, day) => 'base:' + plan + ':' + day;
const INVOICE_STATE_FIELDS = ['total', 'discC', 'discD', 'parts', 'net', 'fees'];
/* an invoice as it counts in the books: its lines, amounts and discounts */
const readInvoiceState = v => Object.assign({ lines: parseJsonOr(v.lines, []) || [], note: v.note || '', gdT: v.gdT === undefined ? null : v.gdT, cd: v.cd || null }, Object.fromEntries(INVOICE_STATE_FIELDS.map(k => [k, Number(v[k]) || 0])));
const isCorrectionInvoice = v => !!(v && v.cr);
/* what counts of an invoice for a figure read from its whole state (f): of a correction invoice, after less before */
const signedInvoiceFigure = (v, f) => { if (!isCorrectionInvoice(v)) return f(v); const c = parseJsonOr(v.cr, {}) || {}; return f(Object.assign({}, v, c.now, { cr: null })) - f(Object.assign({}, v, c.was, { cr: null })); };

/* the discount given on the file (surg.m52d) is not in the count of a closed day (countClosedDayInvoice): a state of the books holds it as it was posted. s with the amount a of it, taken of b */
const withCashDiscount = (s, cd) => { const a = Number((cd || {}).a) || 0; return cd ? Object.assign({}, s, { discC: s.discC + a, net: s.net - a, cd: JSON.stringify(cd) }) : s; };
/* the percent of the cash discount that a state of the books holds (0: none) */
const cashPercentOf = s => { const c = parseJsonOr((s || {}).cd, null) || {}; return Number(c.a) > 0 ? Number(c.p) || 0 : 0; };
const isDiscountOfFile = async (db, plan) => { const P = await getPlanCashDiscountTerms(db, plan); return !P || P.cap !== null; };

/* the last difference posted for a day → {day, n, was, now} or null; the day's automatic invoice as recorded */
const readLastDifference = async (db, plan, day) => parseJsonOr(((await db.prepare("SELECT cr FROM fin_inv WHERE plan=? AND st='ok' AND cr IS NOT NULL AND json_extract(cr,'$.day')=? ORDER BY no DESC LIMIT 1").bind(plan, day).first()) || {}).cr, null);
const readRecordedDayInvoice = (db, plan, day) => db.prepare("SELECT * FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by='خودکار' AND cr IS NULL ORDER BY no").bind(plan, day).first();
/* what the books hold of a closed day (base, null: not kept yet) with the services that were missing from them, and the statement that keeps both */
const readBookedDay = async (db, plan, day) => { const c = parseJsonOr(((await db.prepare("SELECT cr FROM fin_inv WHERE id=? AND st='now'").bind(bookedStateId(plan, day)).first()) || {}).cr, null) || {}; return { base: c.base || null, svc: c.svc || [] }; };
const readBookedState = async (db, plan, day) => (await readBookedDay(db, plan, day)).base;
const prepareBookedStateSave = (db, plan, day, base, svc) => db.prepare("INSERT OR REPLACE INTO fin_inv (id,no,day,plan,party,lines,total,discC,discD,parts,net,fees,note,by,at,st,doc,cr) VALUES (?,0,?,?,?,'[]',0,0,0,0,0,0,'','خودکار',?,'now','',?)").bind(bookedStateId(plan, day), day, plan, partyOfPlan(plan), nowIso(), JSON.stringify({ day, base, svc }));
/* the first correction of a closed day: its count before the correction (fresh) is what the books hold — unless a difference was posted already, or a session or correction of that day
   was only told and left the books as they were (its event): then the recorded invoice is. A day without an automatic invoice (recorded after the closing, or voided before it): nothing.
   So too when a session of that day is in no line of its invoice (recorded after the closing), or when the invoice holds another part of the general discount than is counted now.
   The plan's cash discount is of another percent now: the books hold the recorded one */
const listBilledSessions = L => [...new Set(L.map(l => (/@(S[0-9a-z]+)/.exec(String(l.wk || '')) || [])[1]).filter(Boolean))];
async function findBookedState(db, plan, day, fresh) {
  const cr = await readLastDifference(db, plan, day); if (cr && cr.now) return cr.now;
  const told = await db.prepare("SELECT id FROM events WHERE plan=? AND kind='surgFix' AND title LIKE '%' || ? AND instr(detail, ?)>0 LIMIT 1").bind(plan, UNPOSTED_CORRECTION_TITLE, '(' + formatJalaliDateOrText(day) + ')').first();
  const v = await readRecordedDayInvoice(db, plan, day) || {};
  const S = readInvoiceState(v), billed = listBilledSessions(S.lines);
  return told || !v.id || getInvoiceGlobalDiscount(v) !== getInvoiceGlobalDiscount(Object.assign({ by: 'خودکار' }, fresh)) || (billed.length && listBilledSessions(fresh.lines).some(k => !billed.includes(k))) ? S : await isDiscountOfFile(db, plan) ? withCashDiscount(fresh, parseJsonOr(v.cd, null))
    : cashPercentOf(v) && cashPercentOf(fresh) && cashPercentOf(v) !== cashPercentOf(fresh) ? withCashDiscount(withCashDiscount(fresh, { a: -parseJsonOr(fresh.cd, {}).a }), parseJsonOr(v.cd, null)) : fresh; }

/* the works of a closed day that no invoice records as its own: in the state s and not, or with a smaller quantity or amount, in the books → { n: how many, amt: their amount,
   svc: their services, booked: the lines of s without them (a work recorded in part: as it is recorded) } */
function listUnbookedWorks(books, s) {
  const key = l => String(l.wk || l.ref || l.why || l.svc), sum = L => L.reduce((A, l) => { const a = A[key(l)] = A[key(l)] || { qty: 0, amt: 0 }; a.qty += Number(l.qty) || 0; a.amt += Number(l.amt) || 0; return A; }, {});
  const W = sum(books.lines), N = sum(s.lines), K = new Set(Object.keys(N).filter(k => !W[k] || N[k].qty > W[k].qty || N[k].amt > W[k].amt));
  return { n: K.size, amt: [...K].reduce((a, k) => a + Math.max(0, N[k].amt - (W[k] ? W[k].amt : 0)), 0), svc: [...new Set(s.lines.filter(l => K.has(key(l))).map(l => l.svc))], booked: s.lines.filter(l => !K.has(key(l))).concat(books.lines.filter(l => K.has(key(l)))) }; }
/* a person may have billed a missing work by hand as it was at that time, and it is corrected since (another brand, taken out): the services missing in these states of the day are kept
   with the state of the books R, and an invoice with one of them may hold the day's work until it is voided or linked. No amount is kept and nothing counts as billed by it */
async function keepMissingServices(db, plan, day, R, states) {
  const svc = [...new Set(R.svc.concat(...states.map(s => listUnbookedWorks(R.base, s).svc)))]; if (svc.length > R.svc.length) await prepareBookedStateSave(db, plan, day, R.base, svc).run(); }
/* a day an earlier version corrected without posting it: which brand its implants had then is not known, so each of them may be the one billed by hand */
async function listBrandsOfEarlierCorrections(db, plan, day) {
  if (!await db.prepare("SELECT id FROM events WHERE plan=? AND kind='surgFix' AND title LIKE 'اصلاح جلسه‌ی %' || ? AND instr(detail, ?)>0 LIMIT 1").bind(plan, UNPOSTED_CORRECTION_TITLE, '(' + formatJalaliDateOrText(day) + ')').first()) return [];
  const B = new Set(Object.values(BRAND_SURGERY_SERVICES).map(normalizeName)); return (await db.prepare('SELECT id, name FROM fin_svc').all()).results.filter(x => B.has(normalizeName(x.name))).map(x => x.id); }
/* the invoices a person wrote, dated the closed day or later, with a line that is linked to no work and could be a work of that day: its service is one of S (the works of the day, now
   or while they were missing from the books), or it says nothing of the work («متفرقه», a service no longer in the list) */
async function listHandInvoicesOfWorks(db, plan, day, S) {
  const V = (await db.prepare("SELECT no, lines FROM fin_inv WHERE plan=? AND st='ok' AND cr IS NULL AND by<>'خودکار' AND day>=? ORDER BY no").bind(plan, day).all()).results; if (!V.length) return [];
  const N = {}; (await db.prepare('SELECT id, name FROM fin_svc').all()).results.forEach(x => { N[x.id] = normalizeName(x.name); }); const W = new Set(S.map(k => N[k])), misc = normalizeName(MISC_SERVICE);
  return V.filter(v => (parseJsonOr(v.lines, []) || []).some(l => l && !l.wk && Number(l.qty) > 0 && (!N[l.svc] || N[l.svc] === misc || W.has(N[l.svc])))).map(v => v.no); }
const handInvoiceCheckTitle = (NO, day) => 'صورتحساب دستی شماره‌ی ' + NO.map(formatPersianNumber).join('، ') + ' با کارهای روز ' + formatJalaliDateOrText(day) + ' بررسی شود';
/* one event for the same text of the title */
async function addHandInvoiceEvent(db, plan, title, text, by, role) { if (!await db.prepare("SELECT id FROM events WHERE plan=? AND kind='surgFix' AND title=? LIMIT 1").bind(plan, title).first()) await db.batch([prepareFinanceEventInsert(db, plan, 'surgFix', title, text, by, role), bumpQueueVersion(db)]); }
/* works of the day are missing from the books (x: listUnbookedWorks after the correction) and such invoices (NO: their numbers) may hold them: the text that asks to have them checked, with one event for these invoices */
async function askToCheckHandInvoices(db, plan, day, NO, x, by, role) {
  const no = NO.map(formatPersianNumber).join('، '), on = formatJalaliDateOrText(day);
  const text = !x.n ? 'کاری از روز ' + on + ' (دوره‌ی بسته) که در صورتحساب‌های آن روز نیامده بود از جلسه برداشته شد و شاید در صورتحساب دستی شماره‌ی ' + no + ' مانده باشد. به حسابدار خبر بدهید که آن را بررسی کند.'
    : (x.amt ? formatPersianNumber(x.amt) + ' تومان از کار' : 'کاری از') + ' روز ' + on + ' (دوره‌ی بسته) در صورتحساب‌های آن روز نیامده بود و شاید در صورتحساب دستی شماره‌ی ' + no + ' آمده باشد؛ برای این‌که دو بار حساب نشود ثبت نشد. به حسابدار خبر بدهید که آن را بررسی کند.';
  await addHandInvoiceEvent(db, plan, handInvoiceCheckTitle(NO, day), text, by, role); return text; }
/* the state of a closed day with only these lines, each as recorded, and the discounts they take (null: it cannot be counted). The row beside the day stays as it was counted */
async function countLinesOfClosedDay(db, plan, day, lines) {
  if (!lines.length) return readInvoiceState({}); const get = () => db.prepare('SELECT * FROM fin_inv WHERE id=?').bind(closedDayInvoiceId(plan, day)).first(), v = await get();
  const r = await saveInvoice(db, { by: 'خودکار', [CLOSED_DAY_INVOICE_MARK]: true, inv: { id: v.id, day, plan, lines: await keepRecordedAmounts(db, lines), discC: Math.max(0, (Number(v.discC) || 0) - getInvoiceCashDiscount(v)), discD: v.discD, parts: v.parts, pays: [], note: v.note, pfile: v.pfile, nid: v.nid, phone: v.phone } }, 'accountant');
  if (!r.ok) { console.error('closed day lines', plan, day, r.error); return null; } const s = readInvoiceState(await get());
  await db.prepare(`UPDATE fin_inv SET lines=?, note=?, gdT=?, cd=?, ${INVOICE_STATE_FIELDS.map(k => k + '=?').join(', ')} WHERE id=?`).bind(v.lines, v.note, v.gdT, v.cd, ...INVOICE_STATE_FIELDS.map(k => v[k]), v.id).run(); return s; }

/* the row beside a closed day, first made from the invoice recorded there; counted again from the works of now → its state (null: it cannot be counted). cash: with the plan's cash discount of
   now, also when the invoice was recorded without one (followCashTerms) */
async function countClosedDayInvoice(db, plan, day, oth, cash) {
  await initInvoiceLinkColumns(db); const id = closedDayInvoiceId(plan, day);
  if (!await db.prepare('SELECT id FROM fin_inv WHERE id=?').bind(id).first()) {
    /* corrections posted for this day before (the row was lost, e.g. an older backup): their state after the last one */
    const cr = await readLastDifference(db, plan, day), v = await readRecordedDayInvoice(db, plan, day), s = cr && cr.now ? cr.now : readInvoiceState(v || {}), b = v || {};
    await db.prepare(`INSERT OR IGNORE INTO fin_inv (id,no,day,plan,party,pname,nid,phone,pfile,lines,total,discC,discD,parts,net,fees,note,by,at,st,doc,gdT,cd) VALUES (?,0,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'خودکار',?,'now','',?,?)`)
      .bind(id, day, plan, partyOfPlan(plan), b.pname || '', b.nid || '', b.phone || '', b.pfile || '', JSON.stringify(s.lines), ...INVOICE_STATE_FIELDS.map(k => s[k] || 0), s.note || '', nowIso(), s.gdT, s.cd).run(); }
  if (!await rebuildAutoInvoice(db, plan, day, 'خودکار', false, null, false, Object.assign({ late: 1 }, oth ? { oth } : {}, cash ? { cash: 1 } : {}))) return null;
  return readInvoiceState(await db.prepare('SELECT * FROM fin_inv WHERE id=?').bind(id).first()); }

/* before a correction is written. null: the day is open (its invoice is simply built again). The state of the books is counted with the amounts as they were billed, was with the typed
   amounts of the session (oth): an amount billed otherwise comes with this correction. lack: what the books miss of the file's cash discount already;
   gd: the general discount the invoices hold; agreed: set when the plan's own general discount changed (followGeneralDiscount), 'cash': its cash discount (followCashTerms); type: the healings of the day follow a new treatment type (followRecordedHealings); told: works a hand invoice may hold (postCorrectionDifference) */
async function readBooksBeforeCorrection(db, plan, day, oth) {
  if (!await isDayInClosedPeriod(db, day)) return null; const B = { day, oth, was: null, v: null, lack: 0, told: '' };
  try { B.gd = await readHeldGeneralDiscount(db, plan); await initInvoiceLinkColumns(db); const last = await db.prepare('SELECT * FROM fin_inv WHERE id=?').bind(closedDayInvoiceId(plan, day)).first(); /* as counted by the save before */
    if (!await readBookedState(db, plan, day)) { const s = await countClosedDayInvoice(db, plan, day); if (s) { const b = await findBookedState(db, plan, day, s); await prepareBookedStateSave(db, plan, day, b, listUnbookedWorks(b, s).n ? await listBrandsOfEarlierCorrections(db, plan, day) : []).run(); } }
    B.was = await countClosedDayInvoice(db, plan, day, oth); const R = await readBookedDay(db, plan, day); if (R.base) await keepMissingServices(db, plan, day, R, [last && readInvoiceState(last), B.was].filter(Boolean)); if (await isDiscountOfFile(db, plan)) B.lack = (await countUnbookedDiscount(db, plan)).rest; } catch (e) { console.error('closed day invoice', e && e.message); }
  try { B.v = await calculateDayWorkValue(db, plan, day); } catch (e) { console.error('closed day value', e && e.message); }
  return B; }

/* the rows of a difference: each changed row as it is now, then as it was with minus */
function listInvoiceDifferenceRows(was, now) {
  const neg = l => { const z = Object.assign({}, l); ['qty', 'amt', 'fee', 'feeNet', 'xfee'].forEach(k => { if (typeof z[k] === 'number') z[k] = -z[k] || 0; }); return z; };
  const key = l => [l.wk || l.ref || l.why || '', l.svc, l.payee || '', l.sp || ''].join('|'), sig = l => [l.qty, l.amt, l.fee, l.feeNet, l.xfee].join('|'), W = was.slice(), P = [], M = [];
  now.forEach(l => { let i = W.findIndex(z => key(z) === key(l) && sig(z) === sig(l)); if (i < 0) i = W.findIndex(z => key(z) === key(l)); const z = i < 0 ? null : W.splice(i, 1)[0]; if (z && sig(z) === sig(l)) return; P.push(l); if (z) M.push(neg(z)); });
  return P.concat(M, W.map(neg)); }

/* n: the number of the session (B.type: its healings follow a new treatment type), 0: only the general discount another day let go of (moveGeneralDiscount).
   → {t: gross amount, f: {doctor: share}, warn} of what this correction changed on the automatic invoice (warn: '' when the books hold it already and nothing was posted);
   null when it could not be posted. Works that were missing from the books already and may stand on a hand invoice are not posted (held): only what changed on the works the books record is.
   So too a work missing now, when works were missing before (svc) and such an invoice is still there: it may hold them */
async function postCorrectionDifference(db, plan, B, now, n, by, role) {
  const day = B.day, { base: was, svc } = await readBookedDay(db, plan, day), out = { t: now.total - B.was.total, f: {}, warn: '' }; if (!was) return null;
  const addShares = (f, s, k) => { s.lines.forEach(l => { const d = String(l.sp || l.payee || ''); if (d) f[d] = (f[d] || 0) + k * (Number(l.fee) || 0); }); return f; }; addShares(addShares(out.f, now, 1), B.was, -1);
  let held = false, kept = []; if (svc.length || listUnbookedWorks(was, B.was).n) { const NO = await listHandInvoicesOfWorks(db, plan, day, B.was.lines.concat(now.lines).map(l => l.svc).concat(svc)), x = listUnbookedWorks(was, now); if (NO.length) {
    kept = svc; if (n && (x.n || listUnbookedWorks(was, B.was).n)) B.told = await askToCheckHandInvoices(db, plan, day, NO, x, by, role); if (x.n) { held = true; now = await countLinesOfClosedDay(db, plan, day, x.booked); if (!now) return out; } } }
  const ofFile = await isDiscountOfFile(db, plan), cd0 = ofFile ? parseJsonOr(was.cd, null) : null, before = withCashDiscount(B.was, cd0); now = withCashDiscount(now, cd0);
  const none = !was.lines.length && B.was.lines.length > 0; /* the books hold nothing of this day */
  const lack = B.lack > 0 || (B.lack < 0 && Number((cd0 || {}).a) > 0); /* a discount taken off or given that the books of this day do not follow */
  const earlier = lack || (!held && (INVOICE_STATE_FIELDS.some(k => before[k] !== was[k]) || listInvoiceDifferenceRows(was.lines, B.was.lines).length > 0)); /* earlier corrections of this day the books do not hold yet */
  const rows = listInvoiceDifferenceRows(was.lines, now.lines); if (!rows.length && !lack && INVOICE_STATE_FIELDS.every(k => now[k] === was[k])) return out;
  /* the discount of the corrected work: what the books lack of it with these rows, on this day never below 0 nor above its amount; the rest is a voucher (cashDiscountInvoices) */
  if (ofFile) { const x = await countUnbookedDiscount(db, plan, rows), a0 = Number((cd0 || {}).a) || 0, a = Math.min(Math.max(0, a0 + x.rest), Math.max(a0, now.net + a0)), b = surgeryDiscountLines(rows, await clinicIncomeKeys(db, plan));
    if (cd0 || a) now = withCashDiscount(withCashDiscount(now, cd0 ? { a: -a0 } : null), { a, b: (Number((cd0 || {}).b) || 0) + b, p: x.P ? x.P.pct : (cd0 || {}).p, f: 1 }); }
  const D = Object.fromEntries(INVOICE_STATE_FIELDS.map(k => [k, now[k] - was[k]])); if (!rows.length && !Object.values(D).some(Boolean)) return out;
  const o = await getRow(db, plan), pname = (o && o.name) || '', party = partyOfPlan(plan), set = await readAccountingSettings(db), id = uuid(), today = tehranDay(), A = new Map();
  [[now, 1], [was, -1]].forEach(([s, k]) => listInvoiceVoucherLines(s, party, pname).forEach(l => { const key = l.acc + '|' + (l.party || ''), a = A.get(key) || Object.assign({}, l, { b: 0 }); a.b += k * ((l.dr || 0) - (l.cr || 0)); A.set(key, a); }));
  const L = [...A.values()].filter(a => a.b).map(a => ({ acc: a.acc, party: a.party, pname: a.pname, dr: a.b > 0 ? a.b : 0, cr: a.b < 0 ? -a.b : 0, note: 'تفاوت اصلاح جلسه' })), title = (B.type ? 'هیلینگ با تغییر نوع درمان،' : n ? 'اصلاح جلسه‌ی ' + n : B.agreed === 'cash' ? 'تخفیف نقدی طرح،' : 'تخفیف کلی مشاور،') + ' روز ' + formatJalaliDateOrText(day) + ' (دوره‌ی بسته)';
  const doc = L.length ? buildVoucherStatements(db, { day: today, desc: 'صورتحساب ' + pname + ' — ' + title, src: 'inv', ref: id, by: 'خودکار', lines: L }, set) : { id: '', ops: [] }; if (doc.error) { console.error('correction difference', plan, day, doc.error); return null; }
  const c = [now, was].map(s => parseJsonOr(s.cd, null) || {}), cd = c[0].a || c[1].a || c[0].b || c[1].b ? JSON.stringify({ a: (Number(c[0].a) || 0) - (Number(c[1].a) || 0), b: (Number(c[0].b) || 0) - (Number(c[1].b) || 0), p: c[0].p || c[1].p, ...(c[0].f || c[1].f ? { f: 1 } : {}) }) : null;
  const g = [now, was].map(s => getInvoiceGlobalDiscount(Object.assign({ by: 'خودکار' }, s)) || 0), gd = [now, was].some(s => s.gdT !== null && s.gdT !== '') ? g[0] - g[1] : null, h = (parseJsonOr(o && o.data, {}) || {}).h || {}, f = addShares(addShares({}, now, 1), was, -1);
  const N = {}; (await db.prepare("SELECT id, name FROM fin_payee WHERE kind<>'clinic'").all()).results.forEach(p => { N[p.id] = p.name; }); const F = Object.keys(f).filter(k => N[k] && Math.round(f[k])), money = x => formatPersianNumber(Math.abs(x)) + ' تومان ' + (x > 0 ? 'بیشتر' : 'کمتر');
  const say = fig => (B.type ? 'روزی از این پرونده که هیلینگ آن با تغییر نوع درمان عوض شد (' : n ? 'این جلسه (' : B.agreed ? 'روزی از این پرونده که ' + (B.agreed === 'cash' ? 'تخفیف نقدی' : 'تخفیف کلی مشاور') + ' آن با تغییر طرح عوض شد (' : 'روز دیگر این پرونده که باقی تخفیف کلی مشاور به آن رسید (') + formatJalaliDateOrText(day) + ') در دوره‌ی بسته‌ی حسابداری است' + (none ? ' و کار این روز صورتحسابی نداشت: همه‌ی آن، با این اصلاح،' : ': صورتحساب و دفتر آن روز عوض نشد و تفاوت ' + (n ? 'این اصلاح' : 'آن') + (n && earlier ? '، همراه اصلاح‌های قبلی این روز که در حسابداری نیامده بود،' : '')) + ' با تاریخ امروز ثبت شد' + (D.net ? ': ' + money(D.net) : '') + '.' + (F.length ? ' سهم پزشک هم با تاریخ امروز اصلاح شد: ' + F.map(k => N[k] + (fig ? ' ' + money(Math.round(f[k])) : '')).join('، ') + '.' : '');
  await db.batch([...doc.ops, db.prepare(`INSERT INTO fin_inv (id,no,day,plan,party,pname,nid,phone,pfile,lines,total,discC,discD,parts,net,fees,note,by,at,st,doc,gdT,cd,cr) VALUES (?,${getNextNumberSql('fin_inv')},?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'خودکار',?,'ok',?,?,?,?)`)
    .bind(id, today, plan, party, pname, (o && o.nid) || h.nid || '', h.phone || '', h.file || '', JSON.stringify(rows), ...INVOICE_STATE_FIELDS.map(k => D[k]), title, nowIso(), doc.id, gd, cd, JSON.stringify({ day, n, was, now })), prepareBookedStateSave(db, plan, day, now, kept),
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

/* the day is open again: do works missing from the books stand, perhaps, on a hand invoice without a link (as postCorrectionDifference asks for a closed day)? was: the state of the books
   (of a day without a kept state, corrected by an earlier version: its recorded invoice, when recorded is asked for).
   → null, or { x: listUnbookedWorks (n 0: none is missing now, the services that were are still kept), S: the services such an invoice may have, NO: the numbers of those invoices, svc } */
async function findWorksHeldByHand(db, plan, day, recorded) {
  const R = await readBookedDay(db, plan, day), was = R.base || (await readLastDifference(db, plan, day) || {}).now || (recorded ? readInvoiceState(await readRecordedDayInvoice(db, plan, day) || {}) : null); if (!was) return null;
  const now = await countClosedDayInvoice(db, plan, day); if (!now) return null; const x = listUnbookedWorks(was, now); if (!x.n && !R.svc.length) return null;
  const S = now.lines.map(l => l.svc).concat(R.svc), NO = await listHandInvoicesOfWorks(db, plan, day, S); return NO.length ? { x, S, NO, svc: [...new Set(R.svc.concat(x.svc))] } : null; }
/* the automatic invoice of an open day with only the works the books hold (lines), the differences posted for it in it: the sum of the books stays. The state of the books is kept, so the
   works that are missing are still known. again: build it also when its lines are the same (its discount changed). → true when the day was built now, false when nothing had to change */
async function bringBookedWorksIntoDay(db, plan, day, lines, svc, again) {
  const v = await readRecordedDayInvoice(db, plan, day), had = readInvoiceState(v || {}); if (!again && !await readLastDifference(db, plan, day) && !listInvoiceDifferenceRows(had.lines, lines).length) return false;
  if (lines.length) { const o = await getRow(db, plan), h = (parseJsonOr(o && o.data, {}) || {}).h || {}, r = await saveInvoice(db, { by: 'خودکار', inv: { id: v ? v.id : '', day, plan, lines: await keepRecordedAmounts(db, lines), discC: Math.max(0, had.discC - getInvoiceCashDiscount(v)), discD: had.discD, parts: had.parts, pays: [], note: v ? v.note : 'ثبت خودکار از کارهای روز', pfile: v ? v.pfile : h.file || '', nid: (o && o.nid) || h.nid || '', phone: h.phone || '' } }, 'accountant'); if (!r.ok) { console.error('booked works of an opened day', plan, day, r.error); return false; } }
  else if (v) await db.batch([...(v.doc ? buildVoucherVoidStatements(db, v.doc, 'خودکار', 'کارهای روز حذف شد') : []), db.prepare("UPDATE fin_inv SET st='void', note=COALESCE(note,'')||' — باطل: کارهای روز حذف شد' WHERE id=?").bind(v.id)]);
  await dropPostedDifferences(db, plan, day); await prepareBookedStateSave(db, plan, day, readInvoiceState(await readRecordedDayInvoice(db, plan, day) || {}), svc).run(); return true; }
/* the period of a corrected day is open again and a person opens or writes an invoice of that day: the day's automatic invoice is built first, with the corrections in it — else his
   form, made from the invoice as it was, would hold the works at the old amounts and the posted differences would be lost. Works that may stand on a hand invoice are not posted here
   either. → { built: true when the day was built now, held: such works, missing now (findWorksHeldByHand), or null } */
async function bringDifferencesIntoDay(db, plan, day) {
  const x = await buildDayWithDifferences(db, plan, day); if (x.done) await settlePostedDiscount(db, plan, 'خودکار', ''); return { built: x.built, held: x.held }; }
/* the building alone; done: the cash discount of the file is to be settled after it */
async function buildDayWithDifferences(db, plan, day) {
  const none = { built: false, held: null, done: false }; if (!plan || String(plan).startsWith('x:') || !isDay(day)) return none; await initInvoiceLinkColumns(db);
  const kept = () => db.prepare("SELECT id FROM fin_inv WHERE id=? OR (plan=? AND st='ok' AND cr IS NOT NULL AND json_extract(cr,'$.day')=?) LIMIT 1").bind(bookedStateId(plan, day), plan, day).first();
  if (!await kept() || await isDayInClosedPeriod(db, day)) return none;
  const held = await findWorksHeldByHand(db, plan, day); let built;
  if (held) built = await bringBookedWorksIntoDay(db, plan, day, held.x.booked, held.svc); else await rebuildAutoInvoice(db, plan, day, 'خودکار');
  return { built: held ? built : !await kept(), held: held && held.x.n ? held : null, done: !held || built || !held.x.n }; }
/* days of the file in an open period with a difference posted while they were closed because the plan's cash discount was given, taken off or of another percent (followCashTerms): the invoice of such
   a day is still without the new terms, so counting its discount again would take what the difference holds a second time. They are built with their differences first */
async function buildDaysOfPostedCashTerms(db, plan) {
  const L = (await db.prepare("SELECT cr FROM fin_inv WHERE plan=? AND st='ok' AND cr IS NOT NULL").bind(plan).all()).results.map(v => parseJsonOr(v.cr, {}) || {});
  for (const day of [...new Set(L.filter(c => cashPercentOf(c.was) !== cashPercentOf(c.now)).map(c => c.day))].sort()) await buildDayWithDifferences(db, plan, day); }
/* another day let go of a part of the general discount (moveGeneralDiscount) and this open day takes it: its invoice is built again. Works that may stand on a hand invoice are not
   brought in by that: only the works the books hold are built, and the accountant is asked to check. → the text of that, '' without such works */
async function rebuildOpenDayForDiscount(db, plan, day, by, role) {
  const build = () => rebuildAutoInvoice(db, plan, day, by, false, null, false, { gd: 1 });
  if (!await db.prepare("SELECT id FROM fin_inv WHERE plan=? AND st='ok' AND cr IS NULL AND by<>'خودکار' AND day>=? LIMIT 1").bind(plan, day).first()) { await build(); return ''; }
  await initInvoiceLinkColumns(db); const kept = await readBookedState(db, plan, day), held = await findWorksHeldByHand(db, plan, day, true);
  if (!held) { if (!kept) await db.prepare("DELETE FROM fin_inv WHERE id=? AND st='now'").bind(closedDayInvoiceId(plan, day)).run(); await build(); return ''; }
  await bringBookedWorksIntoDay(db, plan, day, held.x.booked, held.svc, true); return held.x.n ? tellHeldWorks(db, plan, day, held, false, by, role) : ''; }
/* the works of an opened day that may stand on a hand invoice: the text for the accountant, with one event. posted: a person saved an invoice of that day and the works are in the books now */
async function tellHeldWorks(db, plan, day, held, posted, by, role) {
  const no = held.NO.map(formatPersianNumber).join('، '), on = formatJalaliDateOrText(day), amt = held.x.amt ? formatPersianNumber(held.x.amt) + ' تومان از کار' : 'کاری از';
  const title = posted ? 'کارهای روز ' + on + ' شاید در صورتحساب دستی شماره‌ی ' + no + ' هم حساب شده باشد' : handInvoiceCheckTitle(held.NO, day);
  const text = posted ? amt + ' روز ' + on + ' که پیش از این در صورتحساب‌های آن روز نبود حالا در آن‌ها ثبت شد و شاید در صورتحساب دستی شماره‌ی ' + no + ' هم باشد، یعنی دو بار حساب شده باشد. حسابدار آن را بررسی کند: اگر همان کارهاست، ردیف‌هایش به کارهای آن روز وصل شود یا باطل شود.'
    : amt + ' روز ' + on + ' در صورتحساب‌های آن روز نیست و شاید در صورتحساب دستی شماره‌ی ' + no + ' آمده باشد؛ برای این‌که دو بار حساب نشود ثبت نشد. حسابدار آن را بررسی کند: اگر همان کارهاست، اول تاریخش همین روز شود و بعد ردیف‌هایش به کارها وصل شود، یا باطل شود.';
  await addHandInvoiceEvent(db, plan, title, text, by, role); return text; }
/* finInvSave of a person, for the day of the form and the day the invoice is on now */
async function savePersonInvoice(db, req, role) {
  const x = (req && req.inv) || {}, o = x.id ? await db.prepare('SELECT plan, day FROM fin_inv WHERE id=?').bind(String(x.id)).first() : null, H = []; let built = false;
  for (const [plan, day] of [[String(x.plan || ''), x.day], o ? [o.plan, o.day] : []]) if (plan && !H.some(z => z.plan === plan && z.day === day)) { const b = await bringDifferencesIntoDay(db, plan, day); if (b.built) built = true; if (b.held) H.push({ plan, day, held: b.held }); }
  if (built) return { ok: false, error: 'جلسه‌ی این روز وقتی دوره بسته بود اصلاح شده و صورتحساب آن حالا به‌روز شد؛ فرم را ببندید و دوباره باز کنید. چیزی ثبت نشد.' };
  const r = await saveInvoice(db, req, role), T = [];
  if (r && r.ok) for (const { plan, day, held } of H) { const NO = await listHandInvoicesOfWorks(db, plan, day, held.S); if (NO.length) T.push(await tellHeldWorks(db, plan, day, Object.assign({}, held, { NO }), !await db.prepare('SELECT id FROM fin_inv WHERE id=?').bind(bookedStateId(plan, day)).first(), trimToLength(req.by, 60), role)); }
  if (T.length) r.warn = T.join(' '); return r; }
