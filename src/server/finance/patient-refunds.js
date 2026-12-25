/* refunds of a patient: list, making, paying, cancelling, and whether the money still covers them */
async function refundList(db) {
  const r = await db.prepare(`SELECT * FROM refunds WHERE st='open' OR paidAt>=? ORDER BY st DESC, at`).bind(new Date(Date.now() - 60 * 864e5).toISOString()).all();
  return { ok: true, items: r.results };
}
/* marks an open refund as paid: not on a closed cash day unless the accountant does it, and only from money the patient still has with the clinic */
async function refundPay(db, req) {
  { const x = await db.prepare('SELECT * FROM refunds WHERE id=?').bind(String(req.rid || '')).first();
    if (x && x.st === 'open') {
      const role = req._r5 || req._role || '';
      if (role !== 'accountant' && await isCashDayClosed(db, tehranDay())) return { ok: false, error: getClosedCashDayMessage(tehranDay()) };
      const o = await getRow(db, x.plan);
      if (o) { const a = Number(x.amount) || 0, ok = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st='ok'`).bind(o.id).first()).s) || 0,
          oth = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st IN ('open','paid') AND id<>?`).bind(o.id, x.id).first()).s) || 0, b = await loadPatientBalance(db, o);
        const real = ok - oth, cred = b.hold ? real : b.paid - b.total - (b.rfOpen - a), can = Math.max(0, Math.min(real, cred));
        if (a > can) return { ok: false, error: 'بستانکاری فعلی بیمار ' + can + ' تومان است (پرداخت‌ها یا هزینه بعد از ثبت این استرداد تغییر کرده)؛ استرداد ' + a + ' تومانی را لغو کنید و در صورت نیاز با مبلغ درست دوباره ثبت کنید.' }; }
    } }
  /* the payment itself */
  const x = await db.prepare('SELECT * FROM refunds WHERE id=?').bind(String(req.rid || '')).first();
  if (!x) return { ok: false, error: 'مورد استرداد پیدا نشد.' };
  if (x.st !== 'open') return { ok: true };
  const m = ['cash', 'card', 'bank'].includes(req.method) ? req.method : 'cash', now = nowIso(), o = await getRow(db, x.plan), pc = o ? partCostsForRefund(o, await loadPatientBalance(db, o), now) : x.pc;
  await db.batch([...closedCashOps(db, m === 'cash' ? { [tehranDay(now)]: -(Number(x.amount) || 0) } : {}, "EXISTS (SELECT 1 FROM refunds WHERE id=? AND st='open')", x.id), db.prepare(`UPDATE refunds SET st='paid', paidAt=?, paidBy=?, method=?, upd=?, pc=? WHERE id=? AND st='open'`).bind(now, trimToLength(req.by, 60), m, now, pc || null, x.id), bumpQueueVersion(db)]);
  return { ok: true };
}

/* a refund outside the surgery settlement: a lost patient, a plan confirmed again for less, an over-payment; the amount is digits only */
async function addRefund(db, req, role) {
  { const e = getAmountError(req.amount, 'استرداد'); if (e) return { ok: false, error: e }; }
  if (!['consultant', 'accountant'].includes(role)) return { ok: false, error: 'استرداد را مشاور یا حسابدار ثبت می‌کند.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const a = Math.max(0, Math.min(1e13, parseInt(String(req.amount || '').replace(/[^\d]/g, ''), 10) || 0)), note = trimToLength(req.note, 300);
  if (!a) return { ok: false, error: 'مبلغ استرداد را وارد کنید.' };
  if (note.length < 3) return { ok: false, error: 'علت استرداد را بنویسید.' };
  const b = await loadPatientBalance(db, o);
  if (a > b.credit) return { ok: false, error: b.creditW > 0 ? waitingCreditNote(b) : b.credit > 0 ? 'بستانکاری قابل استرداد این بیمار ' + b.credit + ' تومان است.' : 'این بیمار بستانکار نیست' + (b.rfOpen ? ' (استرداد باز ' + b.rfOpen + ' تومان قبلاً ثبت شده)' : '') + '.' };
  const now = nowIso(), id = 'rf4-' + o.id.slice(0, 40) + '-' + Date.now().toString(36);
  await db.batch([db.prepare('INSERT INTO refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd,pc) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id, o.id, o.name || '', a, note, 'open', trimToLength(req.by, 60), now, '', '', '', now, partCostsForRefund(o, b)),
    closeTasks(db, o.id, ['paylost'], 'استرداد ثبت شد'), bumpQueueVersion(db)]);
  return { ok: true, id };
}
async function cancelRefund(db, req, role) {
  if (!['consultant', 'accountant'].includes(role)) return { ok: false, error: 'لغو استرداد با مشاور یا حسابدار است.' };
  const x = await db.prepare('SELECT * FROM refunds WHERE id=?').bind(String(req.rid || '')).first(); if (!x) return { ok: false, error: 'مورد استرداد پیدا نشد.' };
  if (x.st === 'cancel') return { ok: true }; if (x.st !== 'open') return { ok: false, error: 'این استرداد پرداخت شده و لغو نمی‌شود.' };
  const note = trimToLength(req.note, 300); if (note.length < 3) return { ok: false, error: 'علت لغو را بنویسید.' };
  await db.batch([db.prepare(`UPDATE refunds SET st='cancel', note=COALESCE(note,'')||' — لغو: '||?, upd=? WHERE id=? AND st='open'`).bind(note, nowIso(), x.id), bumpQueueVersion(db)]);
  return { ok: true, plan: x.plan, amount: Number(x.amount) || 0 };
}
/* deleting / bouncing a received payment that a refund relies on: the page asks first (rfAck), then the open refund is cancelled by the missing amount;
   a payment whose money was already paid back cannot be deleted → { stop: the answer } or { cut: the amount to cancel } */
async function checkRefundsBackedByPayment(db, req, row, st) {
  if (!(row && row.st === 'ok' && st && st !== 'ok')) return { cut: 0 };
  const ok = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st='ok'`).bind(row.plan).first()).s) || 0, after = ok - (Number(row.amount) || 0) - await followSum(db, row);
  const R = (await db.prepare(`SELECT st, COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st IN ('open','paid') GROUP BY st`).bind(row.plan).all()).results, rp = Number((R.find(r => r.st === 'paid') || {}).s) || 0, ro = Number((R.find(r => r.st === 'open') || {}).s) || 0;
  if (!(rp + ro > 0 && rp + ro > after)) return { cut: 0 };
  if (st === 'del' && rp > after) return { stop: { ok: false, error: 'از پول این پرداخت ' + Math.min(rp, Number(row.amount) || 0) + ' تومان به بیمار پس داده شده است؛ حذف آن ممکن نیست. اگر اشتباه ثبت شده، با حسابدار هماهنگ کنید.' } };
  const cut = Math.min(ro, rp + ro - after);
  if (!req.rfAck) return { stop: { ok: false, rfAck: 1, error: 'FX7RF|' + (rp + ro - after) + '|این پرداخت پشتوانه‌ی استرداد ثبت‌شده‌ی این بیمار است.' + (cut ? ' با ادامه، ' + cut + ' تومان از استرداد باز لغو می‌شود.' : '') + (rp > after ? ' چون ' + (rp - Math.max(0, after)) + ' تومان قبلاً به بیمار پس داده شده، بیمار به همین اندازه بدهکار می‌شود.' : '') } };
  return { cut };
}
/* the newest open refunds first, until the amount is cancelled */
async function cancelOpenRefunds(db, req, role, row, st, cut) {
  const rfs = (await db.prepare(`SELECT id, amount FROM refunds WHERE plan=? AND st='open' ORDER BY at DESC, id DESC`).bind(row.plan).all()).results, now = nowIso(), ops = []; let left = cut;
  for (const r of rfs) { if (left <= 0) break; const a = Number(r.amount) || 0, x = Math.min(a, left); left -= x;
    ops.push(x === a ? db.prepare(`UPDATE refunds SET st='cancel', note=COALESCE(note,'')||?, upd=? WHERE id=? AND st='open'`).bind(' — لغو: پرداخت پشتوانه ' + (st === 'del' ? 'حذف شد' : st === 'bounce' ? 'برگشت خورد' : 'به انتظار برگشت'), now, r.id)
      : db.prepare(`UPDATE refunds SET amount=amount-?, note=COALESCE(note,'')||?, upd=? WHERE id=? AND st='open'`).bind(x, ' — ' + x + ' تومان لغو (پرداخت پشتوانه تغییر کرد)', now, r.id)); }
  ops.push(prepareFinanceEventInsert(db, row.plan, 'fx7rf', 'استرداد باز کم شد', cut + ' تومان از استرداد باز لغو شد چون پرداخت پشتوانه‌ی آن ' + (st === 'del' ? 'حذف شد' : st === 'bounce' ? 'برگشت خورد' : 'دوباره در انتظار شد') + '.', req.by, role), bumpQueueVersion(db));
  await db.batch(ops);
}

/* would the refunds of this file (open and paid, rf) no longer be covered by its received money without `cut` toman of it? */
async function refundCover(db, plan, cut) {
  const okS = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st='ok'`).bind(plan).first()).s) || 0;
  const rf = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st IN ('open','paid')`).bind(plan).first()).s) || 0;
  return { rf, short: rf > okS - cut };
}
