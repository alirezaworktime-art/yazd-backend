/* ---------- payment corrections (owner, 2026-12-20)
   (1) payEdit: reception, the accountant or the manager corrects a recorded payment of the patient (amount, day, cash / card reader / card-to-card /
       cheque and its fields, part, note) with a reason. The row keeps its id (cheque status, refunds and the accounting voucher follow it); the version
       before, who, when and why go to pay_hist and the patient history. A payment of a closed accounting period or of a closed cash day: only the manager
       (the stored expected cash of that closed day moves by the same amount, the next closed days follow by cashCarry / finSync). A payment that backs a
       refund cannot drop below it; a share of a joint payment, a credit transfer and a paper-file payment are not corrected here.
   (2) pay_hist also keeps every status change (وصول / برگشت / «باطل» = st 'del', the row stays) with the row as it was, so the note typed with the
       change never loses the earlier one.
   (3) creditMove: «انتقال بستانکاری» — part of a file's credit (at most its credit) goes to another file as two linked rows of kind 'tr' (−amount in the
       file it leaves, +amount in the file it reaches, same pays.grp 'cm-<id>'), today. It is not new money: the cash box, the day's receipts and the
       receipt reports leave kind 'tr' out; the accounting moves it between the two patients' receivable (one voucher, finSync). op 'undo' voids both
       rows (st 'del') with the reason, unless the receiving file's refunds rely on it. moveMoney is also used by the joint-payment re-split. ---------- */
const PAYFIX_ROLES = { staff: 1, accountant: 1, manager: 1 };
const PAYFIX_F = ['kind', 'part', 'amount', 'due', 'no', 'bank', 'pos', 'acct', 'meth', 'payee', 'ctype', 'note', 'st'];
let PAYFIX_INIT = false;
async function payFixInit(db) {
  if (PAYFIX_INIT) return;
  try { await db.prepare('ALTER TABLE pays ADD COLUMN ed INTEGER').run(); } catch (e) { }
  try { await db.prepare('ALTER TABLE pays ADD COLUMN fol TEXT').run(); } catch (e) { } /* a moved part of a cheque share: the cheque (its grp, else its id) whose status it follows */
  try { await db.prepare('ALTER TABLE pays ADD COLUMN cday TEXT').run(); } catch (e) { } /* the day a cheque was cashed / bounced */
  try { await db.prepare('ALTER TABLE pays ADD COLUMN cver INTEGER').run(); } catch (e) { }
  await db.prepare('CREATE TABLE IF NOT EXISTS pay_hist (id TEXT PRIMARY KEY, pid TEXT, plan TEXT, at TEXT, by TEXT, role TEXT, act TEXT, reason TEXT, old TEXT, nw TEXT)').run();
  try { await db.prepare('CREATE INDEX IF NOT EXISTS pay_hist_plan ON pay_hist(plan, at)').run(); } catch (e) { }
  await rcmInit(db); PAYFIX_INIT = true;
}
const paySnap = p => { if (!p) return null; const s = { day: tehranDay(p.at) }; PAYFIX_F.forEach(k => { s[k] = p[k] == null ? '' : p[k]; }); s.amount = Number(p.amount) || 0; return s; };
const payHistOp = (db, row, act, reason, by, role, old, nw) => db.prepare('INSERT INTO pay_hist (id,pid,plan,at,by,role,act,reason,old,nw) VALUES (?,?,?,?,?,?,?,?,?,?)')
  .bind(uuid(), row.id, row.plan, nowIso(), tcut(by, 60), role || '', act, tcut(reason, 300), JSON.stringify(old || null), JSON.stringify(nw || null));
const payWho = req => tcut(req && req.by, 60) || ((req && req._user && req._user.name) || '');
/* the parts of a note written by the server itself (card-to-card account, cheque kind, payee): the correction form shows and sends only the typed part */
const payNoteTyped = n => String(n || '').split(' · ').filter(x => !/^(کارت‌به‌کارت به حساب |چک صیادی$|چک دیجیتال$|در وجه )/.test(x)).join(' · ');
async function payHistOf(db, plan) {
  await payFixInit(db);
  return ((await db.prepare('SELECT pid, at, by, role, act, reason, old, nw FROM pay_hist WHERE plan=? ORDER BY at').bind(plan).all()).results || []).map(h => Object.assign({}, h, { old: parse(h.old, null), nw: parse(h.nw, null) }));
}
const payFixDayMsg = d => 'صندوق روز ' + ux2J(d) + ' بسته شده است (نقد آن روز شمرده شده)؛ اصلاح پرداخت آن روز فقط با مدیر است.';

/* (1) correction */
async function payEdit(db, req, role) {
  if (!PAYFIX_ROLES[role]) return { ok: false, error: 'اصلاح پرداخت با پذیرش، حسابدار یا مدیر است.' };
  await fx7Init(db); await payFixInit(db);
  const row = await db.prepare('SELECT * FROM pays WHERE id=?').bind(tcut(req.pid, 80)).first();
  if (!row) return { ok: false, error: 'این پرداخت پیدا نشد.' };
  if (row.st === 'del') return { ok: false, error: 'این پرداخت باطل شده است و اصلاح نمی‌شود.' };
  if (row.kind === 'tr') return { ok: false, error: 'انتقال بستانکاری اصلاح نمی‌شود؛ آن را برگردانید و دوباره ثبت کنید.' };
  if (!['cash', 'card', 'chq'].includes(row.kind)) return { ok: false, error: 'پرداخت پرونده‌ی کاغذی از ویرایش همان پرونده‌ی کاغذی اصلاح می‌شود.' };
  if (row.grp || /^jt-/.test(String(row.id))) return { ok: false, error: 'این سهمی از پرداخت مشترک دو پرونده است و جدا اصلاح نمی‌شود؛ اگر اشتباه است، آن را باطل کنید و دوباره ثبت کنید.' };
  const why = tcut(req.reason, 300); if (why.length < 3) return { ok: false, error: 'دلیل اصلاح را بنویسید.' };
  const pay0 = Object.assign({}, req.pay && typeof req.pay === 'object' ? req.pay : {}); pay0.note = payNoteTyped(pay0.note);
  { const e = fx7AmtErr(pay0.amount); if (e) return { ok: false, error: e }; }
  { const e = q10Payee({ pay: pay0 }); if (e) return { ok: false, error: e }; }
  const q = await fx7MapPay(db, fx7NoXfer(pay0)), p = cleanPay(q);
  if (!p.kind) return { ok: false, error: 'نوع پرداخت را انتخاب کنید.' };
  if (!p.amount) return { ok: false, error: 'مبلغ را وارد کنید.' };
  if (p.kind === 'chq' && !p.due) return { ok: false, error: 'تاریخ سررسید چک را درست وارد کنید.' };
  { const e = id1Chq(p); if (e) return { ok: false, error: e }; }
  if (p.pos) { await posInit(db); if (!(await db.prepare(`SELECT id FROM fin_bank WHERE id=? AND kind='pos'`).bind(p.pos).first())) return { ok: false, error: 'کارتخوان انتخاب‌شده پیدا نشد.' }; }
  const td = tehranDay(), d0 = tehranDay(row.at), day = req.day == null || req.day === '' ? d0 : String(req.day);
  if (!isDay(day)) return { ok: false, error: 'تاریخ پرداخت درست نیست.' };
  if (day > td) return { ok: false, error: 'تاریخ پرداخت از امروز جلوتر است.' };
  const st = p.kind === row.kind ? row.st : p.kind === 'chq' ? 'wait' : 'ok';
  const meth = q._xfer ? 'xfer' : '', acct = q._xfer || '', payee = p.kind === 'chq' && FIN1_PAYEE.includes(q.payee) ? q.payee : '', ctype = p.kind === 'chq' && FIN1_CT[q.ctype] ? q.ctype : '';
  const old = paySnap(row), nw = { day, kind: p.kind, part: p.part, amount: p.amount, due: p.due, no: p.no, bank: p.bank, pos: p.pos, acct, meth, payee, ctype, note: p.note, st };
  if (PAYFIX_F.concat(['day']).every(k => String(old[k] == null ? '' : old[k]) === String(nw[k] == null ? '' : nw[k]))) return { ok: true, same: 1 };
  /* a closed accounting period or a closed cash day (the day itself, or a later close that counted this cash day): only the manager */
  const set = await finSet(db);
  if (role !== 'manager') {
    if (set.lockDay && (d0 <= set.lockDay || day <= set.lockDay)) return { ok: false, error: 'این پرداخت در دوره‌ی بسته‌شده‌ی حسابداری است؛ اصلاح آن فقط با مدیر است.' };
    for (const [d, c] of [[d0, row.kind === 'cash'], [day, p.kind === 'cash']]) { const hd = await cashHold(db, d, c); if (hd) return { ok: false, error: payFixDayMsg(hd) }; }
  }
  /* a payment that backs a refund of this file cannot drop below it */
  const okOld = row.st === 'ok' ? Number(row.amount) || 0 : 0, okNew = st === 'ok' ? p.amount : 0;
  if (okNew < okOld) {
    const okS = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st='ok'`).bind(row.plan).first()).s) || 0;
    const rf = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st IN ('open','paid')`).bind(row.plan).first()).s) || 0;
    if (rf > okS - okOld + okNew) return { ok: false, error: 'استرداد ثبت‌شده‌ی این بیمار (' + ux2N(rf) + ' تومان) به این پرداخت تکیه دارد؛ با این اصلاح دریافتی‌ها از آن کمتر می‌شود. اول استرداد را بررسی کنید. چیزی تغییر نکرد.' };
  }
  const at = day === d0 ? row.at : new Date(Date.parse(row.at) + (Date.parse(day + 'T12:00:00Z') - Date.parse(d0 + 'T12:00:00Z'))).toISOString(), now = nowIso(), by = payWho(req);
  /* a cashed / bounced cheque keeps the day it was cashed / bounced; only a corrected amount or payee writes that voucher again, on the same day */
  const done = row.kind === 'chq' && p.kind === 'chq' && ['ok', 'bounce'].includes(row.st), cday = done ? chqStDay(row) : '', cver = (Number(row.cver) || 0) + (done && (old.amount !== nw.amount || String(old.payee) !== nw.payee) ? 1 : 0);
  const u = await db.prepare(`UPDATE pays SET kind=?, part=?, amount=?, due=?, no=?, bank=?, at=?, note=?, pos=?, meth=?, acct=?, payee=?, ctype=?, st=?, upd=?, cday=?, cver=?, ed=COALESCE(ed,0)+1 WHERE id=? AND st<>'del' AND COALESCE(upd,'')=?`)
    .bind(p.kind, p.part, p.amount, p.due, p.no, p.bank, at, p.note, p.pos, meth, acct, payee, ctype, st, now, cday, cver, row.id, row.upd || '').run();
  if (!u.meta.changes) return { ok: false, error: 'این پرداخت هم‌زمان تغییر کرد؛ پرونده را دوباره باز کنید.' };
  const K = { cash: 'نقد', card: 'کارت', chq: 'چک' }, ch = [];
  if (old.amount !== nw.amount) ch.push('مبلغ ' + ux2N(old.amount) + ' ← ' + ux2N(nw.amount));
  if (old.day !== nw.day) ch.push('تاریخ ' + ux2J(old.day) + ' ← ' + ux2J(nw.day));
  if (old.kind !== nw.kind || String(old.pos) !== String(nw.pos) || String(old.acct) !== String(nw.acct)) ch.push('روش ' + (K[old.kind] || old.kind) + ' ← ' + (K[nw.kind] || nw.kind));
  if (nw.kind === 'chq' && (old.due !== nw.due || old.no !== nw.no || old.bank !== nw.bank || old.payee !== nw.payee || old.ctype !== nw.ctype)) ch.push('مشخصات چک');
  if (old.part !== nw.part) ch.push('بابت');
  if (payNoteTyped(old.note) !== payNoteTyped(nw.note)) ch.push('توضیح');
  const ops = [payHistOp(db, row, 'edit', why, by, role, old, nw), fx7Ev(db, row.plan, 'payEdit', 'اصلاح پرداخت', ch.join(' · ') + ' — دلیل: ' + why, by, role), bump(db)];
  /* a closed cash day the manager corrected: its expected cash moves by the cash that moved on it (its count stays), so its «کسری / اضافه» is right */
  const sh = {}; if (row.kind === 'cash' && row.st !== 'del') sh[d0] = (sh[d0] || 0) - (Number(row.amount) || 0); if (p.kind === 'cash') sh[day] = (sh[day] || 0) + p.amount;
  for (const d of Object.keys(sh)) if (sh[d]) ops.push(db.prepare('UPDATE cash SET expected=expected+?, diff=counted-(expected+?) WHERE day=? AND expected IS NOT NULL').bind(sh[d], sh[d], d));
  await db.batch(ops);
  for (const d of Object.keys(sh)) { try { await cashCarry(db, d); } catch (e) { } }
  try { if (String(row.plan).startsWith('arc-')) await arc6Sync(db, row.plan); } catch (e) { }
  FIN_SYNC_AT = 0;
  return { ok: true, plan: row.plan, old, pay: nw };
}

/* (3) credit transfer between two files: two linked rows, today. m.parts (re-split of a joint payment): one pair of rows per part; a part taken from a
   cheque share keeps that cheque's status (wait / ok / bounce) and follows it from then on (fol = the cheque's grp or id, see fx4PaySet__1) */
async function moveMoney(db, m) {
  const now = nowIso(), g = m.id, ff = rcmFile(m.from), ft = rcmFile(m.to), a = Math.round(m.amt);
  const parts = Array.isArray(m.parts) && m.parts.length ? m.parts : [{ amt: a, st: 'ok', fol: '' }];
  const nFrom = tcut(m.label + ' به پرونده‌ی ' + (ft ? ft + ' ' : '') + (m.to.name || '') + (m.why ? ' — ' + m.why : ''), 300);
  const nTo = tcut(m.label + ' از پرونده‌ی ' + (ff ? ff + ' ' : '') + (m.from.name || '') + (m.why ? ' — ' + m.why : ''), 300);
  const ins = (id, o, amt, part, note, x) => db.prepare("INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,grp,fol) VALUES (?,?,?,'tr',?,?,'','','',?,?,?,?,?,'',?,?)").bind(id, o.id, o.name || '', part, amt, x.st, now, tcut(m.by, 60), note, now, g, x.fol || '');
  const rows = []; parts.forEach((x, k) => { const id = k ? g + '-' + (k + 1) : g, q = Math.round(x.amt), w = x.fol ? ' (از چک؛ همراه وضعیت همان چک)' : ''; rows.push(ins(id + '-a', m.from, -q, '', tcut(nFrom + w, 300), x), ins(id + '-b', m.to, q, 's', tcut(nTo + w, 300), x)); });
  const r = await db.batch([...rows,
    rcmEv(db, m.from.id, m.by, m.role, m.label + ': ' + ux2N(a) + ' تومان به ' + (m.to.name || 'پرونده‌ی دیگر'), (ft ? 'پرونده‌ی ' + ft : '') + (m.why ? ' — ' + m.why : '')),
    rcmEv(db, m.to.id, m.by, m.role, m.label + ': ' + ux2N(a) + ' تومان از ' + (m.from.name || 'پرونده‌ی دیگر'), (ff ? 'پرونده‌ی ' + ff : '') + (m.why ? ' — ' + m.why : '') + (parts.some(x => x.fol && x.st !== 'ok') ? ' — بخشی از چک در جریان؛ با وصول چک دریافت می‌شود' : '')), bump(db)]);
  FIN_SYNC_AT = 0;
  return { ok: true, id: g, dup: !(r[0] && r[0].meta && r[0].meta.changes) };
}
async function creditMove(db, req, role) {
  if (!PAYFIX_ROLES[role]) return { ok: false, error: 'انتقال بستانکاری با پذیرش، حسابدار یا مدیر است.' };
  await fx7Init(db); await payFixInit(db);
  if (req.op === 'find') return rcmFindFiles(db, req);
  if (req.op === 'undo') return creditMoveUndo(db, req, role);
  const from = await getRow(db, tcut(req.from, 60)), to = await getRow(db, tcut(req.to, 60));
  if (!from || !to) return { ok: false, error: 'یکی از دو پرونده پیدا نشد.' };
  if (from.id === to.id) return { ok: false, error: 'پرونده‌ی مقصد باید پرونده‌ی دیگری باشد.' };
  if (!['confirmed', 'modified'].includes(to.status || '') || to.queue === 'lost') return { ok: false, error: '«' + (to.name || 'بیمار') + '» طرح درمان تأییدشده ندارد؛ بستانکاری فقط به پرونده‌ی تأییدشده منتقل می‌شود.' };
  const mid = String(req.mid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 24); if (mid.length < 8) return { ok: false, error: 'شناسه‌ی فرم نامعتبر است؛ فرم را دوباره باز کنید.' };
  const id = 'cm-' + mid;
  { const ex = await db.prepare('SELECT plan FROM pays WHERE id=?').bind(id + '-a').first(); if (ex) return ex.plan === from.id ? { ok: true, id, dup: true } : { ok: false, error: 'شناسه‌ی فرم تکراری است؛ فرم را دوباره باز کنید.' }; }
  { const e = fx7AmtErr(req.amount, 'انتقال'); if (e) return { ok: false, error: e }; }
  const amt = rcmAmt(req.amount); if (!(amt > 0)) return { ok: false, error: 'مبلغ انتقال را وارد کنید.' };
  const b = await fx4Bal(db, from);
  if (amt > b.credit) return { ok: false, error: b.credit > 0 ? 'بستانکاری قابل انتقال این پرونده ' + ux2N(b.credit) + ' تومان است.' : 'این پرونده بستانکار نیست' + (b.rfOpen ? ' (استرداد باز ' + ux2N(b.rfOpen) + ' تومان ثبت شده)' : '') + '.' };
  const set = await finSet(db); if (set.lockDay && tehranDay() <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' };
  return moveMoney(db, { id, from, to, amt, by: payWho(req), role, label: 'انتقال بستانکاری', why: tcut(req.note, 200) });
}
async function creditMoveUndo(db, req, role) {
  const g = tcut(req.grp, 60); if (!/^cm-/.test(g)) return { ok: false, error: 'این انتقال پیدا نشد.' };
  const R = (await db.prepare("SELECT * FROM pays WHERE grp=? AND kind='tr'").bind(g).all()).results || [], a = R.find(x => Number(x.amount) < 0), b = R.find(x => Number(x.amount) > 0);
  if (!a || !b) return { ok: false, error: 'این انتقال پیدا نشد.' };
  if (a.st === 'del' && b.st === 'del') return { ok: true, same: 1 };
  const why = tcut(req.reason, 300); if (why.length < 3) return { ok: false, error: 'دلیل برگرداندن را بنویسید.' };
  const set = await finSet(db); if (set.lockDay && tehranDay(b.at) <= set.lockDay && role !== 'manager') return { ok: false, error: 'این انتقال در دوره‌ی بسته‌شده‌ی حسابداری است؛ برگرداندن آن فقط با مدیر است.' };
  const x = Number(b.amount) || 0, okS = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st='ok'`).bind(b.plan).first()).s) || 0;
  const rf = Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st IN ('open','paid')`).bind(b.plan).first()).s) || 0;
  if (rf > okS - x) return { ok: false, error: 'استرداد ثبت‌شده‌ی پرونده‌ی «' + (b.name || '') + '» به این انتقال تکیه دارد؛ اول استرداد آن پرونده را بررسی کنید. چیزی تغییر نکرد.' };
  const now = nowIso(), by = payWho(req);
  const u = await db.prepare(`UPDATE pays SET st='del', upd=? WHERE grp=? AND kind='tr' AND st<>'del'`).bind(now, g).run();
  if (!u.meta.changes) return { ok: true, same: 1 };
  await db.batch([payHistOp(db, a, 'del', why, by, role, paySnap(a), null), payHistOp(db, b, 'del', why, by, role, paySnap(b), null),
    rcmEv(db, a.plan, by, role, 'انتقال بستانکاری برگردانده شد: ' + ux2N(x) + ' تومان', 'دلیل: ' + why), rcmEv(db, b.plan, by, role, 'انتقال بستانکاری برگردانده شد: ' + ux2N(x) + ' تومان', 'دلیل: ' + why), bump(db)]);
  FIN_SYNC_AT = 0;
  return { ok: true, undone: x };
}

STAFF_ACTIONS.payEdit = 1; STAFF_ACTIONS.creditMove = 1; ACC_ACTIONS.payEdit = 1; ACC_ACTIONS.creditMove = 1; MGR_ACTIONS.payEdit = 1; MGR_ACTIONS.creditMove = 1;
