/* the consultant confirms a plan: signature, payment terms, tasks and first appointments */
/* rules of a confirm: a patient who is already in the surgery room gets no surgery booking; confirming the same plan twice is not an «edit»; the
   version the form was opened with is checked; the discount is split once (fx6b); «sgDiff zero» clears the earlier surgery difference (clearSurgeryDifference). */
/* audit2 G1 review: an open impression task, or one syncLostProsthesisPatient opens again after this confirm: closed LOST_PROSTHESIS_NOTE (its own انصراف), or
   closed «انصراف؛ نوبت نگرفت» since fix7a's pause of the case (pause note LOST_PROSTHESIS_PAUSE_NOTE) */
async function hasImpressionTask(db, o) { const pr = parseJsonOr(o && o.pros, null), pz = pr && pr.stage === 'pause' && pr.pause && pr.pause.note === LOST_PROSTHESIS_PAUSE_NOTE ? String(pr.pause.at || '') : null;
  return !!(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='impr' AND (done=0 OR note=?${pz !== null ? " OR (done=1 AND note='انصراف؛ نوبت نگرفت' AND doneAt>=?)" : ''}) LIMIT 1`).bind(o.id, LOST_PROSTHESIS_NOTE, ...(pz !== null ? [pz] : [])).first()); }
/* audit2 G1 review: an impression appointment of day d0..d1 that syncLostProsthesisPatient cancelled when the prosthesis-only patient left (pros.f7cCa) and puts back after this confirm */
async function hasRestorableImpressionAppointment(db, o, d0, d1) { const pr = parseJsonOr(o && o.pros, null), ca = pr && Array.isArray(pr.f7cCa) ? pr.f7cCa.map(String) : [];
  return !!(ca.length && await db.prepare(`SELECT id FROM appts WHERE plan=? AND kind='impr' AND st='cancel' AND day>=? AND day<=? AND id IN (SELECT value FROM json_each(?))`).bind(o.id, d0, d1, JSON.stringify(ca)).first()); }
/* audit2 #33 (G1 review): plans changed after surgery before the task «reconf» existed (or by any path that made none) get it, once a day from the queue
   tick, so the consultant's «تأیید دوباره‌ی طرح» list has them; idempotent (one open task per plan); a closed file (runFileClosingOp) is left alone */
async function addMissingReconfirmTasks(db) {
  const td = tehranDay(); if ((await kvGet(db, 'a2reconf')) === td) return;
  const CL = new Set(await loadClosedFileIds(db));
  const r = (await db.prepare(`SELECT id, name, data FROM plans p WHERE status='modified' AND json_valid(data) AND json_extract(data,'$.fx4chg') IS NOT NULL
    AND (IFNULL(CAST(surgN AS INTEGER),0)>0 OR queue IN ('surgery','surgpart','surgdone')) AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.plan=p.id AND t.kind='reconf' AND t.done=0) LIMIT 500`).all()).results.filter(x => !CL.has(x.id));
  const ops = r.map(o => taskIns(db, o, 'reconf', td, 'طرح بعد از جراحی تغییر کرد؛ تأیید دوباره')); ops.push(kvSet(db, 'a2reconf', td)); if (r.length) ops.push(bumpQueueVersion(db));
  await db.batch(ops);
}
async function confirmPlan(db, req) {
  const rec = req.record;
  /* fix7e: the consultant confirms (again) a plan of a patient who is already in the surgery room — no surgery booking task / «surgery today» appointment */
  { const o = rec && rec.id ? await getRow(db, String(rec.id)) : null;
    if (o && o.queue === 'surgery' && req.next) req = Object.assign({}, req, { next: '' }); }
  /* the plan as it was before this confirm */
  const o0 = rec && rec.id ? await getRow(db, String(rec.id)) : null;
  const d0 = o0 ? (parseJsonOr(o0.data, {}) || {}) : null, was0 = isPlanConfirmed(o0);
  const pre = await checkPlanVersion(db, rec); if (pre.err) return pre.err;
  const signOnly = !!(req._referral && req._referral.signOnly); /* an agreed plan that only gets the signature for the referral: its amounts and their rules stay as stored */
  if (rec && rec.data && typeof rec.data === 'object' && !signOnly) rec.data.fx6b = 1; /* A2: confirmed with the one-split discount */
  /* the confirm itself */
  if (!rec || !rec.data) return { ok: false, error: 'اطلاعات فرم نرسید.' };
  if (JSON.stringify(rec.data).length > 400000) return { ok: false, error: 'اطلاعات فرم بیش از حد بزرگ است.' };
  const now = nowIso();
  let o = rec.id ? await getRow(db, rec.id) : null;
  if (!o) o = { id: trimToLength(rec.id, 60) || uuid(), createdAt: now, edits: 0 };
  const was = o.status === 'confirmed' || o.status === 'modified', q0 = o.queue || '';
  o.name = trimToLength(rec.name, 200); o.nid = trimToLength(rec.nid, 30); o.total = Number(rec.total) || 0; o.status = 'confirmed';
  if (['waiting', 'reviewing', 'consult', 'consulting', 'undecided', 'lost'].includes(o.queue)) { o.queue = 'done'; o.doneAt = now; o.doneDay = tehranDay(); }
  o.jalali = String(rec.jalali || '');
  o.fileName = String(req.fileName || '').replace(/[\/\\:*?"<>|]+/g, ' ').slice(0, 180);
  o.edits = was ? (Number(o.edits) || 0) + 1 : (Number(o.edits) || 0);
  o.updatedAt = now; o.emailStatus = ''; o.emailError = '';
  rec.data.status = 'confirmed'; rec.data.edits = o.edits;
  { const od = parseJsonOr(o.data, {}) || {}; if (od.arc && od.h && od.h.arc && !od.fx4c) { rec.data.arc = Object.assign({}, od.arc, rec.data.arc || {}); if (rec.data.arc.vt == null) rec.data.arc.vt = (req._prev && Number(req._prev.total)) || 0; }
    if (rec.data.arc && typeof rec.data.arc === 'object') keepRecordedShares(od.arc, rec.data.arc); /* fa1 E: the page sends the lines of a paper file back without the recorded doctor share (first confirm and every later one) */
    const pt = rec.data.parts; if (pt && typeof pt === 'object') { const S0 = Math.max(0, Number(pt.S) || 0), P0 = Math.max(0, Number(pt.P) || 0), T0 = Number(o.total) || 0; if (S0 + P0 > 0 && T0) { const s2 = Math.round(S0 * T0 / (S0 + P0)); rec.data.parts = { S: s2, P: T0 - s2 }; } else delete rec.data.parts; }
    rec.data.fx4c = 1; if (od.arc && od.arc.v6 && od.h && od.h.arc && !od.fx4c) rec.data.arc.np = now; /* the money of the site that had paid the paper course is not the new plan's (splitMoneyBeforeNewPlan) */ else if (rec.data.arc && od.arc) { if (od.arc.np === undefined) delete rec.data.arc.np; else rec.data.arc.np = od.arc.np; } /* confirmed again: the server's own mark */ delete rec.data.fx4chg; rec.data.ctot = Number(o.total) || 0; rec.data.ctotAt = now; if (!signOnly) { const q = cleanPlanAmountSheet(rec.data.q7t, rec.data); if (q) rec.data.q7t = q; else delete rec.data.q7t; } /* fa1 J */ { const od5 = parseJsonOr(o.data, {}) || {}; if (o.data) { rec.data.h = rec.data.h || {}; if (od5.h && od5.h.file) rec.data.h.file = od5.h.file; else delete rec.data.h.file; } } }
  keepFileNumberAndArchive(parseJsonOr(o.data, {}) || {}, rec.data);
  dropFullCashTermsNotInUse(rec.data);
  o.data = JSON.stringify(rec.data);
  const ops = [putRow(db, o), ...keepCountedPlanOps(db, o0), bumpQueueVersion(db), closeTasks(db, o.id, ['fol1', 'fol4', 'fol3', 'reconf', ...(q0 === 'lost' ? ['paylost'] : [])], 'طرح تأیید شد')];
  const nx0 = String(req.next || ''), hh = (rec.data && rec.data.h) || {}, PO = !!hh.pOnly, nx = PO ? '' : nx0;
  if (PO) { { const now4 = nowIso(), t4 = getPlannedProsthesisType(rec.data); ops.push(db.prepare(`UPDATE plans SET pros=? WHERE id=? AND (pros IS NULL OR pros='')`).bind(JSON.stringify({ stage: 'impr', at: now4, type: t4, pOnly: 1, log: [{ k: 'impr', at: now4, by: 'مشاور', note: 'فقط پروتز (ایمپلنت در جای دیگر)؛ طرح تأیید شد' }] }), o.id)); }
    /* audit2 G1 review: a lost prosthesis-only patient confirmed again gets back, from syncLostProsthesisPatient (after confirm), the impression tasks and
       appointments its انصراف closed (hasImpressionTask / hasRestorableImpressionAppointment): those count as already there, so nothing is doubled */
    if (nx0 === 'book' && !(await hasImpressionTask(db, o)) && !(await hasRestorableImpressionAppointment(db, o, tehranDay(), '9999-12-31'))) ops.push(taskIns(db, o, 'impr', tehranDay(), 'قالب‌گیری (فقط پروتز؛ طرح پذیرفته شد)'));
    if (nx0 === 'today' && !(await db.prepare(`SELECT id FROM appts WHERE plan=? AND kind='impr' AND day=? AND st='set'`).bind(o.id, tehranDay()).first()) && !(await hasRestorableImpressionAppointment(db, o, tehranDay(), tehranDay()))) ops.push(db.prepare('INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,task) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(uuid(), o.id, o.name || '', trimToLength(hh.phone, 30), tehranDay(), '', 30, 'impr', trimToLength(hh.doc, 80), 'قالب‌گیری امروز (فقط پروتز)', 'set', '', nowIso(), 'مشاور', '')); }
  const hasBook = nx === 'book' && await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(o.id).first(); const hasToday = nx === 'today' && await db.prepare(`SELECT id FROM appts WHERE plan=? AND kind='surg' AND day=? AND st='set'`).bind(o.id, tehranDay()).first();
  if (nx === 'book' && !hasBook) ops.push(taskIns(db, o, 'book', tehranDay(), 'نوبت جراحی (بیمار طرح را پذیرفت)')); if (nx === 'today' && !hasToday) ops.push(db.prepare('INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,task) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(uuid(), o.id, o.name || '', trimToLength(hh.phone, 30), tehranDay(), '', 120, 'surg', trimToLength(hh.doc, 80), 'جراحی خارج نوبت', 'set', '', nowIso(), 'مشاور', ''));
  /* audit2 #14: a re-confirm without an outcome (the page showed no outcome sheet, or another client) of a patient who came back through a cartable — reception's
     «ارسال به پزشک», «بیمار برگشت», the archive after انصراف — and has no surgery, no open booking and no coming surgery appointment yet: the booking task is made as
     for «نوبت روزهای بعد» (prosthesis only: the impression task while the case has not gone past the impression), so the patient stays in reception's lists */
  if (was && !nx0 && ['waiting', 'reviewing', 'consult', 'consulting', 'undecided', 'lost'].includes(q0)) { const td = tehranDay();
    if (!PO) { const sgs = (parseJsonOr(o.surg, null) || {}).sessions;
      if (!Number(o.surgN) && !(Array.isArray(sgs) && sgs.length) && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(o.id).first())
        && !(await db.prepare(`SELECT id FROM appts WHERE plan=? AND kind IN ('surg','tooth','soft') AND st='set' AND day>=?`).bind(o.id, td).first())) ops.push(taskIns(db, o, 'book', td, 'نوبت جراحی (بیمار طرح را پذیرفت)')); }
    else { const pr = parseJsonOr(o.pros, null);
      if ((!pr || !pr.stage || pr.stage === 'impr') && !(await hasImpressionTask(db, o))
        && !(await db.prepare(`SELECT id FROM appts WHERE plan=? AND kind='impr' AND st='set' AND day>=?`).bind(o.id, td).first()) && !(await hasRestorableImpressionAppointment(db, o, td, '9999-12-31'))) ops.push(taskIns(db, o, 'impr', td, 'قالب‌گیری (فقط پروتز؛ طرح پذیرفته شد)')); } }
  const sg = String(req.sign || '');
  if (sg && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(sg) && sg.length < 300000) ops.push(db.prepare('UPDATE plans SET sign=? WHERE id=?').bind(sg, o.id));
  { const fpv = String(req.fprint || ''); if (fpv && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(fpv) && fpv.length < 300000) ops.push(db.prepare('UPDATE plans SET fprint=?, fprintF=? WHERE id=?').bind(fpv, trimToLength(String(req.fprintF || ''), 30), o.id)); } /* sig1: the patient's fingerprint (optional; none sent = the saved one stays, like sign) */
  await db.batch(ops);
  const r = { ok: true, id: o.id, emailStatus: '', emailError: '' };
  /* audit2 #29: the reception task «gen» (general-dentist visit / referral to another doctor) follows the ticks of the confirmed plan, as after a save (m50a) */
  try { if (rec.data.h) await syncGeneralDentistTask(db, String(o.id), rec.data.h, rec.name); } catch (e) { console.error('m50a confirm', e && e.message); }
  /* audit2 #30: a corrected mobile reaches the open tasks and the coming appointments */
  try { if (String(((d0 && d0.h) || {}).phone || '') !== String(hh.phone || '')) await syncPatientPhone(db, o.id, ((d0 && d0.h) || {}).phone); } catch (e) { console.error('phSync confirm', e && e.message); }
  if (rec && rec.data) r.ver = String(rec.data.updatedAt || '');
  const agreed = was0 && !d0.fx4chg ? { d: d0, total: Number(o0.total) || 0 } : null; /* the plan as it was agreed before */
  if (pre.sgd === 'zero') await clearSurgeryDifference(db, r.id, req, agreed);
  if (was0) await followGeneralDiscount(db, r.id, d0.fx4chg ? null : d0.pay || {}, rec.data.pay, 'مشاور', 'consultant');
  if (was0) await followAgreedCashTerms(db, r.id, agreed, 'مشاور', 'consultant');
  if (was0 && rec && rec.data) { try {
      const J = v => JSON.stringify(v === undefined ? null : v), same = ['s', 'sx', 's2', 'brand', 'pay'].every(k => J(d0[k]) === J(rec.data[k])) && (Number(o0.total) || 0) === (Number(rec.total) || 0);
      if (same) await db.prepare(`UPDATE plans SET edits=?, data=json_set(data,'$.edits',?) WHERE id=? AND json_valid(data)`).bind(Number(o0.edits) || 0, Number(o0.edits) || 0, o0.id).run();
    } catch (e) { console.error('fx7a confirm', e && e.message); } }
  return r;
}
