/* closing a file with a reason, its open money work, and opening it again */
/* ---------- owner, 2026-11-18:
   tick: (W1) a cheque 3 days past its due date and still «در انتظار» → reception task «chqdue»; (W3) a «payok» task open for 3 days → task «payokl»;
   win-back: (W2) an impression / uncovering task 30 days overdue puts the patient in «بازگشت بیماران»;
   (W4) runFileClosingOp {id, op: close|open, reason, note}: a file is closed with a reason — its open tasks are closed, future appointments cancelled and
        it leaves the lists; it opens again by itself when the patient is sent into a queue again. Kept in kv (m54c:<id>, index m54closed);
        audit2 #26 / #27 (owner, 2026-12-07): closing stores which tasks it closed (c.t: [id, note, closed at]) and which future appointments it cancelled
        (c.a: [id, day, kind]); «باز کردن» and the automatic reopen (reopenClosedFile) put them back. The file reopens by itself, with a history line, when
        a new appointment, referral, lab order, prosthesis session, problem (prosAct repair / fail) or task is recorded for it (autoReopenClosedFile, called once
        per request next to the history log), and when its yearly / 6-month checkup («recall», kept open by «درمان تمام شد») falls due (tick);
   audit2 #10 (M4): closing never stops money work — money tasks (MONEY_TASK_KINDS: collect, chqdue, payok, payokl, paylost) stay open, the tick still makes chqdue /
        payokl for a closed file (an automatic money reminder does not reopen it, autoReopenClosedFile), and buildCartableQueue keeps the money lists (consultant chq / rfd, reception
        settle, money tasks) of a closed file, each row marked m54cl; runFileClosingOp {op: 'check'} (read only) gives the page what is still open — waiting / bounced
        cheques, open refunds, debt (the fx4 debtors rule) — so the close sheet warns first (it does not refuse); review: «nodis» counts as a money task while
        the surgery-cost difference is open (plan settle 'pending', isMoneyTask); files closed before #10 get their money tasks back once (tick, kv m54mt10). ---------- */
const FILE_CLOSE_REASONS = { done: 'درمان تمام شد', dead: 'فوت بیمار', moved: 'مهاجرت / جابه‌جایی', else: 'ادامه‌ی درمان در جای دیگر', other: 'سایر' };
const ACTIVE_PATIENT_QUEUES = ['waiting', 'reviewing', 'consult', 'consulting', 'surgery'];
const getFileActorName = (req, role) => trimToLength((req._user && req._user.name) || req.by || ({ staff: 'منشی', consultant: 'مشاور', surgery: 'اتاق جراحی', doctor: 'پزشک' })[role] || '', 60);
const prepareFileEventInsert = (db, id, who, role, kind, title, detail) => db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), id, nowIso(), who, role, kind, 'file', title, trimToLength(detail || '', 300));
const loadClosedFileIds = async db => { const a = parseJsonOr(await kvGet(db, 'm54closed'), null); return Array.isArray(a) ? a : []; };
const MONEY_TASK_KINDS = ['collect', 'chqdue', 'payok', 'payokl', 'paylost']; /* audit2 #10: money tasks — a close leaves them open, closed-file lists keep them */
/* audit2 #10 review: «nodis» is a money task only while the surgery-cost difference is open (settle 'pending'); «ترخیص ثبت نشده» alone closes as before */
const isMoneyTask = (kind, settle) => MONEY_TASK_KINDS.includes(kind) || (kind === 'nodis' && settle === 'pending');
/* audit2 #10: what is still open in money for this file (read only): waiting / bounced cheques, open refunds, debt as the fx4 debtors list counts it */
async function getOpenMoneySummary(db, o) {
  const [c, f] = await db.batch([db.prepare("SELECT st, COUNT(*) n, COALESCE(SUM(amount),0) s, COALESCE(SUM(part='p'),0) pn, COALESCE(SUM(CASE WHEN part='p' THEN amount END),0) ps FROM pays WHERE plan=? AND kind='chq' AND st IN ('wait','bounce') GROUP BY st").bind(o.id), db.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st='open'").bind(o.id)]);
  const w = { chq: 0, chqS: 0, chqP: 0, chqPS: 0, bnc: 0, bncS: 0, bncP: 0, bncPS: 0, /* …P, …PS: how many of them, and how much, are of the prosthesis part */ rfd: Number((f.results[0] || {}).n) || 0, rfdS: Number((f.results[0] || {}).s) || 0, debt: 0 };
  for (const x of c.results) { if (x.st === 'wait') { w.chq = Number(x.n) || 0; w.chqS = Number(x.s) || 0; w.chqP = Number(x.pn) || 0; w.chqPS = Number(x.ps) || 0; } else { w.bnc = Number(x.n) || 0; w.bncS = Number(x.s) || 0; w.bncP = Number(x.pn) || 0; w.bncPS = Number(x.ps) || 0; } }
  const b = await loadPatientBalance(db, o); if (b.rest > 0 && (b.paid > 0 || b.wait > 0 || b.treated) && b.total > 0 && !b.hold) { w.debt = Math.round(await loadFileDebt(db, o, b)); w.pros = Math.round(b.rest) - w.debt; } /* pros: the rest of a prosthesis part that is not due yet, no debt */
  return w;
}
async function runFileClosingOp(db, req, role) {
  if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با منشی یا مشاور است.' };
  const id = String(req.id || ''), op = String(req.op || ''), o = await getRow(db, id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const L = await loadClosedFileIds(db), who = getFileActorName(req, role), now = nowIso(), cur = parseJsonOr(await kvGet(db, 'm54c:' + id), null);
  if (op === 'check') return { ok: true, w: await getOpenMoneySummary(db, o) }; /* audit2 #10: the close sheet's warning (no change, not in the change log) */
  if (op === 'open') { if (!cur) return { ok: true, same: 1 }; const back = await reopenClosedFile(db, id, who, role, ''); return { ok: true, c: null, back }; }
  if (op !== 'close') return { ok: false, error: 'درخواست درست نیست.' };
  if (ACTIVE_PATIENT_QUEUES.includes(o.queue || '')) return { ok: false, error: 'این بیمار همین الان در صف پزشک، مشاور یا اتاق جراحی است؛ اول کار او را تمام کنید.' };
  const reason = Object.prototype.hasOwnProperty.call(FILE_CLOSE_REASONS, req.reason) ? req.reason : ''; if (!reason) return { ok: false, error: 'دلیل بستن پرونده را انتخاب کنید.' };
  const note = trimToLength(req.note, 300); if (reason === 'other' && note.length < 3) return { ok: false, error: 'برای «سایر» دلیل را بنویسید.' };
  const c = { at: now, by: who, reason, why: FILE_CLOSE_REASONS[reason], note }, txt = 'پرونده بسته شد: ' + FILE_CLOSE_REASONS[reason];
  /* audit2 #27: what the close shuts is written down, so an open can put it back; audit2 #26: «درمان تمام شد» keeps the checkup («recall») open — it reopens the file when due */
  const T = (await db.prepare('SELECT id, kind, note FROM tasks WHERE plan=? AND done=0').bind(id).all()).results.filter(x => !(reason === 'done' && x.kind === 'recall') && !isMoneyTask(x.kind, o.settle || '')); /* audit2 #10: money tasks stay open */
  const A = (await db.prepare("SELECT id, day, kind FROM appts WHERE plan=? AND st='set' AND day>=?").bind(id, tehranDay()).all()).results;
  const T0 = cur && !Array.isArray(cur.t) ? (await db.prepare("SELECT id FROM tasks WHERE plan=? AND done=1 AND doneAt=? AND note LIKE 'پرونده بسته شد:%'").bind(id, String(cur.at || '')).all()).results.map(x => [x.id, '', cur.at]) : []; /* a close from before the list */
  const k = Object.assign({}, c, { t: ((cur && Array.isArray(cur.t)) ? cur.t.map(x => Array.isArray(x) && x.length < 3 ? x.concat([cur.at]) : x) : T0).concat(T.map(x => [x.id, x.note || '', now])),
    a: ((cur && Array.isArray(cur.a)) ? cur.a : []).concat(A.map(x => [x.id, x.day, x.kind])) }); /* closed again while closed: what the first close shut stays listed */
  await db.batch([kvSet(db, 'm54c:' + id, JSON.stringify(k)), kvSet(db, 'm54closed', JSON.stringify(L.filter(x => x !== id).concat([id]).slice(-5000))),
    ...T.map(x => db.prepare('UPDATE tasks SET done=1, doneAt=?, note=? WHERE id=? AND done=0').bind(now, txt, x.id)), ...A.map(x => db.prepare("UPDATE appts SET st='cancel' WHERE id=? AND st='set'").bind(x.id)),
    prepareFileEventInsert(db, id, who, role, 'm54Close', txt, note), bumpQueueVersion(db)]);
  return { ok: true, c };
}
/* audit2 #27: open a closed file and put back what its close shut — tasks it closed (only those still as the close left them) open again; cancelled
   appointments whose day is today or later are set again; one whose day has passed gets a booking task (surgery kinds: «book», others: «reno» of that kind)
   unless its own task came back or one is already open. why = '' for «باز کردن», else the automatic reason for the history line. null = was not closed.
   review: nothing is put back twice — an appointment / booking task whose group («book» for surgery kinds, else «reno:<kind>») a set appointment from today on
   already covers, or a task of which an open one (same kind; same info except «book») exists, stays as it is; a patient who needs no surgery booking (getSurgeryBookingBlock,
   as apptSet: «فقط پروتز» and «جراحی شده» keep it) gets no «book» task, a «lost» one no «reno»; a patient in a queue again (cartable / surgery) gets back
   none of what queueReopen / toSurgery close (book, reno, fol*, surgery appointments); stale money reminders (payok already allowed, chqdue without an overdue
   cheque, payokl) stay closed — the tick makes them again if needed. mode 'mark' (the checkup tick): only the mark and the history line.
   A close from before this change (no list) puts back its tasks found by the close's own time and note; its appointments cannot be told apart and stay.
   The mark is removed last, so a failure half way leaves the file closed with its list. */
const REOPEN_SURGERY_KINDS = ['surg', 'tooth', 'soft'], getFollowUpGroup = k => REOPEN_SURGERY_KINDS.includes(k) ? 'book' : 'reno:' + k, QUEUES_WITHOUT_REBOOKING = ['waiting', 'reviewing', 'consult', 'consulting', 'surgery'];
/* audit2-money R4 (#5, #6): a money task a close shut comes back (reopenClosedFile, the #10 backfill) only while it is still work to do:
   no payokl (W3 makes it again); no payok already allowed; no chqdue without an overdue cheque; no collect with nothing owed (rest > 0 — the balance addPayment
   closes it by); paylost only while addLostPatientPaymentTask's own condition holds (queue 'lost' and cleared money not paid back — credit or a refund recorded but not
   paid out — or a payment still waiting, st='wait'; round 2: credit alone dropped a lost patient's waiting cheque); none when an open task of the same
   kind exists (kind only, as the creators addCollectionTask / addLostPatientPaymentTask / fx4 payok / W1 check: their info holds amounts and changes) — except collect: an old
   one comes back unless an open collect due on or before its due exists, so the earliest follow-up date is kept. An error puts it back as before (kept in sight rather than dropped). */
async function isMoneyTaskObsolete(db, id, tk, td) {
  try {
    if (tk.kind === 'payokl' || (tk.kind === 'payok' && await kvGet(db, 'fx4ok:' + id + ':' + tk.info))) return true;
    if (tk.kind === 'chqdue' && !(await db.prepare("SELECT id FROM pays WHERE plan=? AND kind='chq' AND st='wait' AND COALESCE(due,'')<>'' AND due<? LIMIT 1").bind(id, td).first())) return true;
    if (tk.kind === 'collect' ? await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='collect' AND done=0 AND id<>? AND COALESCE(due,'')<=?").bind(id, tk.id, String(tk.due || '')).first()
      : await db.prepare('SELECT id FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>?').bind(id, tk.kind, tk.id).first()) return true;
    if (tk.kind === 'collect') { const o = await getRow(db, id), b = o ? await loadPatientBalance(db, o) : null; if (!b || !(await loadFileDebt(db, o, b) > 0)) return true; }
    if (tk.kind === 'paylost') { const o = await getRow(db, id); if (!o || o.queue !== 'lost') return true;
      const p = await db.prepare("SELECT COALESCE(SUM(CASE WHEN st='ok' THEN amount ELSE 0 END),0) ok, COALESCE(SUM(CASE WHEN st='wait' THEN amount ELSE 0 END),0) w FROM pays WHERE plan=?").bind(id).first();
      const r = await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st='paid'").bind(id).first();
      if (!((Number(p && p.ok) || 0) - (Number(r && r.s) || 0) > 0 || Number(p && p.w) > 0)) return true; }
    return false;
  } catch (e) { console.error('m54MtSkip', e && e.message); return false; }
}
async function reopenClosedFile(db, id, who, role, why, mode) {
  const cur = parseJsonOr(await kvGet(db, 'm54c:' + id), null); if (!cur) return null;
  const td = tehranDay(), back = { t: 0, a: 0, k: 0 }, n = async st => { const r = await st.run(); return (r && r.meta && r.meta.changes) || 0; };
  const o = await getRow(db, id), q = (o && o.queue) || '', inQ = QUEUES_WITHOUT_REBOOKING.includes(q), legacy = !Array.isArray(cur.t);
  let nb = getSurgeryBookingBlock(o); if (nb === 'ponly' || (nb === 'surgery' && q === 'surgdone')) nb = '';
  const noBook = !!nb || inQ, noReno = nb === 'lost' || inQ;
  if (mode !== 'mark') {
    /* set appointments from today on (the one that reopened the file too) cover their group */
    const fut = new Set((await db.prepare("SELECT kind FROM appts WHERE plan=? AND st='set' AND day>=?").bind(id, td).all()).results.map(x => getFollowUpGroup(x.kind)));
    const lost = [], cov = new Set(fut); /* cov: fut + the groups put back here — they cover tasks and lost appointments, not other appointments */
    for (const x of Array.isArray(cur.a) ? cur.a : []) { if (!Array.isArray(x) || !x[0]) continue; const ap = await db.prepare('SELECT id, day, kind, task, st FROM appts WHERE id=? AND plan=?').bind(String(x[0]), id).first(); if (!ap || ap.st !== 'cancel') continue;
      if (fut.has(getFollowUpGroup(ap.kind)) || (REOPEN_SURGERY_KINDS.includes(ap.kind) && inQ)) continue;
      if (ap.day >= td) { const c = await n(db.prepare("UPDATE appts SET st='set' WHERE id=? AND st='cancel'").bind(ap.id)); back.a += c; if (c) cov.add(getFollowUpGroup(ap.kind)); } else lost.push(ap); }
    const T = legacy ? (await db.prepare("SELECT id FROM tasks WHERE plan=? AND done=1 AND doneAt=? AND note LIKE 'پرونده بسته شد:%'").bind(id, String(cur.at || '')).all()).results.map(x => [x.id, '', cur.at]) : cur.t;
    for (const x of T) { if (!Array.isArray(x) || !x[0]) continue; const tk = await db.prepare('SELECT id, kind, info, due FROM tasks WHERE id=? AND plan=?').bind(String(x[0]), id).first(); if (!tk) continue;
      if (tk.kind === 'book' && (noBook || cov.has('book'))) continue;
      if (tk.kind === 'reno' && (noReno || cov.has('reno:' + tk.info))) continue;
      if (inQ && ['fol1', 'fol3', 'fol4'].includes(tk.kind)) continue;
      if (MONEY_TASK_KINDS.includes(tk.kind)) { if (await isMoneyTaskObsolete(db, id, tk, td)) continue; } /* audit2-money R4 #5 / #6: one rule with the backfill (tick) */
      else if (await db.prepare(tk.kind === 'book' ? "SELECT id FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>?" : "SELECT id FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>? AND COALESCE(info,'')=?").bind(...(tk.kind === 'book' ? [id, tk.kind, tk.id] : [id, tk.kind, tk.id, tk.info || ''])).first()) continue;
      back.t += await n(db.prepare("UPDATE tasks SET done=0, doneAt='', note=? WHERE id=? AND plan=? AND done=1 AND doneAt=?").bind(trimToLength(x[1] || '', 500), tk.id, id, x[2] || cur.at)); }
    for (const ap of lost) { if (!o) break; const sg = REOPEN_SURGERY_KINDS.includes(ap.kind); if ((sg ? noBook : noReno) || cov.has(getFollowUpGroup(ap.kind))) continue; if (ap.task && await db.prepare('SELECT id FROM tasks WHERE id=? AND done=0').bind(ap.task).first()) continue;
      const kind = sg ? 'book' : 'reno', info = sg ? (q === 'surgpart' ? 'cont' : 'cancel') : ap.kind;
      if (await db.prepare(sg ? "SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0" : "SELECT id FROM tasks WHERE plan=? AND kind='reno' AND done=0 AND info=?").bind(...(sg ? [id] : [id, ap.kind])).first()) continue;
      back.k += await n(taskIns(db, o, kind, td, info)); }
  }
  const det = [back.t ? back.t + ' کار باز شد' : '', back.a ? back.a + ' نوبت دوباره ثبت شد' : '', back.k ? back.k + ' کار نوبت‌دهی برای نوبت گذشته' : '', legacy && mode !== 'mark' ? 'نوبت‌های لغوشده‌ی بستن قدیمی خودکار برنمی‌گردند' : ''].filter(Boolean).join(' · ');
  await db.batch([db.prepare('DELETE FROM kv WHERE k=?').bind('m54c:' + id), kvSet(db, 'm54closed', JSON.stringify((await loadClosedFileIds(db)).filter(x => x !== id))),
    prepareFileEventInsert(db, id, who, role || 'system', 'm54Close', why ? 'پرونده خودکار دوباره باز شد: ' + why : 'پرونده دوباره باز شد', det), bumpQueueVersion(db)]);
  await makeReopenedDiscountExact(db, id);
  return back;
}
/* audit2 #26: once per request (before the history line): new work recorded for a closed file opens it again. out.m54re = the plan, for the page.
   review: an edit of a past appointment (apptSave with aid) and automatic money reminders (payok, payokl, chqdue, collect, paylost, nodis) do not reopen it */
const REOPEN_REASON_BY_ACTION = { apptSave: 'نوبت ثبت شد', sendDoc: 'ارسال به پزشک', apptRef: 'ارجاع نوبت به پزشک', prosRef: 'ارجاع به پزشک پروتز', labNew: 'سفارش لابراتوار ثبت شد', lab4New: 'سفارش لابراتوار ثبت شد', prosSess: 'جلسه‌ی پروتز ثبت شد', m61: 'ادامه‌ی درمان پروتز ثبت شد' };
const NON_REOPENING_TASK_KINDS = ['payok', 'payokl', 'chqdue', 'collect', 'paylost', 'nodis'];
async function autoReopenClosedFile(db, req, out, t0) {
  if (!req || !req._role || !out || typeof out !== 'object' || out.ok === false || out.same || out.stale || out.dup) return;
  const a = String(req.action || ''); if (a === 'm54Close' || a === 'm54Pat' || a === 'evUndo') return;
  const L = await loadClosedFileIds(db); if (!L.length) return;
  const plan = await resolveEventPlanId(db, req, out); if (!plan || !L.includes(plan)) return;
  let why = (['apptRef', 'prosRef'].includes(a) && req.op === 'clear') ? '' : (REOPEN_REASON_BY_ACTION[a] || '');
  if (why && a === 'apptSave' && trimToLength(req.aid, 60)) { const ap = await db.prepare('SELECT day FROM appts WHERE id=?').bind(trimToLength(req.aid, 60)).first(); if (!ap || !(ap.day >= tehranDay())) why = ''; }
  if (!why && a === 'prosAct' && ['repair', 'fail'].includes(String(req.op || ''))) why = req.op === 'repair' ? 'مشکل بعد از تحویل ثبت شد' : 'شکست ایمپلنت ثبت شد';
  if (!why && t0 && await db.prepare(`SELECT id FROM tasks WHERE plan=? AND done=0 AND created>=? AND kind NOT IN (${NON_REOPENING_TASK_KINDS.map(() => '?').join(',')}) LIMIT 1`).bind(plan, t0, ...NON_REOPENING_TASK_KINDS).first()) why = 'کار تازه ثبت شد';
  if (!why) return;
  const r = await reopenClosedFile(db, plan, (req._user && req._user.name) || (typeof req.by === 'string' && req.by.trim()) || '', req._role, why); if (r) out.m54re = plan;
}
/* closed files leave the lists (cards of patients who are in a queue again stay); audit2 #10: money lists stay — the consultant's cheques (chq) and refunds
   (rfd), reception's surgery-cost settlement (settle) and money tasks (MONEY_TASK_KINDS) — with m54cl: 1, so the page can say the file is closed */
const CLOSED_FILE_KEPT_LISTS = { chq: 1, rfd: 1, settle: 1 }; /* review: a «nodis» task stays only while its plan's surgery-cost difference is open (isMoneyTask) */
