/* ---------- rcm1 (owner, 2026-12-10): reception money requests
   (1) rcmJoint: one settlement for two files (e.g. a couple). op 'bal' gives both balances; op 'pay' records every payment row split between the two
       files (each share is a normal payAdd of its own file, pid jt-<jid>-<row><a|b>, so a resend never doubles); the shares of one row carry the same
       pays.grp ('jg-<jid>-<row>'): one cheque, two shares. Every share is checked before anything is written; the sum of the shares must be the row.
   (2) a share of a grouped cheque changed by paySet (cashed / bounced / waiting / deleted) changes the other share the same way; the cheque lists and
       the day's cheque count show a grouped cheque once.
   (3) rcmRedo: reception (or the consultant / manager) changes the typed re-implant tariff of one tooth of a surgery session (imp[k].rp, default 0 =
       free, owner's rule) on the surgery day only; the recorded actual cost and, after the last session, the difference move by exactly the change.
   (4) staff queue: rcmBal = { id: { d: owed now } | { c: credit } } (>= 100,000 toman) for the «بدهکار» / «بستانکار» badge on reception cards.
   (5) discharge is no longer stopped by an open surgery-cost difference (surgery/014); the difference stays in the balance and is settled from
       «تعیین تکلیف مالی»; a short payment is still asked with its reason (fx4Gate 'dis') and makes the «وصول مانده» task. ---------- */
const RCM_ROLES = { staff: 1, consultant: 1, manager: 1 };
const RCM_MIN = 100000;
let RCM_COL = false;
async function rcmInit(db) { if (RCM_COL) return; try { await db.prepare('ALTER TABLE pays ADD COLUMN grp TEXT').run(); } catch (e) { } try { await db.prepare('CREATE INDEX IF NOT EXISTS pays_grp ON pays(grp)').run(); } catch (e) { } RCM_COL = true; }
const rcmAmt = v => { const n = parseInt(toEnD(v == null ? '' : String(v)).replace(/[^\d]/g, ''), 10); return Number.isFinite(n) && n >= 0 && n <= 1e13 ? n : NaN; };
const rcmFile = o => { const d = parse(o && o.data, {}) || {}; return String((d.h || {}).file || ''); };
const rcmEv = (db, plan, who, role, title, detail) => db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), plan, nowIso(), tcut(who, 60), role, 'rcm1', 'fin', tcut(title, 200), tcut(detail, 500));

/* (1) joint settlement */
async function rcmJointBal(db, o) {
  const b = await fx4Bal(db, o);
  return { id: o.id, name: o.name || '', file: rcmFile(o), status: o.status || '', total: b.total, paid: b.paid, wait: b.wait, rest: b.rest, credit: b.credit, hold: b.hold, surg: Math.max(0, await fx4Short(db, o, 'surg')) };
}
async function rcmJoint(db, req, role) {
  if (!RCM_ROLES[role]) return { ok: false, error: 'تسویه‌ی مشترک با پذیرش، مشاور یا مدیر است.' };
  await rcmInit(db);
  if (req.op === 'find') { /* the second file: confirmed plans by name, file number, national id or mobile (no more than 20) */
    const q = toEnD(String(req.q || '')).trim().slice(0, 40); if (q.length < 2) return { ok: true, items: [] };
    const like = '%' + q.replace(/[%_]/g, '') + '%', me = tcut((Array.isArray(req.ids) && req.ids[0]) || '', 60);
    const { results } = await db.prepare(`SELECT id, name, data FROM plans WHERE status IN ('confirmed','modified') AND COALESCE(queue,'')<>'lost' AND id<>? AND (name LIKE ? OR nid = ? OR data LIKE ?) ORDER BY rowid DESC LIMIT 60`).bind(me, like, q, like).all();
    const items = []; for (const o of results || []) { const h = (parse(o.data, {}) || {}).h || {}; const file = String(h.file || ''), ph = String(h.mobile || h.phone || ''); if (!(String(o.name || '').includes(q) || file === q || ph.includes(q) || String(h.nid || '') === q)) continue; items.push({ id: o.id, name: o.name || '', file, phone: ph.length >= 4 ? '…' + ph.slice(-4) : '' }); if (items.length >= 20) break; }
    return { ok: true, items };
  }
  const ids = Array.isArray(req.ids) ? req.ids.map(x => tcut(x, 60)) : [];
  if (ids.length !== 2 || !ids[0] || !ids[1] || ids[0] === ids[1]) return { ok: false, error: 'دو پرونده‌ی جدا برای تسویه‌ی مشترک انتخاب کنید.' };
  const O = [await getRow(db, ids[0]), await getRow(db, ids[1])];
  if (!O[0] || !O[1]) return { ok: false, error: 'یکی از دو پرونده پیدا نشد.' };
  if (req.op === 'bal') return { ok: true, files: [await rcmJointBal(db, O[0]), await rcmJointBal(db, O[1])] };
  if (req.op !== 'pay') return { ok: false, error: 'درخواست نامعتبر' };
  for (const o of O) if (!['confirmed', 'modified'].includes(o.status || '')) return { ok: false, error: '«' + (o.name || 'بیمار') + '» هنوز طرح درمان تأییدشده ندارد؛ تسویه‌ی مشترک فقط برای دو پرونده‌ی تأییدشده است.' };
  const jid = String(req.jid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 24);
  if (jid.length < 8) return { ok: false, error: 'شناسه‌ی فرم نامعتبر است؛ فرم را دوباره باز کنید.' };
  const rows = Array.isArray(req.rows) ? req.rows : [];
  if (!rows.length) return { ok: false, error: 'هیچ مبلغی برای ثبت نیست.' };
  if (rows.length > 40) return { ok: false, error: 'تعداد ردیف‌ها بیش از حد است.' };
  const by = tcut(req.by, 60), parts = [];
  for (const o of O) parts.push((await fx4Short(db, o, 'surg', 1)) > 0 ? 's' : 'p'); /* each share goes to the surgery part while that part is still owed (td2 #7: the whole surgery part, option 3 too) */
  /* every share is checked first (the same checks as payAdd), so a refusal writes nothing */
  const jobs = [];
  for (let i = 0; i < rows.length; i++) {
    const x = rows[i] || {}, n = i + 1, kind = ['cash', 'card', 'chq'].includes(x.kind) ? x.kind : '';
    if (!kind) return { ok: false, error: 'نوع پرداخت ردیف ' + n + ' را انتخاب کنید.' };
    const amt = rcmAmt(x.amount), sh = Array.isArray(x.sh) ? x.sh.map(rcmAmt) : [];
    if (!(amt > 0)) return { ok: false, error: 'مبلغ ردیف ' + n + ' را وارد کنید.' };
    if (sh.length !== 2 || sh.some(v => !Number.isFinite(v)) || sh[0] + sh[1] !== amt) return { ok: false, error: 'جمع سهم دو پرونده در ردیف ' + n + ' با مبلغ آن برابر نیست؛ چیزی ثبت نشد.' };
    for (let k = 0; k < 2; k++) {
      if (!sh[k]) continue;
      const other = O[1 - k], note = 'سهم از پرداخت مشترک با پرونده‌ی ' + (rcmFile(other) ? rcmFile(other) + ' ' : '') + (other.name || '') + (kind === 'chq' ? ' (کل چک ' + ux2N(amt) + ' تومان)' : ' (کل ' + ux2N(amt) + ' تومان)');
      const pay = { kind, part: parts[k], amount: sh[k], due: x.due || '', no: x.no || '', bank: x.bank || '', ctype: x.ctype || '', payee: x.payee || '', pos: x.pos || '', acct: x.acct || '', by, note: tcut(note, 300) };
      const q = { id: O[k].id, pid: 'jt-' + jid + '-' + n + (k ? 'b' : 'a'), pay, _r5: role, _role: role, sendId: '' };
      { const e = q10Payee(q); if (e) return { ok: false, error: 'ردیف ' + n + ': ' + e }; }
      { const e = fx7AmtErr(pay.amount); if (e) return { ok: false, error: 'ردیف ' + n + ': ' + e }; }
      const mp = await fx7MapPay(db, fx7NoXfer(pay)), c = cleanPay(mp);
      if (!c.kind || !c.amount) return { ok: false, error: 'ردیف ' + n + ' نامعتبر است.' };
      if (c.kind === 'chq' && !c.due) return { ok: false, error: 'ردیف ' + n + ': تاریخ سررسید چک را درست وارد کنید.' };
      { const e = id1Chq(c); if (e) return { ok: false, error: 'ردیف ' + n + ': ' + e }; }
      if (c.pos) { await posInit(db); if (!(await db.prepare(`SELECT id FROM fin_bank WHERE id=? AND kind='pos'`).bind(c.pos).first())) return { ok: false, error: 'ردیف ' + n + ': کارتخوان انتخاب‌شده پیدا نشد.' }; }
      jobs.push({ q, grp: 'jg-' + jid + '-' + n, k, n });
    }
  }
  if (role !== 'accountant') { const ex = await db.prepare(`SELECT COUNT(*) c FROM pays WHERE id LIKE ? AND st<>'del'`).bind('jt-' + jid + '-%').first(); if (!(ex && ex.c) && await fx7Closed(db, tehranDay())) return { ok: false, error: FX7_CLOSED(tehranDay()) }; }
  let done = 0, dup = 0; const ids2 = [];
  for (const j of jobs) {
    const r = await payAdd(db, j.q);
    if (!r || r.ok === false) return { ok: false, error: (done ? done + ' سهم ثبت شد و ' : '') + 'ثبت ردیف ' + j.n + ' انجام نشد: ' + ((r && r.error) || 'خطا') + ' — همین فرم را دوباره ثبت کنید؛ چیزی دوبار ثبت نمی‌شود.' };
    if (j.q.pay.kind === 'chq') await db.prepare('UPDATE pays SET grp=? WHERE id=?').bind(j.grp, r.id).run(); ids2.push(r.id); /* only the shares of one cheque are linked */
    r.dup ? dup++ : done++;
  }
  /* the history of both files */
  const tot = rows.reduce((s, x) => s + (rcmAmt(x.amount) || 0), 0), ops = [];
  for (let k = 0; k < 2; k++) {
    const mine = jobs.filter(j => j.k === k).reduce((s, j) => s + j.q.pay.amount, 0); if (!mine) continue;
    ops.push(rcmEv(db, O[k].id, by, role, 'تسویه‌ی مشترک با ' + (O[1 - k].name || 'پرونده‌ی دیگر'), 'سهم این پرونده ' + ux2N(mine) + ' از ' + ux2N(tot) + ' تومان' + (rcmFile(O[1 - k]) ? ' · پرونده‌ی دیگر ' + rcmFile(O[1 - k]) : '')));
  }
  ops.push(bump(db)); await db.batch(ops);
  for (const o of O) { try { if (String(o.id).startsWith('arc-')) await arc6Sync(db, o.id); } catch (e) { } }
  return { ok: true, n: done, dup, pids: ids2, files: [await rcmJointBal(db, await getRow(db, O[0].id)), await rcmJointBal(db, await getRow(db, O[1].id))] };
}

/* (2) one cheque, two shares: paySet on a share does the other share too */
fx4PaySet = (orig => async function (db, req, role) {
  if (req && req._rcmSib) return orig.apply(this, arguments);
  await rcmInit(db);
  const st = ['wait', 'ok', 'bounce', 'del'].includes(req && req.st) ? req.st : '';
  const row = st ? await db.prepare('SELECT * FROM pays WHERE id=?').bind(String(req.pid || '')).first() : null;
  const sib = row && row.grp && row.kind === 'chq' ? (await db.prepare("SELECT * FROM pays WHERE grp=? AND id<>? AND kind='chq'").bind(row.grp, row.id).all()).results.filter(x => x.st !== st && x.st !== 'del') : [];
  if (!sib.length) return orig.apply(this, arguments);
  /* the other share must be able to follow without a question of its own (a refund it backs); otherwise nothing changes */
  for (const x of sib) { if (x.st !== 'ok' || st === 'ok') continue;
    const okS = Number((await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st='ok'").bind(x.plan).first()).s) || 0, after = okS - (Number(x.amount) || 0);
    const rf = Number((await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st IN ('open','paid')").bind(x.plan).first()).s) || 0;
    if (rf > after) { const o = await getRow(db, x.plan); return { ok: false, error: 'این چک مشترک است و سهم پرونده‌ی دیگرش (' + ((o && o.name) || 'بیمار') + ') پشتوانه‌ی استرداد آن پرونده است؛ اول استرداد آن پرونده را بررسی کنید. چیزی تغییر نکرد.' }; } }
  const r = await orig.apply(this, arguments);
  if (!r || r.ok === false) return r;
  const back = [];
  for (const x of sib) {
    const q = Object.assign({}, req, { pid: x.id, _rcmSib: 1 }); delete q.rfAck;
    const r2 = await orig.call(this, db, q, role);
    if (r2 && r2.ok === false) { /* undo: the first share and any share already moved go back to where they were */
      for (const y of [row].concat(back)) { if (y.st === 'del') continue; try { await orig.call(this, db, { pid: y.id, st: y.st, note: 'برگشت خودکار: سهم دیگر چک مشترک تغییر نکرد', by: req.by, _rcmSib: 1 }, role); } catch (e) { console.error('rcm1 undo', e && e.message); } }
      const now = await db.prepare('SELECT st FROM pays WHERE id=?').bind(row.id).first();
      return { ok: false, error: 'سهم پرونده‌ی دیگر این چک مشترک تغییر نکرد (' + (r2.error || 'خطا') + ')' + (now && now.st === row.st ? '؛ هیچ چیز تغییر نکرد.' : '؛ با حسابدار هماهنگ کنید.') };
    }
    back.push(x);
  }
  return r; })(fx4PaySet);
/* merge the shares of a grouped cheque into one row (amount = the whole cheque, both names) */
function rcmMerge(list, grpOf) {
  if (!Array.isArray(list) || !list.length) return list;
  const out = [], G = {};
  for (const x of list) { const g = x && grpOf(x); if (!g) { out.push(x); continue; }
    if (G[g]) { const m = G[g]; m.amount = (Number(m.amount) || 0) + (Number(x.amount) || 0); if (x.name && !String(m.name).split(' + ').includes(x.name)) m.name = m.name + ' + ' + x.name; m.shares = (m.shares || 1) + 1; (m.sharePids = m.sharePids || [m.id]).push(x.id); continue; }
    const m = Object.assign({}, x); G[g] = m; out.push(m); }
  return out;
}
async function rcmGrpOf(db, ids) {
  const M = {}; if (!ids.length) return M; await rcmInit(db);
  for (let i = 0; i < ids.length; i += 200) { const s = ids.slice(i, i + 200); const r = (await db.prepare(`SELECT id, grp FROM pays WHERE grp<>'' AND id IN (${s.map(() => '?').join(',')})`).bind(...s).all()).results; r.forEach(x => M[x.id] = x.grp); }
  return M;
}
cashDay = (orig => async function (db, req) {
  const r = await orig.apply(this, arguments);
  try { if (r && r.ok && r.chqN > 1) { await rcmInit(db); const day = isDay(req && req.day) ? req.day : tehranDay();
    const x = await db.prepare(`SELECT COUNT(*) n, COUNT(DISTINCT grp) g FROM pays WHERE kind='chq' AND st<>'del' AND grp<>'' AND at>=? AND at<?`).bind(tehStart(day), tehStart(addDays(1, day))).first();
    if (x && x.n > x.g) r.chqN -= (x.n - x.g); } } catch (e) { console.error('rcm1 cashDay', e && e.message); }
  return r; })(cashDay);
arc6After = (orig => async function (out, req, env) {
  const r = await orig.apply(this, arguments);
  try { if (r && r.ok && req && req.action === 'finChqoList' && Array.isArray(r.in)) r.in = rcmMerge(r.in, x => x.grp || ''); } catch (e) { console.error('rcm1 chq list', e && e.message); }
  return r; })(arc6After);

/* (3) re-implant tariff by reception */
const rcmTooth = (S, k) => { const sel = S && S.imp && S.imp.sel; return Array.isArray(sel) ? sel.includes(k) : !!(sel && sel[k]); };
async function rcmRedo(db, req, role) {
  if (!RCM_ROLES[role]) return { ok: false, error: 'این تغییر با پذیرش، مشاور یا مدیر است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const raw = o.surg, sg = parse(raw, null); if (!sg || !Array.isArray(sg.sessions)) return { ok: false, error: 'برای این بیمار جلسه‌ی جراحی ثبت نشده است.' };
  const n = Number(req.n), k = tcut(req.k, 8), ses = sg.sessions.find(s => s && Number(s.n) === n), m = ses && ses.imp && ses.imp[k];
  if (!ses || !m || m.rs !== 'redo' || !rcmTooth(ses.s, k)) return { ok: false, error: 'این دندان در این جلسه کاشت مجدد ثبت نشده است.' };
  if (sg.arc || ses.arc) return { ok: false, error: 'مبلغ پرونده‌ی کاغذی از ویرایش پرونده‌ی کاغذی عوض می‌شود.' };
  const sday = tehranDay(Date.parse(ses.savedAt || ses.at || '')); if (sday !== tehranDay()) return { ok: false, error: 'مبلغ کاشت مجدد فقط در همان روز جراحی در پذیرش عوض می‌شود؛ بعد از آن با مدیر (اصلاح جلسه‌ی جراحی).' };
  const nw = rcmAmt(req.rp); if (!Number.isFinite(nw) || nw > 1e11) return { ok: false, error: 'مبلغ نامعتبر است.' };
  const old = Math.max(0, Math.round(Number(toEnD(String(m.rp == null ? '' : m.rp)).replace(/[^\d.]/g, '')) || 0));
  if (old === nw) return { ok: true, same: 1, rp: nw };
  if (!Number.isFinite(Number(sg.actual))) return { ok: false, error: 'هزینه‌ی ثبت‌شده‌ی جراحی این بیمار نامعتبر است؛ با مدیر هماهنگ کنید.' };
  if (o.queue === 'surgery') return { ok: false, error: 'این بیمار الان در کارتابل جراحی است؛ مبلغ کاشت مجدد را بعد از ثبت جلسه عوض کنید.' };
  const ch = nw - old, dd = Number(req.delta); /* the change of the surgery-day cost, computed by the page like the surgery day (5% cash discount included) */
  if (!Number.isInteger(dd) || Math.sign(dd) !== Math.sign(ch) || Math.abs(dd) > Math.abs(ch) || Math.abs(dd) * 2 < Math.abs(ch)) return { ok: false, error: 'تغییر هزینه‌ی جراحی درست حساب نشد؛ صفحه را دوباره باز کنید. چیزی ثبت نشد.' };
  const by = tcut(req.by, 60) || ((req._user && req._user.name) || '');
  m.rp = nw; (m.rpLog = Array.isArray(m.rpLog) ? m.rpLog.slice(-9) : []).push({ at: nowIso(), by, old, nw, dd, role });
  sg.actual = Number(sg.actual) + dd;
  let settle = o.settle || '';
  if (sg.finished) { sg.diff = sg.actual - (Number(sg.planned) || 0); const nd = sg.diff - (Number(sg.settledDiff) || 0); settle = nd ? 'pending' : (o.settle === 'done' ? 'done' : ''); }
  const u = await db.prepare('UPDATE plans SET surg=?, settle=? WHERE id=? AND surg=?').bind(JSON.stringify(sg), settle, o.id, raw).run();
  if (!u.meta.changes) return { ok: false, error: 'پرونده هم‌زمان تغییر کرد؛ دوباره باز کنید و ثبت کنید.' };
  await db.batch([rcmEv(db, o.id, by, role, 'مبلغ کاشت مجدد دندان ' + k + ' (جلسه‌ی ' + n + ')', 'از ' + (old ? ux2N(old) + ' تومان' : 'رایگان') + ' به ' + (nw ? ux2N(nw) + ' تومان' : 'رایگان') + (dd !== ch ? ' (هزینه‌ی پرونده ' + ux2N(dd) + ' تومان با تخفیف نقدی)' : '')), bump(db)]);
  return { ok: true, rp: nw, old, actual: sg.actual, diff: sg.finished ? sg.diff : null, settle };
}

/* (4) the badge on reception cards: owed now (discharge gate after surgery; the whole rest after the prosthesis is done) or credit */
/* td2 #7 / #9 (owner, 2026-12-17): one «owed now» for every place (badges on the cards of reception, the consultant, the accountant and the manager, the
   patient file header): credit c, or debt d = after surgery the whole surgery part (option 3 too: its agreed % only lets the patient go to surgery /
   be discharged, the rest is still owed) plus an open surgery cost difference, after the prosthesis is done the whole rest; before surgery only an
   option-3 plan that has reached its % shows the rest of its surgery part (other plans show it as «پرداخت پارت جراحی کامل نیست» on the booking card) */
async function td2Owe(db, o, b) {
  b = b || await fx4Bal(db, o); const c = Math.max(0, Number(b.credit) || 0);
  if (c > 0) return { d: 0, c };
  if (b.hold || b.lost || !(Number(b.rest) > 0)) return { d: 0, c: 0 };
  const rest = Number(b.rest) || 0;
  if (!b.treated) { const d0 = parse(o.data, {}) || {}; if (!pl10Opt3(d0) || !['confirmed', 'modified'].includes(o.status || '') || (await fx4Short(db, o, 'surg')) > 0) return { d: 0, c: 0 };
    return { d: Math.max(0, Math.min(rest, await fx4Short(db, o, 'surg', 1))), c: 0 }; }
  const pr = parse(o.pros, null) || {}, d = pr.stage === 'done' ? rest : await fx4Short(db, o, 'dis', 1);
  return { d: Math.max(0, Math.min(rest, d)), c: 0 };
}
let RCM_BC = { v: '', m: null };
async function rcmBalMap(db, ids) {
  const M = {};
  for (const id of ids.slice(0, 400)) {
    try { const o = await getRow(db, id); if (!o) continue; const w = await td2Owe(db, o);
      if (w.c >= RCM_MIN) M[id] = { c: w.c }; else if (w.d >= RCM_MIN) M[id] = { d: w.d }; } catch (e) { }
  }
  return M;
}
queue0 = (orig => async function (db, v, sv, role, td) {
  const r = await orig.apply(this, arguments);
  if (role === 'staff' && r && r.ok && Array.isArray(r.items)) { try {
    const S = new Set(); const add = x => { if (x && typeof x === 'object') { const id = x.plan || x.id; if (id && typeof id === 'string') S.add(id); } };
    r.items.forEach(add); for (const k of Object.keys(r)) if (k !== 'items' && Array.isArray(r[k])) r[k].forEach(add);
    const ids = [...S].sort(), key = String(r.ver || '') + '|' + ids.join(',');
    if (RCM_BC.v !== key) RCM_BC = { v: key, m: await rcmBalMap(db, ids) };
    r.rcmBal = RCM_BC.m;
    /* a grouped cheque shows once in the cheque lists */
    if (Array.isArray(r.chq) && r.chq.length > 1) { const G = await rcmGrpOf(db, r.chq.map(x => x.id)); r.chq = rcmMerge(r.chq, x => G[x.id] || ''); }
  } catch (e) { console.error('rcm1 queue', e && e.message); } }
  return r; })(queue0);
/* td2 #9: the same badge on the cartables of the consultant, the accountant and the manager (cache of its own per role) */
const TD2_BC = {};
queue0 = (orig => async function (db, v, sv, role, td) {
  const r = await orig.apply(this, arguments);
  if (['consultant', 'manager', 'accountant'].includes(role) && r && r.ok && Array.isArray(r.items)) { try {
    const S = new Set(); const add = x => { if (x && typeof x === 'object') { const id = x.plan || x.id; if (id && typeof id === 'string') S.add(id); } };
    r.items.forEach(add); for (const k of Object.keys(r)) if (k !== 'items' && Array.isArray(r[k])) r[k].slice(0, 600).forEach(add);
    const ids = [...S].sort(), key = String(r.ver || '') + '|' + ids.join(','), C = TD2_BC[role] || {};
    if (C.v !== key) TD2_BC[role] = { v: key, m: await rcmBalMap(db, ids) };
    r.rcmBal = TD2_BC[role].m;
  } catch (e) { console.error('td2 badges', e && e.message); } }
  return r; })(queue0);

STAFF_ACTIONS.rcmJoint = 1; STAFF_ACTIONS.rcmRedo = 1; MGR_ACTIONS.rcmJoint = 1; MGR_ACTIONS.rcmRedo = 1;
{ const _arm = arc6Route; arc6Route = async function (db, req, role) {
  if (req && req.action === 'rcmJoint') return req.op === 'pay' && req.sendId ? once(db, req.sendId, () => rcmJoint(db, req, role), 'rcmJoint') : rcmJoint(db, req, role);
  if (req && req.action === 'rcmRedo') return req.sendId ? once(db, req.sendId, () => rcmRedo(db, req, role), 'rcmRedo') : rcmRedo(db, req, role);
  return _arm.apply(this, arguments); }; }
