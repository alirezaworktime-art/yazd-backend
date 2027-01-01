/* one payment for two files (e.g. a couple): balances, the split and its shares */
/* ---------- owner, 2026-12-10: reception money requests
   (1) runJointPaymentOp: one settlement for two files (e.g. a couple). op 'bal' gives both balances; op 'pay' records every payment row split between the two
       files (each share is a normal addPayment of its own file, pid jt-<jid>-<row><a|b>, so a resend never doubles); the shares of one row carry the same
       pays.grp ('jg-<jid>-<row>'): one cheque, two shares. Every share is checked before anything is written; the sum of the shares must be the row.
       Owner 2026-12-20: the split is the server's, never typed: the money first fills what is still owed of the FIRST file's surgery part, the rest goes
       to the second file (its surgery part, anything beyond is its credit); the prosthesis part is never in the split (it is paid on its own day at that
       day's price). The split is kept in joint_pay (a resend uses it). When the first file's surgery part later changes, both files show a question
       (listJointPayments); op 'resplit' answers it: «yes» moves the difference between the two files as two linked rows (moveMoney, finance/credit-transfer.js),
       «no» keeps the split; both are written to the history of both files.
   (2) a share of a grouped cheque changed by setPaymentStatus (cashed / bounced / waiting / deleted) changes the other share the same way; the cheque lists and
       the day's cheque count show a grouped cheque once.
   (3) changeReimplantTariff: reception (or the consultant / manager) changes the typed re-implant tariff of one tooth of a surgery session (imp[k].rp, default 0 =
       free, owner's rule) on the surgery day only; the recorded actual cost and, after the last session, the difference move by exactly the change.
   (4) staff queue: rcmBal = { id: { d: owed now } | { c: credit } } (>= 100,000 toman) for the «بدهکار» / «بستانکار» badge on reception cards.
   (5) discharge is not stopped by an open surgery-cost difference; the difference stays in the balance and is settled from
       «تعیین تکلیف مالی»; a short payment is still asked with its reason (checkPaymentGate 'dis') and makes the «وصول مانده» task. ---------- */
const RCM_ROLES = { staff: 1, consultant: 1, manager: 1 };
let RCM_COL = false;
async function initJointPayments(db) { if (RCM_COL) return; try { await db.prepare('ALTER TABLE pays ADD COLUMN grp TEXT').run(); } catch (e) { } try { await db.prepare('CREATE INDEX IF NOT EXISTS pays_grp ON pays(grp)').run(); } catch (e) { }
  /* one row per joint payment: the two files, the whole amount, the first file's share now (sa), what that file still owed of its surgery part when it was
     paid (oa), its surgery part then (need0) and the surgery part the last re-split question was answered for (nack); sh = the split of every row */
  await db.prepare('CREATE TABLE IF NOT EXISTS joint_pay (jid TEXT PRIMARY KEY, a TEXT, b TEXT, total INTEGER, sa INTEGER, oa INTEGER, need0 INTEGER, nack INTEGER, sh TEXT, at TEXT, by TEXT, log TEXT)').run();
  try { await db.prepare('CREATE INDEX IF NOT EXISTS joint_pay_a ON joint_pay(a)').run(); await db.prepare('CREATE INDEX IF NOT EXISTS joint_pay_b ON joint_pay(b)').run(); } catch (e) { }
  RCM_COL = true; }
const parseReceptionAmount = v => { const n = parseInt(toEnglishDigits(v == null ? '' : String(v)).replace(/[^\d]/g, ''), 10); return Number.isFinite(n) && n >= 0 && n <= 1e13 ? n : NaN; };
const getFileNumber = o => { const d = parseJsonOr(o && o.data, {}) || {}; return String((d.h || {}).file || ''); };

/* the note of one share: the other file and the whole amount */
const describeJointShare = (other, kind, total) => 'از پرداخت مشترک با پرونده‌ی ' + (getFileNumber(other) ? getFileNumber(other) + ' ' : '') + (other.name || '') + (kind === 'chq' ? ' (کل چک ' : ' (کل ') + formatPersianNumber(total) + ' تومان)';

/* (1) joint settlement */
async function getJointFileBalance(db, o) {
  const b = await loadPatientBalance(db, o), s = await getSurgeryPartOwed(db, o);
  return { id: o.id, name: o.name || '', file: getFileNumber(o), status: o.status || '', total: b.total, paid: b.paid, wait: b.wait, rest: b.rest, credit: b.credit, creditW: b.creditW, hold: b.hold, surg: Math.max(0, await getStepPaymentShortfall(db, o, 'surg')), sNeed: s.need, sOwe: s.owed, split: await loadBalanceByPart(db, o, b) };
}
/* the surgery part of a file (as the discharge gate counts it: the consultation's surgery part scaled to the plan total, plus an open surgery-day
   difference) and what is still owed of it (cash + cheques in hand count as paid, as everywhere); the prosthesis part is not in it.
   The unpaid rest of an old paper course is owed with the surgery part, as the split of the balance shows it (splitBalanceByPart): owed has it, need (whose change asks for a new split) does not;
   spare: what the file holds beyond both */
async function getSurgeryPartOwed(db, o) {
  const b = await loadPatientBalance(db, Object.assign({}, o, { _fx7gate: 'dis' }));
  const need = calculatePartCosts(o, b).S, got = receivedForSurgeryPart(o, b); /* the money of the prosthesis part does not stand for the surgery part (owedNowAndLater) */
  const d = parseJsonOr(o.data, {}) || {}, paper = Math.max(0, paperCourseCost(d) - paperCourseMoney(d, b)), xtra = Number(b.xtraOpen) || 0, short = Number(b.short) || 0; /* short: money given back that a bounced cheque left unpaid; xtra: what no money covers yet of the invoices outside the plan; the split has them in the surgery part too */
  return { need, owed: Math.max(0, Math.min(b.rest + xtra, need + (Number(b.othOpen) || 0) + paper + xtra + short - got)), spare: Math.max(0, got - short - need - paper) };
}
/* the second file of a joint payment or of a credit transfer (no more than 20): by name, national id, mobile or any number shown as this patient's file
   number — the site number, the number on the paper file, the number of an earlier / later file of the same patient, the one written on an invoice or a lab
   order. The exact number comes first, then what the search of every box finds
   (rankPatientMatch; the manager only by a whole national id or mobile, and he receives neither). A patient who cannot take part is listed too, with the reason (no), and is not selectable. */
function whyNotSecondFile(o) {
  if (o.queue === 'lost') return 'بیمار انصراف داده است';
  if (['confirmed', 'modified'].includes(o.status || '')) return '';
  return (o.status || 'queued') === 'queued' ? 'طرح درمان هنوز نوشته نشده' : 'طرح هنوز تأیید نشده';
}
async function findSecondFile(db, req, role) {
  const Q = parsePatientSearch(trimToLength(req.q, 60)); if (!Q || Q.joined.length < 2) return { ok: true, items: [] };
  const num = toFileNumberKey(Q.joined), manager = role === 'manager', me = trimToLength((Array.isArray(req.ids) && req.ids[0]) || '', 60);
  /* only the patient's own fields: the same text elsewhere in a plan (staff names, notes) is not this patient */
  const { results } = await db.prepare("SELECT id, name, nid, status, queue, json_extract(CASE WHEN json_valid(data) THEN data ELSE '{}' END,'$.h.file','$.h.pfile','$.h.nid','$.h.mobile','$.h.phone','$.h.prev','$.h.name') h FROM plans WHERE typeof(id)<>'' ORDER BY rowid DESC").all();
  const P = (results || []).map(o => { const [file, pfile, nid, mobile, phone, prev, hn] = (parseJsonOr(o.h, []) || []).map(v => v == null ? '' : String(v)); return { id: o.id, status: o.status, queue: o.queue, name: o.name || hn || '', nids: [o.nid, nid].map(keepDigitsOnly), file, pfile, phone: mobile || phone || '', prev, r: 9, note: '' }; });
  const set = (p, r, note) => { if (p && r < p.r) { p.r = r; p.note = note || ''; } };
  for (const p of P) {
    const nums = [p.file, p.pfile].filter(Boolean), exact = nums.find(n => toFileNumberKey(n) === num), paper = x => x === p.pfile && x !== (p.file || p.pfile) ? 'شماره‌ی کاغذی: ' + x : '';
    if (exact !== undefined) { set(p, 0, paper(exact)); continue; }
    if (Q.digits.length >= (manager ? 10 : 5) && p.nids.includes(Q.digits)) set(p, 1);
    for (const nid of p.nids) { const k = rankPatientMatch(Q, { fno: p.file, name: p.name, nid, phone: p.phone }, manager); if (k) set(p, k + 2); }
    if (p.pfile && rankPatientMatch(Q, { fno: p.pfile })) set(p, 4, paper(p.pfile));
  }
  if (/\d/.test(num)) {
    const byId = new Map(P.map(p => [p.id, p])), links = new Map(), link = (a, b) => links.set(a, (links.get(a) || []).concat(b));
    /* a linked file that now carries another national id is another patient's */
    const other = (a, b) => { const x = a.nids.filter(Boolean), y = b.nids.filter(Boolean); return x.length > 0 && y.length > 0 && !x.some(n => y.includes(n)); };
    for (const p of P) if (p.prev && byId.has(p.prev) && !other(p, byId.get(p.prev))) { link(p.id, p.prev); link(p.prev, p.id); }
    for (const p of P.filter(x => x.r === 0)) { const seen = new Set([p.id]), go = [p.id]; while (go.length) for (const id of links.get(go.pop()) || []) if (!seen.has(id)) { seen.add(id); go.push(id); set(byId.get(id), 2, 'پرونده‌ی دیگر همین بیمار: ' + (toFileNumberKey(p.file) === num ? p.file : p.pfile)); } }
    const elsewhere = async (sql, label) => { let L = []; try { L = (await db.prepare(sql).all()).results || []; } catch (e) { return; } /* the table is made at its first use */ for (const x of L) if (toFileNumberKey(x.f) === num) set(byId.get(x.plan), 3, label + ': ' + x.f); };
    await elsewhere("SELECT DISTINCT plan, pfile f FROM fin_inv WHERE st='ok' AND COALESCE(plan,'')<>'' AND COALESCE(pfile,'')<>''", 'شماره‌ی روی فاکتور');
    await elsewhere("SELECT plan, f FROM (SELECT plan, CASE WHEN json_valid(data) THEN json_extract(data,'$.file') END f FROM labs WHERE COALESCE(plan,'')<>'') WHERE COALESCE(f,'')<>''", 'شماره‌ی روی سفارش لابراتوار');
  }
  /* the open file itself is listed only when its own number or national id is typed */
  const found = P.filter(p => p.r < 9 && (p.id !== me || p.r < 2)).map(p => ({ p, no: p.id === me ? 'همین پرونده‌ی باز است' : whyNotSecondFile(p) }));
  found.sort((a, b) => a.p.r - b.p.r || (a.no ? 1 : 0) - (b.no ? 1 : 0));
  return { ok: true, items: found.slice(0, 20).map(({ p, no }) => Object.assign({ id: p.id, name: p.name, file: p.file || p.pfile, phone: !manager && p.phone.length >= 4 ? '…' + p.phone.slice(-4) : '' }, p.note ? { note: p.note } : {}, no ? { no } : {})) };
}
async function runJointPaymentOp(db, req, role) {
  if (!RCM_ROLES[role]) return { ok: false, error: 'تسویه‌ی مشترک با پذیرش، مشاور یا مدیر است.' };
  await initJointPayments(db);
  if (req.op === 'find') return findSecondFile(db, req, role);
  if (req.op === 'resplit') return resplitJointPayment(db, req, role);
  const ids = Array.isArray(req.ids) ? req.ids.map(x => trimToLength(x, 60)) : [];
  if (ids.length !== 2 || !ids[0] || !ids[1] || ids[0] === ids[1]) return { ok: false, error: 'دو پرونده‌ی جدا برای تسویه‌ی مشترک انتخاب کنید.' };
  const O = [await getRow(db, ids[0]), await getRow(db, ids[1])];
  if (!O[0] || !O[1]) return { ok: false, error: 'یکی از دو پرونده پیدا نشد.' };
  if (req.op === 'bal') return { ok: true, files: [await getJointFileBalance(db, O[0]), await getJointFileBalance(db, O[1])] };
  if (req.op !== 'pay') return { ok: false, error: 'درخواست نامعتبر' };
  for (const o of O) if (!['confirmed', 'modified'].includes(o.status || '')) return { ok: false, error: '«' + (o.name || 'بیمار') + '» هنوز طرح درمان تأییدشده ندارد؛ تسویه‌ی مشترک فقط برای دو پرونده‌ی تأییدشده است.' };
  const jid = String(req.jid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 24);
  if (jid.length < 8) return { ok: false, error: 'شناسه‌ی فرم نامعتبر است؛ فرم را دوباره باز کنید.' };
  const rows = Array.isArray(req.rows) ? req.rows : [], P = await listJointProsthesisMoney(db, req, role, O, jid); if (P.error) return { ok: false, error: P.error };
  if (!rows.length) return P.jobs.length ? payJointProsthesisMoney(db, req, role, O, P.jobs, { ok: true, n: 0, dup: 0, pids: [], split: [], sa: 0, sb: 0 }) : { ok: false, error: 'هیچ مبلغی برای ثبت نیست.' };
  if (rows.length > 40) return { ok: false, error: 'تعداد ردیف‌ها بیش از حد است.' };
  const by = trimToLength(req.by, 60);
  /* owner 2026-12-20: the split is computed here (the first file's surgery part still owed first, the rest to the second file); a resend of the same
     form (same jid) uses the split recorded the first time; a page that shows another split (the balance changed meanwhile) is refused */
  let rec = await db.prepare('SELECT * FROM joint_pay WHERE jid=?').bind(jid).first();
  if (rec && (rec.a !== O[0].id || rec.b !== O[1].id)) return { ok: false, error: 'شناسه‌ی فرم نامعتبر است؛ فرم را دوباره باز کنید.' };
  const SH = rec ? (parseJsonOr(rec.sh, []) || []) : [], s0 = rec ? null : await getSurgeryPartOwed(db, O[0]); let left = s0 ? s0.owed : 0;
  if (rec && SH.length !== rows.length) return { ok: false, error: 'این فرم قبلاً با ردیف‌های دیگری ثبت شده است؛ فرم را دوباره باز کنید.' };
  /* every share is checked first (the same checks as addPayment), so a refusal writes nothing */
  const jobs = [];
  for (let i = 0; i < rows.length; i++) {
    const x = rows[i] || {}, n = i + 1, kind = ['cash', 'card', 'chq'].includes(x.kind) ? x.kind : '';
    if (!kind) return { ok: false, error: 'نوع پرداخت ردیف ' + n + ' را انتخاب کنید.' };
    const amt = parseReceptionAmount(x.amount);
    if (!(amt > 0)) return { ok: false, error: 'مبلغ ردیف ' + n + ' را وارد کنید.' };
    let sh;
    if (rec) { sh = (SH[i] || []).map(Number); if (sh.length !== 2 || sh[0] + sh[1] !== amt) return { ok: false, error: 'این فرم قبلاً با مبلغ دیگری ثبت شده است؛ فرم را دوباره باز کنید.' }; }
    else { const a = Math.min(amt, left); left -= a; sh = [a, amt - a]; SH.push(sh); }
    if (Array.isArray(x.sh)) { const c = x.sh.map(parseReceptionAmount); if (c.length !== 2 || c[0] !== sh[0] || c[1] !== sh[1]) return { ok: false, error: 'مانده‌ی پارت جراحی «' + (O[0].name || 'پرونده‌ی اول') + '» عوض شده است؛ تقسیم تازه را ببینید و دوباره ثبت کنید. چیزی ثبت نشد.' }; }
    for (let k = 0; k < 2; k++) {
      if (!sh[k]) continue;
      const note = describeJointShare(O[1 - k], kind, amt);
      const pay = { kind, part: 's', amount: sh[k], due: x.due || '', no: x.no || '', bank: x.bank || '', ctype: x.ctype || '', payee: x.payee || '', pos: x.pos || '', acct: x.acct || '', xnote: x.xnote || '', by, note: trimToLength(note, 300) };
      const q = { id: O[k].id, pid: 'jt-' + jid + '-' + n + (k ? 'b' : 'a'), pay, _r5: role, _role: role, sendId: '' };
      { const e = checkAndRememberChequePayee(q); if (e) return { ok: false, error: 'ردیف ' + n + ': ' + e }; }
      { const e = getAmountError(pay.amount); if (e) return { ok: false, error: 'ردیف ' + n + ': ' + e }; }
      const mp = await mapCardTransferAccount(db, dropCardTransferMark(pay)), c = cleanPay(mp);
      if (!c.kind || !c.amount) return { ok: false, error: 'ردیف ' + n + ' نامعتبر است.' };
      if (c.kind === 'chq' && !c.due) return { ok: false, error: 'ردیف ' + n + ': تاریخ سررسید چک را درست وارد کنید.' };
      { const e = checkChequeDetails(c); if (e) return { ok: false, error: 'ردیف ' + n + ': ' + e }; }
      if (c.pos) { await initCardReaders(db); if (!(await db.prepare(`SELECT id FROM fin_bank WHERE id=? AND kind='pos'`).bind(c.pos).first())) return { ok: false, error: 'ردیف ' + n + ': کارتخوان انتخاب‌شده پیدا نشد.' }; }
      jobs.push({ q, grp: 'jg-' + jid + '-' + n, k, n });
    }
  }
  if (role !== 'accountant') { const ex = await db.prepare(`SELECT COUNT(*) c FROM pays WHERE id LIKE ? AND st<>'del'`).bind('jt-' + jid + '-%').first(); if (!(ex && ex.c) && await isCashDayClosed(db, tehranDay())) return { ok: false, error: getClosedCashDayMessage(tehranDay()) }; }
  const tot = rows.reduce((s, x) => s + (parseReceptionAmount(x.amount) || 0), 0), sa = SH.reduce((s, x) => s + (Number(x[0]) || 0), 0);
  if (!rec) { await db.prepare('INSERT OR IGNORE INTO joint_pay (jid,a,b,total,sa,oa,need0,nack,sh,at,by,log) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(jid, O[0].id, O[1].id, tot, sa, s0.owed, s0.need, s0.need, JSON.stringify(SH), nowIso(), by, '[]').run();
    rec = await db.prepare('SELECT * FROM joint_pay WHERE jid=?').bind(jid).first(); if (!rec || rec.sh !== JSON.stringify(SH)) return { ok: false, error: 'همین فرم هم‌زمان با تقسیم دیگری ثبت شد؛ فرم را دوباره باز کنید.' }; }
  let done = 0, dup = 0; const ids2 = [];
  for (const j of jobs) {
    const r = await addPayment(db, j.q);
    if (!r || r.ok === false) return { ok: false, error: (done ? done + ' سهم ثبت شد و ' : '') + 'ثبت ردیف ' + j.n + ' انجام نشد: ' + ((r && r.error) || 'خطا') + ' — همین فرم را دوباره ثبت کنید؛ چیزی دوبار ثبت نمی‌شود.' };
    if (j.q.pay.kind === 'chq') await db.prepare('UPDATE pays SET grp=? WHERE id=?').bind(j.grp, r.id).run(); ids2.push(r.id); /* only the shares of one cheque are linked */
    r.dup ? dup++ : done++;
  }
  /* the history of both files */
  const ops = [];
  if (done) for (let k = 0; k < 2; k++) {
    const mine = jobs.filter(j => j.k === k).reduce((s, j) => s + j.q.pay.amount, 0);
    ops.push(prepareReceptionMoneyEventInsert(db, O[k].id, by, role, 'پرداخت مشترک با ' + (O[1 - k].name || 'پرونده‌ی دیگر'), 'سهم این پرونده ' + formatPersianNumber(mine) + ' از ' + formatPersianNumber(tot) + ' تومان' + (k ? ' (بعد از پارت جراحی پرونده‌ی اول)' : ' (پارت جراحی همین پرونده)') + (getFileNumber(O[1 - k]) ? ' · پرونده‌ی دیگر ' + getFileNumber(O[1 - k]) : '')));
  }
  ops.push(bumpQueueVersion(db)); await db.batch(ops);
  for (const o of O) { try { if (String(o.id).startsWith('arc-')) await syncPaperFileBalance(db, o.id); } catch (e) { } }
  return payJointProsthesisMoney(db, req, role, O, P.jobs, { ok: true, n: done, dup, pids: ids2, split: SH, sa, sb: tot - sa });
}
/* «علی‌الحساب پارت پروتز» with a joint payment (owner, 2026-12-27): money of the prosthesis part of either file, received the same day. Never in the split of the surgery money; every amount is a payment of its own
   (part 'p', id jp-…) and is checked before anything is written. req.pros: [{ f: 0 | 1, amount, kind, pos, acct, xnote }] */
async function listJointProsthesisMoney(db, req, role, O, jid) {
  const L = (Array.isArray(req.pros) ? req.pros : []).slice(0, 4), jobs = [], seen = {};
  for (const x of L) {
    const f = Number(x && x.f), o = O[f], kind = ['cash', 'card'].includes(x && x.kind) ? x.kind : '', amount = parseReceptionAmount(x && x.amount); if (!o || seen[f] || !kind || !(amount > 0)) return { error: 'مبلغ یا روش دریافت پارت پروتز درست نیست.' }; seen[f] = 1;
    const who = '«' + (o.name || 'بیمار') + '»', q = { id: o.id, pid: 'jp-' + jid + '-' + (f ? 'b' : 'a'), pay: { kind, part: 'p', amount, pos: x.pos || '', acct: x.acct || '', xnote: x.xnote || '', by: trimToLength(req.by, 60), note: 'علی‌الحساب پارت پروتز' }, _r5: role, _role: role, sendId: '' };
    { const e = getAmountError(amount); if (e) return { error: 'پارت پروتز ' + who + ': ' + e }; }
    const c = cleanPay(await mapCardTransferAccount(db, dropCardTransferMark(q.pay))); if (c.pos) { await initCardReaders(db); if (!(await db.prepare(`SELECT id FROM fin_bank WHERE id=? AND kind='pos'`).bind(c.pos).first())) return { error: 'پارت پروتز ' + who + ': کارتخوان انتخاب‌شده پیدا نشد.' }; }
    if (!(await db.prepare('SELECT id FROM pays WHERE id=?').bind(q.pid).first())) { const r = Math.max(0, (await loadBalanceByPart(db, o)).pRest); if (amount > r) return { error: 'مبلغ پروتز ' + who + ' بیشتر از مانده‌ی پارت پروتز (' + formatPersianNumber(r) + ' تومان) است. چیزی ثبت نشد.' };
      if (role !== 'accountant' && await isCashDayClosed(db, tehranDay())) return { error: getClosedCashDayMessage(tehranDay()) }; }
    jobs.push({ f, q });
  }
  return { jobs };
}
async function payJointProsthesisMoney(db, req, role, O, jobs, out) {
  for (const { f, q } of jobs) { const r = await addPayment(db, q); if (!r || r.ok === false) return { ok: false, error: (out.n ? out.n + ' مبلغ ثبت شد و ' : '') + 'ثبت پارت پروتز انجام نشد: ' + ((r && r.error) || 'خطا') + ' — همین فرم را دوباره ثبت کنید؛ چیزی دوبار ثبت نمی‌شود.' };
    out.pids.push(r.id); if (r.dup) { out.dup++; continue; } out.n++;
    await db.batch([prepareReceptionMoneyEventInsert(db, O[f].id, trimToLength(req.by, 60), role, 'علی‌الحساب پارت پروتز', formatPersianNumber(q.pay.amount) + ' تومان همراه پرداخت مشترک با ' + (O[1 - f].name || 'پرونده‌ی دیگر') + '؛ جدا از پارت جراحی'), bumpQueueVersion(db)]); }
  out.files = [await getJointFileBalance(db, await getRow(db, O[0].id)), await getJointFileBalance(db, await getRow(db, O[1].id))]; return out;
}

/* merge the shares of a grouped cheque into one row (amount = the whole cheque, both names) */
function mergeChequeShares(list, grpOf) {
  if (!Array.isArray(list) || !list.length) return list;
  const out = [], G = {};
  for (const x of list) { const g = x && grpOf(x); if (!g) { out.push(x); continue; }
    if (G[g]) { const m = G[g]; m.amount = (Number(m.amount) || 0) + (Number(x.amount) || 0); if (x.name && !String(m.name).split(' + ').includes(x.name)) m.name = m.name + ' + ' + x.name; m.shares = (m.shares || 1) + 1; (m.sharePids = m.sharePids || [m.id]).push(x.id); continue; }
    const m = Object.assign({}, x); G[g] = m; out.push(m); }
  return out;
}
async function loadPaymentGroups(db, ids) {
  const M = {}; if (!ids.length) return M; await initJointPayments(db);
  for (let i = 0; i < ids.length; i += 200) { const s = ids.slice(i, i + 200); const r = (await db.prepare(`SELECT id, grp FROM pays WHERE grp<>'' AND id IN (${s.map(() => '?').join(',')})`).bind(...s).all()).results; r.forEach(x => M[x.id] = x.grp); }
  return M;
}
