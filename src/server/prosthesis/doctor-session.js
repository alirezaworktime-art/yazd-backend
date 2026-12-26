/* a prosthesis session by the prosthesis doctor: recording it, repeats, the lab order and the next stage */
/* prosthesis session by the prosthesis doctor (read-only file + work of this session + lab order). The works are the step types (PROSTHESIS_STEP_LABELS) plus «سایر»: a note-only session, no accounting line */
const PROSTHESIS_SESSION_WORKS = { impr: 'قالب‌گیری ایمپلنت', rscr: 'امتحان رزین پیچ‌شونده', rabt: 'امتحان رزین اباتمنت', deliv: 'تحویل روکش', other: 'سایر', crimpr: 'قالب‌گیری روکش دندانی', cem: 'چسب مجدد', fix: 'اصلاح روکش', ng: 'قالب‌گیری نایت‌گارد', essix: 'قالب‌گیری Essix', pmma: 'قالب‌گیری PMMA', sgd: 'قالب‌گیری سرجیکال گاید', pmmail: 'قالب‌گیری PMMA ایمدیت لود', deliv2: 'تحویل مجدد روکش نهایی' };
/* audit2 money R3 (#4) + R2-B (round 2): «ادامه درمان» marks its session request with dk (an opt-in: a page that can ask the doctor). The server keys
   the session itself: patient + Tehran day + work + type + teeth (pt) + result — not the free-text note, not the assistant, not who saved it. A session
   whose key this patient already holds today is not recorded again (another device or login, a form filled in again): prosDup answers dup1 at the
   route, before anything is saved; the page then asks the doctor, and only an explicit yes sends force:true, which records a second session. The
   «کار امروز» sheet marks its sessions the same way (every step type, the second delivery of the final crown too), so a session saved again from the
   sheet — and its invoice lines, its doctor's share and its typed amount — is not recorded twice without that yes.
   Every request is keyed and every session keeps its key, marked or not. A repeat sent without dk comes from a page that cannot ask (a page opened
   before the sheet learned to): it is not recorded, and the answer asks for the page to be refreshed — answering «already recorded» there would
   pass for a saved second session. */
const getProsthesisSessionMarker = req => { const k = req && typeof req.dk === 'string' ? req.dk.trim() : ''; return /^m61\|\d{4}-\d{2}-\d{2}\|[0-9a-z]{4,40}$/.test(k) ? k : ''; };
/* audit2 money R3-B (round 3): the teeth of the key are only the worked teeth the doctor picked: dkt (the page's list; empty = none picked), else the
   'a' teeth of pt (an older page). Never the pontic teeth of the plan nor the live-teeth fallback of pt: a failure → pontic recorded the same visit
   (another device) changes those, and the same session would then pass as new. A step without teeth (re-cement, night guard …) has none: an older page sends
   the whole tooth map of the case with it, which nobody picked. */
const prosKey = (req, td) => { const pt = req && req.pt && typeof req.pt === 'object' && !Array.isArray(req.pt) ? req.pt : {};
  const kt = Array.isArray(req.dkt) ? req.dkt.map(k => trimToLength(String(k), 8)) : req.work === 'deliv2' || PROSTHESIS_STEPS_WITH_TEETH[req.work] ? Object.keys(pt).filter(k => pt[k] === 'a').map(k => trimToLength(k, 8)) : [];
  const t = Array.from(new Set(kt)).filter(Boolean).sort().join(',');
  return 'm61|' + td + '|' + (req.work || '') + '|' + (req.ty === 'impr' ? 'impr' : '') + '|' + (req.result === 'redo' ? 'redo' : req.result === 'ok' ? 'ok' : '') + '|' + t.slice(0, 600); };
/* the file keeps its last 60 sessions; a session whose amount is owed in the file (sessionAmountOwedInFile) is never dropped, so the debt stays */
const keepRecentSessions = S => S.length <= 60 ? S : S.filter((s, i) => i >= S.length - 60 || sessionAmountOwedInFile(s) > 0);
/* the key of a session the file holds: its own, or — a session recorded without one (an earlier version of the sheet) — the same key built from
   what the session keeps: its day, work, result and abutment teeth */
const storedSessionKey = s => typeof s.dk === 'string' && s.dk ? s.dk : prosKey({ work: s.work, ty: s.ty, result: s.res, pt: s.pt }, s.day || (s.at ? tehranDay(s.at) : ''));
const REPEATED_SESSION_OLDER_PAGE_ERROR = 'این جلسه امروز برای این بیمار ثبت شده است و دوباره ثبت نشد. اگر جلسه‌ی دوم است، صفحه را تازه کنید و دوباره ثبت کنید.';
async function prosDup(db, req) { const td = tehranDay(), k = req._pk = prosKey(req, td); /* the key of the request as it came (the steps after may change req) */
  if (req.force === true) return null; const o = await getRow(db, String(req.id || '')); if (!o) return null; const pr = parseJsonOr(o.pros, null) || {};
  const s = (Array.isArray(pr.sess) ? pr.sess : []).find(x => x && storedSessionKey(x) === k /* the key holds the day */); if (!s) return null;
  if (!getProsthesisSessionMarker(req)) return { ok: false, error: REPEATED_SESSION_OLDER_PAGE_ERROR };
  return { ok: true, dup: true, dup1: 1, lid: s.lid || '', msg: '', stage: pr.stage, ts: pr.ts || null }; }
/* records the session: the impression, test or delivery moves the stage, a lab order is placed or joins the returned one, the visit of today is done */
async function recordSession(db, req) {
  let o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  let pr = parseJsonOr(o.pros, null); if (!pr || !pr.stage) return { ok: false, error: 'مرحله‌ی پروتز این بیمار هنوز شروع نشده است.' };
  const work = Object.prototype.hasOwnProperty.call(PROSTHESIS_SESSION_WORKS, req.work) ? req.work : ''; if (!work) return { ok: false, error: 'کار این جلسه را انتخاب کنید.' };
  const note = trimToLength(req.note, 1000), by = trimToLength(req.by, 60) || 'پزشک', res = req.result === 'redo' ? 'redo' : req.result === 'ok' ? 'ok' : '', td = tehranDay();
  if ((work === 'rscr' || work === 'rabt') && !res) return { ok: false, error: 'نتیجه‌ی امتحان را بزنید: تأیید یا اصلاح.' };
  if ((work === 'other' || res === 'redo') && !note) return { ok: false, error: work === 'other' ? 'بنویسید در این جلسه چه کاری انجام شد.' : 'بنویسید چه اصلاحی لازم است.' };
  if (['pause', 'fail'].includes(pr.stage)) return { ok: false, error: pr.stage === 'pause' ? 'درمان پروتز متوقف است؛ اول «ادامه‌ی درمان» را بزنید.' : 'شکست ایمپلنت ثبت شده است.' };
  let a = null;
  if (req.aid) { a = await db.prepare(`SELECT id, task, kind FROM appts WHERE id=? AND plan=? AND day=? AND st='set' AND kind IN ('impr','tryin','rabt','deliv','rscr','rpr','pother','chkp','check')`).bind(String(req.aid), o.id, td).first(); }
  if (!a) a = await db.prepare(`SELECT id, task, kind FROM appts WHERE plan=? AND day=? AND st='set' AND kind IN ('impr','tryin','rabt','deliv','rscr','rpr','pother','chkp','check') ORDER BY time LIMIT 1`).bind(o.id, td).first();
  let lid = '', msg = '';
  if (work === 'impr') {
    const im = req.imp || {};
    if (im.meth || im.shade || im.abut || im.ret) { const r = await runCheckedProsthesisAction(db, { id: o.id, op: 'impr', meth: im.meth, shade: im.shade, abut: im.abut, ret: im.ret, by }); if (r && r.ok === false && !/مشخص کنید/.test(r.error || '')) return r; }
    if (req.order && typeof req.order === 'object') { const r = await createClinicLabOrder(db, { id: o.id, lid: trimToLength(req.lid, 60) || uuid(), order: Object.assign({}, req.order, { by }), due: req.due }); if (!r.ok) return r; lid = r.id; }
    else { o = await getRow(db, o.id); pr = parseJsonOr(o.pros, {}) || {}; if (['heal', 'tmpd', 'impr'].includes(pr.stage)) { const n = getNextProsthesisStage(getProsthesisType(pr), 'impr'); if (n && n.st) await prosSet(db, { id: o.id, stage: n.st, by, note: 'قالب گرفته شد؛ سفارش لابراتوار هنوز ثبت نشده' + (note ? ' — ' + note : ''), _auto: 1 }); } }
  } else if (work === 'rscr' || work === 'rabt') {
    if (PROSTHESIS_TEST_STAGES.includes(pr.stage)) { const r = await runCheckedProsthesisAction(db, { id: o.id, op: res, note, by }); if (r && r.ok === false) return r; }
    else msg = 'مرحله‌ی فعلی پروتز «تست» نیست؛ جلسه فقط در پرونده ثبت شد.';
  } else if (work === 'deliv') {
    if (pr.stage === 'tmpx') await prosSet(db, { id: o.id, stage: 'heal', by, note: 'موقت فوری تحویل شد؛ دوره‌ی جوش خوردن ایمپلنت' + (note ? ' — ' + note : '') });
    else if (!['done', 'tmpd', 'heal'].includes(pr.stage) && !(await recordPartialDelivery(db, o, pr, req.pt, by, note))) await prosSet(db, { id: o.id, stage: 'done', pt: req.pt, by, note: 'تحویل روکش' + (note ? ' — ' + note : '') }); /* audit2 #18: other live teeth still behind → only these teeth */
    else if (pr.stage === 'done') { /* a tooth implanted later is delivered in a case already «تحویل شد»: its visits and next-visit tasks are over too */
      const E = await buildProsthesisDeliveryClosingOps(db, o, pr, false, req.pt), T = Object.keys(pr.ts || {}).filter(k => pr.ts[k] !== 'done' && req.pt && req.pt[k] === 'a'); T.forEach(k => { pr.ts[k] = 'done'; });
      if (E.txt) pr.log = (pr.log || []).concat([{ k: 'done', at: nowIso(), by, note: E.txt }]).slice(-80);
      if (E.ops.length || T.length) await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), ...E.ops, bumpQueueVersion(db)]); }
  }
  /* h9b: a lab order (the work-order sheet) can go with every work of the session; with «اصلاح» it joins the reopened order */
  if (work !== 'impr' && req.order && typeof req.order === 'object') {
    const ro = res === 'redo' ? await db.prepare(`SELECT id, data FROM labs WHERE plan=? AND st='redo' ORDER BY created DESC LIMIT 1`).bind(o.id).first() : null;
    if (ro) { const d0 = parseJsonOr(ro.data, {}) || {}, d1 = cleanOrder(req.order); d0.redoSheet = d1.note; ['shade', 'mat', 'ret', 'type', 'sys'].forEach(k => { if (d1[k]) d0[k] = d1[k]; });
      await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(d0), ro.id).run(); lid = ro.id; }
    else { const r = await createClinicLabOrder(db, { id: o.id, lid: trimToLength(req.lid, 60) || uuid(), order: Object.assign({}, req.order, { by }), due: req.due }); if (!r.ok) return r; lid = r.id; }
  }
  const now = nowIso(), ops = [];
  if (a) { ops.push(db.prepare(`UPDATE appts SET st='done', doc=? WHERE id=? AND st IN ('set','done') /* the delivery may have closed it already */`).bind(by, a.id)); if (a.task) ops.push(db.prepare('UPDATE tasks SET done=1, doneAt=? WHERE id=?').bind(now, a.task)); }
  o = await getRow(db, o.id); pr = parseJsonOr(o.pros, {}) || {};
  const ses = { at: now, day: td, by, work, res, note, lid, aid: a ? a.id : '' }; if (typeof req._pk === 'string' && req._pk) ses.dk = req._pk; /* audit2 money R3 (#4), R2-B: the server's own session key */
  pr.sess = keepRecentSessions((Array.isArray(pr.sess) ? pr.sess : []).concat([ses])); pr.lastSess = ses;
  pr.log = (pr.log || []).concat([{ k: pr.stage, at: now, by, note: 'جلسه‌ی پروتز: ' + PROSTHESIS_SESSION_WORKS[work] + (res ? (res === 'ok' ? ' — تأیید' : ' — اصلاح') : '') + (note ? ' — ' + note : '') + (lid ? ' · سفارش لابراتوار ثبت شد' : '') }]).slice(-80);
  ops.push(db.prepare('UPDATE plans SET pros=?, pref=NULL WHERE id=?').bind(JSON.stringify(pr), o.id), bumpQueueVersion(db));
  await db.batch(ops);
  return { ok: true, lid, msg, stage: pr.stage, ts: pr.ts || null };
}
/* the order is checked before anything is saved; an impression on «ترمیم» / «موقت» moves to «قالب‌گیری» before the order; after a temporary delivery → heal */
async function saveSessionOnPath(db, req) {
  const o = await getRow(db, req.id), pr = o ? parseJsonOr(o.pros, null) : null;
  if (!o || !pr || !pr.stage || ['pause', 'fail'].includes(pr.stage)) return recordSession(db, req);
  const work = String(req.work || ''), ord = req.order && typeof req.order === 'object' ? req.order : null, by = trimToLength(req.by, 60) || 'پزشک';
  if (ord) {
    const joins = work !== 'impr' && req.result === 'redo' && await db.prepare(`SELECT id FROM labs WHERE plan=? AND st NOT IN ('done','cancel') LIMIT 1`).bind(o.id).first();
    if (!joins) { const e = checkProsthesisLabOrder(pr, ord, work === 'impr'); if (e) return { ok: false, error: e }; }
  }
  if (work === 'impr' && ['heal', 'tmpd'].includes(pr.stage) && !(ord && ord.for === 'tmp')) await prosSet(db, { id: o.id, stage: 'impr', by, note: 'قالب‌گیری در جلسه‌ی پروتز', _auto: 1 });
  const r = await recordSession(db, req);
  if (r && r.ok && work === 'deliv' && TEMPORARY_PROSTHESIS_STAGES.includes(pr.stage)) {
    if (pr.stage === 'tmpd') { await prosSet(db, { id: o.id, stage: 'heal', by, note: 'پروتز موقت تحویل شد؛ دوره‌ی جوش خوردن ایمپلنت', _auto: 1 }); r.stage = 'heal'; }
    await closeTemporaryLabOrders(db, o.id, by);
  }
  return r;
}
/* the mandatory fields of the order sheet, and its sheet fields stored with the order */
async function saveSessionWithSheet(db, req) {
  if (req && req.order && typeof req.order === 'object') { const e = checkWorkOrderFields(req.order); if (e) return { ok: false, error: e }; }
  const r = await saveSessionOnPath(db, req);
  if (r && r.ok && r.lid && req.order && typeof req.order === 'object') { try { await saveWorkOrderFields(db, r.lid, req.order); } catch (e) { } }
  return r;
}
/* a session of one of the listed step types: its teeth, «مجدد» (free), cement and amount are kept with the session for accounting */
async function saveTypedSession(db, req) {
  const ty = req.work;
  const x = { ty, pt: PROSTHESIS_STEPS_WITH_TEETH[ty] ? cleanToothRoles(req.pt) : {}, redo: !!PROSTHESIS_STEPS_WITH_TEETH[ty] && !!req.redo, cem: ty === 'cem' ? (CEMENT_BRANDS[req.cem] ? req.cem : '') : '', amt: parsePositiveAmount(req.amt) };
  if (PROSTHESIS_STEPS_WITH_TEETH[ty] && !Object.keys(x.pt).length) { try { const o0 = await getRow(db, req.id); const pr0 = parseJsonOr(o0 && o0.pros, null); if (pr0 && pr0.map) x.pt = cleanToothRoles(pr0.map); } catch (e) { } if (!Object.keys(x.pt).length) return { ok: false, error: 'دندان‌های پایه / پونتیک این جلسه را بزنید.' }; }
  if (ty === 'cem' && !x.cem) return { ok: false, error: 'نوع چسب را انتخاب کنید (Kerr / GC / PC).' };
  if (x.redo) x.amt = 0;
  if (Object.keys(x.pt).length) { try { const o0 = await getRow(db, req.id); const pr0 = parseJsonOr(o0 && o0.pros, null); if (pr0 && pr0.stage && !(pr0.map && Object.keys(pr0.map).length)) await prosMap(db, { id: o0.id, map: Object.assign({}, x.pt), by: trimToLength(req.by, 60) || 'پزشک' }); } catch (e) { console.error('pk4 map', e && e.message); } }
  const r = await saveSessionWithSheet(db, Object.assign({}, req, { work: ty === 'crimpr' ? 'impr' : ty }));
  if (!(r && r.ok)) return r;
  try { const o = await getRow(db, req.id); const pr = parseJsonOr(o && o.pros, null); if (!pr || !Array.isArray(pr.sess) || !pr.sess.length) return r;
    const last = pr.sess[pr.sess.length - 1]; Object.assign(last, { work: ty, ty, pt: x.pt, redo: x.redo ? 1 : 0, cem: x.cem, amt: x.amt, ar: 1 /* followsTypedAmountRules */ }); Object.assign(last, await typedAmountParts(db, last)); pr.lastSess = last;
    if (Object.keys(x.pt).length && !(pr.map && Object.keys(pr.map).length)) pr.map = Object.assign({}, x.pt);
    const ex = [Object.keys(x.pt).length ? describeToothRoles(x.pt) : '', x.redo ? 'مجدد (رایگان)' : '', x.cem ? 'چسب ' + CEMENT_BRANDS[x.cem] : '', x.amt ? 'مبلغ ' + x.amt : ''].filter(Boolean).join(' · ');
    const lg = pr.log && pr.log[pr.log.length - 1]; if (lg && /^جلسه‌ی پروتز: /.test(String(lg.note || ''))) lg.note = 'جلسه‌ی پروتز: ' + PROSTHESIS_STEP_LABELS[ty] + String(lg.note).slice(('جلسه‌ی پروتز: ' + PROSTHESIS_SESSION_WORKS[ty === 'crimpr' ? 'impr' : ty]).length) + (ex ? ' · ' + ex : '');
    await db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id).run();
  } catch (e) { console.error('pk4 prosSess', e && e.message); }
  return r;
}
/* second delivery of the final crown: a prosthesis session of its own kind; the stage does not move, nothing is asked from the payment gate */
async function saveSecondDelivery(db, req) {
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const pr = parseJsonOr(o.pros, null);
  if (!pr || !pr.stage) return { ok: false, error: 'برای این بیمار پرونده‌ی پروتز باز نشده است.' };
  const had = pr.stage === 'done' || (Array.isArray(pr.sess) && pr.sess.some(s => (s.ty || s.work) === 'deliv'));
  if (!had) return { ok: false, error: '«تحویل مجدد» بعد از اولین تحویل روکش ثبت می‌شود؛ برای بار اول «تحویل روکش» را بزنید.' };
  if (pr.stage === 'pause' || pr.stage === 'fail') return { ok: false, error: pr.stage === 'pause' ? 'درمان پروتز متوقف است؛ اول «ادامه‌ی درمان» را بزنید.' : 'شکست ایمپلنت ثبت شده است.' };
  let pt = cleanToothRoles(req.pt); if (!Object.keys(pt).length && pr.map) pt = cleanToothRoles(pr.map);
  if (!Object.keys(pt).length) return { ok: false, error: 'دندان‌های پایه / پونتیک این جلسه را بزنید.' };
  const now = nowIso(), by = trimToLength(req.by, 60) || 'پزشک', amt = parsePositiveAmount(req.amt), note = trimToLength(req.note, 500);
  const n = (Array.isArray(pr.sess) ? pr.sess : []).filter(s => s.ty === 'deliv2').length + 1;
  const s = { at: now, by, work: 'deliv2', ty: 'deliv2', result: '', note, pt, redo: 1, re2: 1, cem: '', amt, aid: trimToLength(req.aid, 60), ar: 1 /* followsTypedAmountRules: a typed amount is owed in the file */ };
  Object.assign(s, await typedAmountParts(db, s));
  if (typeof req._pk === 'string' && req._pk) s.dk = req._pk; /* the server's own session key (prosDup) */
  pr.sess = keepRecentSessions((Array.isArray(pr.sess) ? pr.sess : []).concat([s])); pr.lastSess = s;
  pr.log = (pr.log || []).concat([{ k: pr.stage, at: now, by, note: 'جلسه‌ی پروتز: تحویل مجدد روکش نهایی (بار ' + toPersianDigits(n + 1) + ') · ' + describeToothRoles(pt) + (amt ? ' · مبلغ ' + amt : '') + (note ? ' · ' + note : '') }]).slice(-80);
  const ops = [db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bumpQueueVersion(db)];
  if (s.aid) ops.push(db.prepare("UPDATE appts SET st='done' WHERE id=? AND plan=? AND st='set'").bind(s.aid, o.id));
  await db.batch(ops);
  return { ok: true, msg: '', stage: pr.stage, re2: n };
}
/* an impression on the day of the surgery and a delivery date in the past need a confirmation */
async function checkSessionDates(db, req) {
  try { if (req && req.work === 'impr' && !req.sameDay) { const o = await getRow(db, String(req.id || '')); if (o) { const pr = parseJsonOr(o.pros, null) || {}, sg = parseJsonOr(o.surg, null) || {}, td = tehranDay();
      const days = (Array.isArray(sg.sessions) ? sg.sessions : []).map(s => s && s.at ? tehranDay(s.at) : '').concat([sg.finishedAt ? tehranDay(sg.finishedAt) : '', sg.lastDay || '']);
      if (days.includes(td) && !['aox', 'tmp1'].includes(getProsthesisType(pr))) return { ok: false, sameDay: 1, error: 'SAMEDAY||جراحی این بیمار همین امروز ثبت شده است. قالب‌گیری در روز جراحی فقط برای بارگذاری فوری معمول است. اگر واقعاً امروز قالب گرفته شده تأیید کنید.' }; } }
    if (req && req.order && typeof req.order === 'object') { const e = checkPastDueDate(req);
      if (e) { const joins = req.work !== 'impr' && req.result === 'redo' && await db.prepare("SELECT id FROM labs WHERE plan=? AND st='redo' LIMIT 1").bind(String(req.id || '')).first(); if (!joins) return e; } }
  } catch (e) { console.error('m23 prosSess', e && e.message); }
  return null;
}
/* an order opened from the session: nothing on the sheet is required; its stage and teeth come from the session or the patient's case */
async function fillSessionLabOrder(db, req) {
  try { const ord = req && req.order && typeof req.order === 'object' && req.order.m47 ? req.order : null;
    if (ord) { ord.m47 = 1; if (!isDay(req.due)) delete req.due;
      const o = await getRow(db, String(req.id || '')), pr = o ? parseJsonOr(o.pros, null) : null;
      if (pr && pr.stage && !['pause', 'fail'].includes(pr.stage)) {
        const asImpr = req.work === 'impr' || req.work === 'crimpr', t = getProsthesisType(pr);
        const P = f => asImpr && ['heal', 'tmpd'].includes(pr.stage) && f !== 'tmp' ? Object.assign({}, pr, { stage: 'impr' }) : pr;
        const cur = String(ord.for || '');
        if (!cur || checkLabOrderPurpose(P(cur), cur)) { const c = ['tmp'].concat(LAB_PURPOSES_BY_TYPE[t] || LAB_PURPOSES_BY_TYPE.fix).find(f => !checkLabOrderPurpose(P(f), f)); if (c) ord.for = c; }
        const TK = v => /^([UL][RL][1-8]|[1-4][1-8])$/.test(String(v));
        if (!(Array.isArray(ord.teeth) ? ord.teeth : []).some(TK)) { const pt = cleanToothRoles(req.pt), K = Object.keys(pt); if (K.length) { ord.teeth = K; ord.pon = K.filter(k => pt[k] === 'p'); } else if (pr.map && typeof pr.map === 'object') { const M = cleanToothRoles(pr.map); ord.teeth = Object.keys(M); ord.pon = Object.keys(M).filter(k => M[k] === 'p'); } }
      }
    }
  } catch (e) { console.error('m47a prosSess', e && e.message); }
}
/* the surgeon's opinion is awaited: no prosthesis session and no lab order until then */
async function waitsForSurgeon(db, req) {
  try { const o = await getRow(db, String(req && req.id || '')), pr = o ? parseJsonOr(o.pros, null) : null; return !!(pr && pr.hold); } catch (e) { return false; }
}
/* a prosthesis session by the prosthesis doctor; after it the surgery follow-ups that are no longer needed are tidied */
async function prosSess(db, req) {
  if (await waitsForSurgeon(db, req)) return { ok: false, error: 'این بیمار منتظر معاینه‌ی جراح است؛ بعد از نظر جراح ادامه دهید.' };
  let st0 = ''; try { const o0 = req && req.id ? await getRow(db, String(req.id)) : null, p0 = o0 ? parseJsonOr(o0.pros, null) : null; st0 = (p0 && p0.stage) || ''; } catch (e) { }
  await fillSessionLabOrder(db, req);
  const ask = await checkSessionDates(db, req); if (ask) return ask;
  const save = req && req.work === 'deliv2' ? saveSecondDelivery : req && req.work && PROSTHESIS_STEP_LABELS[req.work] ? saveTypedSession : saveSessionWithSheet;
  const r = await save(db, req);
  try { if (r && r.ok !== false && req && req.id) await closeSurgeryFollowUpsForProsthesis(db, String(req.id), st0, String(req.work || '')); } catch (e) { console.error('m53a pros', e && e.message); }
  return r;
}
async function listTodayProsthesisSessions(db, td) {
  const { results } = await db.prepare(`SELECT id, name, pros FROM plans WHERE pros IS NOT NULL AND json_valid(pros) AND json_extract(pros,'$.lastSess.day')=?`).bind(td).all();
  if (!results.length) return [];
  const ids = results.map(r => r.id), q = ids.map(() => '?').join(',');
  const [ap, lb] = await db.batch([db.prepare(`SELECT DISTINCT plan FROM appts WHERE st='set' AND day>? AND plan IN (${q})`).bind(td, ...ids), db.prepare(`SELECT id, plan, no, st FROM labs WHERE plan IN (${q}) AND st NOT IN ('done','cancel')`).bind(...ids)]);
  const NX = new Set(ap.results.map(x => x.plan)), LB = {}; lb.results.forEach(l => { LB[l.plan] = l; });
  return results.map(r => { const pr = parseJsonOr(r.pros, {}) || {}, s = pr.lastSess || {}, l = LB[r.id]; return { id: r.id, name: r.name || '', work: s.work, res: s.res || '', note: s.note || '', by: s.by || '', at: s.at || '', lid: s.lid || '', lno: l ? l.no : null, lst: l ? l.st : '', stage: pr.stage || '', next: NX.has(r.id) ? 1 : 0 }; }).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
