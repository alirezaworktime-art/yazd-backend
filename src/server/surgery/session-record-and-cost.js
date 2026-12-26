/* the record of a surgery session and what the surgery cost (planned, actual, difference) */
/* the billing rules a session was recorded with, set by the server only and kept by every correction, so a recorded invoice never changes its rule by itself:
   ci — the clinic-income shape (usesClinicIncomeRules); cio — its pontic, uncovery and healing are the clinic's only, no doctor and no share (clinicOnlyLines; owner, 2026-12-26); fxp — an implant is billed for the fixture really placed (placedImplantCharge; owner, 2026-12-25);
   rit — a re-implant of a tooth re-implanted earlier that day has its own tariff line (listReimplantsOfDay);
   axf — an All on X fixture that failed in the session is billed at the plan's tariff, as the patient's cost has it (suggestDayWorkLines);
   pl — every plan row the session did is billed at the plan tariff (billsEveryPlanRow); with it the server writes ses.rowTariffs, what each unit was charged at (buildRowTariffs).
   SESSION_RULES also has ucf (coverBaseUnits), which comes with the session from the page that priced it: a session waiting on a device with an older page keeps the old count;
   and gdp (countsDiscountByPart), from the page too and recorded only on a file that is all on that count (keepDiscountByPartMark) */
const NEW_SESSION_RULES = { ci: 1, cio: 1, fxp: 1, axf: 1, rit: 1, pl: 1 }, SESSION_RULES = Object.keys(NEW_SESSION_RULES).concat('ucf', 'gdp');
const sameSessionRules = (a, b) => SESSION_RULES.every(k => a[k] === b[k]);
function keepSessionRules(x, old) { for (const k of SESSION_RULES) { if (old[k] !== undefined) x[k] = old[k]; else delete x[k]; } if (!billsEveryPlanRow(x)) delete x.rowTariffs; return x; }
/* audit2 #1: a request whose amounts the server itself stored before (never set from a JSON request) */
const SERVER_AMOUNTS_MARK = Symbol('sgSrv');
/* the recorded session a request corrects (editSameDaySession) */
const CORRECTED_SESSION_MARK = Symbol('sgEdit'), SURGERY_BEFORE_EDIT = Symbol('sgBefore'); /* the second: the surgery record before a same-day edit */
/* audit2 M1 review: the surgery cost the server stored ({ actual, est }) on surgSave's answer, for the change log and the patient history only (a Symbol key never goes into the JSON answer) */
const SURGERY_COST_RESULT = Symbol('sgOut');
/* the page looks for this exact text (surgery/surgery-offline-session-queue.js) */
const EARLIER_SESSION_CHANGED_ERROR = 'جلسه‌های قبلی این بیمار در این فاصله اصلاح شده است؛ مبلغ جراحی دوباره حساب می‌شود.';
const DUPLICATE_SESSION_ERROR = 'برای این بیمار امروز یک جلسه‌ی جراحی با همین دندان‌ها و همین کارها ثبت شده است؛ احتمالاً دوباره ثبت می‌شود.';
async function storeSurgerySession(db, req) {
  const HOL = await loadHolidays(db); /* ex1 */
  const o = await getRow(db, req.id);
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o.queue !== 'surgery') return { ok: false, error: o.queue === 'surgdone' ? 'جراحی این بیمار پایان یافته؛ برای جلسه‌ی تازه پرسنل باید دوباره او را به جراحی بفرستند.' : 'این بیمار در کارتابل جراحی نیست.' };
  const ses = req.session || {};
  if (JSON.stringify(ses).length > 200000) return { ok: false, error: 'اطلاعات جلسه بیش از حد بزرگ است.' };
  const sg = parseJsonOr(o.surg, null) || { sessions: [] };
  sg.sessions = sg.sessions || [];
  keepDiscountByPartMark(ses, sg.sessions); /* the page's mark of the count its amount was worked out with (ses.gdp) is recorded only on a file that is all on that count */
  if (sg.sessions.length >= 40) return { ok: false, error: 'تعداد جلسه‌های این بیمار بیش از حد است.' };
  /* td1 (owner, 2026-12-14): a session identical to the last one of the same day (same implant teeth and the same work in every section) is probably
     recorded twice: it needs a yes (dupOk). A later session with other work is never asked. */
  { const L = sg.sessions[sg.sessions.length - 1], on = v => Array.isArray(v) ? v.slice() : Object.keys(v || {}).filter(k => v[k]);
    const fp = x => { const S = (x && x.s && typeof x.s === 'object') ? x.s : {}, w = Object.keys(S).sort().map(id => { const y = S[id] || {}; const u = on(y.sel).concat(on(y.isel)).sort(); const jc = y.jc && typeof y.jc === 'object' ? Object.values(y.jc).filter(Boolean).join('') : ''; return u.length || jc ? id + ':' + u.join(',') + (jc ? '/' + jc : '') : ''; }).filter(Boolean);
      return Object.keys((x && x.imp && typeof x.imp === 'object') ? x.imp : {}).sort().join(',') + '|' + w.join(';'); };
    if (L && !req.dupOk && L.savedAt && tehranDay(Date.parse(L.savedAt)) === tehranDay() && fp(L) !== '|' && fp(L) === fp(ses)) return { ok: false, dup: 1, error: DUPLICATE_SESSION_ERROR }; }
  sg.sessions.push(Object.assign({}, ses, { n: sg.sessions.length + 1, savedAt: nowIso(), ...NEW_SESSION_RULES, rowTariffs: req[SERVER_AMOUNTS_MARK] ? ses.rowTariffs : buildRowTariffs(parseJsonOr(o.data, {}) || {}, ses, req[CORRECTED_SESSION_MARK], true) }, req.sendId ? { sid: trimToLength(req.sendId, 80) } : {})); /* sid: surgSaveAgain; td4: recorded by this server — billed in the clinic-income shape (usesClinicIncomeRules) */
  const cd0 = sg.m52d ? Number(sg.m52d.amt) || 0 : 0; unfitSurgeryDiscount(sg);
  const amt = v => { const n = Math.round(Number(toEnglishDigits(v))); return Number.isFinite(n) && n >= 0 && n <= 1e13 ? n : NaN; };
  sg.actual = amt(req.actual); sg.planned = Number(o.total) > 0 ? Number(o.total) : amt(req.planned); sg.brand = trimToLength(req.brand, 4);
  if (!Number.isFinite(sg.actual) || !Number.isFinite(sg.planned)) return { ok: false, error: 'مبلغ‌های جلسه نامعتبر است.' };
  /* audit2 #1 (raw 11): the surgery login gets the plan without the money keys (hideMoney: no uncover fee, general discount, guide), so its own
     «actual» / «planned» are both short of them. The money is worked out here from the full stored plan: the stored total, moved by the tablet's
     difference in work only, and the uncover fee of every implant unit placed more / fewer than planned (getUncoverCostAdjustment). Such an amount is marked
     (est) — the person who settles counts it again from the full record. */
  if (req[SERVER_AMOUNTS_MARK] && req[SERVER_AMOUNTS_MARK].est) sg.est = 1; else delete sg.est; /* audit2 M1 review: an amount the server puts back keeps its estimate mark */
  /* merge with rcp1 (owner, 2026-12-11): the surgery login now gets the uncovery fee, guide and global discount (hideMoney), so a page that says so
     (pm: priced with the plan's money keys) sends the full cost — taken as main does (planned = the stored total); only a request without pm (an older
     page / offline queue saved before) is worked out here */
  if (req._role === 'surgery' && !req.pm && !req[SERVER_AMOUNTS_MARK] && Number(o.total) > 0 && Number.isFinite(amt(req.planned))) { const cq = Math.min(100, Math.max(0, Number(req.cq) || 0));
    sg.actual = Math.max(0, Math.round(Number(o.total) + sg.actual - amt(req.planned) + getUncoverCostAdjustment(parseJsonOr(o.data, {}) || {}, sg.sessions.filter(s => !(s && s.arc)), cq))); sg.est = 1; }
  /* a paper file: its own work (the stored total) is not in the page's plan, so the page's amounts are both short of it; it stays in the cost of the file */
  else if (sg.arc && !req[SERVER_AMOUNTS_MARK] && Number(o.total) > 0 && Number.isFinite(amt(req.planned))) sg.actual = Math.max(0, Math.round(Number(o.total) + sg.actual - amt(req.planned)));
  /* td3 #12: the prosthesis part inside «actual» (the sessions carry the plan's crowns too, priced by the page); the settlement of a surgery not
     finished yet asks only for the rest (finance/patient-balance surgeryDoneCost). A request without it (an older page) leaves it out: the old rule. */
  { const p = req.prs === undefined || req.prs === null || req.prs === '' ? NaN : amt(req.prs); if (Number.isFinite(p)) sg.prs = Math.min(p, sg.actual); else delete sg.prs; }
  /* a session corrected while this sheet was open (or waited in the offline queue): its new contents are in the file, so its amount is kept too; an older page sends no «seen» */
  /* the cash discount is rounded over the whole surgery amount, so what a correction moved cannot be added to it exactly here: a page that can count again (rc) is
     told that an earlier session, or the plan, is not the one it read, nothing is recorded, and it sends the amount of the sessions as they are now */
  { const prev = sg.sessions.slice(0, -1); if (req.rc && (surgSeenErr(req.seen, { sessions: prev }) || planChangedSinceRead(req.seen, parseJsonOr(o.data, {})))) return { ok: false, error: EARLIER_SESSION_CHANGED_ERROR };
    const mv = surgMovedSince(req.seen, sg, prev); if (mv.x) sg.actual = Math.max(0, sg.actual + mv.x); const full = amt(req.prsFull);
    /* a share the page had cut (below its uncut one, prsFull) is cut less, or more, by what a count or a tariff moved the surgery work since; an uncut one stays */
    if (sg.prs !== undefined) sg.prs = Math.min(Math.max(0, (mv.c && Number.isFinite(full) && sg.prs < full ? Math.min(full, sg.prs + mv.c) : sg.prs) + mv.p), sg.actual); }
  sg.lastDay = tehranDay(); delete sg.dis;
  let settle = o.settle || '', queue = 'surgpart';
  const fin0 = String(sg.finishedAt || ''); /* audit2 review: the end of the last surgery run — splitRemovedAndKeptImplants looks only at the sessions after it */
  if (req.finish) { sg.finished = true; sg.finishedAt = nowIso(); sg.diff = sg.actual - sg.planned; queue = 'surgdone'; const nd = sg.diff - (Number(sg.settledDiff) || 0); settle = nd ? 'pending' : (o.settle === 'done' ? 'done' : ''); }
  /* the cash discount of the surgery part follows the work done; a session put back as it was brings its own amounts back */
  if (req[SERVER_AMOUNTS_MARK]) for (const k of ['m52d', 'waived']) { if (!(k in req[SERVER_AMOUNTS_MARK])) continue; const v = req[SERVER_AMOUNTS_MARK][k]; if (v === undefined) delete sg[k]; else sg[k] = v; }
  else if (req.finish || req[CORRECTED_SESSION_MARK]) await refitSurgeryDiscount(db, o, sg, fin0); /* a new session of a surgery not finished: at its end */
  const cd1 = sg.m52d ? Number(sg.m52d.amt) || 0 : 0;
  const fgCut = req[SURGERY_BEFORE_EDIT] ? await fitForgivenToCost(db, o, req[SURGERY_BEFORE_EDIT], sg) : 0; if (fgCut) settle = (Number(sg.diff) || 0) - (Number(sg.settledDiff) || 0) ? 'pending' : (Number(sg.diff) ? 'done' : '');
  if (JSON.stringify(sg).length > 1500000) return { ok: false, error: 'اطلاعات جراحی این بیمار بیش از حد بزرگ است.' };
  const ops = [db.prepare('UPDATE plans SET surg=?, surgN=?, queue=?, settle=?, updatedAt=?, surgAt=? WHERE id=?').bind(JSON.stringify(sg), sg.sessions.length, queue, settle, nowIso(), o.surgAt || nowIso(), o.id), ...await keepHealingPrice(db, o, sg, req.hp), ...(fgCut ? [forgivenCutEvent(db, o.id, fgCut, trimToLength(req.by || ses.by, 60), req._role || '')] : []), bumpQueueVersion(db)];
  if (cd0 !== cd1 && !req[CORRECTED_SESSION_MARK] && !req[SERVER_AMOUNTS_MARK]) ops.push(prepareDiscountRefitEvent(db, o.id, { was: cd0, amt: cd1 }, trimToLength(req.by || ses.by, 60), req._role || '', req.finish ? 'پایان جراحی' : 'ادامه‌ی جراحی')); /* an edit writes its own (editSameDaySession) */
  // stock: every implant placed takes one fixture (and its cover / healing) out of the store
  let used = 0;
  for (const k of Object.keys(ses.imp || {}).slice(0, 40)) {
    const m = ses.imp[k] || {}, by = trimToLength(ses.by, 60), nt = 'دندان ' + trimToLength(k, 4);
    if (m.b && m.d && m.l) { const it = await findOrCreateStockItem(db, { kind: 'fix', b: m.b, sys: m.sys, d: m.d, l: m.l }); if (m.src === 'loan') ops.push(...buildStockMoveOps(db, it.id, 0, 'loan', by, nt + ' — فیکسچر امانی/شخصی، از انبار کم نشد', o.id, o.name)); else { ops.push(...buildStockMoveOps(db, it.id, -1, 'use', by, nt, o.id, o.name)); if (m.rs === 'fail' && Number(m.rep)) { const s2 = getReplacementFixtureItem(m), it2 = s2 ? await findOrCreateStockItem(db, s2) : it; ops.push(...buildStockMoveOps(db, it2.id, -1, 'use', by, nt + ' — فیکسچر دوم (فیل اولیه، کاشت دوباره همان جلسه)', o.id, o.name)); } } used++; } /* ex1 */
    if ((m.ht === 'heal' || m.ht === 'cover') && m.b) { const it = await findOrCreateStockItem(db, { kind: m.ht, b: m.b, sys: m.sys, d: m.hs || '-' }); ops.push(...buildStockMoveOps(db, it.id, -1, 'use', by, nt, o.id, o.name)); used++; }
  }
  if (used) ops.push(bumpInventoryVersion(db));
  // follow-ups for reception: post-op calls/visits and the uncovering appointment
  const pd = parseJsonOr(o.data, {}), ph = trimToLength((pd.h || {}).phone, 30), day = n => tehranDay(Date.now() + n * 864e5), now = nowIso();
  const AUTO_APPT = { suture: ['suture', 'کشیدن بخیه'], uncover: ['uncover', 'آنکاوری ایمپلنت‌ها'], impr: ['impr', 'قالب‌گیری'] };
  const openT = await db.prepare(`SELECT id, kind, due, info FROM tasks WHERE plan=? AND done=0 AND kind IN ('suture','uncover','impr')`).bind(o.id).all();
  const openOf = k => openT.results.find(t => t.kind === k);
  const addTask = (kind, due, info) => { if (kind !== 'numb') due = shiftToWorkingDay(due, HOL); const tid = uuid(); ops.push(db.prepare('INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,\'\',\'\',\'\',?,?)').bind(tid, o.id, o.name, ph, kind, due, now, trimToLength(info, 300)));
    const A = Object.prototype.hasOwnProperty.call(AUTO_APPT, kind) ? AUTO_APPT[kind] : null; if (A) ops.push(db.prepare('INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,task) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(uuid(), o.id, o.name, ph, due, '', kind === 'numb' || kind === 'week' ? 10 : 30, A[0], trimToLength((pd.h || {}).doc, 80), A[1] + (kind === 'uncover' && info ? ' — دندان ' + info : ''), 'set', '', now, 'خودکار', tid)); };
  const impK = Object.keys(ses.imp || {}).filter(k => !((ses.imp[k] || {}).rs === 'fail' && !Number((ses.imp[k] || {}).rep))) /* ex1: removed, not re-placed */;
  let prW = null; /* the prosthesis record this session writes */
  { const pr0 = o.pros ? parseJsonOr(o.pros, null) : null;
    const F0 = (pr0 && pr0.stage === 'fail' && pr0.fail && pr0.fail.teeth) || [];
    if (F0.length && impK.length && !F0.some(k => impK.includes(k))) { /* only other teeth were placed: the prosthesis stays stopped, its doctor decides */
      keepStoppedForDoctorDecision(pr0, impK, getProsthesisType(pr0) === 'aox' && !Number(ses.unc) ? addMonths(4) : cov_ready(ses, req.brand), ses.by);
      prW = pr0; ops.push(bumpQueueVersion(db)); }
    else if (pr0 && pr0.stage === 'fail' && impK.length /* audit2 #20: only an implant that stayed in */) { const t0 = getProsthesisType(pr0), s0 = getProsthesisPath(t0)[0], at0 = nowIso();
      /* some of the failed teeth placed: the others go on as an open failure of their own (not abutments; booking: closeReimplantedFailures) */
      const f0 = Object.assign({}, pr0.fail || {}); delete f0.ask; const back = (f0.teeth || []).some(k => impK.includes(k)) ? splitTeethFromFailure(f0, impK) : null;
      if (back) { Object.assign(f0, { cont: 1, stage: s0 }); (f0.teeth || []).forEach(k => { if (pr0.map && pr0.map[k]) { f0.map = Object.assign({}, f0.map, { [k]: pr0.map[k] }); delete pr0.map[k]; } }); }
      pr0.fails = (pr0.fails || []).concat(back ? [f0] : [], [Object.assign(back || f0, { end: at0, res: 'reimp' })]).slice(-10); delete pr0.fail; delete pr0.prev; delete pr0.after; delete pr0.wait; pr0.redo = {};
      pr0.stage = s0; pr0.at = at0; pr0.ready = t0 === 'aox' && !Number(ses.unc) ? addMonths(4) : cov_ready(ses, req.brand); pr0.log = (pr0.log || []).concat([{ k: s0, at: at0, by: trimToLength(ses.by, 60), note: 'کاشت دوباره؛ مراحل پروتز از اول شروع شد' }]).slice(-80);
      prW = pr0; ops.push(...await buildRemovalTaskUpdateOps(db, o.id, pr0, back ? back.teeth : f0.teeth || [], 'کاشت دوباره انجام شد')); } }
  const gone = splitRemovedAndKeptImplants(sg, fin0);
  if (req.finish && !o.pros && gone.kept.length) prW = createProsthesisCase(o, ses, cov_ready(ses, req.brand), ses.by, 'پایان جراحی؛ دوره‌ی جوش خوردن ایمپلنت');
  if (req.finish) { const e = await buildRemovedImplantOps(db, o, prW || (o.pros ? parseJsonOr(o.pros, null) : null), gone.gone, ses.by, ses, false); ops.push(...e.ops); if (e.pr) prW = e.pr; }
  if (prW) ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(prW), o.id));
  if (!req.finish && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(o.id).first())) addTask('book', day(0), 'cont');
  const FU = { numb: 1, week: 7, suture: 14 };
  [...new Set([...(Array.isArray(ses.fu) ? ses.fu : [])])].forEach(k => { if (typeof k === 'string' && Object.prototype.hasOwnProperty.call(FU, k)) { const ex = k === 'suture' ? openOf('suture') : null; if (ex && Math.abs((Date.parse(ex.due + 'T12:00:00Z') - Date.parse(day(FU[k]) + 'T12:00:00Z')) / 864e5) <= 7) return; addTask(k, day(FU[k]), ''); } });
  const cov = impK.filter(k => (ses.imp[k] || {}).ht === 'cover'), heal = impK.filter(k => (ses.imp[k] || {}).ht !== 'cover');
  const koOf = ks => ks.some(k => ses.imp[k].g === 'ko' || (!ses.imp[k].g && req.brand === 'ko'));
  const mo = ses.unc !== undefined ? (Number(ses.unc) >= 2 && Number(ses.unc) <= 7 ? Math.round(Number(ses.unc)) : 0) : 0;
  const merge = (kind, due, teeth) => { const ex = openOf(kind); if (ex) { const set = new Set(String(ex.info || '').split(',').filter(Boolean)); teeth.forEach(t => set.add(t)); const d2 = ex.due && ex.due > due ? ex.due : due; ops.push(db.prepare('UPDATE tasks SET due=?, info=? WHERE id=?').bind(d2, [...set].join(','), ex.id), db.prepare(`UPDATE appts SET day=? WHERE task=? AND st='set' AND COALESCE(time,'')=''`).bind(d2, ex.id) /* a visit booked for an hour stays */); } else addTask(kind, due, teeth.join(',')); };
  const aoxM = detectProsthesisType(o, ses) === 'aox' ? 4 : 0;
  ops.push(...await uncoverOps(db, o, ses, mo || aoxM || (koOf(cov) ? 4 : 3), HOL, now));
  if (heal.length && !cov.length && !(prW && prW.stage === 'fail') /* a stopped prosthesis has no impression yet */) merge('impr', addMonths(mo || aoxM || (koOf(heal) ? 4 : 3)), heal);
  await db.batch(ops);
  return { ok: true, n: sg.sessions.length, finished: !!req.finish, settle, [SURGERY_COST_RESULT]: { actual: sg.actual, est: sg.est ? 1 : 0, cd: sg.m52d ? 1 : 0, fgCut } };
}

/* ---------- m45a (owner, 2026-11-17): surgery day — (1) the session keeps the suture kind (ses.sut: no / abs / non); (2) a «سرجیکال گاید» row of
   «سایر درمان‌ها» without an amount (the surgery tablet does not know the tariffs) gets the manager's tariff × jaws, added to the session cost;
   (3) a finished surgery whose cost is far from the plan (more than 30% and more than 5,000,000) leaves a line in the patient's history. ---------- */
const SURGICAL_GUIDE_LABEL = 'سرجیکال گاید';
/* a guide the plan already charges (pay.sgdj / sgda) is not charged again on the surgery day: the jaws of a guide row, and those of the plan */
const GUIDE_JAW = { U: 'فک بالا', L: 'فک پایین' };
const guideRowJaws = t => /هر دو/.test(t) ? ['U', 'L'] : /پایین/.test(t) ? ['L'] : ['U'];
const planGuideJaws = d => { const g = readSurgicalGuide(d); return !g ? [] : g.j === 'B' ? ['U', 'L'] : [g.j]; };
