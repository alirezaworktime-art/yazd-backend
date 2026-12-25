/* a done appointment moves the prosthesis stage; the list of patients waiting for the doctor's decision */
// appointment «انجام شد» → prosthesis: impression/delivery/uncover advance; tests and repair visits wait for the doctor's decision
async function moveStageAfterVisit(db, a, aid, doc) {
  const o = await getRow(db, a.plan);
  /* no healing was closed in this visit: while its bases still wait (uncoverRest) nothing moves; when they were all closed before, it goes on with them */
  if (o && a.kind === 'uncover' && !(Array.isArray(a.unc) && a.unc.length)) { const v = await visitWithoutClosing(db, o, a); if (!v.goes) return; if (v.named.length) a = Object.assign({}, a, { unc: v.named }); }
  const pr = o ? parseJsonOr(o.pros, null) : null;
  if (!o || !pr || !pr.stage) { if (o && a.kind === 'uncover' && o.queue === 'surgpart') await holdImpressionAfterUncover(db, o, a, aid, doc || a.doc || 'ثبت نوبت'); return; }
  const t = getProsthesisType(pr), st = pr.stage, by = doc || a.doc || 'ثبت نوبت';
  if (a.kind === 'rmv') { if (st === 'fail') await runCheckedProsthesisAction(db, { id: a.plan, op: 'reimp', teeth: await loadRemovalVisitTeeth(db, a.task), by, note: 'نوبت برداشتن ایمپلنت انجام شد' }); return; }
  if ((PROSTHESIS_TEST_STAGES.includes(st) || (st === 'done' && pr.repair && !pr.repair.lab)) && PROSTHESIS_VISIT_KINDS.includes(a.kind)) {
    pr.wait = { aid: String(aid || ''), day: tehranDay(), kind: a.kind };
    await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bumpQueueVersion(db)]); return;
  }
  if (['done', 'fail', 'pause'].includes(st)) return;
  let ns = '', note = '';
  if (a.kind === 'uncover' && (st === 'heal' || st === 'tmpd')) { ns = 'impr'; note = 'آنکاوری انجام شد؛ نوبت قالب‌گیری'; }
  else if (a.kind === 'impr' && ['heal', 'tmpd', 'impr'].includes(st)) { const n = getNextProsthesisStage(t, 'impr'); ns = n.st; note = n.st === 'lab' ? 'قالب گرفته شد؛ منتظر سفارش لابراتوار' : 'قالب گرفته شد؛ مرحله‌ی بعد: ' + getProsthesisStageLabel(n.st); }
  else if (a.kind === 'deliv' && st === 'tmpx') { ns = 'heal'; note = 'موقت فوری تحویل شد؛ دوره‌ی جوش خوردن ایمپلنت'; }
  else if (a.kind === 'deliv' && !['tmpd', 'heal'].includes(st)) { if (!(await recordPartialDelivery(db, o, pr, null, by, 'نوبت تحویل انجام شد'))) { ns = 'done'; note = 'پروتز تحویل شد'; } }
  if (ns) { try { await prosSet(db, { id: a.plan, stage: ns, by, note, _auto: 1 }); } catch (e) { } }
  /* the uncovered teeth go to an impression: an open one that names them (or names none) is theirs; beside one of other teeth, or once the prosthesis of
     the other teeth went on, they get their own */
  let U = [], own = ns === 'impr';
  if (a.kind === 'uncover') { const tk = a.task ? await db.prepare('SELECT info FROM tasks WHERE id=?').bind(a.task).first() : null, isT = k => /^[UL][RL][1-8]$/.test(k);
    U = Array.isArray(a.unc) && a.unc.length ? a.unc.map(String).filter(isT) : teethOf(tk && tk.info).filter(isT);
    const P = getProsthesisPath(t), past = k => P.indexOf((pr.ts || {})[k]) > P.indexOf('impr'); if (st !== 'impr') U = U.filter(k => !past(k)); if (!own && U.length && st !== 'tmpx') own = true; }
  const IM = own ? (await db.prepare(`SELECT info FROM tasks WHERE plan=? AND kind='impr' AND done=0`).bind(a.plan).all()).results.map(x => teethOf(x.info).filter(k => /^[UL][RL][1-8]$/.test(k))) : [];
  if (IM.some(x => !x.length)) own = false; else if (U.length) U = U.filter(k => !IM.some(x => x.includes(k)));
  if (own && (U.length || !IM.length)) { const info = IM.length || ns !== 'impr' ? U.join(',') : 'بعد از آنکاوری';
    let due = addDays(14); if (new Date(due + 'T12:00:00Z').getUTCDay() === 5) due = addDays(15); const tid = uuid(), now = nowIso();
    await db.batch([db.prepare('INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,\'\',\'\',\'\',?,?)').bind(tid, a.plan, a.name, a.phone || '', 'impr', due, now, info),
      db.prepare('INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,task) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(uuid(), a.plan, a.name, a.phone || '', due, '', 30, 'impr', a.doc || '', 'قالب‌گیری (بعد از آنکاوری)', 'set', '', now, 'خودکار', tid)]);
  }
}
/* handleCompletedAppointment: a visit marked done. A delivery visit of a lab-made temporary moves the case to «ترمیم و جوش خوردن» and closes the temporary order. */
async function handleCompletedAppointment(db, a, aid, doc) {
  const o = a && a.plan ? await getRow(db, a.plan) : null, pr = o ? parseJsonOr(o.pros, null) : null, st0 = pr && pr.stage;
  await moveStageAfterVisit(db, a, aid, doc);
  if (a && a.kind === 'deliv' && TEMPORARY_PROSTHESIS_STAGES.includes(st0)) {
    if (st0 === 'tmpd') { try { await prosSet(db, { id: a.plan, stage: 'heal', by: doc || a.doc || 'ثبت نوبت', note: 'پروتز موقت تحویل شد؛ دوره‌ی جوش خوردن ایمپلنت', _auto: 1 }); } catch (e) { } }
    await closeTemporaryLabOrders(db, a.plan, doc || a.doc || '');
  }
}
// surgery: a test / repair visit was done; the doctor must choose «تأیید / اصلاح» or «حل شد / سفارش دوباره»
async function listUndecidedProsthesisPatients(db, td) {
  const pl = (await db.prepare(`SELECT id, name, pros FROM plans WHERE pros IS NOT NULL AND json_valid(pros) AND (json_extract(pros,'$.wait') IS NOT NULL)=1 AND COALESCE(queue,'') NOT IN ('lost') /* perf2 */`).all()).results;
  if (!pl.length) return [];
  const ids = pl.map(o => o.id), q = ids.map(() => '?').join(',');
  const tdy = new Set((await db.prepare(`SELECT DISTINCT plan FROM appts WHERE st='set' AND day=? AND plan IN (${q})`).bind(td, ...ids).all()).results.map(x => x.plan));
  return pl.filter(o => !tdy.has(o.id)).map(o => { const pr = parseJsonOr(o.pros, {}) || {}; return { id: o.id, name: o.name, stage: pr.stage, type: getProsthesisType(pr), repair: pr.repair ? pr.repair.kind : '', day: (pr.wait || {}).day || '', redo: pr.redo && pr.redo[pr.stage] || 0 }; });
}
