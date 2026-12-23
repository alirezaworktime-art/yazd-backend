/* ---------- surgery day ---------- */
/* toSurgery — one definition, contains layers (in the order they run): fix7b R1 / A1 / A4 (surgery/065) reads where the patient is now, fix7a A7a
   (plans/064), the base, then fix7b stores where the patient came from (surg.fx7back). Each part reads the row again by itself, as in the old chain. */
async function toSurgery(db, id) {
  /* fix7b: where the patient is now, and today's surgery appointments */
  const o0 = await getRow(db, id), pq = o0 ? (o0.queue || '') : null, sg0 = o0 ? (parse(o0.surg, null) || {}) : {};
  const ap = o0 ? (await db.prepare("SELECT id FROM appts WHERE plan=? AND day=? AND st='set' AND kind IN ('surg','tooth','soft')").bind(o0.id, tehranDay()).all()).results.map(x => x.id) : [];
  /* fix7a A7a: a prosthesis-only patient is never referred to surgery */
  const o7 = await getRow(db, id);
  if (o7 && fx7aPOnly(o7) && o7.queue !== 'surgery') return { ok: false, error: 'این بیمار «فقط پروتز» است (ایمپلنت جای دیگر کاشته شده)؛ ارجاع به جراحی ندارد. برای کار پروتز از «ارجاع به پزشک…» قالب‌گیری یا مرحله‌ی پروتز را بزنید.' };
  /* the base */
  const o = await getRow(db, id);
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o.queue === 'lost') return { ok: false, error: 'بیمار انصراف داده است' };
  if (o.status !== 'confirmed' && o.status !== 'modified') return { ok: false, error: 'فقط طرح درمانِ تأییدشده به جراحی فرستاده می‌شود.' };
  if (o.queue !== 'surgery') { /* a patient who is already in the surgery room is left as is */
    if (!o.sign) return { ok: false, error: 'رضایت‌نامه‌ی این بیمار امضا نشده؛ اول مشاور امضا بگیرد.' };
    if (!['', 'done', 'surgdone', 'surgpart'].includes(o.queue || '')) return { ok: false, error: 'این بیمار هنوز در کارتابل پزشک طرح درمان یا مشاور است.' };
    const sg = parse(o.surg, null) || { sessions: [] };
    sg.finished = false;
    await db.batch([db.prepare(`UPDATE plans SET queue='surgery', surgAt=?, surg=? WHERE id=? AND COALESCE(queue,'')=?`).bind(nowIso(), JSON.stringify(sg), o.id, o.queue || ''), db.prepare(`UPDATE tasks SET done=1, doneAt=? WHERE plan=? AND kind='book' AND done=0`).bind(nowIso(), o.id),
      db.prepare(`UPDATE appts SET st='done' WHERE plan=? AND day=? AND st='set' AND kind IN ('surg','tooth','soft')`).bind(o.id, tehranDay()), bump(db)]);
  }
  /* fix7b: remember where the patient came from when sent to the surgeon */
  if (o0 && pq !== 'surgery') {
    const back = { q: pq, fin: !!sg0.finished, at: nowIso(), ap: ap.slice(0, 20) };
    await db.prepare("UPDATE plans SET surg=json_set(CASE WHEN json_valid(surg) THEN surg ELSE '{}' END,'$.fx7back',json(?)) WHERE id=? AND queue='surgery'").bind(JSON.stringify(back), o0.id).run();
  }
  return { ok: true };
}
/* 13. discharge after surgery (reception): prescription printed, care explained, (rcm1: an open cost difference no longer stops it) */
/* discharge — one definition, contains layers (in the order they run): m35 (surgery/144: «rxcOnly» only corrects the drug tracking code), fix7b A8
   (surgery/065), fix6b B6 (finance/057), the base, then m35 again (the tracking code of this discharge). Each part reads the row again by itself, as in
   the old chain; a refusal leaves by «break» so that the m35 part still sees the answer. */
async function discharge(db, req) {
  if (req && req.rxcOnly) return m35RxcSet(db, req, 'staff'); /* m35 */
  let r;
  chk: {
    /* fix7b A8: the prescription must be printed after the last surgery session */
    { const o = await getRow(db, req.id); if (o) { const e = await fx7bRxErr(db, o); if (e) { r = { ok: false, error: e }; break chk; } } }
    /* fix6b B6: discharge says why it is refused */
    {
      const o = await getRow(db, req.id); if (o) { const sg = parse(o.surg, null);
        if (o.queue === 'surgery') { r = { ok: false, error: 'این بیمار هنوز در کارتابل جراحی است؛ ترخیص بعد از ثبت جلسه‌ی جراحی ممکن است.' }; break chk; }
        if (!sg || !(sg.sessions || []).length) { r = { ok: false, error: 'برای این بیمار جلسه‌ی جراحی ثبت نشده است؛ ترخیص بعد از ثبت جراحی ممکن است.' }; break chk; }
        if (!(o.queue === 'surgdone' || o.queue === 'surgpart')) { r = { ok: false, error: 'این بیمار در مرحله‌ی ترخیص نیست (جراحی او بسته شده یا طرح دوباره باز شده است).' }; break chk; }
        if (!sg.lastDay) { r = { ok: false, error: 'تاریخ آخرین جلسه‌ی جراحی این بیمار ثبت نشده است.' }; break chk; } }
    }
    /* the base */
    const o = await getRow(db, req.id); if (!o) { r = { ok: false, error: 'این بیمار پیدا نشد.' }; break chk; }
    const sg = parse(o.surg, null);
    if (!sg || !(o.queue === 'surgdone' || o.queue === 'surgpart') || !sg.lastDay) { r = { ok: false, error: 'این بیمار در مرحله‌ی ترخیص نیست.' }; break chk; } /* m45b */
    if (sg.dis) { r = { ok: true }; break chk; }
    if (!((parse(o.data, {}) || {}).h || {}).file) { r = { ok: false, error: 'اول شماره پرونده‌ی بیمار را ثبت کنید.' }; break chk; } /* fx1 */
    /* rcm1 (owner 2026-12-10): an open surgery-cost difference no longer stops discharge — it stays in the balance and is settled from «تعیین تکلیف مالی» */
    const rx = await db.prepare('SELECT at FROM rxlog WHERE plan=? ORDER BY at DESC LIMIT 1').bind(o.id).first();
    if (!rx || tehranDay(Date.parse(rx.at)) < sg.lastDay) { r = { ok: false, error: 'اول نسخه و دستورات بعد از جراحی را چاپ کنید.' }; break chk; }
    const dis = { at: nowIso(), by: tcut(req.by, 60), care: !!req.care, note: tcut(req.note, 500) };
    await db.batch([db.prepare(`UPDATE plans SET surg=json_set(surg,'$.dis',json(?)) WHERE id=? AND json_valid(surg)`).bind(JSON.stringify(dis), o.id), bump(db)]);
    r = { ok: true };
  }
  /* m35: the drug tracking code of this discharge (optional) */
  try { const c = m35Rxc(req && req.rxc); if (r && r.ok && c) await db.batch([db.prepare(`UPDATE plans SET surg=json_set(surg,'$.dis.rxc',?) WHERE id=? AND json_valid(surg) AND json_extract(surg,'$.dis') IS NOT NULL`).bind(c, req.id), bump(db)]); } catch (e) { console.error('m35 rxc', e && e.message); }
  return r;
}
/* audit2 #1: a request whose amounts the server itself stored before (never set from a JSON request) */
const SG_SRV = Symbol('sgSrv');
/* audit2 M1 review: the surgery cost the server stored ({ actual, est }) on surgSave's answer, for the change log and the patient history only (a Symbol key never goes into the JSON answer) */
const SG_OUT = Symbol('sgOut');
const TD1_DUP = 'برای این بیمار امروز یک جلسه‌ی جراحی با همین دندان‌ها و همین کارها ثبت شده است؛ احتمالاً دوباره ثبت می‌شود.';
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
  /* td1 (owner, 2026-12-14): a session identical to the last one of the same day (same implant teeth and the same work in every section) is probably
     recorded twice: it needs a yes (dupOk). A later session with other work is never asked. */
  { const L = sg.sessions[sg.sessions.length - 1], on = v => Array.isArray(v) ? v.slice() : Object.keys(v || {}).filter(k => v[k]);
    const fp = x => { const S = (x && x.s && typeof x.s === 'object') ? x.s : {}, w = Object.keys(S).sort().map(id => { const y = S[id] || {}; const u = on(y.sel).concat(on(y.isel)).sort(); const jc = y.jc && typeof y.jc === 'object' ? Object.values(y.jc).filter(Boolean).join('') : ''; return u.length || jc ? id + ':' + u.join(',') + (jc ? '/' + jc : '') : ''; }).filter(Boolean);
      return Object.keys((x && x.imp && typeof x.imp === 'object') ? x.imp : {}).sort().join(',') + '|' + w.join(';'); };
    if (L && !req.dupOk && L.savedAt && tehranDay(Date.parse(L.savedAt)) === tehranDay() && fp(L) !== '|' && fp(L) === fp(ses)) return { ok: false, dup: 1, error: TD1_DUP }; }
  sg.sessions.push(Object.assign({}, ses, { n: sg.sessions.length + 1, savedAt: nowIso(), ci: 1 }, req.sendId ? { sid: tcut(req.sendId, 80) } : {})); /* sid: surgSaveAgain; td4: recorded by this server — billed in the clinic-income shape (sesNew) */
  const cdBack = unfitSurgeryDiscount(sg);
  const amt = v => { const n = Math.round(Number(toEnD(v))); return Number.isFinite(n) && n >= 0 && n <= 1e13 ? n : NaN; };
  sg.actual = amt(req.actual); sg.planned = Number(o.total) > 0 ? Number(o.total) : amt(req.planned); sg.brand = tcut(req.brand, 4);
  if (!Number.isFinite(sg.actual) || !Number.isFinite(sg.planned)) return { ok: false, error: 'مبلغ‌های جلسه نامعتبر است.' };
  /* audit2 #1 (raw 11): the surgery login gets the plan without the money keys (hideMoney: no uncover fee, general discount, guide), so its own
     «actual» / «planned» are both short of them. The money is worked out here from the full stored plan: the stored total, moved by the tablet's
     difference in work only, and the uncover fee of every implant unit placed more / fewer than planned (sgUncAdj). Such an amount is marked
     (est) — the person who settles counts it again from the full record. */
  if (req[SG_SRV] && req[SG_SRV].est) sg.est = 1; else delete sg.est; /* audit2 M1 review: an amount the server puts back keeps its estimate mark */
  /* merge with rcp1 (owner, 2026-12-11): the surgery login now gets the uncovery fee, guide and global discount (hideMoney), so a page that says so
     (pm: priced with the plan's money keys) sends the full cost — taken as main does (planned = the stored total); only a request without pm (an older
     page / offline queue saved before) is worked out here */
  if (req._role === 'surgery' && !req.pm && !req[SG_SRV] && Number(o.total) > 0 && Number.isFinite(amt(req.planned))) { const cq = Math.min(100, Math.max(0, Number(req.cq) || 0));
    sg.actual = Math.max(0, Math.round(Number(o.total) + sg.actual - amt(req.planned) + sgUncAdj(parse(o.data, {}) || {}, sg.sessions, cq))); sg.est = 1; }
  /* a paper file: its own work (the stored total) is not in the page's plan, so the page's amounts are both short of it; it stays in the cost of the file */
  else if (sg.arc && !req[SG_SRV] && Number(o.total) > 0 && Number.isFinite(amt(req.planned))) sg.actual = Math.max(0, Math.round(Number(o.total) + sg.actual - amt(req.planned)));
  /* td3 #12: the prosthesis part inside «actual» (the sessions carry the plan's crowns too, priced by the page); the settlement of a surgery not
     finished yet asks only for the rest (finance/patient-balance surgeryDoneCost). A request without it (an older page) leaves it out: the old rule. */
  { const p = req.prs === undefined || req.prs === null || req.prs === '' ? NaN : amt(req.prs); if (Number.isFinite(p)) sg.prs = Math.min(p, sg.actual); else delete sg.prs; }
  /* a session corrected while this sheet was open (or waited in the offline queue): its new contents are in the file, so its amount is kept too; an older page sends no «seen» */
  { const mv = surgMovedSince(req.seen, sg, sg.sessions.slice(0, -1)); if (mv.x) sg.actual = Math.max(0, sg.actual + mv.x); if (sg.prs !== undefined) sg.prs = Math.min(Math.max(0, sg.prs + mv.p), sg.actual); }
  sg.lastDay = tehranDay(); delete sg.dis;
  let settle = o.settle || '', queue = 'surgpart';
  const fin0 = String(sg.finishedAt || ''); /* audit2 review: the end of the last surgery run — sgRemoved looks only at the sessions after it */
  if (req.finish) { sg.finished = true; sg.finishedAt = nowIso(); sg.diff = sg.actual - sg.planned; queue = 'surgdone'; const nd = sg.diff - (Number(sg.settledDiff) || 0); settle = nd ? 'pending' : (o.settle === 'done' ? 'done' : ''); }
  if (JSON.stringify(sg).length > 1500000) return { ok: false, error: 'اطلاعات جراحی این بیمار بیش از حد بزرگ است.' };
  const ops = [db.prepare('UPDATE plans SET surg=?, surgN=?, queue=?, settle=?, updatedAt=?, surgAt=? WHERE id=?').bind(JSON.stringify(sg), sg.sessions.length, queue, settle, nowIso(), o.surgAt || nowIso(), o.id), ...await keepHealingPrice(db, o, sg), bump(db)];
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
  const impK = Object.keys(ses.imp || {}).filter(k => !((ses.imp[k] || {}).rs === 'fail' && !Number((ses.imp[k] || {}).rep))) /* ex1: removed, not re-placed */;
  let prW = null; /* the prosthesis record this session writes */
  { const pr0 = o.pros ? parse(o.pros, null) : null;
    if (pr0 && pr0.stage === 'fail' && impK.length /* audit2 #20: only an implant that stayed in */) { const t0 = pr2Type(pr0), s0 = pr2Path(t0)[0], at0 = nowIso();
      /* some of the failed teeth placed: the others go on as an open failure of their own (not abutments; booking: p5AfterSurg) */
      const f0 = Object.assign({}, pr0.fail || {}), back = (f0.teeth || []).some(k => impK.includes(k)) ? p5SplitFail(f0, impK) : null;
      if (back) { Object.assign(f0, { cont: 1, stage: s0 }); (f0.teeth || []).forEach(k => { if (pr0.map && pr0.map[k]) { f0.map = Object.assign({}, f0.map, { [k]: pr0.map[k] }); delete pr0.map[k]; } }); }
      pr0.fails = (pr0.fails || []).concat(back ? [f0] : [], [Object.assign(back || f0, { end: at0, res: 'reimp' })]).slice(-10); delete pr0.fail; delete pr0.prev; delete pr0.after; delete pr0.wait; pr0.redo = {};
      pr0.stage = s0; pr0.at = at0; pr0.ready = t0 === 'aox' && !Number(ses.unc) ? addMonths(4) : cov_ready(ses, req.brand); pr0.log = (pr0.log || []).concat([{ k: s0, at: at0, by: tcut(ses.by, 60), note: 'کاشت دوباره؛ مراحل پروتز از اول شروع شد' }]).slice(-80);
      prW = pr0; ops.push(...await p5PfailOps(db, o.id, pr0, back ? back.teeth : f0.teeth || [], 'کاشت دوباره انجام شد')); } }
  const gone = sgRemoved(sg, fin0); /* audit2 #20 */
  if (req.finish && !o.pros && gone.kept.length) prW = pr2Init(o, ses, cov_ready(ses, req.brand), ses.by, 'پایان جراحی؛ دوره‌ی جوش خوردن ایمپلنت');
  if (req.finish) { const e = await sgGoneOps(db, o, prW || (o.pros ? parse(o.pros, null) : null), gone.gone, ses.by, ses, false); ops.push(...e.ops); if (e.pr) prW = e.pr; }
  if (prW) ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(prW), o.id));
  if (!req.finish && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(o.id).first())) addTask('book', day(0), 'cont');
  const FU = { numb: 1, week: 7, suture: 14 };
  [...new Set([...(Array.isArray(ses.fu) ? ses.fu : [])])].forEach(k => { if (typeof k === 'string' && Object.prototype.hasOwnProperty.call(FU, k)) { const ex = k === 'suture' ? openOf('suture') : null; if (ex && Math.abs((Date.parse(ex.due + 'T12:00:00Z') - Date.parse(day(FU[k]) + 'T12:00:00Z')) / 864e5) <= 7) return; addTask(k, day(FU[k]), ''); } });
  const cov = impK.filter(k => (ses.imp[k] || {}).ht === 'cover'), heal = impK.filter(k => (ses.imp[k] || {}).ht !== 'cover');
  const koOf = ks => ks.some(k => ses.imp[k].g === 'ko' || (!ses.imp[k].g && req.brand === 'ko'));
  const mo = ses.unc !== undefined ? (Number(ses.unc) >= 2 && Number(ses.unc) <= 7 ? Math.round(Number(ses.unc)) : 0) : 0;
  const merge = (kind, due, teeth) => { const ex = openOf(kind); if (ex) { const set = new Set(String(ex.info || '').split(',').filter(Boolean)); teeth.forEach(t => set.add(t)); const d2 = ex.due && ex.due > due ? ex.due : due; ops.push(db.prepare('UPDATE tasks SET due=?, info=? WHERE id=?').bind(d2, [...set].join(','), ex.id), db.prepare(`UPDATE appts SET day=? WHERE task=? AND st='set' AND COALESCE(time,'')=''`).bind(d2, ex.id) /* a visit booked for an hour stays */); } else addTask(kind, due, teeth.join(',')); };
  const aoxM = pr2TypeOf(o, ses) === 'aox' ? 4 : 0;
  ops.push(...await uncoverOps(db, o, ses, /* fix6b B1 */ mo || aoxM || (koOf(cov) ? 4 : 3), HOL, now));
  if (heal.length && !cov.length) merge('impr', addMonths(mo || aoxM || (koOf(heal) ? 4 : 3)), heal);
  await db.batch(ops);
  return { ok: true, n: sg.sessions.length, finished: !!req.finish, settle, [SG_OUT]: { actual: sg.actual, est: sg.est ? 1 : 0, cd: cdBack ? 1 : 0 } };
}
/* audit2 #1: the uncover fee (pay.unc per implant unit, m11 on the page: sections imp / aox / ovd) of the units in the sessions minus the units of
   the plan, after the cash discount the tablet applied (cq %). Units are counted as the page's qty(): implants = teeth (or the typed count per jaw),
   All on X / overdenture = the number in each chosen chip («U:4»). */
function sgUncAdj(d, sessions, cq) {
  const unc = uncNum(d && d.pay && d.pay.unc); if (!unc) return 0;
  const done = (sessions || []).reduce((a, s) => a + sessionUncoveryUnits(s, s && s.s), 0), plan = uncoveryUnits(d && d.s);
  return Math.round((done - plan) * unc * (1 - (Number(cq) || 0) / 100));
}
const uncNum = v => { const x = Number(toEnD(v).replace(/[^\d.]/g, '')); return Number.isFinite(x) ? x : 0; };
/* the implant units of a plan / session view S, as the page's qty() counts them for the uncover fee (m11: sections imp / aox / ovd): implants = the
   teeth (or the typed count per jaw), All on X / overdenture = the number in each chosen chip («U:4»). onlyTeeth (optional): the implant teeth that
   count (a session whose repeated tooth was taken off by a2Dedup keeps its teeth in imp only) */
function uncoveryUnits(S, onlyTeeth) { let q = 0; if (!S || typeof S !== 'object') return 0;
  const on = v => Array.isArray(v) ? v.map(String) : v && typeof v === 'object' ? Object.keys(v).filter(k => v[k]) : [];
  const im = S.imp; if (im && typeof im === 'object') { const k = on(im.sel).filter(t => !onlyTeeth || onlyTeeth.includes(t)), jc = im.jc || {}; ['U', 'L'].forEach(j => { q += uncNum(jc[j]) || k.filter(t => new RegExp('^' + j + '[RL]\\d$').test(t)).length; }); }
  ['aox', 'ovd'].forEach(id => { const x = S[id]; if (x && typeof x === 'object') on(x.sel).forEach(k => { q += uncNum(String(k).split(':')[1]); }); });
  return q; }
/* td4 (owner, 2026-12-21): a session saved with ucv: 1 has uncovery only on its cover bases — a base recorded with a healing, a custom healing or
   neither (ses.imp[k].ht heal / chl / none) takes none. A session saved before (no ucv) keeps uncovery on every unit, as it was billed. */
function sessionUncoveryUnits(ses, S, onlyTeeth) { const q = uncoveryUnits(S, onlyTeeth); if (!ses || !Number(ses.ucv) || !S || typeof S !== 'object') return q;
  const im = ses.imp && typeof ses.imp === 'object' ? ses.imp : {}, on = v => Array.isArray(v) ? v.map(String) : v && typeof v === 'object' ? Object.keys(v).filter(k => v[k]) : [];
  let free = 0; ['imp', 'aox', 'ovd'].forEach(id => { const x = S[id]; if (x && typeof x === 'object') on(x.sel).filter(k => /^[UL][RL]\d$/.test(k) && (id !== 'imp' || !onlyTeeth || onlyTeeth.includes(k))).forEach(k => { const m = im[k]; if (m && m.ht && m.ht !== 'cover') free++; }); });
  return Math.max(0, q - free); }
/* audit2 M1 review: how far reception's recount at settlement may move an estimated surgery cost — only what the surgery login could not see: the uncover
   fee of the plan's units (= minus sgUncAdj with no session), the general discount and the guide, plus 1,000,000 for the page's rounding of the cash
   discount to the million */
function sgGap(d) { const g = pk1Gd(d), s = pk1Sgd(d); return Math.abs(sgUncAdj(d, [], 0)) + (g ? g.amt : 0) + (s ? s.amt : 0) + 1e6; }
/* audit2 #20: the implants removed on a surgery day («فیل اولیه — برداشته شد») and not placed again in a later session (gone), and the ones that stayed (kept) */
/* audit2 review: since = the end of the previous surgery run (surg.finishedAt before this one): «gone» is only a tooth whose last record is in a session
   saved after it — a removal of an older run (or from before this fix) never makes a booking again */
function sgRemoved(sg, since) { const st = {}, cur = {}; ((sg && sg.sessions) || []).forEach(s => { const c = !(s && s.arc) && (!since || String((s && s.savedAt) || '') > since); /* audit2: a paper-archive session is never part of this run */ Object.keys((s && s.imp) || {}).forEach(k => { const m = s.imp[k] || {}; st[k] = m.rs === 'fail' && !Number(m.rep) ? 'gone' : 'kept'; cur[k] = c; }); });
  const K = Object.keys(st); return { gone: K.filter(k => st[k] === 'gone' && cur[k]), kept: K.filter(k => st[k] === 'kept') }; }
/* audit2 #20: when the surgery ends (last session or «ادامه نمی‌دهد») a removed implant gets the re-implant booking (as p5ReimpOps: «book» / «reimp», 3 months)
   and is recorded as a removed failure in pros.fails, so it is not in the prosthesis map; with no implant left the prosthesis does not start — the record is
   a removed failure waiting for the re-implant (stage «fail», as after «توقف تا کاشت دوباره»). fresh: the open booking tasks are being closed in the same batch. */
async function sgGoneOps(db, o, pr, gone, by, ses, fresh) {
  const open = f => f && f.cont && !f.end, pend = new Set(); if (pr) { ((pr.fails) || []).filter(open).forEach(f => (f.teeth || []).forEach(k => pend.add(k))); if (pr.stage === 'fail' && pr.fail) (pr.fail.teeth || []).forEach(k => pend.add(k)); }
  const G = (gone || []).filter(k => !(pr && pr.map && pr.map[k] === 'p')).slice(0, 32); /* review: a tooth the chart already has as a pontic waits for no implant */
  const T = G.filter(k => !pend.has(k));
  /* audit2 review: a tooth already waiting for its re-implant, placed again in this run and removed again: its failure is removed again today and its
     booking starts again (toSurgery closed it) — not a tooth the doctor made a pontic / left out (m61) */
  const R = pr ? G.filter(k => pend.has(k) && !((pr.fails) || []).some(f => open(f) && (f.pon || f.wo) && (f.teeth || []).includes(k))) : [];
  if (!T.length && !R.length) return { ops: [], pr: null };
  const ops = [], ex = fresh ? null : await db.prepare("SELECT id, due FROM tasks WHERE plan=? AND kind='book' AND done=0 AND info='reimp'").bind(o.id).first();
  let due = ex ? ex.due : ''; if (!ex) { const r = p5ReimpOps(db, o, pr, 3, by, T.concat(R)); ops.push(...r.ops); due = r.due; }
  const now = nowIso(), who = tcut(by, 60), note = 'فیل اولیه در جلسه‌ی جراحی؛ ایمپلنت برداشته شد', ln = note + ' — دندان ' + T.concat(R).join('، ') + '؛ کاشت دوباره ' + pr2N(3) + ' ماه بعد';
  if (!pr) return { ops, pr: { type: pr2TypeOf(o, ses), stage: 'fail', at: now, ready: '', prev: 'heal', fail: { at: now, by: who, teeth: T, note, prev: 'heal', removed: now, months: 3, due, sday: 1 }, log: [{ k: 'fail', at: now, by: who, note: ln }] } };
  if (T.length) { const f = { at: now, by: who, teeth: T, note, months: 3, cont: 1, stage: pr.stage || 'heal', removed: now, due, sday: 1 };
    if (pr.map) T.forEach(k => { if (pr.map[k]) { f.map = f.map || {}; f.map[k] = pr.map[k]; delete pr.map[k]; } });
    pr.fails = (pr.fails || []).concat([f]).slice(-10); }
  if (R.length) { const re = f => { f.removed = now; f.due = due; f.months = 3; };
    if (pr.stage === 'fail' && pr.fail && (pr.fail.teeth || []).some(k => R.includes(k))) re(pr.fail);
    (pr.fails || []).forEach(f => { if (open(f) && (f.teeth || []).some(k => R.includes(k))) re(f); }); }
  /* review: the line is a failure line (k «fail»), never a stage key — the visit bill (finSuggest0) bills impr / deliv / tryin / rabt lines of the day */
  pr.log = (pr.log || []).concat([{ k: 'fail', at: now, by: who, note: ln }]).slice(-80);
  return { ops, pr };
}
/* layers: base + fix7b A7 (the surgeon's 3 / 4 months, ses.unc 2..7, wins) */
function cov_ready(ses, brand) { const m = Number(ses && ses.unc); if (m >= 2 && m <= 7) return addMonths(Math.round(m)); const ko = Object.keys(ses.imp || {}).some(k => (ses.imp[k] || {}).g === 'ko' || (!(ses.imp[k] || {}).g && brand === 'ko')); return addMonths(ko ? 4 : 3); }
