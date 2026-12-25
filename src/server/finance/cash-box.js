/* the cash box: its count per day, closing a day, and carrying a change to the closed days after it */
/* accountant vouchers on the cash account are cash of the box too (not the vouchers syncVouchers writes from the pays / exp / refunds rows or from the close itself, not the opening balance).
   fa1 K: x = 1 a transfer out of the box (to the bank…), x = 2 a transfer into the box, 0 any other voucher; days from..to (both included) */
async function cashAccs(db, cashA, from, to) {
  return (await db.prepare(`SELECT d.no, d.desc, SUM(l.dr) dr, SUM(l.cr) cr, CASE WHEN d.src='xfer' AND SUM(l.cr)>SUM(l.dr) THEN 1 WHEN d.src='xfer' AND SUM(l.dr)>SUM(l.cr) THEN 2 ELSE 0 END x FROM fin_line l JOIN fin_doc d ON d.id=l.doc WHERE l.live=1 AND l.acc=? AND l.day>=? AND l.day<=? AND COALESCE(d.src,'')<>'open' AND NOT (COALESCE(d.by,'')='خودکار' AND COALESCE(d.src,'') IN ('pay','exp','rfd','cash')) GROUP BY d.id ORDER BY d.no`).bind(cashA, from, to).all()).results;
}
function cashAccSum(accs) { const n = v => Number(v) || 0, t = { xOut: 0, xIn: 0, accIn: 0, accOut: 0 };
  for (const m of accs) { if (m.x === 1) t.xOut += n(m.cr) - n(m.dr); else if (m.x === 2) t.xIn += n(m.dr) - n(m.cr); else { t.accIn += n(m.dr); t.accOut += n(m.cr); } } return t; }
/* fa1 K: the net cash of the box over days that were not closed (from..to): cash receipts − cash expenses − cash refunds − transfers out + transfers in ± other vouchers */
async function cashNet(db, cashA, from, to) {
  const a = getTehranDayStartIso(from), b = getTehranDayStartIso(addDays(1, to));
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
  if (!prev) { const t = req && req.opening != null && String(req.opening).trim() !== '' && !getAmountError(req.opening, '') ? Math.max(0, Math.min(1e13, parseInt(toEnglishDigits(req.opening).replace(/[^\d]/g, ''), 10) || 0)) : null;
    /* rev4: a stored opening counts as entered only when the clerk entered it (openIn = 1); a first close without one stored 0 that nobody counted */
    const v = t != null ? t : row && row.opening != null && Number(row.openIn) === 1 ? Number(row.opening) || 0 : null;
    return { opening: v || 0, openSet: v != null, first: true, openDay: '', openCounted: 0, gap: null }; }
  const g0 = addDays(1, prev.day), g1 = addDays(-1, day), net = g0 <= g1 ? await cashNet(db, cashA, g0, g1) : 0;
  return { opening: (Number(prev.counted) || 0) + net, openDay: prev.day, openCounted: Number(prev.counted) || 0, gap: g0 <= g1 ? { from: g0, to: g1, net } : null };
}
async function cashDay(db, req) {
  const day = isDay(req.day) ? req.day : tehranDay(), a = getTehranDayStartIso(day), b = getTehranDayStartIso(addDays(1, day));
  const [py, ex, cl] = await db.batch([db.prepare(`SELECT kind, amount, st, name, at, by, pos FROM pays WHERE at>=? AND at<? AND kind<>'tr' ORDER BY at`).bind(a, b),
    db.prepare(`SELECT * FROM exp WHERE day=? AND del=0 ORDER BY at`).bind(day), db.prepare(`SELECT * FROM cash WHERE day=?`).bind(day)]);
  const rfc = (await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE st='paid' AND method='cash' AND paidAt>=? AND paidAt<?`).bind(a, b).first() || {}).s || 0;
  await initFinance(db); const cashA = (await readAccountingSettings(db)).cashAcc || '1101';
  const accs = await cashAccs(db, cashA, day, day), { xOut, xIn, accIn, accOut } = cashAccSum(accs);
  const sum = f => py.results.filter(p => p.st !== 'del').filter(f).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const cashIn = sum(p => p.kind === 'cash'), cardIn = sum(p => p.kind === 'card'), chq = py.results.filter(p => p.kind === 'chq' && p.st !== 'del'), cashOut = ex.results.filter(e => e.pay === 'cash').reduce((s, e) => s + e.amount, 0) + Number(rfc);
  const o = await cashOpen(db, cashA, day, req, cl.results[0]);
  /* expected = opening + cash in − cash out − transfers out of the box + transfers into the box ± other vouchers (a deposit on the same day or the next day is both right) */
  const expected = o.opening + cashIn - cashOut - xOut + xIn + accIn - accOut, st = cl.results[0] || null;
  /* a record dated on a closed day moves that day's stored expected cash and difference (closedCashOps, closedCashVoucherOps), not the rows its close stored. While
     the stored close is in step with the records (the same opening and expected cash) the closed day is given with today's rows, so its table adds up to its
     expected cash; a close the records have left behind keeps the rows of its close (the page then says the day must be closed again) */
  const closed = st && st.expected != null && Number(st.expected) === expected && Number(st.opening) === o.opening ? Object.assign({}, st, { cashIn, cashOut, xOut, xIn, accIn, accOut }) : st;
  const r = { ok: true, day, opening: o.opening, first: !!o.first, openSet: !!o.openSet, openDay: o.openDay, openCounted: o.openCounted, gap: o.gap, cashIn, cardIn, chqN: chq.length, chqSum: chq.reduce((s, p) => s + (Number(p.amount) || 0), 0), cashOut, xOut, xIn, accIn, accOut, accX: xOut, accs,
    expected, pays: py.results, exps: ex.results, closed };
  await countJointChequesOnce(db, req, r);
  return r;
}
/* a cheque shared by two files has one row in each; the day's cheque count counts it once */
async function countJointChequesOnce(db, req, r) {
  try { if (r.chqN > 1) { await initJointPayments(db); const day = isDay(req.day) ? req.day : tehranDay();
    const x = await db.prepare(`SELECT COUNT(*) n, COUNT(DISTINCT grp) g FROM pays WHERE kind='chq' AND st<>'del' AND grp<>'' AND at>=? AND at<?`).bind(getTehranDayStartIso(day), getTehranDayStartIso(addDays(1, day))).first();
    if (x && x.n > x.g) r.chqN -= (x.n - x.g); } } catch (e) { console.error('rcm1 cashDay', e && e.message); }
}
/* closes the cash day; the counted amount is checked first */
async function cashClose(db, req, role) {
  { const e = getAmountError(req.counted, 'شمارش صندوق'); if (e) return { ok: false, error: e }; }
  /* rev4: the entered opening is digits only (no "-500000" read as 500000, no "1e6" read as 16) and at most 1e13 */
  if (req.opening != null && String(req.opening).trim() !== '') { const e = getAmountError(req.opening, 'موجودی اول روز');
    if (e || parseInt(toEnglishDigits(req.opening).replace(/[^\d]/g, ''), 10) > 1e13) return { ok: false, badOpening: true, error: e || 'مبلغ «موجودی اول روز» درست نیست؛ ' + INVALID_AMOUNT_ERROR }; }
  { const day0 = isDay(req.day) ? req.day : tehranDay(), set = await readAccountingSettings(db); if (set.lockDay && day0 <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' };
    if (role !== 'accountant' && await db.prepare('SELECT day FROM cash WHERE day=?').bind(day0).first()) return { ok: false, error: 'صندوق این روز قبلاً بسته شده است؛ بستن دوباره فقط با حسابدار ممکن است.' }; }
  const c = await cashDay(db, req), counted = Math.max(0, parseInt(toEnglishDigits(req.counted).replace(/[^\d]/g, ''), 10) || 0);
  /* with the carry-over a transfer to the bank does not push the expected cash below zero. Below zero is an impossible box (a count cannot be negative, so
     the close would post a surplus that does not exist): with an earlier close the records take out more than the box held; with no earlier close (opening taken as 0)
     the box held older cash (e.g. an earlier day's cash taken to the bank today) — that earlier day is closed first with its own count, then this one. */
  /* the first close ever (no earlier close): the opening is not known from the records. Without an entered opening it is 0, which is right only for a box that held no
     older cash; a transfer out of the box (e.g. yesterday's cash taken to the bank today) shows older cash was there, and opening 0 would turn it into a fake surplus
     (income twice, ledger 1101 above the box): refused until the clerk enters the counted opening (0 if the box was empty) or closes the earlier day first. */
  /* also a count above the expected cash when cash was recorded before this day (that older cash in the count would be a fake surplus too); a box with no older
     cash record closes with opening 0 as before (a count below the expected cash is a real shortage whatever the opening: the opening is never below 0) */
  if (c.first && !c.openSet && (c.xOut > 0 || c.expected < 0 || counted > c.expected) && await cashOlder(db, (await readAccountingSettings(db)).cashAcc || '1101', c.day))
    return { ok: false, needOpening: true, error: 'این اولین بستن صندوق است و ' + (c.xOut > 0 ? 'از صندوق به بانک یا حساب دیگر منتقل شده است' : c.expected < 0 ? 'از صندوق بیشتر از نقد همین روز برداشته شده است' : 'نقد شمرده‌شده بیشتر از نقد همین روز است') + '، پس پول روزهای قبل هم در صندوق بوده است. «موجودی اول روز» (نقد داخل صندوق در شروع این روز؛ اگر خالی بود ۰) را بنویسید، یا اول روزی را که آن پول در صندوق بود با شمارش همان روز ببندید.' };
  if (c.expected < 0) return { ok: false, error: c.first ? 'با این موجودی اول روز، طبق ثبت‌ها از صندوق بیشتر از موجودی آن برداشته شده است (نقد مورد انتظار کمتر از صفر است)؛ صندوق بسته نمی‌شود. موجودی اول روز و ثبت‌های این روز را بررسی کنید.'
    : 'طبق ثبت‌ها از صندوق بیشتر از موجودی آن برداشته شده است (نقد مورد انتظار کمتر از صفر است)؛ صندوق بسته نمی‌شود. دریافت‌ها، هزینه‌ها، انتقال‌ها و سندهای صندوق را با حسابدار بررسی کنید.' };
  /* closing a day changes the opening of the next closed day after it (its counted cash stays: it was counted); only that day, since every later day starts from its own
     close. Rows closed before fa1 K (no stored expected) are not rewritten (cashClose is the accountant's action only). */
  const cashA = (await readAccountingSettings(db)).cashAcc || '1101';
  const nx = await db.prepare(`SELECT * FROM cash WHERE day>? ORDER BY day LIMIT 1`).bind(c.day).first();
  let nxt = null;
  if (nx) {
    /* the next day's opening once this close is stored: this day's count + the days between that were not closed */
    const k = await cashCarryCalc(db, cashA, nx, c.day, counted);
    if (k && k.expected < 0) return { ok: false, error: 'با این شمارش، نقد مورد انتظار روز بسته‌شده‌ی بعدی کمتر از صفر می‌شود؛ صندوق بسته نمی‌شود. شمارش این روز و ثبت‌های روزهای بعد را بررسی کنید.' };
    if (k && k.moves) nxt = k;
  }
  const ops = [db.prepare('INSERT INTO cash (day,cashIn,cardIn,chqN,chqSum,cashOut,counted,diff,note,by,at,opening,xOut,xIn,accIn,accOut,expected,openIn) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(day) DO UPDATE SET cashIn=excluded.cashIn, cardIn=excluded.cardIn, chqN=excluded.chqN, chqSum=excluded.chqSum, cashOut=excluded.cashOut, counted=excluded.counted, diff=excluded.diff, note=excluded.note, by=excluded.by, at=excluded.at, opening=excluded.opening, xOut=excluded.xOut, xIn=excluded.xIn, accIn=excluded.accIn, accOut=excluded.accOut, expected=excluded.expected, openIn=excluded.openIn, laterVouchers=NULL')
    .bind(c.day, c.cashIn, c.cardIn, c.chqN, c.chqSum, c.cashOut, counted, counted - c.expected, trimToLength(req.note, 300), trimToLength(req.by, 60), nowIso(), c.opening, c.xOut, c.xIn, c.accIn, c.accOut, c.expected, c.first ? (c.openSet ? 1 : 0) : null)];
  if (nxt) ops.push(cashCarryOp(db, nxt));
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
const cashHeldMsg = (day, hd, what) => 'صندوق روز ' + formatJalaliDateOrText(hd) + ' بسته شده و موجودی اول آن روز، نقد روز ' + formatJalaliDateOrText(day) + ' (که بسته نشده) را هم حساب کرده است؛ ' + what + ' این روز فقط با حسابدار ممکن است.';
/* any cash record (cash receipt, cash expense, cash refund, accountant voucher on the cash account) on a day before `day` */
async function cashOlder(db, cashA, day) {
  const a = getTehranDayStartIso(day), [p, e, r] = await db.batch([db.prepare(`SELECT 1 x FROM pays WHERE kind='cash' AND COALESCE(st,'')<>'del' AND at<? LIMIT 1`).bind(a),
    db.prepare(`SELECT 1 x FROM exp WHERE del=0 AND pay='cash' AND day<? LIMIT 1`).bind(day), db.prepare(`SELECT 1 x FROM refunds WHERE st='paid' AND method='cash' AND paidAt<? LIMIT 1`).bind(a)]);
  return !!(p.results.length || e.results.length || r.results.length || (await cashAccs(db, cashA, '1900-01-01', addDays(-1, day))).length);
}
/* a cash record of a closed day that is added, changed, voided or deleted (payment, expense, refund, a deleted / restored file): the stored expected cash and
   difference of that day move by the same amount and its count stays (it was counted), so ledger 1101 keeps = counted cash. sh = { day: cash in (+) / out (−) }.
   The statements go before the write of the record in the same batch; when (SQL + its values) = this batch really writes it, so a repeated request moves
   nothing. A row closed before fa1 K (no stored expected) is left alone. */
const closedCashOps = (db, sh, when = '', ...v) => Object.keys(sh).filter(d => isDay(d) && sh[d]).map(d => db.prepare('UPDATE cash SET expected=expected+?, diff=counted-(expected+?) WHERE day=? AND expected IS NOT NULL' + (when ? ' AND ' + when : '')).bind(sh[d], sh[d], d, ...v));
/* an accountant's voucher on the cash account (payment, receipt, transfer, manual voucher, issued cheque) is cash of the box too (cashAccs): dated on a
   day that is already closed, it moves that day's stored expected cash and difference like every other cash record, so ledger 1101 keeps = counted cash.
   lines, id: the voucher's; the statements go before the voucher's own in the same batch (when: as closedCashOps).
   One day is left as it is: the first close of all (no closed day before it) whose opening was never entered (openIn = 0), while cash was recorded before
   that day, for a transfer out of the box — that transfer shows the older cash was in the box, the stored opening 0 is not a counted one, and moving the
   day would book a surplus that does not exist; cashClose asks for the opening when that day is closed again (needOpening, the same test) and then counts
   the transfer. When the day before it is closed afterwards its opening is a counted one: the transfer left out is then taken in (cashCarryCalc). With no
   cash recorded before it the opening 0 stands (a close of that day would take it too), so the day follows the transfer like any other closed day.
   The row keeps what each voucher recorded after its close did to it (cash.laterVouchers = { voucher id: [net cash, 1 moved / 0 left out] }, empty again
   when the day is closed again), so a void takes back exactly that, whatever the books hold by then. */
const isBoxVoucher = d => !!d && (d.src || '') !== 'open' && !((d.by || '') === 'خودکار' && ['pay', 'exp', 'rfd', 'cash'].includes(d.src || '')); /* the vouchers cashAccs counts */
async function closedCashVoucherOps(db, set, day, src, lines, id, when = '', ...v) { const cashA = (set && set.cashAcc) || '1101', net = boxNetOfLines(cashA, lines);
  if (!net || !isDay(day)) return [];
  const left = src === 'xfer' && net < 0 && !!await db.prepare('SELECT 1 x FROM cash WHERE day=? AND openIn=0 AND NOT EXISTS (SELECT 1 FROM cash p WHERE p.day<?)').bind(day, day).first() && await cashOlder(db, cashA, day);
  const ops = left ? [] : closedCashOps(db, { [day]: net }, when, ...v);
  /* after the move, still before the voucher itself (when) */
  ops.push(db.prepare("UPDATE cash SET laterVouchers=json_set(COALESCE(NULLIF(laterVouchers,''),'{}'),?,json(?)) WHERE day=? AND expected IS NOT NULL" + (when ? ' AND ' + when : '')).bind('$."' + id + '"', JSON.stringify([net, left ? 0 : 1]), day, ...v));
  return ops; }
const boxNetOfLines = (cashA, lines) => (lines || []).filter(l => l && String(l.acc || '') === cashA).reduce((a, l) => a + parseNonNegativeAmount(l.dr) - parseNonNegativeAmount(l.cr), 0);
/* the same for a voucher that is voided (only while it is still in force, so a repeated request moves nothing): what it did to the closed day is taken back.
   Recorded before the close: the close counted it. Recorded after it: as laterVouchers says; one that is not there was recorded by an earlier version, which
   never moved the closed day, so its void does not move it either */
async function closedCashVoidOps(db, set, d) { if (!isBoxVoucher(d) || d.st !== 'ok') return [];
  const net = boxNetOfLines((set && set.cashAcc) || '1101', (await db.prepare('SELECT acc, dr, cr FROM fin_line WHERE doc=? AND live=1').bind(d.id).all()).results), c = net ? await db.prepare('SELECT at, laterVouchers FROM cash WHERE day=? AND expected IS NOT NULL').bind(d.day).first() : null; if (!c) return [];
  const e = (parseJsonOr(c.laterVouchers, {}) || {})[d.id], moved = e ? (e[1] ? Number(e[0]) || 0 : 0) : String(d.at || '') <= String(c.at || '') ? net : 0, when = "EXISTS (SELECT 1 FROM fin_doc WHERE id=? AND st='ok')";
  return [...closedCashOps(db, { [d.day]: -moved }, when, d.id), ...(e ? [db.prepare('UPDATE cash SET laterVouchers=json_remove(laterVouchers,?) WHERE day=? AND ' + when).bind('$."' + d.id + '"', d.day, d.id)] : [])]; }
/* the carry-over of closed row nx when the close before it is (prevDay, prevCounted): null for a row closed before fa1 K. A transfer that was left out while
   the row was the first close (laterVouchers) is taken in now that its opening is a counted one; moves: the row is not as it should be */
async function cashCarryCalc(db, cashA, nx, prevDay, prevCounted) {
  if (!nx || nx.expected == null || nx.opening == null) return null;
  const g0 = addDays(1, prevDay), g1 = addDays(-1, nx.day), open = (Number(prevCounted) || 0) + (g0 <= g1 ? await cashNet(db, cashA, g0, g1) : 0), LV = parseJsonOr(nx.laterVouchers, {}) || {}, out = Object.keys(LV).filter(i => Array.isArray(LV[i]) && !LV[i][1]);
  const exp2 = Number(nx.expected) - Number(nx.opening) + open + out.reduce((a, i) => a + (Number(LV[i][0]) || 0), 0), diff = (Number(nx.counted) || 0) - exp2; out.forEach(i => { LV[i] = [LV[i][0], 1]; });
  return { day: nx.day, opening: open, expected: exp2, diff, was: Number(nx.diff) || 0, later: out.length ? JSON.stringify(LV) : nx.laterVouchers || null, moves: !!out.length || open !== Number(nx.opening) || exp2 !== Number(nx.expected) || diff !== Number(nx.diff) };
}
const cashCarryOp = (db, k) => db.prepare('UPDATE cash SET opening=?, expected=?, diff=?, laterVouchers=? WHERE day=?').bind(k.opening, k.expected, k.diff, k.later, k.day);
/* after a cash record on day d (not closed) changed: the next closed day follows; returns what moved or null */
async function cashCarry(db, day) {
  try {
    if (!isDay(day) || await db.prepare(`SELECT day FROM cash WHERE day=?`).bind(day).first()) return null;
    const nx = await db.prepare(`SELECT * FROM cash WHERE day>? ORDER BY day LIMIT 1`).bind(day).first(); if (!nx) return null;
    const prev = await db.prepare(`SELECT day, counted FROM cash WHERE day<? ORDER BY day DESC LIMIT 1`).bind(nx.day).first(); if (!prev) return null;
    const set = await readAccountingSettings(db); if (set.lockDay && nx.day <= set.lockDay) return null;
    const k = await cashCarryCalc(db, set.cashAcc || '1101', nx, prev.day, prev.counted);
    if (!k || !k.moves) return null;
    await cashCarryOp(db, k).run(); return k;
  } catch (e) { return null; }
}
/* every closed day after the accounting lock (syncVouchers, when a cash record, a close or a voucher on the cash account changed): catches the records changed by other paths
   (an accountant's voucher or transfer on a gap day, a payment changed on a past day); returns how many rows moved */
async function cashCarryAll(db, cashA) {
  const rows = (await db.prepare(`SELECT day, counted, opening, expected, diff, laterVouchers FROM cash ORDER BY day`).all()).results, lock = (await readAccountingSettings(db)).lockDay || ''; let n = 0;
  for (let i = 1; i < rows.length; i++) { const nx = rows[i]; if (nx.opening == null || nx.expected == null || (lock && nx.day <= lock)) continue;
    const k = await cashCarryCalc(db, cashA, nx, rows[i - 1].day, rows[i - 1].counted);
    if (k && k.moves) { await cashCarryOp(db, k).run(); n++; } }
  return n;
}
