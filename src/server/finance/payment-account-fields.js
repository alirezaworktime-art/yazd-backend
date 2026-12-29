/* the account behind a payment (card reader, card-to-card, cheque), its columns and their one-time migrations */
let PAYMENT_MIGRATION_RUN = null;
function ensurePaymentMigrations(db) { if (!PAYMENT_MIGRATION_RUN) PAYMENT_MIGRATION_RUN = runPaymentMigrations(db).catch(e => { PAYMENT_MIGRATION_RUN = null; console.error('fix7d init', e && e.message); }); return PAYMENT_MIGRATION_RUN; }
async function runPaymentMigrations(db) {
  for (const c of ['meth', 'acct', 'payee', 'ctype', 'xnote', 'xok', 'xokby'] /* the last three: finance/transfer-check.js */) { try { await db.prepare(`ALTER TABLE pays ADD COLUMN ${c} TEXT`).run(); } catch (e) { } }
  PAYMENT_METHOD_COLUMN_READY = true;
  await initCardReaders(db); await seedCardAccounts(db);
  const set = await readAccountingSettings(db), lock = set.lockDay || '';
  if (!(await kvGet(db, 'fix7dBanks'))) { /* M3: a bank account for each cheque payee (the cheque is cashed into that account) */
    for (const n of CHEQUE_PAYEES) { const ex = await db.prepare(`SELECT id FROM fin_bank WHERE kind='bank' AND name=?`).bind(n).first(); if (!ex) await saveCatalogEntry(db, { t: 'bank', x: { name: n, kind: 'bank' } }); }
    await kvSet(db, 'fix7dBanks', nowIso()).run(); }
  if (!(await kvGet(db, 'fix7dXfer'))) { /* M3: earlier card-to-card rows (destination only in pays.bank) → that account's sub-account; closed periods untouched */
    const P = {}; (await db.prepare(`SELECT id, name FROM fin_bank WHERE kind='pos'`).all()).results.forEach(b => { if (!P[b.name]) P[b.name] = b.id; });
    const rows = (await db.prepare(`SELECT id, bank, at FROM pays WHERE kind='card' AND COALESCE(pos,'')='' AND COALESCE(bank,'')<>'' AND st<>'del'`).all()).results, now = nowIso(), ops = [];
    for (const r of rows) { if (!CLINIC_CARD_ACCOUNTS.includes(r.bank) || !P[r.bank] || (lock && tehranDay(r.at) <= lock)) continue; ops.push(db.prepare(`UPDATE pays SET pos=?, acct=?, meth='xfer', upd=? WHERE id=?`).bind(P[r.bank], r.bank, now, r.id)); }
    for (let i = 0; i < ops.length; i += 100) await db.batch(ops.slice(i, i + 100));
    await kvSet(db, 'fix7dXfer', nowIso()).run(); VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; }
  if (!(await kvGet(db, 'fix7dPayee'))) { /* M3: cheque kind and payee from the note into their own fields (upd kept: the collect voucher day stays) */
    const rows = (await db.prepare(`SELECT id, note FROM pays WHERE kind='chq' AND COALESCE(payee,'')='' AND COALESCE(note,'') LIKE '%در وجه%'`).all()).results, ops = [];
    for (const r of rows) { const pe = CHEQUE_PAYEES.find(n => String(r.note).includes('در وجه ' + n)) || '', ct = Object.keys(CHEQUE_TYPE_LABELS).find(k => String(r.note).includes(CHEQUE_TYPE_LABELS[k])) || ''; if (pe || ct) ops.push(db.prepare('UPDATE pays SET payee=?, ctype=? WHERE id=?').bind(pe, ct, r.id)); }
    for (let i = 0; i < ops.length; i += 100) await db.batch(ops.slice(i, i + 100));
    await kvSet(db, 'fix7dPayee', nowIso()).run(); VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; }
  if (!(await kvGet(db, 'fix7dArc'))) { /* M1: paper files whose implied earlier payment ate later payments: recompute from the earlier payments only */
    const ids = (await db.prepare(`SELECT DISTINCT plan FROM pays WHERE plan LIKE 'arc-%' AND kind<>'arc' AND st<>'del'`).all()).results.map(r => r.plan);
    for (const id of ids) { try { await syncPaperFileBalance(db, id); } catch (e) { } }
    await kvSet(db, 'fix7dArc', nowIso()).run(); }
}
/* the card-to-card marker is set only by mapCardTransferAccount below, never taken from a payment sent by the page */
function dropCardTransferMark(p) { if (p && typeof p === 'object') delete p._xfer; return p; }
/* M3: card-to-card destination → the account's own row (CLINIC_CARD_ACCOUNTS are seeded as rows of 1104); cheque kind/payee → fields */
async function mapCardTransferAccount(db, p) {
  if (!p || typeof p !== 'object') return p;
  const q = Object.assign({}, p), xnote = cleanTransferNote(q.xnote); q.xnote = '';
  if (q.kind === 'card' && !q.pos && CLINIC_CARD_ACCOUNTS.includes(q.acct)) { const b = await db.prepare(`SELECT id FROM fin_bank WHERE kind='pos' AND name=? ORDER BY active DESC, rowid LIMIT 1`).bind(q.acct).first();
    if (b) { q.pos = b.id; q._xfer = q.acct; q.xnote = xnote; q.note = trimToLength('کارت‌به‌کارت به حساب ' + q.acct + (q.note ? ' · ' + q.note : ''), 300); } }
  return q;
}
const preparePaymentDetailsUpdate = (db, id, q) => db.prepare(`UPDATE pays SET meth=CASE WHEN ?<>'' THEN ? ELSE meth END, acct=CASE WHEN ?<>'' THEN ? ELSE acct END, payee=CASE WHEN ?<>'' THEN ? ELSE payee END, ctype=CASE WHEN ?<>'' THEN ? ELSE ctype END, xnote=CASE WHEN ?<>'' THEN ? ELSE xnote END WHERE id=?`)
  .bind(...[q._xfer ? 'xfer' : '', q._xfer || '', q.kind === 'chq' && CHEQUE_PAYEES.includes(q.payee) ? q.payee : '', q.kind === 'chq' && CHEQUE_TYPE_LABELS[q.ctype] ? q.ctype : '', q._xfer ? q.xnote : ''].flatMap(v => [v, v]), id);
/* card-to-card rows written by settleDone / invoices (ids not returned): fields from the note */
async function fixCardTransferRows(db, plan) {
  const rows = (await db.prepare(`SELECT id, note FROM pays WHERE plan=? AND kind='card' AND COALESCE(meth,'')='' AND COALESCE(note,'') LIKE 'کارت‌به‌کارت به حساب %'`).bind(plan).all()).results;
  for (const r of rows) { const a = CLINIC_CARD_ACCOUNTS.find(n => String(r.note).startsWith('کارت‌به‌کارت به حساب ' + n)); if (a) await db.prepare(`UPDATE pays SET meth='xfer', acct=? WHERE id=?`).bind(a, r.id).run(); }
}
