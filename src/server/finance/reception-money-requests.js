/* ---------- rcm1 (owner, 2026-12-10): reception money requests
   (1) rcmJoint: one settlement for two files (e.g. a couple). op 'bal' gives both balances; op 'pay' records every payment row split between the two
       files (each share is a normal payAdd of its own file, pid jt-<jid>-<row><a|b>, so a resend never doubles); the shares of one row carry the same
       pays.grp ('jg-<jid>-<row>'): one cheque, two shares. Every share is checked before anything is written; the sum of the shares must be the row.
       Owner 2026-12-20: the split is the server's, never typed: the money first fills what is still owed of the FIRST file's surgery part, the rest goes
       to the second file (its surgery part, anything beyond is its credit); the prosthesis part is never in the split (it is paid on its own day at that
       day's price). The split is kept in joint_pay (a resend uses it). When the first file's surgery part later changes, both files show a question
       (rcmJointList); op 'resplit' answers it: «yes» moves the difference between the two files as two linked rows (moveMoney, finance/payment-corrections),
       «no» keeps the split; both are written to the history of both files.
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
async function rcmInit(db) { if (RCM_COL) return; try { await db.prepare('ALTER TABLE pays ADD COLUMN grp TEXT').run(); } catch (e) { } try { await db.prepare('CREATE INDEX IF NOT EXISTS pays_grp ON pays(grp)').run(); } catch (e) { }
  /* one row per joint payment: the two files, the whole amount, the first file's share now (sa), what that file still owed of its surgery part when it was
     paid (oa), its surgery part then (need0) and the surgery part the last re-split question was answered for (nack); sh = the split of every row */
  await db.prepare('CREATE TABLE IF NOT EXISTS joint_pay (jid TEXT PRIMARY KEY, a TEXT, b TEXT, total INTEGER, sa INTEGER, oa INTEGER, need0 INTEGER, nack INTEGER, sh TEXT, at TEXT, by TEXT, log TEXT)').run();
  try { await db.prepare('CREATE INDEX IF NOT EXISTS joint_pay_a ON joint_pay(a)').run(); await db.prepare('CREATE INDEX IF NOT EXISTS joint_pay_b ON joint_pay(b)').run(); } catch (e) { }
  RCM_COL = true; }
const rcmAmt = v => { const n = parseInt(toEnD(v == null ? '' : String(v)).replace(/[^\d]/g, ''), 10); return Number.isFinite(n) && n >= 0 && n <= 1e13 ? n : NaN; };
const rcmFile = o => { const d = parse(o && o.data, {}) || {}; return String((d.h || {}).file || ''); };
const rcmEv = (db, plan, who, role, title, detail) => db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), plan, nowIso(), tcut(who, 60), role, 'rcm1', 'fin', tcut(title, 200), tcut(detail, 500));

/* (1) joint settlement */
async function rcmJointBal(db, o) {
  const b = await fx4Bal(db, o), s = await rcmSurgNeed(db, o);
  return { id: o.id, name: o.name || '', file: rcmFile(o), status: o.status || '', total: b.total, paid: b.paid, wait: b.wait, rest: b.rest, credit: b.credit, hold: b.hold, surg: Math.max(0, await fx4Short(db, o, 'surg')), sNeed: s.need, sOwe: s.owed };
}
/* the surgery part of a file (as the discharge gate counts it: the consultation's surgery part scaled to the plan total, plus an open surgery-day
   difference) and what is still owed of it (cash + cheques in hand count as paid, as everywhere); the prosthesis part is not in it */
async function rcmSurgNeed(db, o) {
  const b = await fx4Bal(db, Object.assign({}, o, { _fx7gate: 'dis' })), d = parse(o.data, {}) || {}, pt = d.parts && typeof d.parts === 'object' ? d.parts : null, T = Math.max(0, Number(o.total) || 0);
  const pS = pt ? Math.max(0, Number(pt.S) || 0) : 0, pP = pt ? Math.max(0, Number(pt.P) || 0) : 0;
  const S = pt ? (pS + pP > 0 && T ? Math.round(pS * T / (pS + pP)) : pS) : T;
  const need = Math.max(0, S + (Number(b.diff) || 0) - (Number(b.waived) || 0) - (Number(b.hlBack) || 0));
  const got = (Number(b.paid) || 0) + (Number(b.wait) || 0) - (d.arc && d.fx4c && d.arc.vt != null ? Math.min(Number(b.arcOk) || 0, Number(d.arc.vt) || 0) : 0);
  return { need, got, owed: Math.max(0, need - got) };
}
/* the second file of a joint payment or of a credit transfer: confirmed plans by name, file number, national id or mobile (no more than 20) */
async function rcmFindFiles(db, req) {
  const q = toEnD(String(req.q || '')).trim().slice(0, 40); if (q.length < 2) return { ok: true, items: [] };
  const like = '%' + q.replace(/[%_]/g, '') + '%', me = tcut((Array.isArray(req.ids) && req.ids[0]) || '', 60);
  /* only the patient's own fields: the same text elsewhere in newer plans (staff names, notes) must not fill the limit */
  const hf = k => `CAST(json_extract(CASE WHEN json_valid(data) THEN data ELSE '{}' END,'$.h.${k}') AS TEXT)`;
  const { results } = await db.prepare(`SELECT id, name, data FROM plans WHERE status IN ('confirmed','modified') AND COALESCE(queue,'')<>'lost' AND id<>? AND (name LIKE ? OR nid = ? OR ${hf('nid')} = ? OR ${hf('file')} = ? OR COALESCE(NULLIF(${hf('mobile')},''),${hf('phone')}) LIKE ?) ORDER BY rowid DESC LIMIT 60`).bind(me, like, q, q, q, like).all();
  const items = []; for (const o of results || []) { const h = (parse(o.data, {}) || {}).h || {}; const file = String(h.file || ''), ph = String(h.mobile || h.phone || ''); if (!(String(o.name || '').includes(q) || file === q || ph.includes(q) || String(h.nid || '') === q)) continue; items.push({ id: o.id, name: o.name || '', file, phone: ph.length >= 4 ? '…' + ph.slice(-4) : '' }); if (items.length >= 20) break; }
  return { ok: true, items };
}
async function rcmJoint(db, req, role) {
  if (!RCM_ROLES[role]) return { ok: false, error: 'تسویه‌ی مشترک با پذیرش، مشاور یا مدیر است.' };
  await rcmInit(db);
  if (req.op === 'find') return rcmFindFiles(db, req);
  if (req.op === 'resplit') return rcmResplit(db, req, role);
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
  const by = tcut(req.by, 60);
  /* owner 2026-12-20: the split is computed here (the first file's surgery part still owed first, the rest to the second file); a resend of the same
     form (same jid) uses the split recorded the first time; a page that shows another split (the balance changed meanwhile) is refused */
  let rec = await db.prepare('SELECT * FROM joint_pay WHERE jid=?').bind(jid).first();
  if (rec && (rec.a !== O[0].id || rec.b !== O[1].id)) return { ok: false, error: 'شناسه‌ی فرم نامعتبر است؛ فرم را دوباره باز کنید.' };
  const SH = rec ? (parse(rec.sh, []) || []) : [], s0 = rec ? null : await rcmSurgNeed(db, O[0]); let left = s0 ? s0.owed : 0;
  if (rec && SH.length !== rows.length) return { ok: false, error: 'این فرم قبلاً با ردیف‌های دیگری ثبت شده است؛ فرم را دوباره باز کنید.' };
  /* every share is checked first (the same checks as payAdd), so a refusal writes nothing */
  const jobs = [];
  for (let i = 0; i < rows.length; i++) {
    const x = rows[i] || {}, n = i + 1, kind = ['cash', 'card', 'chq'].includes(x.kind) ? x.kind : '';
    if (!kind) return { ok: false, error: 'نوع پرداخت ردیف ' + n + ' را انتخاب کنید.' };
    const amt = rcmAmt(x.amount);
    if (!(amt > 0)) return { ok: false, error: 'مبلغ ردیف ' + n + ' را وارد کنید.' };
    let sh;
    if (rec) { sh = (SH[i] || []).map(Number); if (sh.length !== 2 || sh[0] + sh[1] !== amt) return { ok: false, error: 'این فرم قبلاً با مبلغ دیگری ثبت شده است؛ فرم را دوباره باز کنید.' }; }
    else { const a = Math.min(amt, left); left -= a; sh = [a, amt - a]; SH.push(sh); }
    if (Array.isArray(x.sh)) { const c = x.sh.map(rcmAmt); if (c.length !== 2 || c[0] !== sh[0] || c[1] !== sh[1]) return { ok: false, error: 'مانده‌ی پارت جراحی «' + (O[0].name || 'پرونده‌ی اول') + '» عوض شده است؛ تقسیم تازه را ببینید و دوباره ثبت کنید. چیزی ثبت نشد.' }; }
    for (let k = 0; k < 2; k++) {
      if (!sh[k]) continue;
      const other = O[1 - k], note = 'از پرداخت مشترک با پرونده‌ی ' + (rcmFile(other) ? rcmFile(other) + ' ' : '') + (other.name || '') + (kind === 'chq' ? ' (کل چک ' + ux2N(amt) + ' تومان)' : ' (کل ' + ux2N(amt) + ' تومان)');
      const pay = { kind, part: 's', amount: sh[k], due: x.due || '', no: x.no || '', bank: x.bank || '', ctype: x.ctype || '', payee: x.payee || '', pos: x.pos || '', acct: x.acct || '', by, note: tcut(note, 300) };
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
  const tot = rows.reduce((s, x) => s + (rcmAmt(x.amount) || 0), 0), sa = SH.reduce((s, x) => s + (Number(x[0]) || 0), 0);
  if (!rec) { await db.prepare('INSERT OR IGNORE INTO joint_pay (jid,a,b,total,sa,oa,need0,nack,sh,at,by,log) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(jid, O[0].id, O[1].id, tot, sa, s0.owed, s0.need, s0.need, JSON.stringify(SH), nowIso(), by, '[]').run();
    rec = await db.prepare('SELECT * FROM joint_pay WHERE jid=?').bind(jid).first(); if (!rec || rec.sh !== JSON.stringify(SH)) return { ok: false, error: 'همین فرم هم‌زمان با تقسیم دیگری ثبت شد؛ فرم را دوباره باز کنید.' }; }
  let done = 0, dup = 0; const ids2 = [];
  for (const j of jobs) {
    const r = await payAdd(db, j.q);
    if (!r || r.ok === false) return { ok: false, error: (done ? done + ' سهم ثبت شد و ' : '') + 'ثبت ردیف ' + j.n + ' انجام نشد: ' + ((r && r.error) || 'خطا') + ' — همین فرم را دوباره ثبت کنید؛ چیزی دوبار ثبت نمی‌شود.' };
    if (j.q.pay.kind === 'chq') await db.prepare('UPDATE pays SET grp=? WHERE id=?').bind(j.grp, r.id).run(); ids2.push(r.id); /* only the shares of one cheque are linked */
    r.dup ? dup++ : done++;
  }
  /* the history of both files */
  const ops = [];
  if (done) for (let k = 0; k < 2; k++) {
    const mine = jobs.filter(j => j.k === k).reduce((s, j) => s + j.q.pay.amount, 0);
    ops.push(rcmEv(db, O[k].id, by, role, 'پرداخت مشترک با ' + (O[1 - k].name || 'پرونده‌ی دیگر'), 'سهم این پرونده ' + ux2N(mine) + ' از ' + ux2N(tot) + ' تومان' + (k ? ' (بعد از پارت جراحی پرونده‌ی اول)' : ' (پارت جراحی همین پرونده)') + (rcmFile(O[1 - k]) ? ' · پرونده‌ی دیگر ' + rcmFile(O[1 - k]) : '')));
  }
  ops.push(bump(db)); await db.batch(ops);
  for (const o of O) { try { if (String(o.id).startsWith('arc-')) await arc6Sync(db, o.id); } catch (e) { } }
  return { ok: true, n: done, dup, pids: ids2, split: SH, sa, sb: tot - sa, files: [await rcmJointBal(db, await getRow(db, O[0].id)), await rcmJointBal(db, await getRow(db, O[1].id))] };
}
/* the joint payments of a file (or one, jid) with the re-split question: when the first file's surgery part is no longer the one the split was last
   answered for, the first file's share would be min(whole, max(0, what it owed then + the change)); the difference to its share now is the move
   (> 0: from the second file to the first). Asked only while every share is still live (received or a cheque in hand). A move to the first file is at most
   what it still owes of its surgery part, a move from it at most what it holds beyond that part, and every move at most what the giving file still holds of this payment (rcmGive). */
async function rcmJointList(db, plan, jid) {
  await rcmInit(db);
  const L = jid ? (await db.prepare('SELECT * FROM joint_pay WHERE jid=?').bind(jid).all()).results : (await db.prepare('SELECT * FROM joint_pay WHERE a=? OR b=? ORDER BY at').bind(plan, plan).all()).results;
  const out = [];
  for (const j of L || []) {
    const S = (await db.prepare("SELECT st, amount FROM pays WHERE id LIKE ?").bind('jt-' + j.jid + '-%').all()).results || [];
    const live = S.filter(x => x.st === 'ok' || x.st === 'wait').reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const oa = await getRow(db, j.a), ob = await getRow(db, j.b); if (!oa || !ob) continue;
    const x = { jid: j.jid, a: j.a, b: j.b, an: oa.name || '', bn: ob.name || '', af: rcmFile(oa), bf: rcmFile(ob), total: Number(j.total) || 0, sa: Number(j.sa) || 0, at: j.at, by: j.by || '', live, log: parse(j.log, []) || [] };
    x.sb = x.total - x.sa;
    if (live === x.total) { const s = await rcmSurgNeed(db, oa), ideal = Math.min(x.total, Math.max(0, (Number(j.oa) || 0) + s.need - (Number(j.need0) || 0))), d = ideal > x.sa ? Math.min(ideal - x.sa, s.owed) : Math.max(ideal - x.sa, Math.min(0, s.need - s.got));
      x.need = s.need; x.nack = Number(j.nack) || 0;
      const move = s.need !== x.nack && d !== 0 ? Math.sign(d) * (await rcmGive(db, j.jid, d > 0 ? j.b : j.a, d > 0 ? 'b' : 'a', Math.abs(d))).amt : 0;
      if (move !== 0) x.ask = { from: x.nack, to: s.need, move, sa: x.sa + move, sb: x.sb - move }; }
    out.push(x);
  }
  return out;
}
/* up to `want` toman that file `plan` can give out of its shares of a joint payment (side 'a' | 'b', with the earlier re-splits): received money first, at most
   what is left of the file's received money after its refunds, then cheques still in hand; a part taken from a cheque keeps the cheque's status and follows
   it (never booked as received while the cheque has not cleared) */
async function rcmGive(db, jid, plan, side, want) {
  const sum = async (t, st) => Number((await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM ${t} WHERE plan=? AND st IN (${st})`).bind(plan).first()).s) || 0;
  let ok = await sum('pays', "'ok'") - await sum('refunds', "'open','paid'"), left = Math.min(want, Math.max(0, ok + await sum('pays', "'wait'"))); ok = Math.max(0, ok);
  const S = ((await db.prepare("SELECT * FROM pays WHERE id LIKE ? AND plan=? AND st IN ('ok','wait') ORDER BY id").bind('jt-' + jid + '-%', plan).all()).results || []).filter(x => String(x.id).endsWith(side));
  const T = (await db.prepare("SELECT fol, amount, st FROM pays WHERE kind='tr' AND grp LIKE ? AND plan=? AND st IN ('ok','wait') ORDER BY at, id").bind('js-' + jid + '-%', plan).all()).results || [];
  const src = [], of = (fol, st) => { let z = src.find(y => y.fol === fol); if (!z) src.push(z = { fol, st, amt: 0 }); return z; };
  for (const x of S) of(x.kind === 'chq' ? x.grp || x.id : '', x.st).amt += Number(x.amount) || 0;
  for (const t of T) { const x = t.fol && S.find(y => y.id === t.fol && y.grp); of(x ? x.grp : t.fol || '', t.st).amt += Number(t.amount) || 0; }
  const ord = z => z.st === 'wait' ? 2 : z.fol ? 1 : 0; src.sort((x, y) => ord(x) - ord(y));
  const parts = []; let amt = 0;
  for (const z of src) { const q = Math.min(left, Math.max(0, z.amt), z.st === 'ok' ? ok : Infinity); if (q <= 0) continue; left -= q; amt += q; if (z.st === 'ok') ok -= q; parts.push({ amt: q, st: z.st, fol: z.fol }); }
  return { amt, parts };
}
/* the answer to the re-split question: yes = the difference moves between the two files (two linked rows, today); no = the split stays */
async function rcmResplit(db, req, role) {
  await payFixInit(db);
  const jid = String(req.jid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 24); if (jid.length < 8) return { ok: false, error: 'پرداخت مشترک پیدا نشد.' };
  const P = (await rcmJointList(db, '', jid))[0]; if (!P) return { ok: false, error: 'پرداخت مشترک پیدا نشد.' };
  if (!P.ask) return { ok: true, same: 1 };
  const yes = !!req.yes, mv = P.ask.move;
  if (Number(req.move) !== mv) return { ok: false, error: 'مبلغ‌ها عوض شده است؛ پرونده را دوباره باز کنید. چیزی تغییر نکرد.' };
  const by = tcut(req.by, 60) || ((req._user && req._user.name) || ''), n = P.log.length + 1, now = nowIso();
  const G = yes ? await rcmGive(db, jid, mv > 0 ? P.b : P.a, mv > 0 ? 'b' : 'a', Math.abs(mv)) : null;
  if (G && G.amt !== Math.abs(mv)) return { ok: false, error: 'پرونده‌ای که این مبلغ از آن کم می‌شود دیگر این پول را ندارد؛ استرداد و انتقال آن را بررسی کنید و پرونده را دوباره باز کنید. چیزی تغییر نکرد.' };
  const log = P.log.concat([{ at: now, by, role, from: P.ask.from, to: P.ask.to, move: yes ? mv : 0, yes: yes ? 1 : 0 }]).slice(-30);
  const u = await db.prepare('UPDATE joint_pay SET sa=?, nack=?, log=? WHERE jid=? AND sa=? AND nack=?').bind(yes ? P.ask.sa : P.sa, P.ask.to, JSON.stringify(log), jid, P.sa, P.nack).run();
  if (!u.meta.changes) return { ok: false, error: 'همین پرسش هم‌زمان جواب داده شد؛ پرونده را دوباره باز کنید.' };
  const oa = await getRow(db, P.a), ob = await getRow(db, P.b), ch = 'پارت جراحی «' + (oa.name || '') + '» از ' + ux2N(P.ask.from) + ' به ' + ux2N(P.ask.to) + ' تومان';
  if (yes) {
    const r = await moveMoney(db, { id: 'js-' + jid + '-' + n, from: mv > 0 ? ob : oa, to: mv > 0 ? oa : ob, amt: Math.abs(mv), parts: G.parts, by, role, label: 'تقسیم دوباره‌ی پرداخت مشترک', why: ch });
    return { ok: true, moved: mv, sa: P.ask.sa, sb: P.ask.sb, id: r.id }; }
  await db.batch([rcmEv(db, P.a, by, role, 'تقسیم دوباره‌ی پرداخت مشترک انجام نشد', ch + '؛ سهم‌ها همان ماند'), rcmEv(db, P.b, by, role, 'تقسیم دوباره‌ی پرداخت مشترک انجام نشد', ch + '؛ سهم‌ها همان ماند'), bump(db)]);
  return { ok: true, moved: 0 };
}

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
  const at = nowIso(); m.rp = nw; (m.rpLog = Array.isArray(m.rpLog) ? m.rpLog.slice(-9) : []).push({ at, by, old, nw, dd, role });
  sg.actual = Number(sg.actual) + dd; surgFixMoved(sg, n, dd, at);
  let settle = o.settle || '';
  if (sg.finished) { sg.diff = sg.actual - (Number(sg.planned) || 0); const nd = sg.diff - (Number(sg.settledDiff) || 0); settle = nd ? 'pending' : (o.settle === 'done' ? 'done' : ''); }
  const u = await db.prepare('UPDATE plans SET surg=?, settle=? WHERE id=? AND surg=?').bind(JSON.stringify(sg), settle, o.id, raw).run();
  if (!u.meta.changes) return { ok: false, error: 'پرونده هم‌زمان تغییر کرد؛ دوباره باز کنید و ثبت کنید.' };
  await db.batch([rcmEv(db, o.id, by, role, 'مبلغ کاشت مجدد دندان ' + k + ' (جلسه‌ی ' + n + ')', 'از ' + (old ? ux2N(old) + ' تومان' : 'رایگان') + ' به ' + (nw ? ux2N(nw) + ' تومان' : 'رایگان') + (dd !== ch ? ' (هزینه‌ی پرونده ' + ux2N(dd) + ' تومان با تخفیف نقدی)' : '')), bump(db)]);
  try { await xlAuto(db, o.id, tehranDay(ses.at), by); } catch (e) { console.error('rcmRedo xl', e && e.message); } /* the automatic invoice of the surgery day, as every correction of a session */
  try { FIN_FP = ''; FIN_SYNC_AT = 0; } catch (e) { }
  return { ok: true, rp: nw, old, actual: sg.actual, diff: sg.finished ? sg.diff : null, settle };
}

/* (4) the badge on reception cards: owed now (discharge gate after surgery; the whole rest after the prosthesis is done) or credit */
/* td2 #7 / #9 (owner, 2026-12-17): one «owed now» for every place (badges on the cards of reception, the consultant, the accountant and the manager, the
   patient file header): credit c, or debt d = after surgery the whole surgery part (option 3 too: its agreed % only lets the patient go to surgery /
   be discharged, the rest is still owed) plus an open surgery cost difference, after the prosthesis is done the whole rest; before surgery only an
   option-3 plan that has reached its % shows the rest of its surgery part (other plans show it as «پرداخت پارت جراحی کامل نیست» on the booking card) */
/* td3 #12 / #14 (owner, 2026-12-20): the same answer, split by what each amount is for (d = owed now, why = its parts; later = owed later, each with
   when it is due — never shown as plain debt): after a surgery session the cost of the session(s) done is owed now and the rest of the surgery part
   waits «برای جلسه‌ی بعد»; option 3 («۷۰٪ نقد») owes its % of the surgery part, the remaining % waits until the uncovering / impression day; the
   prosthesis part waits until the prosthesis is delivered; after the delivery everything is owed now. */
async function td2Owe(db, o, b) {
  b = b || await fx4Bal(db, o); const c = Math.max(0, Number(b.credit) || 0);
  if (c > 0) return { d: 0, c, why: [], later: [] };
  if (b.hold || b.lost || !(Number(b.rest) > 0)) return { d: 0, c: 0, why: [], later: [] };
  return owedNowAndLater(db, o, b);
}
const OWE_T = { surg: 'پارت جراحی', ses: 'هزینه‌ی جلسه‌ی جراحی انجام‌شده', diff: 'اختلاف هزینه‌ی جراحی', all: 'مانده‌ی پرونده',
  pre: 'پارت جراحی — پیش از جراحی', next: 'برای جلسه‌ی بعد جراحی', pros: 'پارت پروتز — تا تحویل پروتز', rest: 'مانده‌ی پرونده — تا تحویل پروتز' };
const oweO3T = pct => String(Math.max(0, 100 - pct)).replace(/\d/g, c => '۰۱۲۳۴۵۶۷۸۹'[c]) + '٪ پارت جراحی — تا روز آنکاوری/قالب‌گیری';
/* option 3: the remaining % of the surgery part is due once the patient comes for the uncovering or the impression (an appointment today or
   done, an uncovering recorded, or the prosthesis started) */
async function surgeryRestDueNow(db, o) {
  const pr = parse(o.pros, null) || {};
  if (FX3_OPEN(pr) || pr.stage === 'done' || (pr.unc && typeof pr.unc === 'object' && Object.keys(pr.unc).length)) return true;
  return !!(await db.prepare("SELECT id FROM appts WHERE plan=? AND kind IN ('uncover','impr') AND st IN ('set','done') AND day<=? LIMIT 1").bind(o.id, tehranDay()).first());
}
async function owedNowAndLater(db, o, b) {
  const rest = Math.max(0, Number(b.rest) || 0), pr = parse(o.pros, null) || {};
  if (pr.stage === 'done') return { d: rest, c: 0, why: [{ a: rest, t: OWE_T.all, k: 'all' }], later: [] };
  const d = parse(o.data, {}) || {}, sg = parse(o.surg, {}) || {}, ses = Array.isArray(sg.sessions) ? sg.sessions.length : 0;
  /* the surgery part and what was paid for the plan, exactly as the payment gate reads them (fx4Short) */
  const bg = await fx4Bal(db, Object.assign({}, o, { _fx7gate: 'dis' })), pt = d.parts && typeof d.parts === 'object' ? d.parts : null, T = Math.max(0, Number(o.total) || 0);
  let S = pt ? Math.max(0, Number(pt.S) || 0) : T; if (pt && (Number(pt.S) || 0) + (Number(pt.P) || 0) > 0 && T) S = Math.round(S * T / ((Number(pt.S) || 0) + (Number(pt.P) || 0)));
  const got = Math.max(0, bg.paid + bg.wait - (d.arc && d.fx4c && d.arc.vt != null ? Math.min(bg.arcOk, Number(d.arc.vt) || 0) : 0));
  const o3 = pl10Opt3(d) && !(await surgeryRestDueNow(db, o)), pct = pl10Pct(d), cap = o3 ? Math.min(S, Math.round(S * pct / 100 / 1e5) * 1e5) : S, O3 = oweO3T(pct);
  const dw = (Number(bg.diff) || 0) - (Number(bg.waived) || 0) - (Number(bg.hlBack) || 0) /* returned healings are not owed */, L = [], add = (a, k, now, t) => { if (a > 0) L.push({ a: Math.round(a), k, now, t: t || OWE_T[k] }); };
  const done = surgeryDoneCost(o, S);
  if (!b.treated) { add(cap, 'pre', 0); if (o3) add(S - cap, 'o3', 0, O3); }
  else if (done !== null) { const Ss = S + td2OthOpen(sg);
    if (o3) { add(Math.min(done, cap), 'ses', 1); add(cap - done, 'next', 0); add(Ss - Math.max(cap, Math.min(done, cap)), 'o3', 0, O3); }
    else { add(done, 'ses', 1); add(Ss - done, 'next', 0); } }
  else { const E = Math.max(0, S + dw);
    if (o3) { const base = Math.min(E, cap), x = dw > 0 ? dw : 0; add(base, 'surg', 1); add(x, 'diff', 1); add(E - base - x, 'o3', 0, O3); }
    else { add(Math.min(E, S), 'surg', 1); add(E - S, 'diff', 1); } }
  /* payments fill the amounts in their order (what is owed now first) */
  let left = got, sr = 0; for (const x of L) { const p = Math.min(left, x.a); left -= p; x.a -= p; sr += x.a; }
  let now = L.filter(x => x.now && x.a > 0), dn = Math.min(rest, now.reduce((s, x) => s + x.a, 0)); const later = L.filter(x => !x.now && x.a > 0);
  if (dn > 0 && dn <= 1e6 && b.treated && !d.fx6b) { dn = 0; now = []; } /* fix6b A2 (as the gate): a plan confirmed before fix6b — a rounding gap of up to 1,000,000 toman is not owed */
  const pr2 = Math.max(0, rest - Math.min(rest, sr)); if (pr2 > 0) later.push({ a: pr2, k: 'pros', t: pt && Number(pt.P) > 0 ? OWE_T.pros : OWE_T.rest });
  return { d: dn, c: 0, why: now.map(x => ({ a: x.a, t: x.t, k: x.k })), later: later.map(x => ({ a: x.a, t: x.t, k: x.k })) };
}
let RCM_BC = { v: '', m: null };
async function rcmBalMap(db, ids) {
  const M = {}, R = {};
  for (let i = 0; i < ids.length; i += 90) { const part = ids.slice(i, i + 90), q = part.map(() => '?').join(',');
    const [pl, pa, rf] = await db.batch([db.prepare(`SELECT id, name, total, data, settle, surg, queue, surgN, pros, status FROM plans WHERE id IN (${q})`).bind(...part),
      db.prepare(`SELECT plan, kind, amount, st FROM pays WHERE plan IN (${q}) AND st<>'del'`).bind(...part), db.prepare(`SELECT plan, amount, st FROM refunds WHERE plan IN (${q})`).bind(...part)]);
    pl.results.forEach(o => { o._money = [{ results: [] }, { results: [] }]; R[o.id] = o; }); [pa, rf].forEach((x, k) => x.results.forEach(p => { if (R[p.plan]) R[p.plan]._money[k].results.push(p); })); }
  for (const id of ids) {
    try { const o = R[id]; if (!o) continue; const w = await td2Owe(db, o);
      /* td3 #14: the badge says what the debt is for (w); an amount waiting for the next surgery session or the uncovering day is its own badge (l), never «بدهکار» */
      const n = (w.later || []).filter(x => x.k === 'next' || x.k === 'o3'), l = n.reduce((s, x) => s + x.a, 0);
      if (w.c >= RCM_MIN) M[id] = { c: w.c }; else if (w.d >= RCM_MIN) M[id] = { d: w.d, w: (w.why || []).map(x => x.t).join(' + ') };
      if (l >= RCM_MIN && !(w.c >= RCM_MIN)) M[id] = Object.assign(M[id] || {}, { l, lw: n.map(x => x.t).join(' + ') }); } catch (e) { }
  }
  return M;
}
/* queue0: this rcm1 layer is folded into queue0 (core/000), layer 10 */
/* td2 #9: the same badge on the cartables of the consultant, the accountant and the manager (cache of its own per role) */
const TD2_BC = {};
/* queue0: this td2 #9 layer is folded into queue0 (core/000), layer 11 */

STAFF_ACTIONS.rcmJoint = 1; STAFF_ACTIONS.rcmRedo = 1; MGR_ACTIONS.rcmJoint = 1; MGR_ACTIONS.rcmRedo = 1;

