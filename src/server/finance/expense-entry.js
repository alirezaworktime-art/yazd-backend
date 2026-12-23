/* -- simple accounting -- */
const EXP_CAT = ['salary', 'rent', 'supply', 'lab', 'implant', 'ads', 'bills', 'equip', 'other'];
/* addExpense — one definition with the patch layers pros2 (the base) and M7 (finance/078: the amount is checked first) */
async function addExpense(db, req, role) {
  { const e = getAmountError(req.e && req.e.amount, 'هزینه'); if (e) return { ok: false, error: e }; } /* M7 */
  const e = req.e || {}, amount = Math.max(0, Math.min(1e13, parseInt(toEnglishDigits(e.amount).replace(/[^\d]/g, ''), 10) || 0));
  if (!isDay(e.day)) return { ok: false, error: 'تاریخ را درست وارد کنید.' }; if (!amount) return { ok: false, error: 'مبلغ را وارد کنید.' };
  { const set = await readAccountingSettings(db); if (set.lockDay && e.day <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' }; }
  const pay = ['cash', 'card', 'bank'].includes(e.pay) ? e.pay : 'cash';
  if (role !== 'accountant') { const hd = await cashHold(db, e.day, pay === 'cash'); if (hd) return { ok: false, error: hd === e.day ? 'صندوق آن روز بسته شده است؛ ثبت یا حذف هزینه‌ی آن روز فقط با حسابدار ممکن است.' : cashHeldMsg(e.day, hd, 'ثبت یا حذف هزینه‌ی') }; }
  await db.batch([...closedCashOps(db, pay === 'cash' ? { [e.day]: -amount } : {}), db.prepare('INSERT INTO exp (id,day,cat,amount,pay,note,by,at,del) VALUES (?,?,?,?,?,?,?,?,0)').bind(uuid(), e.day, EXP_CAT.includes(e.cat) ? e.cat : 'other', amount, pay, trimToLength(e.note, 300), trimToLength(req.by, 60), nowIso())]);
  /* fa1 K: a cash expense on a day that was not closed moves the opening of the next closed day (the accountant only: others are refused above) */
  return { ok: true, carry: pay === 'cash' ? await cashCarry(db, e.day) : null };
}
async function deleteExpense(db, req, role) { const row = await db.prepare('SELECT day, pay, amount FROM exp WHERE id=?').bind(String(req.eid || '')).first();
  { const set = await readAccountingSettings(db); if (row && set.lockDay && row.day <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' };
    if (row && role !== 'accountant') { const hd = await cashHold(db, row.day, row.pay === 'cash'); if (hd) return { ok: false, error: hd === row.day ? 'صندوق آن روز بسته شده است؛ ثبت یا حذف هزینه‌ی آن روز فقط با حسابدار ممکن است.' : cashHeldMsg(row.day, hd, 'ثبت یا حذف هزینه‌ی') }; } }
  const r = (await db.batch([...closedCashOps(db, row && row.pay === 'cash' ? { [row.day]: Number(row.amount) || 0 } : {}, 'EXISTS (SELECT 1 FROM exp WHERE id=? AND del=0)', String(req.eid || '')),
    db.prepare('UPDATE exp SET del=1 WHERE id=? AND del=0').bind(String(req.eid || ''))])).pop(); if (!r.meta.changes) return { ok: false, error: 'پیدا نشد.' };
  return { ok: true, carry: row.pay === 'cash' ? await cashCarry(db, row.day) : null }; /* fa1 K */ }
