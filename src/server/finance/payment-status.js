/* the status of a payment (waiting, cashed, bounced, void) and everything that changes with it */
/* the status written on the row itself. The period lock and the receipt-day cash close do not stop a cheque from being cashed or bounced later */
async function writePaymentStatus(db, req, role) {
  const st = ['wait', 'ok', 'bounce', 'del'].includes(req.st) ? req.st : '';
  const row = st ? await db.prepare('SELECT * FROM pays WHERE id=?').bind(String(req.pid || '')).first() : null;
  if (row && row.kind !== 'chq' && (st === 'wait' || st === 'bounce')) return { ok: false, error: 'فقط چک وضعیت «در انتظار» یا «برگشتی» دارد.' };
  if (!row || row.kind !== 'chq' || st === 'del' || row.st === 'del' || row.st === st) return setPaymentStatus(db, req, role);
  const set = await readAccountingSettings(db); if (set.lockDay && tehranDay() <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' };
  await initPaymentHistory(db);
  const r = await db.prepare('UPDATE pays SET st=?, upd=?, cday=?, note=CASE WHEN ?<>\'\' THEN ? ELSE note END WHERE id=? AND st<>\'del\'').bind(st, nowIso(), tehranDay(), trimToLength(req.note, 300), trimToLength(req.note, 300), row.id).run();
  if (!r.meta.changes) return { ok: false, error: 'این پرداخت پیدا نشد.' };
  if (st === 'bounce') { try { await addCollectionTask(db, row.plan, 'چک برگشتی ' + (Number(row.amount) || 0) + ' تومان' + (row.no ? ' (شماره ' + row.no + ')' : '')); } catch (e) { } }
  await bumpQueueVersion(db).run();
  return { ok: true, pay: { patient: trimToLength(row.name, 60), kind: row.kind, amount: Number(row.amount) || 0, day: tehranDay(row.at), from: row.st, to: st } };
}
/* the parts of a cheque moved between two files by a joint re-split (their fol names the cheque) change with it: those in the file of the cheque */
const listFollowingTransfers = async (db, row) => row.kind !== 'chq' ? [] : (await db.prepare("SELECT id, amount FROM pays WHERE plan=? AND kind='tr' AND st='ok' AND fol<>'' AND fol IN (?,?)").bind(row.plan, row.grp || row.id, row.id).all()).results || [];
/* a part of this cheque moved to another file by a joint re-split follows the cheque's status (both of its linked rows) */
async function moveLinkedTransfersWithCheque(db, req, role, row, st) {
  try { const F = (await db.prepare("SELECT * FROM pays WHERE kind='tr' AND fol<>'' AND fol IN (?,?) AND st<>'del' AND st<>?").bind(row.grp || row.id, row.id, st).all()).results || [], now = nowIso();
    if (F.length) { await db.batch(F.map(t => db.prepare('UPDATE pays SET st=?, upd=? WHERE id=?').bind(st, now, t.id)).concat(F.map(t => preparePaymentHistoryInsert(db, t, st, 'همراه چک ' + (row.no || ''), getPaymentRecorderName(req), role, snapshotPayment(t), Object.assign(snapshotPayment(t), { st }))), [bumpQueueVersion(db)])); FIN_SYNC_AT = 0; } } catch (e) { console.error('tr follow', e && e.message); }
}
/* the newest row of a file at this moment, for what is entered on it later (sumMovedMoneyBehind) */
const getNewestPaymentId = async (db, plan) => ((await db.prepare('SELECT id FROM pays WHERE plan=? ORDER BY rowid DESC LIMIT 1').bind(plan).first()) || {}).id || '';
/* one payment row: the check of the refunds and the moved money it backs, the status, its history, the transfers that follow a cheque, the re-split parts
   that go back with it and the refunds it backed */
async function setOnePaymentStatus(db, req, role, kept) {
  await ensurePaymentMigrations(db);
  const st = ['wait', 'ok', 'bounce', 'del'].includes(req.st) ? req.st : '';
  const row = st ? await db.prepare('SELECT * FROM pays WHERE id=?').bind(String(req.pid || '')).first() : null;
  if (row && row.kind === 'tr') return { ok: false, error: 'انتقال بستانکاری با دکمه‌ی «برگرداندن انتقال» برمی‌گردد.' };
  const { stop, cut, back, moved, known } = await checkRefundsBackedByPayment(db, req, row, st, kept); if (stop) return stop;
  const out = await writePaymentStatus(db, req, role);
  if (!out || !out.ok) return out;
  /* owner 2026-12-20: every status change (وصول / برگشت / «باطل») keeps the row as it was, who, when and the reason in pay_hist (the note typed with the
     change replaces the row's note; the earlier one stays there) */
  if (row && row.st !== st) { try { await initPaymentHistory(db); await preparePaymentHistoryInsert(db, row, st, req.note, getPaymentRecorderName(req), role, snapshotPayment(row), Object.assign(snapshotPayment(row), { st }, moved ? { last: await getNewestPaymentId(db, row.plan), known } : {})).run(); } catch (e) { console.error('pay hist', e && e.message); } }
  if (row && row.kind === 'chq' && row.st !== st) await moveLinkedTransfersWithCheque(db, req, role, row, st);
  if (back && back.length) { const n = await returnResplitParts(db, req, role, row, st, back); if (n > 0) out.splitBack = n; }
  if (cut > 0) { await cancelOpenRefunds(db, req, role, row, st, cut); out.fx7rf = cut; }
  if (st === 'del' && row && kept === undefined) { try { await reopenSettlementLeftUnpaid(db, row.plan, getPaymentRecorderName(req), role); } catch (e) { console.error('settlement of a voided payment', e && e.message); } }
  return out;
}
/* the status of a payment (setPaymentStatus). One cheque, two shares: a change on one share does the other share too, or nothing changes.
   kept: what the caller records again right after a void (correctDeposit), see checkRefundsBackedByPayment */
async function setLinkedPaymentStatus(db, req, role, kept) {
  await initJointPayments(db);
  const st = ['wait', 'ok', 'bounce', 'del'].includes(req.st) ? req.st : '';
  const row = st ? await db.prepare('SELECT * FROM pays WHERE id=?').bind(String(req.pid || '')).first() : null;
  const sib = row && row.grp && row.kind === 'chq' ? (await db.prepare("SELECT * FROM pays WHERE grp=? AND id<>? AND kind='chq'").bind(row.grp, row.id).all()).results.filter(x => x.st !== st && x.st !== 'del') : [];
  if (st === 'del' && row) { const ask = await askBeforeVoidingOwedCheque(db, req, [row].concat(sib)); if (ask) return ask; }
  if (!sib.length) return setOnePaymentStatus(db, req, role, kept);
  /* the other share must be able to follow without a question of its own (a refund it backs, money of it moved to another file); otherwise nothing changes */
  for (const x of sib) { if (x.st !== 'ok' || st === 'ok') continue;
    const c = await checkRefundsBackedByPayment(db, {}, x, st);
    if (c.stop) { const o = await getRow(db, x.plan), nm = (o && o.name) || 'بیمار'; return { ok: false, error: 'این چک مشترک است و ' + (c.moved ? 'از سهم پرونده‌ی دیگرش (' + nm + ') ' + formatPersianNumber(c.moved) + ' تومان به پرونده‌ی دیگری منتقل شده است؛ اول آن انتقال را برگردانید.' : 'سهم پرونده‌ی دیگرش (' + nm + ') پشتوانه‌ی استرداد آن پرونده است؛ اول استرداد آن پرونده را بررسی کنید.') + ' چیزی تغییر نکرد.' }; } }
  const r = await setOnePaymentStatus(db, req, role);
  if (!r || r.ok === false) return r;
  const back = [];
  for (const x of sib) {
    const q = Object.assign({}, req, { pid: x.id }); delete q.rfAck;
    const r2 = await setOnePaymentStatus(db, q, role);
    if (r2 && r2.ok === false) { /* undo: the first share and any share already moved go back to where they were */
      for (const y of [row].concat(back)) { if (y.st === 'del') continue; try { await setOnePaymentStatus(db, { pid: y.id, st: y.st, note: 'برگشت خودکار: سهم دیگر چک مشترک تغییر نکرد', by: req.by }, role); } catch (e) { console.error('rcm1 undo', e && e.message); } }
      const now = await db.prepare('SELECT st FROM pays WHERE id=?').bind(row.id).first();
      return { ok: false, error: 'سهم پرونده‌ی دیگر این چک مشترک تغییر نکرد (' + String(r2.error || 'خطا').replace(/^FX7RF\|\d+\|/, '') + ')' + (now && now.st === row.st ? '؛ هیچ چیز تغییر نکرد.' : '؛ با حسابدار هماهنگ کنید.') };
    }
    back.push(x);
  }
  return r; }

/* the change of one payment with its checks; the payee of a typed cheque is checked first */
async function setPaymentStatus(db, req, role) {
  { const e = checkAndRememberChequePayee(req); if (e) return { ok: false, error: e }; }
  const st = ['wait', 'ok', 'bounce', 'del'].includes(req.st) ? req.st : '';
  if (!st) return { ok: false, error: 'وضعیت نامعتبر است.' };
  const row = await db.prepare('SELECT * FROM pays WHERE id=?').bind(String(req.pid || '')).first();
  if (!row) return { ok: false, error: 'این پرداخت پیدا نشد.' };
  if (row.st === 'del') return { ok: false, error: 'این پرداخت قبلاً حذف شده است.' };
  { const set = await readAccountingSettings(db); if (set.lockDay && tehranDay(row.at) <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' }; }
  if (role !== 'accountant') { const d0 = tehranDay(row.at), hd = await cashHold(db, d0, row.kind === 'cash'); if (hd) return { ok: false, error: hd === d0 ? 'صندوق آن روز بسته شده است؛ تغییر یا حذف این پرداخت فقط با حسابدار ممکن است.' : cashHeldMsg(d0, hd, 'تغییر یا حذف پرداخت') }; } /* fa1 K: also a day before a closed day that carries it */
  await initPaymentHistory(db); const cday = row.kind !== 'chq' ? '' : row.st === st ? getChequeStatusDay(row) : tehranDay(); /* the same status again does not move the day of a cashed cheque */
  const r = (await db.batch([...closedCashOps(db, row.kind === 'cash' && st === 'del' ? { [tehranDay(row.at)]: -(Number(row.amount) || 0) } : {}, "EXISTS (SELECT 1 FROM pays WHERE id=? AND COALESCE(st,'')<>'del')", row.id),
    db.prepare('UPDATE pays SET st=?, upd=?, cday=?, note=CASE WHEN ?<>\'\' THEN ? ELSE note END WHERE id=?').bind(st, nowIso(), cday, trimToLength(req.note, 300), trimToLength(req.note, 300), row.id)])).pop();
  if (!r.meta.changes) return { ok: false, error: 'این پرداخت پیدا نشد.' };
  if (st === 'bounce') { try { await addCollectionTask(db, row.plan, 'چک برگشتی ' + (Number(row.amount) || 0) + ' تومان' + (row.no ? ' (شماره ' + row.no + ')' : '')); } catch (e) { } }
  await bumpQueueVersion(db).run();
  const carry = row.kind === 'cash' ? await cashCarry(db, tehranDay(row.at)) : null; /* fa1 K: the next closed day follows */
  return { ok: true, carry, pay: { patient: trimToLength(row.name, 60), kind: row.kind, amount: Number(row.amount) || 0, day: tehranDay(row.at), from: row.st, to: st } };
}
