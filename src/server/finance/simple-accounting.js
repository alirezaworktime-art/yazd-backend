/* -- simple accounting -- */
const EXP_CAT = ['salary', 'rent', 'supply', 'lab', 'implant', 'ads', 'bills', 'equip', 'other'];
/* expAdd — one definition with the patch layers pros2 (the base) and M7 (finance/078: the amount is checked first) */
async function expAdd(db, req, role) {
  { const e = fx7AmtErr(req.e && req.e.amount, 'هزینه'); if (e) return { ok: false, error: e }; } /* M7 */
  const e = req.e || {}, amount = Math.max(0, Math.min(1e13, parseInt(toEnD(e.amount).replace(/[^\d]/g, ''), 10) || 0));
  if (!isDay(e.day)) return { ok: false, error: 'تاریخ را درست وارد کنید.' }; if (!amount) return { ok: false, error: 'مبلغ را وارد کنید.' };
  { const set = await finSet(db); if (set.lockDay && e.day <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' }; }
  const pay = ['cash', 'card', 'bank'].includes(e.pay) ? e.pay : 'cash';
  if (role !== 'accountant') { const hd = await cashHold(db, e.day, pay === 'cash'); if (hd) return { ok: false, error: hd === e.day ? 'صندوق آن روز بسته شده است؛ ثبت یا حذف هزینه‌ی آن روز فقط با حسابدار ممکن است.' : cashHeldMsg(e.day, hd, 'ثبت یا حذف هزینه‌ی') }; }
  await db.batch([...closedCashOps(db, pay === 'cash' ? { [e.day]: -amount } : {}), db.prepare('INSERT INTO exp (id,day,cat,amount,pay,note,by,at,del) VALUES (?,?,?,?,?,?,?,?,0)').bind(uuid(), e.day, EXP_CAT.includes(e.cat) ? e.cat : 'other', amount, pay, tcut(e.note, 300), tcut(req.by, 60), nowIso())]);
  /* fa1 K: a cash expense on a day that was not closed moves the opening of the next closed day (the accountant only: others are refused above) */
  return { ok: true, carry: pay === 'cash' ? await cashCarry(db, e.day) : null };
}
async function expDel(db, req, role) { const row = await db.prepare('SELECT day, pay, amount FROM exp WHERE id=?').bind(String(req.eid || '')).first();
  { const set = await finSet(db); if (row && set.lockDay && row.day <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' };
    if (row && role !== 'accountant') { const hd = await cashHold(db, row.day, row.pay === 'cash'); if (hd) return { ok: false, error: hd === row.day ? 'صندوق آن روز بسته شده است؛ ثبت یا حذف هزینه‌ی آن روز فقط با حسابدار ممکن است.' : cashHeldMsg(row.day, hd, 'ثبت یا حذف هزینه‌ی') }; } }
  const r = (await db.batch([...closedCashOps(db, row && row.pay === 'cash' ? { [row.day]: Number(row.amount) || 0 } : {}, 'EXISTS (SELECT 1 FROM exp WHERE id=? AND del=0)', String(req.eid || '')),
    db.prepare('UPDATE exp SET del=1 WHERE id=? AND del=0').bind(String(req.eid || ''))])).pop(); if (!r.meta.changes) return { ok: false, error: 'پیدا نشد.' };
  return { ok: true, carry: row.pay === 'cash' ? await cashCarry(db, row.day) : null }; /* fa1 K */ }
/* fa1 C: accountant vouchers on the cash account are cash of the box too (not the vouchers finSync writes from the pays / exp / refunds rows or from the close itself, not the opening balance).
   fa1 K: x = 1 a transfer out of the box (to the bank…), x = 2 a transfer into the box, 0 any other voucher; days from..to (both included) */
async function cashAccs(db, cashA, from, to) {
  return (await db.prepare(`SELECT d.no, d.desc, SUM(l.dr) dr, SUM(l.cr) cr, CASE WHEN d.src='xfer' AND SUM(l.cr)>SUM(l.dr) THEN 1 WHEN d.src='xfer' AND SUM(l.dr)>SUM(l.cr) THEN 2 ELSE 0 END x FROM fin_line l JOIN fin_doc d ON d.id=l.doc WHERE l.live=1 AND l.acc=? AND l.day>=? AND l.day<=? AND COALESCE(d.src,'')<>'open' AND NOT (COALESCE(d.by,'')='خودکار' AND COALESCE(d.src,'') IN ('pay','exp','rfd','cash')) GROUP BY d.id ORDER BY d.no`).bind(cashA, from, to).all()).results;
}
function cashAccSum(accs) { const n = v => Number(v) || 0, t = { xOut: 0, xIn: 0, accIn: 0, accOut: 0 };
  for (const m of accs) { if (m.x === 1) t.xOut += n(m.cr) - n(m.dr); else if (m.x === 2) t.xIn += n(m.dr) - n(m.cr); else { t.accIn += n(m.dr); t.accOut += n(m.cr); } } return t; }
/* fa1 K: the net cash of the box over days that were not closed (from..to): cash receipts − cash expenses − cash refunds − transfers out + transfers in ± other vouchers */
async function cashNet(db, cashA, from, to) {
  const a = tehStart(from), b = tehStart(addDays(1, to));
  const [pi, eo, ro] = await db.batch([db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM pays WHERE kind='cash' AND COALESCE(st,'')<>'del' AND at>=? AND at<?`).bind(a, b),
    db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM exp WHERE del=0 AND pay='cash' AND day>=? AND day<=?`).bind(from, to),
    db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE st='paid' AND method='cash' AND paidAt>=? AND paidAt<?`).bind(a, b)]);
  const t = cashAccSum(await cashAccs(db, cashA, from, to)), s = r => Number((r.results[0] || {}).s) || 0;
  return s(pi) - s(eo) - s(ro) - t.xOut + t.xIn + t.accIn - t.accOut;
}
/* fa1 K (owner 2026-12-01: taking the cash to the bank must not show a shortage): the box carries over. Opening of day D = the COUNTED cash of the last closed day
   before D + the net cash of the days between that close and D that were not closed; with no earlier close the opening is 0 (no sum of the whole history), or the
   opening the clerk counted and entered for that first close (req.opening; a first close stored with it keeps it on a re-close without one): first = true. */
async function cashOpen(db, cashA, day, req, row) {
  const prev = await db.prepare(`SELECT day, counted FROM cash WHERE day<? ORDER BY day DESC LIMIT 1`).bind(day).first();
  if (!prev) { const t = req && req.opening != null && String(req.opening).trim() !== '' && !fx7AmtErr(req.opening, '') ? Math.max(0, Math.min(1e13, parseInt(toEnD(req.opening).replace(/[^\d]/g, ''), 10) || 0)) : null;
    /* rev4: a stored opening counts as entered only when the clerk entered it (openIn = 1); a first close without one stored 0 that nobody counted */
    const v = t != null ? t : row && row.opening != null && Number(row.openIn) === 1 ? Number(row.opening) || 0 : null;
    return { opening: v || 0, openSet: v != null, first: true, openDay: '', openCounted: 0, gap: null }; }
  const g0 = addDays(1, prev.day), g1 = addDays(-1, day), net = g0 <= g1 ? await cashNet(db, cashA, g0, g1) : 0;
  return { opening: (Number(prev.counted) || 0) + net, openDay: prev.day, openCounted: Number(prev.counted) || 0, gap: g0 <= g1 ? { from: g0, to: g1, net } : null };
}
async function cashDay(db, req) {
  const day = isDay(req.day) ? req.day : tehranDay(), a = tehStart(day), b = tehStart(addDays(1, day));
  const [py, ex, cl] = await db.batch([db.prepare(`SELECT kind, amount, st, name, at, by, pos FROM pays WHERE at>=? AND at<? AND kind<>'tr' ORDER BY at`).bind(a, b),
    db.prepare(`SELECT * FROM exp WHERE day=? AND del=0 ORDER BY at`).bind(day), db.prepare(`SELECT * FROM cash WHERE day=?`).bind(day)]);
  const rfc = (await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE st='paid' AND method='cash' AND paidAt>=? AND paidAt<?`).bind(a, b).first() || {}).s || 0;
  await finInit(db); const cashA = (await finSet(db)).cashAcc || '1101';
  const accs = await cashAccs(db, cashA, day, day), { xOut, xIn, accIn, accOut } = cashAccSum(accs);
  const sum = f => py.results.filter(p => p.st !== 'del').filter(f).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const cashIn = sum(p => p.kind === 'cash'), cardIn = sum(p => p.kind === 'card'), chq = py.results.filter(p => p.kind === 'chq' && p.st !== 'del'), cashOut = ex.results.filter(e => e.pay === 'cash').reduce((s, e) => s + e.amount, 0) + Number(rfc);
  const o = await cashOpen(db, cashA, day, req, cl.results[0]);
  /* expected = opening + cash in − cash out − transfers out of the box + transfers into the box ± other vouchers (a deposit on the same day or the next day is both right) */
  const r = { ok: true, day, opening: o.opening, first: !!o.first, openSet: !!o.openSet, openDay: o.openDay, openCounted: o.openCounted, gap: o.gap, cashIn, cardIn, chqN: chq.length, chqSum: chq.reduce((s, p) => s + (Number(p.amount) || 0), 0), cashOut, xOut, xIn, accIn, accOut, accX: xOut, accs,
    expected: o.opening + cashIn - cashOut - xOut + xIn + accIn - accOut, pays: py.results, exps: ex.results, closed: cl.results[0] || null };
  await countJointChequesOnce(db, req, r);
  return r;
}
/* a cheque shared by two files has one row in each; the day's cheque count counts it once */
async function countJointChequesOnce(db, req, r) {
  try { if (r.chqN > 1) { await rcmInit(db); const day = isDay(req.day) ? req.day : tehranDay();
    const x = await db.prepare(`SELECT COUNT(*) n, COUNT(DISTINCT grp) g FROM pays WHERE kind='chq' AND st<>'del' AND grp<>'' AND at>=? AND at<?`).bind(tehStart(day), tehStart(addDays(1, day))).first();
    if (x && x.n > x.g) r.chqN -= (x.n - x.g); } } catch (e) { console.error('rcm1 cashDay', e && e.message); }
}
/* cashClose — one definition with the patch layers pros2 (the base) and M7 (finance/078: the counted amount is checked first) */
async function cashClose(db, req, role) {
  { const e = fx7AmtErr(req.counted, 'شمارش صندوق'); if (e) return { ok: false, error: e }; } /* M7 */
  /* rev4: the entered opening is digits only (no "-500000" read as 500000, no "1e6" read as 16) and at most 1e13 */
  if (req.opening != null && String(req.opening).trim() !== '') { const e = fx7AmtErr(req.opening, 'موجودی اول روز');
    if (e || parseInt(toEnD(req.opening).replace(/[^\d]/g, ''), 10) > 1e13) return { ok: false, badOpening: true, error: e || 'مبلغ «موجودی اول روز» درست نیست؛ ' + FX7_AMT_MSG }; }
  { const day0 = isDay(req.day) ? req.day : tehranDay(), set = await finSet(db); if (set.lockDay && day0 <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' };
    if (role !== 'accountant' && await db.prepare('SELECT day FROM cash WHERE day=?').bind(day0).first()) return { ok: false, error: 'صندوق این روز قبلاً بسته شده است؛ بستن دوباره فقط با حسابدار ممکن است.' }; }
  const c = await cashDay(db, req), counted = Math.max(0, parseInt(toEnD(req.counted).replace(/[^\d]/g, ''), 10) || 0);
  /* fa1 K: with the carry-over a transfer to the bank no longer pushes the expected cash below zero. Below zero is an impossible box (a count cannot be negative, so
     the close would post a surplus that does not exist): with an earlier close the records take out more than the box held; with no earlier close (opening taken as 0)
     the box held older cash (e.g. an earlier day's cash taken to the bank today) — that earlier day is closed first with its own count, then this one. */
  /* the first close ever (no earlier close): the opening is not known from the records. Without an entered opening it is 0, which is right only for a box that held no
     older cash; a transfer out of the box (e.g. yesterday's cash taken to the bank today) shows older cash was there, and opening 0 would turn it into a fake surplus
     (income twice, ledger 1101 above the box): refused until the clerk enters the counted opening (0 if the box was empty) or closes the earlier day first. */
  /* also a count above the expected cash when cash was recorded before this day (that older cash in the count would be a fake surplus too); a box with no older
     cash record closes with opening 0 as before (a count below the expected cash is a real shortage whatever the opening: the opening is never below 0) */
  if (c.first && !c.openSet && (c.xOut > 0 || c.expected < 0 || counted > c.expected) && await cashOlder(db, (await finSet(db)).cashAcc || '1101', c.day))
    return { ok: false, needOpening: true, error: 'این اولین بستن صندوق است و ' + (c.xOut > 0 ? 'از صندوق به بانک یا حساب دیگر منتقل شده است' : c.expected < 0 ? 'از صندوق بیشتر از نقد همین روز برداشته شده است' : 'نقد شمرده‌شده بیشتر از نقد همین روز است') + '، پس پول روزهای قبل هم در صندوق بوده است. «موجودی اول روز» (نقد داخل صندوق در شروع این روز؛ اگر خالی بود ۰) را بنویسید، یا اول روزی را که آن پول در صندوق بود با شمارش همان روز ببندید.' };
  if (c.expected < 0) return { ok: false, error: c.first ? 'با این موجودی اول روز، طبق ثبت‌ها از صندوق بیشتر از موجودی آن برداشته شده است (نقد مورد انتظار کمتر از صفر است)؛ صندوق بسته نمی‌شود. موجودی اول روز و ثبت‌های این روز را بررسی کنید.'
    : 'طبق ثبت‌ها از صندوق بیشتر از موجودی آن برداشته شده است (نقد مورد انتظار کمتر از صفر است)؛ صندوق بسته نمی‌شود. دریافت‌ها، هزینه‌ها، انتقال‌ها و سندهای صندوق را با حسابدار بررسی کنید.' };
  /* closing a day changes the opening of the next closed day after it (its counted cash stays: it was counted); only that day, since every later day starts from its own
     close. Rows closed before fa1 K (no stored expected) are not rewritten (cashClose is the accountant's action only: ONLY in finance/049). */
  const cashA = (await finSet(db)).cashAcc || '1101';
  const nx = await db.prepare(`SELECT * FROM cash WHERE day>? ORDER BY day LIMIT 1`).bind(c.day).first();
  let nxt = null;
  if (nx) {
    /* the next day's opening once this close is stored: this day's count + the days between that were not closed */
    const k = await cashCarryCalc(db, cashA, nx, c.day, counted);
    if (k && k.expected < 0) return { ok: false, error: 'با این شمارش، نقد مورد انتظار روز بسته‌شده‌ی بعدی کمتر از صفر می‌شود؛ صندوق بسته نمی‌شود. شمارش این روز و ثبت‌های روزهای بعد را بررسی کنید.' };
    if (k && (k.expected !== Number(nx.expected) || k.diff !== Number(nx.diff))) nxt = k;
  }
  const ops = [db.prepare('INSERT INTO cash (day,cashIn,cardIn,chqN,chqSum,cashOut,counted,diff,note,by,at,opening,xOut,xIn,accIn,accOut,expected,openIn) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(day) DO UPDATE SET cashIn=excluded.cashIn, cardIn=excluded.cardIn, chqN=excluded.chqN, chqSum=excluded.chqSum, cashOut=excluded.cashOut, counted=excluded.counted, diff=excluded.diff, note=excluded.note, by=excluded.by, at=excluded.at, opening=excluded.opening, xOut=excluded.xOut, xIn=excluded.xIn, accIn=excluded.accIn, accOut=excluded.accOut, expected=excluded.expected, openIn=excluded.openIn')
    .bind(c.day, c.cashIn, c.cardIn, c.chqN, c.chqSum, c.cashOut, counted, counted - c.expected, tcut(req.note, 300), tcut(req.by, 60), nowIso(), c.opening, c.xOut, c.xIn, c.accIn, c.accOut, c.expected, c.first ? (c.openSet ? 1 : 0) : null)];
  if (nxt) ops.push(db.prepare('UPDATE cash SET opening=?, expected=?, diff=? WHERE day=?').bind(nxt.opening, nxt.expected, nxt.diff, nxt.day));
  await db.batch(ops);
  return { ok: true, diff: counted - c.expected, expected: c.expected, opening: c.opening, next: nxt };
}
/* fa1 K: a closed day's opening counts the days before it that were not closed (back to the close before them). So a record on such a gap day changes a close that is
   already stored: only the accountant may add / change / delete it (like a record on a closed day), and the next closed day's opening / expected / diff then follow
   (its count stays: it was counted), so ledger 1101 keeps = counted cash and the same money is never both a «کسری» and an expense.
   cashHold: '' or the closed day that holds day d: the day itself when it is closed, or the next closed day after it when that close carries over from a close
   before d (rows closed before fa1 K have no stored opening and never depended on other days; days before the first close are not carried). */
async function cashHold(db, day, cash = true) {
  if (!isDay(day)) return '';
  const r = await db.prepare(`SELECT day, opening, expected FROM cash WHERE day>=? ORDER BY day LIMIT 1`).bind(day).first();
  if (!r) return ''; if (r.day === day) return day;
  if (!cash) return ''; /* rev4: a card / cheque / bank record never touches the box, so only a cash record of a gap day is held (a closed day itself holds every record, as before) */
  if (r.opening == null || r.expected == null) return '';
  return (await db.prepare(`SELECT day FROM cash WHERE day<? LIMIT 1`).bind(day).first()) ? r.day : '';
}
const cashHeldMsg = (day, hd, what) => 'صندوق روز ' + ux2J(hd) + ' بسته شده و موجودی اول آن روز، نقد روز ' + ux2J(day) + ' (که بسته نشده) را هم حساب کرده است؛ ' + what + ' این روز فقط با حسابدار ممکن است.';
/* any cash record (cash receipt, cash expense, cash refund, accountant voucher on the cash account) on a day before `day` */
async function cashOlder(db, cashA, day) {
  const a = tehStart(day), [p, e, r] = await db.batch([db.prepare(`SELECT 1 x FROM pays WHERE kind='cash' AND COALESCE(st,'')<>'del' AND at<? LIMIT 1`).bind(a),
    db.prepare(`SELECT 1 x FROM exp WHERE del=0 AND pay='cash' AND day<? LIMIT 1`).bind(day), db.prepare(`SELECT 1 x FROM refunds WHERE st='paid' AND method='cash' AND paidAt<? LIMIT 1`).bind(a)]);
  return !!(p.results.length || e.results.length || r.results.length || (await cashAccs(db, cashA, '1900-01-01', addDays(-1, day))).length);
}
/* a cash record of a closed day that is added, changed, voided or deleted (payment, expense, refund, a deleted / restored file): the stored expected cash and
   difference of that day move by the same amount and its count stays (it was counted), so ledger 1101 keeps = counted cash. sh = { day: cash in (+) / out (−) }.
   The statements go before the write of the record in the same batch; when (SQL + its values) = this batch really writes it, so a repeated request moves
   nothing. A row closed before fa1 K (no stored expected) is left alone. */
const closedCashOps = (db, sh, when = '', ...v) => Object.keys(sh).filter(d => isDay(d) && sh[d]).map(d => db.prepare('UPDATE cash SET expected=expected+?, diff=counted-(expected+?) WHERE day=? AND expected IS NOT NULL' + (when ? ' AND ' + when : '')).bind(sh[d], sh[d], d, ...v));
/* the carry-over of closed row nx when the close before it is (prevDay, prevCounted): null for a row closed before fa1 K */
async function cashCarryCalc(db, cashA, nx, prevDay, prevCounted) {
  if (!nx || nx.expected == null || nx.opening == null) return null;
  const g0 = addDays(1, prevDay), g1 = addDays(-1, nx.day), open = (Number(prevCounted) || 0) + (g0 <= g1 ? await cashNet(db, cashA, g0, g1) : 0), exp2 = Number(nx.expected) - Number(nx.opening) + open;
  return { day: nx.day, opening: open, expected: exp2, diff: (Number(nx.counted) || 0) - exp2, was: Number(nx.diff) || 0 };
}
/* after a cash record on day d (not closed) changed: the next closed day follows; returns what moved or null */
async function cashCarry(db, day) {
  try {
    if (!isDay(day) || await db.prepare(`SELECT day FROM cash WHERE day=?`).bind(day).first()) return null;
    const nx = await db.prepare(`SELECT * FROM cash WHERE day>? ORDER BY day LIMIT 1`).bind(day).first(); if (!nx) return null;
    const prev = await db.prepare(`SELECT day, counted FROM cash WHERE day<? ORDER BY day DESC LIMIT 1`).bind(nx.day).first(); if (!prev) return null;
    const set = await finSet(db); if (set.lockDay && nx.day <= set.lockDay) return null;
    const k = await cashCarryCalc(db, set.cashAcc || '1101', nx, prev.day, prev.counted);
    if (!k || (k.opening === Number(nx.opening) && k.expected === Number(nx.expected) && k.diff === Number(nx.diff))) return null;
    await db.prepare('UPDATE cash SET opening=?, expected=?, diff=? WHERE day=?').bind(k.opening, k.expected, k.diff, k.day).run(); return k;
  } catch (e) { return null; }
}
/* every closed day after the accounting lock (finSync, when a cash record, a close or a voucher on the cash account changed): catches the records changed by other paths
   (an accountant's voucher or transfer on a gap day, a payment changed on a past day); returns how many rows moved */
async function cashCarryAll(db, cashA) {
  const rows = (await db.prepare(`SELECT day, counted, opening, expected, diff FROM cash ORDER BY day`).all()).results, lock = (await finSet(db)).lockDay || ''; let n = 0;
  for (let i = 1; i < rows.length; i++) { const nx = rows[i]; if (nx.opening == null || nx.expected == null || (lock && nx.day <= lock)) continue;
    const k = await cashCarryCalc(db, cashA, nx, rows[i - 1].day, rows[i - 1].counted);
    if (k && (k.opening !== Number(nx.opening) || k.expected !== Number(nx.expected) || k.diff !== Number(nx.diff))) { await db.prepare('UPDATE cash SET opening=?, expected=?, diff=? WHERE day=?').bind(k.opening, k.expected, k.diff, k.day).run(); n++; } }
  return n;
}
async function accReport(db, req, role) {
  const from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay(), a = tehStart(from), b = tehStart(addDays(1, to));
  const [py, ex, pl, pa] = await db.batch([
    db.prepare(`SELECT kind, amount, st, due, at FROM pays WHERE (kind NOT IN ('chq','tr') AND at>=? AND at<?) OR (kind='chq' AND due>=? AND due<=?)`).bind(a, b, from, to),
    db.prepare(`SELECT cat, amount FROM exp WHERE del=0 AND day>=? AND day<=?`).bind(from, to),
    db.prepare('SELECT 1 WHERE 0'), db.prepare('SELECT 1 WHERE 0')]); /* perf2: these two results were never used */
  const inc = { cash: 0, card: 0, chq: 0, chqWait: 0, chqBounce: 0 };
  for (const p of py.results) { const v = Number(p.amount) || 0; if (p.st === 'del') continue; if (p.kind === 'arc') { inc.arc = (inc.arc || 0) + (p.st === 'ok' ? v : 0); continue; } /* fix6b A6 */ if (p.kind === 'chq') { if (p.st === 'ok') inc.chq += v; else if (p.st === 'bounce') inc.chqBounce += v; else inc.chqWait += v; } else if (p.st === 'ok') inc[p.kind === 'card' ? 'card' : 'cash'] += v; }
  const exp = {}; for (const e of ex.results) exp[e.cat] = (exp[e.cat] || 0) + e.amount;
  { const rf = await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE st='paid' AND paidAt>=? AND paidAt<?`).bind(a, b).first(); if (rf && Number(rf.s)) exp.refund = Number(rf.s); }
  const paid = {}, wait = {}; for (const p of pa.results) { if (p.st === 'ok') paid[p.plan] = (paid[p.plan] || 0) + (Number(p.amount) || 0); else if (p.kind === 'chq' && p.st === 'wait') wait[p.plan] = (wait[p.plan] || 0) + (Number(p.amount) || 0); }
  const { debt, cred } = await fx4Lists(db, role); /* fx4 */
  debt.sort((x, y) => y.rest - x.rest);
  /* walk-in patients (no file, party «x:…») with an unpaid invoice: their open balance in the ledger, a list of its own (not in debt / debtSum) */
  let walk = []; try { await finInit(db); await finSync(db); walk = (await db.prepare(`SELECT MAX(pname) name, SUM(dr)-SUM(cr) rest FROM fin_line WHERE live=1 AND acc='1106' AND party LIKE 'x:%' GROUP BY party HAVING SUM(dr)-SUM(cr)>0 ORDER BY rest DESC`).all()).results; } catch (e) { console.error('accReport walk', e && e.message); }
  const byPos = (await db.prepare(`SELECT COALESCE(pos,'') id, SUM(amount) s, COUNT(*) n FROM pays WHERE kind='card' AND st='ok' AND at>=? AND at<? GROUP BY COALESCE(pos,'') ORDER BY s DESC`).bind(a, b).all()).results;
  return { ok: true, byPos, from, to, inc, exp, debt: debt.slice(0, 300), debtSum: debt.reduce((s, d) => s + d.rest, 0), cred: cred.slice(0, 300), credSum: cred.reduce((s, d) => s + d.credit, 0), walk: walk.slice(0, 300), walkSum: walk.reduce((s, d) => s + d.rest, 0) };
}

