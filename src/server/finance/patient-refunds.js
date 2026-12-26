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
/* money of a file that went to another file («انتقال بستانکاری») relies on the file's received payments, as a refund does */
const getMovedMoneyMessage = (amt, what) => 'از پول ' + what + ' ' + formatPersianNumber(amt) + ' تومان با «انتقال بستانکاری» به پرونده‌ی دیگری منتقل شده است؛ اول انتقال را برگردانید. چیزی تغییر نکرد.';
/* the part of a joint payment split again (js-) that was cut from cash or card shares relies on those shares, never on another payment of the file: how much of
   such parts the rows `P` of a file no longer cover (a share voided by an earlier version, which left its part behind) */
function sumUncoveredResplitParts(P) {
  const net = {}; for (const p of P) { const id = String(p.kind === 'tr' ? p.grp || '' : p.id), jid = p.kind === 'chq' || (p.kind === 'tr' && p.fol) ? '' : ((p.kind === 'tr' ? /^js-(.+)-\d+$/ : /^jt-(.+)-\d+[ab]$/).exec(id) || [])[1]; if (jid) net[jid] = (net[jid] || 0) + (Number(p.amount) || 0); }
  return Object.values(net).reduce((s, x) => s + Math.max(0, -x), 0);
}
/* the received money of a file is about to fall by `cut` toman: how much of it is in another file by a credit transfer, i.e. how far the received money would
   be below zero because of transfers (moved; 0 = the cut leaves the transfers covered), and how far below zero it would be in all (short). x.pays: the ids of
   the payments that are cut; x.gone: those of the rows that go with them; x.told: a shortage the user was told of counts as answered.
   A file whose cheque bounced after a transfer is short of that money without these payments, so a wrong entry made on it since then goes as any other, but
   the file never falls lower than it was then without a new question:
   - told: the bounce was answered, and the cheque's history keeps the shortage (known) and the newest row of that moment (last). It counts for payments
     entered after that row, up to the lowest shortage of the earlier rows since then (so not after another cheque ended it, also when that one bounces
     later), and no longer once that cheque was cashed again;
   - a file that is below zero now, with no such question since the payment was entered (a state left by an earlier version): down to what it was short of
     before the payment.
   The order is that of the rows, not of their days: a day can be corrected */
async function sumMovedMoneyBehind(db, plan, cut, x) {
  await initPaymentHistory(db); /* the columns grp and fol, and pay_hist */
  const P = (await db.prepare("SELECT rowid AS n, id, kind, amount, grp, fol FROM pays WHERE plan=? AND st='ok'").bind(plan).all()).results || [], sum = L => L.reduce((s, p) => s + (Number(p.amount) || 0), 0), gone = (x && x.gone) || [];
  const short = cut - sum(P) - sumUncoveredResplitParts(P.filter(p => !gone.includes(p.id))); if (!(cut > 0 && short > 0)) return { moved: 0, short: 0 };
  const rows = P.filter(p => ((x && x.pays) || []).includes(p.id)).map(p => p.n), first = rows.length ? Math.min(...rows) : 0, missing = L => Math.max(0, -sum(L) - sumUncoveredResplitParts(L));
  const T = (await db.prepare(`SELECT p.rowid AS n, h.at, h.rowid AS r, json_extract(h.nw,'$.known') AS known FROM pay_hist h JOIN pays p ON p.id=json_extract(h.nw,'$.last') WHERE h.plan=? AND h.nw LIKE '%"known":%'
    AND NOT EXISTS (SELECT 1 FROM pay_hist c WHERE c.pid=h.pid AND json_extract(c.nw,'$.st')='ok' AND (c.at>h.at OR (c.at=h.at AND c.rowid>h.rowid)))`).bind(plan).all()).results || [];
  /* the rows up to that moment as they were after each change since then (pay_hist, from now back): the most they came to */
  const H = x && x.told && T.length ? ((await db.prepare('SELECT p.rowid AS n, h.at, h.rowid AS r, h.old, h.nw FROM pay_hist h JOIN pays p ON p.id=h.pid WHERE h.plan=? ORDER BY h.at DESC, h.rowid DESC').bind(plan).all()).results || []) : [];
  const received = v => { const p = parseJsonOr(v, null); return p && p.st === 'ok' ? Number(p.amount) || 0 : 0; };
  const lowestShortage = m => { const L = P.filter(p => p.n <= m.n); let s = sum(L), most = s; for (const c of H) if (c.n <= m.n && (c.at > m.at || (c.at === m.at && c.r > m.r))) { most = Math.max(most, s); s -= received(c.nw) - received(c.old); } return Math.max(0, -most - sumUncoveredResplitParts(L)); };
  let answered = 0; if (x && x.told) for (const m of T) if (first > m.n) answered = Math.max(answered, Math.min(Number(m.known) || 0, lowestShortage(m)));
  if (missing(P) > 0 && !T.some(m => m.n >= first)) answered = Math.max(answered, missing(P.filter(p => p.n < first)));
  return { moved: Math.max(0, Math.min(cut, short - answered, -sum(P.filter(p => p.kind === 'tr' && Number(p.amount) < 0 && !/^js-/.test(String(p.grp || '')))))), short };
}
/* deleting / bouncing a received payment that a refund or money moved to another file relies on.
   Moved money (moved, sumMovedMoneyBehind): such a payment is not voided before the credit transfer is undone, and a cheque that bounces or waits again (an
   event at the bank) is asked first: the file owes the moved amount until the transfer is undone.
   The parts of a joint payment split again that were cut from this share go back with it (back, see listResplitPartsToReturn); a share whose parts cannot
   go back is not voided. kept: what is recorded again right after a void (the rest of a lowered deposit, correctDeposit), so only the difference is cut.
   A refund: the page asks first (rfAck), then the open refund is cancelled by the missing amount; a payment whose money was already paid back cannot be
   deleted → { stop: the answer, moved: money in another file is the reason } or { cut: the amount to cancel, back: the re-split parts to take back, moved,
   known: how far below zero the user was told the file falls } */
async function checkRefundsBackedByPayment(db, req, row, st, kept) {
  if (!(row && row.st === 'ok' && st && st !== 'ok')) return { cut: 0 };
  await initPaymentHistory(db); /* the columns grp and fol */
  const ok = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st='ok'`).bind(row.plan).first()).s) || 0;
  const P = await listResplitPartsToReturn(db, row), back = P.rows, F = await listFollowingTransfers(db, row), less = (Number(row.amount) || 0) + F.reduce((s, t) => s + (Number(t.amount) || 0), 0) - P.amt - (Number(kept) || 0), after = ok - less;
  if (P.held) return { moved: P.short, stop: { ok: false, error: formatPersianNumber(P.short) + ' تومان از پول این پرداخت با تقسیم دوباره‌ی پرداخت مشترک به پرونده‌ی «' + P.held + '» رفته است و آن پرونده دیگر این پول را ندارد (استرداد یا انتقال آن پرونده به آن تکیه دارد)؛ اول آن را بررسی کنید. چیزی تغییر نکرد.' } };
  const { moved, short: known } = after < 0 ? await sumMovedMoneyBehind(db, row.plan, less, { pays: [row.id], told: 1, gone: [row.id].concat(F.map(t => t.id), back.flatMap(t => [t.id, getTransferPairId(t.id)])) }) : { moved: 0, short: 0 };
  if (moved && st === 'del') return { moved, stop: { ok: false, error: getMovedMoneyMessage(moved, 'این پرداخت') } };
  const R = (await db.prepare(`SELECT st, COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st IN ('open','paid') GROUP BY st`).bind(row.plan).all()).results, rp = Number((R.find(r => r.st === 'paid') || {}).s) || 0, ro = Number((R.find(r => r.st === 'open') || {}).s) || 0, rf = rp + ro;
  if (!(rf > 0 && rf > after) && !moved) return { cut: 0, back };
  const got = Math.max(0, after);
  if (st === 'del' && rf > 0 && rp > after) return { stop: { ok: false, error: 'از پول این پرداخت ' + Math.min(rp, Number(row.amount) || 0) + ' تومان به بیمار پس داده شده است؛ حذف آن ممکن نیست. اگر اشتباه ثبت شده، با حسابدار هماهنگ کنید.' } };
  const cut = Math.min(ro, rf - after);
  if (!req.rfAck) return { moved, stop: { ok: false, rfAck: 1, error: 'FX7RF|' + (rf > 0 ? rf - after : moved) + '|' + (rf > 0 ? 'این پرداخت پشتوانه‌ی استرداد ثبت‌شده‌ی این بیمار است.' + (cut ? ' با ادامه، ' + cut + ' تومان از استرداد باز لغو می‌شود.' : '') + (rp > got ? ' چون ' + (rp - got) + ' تومان قبلاً به بیمار پس داده شده، بیمار به همین اندازه بدهکار می‌شود.' : '') : '')
    + (moved ? (rf > 0 ? ' ' : '') + 'از پول این پرداخت ' + formatPersianNumber(moved) + ' تومان با «انتقال بستانکاری» به پرونده‌ی دیگری منتقل شده است. با ادامه، این پرونده به همین اندازه بدهکار می‌شود تا آن انتقال برگردانده شود.' : '') } };
  return { cut, back, moved, known };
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
   in another file: how far the received money would be below zero, at most the cut; with `pays` (the ids of the payments that are cut, see
   sumMovedMoneyBehind) what the credit transfers of the file need of it. told: a shortage answered at a bounce counts (the payments of a paper file); a
   correction and the void of an invoice do not use it: such an entry is voided itself, or the transfer is undone first */
async function refundCover(db, plan, cut, pays, told) {
  const okS = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st='ok'`).bind(plan).first()).s) || 0;
  const rf = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st IN ('open','paid')`).bind(plan).first()).s) || 0;
  return { rf, short: rf > okS - cut, moved: pays ? (await sumMovedMoneyBehind(db, plan, cut, { pays, told })).moved : Math.max(0, Math.min(cut, cut - okS)) };
}
