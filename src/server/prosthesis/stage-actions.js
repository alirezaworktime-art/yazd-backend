/* the prosthesis actions themselves (repair, failure, pause, resume, stop, test results) with undo */
// open prosthesis tasks to suspend (pause) or close (failure)
const listOpenProsthesisTasks = (db, plan) => db.prepare(`SELECT id, kind, info FROM tasks WHERE plan=? AND done=0 AND (kind IN ('impr','uncover','labready','repair') OR (kind='reno' AND info IN ('impr','tryin','rabt','deliv','rscr','rpr','rmv','uncover')))`).bind(plan).all();
const listFutureProsthesisAppointments = (db, plan) => db.prepare(`SELECT id FROM appts WHERE plan=? AND st='set' AND day>=? AND kind IN ('impr','tryin','rabt','deliv','rscr','rpr','uncover','rmv')`).bind(plan, tehranDay()).all();
const prepareTodayAppointmentsDone = (db, plan) => db.prepare(`UPDATE appts SET st='done' WHERE plan=? AND st='set' AND day=? AND kind IN ('impr','tryin','rabt','deliv','rscr','rpr')`).bind(plan, tehranDay());
/* the prosthesis operations themselves: work type, test result, pause, failure, repair … */
async function saveProsAction(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const pr = parseJsonOr(o.pros, null); if (!pr || !pr.stage) return { ok: false, error: 'مرحله‌ی پروتز این بیمار هنوز شروع نشده است.' };
  pr.log = pr.log || []; pr.type = getProsthesisType(pr);
  const op = String(req.op || ''), by = trimToLength(req.by, 60), now = nowIso(), td = tehranDay(), t = pr.type, st = pr.stage, note = trimToLength(req.note, 300);
  const ops = [], L = (k, n, x) => { pr.log.push(Object.assign({ k, at: now, by, note: n || '' }, x || {})); pr.log = pr.log.slice(-80); };
  const go = (ns, n, x) => { const pv = pr.stage; pr.stage = ns; pr.at = now; delete pr.wait; syncToothStages(pr, pv); L(ns, n, x); };
  const openLab = async () => db.prepare(`SELECT * FROM labs WHERE plan=? AND st NOT IN ('done','cancel') ORDER BY created DESC LIMIT 1`).bind(o.id).first();
  const labUpd = (l, st2, d, lnote) => { const lg = parseJsonOr(l.log, []); lg.push({ st: st2, at: now, by, note: lnote, lab: 0 }); ops.push(db.prepare('UPDATE labs SET st=?, data=?, upd=?, log=? WHERE id=?').bind(st2, JSON.stringify(d), now, JSON.stringify(lg.slice(-80)), l.id), bumpLabVersion(db)); };
  const before = ['done', 'fail', 'pause'];
  let evt = null;
  if (op === 'type') {
    const nt = PROSTHESIS_TYPES.includes(req.type) ? req.type : ''; if (!nt) return { ok: false, error: 'نوع کار نامعتبر است.' };
    if (nt === t) return { ok: true, pros: pr };
    pr.type = nt; const P = getProsthesisPath(nt);
    if (!before.includes(st) && !P.includes(st)) { const M = { tmpd: 'heal', tmpx: 'heal', jig: 'lab', bite: 'lab', rabt: 'tryin', frame: 'tryin' }; go(M[st] || 'heal', 'نوع کار: ' + PROSTHESIS_TYPE_LABELS[nt] + ' (مرحله‌ی ' + getProsthesisStageLabel(st) + ' در این مسیر نیست)'); }
    else L(st, 'نوع کار: ' + PROSTHESIS_TYPE_LABELS[nt]);
    if (st === 'pause' && pr.prev && !P.includes(pr.prev)) pr.prev = 'heal';
    evt = ['نوع کار پروتز: ' + PROSTHESIS_TYPE_LABELS[nt], 'قبلاً: ' + PROSTHESIS_TYPE_LABELS[t]];
  } else if (op === 'impr') {
    const m = Object.prototype.hasOwnProperty.call(IMPRESSION_METHOD_LABELS, req.meth) ? req.meth : '';
    const imp = { meth: m, shade: trimToLength(req.shade, 20), abut: trimToLength(req.abut, 40), ret: ['پیچی', 'سمانی'].includes(req.ret) ? req.ret : '', at: now, by };
    if (!imp.meth && !imp.shade && !imp.abut && !imp.ret) return { ok: false, error: 'روش قالب‌گیری، رنگ یا نوع اباتمنت را مشخص کنید.' };
    pr.imp = imp;
    const l = await openLab(); if (l && l.st === 'new') { const d = parseJsonOr(l.data, {}) || {}; d.meth = imp.meth || d.meth || ''; if (imp.shade) d.shade = imp.shade; if (imp.abut) d.abut = imp.abut; if (imp.ret) d.ret = imp.ret; ops.push(db.prepare('UPDATE labs SET data=?, upd=? WHERE id=?').bind(JSON.stringify(d), now, l.id), bumpLabVersion(db)); }
    const det = [imp.meth ? IMPRESSION_METHOD_LABELS[imp.meth] : '', imp.shade ? 'رنگ ' + imp.shade : '', imp.abut ? 'اباتمنت ' + imp.abut : '', imp.ret].filter(Boolean).join(' · ');
    L(st, 'جزئیات قالب‌گیری: ' + det); evt = ['جزئیات قالب‌گیری ثبت شد', det];
  } else if (op === 'ok' || op === 'skip') {
    const P = getProsthesisPath(t);
    if (op === 'ok' && !(PROSTHESIS_TEST_STAGES.includes(st) && P.includes(st))) return { ok: false, error: 'در این مرحله «تأیید» معنا ندارد.' };
    if (op === 'skip' && !(OPTIONAL_PROSTHESIS_STAGES[t] || []).includes(st)) return { ok: false, error: 'این مرحله را نمی‌شود رد کرد.' };
    const n = getNextProsthesisStage(t, st);
    if (n.st === 'lab') {
      const l = await openLab();
      if (l) { const d = parseJsonOr(l.data, {}) || {}; d.for = n.for; delete d.redo; delete d.redoFor; labUpd(l, 'new', d, 'مرحله‌ی بعد: ساخت برای ' + getProsthesisStageLabel(n.for) + (note ? ' — ' + note : '')); }
      pr.after = n.for;
    } else delete pr.after;
    go(n.st, (op === 'ok' ? getProsthesisStageLabel(st) + ' تأیید شد' : 'رد شدن از مرحله‌ی ' + getProsthesisStageLabel(st)) + (note ? ' — ' + note : ''), op === 'skip' ? { skip: st } : { okd: st });
    if (op === 'ok') ops.push(prepareTodayAppointmentsDone(db, o.id));
    ops.push(closeTasks(db, o.id, ['labready'], 'مرحله‌ی بعد ثبت شد'));
    evt = [op === 'ok' ? 'پروتز: ' + getProsthesisStageLabel(st) + ' تأیید شد' : 'پروتز: رد شدن از مرحله‌ی ' + getProsthesisStageLabel(st), 'مرحله‌ی بعد: ' + getProsthesisStageLabel(n.st) + (n.st === 'lab' ? ' (ساخت ' + getProsthesisStageLabel(n.for) + ')' : '') + (note ? ' · ' + note : '')];
  } else if (op === 'redo') {
    if (!PROSTHESIS_TEST_STAGES.includes(st)) return { ok: false, error: '«اصلاح» فقط در مرحله‌های تست ممکن است.' };
    if (!note) return { ok: false, error: 'بنویسید چه اصلاحی لازم است.' };
    pr.redo = pr.redo || {}; const n = (Number(pr.redo[st]) || 0) + 1; pr.redo[st] = n; pr.after = st;
    const l = await openLab();
    if (l) { const d = parseJsonOr(l.data, {}) || {}; d.redo = n; d.redoFor = st; d.for = d.for === 'abut' ? 'abut' : st; d.redoNote = note; labUpd(l, 'redo', d, 'اصلاح ' + toPersianDigits(n) + ' (' + getProsthesisStageLabel(st) + '): ' + note); }
    go('lab', 'اصلاح ' + getProsthesisStageLabel(st) + ' (بار ' + toPersianDigits(n) + '): ' + note, { redo: n, of: st }); ops.push(prepareTodayAppointmentsDone(db, o.id), closeTasks(db, o.id, ['labready'], 'اصلاح؛ برگشت به لابراتوار'));
    evt = ['پروتز: اصلاح ' + getProsthesisStageLabel(st) + ' (بار ' + toPersianDigits(n) + ')', note + (l ? '' : ' · سفارش باز لابراتوار نیست؛ سفارش تازه ثبت کنید')];
  } else if (op === 'fail') {
    if (st === 'done' || st === 'fail') return { ok: false, error: st === 'fail' ? 'شکست ایمپلنت قبلاً ثبت شده است.' : 'بعد از تحویل، مشکل را با «ثبت مشکل بعد از تحویل» ثبت کنید.' };
    const sg = parseJsonOr(o.surg, null) || {}, all = new Set(); (sg.sessions || []).forEach(s => Object.keys(s.imp || {}).forEach(k => all.add(k)));
    const teeth = (Array.isArray(req.teeth) ? req.teeth : []).slice(0, 32).map(v => trimToLength(v, 4)).filter(v => all.has(v));
    if (!teeth.length && all.size) return { ok: false, error: 'ایمپلنت(های) شکست‌خورده را انتخاب کنید.' };
    const prev = st === 'pause' ? (pr.prev || 'heal') : st;
    if (st === 'pause') { ops.push(closeTasks(db, o.id, ['pcall'], 'شکست ایمپلنت')); delete pr.pause; }
    const tk = await listOpenProsthesisTasks(db, o.id); tk.results.forEach(x => ops.push(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note='شکست ایمپلنت' WHERE id=?`).bind(now, x.id))); ops.push(preparePastAutomaticAppointmentsCancel(db, o.id, tk.results.map(x => x.id)));
    const fa = await listFutureProsthesisAppointments(db, o.id); fa.results.forEach(x => ops.push(db.prepare(`UPDATE appts SET st='cancel' WHERE id=?`).bind(x.id)));
    const ol = await db.prepare(`SELECT * FROM labs WHERE plan=? AND st NOT IN ('done','cancel')`).bind(o.id).all(); ol.results.forEach(l => labUpd(l, 'cancel', parseJsonOr(l.data, {}) || {}, 'شکست ایمپلنت؛ سفارش لغو شد'));
    pr.fail = { at: now, by, teeth, note, prev }; pr.prev = prev; delete pr.after;
    ops.push(taskIns(db, o, 'pfail', td, teeth.join(',')));
    go('fail', 'شکست ایمپلنت' + (teeth.length ? ' — دندان ' + teeth.join('، ') : '') + (note ? ' — ' + note : ''));
    evt = ['شکست ایمپلنت ثبت شد', [teeth.length ? 'دندان ' + teeth.join('، ') : '', note, 'ایمپلنت شکست‌خورده به انبار برنمی‌گردد', 'تسویه‌ی مالی خودکار نیست؛ تصمیم با مدیر'].filter(Boolean).join(' · ')];
  } else if (op === 'reimp') {
    if (st !== 'fail') return { ok: false, error: 'شکست ایمپلنت برای این بیمار ثبت نشده است.' };
    pr.fail = pr.fail || {}; if (!pr.fail.removed) pr.fail.removed = now;
    ops.push(...await buildRemovalTaskUpdateOps(db, o.id, pr, pr.fail.teeth || [], note || 'ایمپلنت برداشته شد')); /* another failed implant not removed yet keeps its task */
    if (!(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(o.id).first())) ops.push(taskIns(db, o, 'book', td, 'reimp'));
    L('fail', 'ایمپلنت برداشته شد؛ نوبت کاشت دوباره' + (note ? ' — ' + note : ''));
    evt = ['ایمپلنت برداشته شد؛ نوبت کاشت دوباره', note];
  } else if (op === 'pause') {
    if (before.includes(st)) return { ok: false, error: st === 'pause' ? 'درمان پروتز همین حالا متوقف است.' : 'در این وضعیت توقف معنا ندارد.' };
    const until = isDay(req.until) ? req.until : addDays(30);
    if (until <= td) return { ok: false, error: 'تاریخ تماس دوباره باید بعد از امروز باشد.' };
    const tk = await listOpenProsthesisTasks(db, o.id), fa = await listFutureProsthesisAppointments(db, o.id);
    tk.results.forEach(x => ops.push(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note='توقف درمان پروتز' WHERE id=?`).bind(now, x.id))); ops.push(preparePastAutomaticAppointmentsCancel(db, o.id, tk.results.map(x => x.id)));
    fa.results.forEach(x => ops.push(db.prepare(`UPDATE appts SET st='cancel' WHERE id=?`).bind(x.id)));
    pr.prev = st; pr.pause = { at: now, by, until, note, tids: tk.results.map(x => x.id), ca: fa.results.map(x => x.id) };
    ops.push(taskIns(db, o, 'pcall', until, st));
    go('pause', 'توقف به خواست بیمار؛ تماس دوباره ' + formatJalaliDate(until) + (note ? ' — ' + note : ''));
    evt = ['توقف درمان پروتز به خواست بیمار', ['از مرحله‌ی ' + getProsthesisStageLabel(st), 'تماس دوباره ' + formatJalaliDate(until), note].filter(Boolean).join(' · ')];
  } else if (op === 'resume' || op === 'stop') {
    if (st !== 'pause') return { ok: false, error: 'درمان پروتز این بیمار متوقف نیست.' };
    const ps = pr.pause || {};
    if (op === 'stop') {
      if (ps.stop) return { ok: true, pros: pr };
      ps.stop = now; ps.stopBy = by; pr.pause = ps; ops.push(closeTasks(db, o.id, ['pcall'], 'ادامه نمی‌دهد'));
      L('pause', 'بیمار درمان پروتز را ادامه نمی‌دهد؛ به «بازگشت بیماران» رفت' + (note ? ' — ' + note : ''));
      evt = ['بیمار درمان پروتز را ادامه نمی‌دهد', 'به فهرست بازگشت بیماران رفت' + (note ? ' · ' + note : '')];
    } else {
      const ns = pr.prev && getProsthesisPath(t).includes(pr.prev) ? pr.prev : 'heal';
      (ps.tids || []).slice(0, 40).forEach(id => ops.push(db.prepare(`UPDATE tasks SET done=0, doneAt='', note='' WHERE id=? AND plan=? AND note='توقف درمان پروتز'`).bind(String(id), o.id)));
      (ps.ca || []).slice(0, 40).forEach(id => ops.push(db.prepare(`UPDATE appts SET st='set' WHERE id=? AND plan=? AND st='cancel' AND day>=?`).bind(String(id), o.id, td)));
      ops.push(closeTasks(db, o.id, ['pcall'], 'ادامه می‌دهد'));
      pr.pauses = (pr.pauses || []).concat([{ at: ps.at, until: ps.until, end: now, stop: ps.stop || '' }]).slice(-10); delete pr.pause; delete pr.prev;
      go(ns, 'ادامه‌ی درمان بعد از توقف' + (note ? ' — ' + note : ''));
      evt = ['ادامه‌ی درمان پروتز بعد از توقف', 'برگشت به مرحله‌ی ' + getProsthesisStageLabel(ns)];
    }
  } else if (op === 'repair') {
    if (st !== 'done') return { ok: false, error: 'مشکل بعد از تحویل فقط برای پروتز تحویل‌شده ثبت می‌شود.' };
    if (pr.repair) return { ok: false, error: 'یک مشکل باز برای این بیمار ثبت شده است.' };
    const k = Object.prototype.hasOwnProperty.call(REPAIR_REASON_LABELS, req.kind) ? req.kind : ''; if (!k) return { ok: false, error: 'نوع مشکل را انتخاب کنید.' };
    if (k === 'other' && !note) return { ok: false, error: 'مشکل را توضیح دهید.' };
    pr.repair = { at: now, by, kind: k, note }; delete pr.wait;
    ops.push(taskIns(db, o, 'repair', td, k));
    L('repair', REPAIR_REASON_LABELS[k] + (note ? ' — ' + note : ''));
    evt = ['مشکل بعد از تحویل: ' + REPAIR_REASON_LABELS[k], note];
  } else if (op === 'rfix' || op === 'rlab') {
    if (!pr.repair || st !== 'done') return { ok: false, error: 'مشکل باز بعد از تحویل برای این بیمار نیست.' };
    ops.push(closeTasks(db, o.id, ['repair'], op === 'rfix' ? 'حل شد' : 'سفارش دوباره‌ی لابراتوار'), db.prepare(`UPDATE tasks SET done=1, doneAt=?, note='مشکل بعد از تحویل بررسی شد' WHERE plan=? AND kind='reno' AND info='rpr' AND done=0`).bind(now, o.id), prepareTodayAppointmentsDone(db, o.id));
    const V = await buildAppointmentClosingOps(db, o.id, ['rpr']), vt = V.txt ? ' · ' + V.txt : ''; ops.push(...V.ops);
    if (op === 'rfix') {
      pr.repairs = (pr.repairs || []).concat([Object.assign({}, pr.repair, { end: now, res: 'fixed' })]).slice(-10); delete pr.repair; delete pr.wait;
      L('done', 'مشکل بعد از تحویل حل شد' + (note ? ' — ' + note : '') + vt); evt = ['مشکل بعد از تحویل حل شد', [note, V.txt].filter(Boolean).join(' · ')];
    } else {
      pr.repair.lab = now; pr.after = 'deliv';
      go('lab', 'سفارش دوباره‌ی لابراتوار (ترمیم بعد از تحویل)' + (note ? ' — ' + note : '') + vt); evt = ['سفارش دوباره‌ی لابراتوار برای ترمیم بعد از تحویل', [note, V.txt].filter(Boolean).join(' · ')];
    }
  } else return { ok: false, error: 'عملیات نامعتبر' };
  ops.unshift(db.prepare('UPDATE plans SET pros=?, updatedAt=? WHERE id=?').bind(JSON.stringify(pr), now, o.id)); ops.push(bumpQueueVersion(db));
  await db.batch(ops);
  return { ok: true, pros: pr, evt };
}
/* the tested piece the lab sent («ready») is taken over when the test is approved, so the next step gets its own order */
async function takeOverTestedWork(db, req, op) {
  const o = await getRow(db, req.id), pr = o ? parseJsonOr(o.pros, null) : null;
  if (pr && pr.stage && PROSTHESIS_TEST_STAGES.includes(pr.stage)) {
    const t = getProsthesisType(pr), valid = op === 'ok' ? getProsthesisPath(t).includes(pr.stage) : (OPTIONAL_PROSTHESIS_STAGES[t] || []).includes(pr.stage), n = valid ? getNextProsthesisStage(t, pr.stage) : null;
    if (n && n.st === 'lab') {
      const rd = (await db.prepare(`SELECT id, log FROM labs WHERE plan=? AND st='ready'`).bind(o.id).all()).results, now = nowIso();
      const ops = rd.map(l => { const lg = parseJsonOr(l.log, []) || []; lg.push({ st: 'done', at: now, by: trimToLength(req.by, 60), note: 'تست تأیید شد؛ کار تحویل کلینیک شد', lab: 0 }); return db.prepare(`UPDATE labs SET st='done', upd=?, log=? WHERE id=? AND st='ready'`).bind(now, JSON.stringify(lg.slice(-80)), l.id); });
      if (ops.length) { ops.push(bumpLabVersion(db)); await db.batch(ops); }
    }
  }
}
async function runProsthesisAction(db, req) {
  const op = String(req.op || '');
  if (op === 'ok' || op === 'skip') await takeOverTestedWork(db, req, op);
  return saveProsAction(db, req);
}
async function runProsthesisActionWithUndo(db, req) {
  const before = await snapshotPatientState(db, String(req.id || ''));
  const out = await runCheckedProsthesisAction(db, req);
  if (out && out.ok && out.evt) { const after = await snapshotPatientState(db, String(req.id || '')); out._undo = Object.assign(diffPatientSnapshots(before, after), { plan: String(req.id || '') }); }
  return out;
}
