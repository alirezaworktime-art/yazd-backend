/* card-to-card receipts: the note reception types for them and the tick «به حساب نشست» (the accountant or the manager saw the money in the account) */
/* ---------- owner, 2026-12-29: «توضیحات برای کارت به کارت هم داشته باشیم که بتونیم چک کنیم به حسابمون نشسته یا نه»
   pays.xnote = what reception wrote (tracking number, name of the sender, hour), xok = when the tick was set ('' = not checked yet), xokby = who set it.
   The tick is only a mark: it touches no amount, no status and not pays.upd (the vouchers follow upd). One transfer of two files (joint payment) is one
   transfer in the bank, so its shares are ticked together; so are the two rows of one amount the settlement sheet split between the surgery and the prosthesis
   part. A correction of the amount, account or method clears it (correctPayment, correctJointPayment). ---------- */
const TRANSFER_CHECK_ROLES = { accountant: 1, manager: 1 };
const TRANSFER_CHECK_CLEARED = 'تیک «به حساب نشست» برداشته شد';
const cleanTransferNote = v => trimToLength(String(v == null ? '' : v).replace(/\s+/g, ' '), 200);
/* the account a card-to-card receipt went to, '' = not a card-to-card receipt; an early row has only its account in the bank field */
const getTransferAccount = p => !p || !['card', 'arc'].includes(p.kind) ? '' : p.meth === 'xfer' ? String(p.acct || p.bank || 'نامشخص') : p.kind === 'card' && !p.pos && CLINIC_CARD_ACCOUNTS.includes(p.bank) ? p.bank : '';
/* does a corrected payment stay the transfer that was ticked? */
const isSameTransfer = (row, amount, acct) => !!acct && getTransferAccount(row) === acct && (Number(row.amount) || 0) === amount;
const listTransferRowsBetween = async (db, where, args) => ((await db.prepare(`SELECT * FROM pays WHERE st<>'del' AND ((kind IN ('card','arc') AND meth='xfer') OR (kind='card' AND COALESCE(pos,'')='' AND COALESCE(bank,'')<>''))${where} ORDER BY at DESC, id`).bind(...args).all()).results || []).filter(getTransferAccount);
/* the rows that are one transfer in the bank share this beginning of their id: jt-<jid>-<n> (two files), pc-… before -s / -p (two parts; -r1 = recorded again after a void, another transfer than the part that stayed); '' = the row is alone */
const getTransferGroup = id => { const m = JOINT_SHARE_ID.exec(String(id)), q = /^(pc-.+)-[sp](-r\d+)?$/.exec(String(id)); return m ? 'jt-' + m[1] + '-' + m[2] : q ? q[1] + (q[2] || '') : ''; };
async function listSharesOfTransfer(db, row) {
  const k = getTransferGroup(row.id); if (!k) return [row];
  return ((await db.prepare("SELECT * FROM pays WHERE id LIKE ? AND st<>'del' ORDER BY id").bind(k.replace(/-r\d+$/, '') + '%').all()).results || []).filter(p => getTransferGroup(p.id) === k && getTransferAccount(p) === getTransferAccount(row));
}
/* what the person saw when ticking: another amount or account since then is refused */
const describeTransferVersion = (row, shares) => [Number(row.amount) || 0, getTransferAccount(row), shares.reduce((s, p) => s + (Number(p.amount) || 0), 0)].join('|');
/* the transfers of the days from … to; before = the ones not checked yet that are older than that */
async function listTransfers(db, req) {
  const td = tehranDay(), to = isDay(req.to) ? req.to : td, from = isDay(req.from) ? req.from : addDays(-30, to);
  /* pays.at is in UTC and the day is Tehran's: one day more on both sides, then the exact day */
  const near = (await listTransferRowsBetween(db, ' AND at>=? AND at<?', [new Date(Date.parse(from + 'T00:00:00Z') - 864e5).toISOString(), new Date(Date.parse(to + 'T00:00:00Z') + 2 * 864e5).toISOString()])).filter(p => { const d = tehranDay(p.at); return d >= from && d <= to; });
  const older = (await listTransferRowsBetween(db, " AND COALESCE(xok,'')='' AND at<?", [new Date(Date.parse(from + 'T00:00:00Z') + 864e5).toISOString()])).filter(p => tehranDay(p.at) < from);
  const plans = {}, planOf = async id => plans[id] || (plans[id] = await (async () => { const o = await getRow(db, id); return { name: (o && o.name) || '', file: o ? getFileNumber(o) : '' }; })()), items = [];
  for (const p of near) {
    const f = await planOf(p.plan), shares = await listSharesOfTransfer(db, p), other = shares.find(x => x.id !== p.id);
    const joint = other ? { whole: shares.reduce((s, x) => s + (Number(x.amount) || 0), 0), amount: Number(other.amount) || 0, part: other.part || '', same: other.plan === p.plan ? 1 : 0, ...(await planOf(other.plan)) } : null; /* the other share of the same transfer */
    items.push({ id: p.id, plan: p.plan, name: f.name || p.name || '', file: f.file, at: p.at, day: tehranDay(p.at), part: p.part || '', amount: Number(p.amount) || 0, acct: getTransferAccount(p), xnote: p.xnote || '', note: p.kind === 'arc' ? String(p.note || '').replace(/^پرداخت قبلی \([^)]*\)( — )?/, '') : getTypedPartOfJointNote(p.note), paper: p.kind === 'arc' ? 1 : 0, by: p.by || '', wrec: p.wrec || '', xok: p.xok || '', xokby: p.xokby || '', v: describeTransferVersion(p, shares), joint });
  }
  return { ok: true, from, to, items, accounts: CLINIC_CARD_ACCOUNTS, before: { n: older.length, amount: older.reduce((s, p) => s + (Number(p.amount) || 0), 0) } };
}
/* sets (on = 1) or takes off (on = 0) the tick of one transfer, with a line in the history of every file it belongs to */
async function setTransferCheck(db, req, role) {
  const row = await db.prepare('SELECT * FROM pays WHERE id=?').bind(trimToLength(req.pid, 80)).first();
  if (!row || row.st === 'del') return { ok: false, error: 'این کارت‌به‌کارت پیدا نشد یا باطل شده است؛ فهرست را تازه کنید.' };
  if (!getTransferAccount(row)) return { ok: false, error: 'این دریافت کارت‌به‌کارت نیست؛ فهرست را تازه کنید.' };
  const shares = await listSharesOfTransfer(db, row);
  if (String(req.v || '') !== describeTransferVersion(row, shares)) return { ok: false, error: 'مبلغ یا حساب این کارت‌به‌کارت عوض شده است؛ فهرست را تازه کنید و دوباره با حساب بانک مقایسه کنید. چیزی تغییر نکرد.' };
  const on = !!Number(req.on), todo = shares.filter(p => !!p.xok !== on); if (!todo.length) return { ok: true, same: 1, xok: row.xok || '', xokby: row.xokby || '' };
  const now = nowIso(), by = getPaymentRecorderName(req) || (role === 'manager' ? 'مدیر' : 'حسابدار');
  const U = await db.batch(todo.map(p => db.prepare("UPDATE pays SET xok=?, xokby=? WHERE id=? AND st<>'del' AND amount=? AND COALESCE(upd,'')=? AND COALESCE(xok,'')=?").bind(on ? now : '', on ? by : '', p.id, p.amount, p.upd || '', p.xok || '')));
  const done = todo.filter((p, i) => U[i].meta.changes); if (!done.length) return { ok: false, error: 'این کارت‌به‌کارت هم‌زمان تغییر کرد؛ فهرست را تازه کنید.' };
  await db.batch([...done.map(p => prepareFinanceEventInsert(db, p.plan, 'xferCheck', on ? 'کارت‌به‌کارت به حساب نشست' : TRANSFER_CHECK_CLEARED, formatPersianNumber(p.amount) + ' تومان · ' + formatJalaliDateOrText(tehranDay(p.at)) + ' · حساب ' + getTransferAccount(p) + (shares.some(x => x.plan !== p.plan) ? ' · سهم این پرونده از پرداخت مشترک' : '') + (p.xnote ? ' · ' + p.xnote : ''), by, role)), bumpQueueVersion(db)]);
  return { ok: true, ids: done.map(p => p.id), xok: on ? now : '', xokby: on ? by : '' };
}
async function runTransferCheckOp(db, req, role) {
  if (!TRANSFER_CHECK_ROLES[role]) return { ok: false, error: 'بررسی کارت‌به‌کارت‌ها با حسابدار یا مدیر است.' };
  await ensurePaymentMigrations(db); await initPaymentHistory(db);
  if (req.op === 'list') return listTransfers(db, req);
  if (req.op === 'set') return setTransferCheck(db, req, role);
  return { ok: false, error: 'درخواست نامعتبر' };
}
