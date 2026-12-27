/* the login, the access of each role, the payment gate and then the action itself */
async function answerRequest(db, req) {
  await initDatabase(db);
  if (req.action === 'backup') {
    const bip = trimToLength(req._ip, 60) || 'x'; if (await isBackupAccessBlocked(db, bip)) return { ok: false, error: 'auth' }; if (typeof BACKUP_HASH === 'undefined' || !BACKUP_HASH || (await hashSha256Hex('ipk-bk|' + String(req.key || ''))) !== BACKUP_HASH) { await recordBackupFailure(db, bip); await new Promise(r => setTimeout(r, 600)); return { ok: false, error: 'auth' }; }
    if (req.part === 'fchunk') { await initBackupSchema(db); const C = await readBackupFileChunks(db, trimToLength(req.after, 120), Math.min(BACKUP_FILE_BYTES_LIMIT, Math.max(1e6, Number(req.max) || 20e6))); return { ok: true, at: nowIso(), part: 'fchunk', tables: { lab_fchunk: C.rows }, next: C.next }; }
    if (req.part === 'trash') { await initBackupSchema(db); const C = await readBackupTrashRows(db, trimToLength(req.after, 120), Math.min(BACKUP_FILE_BYTES_LIMIT, Math.max(1e6, Number(req.max) || 20e6))); return { ok: true, at: nowIso(), part: 'trash', tables: { m33_trash: C.rows }, next: C.next }; }
    return req.part === 'files' ? backupFilesPart(db, req) : backupAll(db);
  }
  if (req.action === 'patient') return patientView(db, req);
  if (req.action === 'intakeGet') return intakeGet(db, req);
  if (req.action === 'intakeSubmit') return intakeSubmit(db, req);
  if (req.action === 'import') { const iip = trimToLength(req._ip, 60) || 'x'; if (!IMPORT_KEY || await isBackupAccessBlocked(db, iip)) return { ok: false, error: 'auth' };
    if ((await hashSha256Hex('imp|' + String(req.key || ''))) !== (await hashSha256Hex('imp|' + IMPORT_KEY))) { await recordBackupFailure(db, iip); await new Promise(r => setTimeout(r, 600)); return { ok: false, error: 'auth' }; }
    await initPaymentMethodColumn(db); return importAll(db, req); }
  const ip = trimToLength(req._ip, 60) || 'x', ik = normalizeIpAddress(ip), pw0 = String(req.password || '');
  const pc = pw0 ? PASSWORD_CACHE.get(pw0) : null; let role = pc ? pc.role : '', user = pc ? pc.user : null;
  if (!role) {
    if (!pw0) return { ok: false, error: 'auth' };
    if ((AUTH_PEND.get(ik) || 0) >= 20 || await failChk(db, ip)) return { ok: false, error: 'تلاش ناموفق زیاد بود؛ ۱۵ دقیقه بعد دوباره امتحان کنید.' };
    AUTH_PEND.set(ik, (AUTH_PEND.get(ik) || 0) + 1);
    try {
      const g8 = PASSWORD_CACHE_GENERATION;
      { const L7 = await findLoginByPassword(db, pw0); role = L7.role; user = L7.user; }
      if (!role) { const gl = await failGlob(db, ip); await failAdd(db, ip); await new Promise(r => setTimeout(r, gl ? 2000 : 600)); return { ok: false, error: 'auth' }; }
      if (PASSWORD_CACHE_GENERATION === g8) { if (PASSWORD_CACHE.size > 50) PASSWORD_CACHE.clear(); PASSWORD_CACHE.set(pw0, { role, user }); }
    } finally { const n = (AUTH_PEND.get(ik) || 1) - 1; if (n > 0) AUTH_PEND.set(ik, n); else AUTH_PEND.delete(ik); }
  }
  if (user && Array.isArray(user.roles) && typeof req.as === 'string' && req.as !== role && user.roles.includes(req.as)) role = req.as; /* m42: the cartable this person chose */ req._role = role; req._user = user; if (user) { req.by = user.name; for (const k of ['pay', 'order', 'appt', 'deposit']) if (req[k] && typeof req[k] === 'object') req[k].by = user.name; }
  const has = (m, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(m, k);
  if (req.id !== undefined && req.id !== null && typeof req.id === 'object') return { ok: false, error: 'درخواست نامعتبر' };
  /* the consent taken for a referral to the surgeon goes on as a confirm; the only confirm reception can make */
  delete req._referral; delete req._deposit; const referralConfirm = req.action === 'confirmForReferral'; if (referralConfirm) { const r = await prepareReferralConfirm(db, req, role); if (r) return r; }
  if (['save', 'confirm', 'toConsult', 'undecided'].includes(req.action) && req.record && req.record.id) { try { const p = await getRow(db, String(req.record.id)); if (p) { const pd = parseJsonOr(p.data, {}) || {}; req._prev = { total: Number(p.total) || 0, status: p.status, brand: pd.brand, pay: pd.pay || {}, s: pd.s || {} }; if (pd.h && pd.h.pOnly && req.record.data && typeof req.record.data === 'object') { req.record.data.h = Object.assign({}, req.record.data.h || {}, { pOnly: 1 }); } } } catch (e) { } }
  if (['save', 'confirm', 'toConsult', 'undecided'].includes(req.action)) { const g = await healingMarkGuard(db, req) || await healingInTotalGuard(db, req); if (g) return g; } /* the healing mark of an agreed plan stays once the surgery recorded healing; no other plan has healing in it */
  if (role === 'doctor' && !has(DOC_ACTIONS, req.action)) return { ok: false, error: 'این کار با ورود پزشک طرح درمان ممکن نیست.' };
  if (role === 'doctor' && (req.action === 'save' || req.action === 'toConsult') && req.record && req.record.data && typeof req.record.data === 'object' && req._prev && req._prev.pay && Object.keys(req._prev.pay).length) req.record.data.pay = req._prev.pay;
  if (role === 'doctor' && (req.action === 'save' || req.action === 'toConsult') && req.record && req._prev && (req._prev.status === 'confirmed' || req._prev.status === 'modified')) req.record.total = req._prev.total; /* fx4: the doctor does not see the payment terms (discount) */
  if (['save', 'confirm', 'toConsult', 'undecided'].includes(req.action)) { const g = await exactAmountsGuard(db, req, role); if (g) return g; } /* exact or rounded amounts: the mark of an agreed plan stays */
  if (req.action === 'confirm') { const g = misreadPercentGuard(req); if (g) return g; } /* a percent with a decimal part, or above 100, as an older page sends it */
  if (['save', 'confirm', 'toConsult', 'undecided'].includes(req.action)) { const g = await twoSpecialRowsGuard(db, req); if (g) return g; } /* two special rows on one tooth as an older page counts them */
  if (role === 'staff' && !referralConfirm && !has(STAFF_ACTIONS, req.action)) return { ok: false, error: 'این کار با ورود منشی ممکن نیست.' };
  if (role === 'surgery' && !has(SURG_ACTIONS, req.action)) return { ok: false, error: 'این کار با ورود پزشک ممکن نیست.' };
  if (role === 'inventory' && !has(INV_ACTIONS, req.action)) return { ok: false, error: 'این کار با ورود انباردار ممکن نیست.' };
  if (role === 'lab' && !has(LAB_ACTIONS, req.action)) return { ok: false, error: 'این کار با ورود لابراتوار ممکن نیست.' };
  if (role === 'accountant' && !has(ACC_ACTIONS, req.action) && !/^fin[A-Z]/.test(String(req.action))) return { ok: false, error: 'این کار با ورود حسابدار ممکن نیست.' };
  if (role === 'manager' && !has(MGR_ACTIONS, req.action) && !/^fin[A-Z]/.test(String(req.action))) return { ok: false, error: 'ورود مدیر فقط برای دیدن گزارش‌هاست.' };
  const ONLY = { lab5: ['lab', 'manager'], lab4New: ['lab'], lab4Pats: ['lab'], lab4Find: ['lab'], mgrReport: ['manager'], invReport: ['inventory', 'manager', 'accountant'], inv3: ['inventory', 'manager', 'accountant'], invPo: ['inventory', 'manager', 'accountant'], invBudget: ['inventory', 'manager', 'accountant'], invRecv: ['inventory'], invCount: ['inventory'], invSup: ['inventory'], settings: ['consultant', 'doctor', 'manager'], patLink: ['consultant', 'staff'], intakeNew: ['staff', 'consultant'], intakeDel: ['staff', 'consultant'], posList: ['consultant', 'staff', 'manager', 'accountant'], posSave: ['manager', 'accountant'], surgStop: ['staff'], rxGet: ['doctor', 'consultant', 'surgery', 'staff'], rxSave: ['doctor', 'consultant'], rxGive: ['surgery', 'doctor', 'staff'], discharge: ['staff'], bookLost: ['staff'], bookUndo: ['staff'], winback: ['staff', 'consultant'], wbSnooze: ['staff', 'consultant'], attIps: ['manager'], attReport: ['manager'], perf: ['manager'], expAdd: ['consultant', 'manager', 'accountant'], expDel: ['consultant', 'manager', 'accountant'], cashDay: ['manager', 'accountant'], cashClose: ['accountant'], accReport: ['consultant', 'manager', 'accountant'], attReport: ['manager', 'accountant'], surgSave: ['surgery'], settleDone: ['consultant', 'staff'], refundPay: ['consultant', 'accountant'], refundList: ['consultant', 'accountant', 'manager', 'staff'], fileAdd: ['consultant', 'staff'], fileDel: ['consultant', 'staff'], userList: ['manager'], userSave: ['manager'], auditList: ['manager'], prosMap: ['doctor', 'surgery', 'staff', 'consultant'], prosAct: ['doctor', 'surgery', 'staff', 'consultant'], payAdd: ['consultant', 'accountant', 'staff'], paySet: ['consultant', 'accountant', 'staff'], undecided: ['consultant'], undecidedSet: ['consultant', 'staff'], stats: ['manager'], labNew: ['doctor', 'surgery'], prosRef: ['staff', 'surgery'], prosSess: ['surgery', 'doctor'], labStart: ['lab'], labStep: ['lab'], labRet: ['lab', 'manager'], labOrder: ['lab', 'manager', 'staff', 'surgery', 'doctor', 'consultant'], labFile: ['lab', 'manager', 'staff', 'surgery', 'doctor', 'consultant'], labDefs: ['lab', 'manager', 'staff', 'surgery', 'doctor', 'consultant'] };
  if (req.action === 'apptSave' && role !== 'staff') return { ok: false, error: 'نوبت را منشی ثبت می‌کند.' }; /* bk1 */ if (has(ONLY, req.action) && !ONLY[req.action].includes(role)) return { ok: false, error: 'این کار با این ورود ممکن نیست.' };
  if ((req.action === 'invGet') && !INV_READ[role]) return { ok: false, error: 'دسترسی به انبار ندارید.' };
  if ((req.action === 'invMove' || req.action === 'invItem') && role !== 'inventory') return { ok: false, error: 'ثبت ورود و خروج انبار فقط با ورود انباردار ممکن است.' };
  { const a6 = await routeEarlyActions(db, req, role); if (a6) return a6; } /* arc6 */
  req._r5 = role; { const q = await askDepositBeforeReferral(db, req); if (q) return q; } if (PAYMENT_GATED_ACTIONS[req.action]) { const g = await checkPaymentGate(db, req, role); if (g) return g; }
  switch (req.action) {
    case 'ping': { const noQ = role === 'inventory' || role === 'lab' || role === 'accountant';
      const [s, q] = await Promise.all([readSettings(db), noQ ? { ok: true, ver: '0', items: [] } : getCartableQueue(db, '', role).then(r => finishMoneyInAnswer(db, r, 'queue', role)).then(r => queueReply(r))]); /* the same answer as «queue» */
      if (role === 'inventory' || role === 'surgery' || role === 'lab') { s.prices = role === 'surgery' && s.prices && s.prices.io_heal ? { io_heal: s.prices.io_heal } : {}; /* the surgery sheet shows what a healing costs */ } if (role === 'lab' || role === 'inventory') { s.recep = []; s.consent = ''; s.recipient = ''; s.docs = []; s.assts = []; s.surgeon = ''; if (role === 'lab') s.catalog = []; } return { ok: true, role, user: req._user ? req._user.name : '', settings: s, sender: (role === 'doctor' || role === 'consultant' || role === 'staff') ? SENDER : '', queue: q }; }
    case 'invGet': return getInventory(db, req.ver, role);
    case 'invFin': return runStorekeeperFinanceOp(db, req, role);
    case 'invCat': return runInventoryCatalogOp(db, req, role);
    case 'invReport': return getInventoryReport(db, req, role);
    case 'mgrReport': return getManagementReport(db, req);
    case 'invRecv': return runOncePerSendId(db, req.sendId, () => recordStockReceipt(db, req), 'invRecv');
    case 'invCount': return runOncePerSendId(db, req.sendId, () => recordStockCount(db, req), 'invCount');
    case 'invSup': return saveSupplier(db, req);
    case 'invBudget': return savePurchaseBudget(db, req);
    case 'invPo': return req.op === 'new' ? runOncePerSendId(db, req.sendId, () => runPurchaseOrderOp(db, req, role), 'invPo') : runPurchaseOrderOp(db, req, role);
    case 'invMove': return runOncePerSendId(db, req.sendId, () => recordStockMove(db, req), 'invMove');
    case 'inv3': return INVENTORY_READ_OPS[String(req.op || 'list')] ? runConsignmentAndAssetOp(db, req, role) : runOncePerSendId(db, req.sendId, () => runConsignmentAndAssetOp(db, req, role), 'inv3');
    case 'invItem': return updateStockItem(db, req);
    case 'list': { if (['staff', 'consultant', 'manager', 'accountant'].includes(role)) { try { await backfillPaperFileStock(db, req.by); } catch (e) { console.error('a17 tick', e && e.message); } await backfillPaperFileShares(db); /* fa1 E: once after the release; never throws */ } return listPlans(db, role); }
    case 'get': return finishMoneyInAnswer(db, await getPlanForRole(db, req.id, role), 'get', role);
    case 'pdfFull': return finishMoneyInAnswer(db, await getPlanForFullPdf(db, req.id, role), 'pdfFull', role);
    case 'queue': return queueReply(await finishMoneyInAnswer(db, await getCartableQueue(db, req.ver, role), 'queue', role), typeof req.qhash === 'string' ? req.qhash : '');
    case 'queueAdd': { const r = await queueAdd(db, req.patient, req.id, (req._user && req._user.name) || (req.patient || {}).asst); if (r.ok && req.intake) await intakeUse(db, req.intake, r.id, req.by); if (r.ok) { try { await ensureFileNumber(db, await getRow(db, r.id)); } catch (e) { } } return r; }
    case 'queueUpdate': return queueUpdate(db, req.id, req.patient, req, role);
    case 'queueReopen': return queueReopen(db, req.id, req.patient, req, role);
    case 'queueDelete': return queueDelete(db, req.id);
    case 'queueOpen': return finishMoneyInAnswer(db, await queueOpen(db, req.id, role), 'get', role);
    case 'toConsult': return runOncePerSendId(db, req.sendId, () => toConsult(db, req.record), 'toConsult');
    case 'save': return savePlan(db, req.record);
    case 'confirm': return runOncePerSendId(db, req.sendId, () => confirmWithDeposit(db, req), 'confirm');
    case 'referralNeeds': return listReferralNeeds(db, req, role);
    case 'setFile': return setFile(db, req);
    case 'fxFile': return saveFileNumber(db, req, role);
    case 'fxNote': return req.op === 'add' ? runOncePerSendId(db, req.sendId, () => runPlanNoteOp(db, req, role), 'fxNote') : runPlanNoteOp(db, req, role);
    case 'fx5SurgCancel': return runOncePerSendId(db, req.sendId, () => cancelSurgeryToday(db, req, role), 'fx5SurgCancel');
    case 'fxArc': { if (req.id) { const c = await checkPaperFileMoneyEdit(db, req, role); if (c && c.error) return { ok: false, error: c.error }; req._arcSame = !!(c && !c.changed); const r = await saveOldFormatPaperFileWithStock(db, req, role); if (r && r.ok && c && c.changed) r.money = c.txt; return r; } return runOncePerSendId(db, req.sendId, () => saveOldFormatPaperFileWithStock(db, req, role), 'fxArc'); }
    case 'settings': return req.settings && typeof req.settings === 'object' && role !== 'doctor' ? setSettings(db, req.settings, role) /* fx3: the manager edits the settings too */ : { ok: true, settings: await readSettings(db) };
    case 'toSurgery': return toSurgery(db, req.id);
    case 'taskDone': if (role === 'surgery' || role === 'doctor') { const tk = await db.prepare('SELECT kind FROM tasks WHERE id=?').bind(String(req.id || '')).first(); if (!tk || !['numb', 'week', 'suture', 'uncover'].includes(tk.kind)) return { ok: false, error: role === 'doctor' ? 'این کار با پذیرش یا مشاور است؛ با ورود پزشک طرح درمان بسته نمی‌شود.' : 'این کار با ورود دستیار جراحی ممکن نیست.' }; } return taskDone(db, req);
    case 'setPhoto': if (role !== 'consultant' && role !== 'doctor') return { ok: false, error: 'فقط مشاور عکس بیمار را ثبت می‌کند.' }; return setPhoto(db, req);
    case 'surgSave': { const r = await runOncePerSendId(db, req.sendId, () => surgSave(db, req), 'surgSave'); if (r && r.ok) await rebuildAutoInvoice(db, String(req.id || ''), tehranDay(req.session && req.session.at), req.by);
      if (r && r.ok) { const w = await followCashTermsAtSession(db, String(req.id || ''), trimToLength(req.by, 60), req._role || ''); if (w) r.warn = w; }
      if (r && r.ok && ((r[SURGERY_COST_RESULT] && r[SURGERY_COST_RESULT].cd) || await hasPostedDiscount(db, String(req.id || '')))) { const w = await cashDiscountInvoices(db, String(req.id || ''), trimToLength(req.by, 60), req._role || ''); if (w) r.warn = w; } /* a file with the discount of the surgery part: its part of every invoice, the difference of a closed period */
      if (r && r.ok) { const w = await warnUnbilledSession(db, String(req.id || ''), tehranDay(req.session && req.session.at), Number(r.n) || 1, trimToLength(req.by, 60), req._role || ''); if (w) r.warn = [w, r.warn].filter(Boolean).join(' '); } return r; }
    case 'refundList': return refundList(db);
    case 'refundPay': return refundPay(db, req);
    case 'q9Allow': return runOncePerSendId(db, req.sendId, () => allowSurgeryWithoutSettlement(db, req, role), 'q9Allow'); case 'm14Cat': return getManagerCatalog(db, req, role); case 'm14Save': return saveManagerCatalogEntry(db, req, role); case 'q7Plan': return recordChosenPlan(db, req, role); case 'pl10Brand': return recordChosenBrand(db, req, role); case 'fx4Allow': return runOncePerSendId(db, req.sendId, () => allowUnpaidStep(db, req, role), 'fx4Allow');
    case 'fx4Refund': return runOncePerSendId(db, req.sendId, () => addRefund(db, req, role), 'fx4Refund');
    case 'fx4RefundCancel': return cancelRefund(db, req, role);
    case 'bookUndo': return bookUndo(db, req);
    case 'posList': return listCardReaders(db);
    case 'posSave': return saveCardReader(db, req);
    case 'events': return listPatientHistory(db, req, role);
    case 'evUndo': return undoPatientEvent(db, req);
    case 'surgStop': return surgStop(db, req);
    case 'settleDone': req._role = role; return runOncePerSendId(db, req.sendId, () => settleDone(db, req), 'settleDone');
    case 'payAdd': return addPaymentOncePerSend(db, req, () => addPayment(db, req));
    case 'paySet': return setLinkedPaymentStatus(db, req, role);
    case 'prosSet': return prosSet(db, req);
    case 'prosMap': return prosMap(db, req);
    case 'prosAct': return req.sendId ? runOncePerSendId(db, req.sendId, () => prosAct(db, req), 'prosAct') : prosAct(db, req); /* audit2 #32: a retried «ادامه درمان» */
    case 'fileAdd': return runOncePerSendId(db, req.sendId, () => fileAdd(db, req), 'fileAdd');
    case 'fileGet': return fileGet(db, req);
    case 'fileDel': return fileDel(db, req);
    case 'userList': return userList(db);
    case 'userSave': return userSave(db, req);
    case 'auditList': return auditList(db, req);
    case 'prosList': { const r = await prosList(db); if (role === 'manager') r.items.forEach(x => { x.phone = ''; x.nid = ''; }); return r; }
    case 'labNew': return runOncePerSendId(db, req.sendId, () => createClinicLabOrder(db, req), 'labNew');
    case 'labSet': { const r5 = await updateLabOrderStatus(db, req, role); if (r5 && r5.ok && req.st === 'ready') { try { await createAutomaticLabLedgerRows(db, req.lid); } catch (e) { } } return r5; }
    case 'lab4New': return runOncePerSendId(db, req.sendId || req.lid, () => createOrderByLab(db, req), 'lab4New');
    case 'lab4Pats': return searchPatientsForLab(db, req);
    case 'lab4Find': return searchLabOrders(db, req);
    case 'lab5': return LAB_SEND_ONCE_OPS[String(req.op || '')] ? runOncePerSendId(db, req.sendId, () => runLabCartableOp(db, req, role), 'lab5:' + req.op) : runLabCartableOp(db, req, role);
    case 'labList': { try { await initScrewResinProcess(db); } catch (e) { } if (role === 'lab') { try { await initLabLedgerTables(db); } catch (e) { } } const r = await listLabOrders(db, req.ver, role); if (role === 'lab' && r.ok) { r.me = await getLabActor(db, req); r.dv = (await kvGet(db, 'l2ver')) || '0'; } return r; }
    case 'prosRef': return prosRef(db, req, role);
    case 'apptRef': return apptRef(db, req, role);
    case 'sendDoc': return sendDoc(db, req, role);
    case 'prosSess': { const r = await runOncePerSendId(db, req.sendId || req.lid, async () => (await prosDup(db, req)) || prosSess(db, req), 'prosSess'); if (r && r.ok && !r.dup1) { await rebuildAutoInvoice(db, String(req.id || ''), tehranDay(), req.by); await settlePostedDiscount(db, String(req.id || ''), req.by, req._role || ''); } return r; }
    case 'labStart': return startLabOrderWithDefaultWork(db, req);
    case 'labStep': return runLabStepOp(db, req);
    case 'labOrder': return getLabOrder(db, req, role);
    case 'labFile': return runLabFileOp(db, req, role);
    case 'labDefs': try { await initScrewResinProcess(db); } catch (e) { } return runLabDefinitionsOp(db, req, role);
    case 'labRet': return listLabReturns(db, req);
    case 'apptSave': return runOncePerSendId(db, req.sendId, () => apptSave(db, req), 'apptSave');
    case 'apptSet': if (role === 'surgery') { const ap = await db.prepare('SELECT kind FROM appts WHERE id=?').bind(String(req.aid || '')).first(); if (!ap || (!req.sms && (ap.kind === 'visit' || ap.kind === 'other' || !['done', 'noshow', 'set'].includes(req.st) || (req.doc !== undefined && req.st !== 'done')))) return { ok: false, error: 'این کار با ورود پزشک ممکن نیست.' }; } { const r3 = await apptSet(db, req); if (r3 && r3.ok !== false && ['done', 'noshow', 'cancel'].includes(req.st)) await clearProsthesisReferral(db, req.aid); return r3; }
    case 'discharge': return dischargePatient(db, req);
    case 'bookLost': { const r = await bookLost(db, req); if (r && r.ok !== false) { try { await addLostPatientPaymentTask(db, req.id); } catch (e) { } } return r; }
    case 'apptList': { const r = await apptList(db, req); if (role === 'manager') r.items.forEach(x => { x.phone = ''; }); return r; }
    case 'undecided': { const u = await checkUndecidedAllowed(db, req); if (u) return u; return runOncePerSendId(db, req.sendId, () => markPatientUndecided(db, req), 'undecided'); }
    case 'undecidedSet': { const r = await undecidedSet(db, req); if (r && r.ok !== false) { try { await addLostPatientPaymentTask(db, req.id); } catch (e) { } } return r; }
    case 'patLink': return updatePatientLink(db, req);
    case 'stats': { if (STATS_CACHE.r && Date.now() - STATS_CACHE.t < 60000) return STATS_CACHE.r; const r = await getManagerDashboard(db); STATS_CACHE.t = Date.now(); STATS_CACHE.r = r; return r; }
    case 'intakeNew': return intakeNew(db, req);
    case 'intakeDel': return intakeDel(db, req);
    case 'rxGet': return getPrescriptionTemplates(db);
    case 'rxSave': return savePrescriptionTemplates(db, req, role);
    case 'rxGive': return givePrescription(db, req);
    case 'winback': return listWinBackPatients(db);
    case 'wbSnooze': return snoozeWinBackPatient(db, req);
    case 'attMe': return getMyAttendance(db, req);
    case 'attMark': return recordAttendance(db, req);
    case 'attIps': return manageClinicNetworks(db, req);
    case 'attReport': return getAttendanceReport(db, req);
    case 'perf': return getStaffPerformance(db, req);
    case 'expAdd': return runOncePerSendId(db, req.sendId, () => addExpense(db, req, role), 'expAdd');
    case 'expDel': return deleteExpense(db, req, role);
    case 'cashDay': return cashDay(db, req);
    case 'cashClose': return cashClose(db, req, role);
    case 'm1Rep': return runFinanceReportOp(db, req, role);
    case 'accReport': return getAccountingReport(db, req, role);
    default: if (/^fin[A-Z]/.test(String(req.action))) return runFinanceAction(db, req, role); return { ok: false, error: 'عملیات ناشناخته' };
  }
}
