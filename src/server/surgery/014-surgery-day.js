/* ---------- surgery day ---------- */
async function toSurgery(db, id) {
  const o = await getRow(db, id);
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o.queue === 'lost') return { ok: false, error: 'بیمار انصراف داده است' };
  if (o.status !== 'confirmed' && o.status !== 'modified') return { ok: false, error: 'فقط طرح درمانِ تأییدشده به جراحی فرستاده می‌شود.' };
  if (o.queue === 'surgery') return { ok: true };
  if (!o.sign) return { ok: false, error: 'رضایت‌نامه‌ی این بیمار امضا نشده؛ اول مشاور امضا بگیرد.' };
  if (!['', 'done', 'surgdone', 'surgpart'].includes(o.queue || '')) return { ok: false, error: 'این بیمار هنوز در کارتابل پزشک طرح درمان یا مشاور است.' };
  const sg = parse(o.surg, null) || { sessions: [] };
  sg.finished = false;
  await db.batch([db.prepare(`UPDATE plans SET queue='surgery', surgAt=?, surg=? WHERE id=? AND COALESCE(queue,'')=?`).bind(nowIso(), JSON.stringify(sg), o.id, o.queue || ''), db.prepare(`UPDATE tasks SET done=1, doneAt=? WHERE plan=? AND kind='book' AND done=0`).bind(nowIso(), o.id),
    db.prepare(`UPDATE appts SET st='done' WHERE plan=? AND day=? AND st='set' AND kind IN ('surg','tooth','soft')`).bind(o.id, tehranDay()), bump(db)]);
  return { ok: true };
}
/* 13. discharge after surgery (reception): prescription printed, care explained, difference settled */
async function discharge(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const sg = parse(o.surg, null);
  if (!sg || !(o.queue === 'surgdone' || o.queue === 'surgpart') || !sg.lastDay) return { ok: false, error: 'این بیمار در مرحله‌ی ترخیص نیست.' }; /* m45b */
  if (sg.dis) return { ok: true };
  if (!((parse(o.data, {}) || {}).h || {}).file) return { ok: false, error: 'اول شماره پرونده‌ی بیمار را ثبت کنید.' }; /* fx1 */
  if (o.settle === 'pending') return { ok: false, error: 'اول تسویه‌ی اختلاف هزینه را تعیین تکلیف کنید.' };
  const rx = await db.prepare('SELECT at FROM rxlog WHERE plan=? ORDER BY at DESC LIMIT 1').bind(o.id).first();
  if (!rx || tehranDay(Date.parse(rx.at)) < sg.lastDay) return { ok: false, error: 'اول نسخه و دستورات بعد از جراحی را چاپ کنید.' };
  const dis = { at: nowIso(), by: tcut(req.by, 60), care: !!req.care, note: tcut(req.note, 500) };
  await db.batch([db.prepare(`UPDATE plans SET surg=json_set(surg,'$.dis',json(?)) WHERE id=? AND json_valid(surg)`).bind(JSON.stringify(dis), o.id), bump(db)]);
  return { ok: true };
}
async function surgSave0(db, req) {
  const HOL = await ex1Hol(db); /* ex1 */
  const o = await getRow(db, req.id);
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o.queue !== 'surgery') return { ok: false, error: o.queue === 'surgdone' ? 'جراحی این بیمار پایان یافته؛ برای جلسه‌ی تازه پرسنل باید دوباره او را به جراحی بفرستند.' : 'این بیمار در کارتابل جراحی نیست.' };
  const ses = req.session || {};
  if (JSON.stringify(ses).length > 200000) return { ok: false, error: 'اطلاعات جلسه بیش از حد بزرگ است.' };
  const sg = parse(o.surg, null) || { sessions: [] };
  sg.sessions = sg.sessions || [];
  if (sg.sessions.length >= 40) return { ok: false, error: 'تعداد جلسه‌های این بیمار بیش از حد است.' };
  sg.sessions.push(Object.assign({}, ses, { n: sg.sessions.length + 1, savedAt: nowIso() }));
  const amt = v => { const n = Math.round(Number(toEnD(v))); return Number.isFinite(n) && n >= 0 && n <= 1e13 ? n : NaN; };
  sg.actual = amt(req.actual); sg.planned = Number(o.total) > 0 ? Number(o.total) : amt(req.planned); sg.brand = tcut(req.brand, 4);
  if (!Number.isFinite(sg.actual) || !Number.isFinite(sg.planned)) return { ok: false, error: 'مبلغ‌های جلسه نامعتبر است.' };
  sg.lastDay = tehranDay(); delete sg.dis;
  let settle = o.settle || '', queue = 'surgpart';
  if (req.finish) { sg.finished = true; sg.finishedAt = nowIso(); sg.diff = sg.actual - sg.planned; queue = 'surgdone'; const nd = sg.diff - (Number(sg.settledDiff) || 0); settle = nd ? 'pending' : (o.settle === 'done' ? 'done' : ''); }
  if (JSON.stringify(sg).length > 1500000) return { ok: false, error: 'اطلاعات جراحی این بیمار بیش از حد بزرگ است.' };
  const ops = [db.prepare('UPDATE plans SET surg=?, surgN=?, queue=?, settle=?, updatedAt=?, surgAt=? WHERE id=?').bind(JSON.stringify(sg), sg.sessions.length, queue, settle, nowIso(), o.surgAt || nowIso(), o.id), bump(db)];
  // stock: every implant placed takes one fixture (and its cover / healing) out of the store
  let used = 0;
  for (const k of Object.keys(ses.imp || {}).slice(0, 40)) {
    const m = ses.imp[k] || {}, by = tcut(ses.by, 60), nt = 'دندان ' + tcut(k, 4);
    if (m.b && m.d && m.l) { const it = await invFind(db, { kind: 'fix', b: m.b, sys: m.sys, d: m.d, l: m.l }); if (m.src === 'loan') ops.push(...invMoveOps(db, it.id, 0, 'loan', by, nt + ' — فیکسچر امانی/شخصی، از انبار کم نشد', o.id, o.name)); else { ops.push(...invMoveOps(db, it.id, -1, 'use', by, nt, o.id, o.name)); if (m.rs === 'fail' && Number(m.rep)) { const s2 = m44It(m), it2 = s2 ? await invFind(db, s2) : it; ops.push(...invMoveOps(db, it2.id, -1, 'use', by, nt + ' — فیکسچر دوم (فیل اولیه، کاشت دوباره همان جلسه)', o.id, o.name)); } /* m44a */ } used++; } /* ex1 */
    if ((m.ht === 'heal' || m.ht === 'cover') && m.b) { const it = await invFind(db, { kind: m.ht, b: m.b, sys: m.sys, d: m.hs || '-' }); ops.push(...invMoveOps(db, it.id, -1, 'use', by, nt, o.id, o.name)); used++; }
  }
  if (used) ops.push(invBump(db));
  // follow-ups for reception: post-op calls/visits and the uncovering appointment
  const pd = parse(o.data, {}), ph = tcut((pd.h || {}).phone, 30), day = n => tehranDay(Date.now() + n * 864e5), now = nowIso();
  const AUTO_APPT = { suture: ['suture', 'کشیدن بخیه'], uncover: ['uncover', 'آنکاوری ایمپلنت‌ها'], impr: ['impr', 'قالب‌گیری'] };
  const openT = await db.prepare(`SELECT id, kind, due, info FROM tasks WHERE plan=? AND done=0 AND kind IN ('suture','uncover','impr')`).bind(o.id).all();
  const openOf = k => openT.results.find(t => t.kind === k);
  const addTask = (kind, due, info) => { if (kind !== 'numb') due = ex1Shift(due, HOL); const tid = uuid(); ops.push(db.prepare('INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,\'\',\'\',\'\',?,?)').bind(tid, o.id, o.name, ph, kind, due, now, tcut(info, 300)));
    const A = Object.prototype.hasOwnProperty.call(AUTO_APPT, kind) ? AUTO_APPT[kind] : null; if (A) ops.push(db.prepare('INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,task) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(uuid(), o.id, o.name, ph, due, '', kind === 'numb' || kind === 'week' ? 10 : 30, A[0], tcut((pd.h || {}).doc, 80), A[1] + (kind === 'uncover' && info ? ' — دندان ' + info : ''), 'set', '', now, 'خودکار', tid)); };
  { const pr0 = o.pros ? parse(o.pros, null) : null;
    if (pr0 && pr0.stage === 'fail' && Object.keys(ses.imp || {}).length) { const t0 = pr2Type(pr0), s0 = pr2Path(t0)[0], at0 = nowIso();
      pr0.fails = (pr0.fails || []).concat([Object.assign({}, pr0.fail || {}, { end: at0, res: 'reimp' })]).slice(-10); delete pr0.fail; delete pr0.prev; delete pr0.after; delete pr0.wait; pr0.redo = {};
      pr0.stage = s0; pr0.at = at0; pr0.ready = t0 === 'aox' && !Number(ses.unc) ? addMonths(4) : cov_ready(ses, req.brand); pr0.log = (pr0.log || []).concat([{ k: s0, at: at0, by: tcut(ses.by, 60), note: 'کاشت دوباره؛ مراحل پروتز از اول شروع شد' }]).slice(-80);
      ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr0), o.id), closeTasks(db, o.id, ['pfail'], 'کاشت دوباره انجام شد')); } }
  if (req.finish && !o.pros && (sg.sessions || []).some(x => Object.keys(x.imp || {}).length)) {
    const ready = cov_ready(ses, req.brand);
    ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr2Init(o, ses, ready, ses.by, 'پایان جراحی؛ دوره‌ی جوش خوردن ایمپلنت')), o.id));
  }
  if (!req.finish && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(o.id).first())) addTask('book', day(0), 'cont');
  const FU = { numb: 1, week: 7, suture: 14 };
  [...new Set([...(Array.isArray(ses.fu) ? ses.fu : [])])].forEach(k => { if (typeof k === 'string' && Object.prototype.hasOwnProperty.call(FU, k)) { const ex = k === 'suture' ? openOf('suture') : null; if (ex && Math.abs((Date.parse(ex.due + 'T12:00:00Z') - Date.parse(day(FU[k]) + 'T12:00:00Z')) / 864e5) <= 7) return; addTask(k, day(FU[k]), ''); } });
  const impK = Object.keys(ses.imp || {}).filter(k => !((ses.imp[k] || {}).rs === 'fail' && !Number((ses.imp[k] || {}).rep))) /* ex1: removed, not re-placed */, cov = impK.filter(k => (ses.imp[k] || {}).ht === 'cover'), heal = impK.filter(k => (ses.imp[k] || {}).ht !== 'cover');
  const koOf = ks => ks.some(k => ses.imp[k].g === 'ko' || (!ses.imp[k].g && req.brand === 'ko'));
  const mo = ses.unc !== undefined ? (Number(ses.unc) >= 2 && Number(ses.unc) <= 7 ? Math.round(Number(ses.unc)) : 0) : 0;
  const merge = (kind, due, teeth) => { const ex = openOf(kind); if (ex) { const set = new Set(String(ex.info || '').split(',').filter(Boolean)); teeth.forEach(t => set.add(t)); const d2 = ex.due && ex.due > due ? ex.due : due; ops.push(db.prepare('UPDATE tasks SET due=?, info=? WHERE id=?').bind(d2, [...set].join(','), ex.id), db.prepare(`UPDATE appts SET day=? WHERE task=? AND st='set'`).bind(d2, ex.id)); } else addTask(kind, due, teeth.join(',')); };
  const aoxM = pr2TypeOf(o, ses) === 'aox' ? 4 : 0;
  if (cov.length && !(ses.unc !== undefined && ses.unc !== null && ses.unc !== '' && Number(ses.unc) === 0)) merge('uncover', /* fix6b B1 */ addMonths(mo || aoxM || (koOf(cov) ? 4 : 3)), cov);
  if (heal.length && !cov.length) merge('impr', addMonths(mo || aoxM || (koOf(heal) ? 4 : 3)), heal);
  await db.batch(ops);
  return { ok: true, n: sg.sessions.length, finished: !!req.finish, settle };
}
/* layers: base + fix7b A7 (the surgeon's 3 / 4 months, ses.unc 2..7, wins) */
function cov_ready(ses, brand) { const m = Number(ses && ses.unc); if (m >= 2 && m <= 7) return addMonths(Math.round(m)); const ko = Object.keys(ses.imp || {}).some(k => (ses.imp[k] || {}).g === 'ko' || (!(ses.imp[k] || {}).g && brand === 'ko')); return addMonths(ko ? 4 : 3); }
