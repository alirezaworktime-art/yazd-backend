/* ---------- m54a (owner, 2026-11-18) — second audit (implant/audits/2026-11-18-full-flow-and-fields.md):
   tick: (W1) a cheque 3 days past its due date and still «در انتظار» → reception task «chqdue»; (W3) a «payok» task open for 3 days → task «payokl»;
   win-back: (W2) an impression / uncovering task 30 days overdue puts the patient in «بازگشت بیماران»;
   (W4) m54Close {id, op: close|open, reason, note}: a file is closed with a reason — its open tasks are closed, future appointments cancelled and
        it leaves the lists; it opens again by itself when the patient is sent into a queue again. Kept in kv (m54c:<id>, index m54closed);
        audit2 #26 / #27 (owner, 2026-12-07): closing stores which tasks it closed (c.t: [id, note, closed at]) and which future appointments it cancelled
        (c.a: [id, day, kind]); «باز کردن» and the automatic reopen (m54Reopen) put them back. The file reopens by itself, with a history line, when
        a new appointment, referral, lab order, prosthesis session, problem (prosAct repair / fail) or task is recorded for it (m54Auto, called once
        per request next to the history log), and when its yearly / 6-month checkup («recall», kept open by «درمان تمام شد») falls due (tick);
   audit2 #10 (M4): closing never stops money work — money tasks (M54_MT: collect, chqdue, payok, payokl, paylost) stay open, the tick still makes chqdue /
        payokl for a closed file (an automatic money reminder does not reopen it, m54Auto), and queue0 keeps the money lists (consultant chq / rfd, reception
        settle, money tasks) of a closed file, each row marked m54cl; m54Close {op: 'check'} (read only) gives the page what is still open — waiting / bounced
        cheques, open refunds, debt (the fx4 debtors rule) — so the close sheet warns first (it does not refuse); review: «nodis» counts as a money task while
        the surgery-cost difference is open (plan settle 'pending', m54IsMT); files closed before #10 get their money tasks back once (tick, kv m54mt10);
   extra fields, kept in kv and never in the plan: m54Pat {id, op: get|set, x} (patient, medical, cheque owner, warranty, satisfaction, complaint),
   m54Surg {id, n, x} (per surgery session: anaesthesia, complication, graft / membrane lot, per implant lot / expiry / torque / ISQ / bone). ---------- */
const M54_WHY = { done: 'درمان تمام شد', dead: 'فوت بیمار', moved: 'مهاجرت / جابه‌جایی', else: 'ادامه‌ی درمان در جای دیگر', other: 'سایر' };
const M54_ACT = ['waiting', 'reviewing', 'consult', 'consulting', 'surgery'];
const m54Who = (req, role) => tcut((req._user && req._user.name) || req.by || ({ staff: 'منشی', consultant: 'مشاور', surgery: 'اتاق جراحی', doctor: 'پزشک' })[role] || '', 60);
const m54Ev = (db, id, who, role, kind, title, detail) => db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), id, nowIso(), who, role, kind, 'file', title, tcut(detail || '', 300));
const m54Closed = async db => { const a = parse(await kvGet(db, 'm54closed'), null); return Array.isArray(a) ? a : []; };
const M54_MT = ['collect', 'chqdue', 'payok', 'payokl', 'paylost']; /* audit2 #10: money tasks — a close leaves them open, closed-file lists keep them */
/* audit2 #10 review: «nodis» is a money task only while the surgery-cost difference is open (settle 'pending'); «ترخیص ثبت نشده» alone closes as before */
const m54IsMT = (kind, settle) => M54_MT.includes(kind) || (kind === 'nodis' && settle === 'pending');
/* audit2 #10: what is still open in money for this file (read only): waiting / bounced cheques, open refunds, debt as the fx4 debtors list counts it */
async function m54Money(db, o) {
  const [c, f] = await db.batch([db.prepare("SELECT st, COUNT(*) n, COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND kind='chq' AND st IN ('wait','bounce') GROUP BY st").bind(o.id), db.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st='open'").bind(o.id)]);
  const w = { chq: 0, chqS: 0, bnc: 0, bncS: 0, rfd: Number((f.results[0] || {}).n) || 0, rfdS: Number((f.results[0] || {}).s) || 0, debt: 0 };
  for (const x of c.results) { if (x.st === 'wait') { w.chq = Number(x.n) || 0; w.chqS = Number(x.s) || 0; } else { w.bnc = Number(x.n) || 0; w.bncS = Number(x.s) || 0; } }
  const b = await fx4Bal(db, o); if (b.rest > 0 && (b.paid > 0 || b.wait > 0 || b.treated) && b.total > 0 && !b.hold) w.debt = Math.round(b.rest);
  return w;
}
async function m54Close(db, req, role) {
  if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با منشی یا مشاور است.' };
  const id = String(req.id || ''), op = String(req.op || ''), o = await getRow(db, id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const L = await m54Closed(db), who = m54Who(req, role), now = nowIso(), cur = parse(await kvGet(db, 'm54c:' + id), null);
  if (op === 'check') return { ok: true, w: await m54Money(db, o) }; /* audit2 #10: the close sheet's warning (no change, not in the change log) */
  if (op === 'open') { if (!cur) return { ok: true, same: 1 }; const back = await m54Reopen(db, id, who, role, ''); return { ok: true, c: null, back }; }
  if (op !== 'close') return { ok: false, error: 'درخواست درست نیست.' };
  if (M54_ACT.includes(o.queue || '')) return { ok: false, error: 'این بیمار همین الان در صف پزشک، مشاور یا اتاق جراحی است؛ اول کار او را تمام کنید.' };
  const reason = Object.prototype.hasOwnProperty.call(M54_WHY, req.reason) ? req.reason : ''; if (!reason) return { ok: false, error: 'دلیل بستن پرونده را انتخاب کنید.' };
  const note = tcut(req.note, 300); if (reason === 'other' && note.length < 3) return { ok: false, error: 'برای «سایر» دلیل را بنویسید.' };
  const c = { at: now, by: who, reason, why: M54_WHY[reason], note }, txt = 'پرونده بسته شد: ' + M54_WHY[reason];
  /* audit2 #27: what the close shuts is written down, so an open can put it back; audit2 #26: «درمان تمام شد» keeps the checkup («recall») open — it reopens the file when due */
  const T = (await db.prepare('SELECT id, kind, note FROM tasks WHERE plan=? AND done=0').bind(id).all()).results.filter(x => !(reason === 'done' && x.kind === 'recall') && !m54IsMT(x.kind, o.settle || '')); /* audit2 #10: money tasks stay open */
  const A = (await db.prepare("SELECT id, day, kind FROM appts WHERE plan=? AND st='set' AND day>=?").bind(id, tehranDay()).all()).results;
  const T0 = cur && !Array.isArray(cur.t) ? (await db.prepare("SELECT id FROM tasks WHERE plan=? AND done=1 AND doneAt=? AND note LIKE 'پرونده بسته شد:%'").bind(id, String(cur.at || '')).all()).results.map(x => [x.id, '', cur.at]) : []; /* a close from before the list */
  const k = Object.assign({}, c, { t: ((cur && Array.isArray(cur.t)) ? cur.t.map(x => Array.isArray(x) && x.length < 3 ? x.concat([cur.at]) : x) : T0).concat(T.map(x => [x.id, x.note || '', now])),
    a: ((cur && Array.isArray(cur.a)) ? cur.a : []).concat(A.map(x => [x.id, x.day, x.kind])) }); /* closed again while closed: what the first close shut stays listed */
  await db.batch([kvSet(db, 'm54c:' + id, JSON.stringify(k)), kvSet(db, 'm54closed', JSON.stringify(L.filter(x => x !== id).concat([id]).slice(-5000))),
    ...T.map(x => db.prepare('UPDATE tasks SET done=1, doneAt=?, note=? WHERE id=? AND done=0').bind(now, txt, x.id)), ...A.map(x => db.prepare("UPDATE appts SET st='cancel' WHERE id=? AND st='set'").bind(x.id)),
    m54Ev(db, id, who, role, 'm54Close', txt, note), bump(db)]);
  return { ok: true, c };
}
/* audit2 #27: open a closed file and put back what its close shut — tasks it closed (only those still as the close left them) open again; cancelled
   appointments whose day is today or later are set again; one whose day has passed gets a booking task (surgery kinds: «book», others: «reno» of that kind)
   unless its own task came back or one is already open. why = '' for «باز کردن», else the automatic reason for the history line. null = was not closed.
   review: nothing is put back twice — an appointment / booking task whose group («book» for surgery kinds, else «reno:<kind>») a set appointment from today on
   already covers, or a task of which an open one (same kind; same info except «book») exists, stays as it is; a patient who needs no surgery booking (fx7aNoBook,
   as apptSet: «فقط پروتز» and «جراحی شده» keep it) gets no «book» task, a «lost» one no «reno»; a patient in a queue again (cartable / surgery) gets back
   none of what queueReopen / toSurgery close (book, reno, fol*, surgery appointments); stale money reminders (payok already allowed, chqdue without an overdue
   cheque, payokl) stay closed — the tick makes them again if needed. mode 'mark' (the checkup tick): only the mark and the history line.
   A close from before this change (no list) puts back its tasks found by the close's own time and note; its appointments cannot be told apart and stay.
   The mark is removed last, so a failure half way leaves the file closed with its list. */
const M54_SG = ['surg', 'tooth', 'soft'], m54Grp = k => M54_SG.includes(k) ? 'book' : 'reno:' + k, M54_CQ = ['waiting', 'reviewing', 'consult', 'consulting', 'surgery'];
/* audit2-money R4 (#5, #6): a money task a close shut comes back (m54Reopen, the #10 backfill) only while it is still work to do:
   no payokl (W3 makes it again); no payok already allowed; no chqdue without an overdue cheque; no collect with nothing owed (rest > 0 — the balance payAdd
   closes it by); paylost only while fx3LostPay's own condition holds (queue 'lost' and cleared money not paid back — credit or a refund recorded but not
   paid out — or a payment still waiting, st='wait'; round 2: credit alone dropped a lost patient's waiting cheque); none when an open task of the same
   kind exists (kind only, as the creators fx3Collect / fx3LostPay / fx4 payok / W1 check: their info holds amounts and changes) — except collect: an old
   one comes back unless an open collect due on or before its due exists, so the earliest follow-up date is kept. An error puts it back as before (kept in sight rather than dropped). */
async function m54MtSkip(db, id, tk, td) {
  try {
    if (tk.kind === 'payokl' || (tk.kind === 'payok' && await kvGet(db, 'fx4ok:' + id + ':' + tk.info))) return true;
    if (tk.kind === 'chqdue' && !(await db.prepare("SELECT id FROM pays WHERE plan=? AND kind='chq' AND st='wait' AND COALESCE(due,'')<>'' AND due<? LIMIT 1").bind(id, td).first())) return true;
    if (tk.kind === 'collect' ? await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='collect' AND done=0 AND id<>? AND COALESCE(due,'')<=?").bind(id, tk.id, String(tk.due || '')).first()
      : await db.prepare('SELECT id FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>?').bind(id, tk.kind, tk.id).first()) return true;
    if (tk.kind === 'collect') { const o = await getRow(db, id), b = o ? await fx4Bal(db, o) : null; if (!b || !(Number(b.rest) > 0)) return true; }
    if (tk.kind === 'paylost') { const o = await getRow(db, id); if (!o || o.queue !== 'lost') return true;
      const p = await db.prepare("SELECT COALESCE(SUM(CASE WHEN st='ok' THEN amount ELSE 0 END),0) ok, COALESCE(SUM(CASE WHEN st='wait' THEN amount ELSE 0 END),0) w FROM pays WHERE plan=?").bind(id).first();
      const r = await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st='paid'").bind(id).first();
      if (!((Number(p && p.ok) || 0) - (Number(r && r.s) || 0) > 0 || Number(p && p.w) > 0)) return true; }
    return false;
  } catch (e) { console.error('m54MtSkip', e && e.message); return false; }
}
async function m54Reopen(db, id, who, role, why, mode) {
  const cur = parse(await kvGet(db, 'm54c:' + id), null); if (!cur) return null;
  const td = tehranDay(), back = { t: 0, a: 0, k: 0 }, n = async st => { const r = await st.run(); return (r && r.meta && r.meta.changes) || 0; };
  const o = await getRow(db, id), q = (o && o.queue) || '', inQ = M54_CQ.includes(q), legacy = !Array.isArray(cur.t);
  let nb = fx7aNoBook(o); if (nb === 'ponly' || (nb === 'surgery' && q === 'surgdone')) nb = '';
  const noBook = !!nb || inQ, noReno = nb === 'lost' || inQ;
  if (mode !== 'mark') {
    /* set appointments from today on (the one that reopened the file too) cover their group */
    const fut = new Set((await db.prepare("SELECT kind FROM appts WHERE plan=? AND st='set' AND day>=?").bind(id, td).all()).results.map(x => m54Grp(x.kind)));
    const lost = [], cov = new Set(fut); /* cov: fut + the groups put back here — they cover tasks and lost appointments, not other appointments */
    for (const x of Array.isArray(cur.a) ? cur.a : []) { if (!Array.isArray(x) || !x[0]) continue; const ap = await db.prepare('SELECT id, day, kind, task, st FROM appts WHERE id=? AND plan=?').bind(String(x[0]), id).first(); if (!ap || ap.st !== 'cancel') continue;
      if (fut.has(m54Grp(ap.kind)) || (M54_SG.includes(ap.kind) && inQ)) continue;
      if (ap.day >= td) { const c = await n(db.prepare("UPDATE appts SET st='set' WHERE id=? AND st='cancel'").bind(ap.id)); back.a += c; if (c) cov.add(m54Grp(ap.kind)); } else lost.push(ap); }
    const T = legacy ? (await db.prepare("SELECT id FROM tasks WHERE plan=? AND done=1 AND doneAt=? AND note LIKE 'پرونده بسته شد:%'").bind(id, String(cur.at || '')).all()).results.map(x => [x.id, '', cur.at]) : cur.t;
    for (const x of T) { if (!Array.isArray(x) || !x[0]) continue; const tk = await db.prepare('SELECT id, kind, info, due FROM tasks WHERE id=? AND plan=?').bind(String(x[0]), id).first(); if (!tk) continue;
      if (tk.kind === 'book' && (noBook || cov.has('book'))) continue;
      if (tk.kind === 'reno' && (noReno || cov.has('reno:' + tk.info))) continue;
      if (inQ && ['fol1', 'fol3', 'fol4'].includes(tk.kind)) continue;
      if (M54_MT.includes(tk.kind)) { if (await m54MtSkip(db, id, tk, td)) continue; } /* audit2-money R4 #5 / #6: one rule with the backfill (tick) */
      else if (await db.prepare(tk.kind === 'book' ? "SELECT id FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>?" : "SELECT id FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>? AND COALESCE(info,'')=?").bind(...(tk.kind === 'book' ? [id, tk.kind, tk.id] : [id, tk.kind, tk.id, tk.info || ''])).first()) continue;
      back.t += await n(db.prepare("UPDATE tasks SET done=0, doneAt='', note=? WHERE id=? AND plan=? AND done=1 AND doneAt=?").bind(tcut(x[1] || '', 500), tk.id, id, x[2] || cur.at)); }
    for (const ap of lost) { if (!o) break; const sg = M54_SG.includes(ap.kind); if ((sg ? noBook : noReno) || cov.has(m54Grp(ap.kind))) continue; if (ap.task && await db.prepare('SELECT id FROM tasks WHERE id=? AND done=0').bind(ap.task).first()) continue;
      const kind = sg ? 'book' : 'reno', info = sg ? (q === 'surgpart' ? 'cont' : 'cancel') : ap.kind;
      if (await db.prepare(sg ? "SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0" : "SELECT id FROM tasks WHERE plan=? AND kind='reno' AND done=0 AND info=?").bind(...(sg ? [id] : [id, ap.kind])).first()) continue;
      back.k += await n(taskIns(db, o, kind, td, info)); }
  }
  const det = [back.t ? back.t + ' کار باز شد' : '', back.a ? back.a + ' نوبت دوباره ثبت شد' : '', back.k ? back.k + ' کار نوبت‌دهی برای نوبت گذشته' : '', legacy && mode !== 'mark' ? 'نوبت‌های لغوشده‌ی بستن قدیمی خودکار برنمی‌گردند' : ''].filter(Boolean).join(' · ');
  await db.batch([db.prepare('DELETE FROM kv WHERE k=?').bind('m54c:' + id), kvSet(db, 'm54closed', JSON.stringify((await m54Closed(db)).filter(x => x !== id))),
    m54Ev(db, id, who, role || 'system', 'm54Close', why ? 'پرونده خودکار دوباره باز شد: ' + why : 'پرونده دوباره باز شد', det), bump(db)]);
  return back;
}
/* audit2 #26: once per request (finance/183, before the history line): new work recorded for a closed file opens it again. out.m54re = the plan, for the page.
   review: an edit of a past appointment (apptSave with aid) and automatic money reminders (payok, payokl, chqdue, collect, paylost, nodis) do not reopen it */
const M54_RE = { apptSave: 'نوبت ثبت شد', sendDoc: 'ارسال به پزشک', apptRef: 'ارجاع نوبت به پزشک', prosRef: 'ارجاع به پزشک پروتز', labNew: 'سفارش لابراتوار ثبت شد', lab4New: 'سفارش لابراتوار ثبت شد', prosSess: 'جلسه‌ی پروتز ثبت شد', m61: 'ادامه‌ی درمان پروتز ثبت شد' };
const M54_MONEY = ['payok', 'payokl', 'chqdue', 'collect', 'paylost', 'nodis'];
async function m54Auto(db, req, out, t0) {
  if (!req || !req._role || !out || typeof out !== 'object' || out.ok === false || out.same || out.stale || out.dup) return;
  const a = String(req.action || ''); if (a === 'm54Close' || a === 'm54Pat' || a === 'evUndo') return;
  const L = await m54Closed(db); if (!L.length) return;
  const plan = await evPlanOf(db, req, out); if (!plan || !L.includes(plan)) return;
  let why = (['apptRef', 'prosRef'].includes(a) && req.op === 'clear') ? '' : (M54_RE[a] || '');
  if (why && a === 'apptSave' && tcut(req.aid, 60)) { const ap = await db.prepare('SELECT day FROM appts WHERE id=?').bind(tcut(req.aid, 60)).first(); if (!ap || !(ap.day >= tehranDay())) why = ''; }
  if (!why && a === 'prosAct' && ['repair', 'fail'].includes(String(req.op || ''))) why = req.op === 'repair' ? 'مشکل بعد از تحویل ثبت شد' : 'شکست ایمپلنت ثبت شد';
  if (!why && t0 && await db.prepare(`SELECT id FROM tasks WHERE plan=? AND done=0 AND created>=? AND kind NOT IN (${M54_MONEY.map(() => '?').join(',')}) LIMIT 1`).bind(plan, t0, ...M54_MONEY).first()) why = 'کار تازه ثبت شد';
  if (!why) return;
  const r = await m54Reopen(db, plan, (req._user && req._user.name) || (typeof req.by === 'string' && req.by.trim()) || '', req._role, why); if (r) out.m54re = plan;
}
STAFF_ACTIONS.m54Pat = 1; STAFF_ACTIONS.m54Surg = 1; STAFF_ACTIONS.m54Close = 1; SURG_ACTIONS.m54Pat = 1; SURG_ACTIONS.m54Surg = 1; DOC_ACTIONS.m54Pat = 1; DOC_ACTIONS.m54Surg = 1; MGR_ACTIONS.m54Pat = 1; ACC_ACTIONS.m54Pat = 1; AUDIT_SKIP.m54Pat = 1;
{ const _ar54 = arc6Route; arc6Route = async function (db, req, role) { const a = req && req.action;
  /* m54Pat and m54Surg never get here: m54c (174) answers both first, so their old code is gone */
  if (a === 'm54Close') return m54Close(db, req, role);
  return _ar54.apply(this, arguments); }; }
/* tick */
/* m53Tick — one definition with the patch layers m53a (plans/170, the base), m53b (surgery/171) and m54a (surgery/172); it lives here because
   the m54a part uses m54Closed (above). The three parts run in this order, each with its own change counter, exactly as the old chain did. */
async function m53Tick(db) {
  /* m53a: stuck patients (stuckq / stucks), tasks that closed by themselves, overdue follow-ups */
  {
  const td = tehranDay(), cut = new Date(td + 'T00:00:00+03:30').toISOString(), now = nowIso(), wk = new Date(Date.parse(cut) - 7 * 864e5).toISOString();
  let ch = 0; const run = async st => { const r = await st.run(); ch += (r && r.meta && r.meta.changes) || 0; };
  const Q = (await db.prepare(`SELECT id, name, data, queue FROM plans WHERE (queue IN ('waiting','reviewing') AND COALESCE(queuedAt,'')<>'' AND queuedAt<?) OR (queue IN ('consult','consulting') AND COALESCE(NULLIF(consultAt,''),queuedAt,'')<>'' AND COALESCE(NULLIF(consultAt,''),queuedAt)<?) OR (queue='surgery' AND COALESCE(surgAt,'')<>'' AND surgAt<?) LIMIT 300`).bind(cut, cut, cut).all()).results;
  if (Q.length) { const H = new Set((await db.prepare(`SELECT plan, kind FROM tasks WHERE kind IN ('stuckq','stucks') AND (done=0 OR created>=?)`).bind(wk).all()).results.map(t => t.kind + '|' + t.plan));
    for (const o of Q) { const kind = o.queue === 'surgery' ? 'stucks' : 'stuckq'; if (H.has(kind + '|' + o.id)) continue; await run(taskIns(db, o, kind, td, M53_WHY[o.queue] || '')); } }
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='stuckq' AND plan NOT IN (SELECT id FROM plans WHERE queue IN ('waiting','reviewing','consult','consulting'))`).bind(now, M53_MOVED));
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='stucks' AND plan NOT IN (SELECT id FROM plans WHERE queue='surgery')`).bind(now, M53_MOVED));
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='nodis' AND plan NOT IN (SELECT id FROM plans WHERE COALESCE(settle,'')='pending' OR (surg IS NOT NULL AND json_valid(surg) AND COALESCE(json_extract(surg,'$.dis'),'')=''))`).bind(now, M53_MOVED));
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND ((kind IN ('numb','week') AND due<?) OR (kind='suture' AND due<?))`).bind(now, M53_OLD, addDays(-30), addDays(-60)));
  if (ch) await db.batch([db.prepare(`UPDATE appts SET st='cancel' WHERE st='set' AND kind='suture' AND task IN (SELECT id FROM tasks WHERE done=1 AND kind='suture' AND note=?)`).bind(M53_OLD), bump(db)]);
  }
  /* m53b: «nodis» 60 days after the last surgery day; «pweek» 30 days overdue */
  {
  const now = nowIso(); let ch = 0; const run = async st => { const r = await st.run(); ch += (r && r.meta && r.meta.changes) || 0; };
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='nodis' AND plan IN (SELECT id FROM plans WHERE COALESCE(settle,'')<>'pending' AND surg IS NOT NULL AND json_valid(surg) AND COALESCE(json_extract(surg,'$.lastDay'),'')<>'' AND json_extract(surg,'$.lastDay')<?)`).bind(now, 'خودکار: بیش از ۶۰ روز از جراحی گذشت', addDays(-60)));
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='pweek' AND due<?`).bind(now, M53_OLD, addDays(-30)));
  if (ch) await db.batch([bump(db)]);
  }
  /* audit2 #34: an impression held for an unfinished surgery (m53a (3)) does not wait for ever: once it is due, a patient still «ادامه‌ی جراحی» with no booking
     task and no surgery visit booked (the «ادامه‌ی جراحی» task was closed with «بیمار نمی‌آید») gets that booking task once more — reception books the next
     session or presses «ادامه نمی‌دهد», which stops the surgery and brings the impression back */
  {
  const td = tehranDay(); let ch = 0; const CS = new Set(await m54Closed(db));
  const H = (await db.prepare(`SELECT k, v FROM kv WHERE k LIKE 'm53impr:%' LIMIT 300`).all()).results;
  for (const x of H) { const k = parse(x.v, null), id = String(x.k).slice(8); if (!k || !k.due || k.due > td || k.ask || CS.has(id)) continue;
    const o = await db.prepare('SELECT id, name, data, queue FROM plans WHERE id=?').bind(id).first(); if (!o || o.queue !== 'surgpart') continue;
    if (await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0").bind(id).first() || await db.prepare("SELECT id FROM appts WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft')").bind(id, td).first()) continue;
    await db.batch([taskIns(db, o, 'book', td, 'cont'), kvSet(db, x.k, JSON.stringify(Object.assign({}, k, { ask: td })))]); ch++; }
  if (ch) await db.batch([bump(db)]);
  }
  /* m54a: W1 cheque past due (chqdue), W3 payok open 3 days (payokl), closed files */
  {
  const td = tehranDay(), now = nowIso(); let ch = 0; const run = async st => { const r = await st.run(); ch += (r && r.meta && r.meta.changes) || 0; };
  const wk = new Date(Date.now() - 7 * 864e5).toISOString(), d3 = new Date(Date.now() - 3 * 864e5).toISOString();
  /* closed files: back in a queue → open again; otherwise only money reminders (W1, W3) are made for them — audit2 #10 */
  let CL = await m54Closed(db); if (CL.length) { const back = (await db.prepare(`SELECT id FROM plans WHERE queue IN ('waiting','reviewing','consult','consulting','surgery') AND id IN (${CL.map(() => '?').join(',')})`).bind(...CL).all()).results.map(x => x.id);
    /* audit2 review: through m54Reopen, so what the close shut is put back (in a queue: not the booking work queueReopen / toSurgery close) and a history line is written */
    for (const id of back) { if (await m54Reopen(db, id, '', 'system', 'بیمار دوباره در صف است')) ch++; else { await db.batch([kvSet(db, 'm54closed', JSON.stringify((await m54Closed(db)).filter(x => x !== id)))]); ch++; } }
    if (back.length) CL = await m54Closed(db); }
  /* audit2 #26: a closed file whose checkup («recall») falls due opens again, so the yearly chain goes on; only a checkup due after the close day (one already
     overdue when the file was closed does not undo the close at once); only the mark comes back, not booking work for long-past appointments */
  if (CL.length) { const due = [];
    for (const x of (await db.prepare(`SELECT plan, MAX(due) d FROM tasks WHERE kind='recall' AND done=0 AND due<=? AND plan IN (SELECT value FROM json_each(?)) GROUP BY plan`).bind(td, JSON.stringify(CL)).all()).results) {
      const c = parse(await kvGet(db, 'm54c:' + x.plan), null); if (c && x.d > (tehranDay(c.at) || '')) due.push(x.plan); }
    for (const id of due) if (await m54Reopen(db, id, '', 'system', 'زمان چکاپ رسید', 'mark')) ch++;
    if (due.length) CL = await m54Closed(db); }
  /* audit2 #10 review: a close made before #10 closed the file's money tasks too; once (kv m54mt10) each such task the close left as it was is put back open,
     with m54Reopen's guards (no payokl; no payok already allowed; no chqdue without an overdue cheque; no collect with nothing owed; no paylost unless
     fx3LostPay's condition holds; none of which an open one of the same kind exists). The file stays closed; its list loses the tasks put back (a close from before the list is found by its time and note, so it needs no change);
     one history line per file. Before W1 / W3, so they see the open tasks. */
  if (CL.length && !(await kvGet(db, 'm54mt10'))) {
    for (const id of CL) {
      const cur = parse(await kvGet(db, 'm54c:' + id), null); if (!cur) continue;
      const settle = ((await db.prepare('SELECT settle FROM plans WHERE id=?').bind(id).first()) || {}).settle || '', legacy = !Array.isArray(cur.t);
      const T = legacy ? (await db.prepare("SELECT id FROM tasks WHERE plan=? AND done=1 AND doneAt=? AND note LIKE 'پرونده بسته شد:%'").bind(id, String(cur.at || '')).all()).results.map(x => [x.id, '', cur.at]) : cur.t;
      const got = new Set();
      for (const x of T) { if (!Array.isArray(x) || !x[0]) continue; const tk = await db.prepare('SELECT id, kind, info, due FROM tasks WHERE id=? AND plan=?').bind(String(x[0]), id).first(); if (!tk || !m54IsMT(tk.kind, settle)) continue;
        if (M54_MT.includes(tk.kind) ? await m54MtSkip(db, id, tk, td) : await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>? AND COALESCE(info,'')=?").bind(id, tk.kind, tk.id, tk.info || '').first()) continue;
        const r = await db.prepare("UPDATE tasks SET done=0, doneAt='', note=? WHERE id=? AND plan=? AND done=1 AND doneAt=?").bind(tcut(x[1] || '', 500), tk.id, id, x[2] || cur.at).run();
        if (r && r.meta && r.meta.changes) got.add(String(tk.id)); }
      if (!got.size) continue;
      await db.batch([...(legacy ? [] : [kvSet(db, 'm54c:' + id, JSON.stringify(Object.assign({}, cur, { t: cur.t.filter(x => !(Array.isArray(x) && got.has(String(x[0])))) })))]),
        m54Ev(db, id, '', 'system', 'm54Close', 'کارهای مالی پرونده‌ی بسته دوباره باز شد', got.size + ' کار مالی باز شد؛ پرونده بسته می‌ماند')]); ch++; }
    await db.batch([kvSet(db, 'm54mt10', JSON.stringify({ at: now }))]); }
  /* W1 */
  const cq = (await db.prepare(`SELECT plan, COUNT(*) n, MIN(due) d FROM pays WHERE kind='chq' AND st='wait' AND COALESCE(due,'')<>'' AND due<? GROUP BY plan LIMIT 300`).bind(addDays(-3)).all()).results; /* audit2 #10: closed files too */
  if (cq.length) { const H = new Set((await db.prepare(`SELECT plan FROM tasks WHERE kind='chqdue' AND (done=0 OR created>=?)`).bind(wk).all()).results.map(t => t.plan));
    for (const c of cq) { if (H.has(c.plan)) continue; const o = await db.prepare('SELECT id, name, data FROM plans WHERE id=?').bind(c.plan).first(); if (o) await run(taskIns(db, o, 'chqdue', td, c.n + ' چک · قدیمی‌ترین سررسید ' + c.d)); } }
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='chqdue' AND plan NOT IN (SELECT plan FROM pays WHERE kind='chq' AND st='wait' AND COALESCE(due,'')<>'' AND due<?)`).bind(now, M53_MOVED, td));
  /* W3 */
  const pk = (await db.prepare(`SELECT t.plan, t.created FROM tasks t WHERE t.kind='payok' AND t.done=0 AND t.created<? AND NOT EXISTS (SELECT 1 FROM tasks x WHERE x.plan=t.plan AND x.kind='payokl' AND x.created>=t.created) LIMIT 100`).bind(d3).all()).results; /* audit2 #10: closed files too */
  for (const t of pk) { const o = await db.prepare('SELECT id, name, data FROM plans WHERE id=?').bind(t.plan).first(); if (o) await run(taskIns(db, o, 'payokl', td, 'از ' + tehranDay(Date.parse(t.created)) + ' مانده است')); }
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='payokl' AND plan NOT IN (SELECT plan FROM tasks WHERE kind='payok' AND done=0)`).bind(now, M53_MOVED));
  if (ch) await db.batch([bump(db)]);
  }
}
/* closed files leave the lists (cards of patients who are in a queue again stay); audit2 #10: money lists stay — the consultant's cheques (chq) and refunds
   (rfd), reception's surgery-cost settlement (settle) and money tasks (M54_MT) — with m54cl: 1, so the page can say the file is closed */
const M54_KEEP = { chq: 1, rfd: 1, settle: 1 }; /* review: a «nodis» task stays only while its plan's surgery-cost difference is open (m54IsMT) */
queue0 = (orig => async function (db, v, sv, role, td) { const r = await orig.apply(this, arguments);
  try { if (r && r.ok) { const CL = await m54Closed(db); if (CL.length) { const S = new Set(CL);
    const PS = Array.isArray(r.tasks) && r.tasks.some(x => x && x.kind === 'nodis' && S.has(x.plan)) ? new Set((await db.prepare("SELECT id FROM plans WHERE COALESCE(settle,'')='pending' AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(CL)).all()).results.map(x => x.id)) : new Set();
    for (const k of Object.keys(r)) { const L = r[k]; if (!Array.isArray(L) || !L.length || typeof L[0] !== 'object' || !L[0]) continue;
      r[k] = L.filter(x => { if (!x) return true; if (k === 'items') return !(S.has(x.id) && !M54_ACT.includes(x.queue || ''));
        const cl = S.has(x.plan) || (x.plan === undefined && S.has(x.id)); if (!cl) return true;
        if (M54_KEEP[k] || (k === 'tasks' && m54IsMT(x.kind, PS.has(x.plan) ? 'pending' : ''))) { x.m54cl = 1; return true; } return false; }); } } } } catch (e) { console.error('m54a closed', e && e.message); }
  return r; })(queue0);
/* win-back */
/* winback: this m54a part is inside the single definition (prosthesis/042) */

