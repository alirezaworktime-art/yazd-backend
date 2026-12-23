/* ---- q10 (owner, 2026-11-10): account names K70 → K700 and پاد → K10 (lists + old records); cheque payees + مائده سادات، مبینا سادات، نگارین and a typed («سایر») payee ---- */
FIN1_ACC.splice(0, FIN1_ACC.length, 'K10', 'K700', 'K797', 'نگارین', 'ربی طب', 'مائده سادات', 'حسین علویکیا');
['مائده سادات', 'مبینا سادات', 'نگارین'].forEach(n => { if (!FIN1_PAYEE.includes(n)) FIN1_PAYEE.push(n); });
const Q10_REN = [['پاد', 'K10'], ['K70', 'K700']];
async function q10Mig(db) {
  if (await kvGet(db, 'q10Mig')) return;
  for (const [a, b] of Q10_REN) {
    const ex = await db.prepare(`SELECT id FROM fin_bank WHERE kind='pos' AND name=?`).bind(b).first();
    if (ex) await db.prepare(`UPDATE fin_bank SET active=0 WHERE kind='pos' AND name=?`).bind(a).run(); else await db.prepare(`UPDATE fin_bank SET name=? WHERE kind='pos' AND name=?`).bind(b, a).run();
    await db.prepare(`UPDATE pays SET acct=? WHERE acct=?`).bind(b, a).run();
    await db.prepare(`UPDATE pays SET bank=? WHERE kind='card' AND bank=?`).bind(b, a).run();
    await db.prepare(`UPDATE pays SET note=replace(note, ?, ?) WHERE note LIKE ?`).bind('کارت‌به‌کارت به حساب ' + a + ' ·', 'کارت‌به‌کارت به حساب ' + b + ' ·', '%کارت‌به‌کارت به حساب ' + a + ' ·%').run();
    await db.prepare(`UPDATE pays SET note=substr(note, 1, length(note)-length(?)) || ? WHERE note LIKE ? AND substr(note, -length(?))=?`).bind(a, b, '%کارت‌به‌کارت به حساب ' + a, a, a).run();
  }
  await kvSet(db, 'q10Mig', nowIso()).run();
}
/* a typed payee is accepted (and remembered for the note / payee field); «*» alone is refused */
const q10Payee = req => { const p = req && req.pay; if (!p || p.kind !== 'chq') return ''; const pe = tcut(p.payee, 60); if (!pe) return ''; if (pe === '*') return 'نام گیرنده‌ی چک را بنویسید.'; if (pe.length < 2) return 'نام گیرنده‌ی چک کوتاه است.'; if (!FIN1_PAYEE.includes(pe)) FIN1_PAYEE.push(pe); return ''; };
/* payAdd: the payee check runs first in the single definition (finance/006) */
/* layers: payments base (finance/006) + q10 (typed cheque payee check first) */
async function paySet(db, req, role) {
  { const e = q10Payee(req); if (e) return { ok: false, error: e }; }
  const st = ['wait', 'ok', 'bounce', 'del'].includes(req.st) ? req.st : '';
  if (!st) return { ok: false, error: 'وضعیت نامعتبر است.' };
  const row = await db.prepare('SELECT * FROM pays WHERE id=?').bind(String(req.pid || '')).first();
  if (!row) return { ok: false, error: 'این پرداخت پیدا نشد.' };
  if (row.st === 'del') return { ok: false, error: 'این پرداخت قبلاً حذف شده است.' };
  { const set = await finSet(db); if (set.lockDay && tehranDay(row.at) <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' }; }
  if (role !== 'accountant') { const d0 = tehranDay(row.at), hd = await cashHold(db, d0, row.kind === 'cash'); if (hd) return { ok: false, error: hd === d0 ? 'صندوق آن روز بسته شده است؛ تغییر یا حذف این پرداخت فقط با حسابدار ممکن است.' : cashHeldMsg(d0, hd, 'تغییر یا حذف پرداخت') }; } /* fa1 K: also a day before a closed day that carries it */
  await payFixInit(db); const cday = row.kind !== 'chq' ? '' : row.st === st ? chqStDay(row) : tehranDay(); /* the same status again does not move the day of a cashed cheque */
  const r = (await db.batch([...closedCashOps(db, row.kind === 'cash' && st === 'del' ? { [tehranDay(row.at)]: -(Number(row.amount) || 0) } : {}, "EXISTS (SELECT 1 FROM pays WHERE id=? AND COALESCE(st,'')<>'del')", row.id),
    db.prepare('UPDATE pays SET st=?, upd=?, cday=?, note=CASE WHEN ?<>\'\' THEN ? ELSE note END WHERE id=?').bind(st, nowIso(), cday, tcut(req.note, 300), tcut(req.note, 300), row.id)])).pop();
  if (!r.meta.changes) return { ok: false, error: 'این پرداخت پیدا نشد.' };
  if (st === 'bounce') { try { await fx3Collect(db, row.plan, 'چک برگشتی ' + (Number(row.amount) || 0) + ' تومان' + (row.no ? ' (شماره ' + row.no + ')' : '')); } catch (e) { } } /* fx3 */
  await bump(db).run();
  const carry = row.kind === 'cash' ? await cashCarry(db, tehranDay(row.at)) : null; /* fa1 K: the next closed day follows */
  return { ok: true, carry, pay: { patient: tcut(row.name, 60), kind: row.kind, amount: Number(row.amount) || 0, day: tehranDay(row.at), from: row.st, to: st } };
}

