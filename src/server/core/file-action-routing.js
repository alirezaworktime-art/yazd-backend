/* actions with their own access rules, answered before the role switch, and the end of every answer */
/* before the role switch of answerRequest: the actions with their own access rules, and the checks that may refuse an action (null = go on to the role switch) */
async function routeEarlyActions(db, req, role) {
  const a = req.action;
  /* the manager's edit of a queued patient keeps the phone and national id the manager is not shown */
  if (a === 'queueUpdate' && role === 'manager') { const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
    const h = ((parseJsonOr(o.data, {}) || {}).h) || {}; req.patient = Object.assign({}, req.patient && typeof req.patient === 'object' ? req.patient : {}, { phone: h.phone || '', nid: o.nid || h.nid || '', nophone: h.nophone ? 1 : 0 }); req.dupOk = 1; }
  /* these four also answer for a file that was deleted completely */
  if (a === 'hlReturn') return req.op === 'info' ? returnHealingDeposit(db, req, role) : runOncePerSendId(db, req.sendId, () => returnHealingDeposit(db, req, role), 'hlReturn');
  if (a === 'td1Reshare') return rebuildAllAutoInvoices(db, req, role);
  if (a === 'mktList') return runMarketerListOp(db, req, role);
  if (a === 'cl15ChqMark' || a === 'cl15ChqGet') return runChequeAlarmOp(db, req, role);
  return warnChequesOnArrival(db, req, await routeFileAction(db, req, role));
}
/* the patient came to the clinic: his unregistered / bounced cheques go with the answer */
async function warnChequesOnArrival(db, req, r) {
  try { if (['apptSet', 'sendDoc', 'queueReopen', 'apptRef', 'queueAdd', 'queueUpdate'].includes(req.action)) {
      const plan = await findArrivedPlanId(db, req); if (plan) { const x = (await loadChequeAlarms(db, plan))[plan];
        if (x && (x.u || x.b)) { const out = r || { ok: true }; if (out.ok !== false) { out.cl15Chq = x; return out; } } } } } catch (e) { console.error('cl15 came', e && e.message); }
  return r;
}
async function routeFileAction(db, req, role) {
  const a = req.action;
  if (a !== 'm1Rep') { const g = await findDeletedPlanInRequest(db, req); if (g) return { ok: false, gone: 1, id: g, error: 'این پرونده را مدیر به‌طور کامل حذف کرده است.' }; }
  if (a === 'nt3') return runNoteLookupOp(db, req, role);
  /* payments */
  if (a === 'rcmJoint') return req.op === 'pay' && req.sendId ? runOncePerSendId(db, req.sendId, () => runJointPaymentOp(db, req, role), 'rcmJoint') : runJointPaymentOp(db, req, role);
  if (a === 'rcmRedo') return req.sendId ? runOncePerSendId(db, req.sendId, () => changeReimplantTariff(db, req, role), 'rcmRedo') : changeReimplantTariff(db, req, role);
  if (a === 'payEdit') return req.sendId ? runOncePerSendId(db, req.sendId, () => correctPayment(db, req, role), 'payEdit') : correctPayment(db, req, role); /* corrections of payments (finance/payment-edit.js, finance/credit-transfer.js) */
  if (a === 'creditMove') return req.sendId ? runOncePerSendId(db, req.sendId, () => creditMove(db, req, role), 'creditMove') : creditMove(db, req, role);
  /* the same patient twice */
  if (a === 'queueAdd' || a === 'queueUpdate') { const g = await rejectDuplicateNationalId(db, req, typeof req.id === 'string' ? req.id.slice(0, 60) : ''); if (g) return g; }
  if (a === 'rcp1Dup') { if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با این ورود ممکن نیست.' }; return { ok: true, dup: (req.patient && req.patient.prev) ? [] : await findDuplicatePatients(db, req.patient, typeof req.id === 'string' ? req.id.slice(0, 60) : '') }; }
  /* deposit */
  /* the consultant's page asks, before the confirm form closes, whether today's cash day is closed (a deposit would be refused) and whether the deposit of its form (typed) still has to be recorded */
  if (a === 'depDay') { if (role !== 'consultant') return { ok: false, error: 'این کار با مشاور است.' }; await ensurePaymentMigrations(db); const o = req.id ? await getRow(db, req.id) : null; return { ok: true, closed: await isCashDayClosed(db, tehranDay()) ? 1 : 0, msg: getClosedCashDayMessage(tehranDay()), deposit: o ? await getDepositState(db, o, req.typed) : null }; }
  if (a === 'depEdit') { if (!['consultant', 'manager', 'staff'].includes(role)) return { ok: false, error: 'اصلاح بیعانه با مشاور، مدیر یا پذیرش است.' }; return runOncePerSendId(db, req.sendId, () => correctDeposit(db, req, role), 'depEdit'); }
  /* treatment and file */
  if (a === 'm61') { if (!['surgery', 'doctor', 'manager'].includes(role)) return { ok: false, error: 'این کار با پزشک است.' }; return req.sendId ? runOncePerSendId(db, req.sendId, () => runContinueTreatmentOp(db, req, role), 'm61') : runContinueTreatmentOp(db, req, role); }
  if (a === 'm57Sms') return runClinicSmsNumberOp(db, req, role);
  if (a === 'm54Surg' || (a === 'm54Pat' && String(req.op || 'get') !== 'get')) return { ok: false, error: 'این بخش برداشته شده است.' };
  if (a === 'm54Pat') { const id = String(req.id || ''); if (!id) return { ok: false, error: 'بیمار مشخص نیست.' }; const c = parseJsonOr(await kvGet(db, 'm54c:' + id), null); if (c) { delete c.t; delete c.a; } /* the ids the close shut stay on the server */ return { ok: true, p: {}, s: {}, c }; }
  if (a === 'm54Close') return runFileClosingOp(db, req, role);
  if (a === 'm52SurgDisc') return runSurgeryCashDiscountOp(db, req, role);
  if (a === 'm51Dup') return checkPaperFileDuplicate(db, req, role);
  if (a === 'm50PayMode') return changePaymentTerms(db, req, role);
  if (a === 'discGross') return answerPlansBeforeDiscount(db, req, role);
  /* the manager's tariffs and shares of the doctors */
  if (['m43Get', 'm43Save', 'm43Apply'].includes(a)) { if (role !== 'manager') return { ok: false, error: 'تعرفه و سهم پزشکان فقط با ورود مدیر است.' };
    return a === 'm43Get' ? getTariffsAndShares(db) : a === 'm43Save' ? saveShareRules(db, req) : reapplySharesToAutoInvoices(db, req); }
  /* corrections of a surgery session */
  if (a === 'surgFix') return runOncePerSendId(db, req.sendId, () => correctPastSession(db, req, role), 'surgFix');
  if (a === 'uncFix') { let ran = 0; const r = await runOncePerSendId(db, req.sendId, () => { ran = 1; return correctClosedHealings(db, req, role); }, 'uncFix'); return r && r.ok && !ran ? Object.assign({}, r, { same: 1 }) : r; } /* sent twice: one line in the history */
  if (a === 'surgCounts') return runOncePerSendId(db, req.sendId, () => setSessionCounts(db, req, role), 'surgCounts');
  if (a === 'surgDrop') return runOncePerSendId(db, req.sendId, () => removeDuplicateSession(db, req, role), 'surgDrop');
  if (a === 'surgEditList') return role === 'surgery' ? listEditableSessions(db) : { ok: false, error: 'این فهرست برای ورود پزشک است.' };
  if (a === 'surgEdit') { if (role !== 'surgery') return { ok: false, error: 'ویرایش جلسه‌ی جراحی فقط با ورود پزشک (کارتابل روز جراحی) ممکن است.' };
    return runOncePerSendId(db, req.sendId, () => editSameDaySession(db, req, role), 'surgEdit'); }
  if (a === 'pwShared' || a === 'pwSharedGet') return role === 'manager' ? runSharedPasswordsOp(db, req) : { ok: false, error: 'فقط مدیر رمزهای مشترک را خاموش و روشن می‌کند.' };
  /* admission */
  if (a === 'fx7aLeft') return markPatientLeft(db, req, role);
  if (a === 'fx7aBack') return returnPlanToDoctor(db, req, role);
  if (a === 'fx7aName') return saveMissingPatientName(db, req, role);
  if (a === 'sendDoc' && req.kind !== 'surg' && req.id && !trimToLength(req.name, 200) && role === 'staff') { const o = await getRow(db, trimToLength(req.id, 60)); if (o && !o.name) return { ok: false, error: 'NONAME|' + o.id + '|این بیمار نام ندارد. برای ارسال به پزشک، نام بیمار لازم است؛ نام را بنویسید تا در پرونده ثبت شود.' }; }
  if (a === 'queueAdd' && req.intake && (role === 'staff' || role === 'consultant')) { const g = await claimOnlineIntake(db, req); if (g) return g; }
  /* paper files: the save, a payment with an earlier date, the list of doctors */
  if (a === 'fxArc' && req.arc && typeof req.arc === 'object' && req.arc.v6) return req.sendId ? runOncePerSendId(db, req.sendId, () => savePaperFile(db, req, role), 'fxArc6') : savePaperFile(db, req, role);
  if (a === 'payAdd' && req.pay && typeof req.pay === 'object' && req.pay.day && req.pay.day !== tehranDay()) return addPaymentOncePerSend(db, req, () => savePastPayment(db, req, role));
  if (a === 'arc6Meta') return getPaperFileOptions(db);
  return null;
}
/* what an answer still needs before it goes to the page */
async function completeRequestAnswer(out, req, env) {
  const r = await finishPaperFileAnswer(out, req, env);
  try { if (r && r.ok && req && req.action === 'finChqoList' && Array.isArray(r.in)) r.in = mergeChequeShares(r.in, x => x.grp || ''); } catch (e) { console.error('rcm1 chq list', e && e.message); } /* a grouped cheque shows once */
  return r;
}
/* a paper file shows its money only to the roles that may see it; after any payment change a settled / remaining-debt paper file keeps its balance */
async function finishPaperFileAnswer(out, req, env) {
  try {
    if (!out || typeof out !== 'object' || out.ok === false) return out;
    const a = req.action, db = env.DB;
    /* fa1 E: the recorded doctor share of a line is for the manager and the accountant only */
    if ((a === 'get' || a === 'pdfFull') && req._role !== 'manager' && req._role !== 'accountant' && out.data && out.data.arc && Array.isArray(out.data.arc.lines)) out.data.arc.lines.forEach(l => { if (l) delete l.sh; });
    if ((a === 'get' || a === 'pdfFull') && ['doctor', 'surgery', 'lab', 'inventory'].includes(req._role) && out.data && out.data.arc && out.data.arc.v6) { const A = out.data.arc; (A.lines || []).forEach(l => { delete l.price; delete l.amt; }); ['cost', 'net', 'dc', 'dd', 'disc', 'imp', 'vt', 'rem', 'settled', 'sd', 'sb', 'sx', 'se', 'sc', 'np'].forEach(k => delete A[k]); return out; }
    /* the paper form of the money roles: what a statement ticked or changed now would count (the form then shows the balance the file will have) */
    if ((a === 'get' || a === 'queueOpen') && out.id && out.bal && out.data && out.data.arc && out.data.arc.v6) out.arcNow = await readStatementMadeNow(db, out.id);
    if (!['payAdd', 'paySet', 'refundPay', 'settleDone', 'fx4Refund', 'fx4RefundCancel'].includes(a)) return out;
    let id = String(req.id || req.plan || '');
    if (a === 'paySet' && req.pid) { const p = await db.prepare('SELECT plan FROM pays WHERE id=?').bind(String(req.pid)).first(); id = p ? p.plan : ''; }
    if (a === 'refundPay' && !id && req.rid) { const r = await db.prepare('SELECT plan FROM refunds WHERE id=?').bind(String(req.rid)).first(); id = r ? r.plan : ''; }
    if (id && id.startsWith('arc-')) await syncPaperFileBalance(db, id);
  } catch (e) { console.error('arc6After', e && e.message); }
  return out;
}
