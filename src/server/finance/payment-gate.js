/* the payment gate: what must be paid before surgery, discharge and prosthesis delivery */
/* the notes and «collect» tasks the payment gate (checkPaymentGate) put in req._fx7acks are written only when the step succeeded */
async function writePaymentGateNotes(db, req, out) {
  const A = req._fx7acks; if (!Array.isArray(A) || !A.length) return; req._fx7acks = [];
  if (out && typeof out === 'object' && out.ok !== false) for (const a of A) { try { await logUnpaidApproval(db, a[0], a[1], a[2], a[3], req, a[4]); } catch (e) { console.error('fix7b ack', e && e.message); } }
}

/* payment gate: warning + logged reason + collection task */
const PAYMENT_GATED_ACTIONS = { toSurgery: 1, discharge: 1, prosSet: 1, prosSess: 1, apptSet: 1, sendDoc: 1 };
const PAYMENT_GATE_STEP_LABELS = { surg: 'ارجاع به جراحی', dis: 'ترخیص', deliv: 'تحویل پروتز' };
const isProsthesisInProgress = pr => pr && pr.stage && !['done', 'tmpd', 'heal', 'tmpx', 'fail', 'pause'].includes(pr.stage);
/* which gated step (surg / dis / deliv) this request is, or null: also null when the step itself is impossible (a referral of a lost, unconfirmed or
   prosthesis-only patient, a discharge that would be refused anyway) */
async function findPaymentGateStep(db, req) {
  const n = await (async () => { /* the step the request names */
  const a = req.action, id = String(req.id || '');
  if (a === 'toSurgery' || (a === 'sendDoc' && req.kind === 'surg' && id)) return { id, step: 'surg' };
  if (a === 'discharge') return { id, step: 'dis' };
  if (a === 'prosSet') return req.stage === 'done' ? { id, step: 'deliv' } : null;
  if (a === 'prosSess') { if (req.work !== 'deliv') return null; const o = await getRow(db, id); return o && isProsthesisInProgress(parseJsonOr(o.pros, null)) ? { id, step: 'deliv', o } : null; }
  if (a === 'apptSet') { if (req.st !== 'done' || !req.aid) return null; const ap = await db.prepare('SELECT plan, kind FROM appts WHERE id=?').bind(String(req.aid)).first(); if (!ap || ap.kind !== 'deliv' || !ap.plan) return null;
    const o = await getRow(db, ap.plan); return o && isProsthesisInProgress(parseJsonOr(o.pros, null)) ? { id: ap.plan, step: 'deliv', o } : null; }
  return null;
  })();
  /* fix7a A12: the payment question is not asked when the referral itself is impossible (lost, prosthesis-only, not confirmed, still in a cartable) */
  if (n && n.step === 'surg') { const o = n.o || await getRow(db, n.id);
    if (!o || o.queue === 'lost' || isProsthesisOnly(o) || !isPlanConfirmed(o) || DOCTOR_CONSULTANT_QUEUES.includes(o.queue || '') || o.queue === 'undecided') return null; }
  if (!n) return n;
  /* fix7b A5: the gate asks only for a step that can happen (isSurgeryReferralBlocked / isDischargeBlocked); an error here is only logged */
  try { if (n.step === 'surg' || n.step === 'dis') { const o = n.o || await getRow(db, n.id); if (!o) return null; if (n.step === 'surg' ? isSurgeryReferralBlocked(o) : await isDischargeBlocked(db, o)) return null; } } catch (e) { console.error('fix7b step', e && e.message); }
  return n;
}
/* what the agreement asks for by this step: the surgery part before surgery / discharge, everything (and any extra surgery work) before the prosthesis is delivered */
async function getAgreedAmountShortfall(db, o, step) {
  const d = parseJsonOr(o.data, {}) || {}, pt = d.parts && typeof d.parts === 'object' ? d.parts : null, sg = parseJsonOr(o.surg, {}) || {};
  const S = pt ? Math.max(0, Number(pt.S) || 0) : 0, T = Math.max(0, Number(o.total) || 0);
  const need = step === 'deliv' ? T + Math.max(0, Number(sg.diff) || 0) : Math.min(S, T || S);
  if (!(need > 0)) return 0;
  const p = await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st IN ('ok','wait')").bind(o.id).first();
  const r = await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE plan=? AND st='paid'").bind(o.id).first();
  return Math.max(0, need - ((Number(p && p.s) || 0) - (Number(r && r.s) || 0)));
}
async function addCollectionTask(db, planId, info) {
  const o = await getRow(db, planId); if (!o) return;
  if (await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='collect' AND done=0").bind(o.id).first()) return;
  await db.batch([taskIns(db, o, 'collect', tehranDay(), trimToLength(info, 300)), bumpQueueVersion(db)]);
}
async function addLostPatientPaymentTask(db, id) {
  const o = await getRow(db, String(id || '')); if (!o || o.queue !== 'lost') return;
  const p = await db.prepare("SELECT COALESCE(SUM(CASE WHEN st='ok' THEN amount ELSE 0 END),0) ok, COALESCE(SUM(CASE WHEN st='wait' THEN amount ELSE 0 END),0) w FROM pays WHERE plan=?").bind(o.id).first();
  if (!(Number(p.ok) > 0 || Number(p.w) > 0)) return;
  if (await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='paylost' AND done=0").bind(o.id).first()) return;
  await db.batch([taskIns(db, o, 'paylost', tehranDay(), 'دریافتی ' + p.ok + (Number(p.w) ? ' · چک منتظر وصول ' + p.w : '')), bumpQueueVersion(db)]);
}

const UNPAID_APPROVAL_ROLES = { staff: 1, consultant: 1, manager: 1 };

/* owner, 2026-11-27: option 3 «۷۰٪ نقد» = the agreed % (default 70) of the SURGERY part, not of the whole plan.
   Before surgery (and at discharge, plus a surgery cost difference) reception must have pct% of the surgery part; the rest
   (rest of the surgery part + the prosthesis part) has no cheque and is paid any time, any amount, until the impression day
   ('deliv' = total − paid, unchanged). S is the surgery part rescaled to the plan total; plans without parts fall back to the whole plan.
   Rounded to 100,000 like the page. Applies to every option-3 plan. */
/* what has to be paid (or promised by cheque) before this step */
/* option 3 is answered first; every other plan: its surgery part (or total) less what was paid. A rounding gap of up to 1,000,000 toman of a plan
   confirmed before the one-split discount (no fx6b) does not stop surgery / discharge. */
/* td2 #7 (owner, 2026-12-17): full = 1 asks what is still owed of the WHOLE surgery part (option 3 too): option 3's agreed % only gates the referral to
   surgery and the discharge; the rest of the surgery part is still owed and is shown (sheet, cards, badges), never «settled» */
async function getStepPaymentShortfall(db, o, step, full) {
  /* option 3 (isPartialCashOption): before surgery / discharge only the agreed % (getRequiredCashPercent, default 70) is asked for, plus an open surgery cost difference at discharge */
  if (step === 'dis' && !full && await hasNoVisitAfterSurgery(db, o)) full = 1; /* the rest has no later visit: it is asked for at the discharge */
  try { if (o && step !== 'deliv' && !full) { const d = parseJsonOr(o.data, {}) || {}; if (isPartialCashOption(d)) {
    /* o3s: the % is taken of the SURGERY part (rescaled to the plan total exactly as below; plans without parts: the whole plan), rounded like the page (roundPlanAmount) */
    const b = await loadPatientBalance(db, o), T = Math.max(0, Number(o.total) || 0), H = Number(b.healOpen) || 0 /* healing of the open sessions: owed apart from the agreed cash */, C = calculatePartCosts(o, b), CS = C.S - H, S = C.S0 || T;
    const need = Math.min(T, getSurgeryCashAgreed(d, S, T, b) || 0), got = step === 'dis' && b.agreedNow !== undefined ? receivedForSurgeryPart(o, b) : b.paid + b.wait, done = step === 'dis' ? surgeryDoneCost(o, CS, H) : null;
    if (step !== 'dis') return Math.max(0, need - got);
    const due = done !== null ? Math.min(need, done) + Math.max(0, Math.min(done, CS) - S) : need + Math.max(0, CS - C.S0);
    return Math.max(0, due - got) + openHealingOwed(b, due, done !== null ? Math.max(0, need - done) : 0, got); } } }
  catch (e) { console.error('o3s short', e && e.message);
    /* when the calculation above threw: the % of the whole plan */
    try { if (o && step !== 'deliv' && !full) { const d = parseJsonOr(o.data, {}) || {}; if (isPartialCashOption(d)) { const b = await loadPatientBalance(db, o), T = Math.max(0, Number(o.total) || 0), got = b.paid + b.wait, need = Math.min(T, Math.round(T * getRequiredCashPercent(d) / 100)); return Math.max(0, (step === 'dis' ? need + Math.max(0, (b.diff || 0) - (b.waived || 0) - (b.hlBack || 0)) : need) - got); } } } catch (e) { console.error('pl10 short', e && e.message); } }
  /* M4: the balance is asked with the step (_fx7gate, on a copy of the row), so money paid for services outside the plan does not count for the plan's gate */
  const og = o ? Object.assign({}, o, { _fx7gate: step }) : o;
  /* every other plan */
  const b = await loadPatientBalance(db, og), d = parseJsonOr(og.data, {}) || {}, pt = d.parts && typeof d.parts === 'object' ? d.parts : null, T = Math.max(0, Number(og.total) || 0);
  const got = b.paid + b.wait - (d.arc && d.fx4c && d.arc.vt != null && step !== 'deliv' ? Math.min(b.arcOk, Number(d.arc.vt) || 0) : 0); /* fx5: paper-file payments paid the paper visits */
  if (step === 'deliv') return Math.max(0, b.total - got);
  let S = pt ? Math.max(0, Number(pt.S) || 0) : T; /* plans confirmed before fx3 have no parts: the whole plan is asked for */
  if (pt && (Number(pt.S) || 0) + (Number(pt.P) || 0) > 0 && T) S = Math.round(S * T / ((Number(pt.S) || 0) + (Number(pt.P) || 0)));
  const H = Number(b.healOpen) || 0, CS = calculatePartCosts(og, b).S - H, done = step === 'dis' ? surgeryDoneCost(og, CS, H) : null; /* td3 #12: a surgery not finished yet asks for the session(s) done */
  const agreed = full ? null : getSurgeryCashAgreed(d, S, T, b), cap = agreed === null ? S : agreed; /* nine1: 70% or more agreed in cash and received is enough; the cheque of the rest may still be missing */
  const need = step === 'dis' ? (done !== null ? (agreed === null ? done : Math.min(done, cap) + Math.max(0, Math.min(done, CS) - S)) : Math.min(CS, cap) + Math.max(0, CS - S)) : Math.min(cap, T || cap);
  const rcv = step === 'dis' && agreed !== null && b.agreedNow !== undefined ? receivedForSurgeryPart(og, b) : step === 'dis' ? receivedForSurgeryCost(og, b, got) : got;
  const s = Math.max(0, need - rcv) + (step === 'dis' ? openHealingOwed(b, need, done !== null ? Math.max(0, (agreed === null ? CS + (Number(b.othOpen) || 0) : cap) - done) : 0, rcv) : 0);
  /* fix6b A2: plans confirmed before fix6b — a rounding gap of up to 1,000,000 toman does not stop surgery / discharge */
  if (s > 0 && s <= 1e6 && (step === 'surg' || step === 'dis')) { const d6 = parseJsonOr(og.data, {}) || {}; if (!d6.fx6b) return 0; }
  return s;
}
/* td3 #12 (owner, 2026-12-20): while a surgery is not finished, the discharge and the settlement of that day ask for the cost of the session(s) done —
   the surgery-day amount without the prosthesis part the sessions carry (sg.prs, stored by the surgery page), never more than the surgery part S (what it costs now, calculatePartCosts; + the
   «سایر خدمات» rows of the open sessions); the rest of the surgery part waits for the next session. heal: the healing of these sessions outside the plan (b.healOpen),
   owed apart from the surgery part (openHealingOwed). null: before surgery, after the finish, a paper
   course, or sessions saved before td3 (no sg.prs) — those keep the whole surgery part. */
function surgeryDoneCost(o, S, heal) {
  const sg = typeof (o && o.surg) === 'string' ? (parseJsonOr(o.surg, {}) || {}) : ((o && o.surg) || {});
  if (!Array.isArray(sg.sessions) || !sg.sessions.length || sg.finished || sg.arc || sg.prs === undefined) return null;
  const a = Number(sg.actual), p = Number(sg.prs); if (!Number.isFinite(a) || !Number.isFinite(p)) return null;
  return Math.max(0, Math.min(Math.max(0, Number(S) || 0) + sumPendingOtherServices(sg), a - (Number(heal) || 0) - Math.max(0, p) - Math.max(0, Number(sg.hlBack) || 0) /* healings given back in an earlier course */));
}
/* the referral to surgery (owner, 2026-12-27): the clinic takes some cheques and holds one back for the difference after the surgery, so an unpaid rest never stops the
   referral; it stays the patient's debt and is asked for at the discharge. Only a patient who has paid nothing for the surgery is asked about.
   What counts is decided here only: money received for the surgery part (cash, card, a cheque in hand, a credit moved in, what the prosthesis part got above its cost), less what was
   given back; not a voided or bounced payment, the money of an old paper course, a service outside the plan, or the money of the prosthesis part */
async function hasPaidForSurgery(db, o) { return receivedForSurgeryPart(o, await loadPatientBalance(db, Object.assign({}, o, { _fx7gate: 'surg' }))) > 0; }
const NOTHING_PAID_TEXT = 'برای پارت جراحی این بیمار هنوز هیچ پولی ثبت نشده است';
/* what the gate asks for at a step: before the referral the unpaid surgery part, only while nothing is paid; the other steps as agreed */
async function getGateShortfall(db, o, step) { const short = await getStepPaymentShortfall(db, o, step); return step === 'surg' && short > 0 && await hasPaidForSurgery(db, o) ? 0 : short; }
/* the payment gate before a step (findPaymentGateStep: referral to surgery, discharge, prosthesis delivery). In this order: the plan and the brand are
   chosen, reception cannot refer to the surgeon a patient who has paid nothing, delivery without a lab order or with open lab orders asks first, then the
   payment itself. An error in one of the first checks is only logged. */
async function checkPaymentGate(db, req, role) {
  /* q7: reception cannot refer to the surgeon while the patient's plan is not chosen yet */
  try { const n = await findPaymentGateStep(db, req);
    if (n && n.step === 'surg' && role === 'staff') { const o = n.o || await getRow(db, n.id); if (o) { const d = parseJsonOr(o.data, {}) || {}; if (d.pay && d.pay.plater && d.alt && d.alt.mode !== 'none') return { ok: false, error: 'طرح درمان بیمار هنوز انتخاب نشده (مشاور به پذیرش ارجاع داده)؛ از «تعیین تکلیف مالی» طرح انتخابی بیمار را ثبت کنید.' }; } } } catch (e) { console.error('q7 gate', e && e.message); }
  /* pl10: referral to the surgeon by reception — the brand must be chosen, and a patient who has paid nothing is stopped until a reason is written (q9Allow) or the consultant / manager allowed it (fx4ok) */
  try { const n = await findPaymentGateStep(db, req);
    if (n && n.step === 'surg' && role === 'staff') { const o = n.o || await getRow(db, n.id);
      if (o) { const d = parseJsonOr(o.data, {}) || {};
        if (d.pay && d.pay.blater && d.brand === 'ref') return { ok: false, error: 'برند ایمپلنت بیمار هنوز انتخاب نشده؛ از «تعیین تکلیف مالی» برند را بپرسید و ثبت کنید.' };
        const short = await getGateShortfall(db, o, 'surg');
        if (short > 0) { const k = 'fx4ok:' + o.id + ':surg'; if (!(await kvGet(db, k))) return { ok: false, error: 'تسویه‌ی مالی بیمار انجام نشده: ' + NOTHING_PAID_TEXT + ' (' + formatPersianNumber(short) + ' تومان مانده). پول یا چک را از «تعیین تکلیف مالی» ثبت کنید، یا دلیل ارجاع بدون پرداخت را بنویسید.' /* a page of 2.7.0 opens its sheet by the first words */ }; if (trimToLength(req.payAck, 300).length < 3) req.payAck = 'با اجازه‌ی مشاور / مدیر'; } } } } catch (e) { console.error('pl10 gate', e && e.message); }
  /* fix7c: delivery without any lab order asks «really delivered?» (answered with noLabAck) */
  if (!req.noLabAck) { try { const ask = await askDeliveryWithoutLabOrder(db, req); if (ask) return ask; } catch (e) { console.error('fix7c nolab', e && e.message); } }
  /* fix7b W1: from here on logUnpaidApproval only collects its note / «collect» task (req._fx7acks); handle writes them after the step succeeded */
  req._fx7defer = 1;
  try {
  /* fix6a: delivery while lab orders are still open asks first (answered with labAck) */
  if (!req.labAck) { try { const ask = await askDeliveryWithOpenLabOrder(db, req); if (ask) return ask; } catch (e) { console.error('fix6a deliv', e && e.message); } }
  /* the payment itself */
  const n = await findPaymentGateStep(db, req); if (!n) return null;
  const o = n.o || await getRow(db, n.id); if (!o) return null;
  const d = parseJsonOr(o.data, {}) || {};
  if ((n.step === 'surg' || n.step === 'deliv') && o.status === 'modified' && d.fx4chg) return { ok: false, error: 'طرح درمان این بیمار بعد از تأیید تغییر کرده است؛ ' + (n.step === 'surg' ? 'قبل از جراحی' : 'قبل از تحویل پروتز') + ' مشاور باید طرح تازه را تأیید کند و از بیمار امضا بگیرد.', consent: n.step === 'surg' ? 1 : undefined };
  const short = await getGateShortfall(db, o, n.step); if (!(short > 0)) return null;
  const lack = n.step === 'surg' ? NOTHING_PAID_TEXT : 'پرداخت بیمار طبق قرار کامل نیست';
  if (!UNPAID_APPROVAL_ROLES[role]) { /* doctor, surgery, accountant: reception or the consultant decides */
    const k = 'fx4ok:' + o.id + ':' + n.step;
    if (await kvGet(db, k)) { req._fx4ok = k; return null; } /* fx5: removed after the step succeeds */
    if (!(await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='payok' AND done=0").bind(o.id).first())) await db.batch([taskIns(db, o, 'payok', tehranDay(), n.step), bumpQueueVersion(db)]);
    return { ok: false, error: lack + '؛ «' + PAYMENT_GATE_STEP_LABELS[n.step] + '» منتظر تأیید پذیرش یا مشاور است. برای پذیرش کار «تأیید ادامه با پرداخت ناقص» ساخته شد؛ بعد از تأیید دوباره بزنید.' };
  }
  const ack = trimToLength(req.payAck, 300);
  if (ack.length < 3) return { ok: false, needAck: 1, error: 'ACK|' + short + '|' + n.step + '|' + lack + '.' };
  await logUnpaidApproval(db, o, n.step, short, ack, req, role);
  return null;
  } finally { req._fx7defer = 0; }
}
/* the history line and the «collect» task of a step allowed with a short payment. While the gate runs (req._fx7defer) they are only collected in
   req._fx7acks; writePaymentGateNotes writes them after the step succeeded */
async function logUnpaidApproval(db, o, step, short, why, req, role) {
  if (req && req._fx7defer) { (req._fx7acks = req._fx7acks || []).push([o, step, short, why, role]); return; }
  const who = (req._user && req._user.name) || trimToLength(req.by, 60) || '';
  const ops = [db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, nowIso(), trimToLength(who, 60), role, 'fxAck', 'fin', 'ادامه بدون پرداخت کامل · ' + PAYMENT_GATE_STEP_LABELS[step], trimToLength('مانده ' + short + ' تومان — دلیل: ' + why, 500))];
  if (!(await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='collect' AND done=0").bind(o.id).first())) ops.push(taskIns(db, o, 'collect', tehranDay(), trimToLength(PAYMENT_GATE_STEP_LABELS[step] + ' با ' + formatPersianNumber(short) + ' تومان مانده — ' + why, 300)));
  ops.push(bumpQueueVersion(db)); await db.batch(ops);
}
/* reception / consultant / manager allows the doctor or the surgery room to go on although the payment is short */
/* reception cannot allow a referral to the surgeon itself */
async function allowUnpaidStep(db, req, role) {
  if (role === 'staff' && String(req.step || '') === 'surg') return { ok: false, error: 'اجازه‌ی ارجاع به جراح بدون تسویه فقط با مشاور یا مدیر است.' };
  if (!UNPAID_APPROVAL_ROLES[role]) return { ok: false, error: 'این تأیید با پذیرش، مشاور یا مدیر است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const step = ['surg', 'dis', 'deliv'].includes(req.step) ? req.step : ''; if (!step) return { ok: false, error: 'مرحله نامعتبر است.' };
  const why = trimToLength(req.reason, 300); if (why.length < 3) return { ok: false, error: 'دلیل را بنویسید.' };
  const short = await getGateShortfall(db, o, step);
  if (short > 0) await logUnpaidApproval(db, o, step, short, why, req, role);
  await db.batch([kvSet(db, 'fx4ok:' + o.id + ':' + step, JSON.stringify({ at: nowIso(), why })), closeTasks(db, o.id, ['payok'], 'ادامه تأیید شد: ' + why), bumpQueueVersion(db)]);
  return { ok: true, short };
}
