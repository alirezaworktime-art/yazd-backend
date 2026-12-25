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
  const m = ['cash', 'card', 'bank'].includes(req.method) ? req.method : 'cash', now = nowIso();
  await db.batch([...closedCashOps(db, m === 'cash' ? { [tehranDay(now)]: -(Number(x.amount) || 0) } : {}, "EXISTS (SELECT 1 FROM refunds WHERE id=? AND st='open')", x.id), db.prepare(`UPDATE refunds SET st='paid', paidAt=?, paidBy=?, method=?, upd=? WHERE id=? AND st='open'`).bind(now, trimToLength(req.by, 60), m, now, x.id), bumpQueueVersion(db)]);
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
  await db.batch([db.prepare('INSERT INTO refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(id, o.id, o.name || '', a, note, 'open', trimToLength(req.by, 60), now, '', '', '', now),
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
/* money of a file that went to another file («انتقال بستانکاری», or a joint payment split again) relies on the file's received payments, as a refund does */
const getMovedMoneyMessage = (amt, what) => 'از پول ' + what + ' ' + formatPersianNumber(amt) + ' تومان به پرونده‌ی دیگری منتقل شده است (انتقال بستانکاری یا تقسیم دوباره‌ی پرداخت مشترک)؛ اول انتقال را برگردانید. چیزی تغییر نکرد.';
/* the money of a file that went to another file since `since` (the time a payment was received) and is still there: only a transfer made after a payment can
   rely on it, so a wrong entry on a file that is already below zero is voided or corrected as any other. Not counted: the parts that follow the cheque
   `row` and the re-split parts in `back`, which go with the payment */
async function sumMoneyMovedSince(db, plan, since, row, back) {
  const T = (await db.prepare("SELECT id, amount, fol FROM pays WHERE plan=? AND kind='tr' AND st='ok' AND amount<0 AND at>=?").bind(plan, since || '').all()).results || [], gone = (back || []).map(t => t.id);
  return T.filter(t => !gone.includes(t.id) && !(row && row.kind === 'chq' && t.fol && (t.fol === row.id || t.fol === row.grp))).reduce((s, t) => s - (Number(t.amount) || 0), 0);
}
/* deleting / bouncing a received payment that a refund or money moved to another file relies on.
   Moved money (moved): how far the received money would drop below zero, at most what was moved out since this payment was received (sumMoneyMovedSince).
   The re-split parts cut from this share of a joint payment go back with it (back, see listResplitPartsToReturn); beyond that a payment is not voided
   before the transfer is undone, and a cheque that bounces or waits again (an event at the bank) is asked first: the file owes the moved amount until the
   transfer is undone.
   A refund: the page asks first (rfAck), then the open refund is cancelled by the missing amount; a payment whose money was already paid back cannot be
   deleted → { stop: the answer, moved: money in another file is the reason } or { cut: the amount to cancel, back: the re-split parts to take back } */
async function checkRefundsBackedByPayment(db, req, row, st) {
  if (!(row && row.st === 'ok' && st && st !== 'ok')) return { cut: 0 };
  const ok = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st='ok'`).bind(row.plan).first()).s) || 0;
  const P = await listResplitPartsToReturn(db, row), back = P.rows, after = ok - (Number(row.amount) || 0) - await followSum(db, row) + P.amt;
  const moved = after < 0 ? Math.min(-after, await sumMoneyMovedSince(db, row.plan, row.at, row, back)) : 0;
  if (moved && st === 'del') return { moved, stop: { ok: false, error: P.held ? formatPersianNumber(moved) + ' تومان از پول این پرداخت با تقسیم دوباره‌ی پرداخت مشترک به پرونده‌ی «' + P.held + '» رفته است و آن پرونده دیگر این پول را ندارد (استرداد یا انتقال آن پرونده به آن تکیه دارد)؛ اول آن را بررسی کنید. چیزی تغییر نکرد.' : getMovedMoneyMessage(moved, 'این پرداخت') } };
  const R = (await db.prepare(`SELECT st, COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st IN ('open','paid') GROUP BY st`).bind(row.plan).all()).results, rp = Number((R.find(r => r.st === 'paid') || {}).s) || 0, ro = Number((R.find(r => r.st === 'open') || {}).s) || 0, rf = rp + ro;
  if (!(rf > 0 && rf > after) && !moved) return { cut: 0, back };
  const got = Math.max(0, after);
  if (st === 'del' && rf > 0 && rp > after) return { stop: { ok: false, error: 'از پول این پرداخت ' + Math.min(rp, Number(row.amount) || 0) + ' تومان به بیمار پس داده شده است؛ حذف آن ممکن نیست. اگر اشتباه ثبت شده، با حسابدار هماهنگ کنید.' } };
  const cut = Math.min(ro, rf - after);
  if (!req.rfAck) return { moved, stop: { ok: false, rfAck: 1, error: 'FX7RF|' + (rf > 0 ? rf - after : moved) + '|' + (rf > 0 ? 'این پرداخت پشتوانه‌ی استرداد ثبت‌شده‌ی این بیمار است.' + (cut ? ' با ادامه، ' + cut + ' تومان از استرداد باز لغو می‌شود.' : '') + (rp > got ? ' چون ' + (rp - got) + ' تومان قبلاً به بیمار پس داده شده، بیمار به همین اندازه بدهکار می‌شود.' : '') : '')
    + (moved ? (rf > 0 ? ' ' : '') + 'از پول این پرداخت ' + formatPersianNumber(moved) + ' تومان به پرونده‌ی دیگری منتقل شده است (انتقال بستانکاری یا تقسیم دوباره‌ی پرداخت مشترک). با ادامه، این پرونده به همین اندازه بدهکار می‌شود تا آن انتقال برگردانده شود.' : '') } };
  return { cut, back };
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

/* would the refunds of this file (open and paid, rf) no longer be covered by its received money without `cut` toman of it? moved = how much of the cut is
   in another file (a credit transfer or a joint payment split again): how far the received money would be below zero, at most the cut; with `since`
   (the time the payment that is cut was received, '' = any time) at most the money moved out since then (sumMoneyMovedSince) */
async function refundCover(db, plan, cut, since) {
  const okS = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st='ok'`).bind(plan).first()).s) || 0;
  const rf = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st IN ('open','paid')`).bind(plan).first()).s) || 0;
  const under = Math.max(0, Math.min(cut, cut - okS));
  return { rf, short: rf > okS - cut, moved: under && since !== undefined ? Math.min(under, await sumMoneyMovedSince(db, plan, since)) : under };
}
