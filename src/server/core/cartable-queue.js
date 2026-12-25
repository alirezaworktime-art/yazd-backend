/* the cartable of each role: its lists, its cache and the hash that says whether it changed */
/* FNV-1a hash of a role's queue */
const hashQueueText = t => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36) + t.length.toString(36); };
/* the queue of a cartable. The «same» answer skips every part after the two background updates; the parts that follow the cached list run on every full answer.
   The version carries the Tehran day: the lists are the day's, so the first poll after midnight is never «same». */
async function getCartableQueue(db, ver, role) {
  try { await processMissedSameDaySurgeries(db); } catch (e) { console.error('fx7a tick', e && e.message); }
  await makeEarlierCashDiscountsExact(db); /* only after a failure at the start */
  try { await addMissingReconfirmTasks(db); } catch (e) { console.error('a2 reconf', e && e.message); }
  const td = tehranDay(), v = ((await kvGet(db, 'qver')) || '0') + '.' + td, sv = (await kvGet(db, 'sver')) || '0';
  if (ver && String(ver) === v) return { ok: true, same: true, ver: v, sv };
  const ck = role + '|' + v, hit = QUEUE_CACHE.get(ck);
  let r;
  if (hit && Date.now() - hit.t < 20000) r = hit.r;
  else {
    const r0 = await buildCartableQueue(db, v, sv, role, td);
    if (role === 'staff' || role === 'surgery') { try { r0.pref = await listProsthesisReferrals(db, td); } catch (e) { r0.pref = []; } }
    if (role === 'staff') { try { r0.psess = await listTodayProsthesisSessions(db, td); } catch (e) { r0.psess = []; } }
    if (QUEUE_CACHE.size > 30) QUEUE_CACHE.clear();
    QUEUE_CACHE.set(ck, { t: Date.now(), r: r0 });
    r = r0;
  }
  /* fix6a: prosthesis at «لابراتوار» with no lab order (surgery: without phone) */
  if (r && r.ok !== false && !r.same && (role === 'staff' || role === 'surgery')) { try { const L = await listPatientsWithoutLabOrder(db); if (role === 'surgery') r.labNeed = L.map(x => { const y = Object.assign({}, x); delete y.phone; return y; }); else r.f6no = L; } catch (e) { console.error('fix6a noOrd', e && e.message); } }
  /* fix6b A4: every plan the client opens carries its version */
  try { if (r && Array.isArray(r.items)) r.items.forEach(it => { const d = it.data; if (d && typeof d === 'object') d._v = String(d.updatedAt || ''); }); } catch (e) { }
  /* earlier plans whose amount before the cash discount this page has to work out (answerPlansBeforeDiscount) */
  if (role === 'staff' || role === 'consultant') { const L = await listPlansAskedBeforeDiscount(db); if (L.length) r = Object.assign({}, r, { discAsk: L }); else if (r && r.discAsk) { r = Object.assign({}, r); delete r.discAsk; } }
  try { /* fix7a R8: the consultant's note when the plan came back to the plan doctor */
    if (r && Array.isArray(r.items) && ['doctor', 'staff', 'manager'].includes(role)) { const ids = r.items.filter(x => x.queue === 'waiting' || x.queue === 'reviewing').map(x => x.id);
      if (ids.length) { const b = await db.prepare(`SELECT id, json_extract(data,'$.fx7back.note') n, json_extract(data,'$.fx7back.by') w FROM plans WHERE id IN (${ids.map(() => '?').join(',')}) AND json_valid(data) AND json_extract(data,'$.fx7back.at')=queuedAt`).bind(...ids).all();
        const m = {}; b.results.forEach(x => m[x.id] = (x.n || '') + (x.w ? ' (' + x.w + ')' : '')); r.items.forEach(x => { if (m[x.id]) x.back = m[x.id]; else delete x.back; }); } }
  } catch (e) { console.error('fx7a back', e && e.message); }
  return r;
}
/* perf1: the version moves with every write in the clinic. When nothing this role is shown changed, the page gets the short «same» answer with the new
   version instead of all its rows. Called on the finished answer (after finishMoneyInAnswer), so the hash covers everything the page shows, and the day.
   req.qhash = the hash of what the page shows; a page from before this sends qh (it does not take the new version over) and gets the full answer. */
function queueReply(r, qhash) {
  if (!r || r.ok === false || r.same) return r;
  const qh = hashQueueText(JSON.stringify(Object.assign({}, r, { ver: String(r.ver).split('.')[1], sv: '' })));
  return qhash && qhash === qh ? { ok: true, same: true, ver: r.ver, sv: r.sv, qh } : Object.assign({}, r, { qh });
}
const QUEUE_CACHE = new Map(), STATS_CACHE = { t: 0, r: null };
/* the full answer of a cartable: the queue rows of the role, then what each cartable shows on them */
async function buildCartableQueue(db, v, sv, role, td) {
  if (role === 'staff') await refreshPatientFlow(db);
  const r = await readCartableQueue(db, v, sv, role, td);
  await addPastApptsWithoutHour(db, r, role, td);
  await addSurgeryDebtToBookings(db, r, role, td);
  await addRemainingDebtToImpressionAppts(db, r, role, td);
  await addProsthesisDebtToAppts(db, r, role, td);
  await addChequeDifferences(db, r, role);
  await addCurrentDebtToSurgeryCards(db, r, role);
  await hideClosedFilesFromQueue(db, r);
  leaveSettlementsToReception(r, role);
  await addReceptionBalances(db, r, role);
  await addBalanceBadges(db, r, role);
  await addChequeAlarms(db, r, role);
  return r;
}
async function readCartableQueue(db, v, sv, role, td) {
  const want = ROLE_QUEUES[role] || [];
  let sql = `SELECT * FROM plans WHERE queue IN (${want.map(() => '?').join(',')})`, args = want.slice();
  if (role === 'staff' || role === 'manager') { sql += ` OR (queue='done' AND doneDay=?)`; args.push(td); }
  if (role === 'consultant') sql += ` OR settle='pending'`;
  // surgery assistant also sees every approved plan whose surgery has not started yet, to start it directly
  if (role === 'staff' || role === 'manager') { sql += ` OR (queue IN ('surgdone','surgpart') AND json_valid(surg) AND json_extract(surg,'$.lastDay')>=? AND json_extract(surg,'$.dis') IS NULL)`; args.push('2026-10-18'); /* m45b: no 60-day limit */
    /* perf2 */ sql = `SELECT * FROM plans WHERE rowid IN (SELECT rowid FROM plans WHERE queue IN (${want.map(() => '?').join(',')})) UNION ALL SELECT * FROM plans WHERE queue='done' AND doneDay=? UNION ALL SELECT * FROM plans WHERE queue IN ('surgdone','surgpart') AND json_valid(surg) AND (json_extract(surg,'$.dis') IS NULL)=1 AND json_extract(surg,'$.lastDay')>=?`; }
  const { results } = await db.prepare(sql).bind(...args).all();
  const items = results.map(o => {
    const d = parseJsonOr(o.data, {}), h = d.h || {};
    const it = { id: o.id, name: o.name, nid: o.nid, fno: h.file ? String(h.file) : '', phone: h.phone || '', age: h.age || '', date: h.date || '', asst: h.asst || '', city: h.city || '', ref: h.ref || '', pOnly: h.pOnly ? 1 : 0, iOnly: h.iOnly ? 1 : 0, oOnly: h.oOnly ? 1 : 0, note: d.note || '', med: d.med || null,
      status: o.status, queue: o.queue, queuedAt: o.queuedAt || '', doneAt: o.doneAt || '', consultAt: o.consultAt || '',
      jalali: o.jalali, emailStatus: o.emailStatus, pdfName: o.fileName, edits: Number(o.edits) || 0,
      surgAt: o.surgAt || '', surgN: Number(o.surgN) || 0, settle: o.settle || '' };
    if (o.status === 'modified' && d.fx4chg) it.fx4w = 1; /* audit2 #33: changed after it was confirmed; the consultant has to confirm it again */
    if (role === 'surgery') it.data = d;
    if (role === 'staff' && (o.queue === 'surgdone' || o.queue === 'surgpart')) { const g = parseJsonOr(o.surg, {}) || {}; it.sg = { lastDay: g.lastDay || '', dis: g.dis || null, rxAt: '' }; }
    else if (role !== 'staff' && role !== 'manager' && o.queue !== 'done') it.data = d;
    if (role === 'consultant' && it.data && cashDiscountTurnsExact(o.status, d, parseJsonOr(o.surg, null), Number(o.total) || 0)) d._discountTurnsExact = 1; /* the open form counts its cash discount to the toman (markPlanExactAmounts) */
    if (role === 'manager') { it.phone = ''; it.nid = ''; }
    if (it.data && (role === 'surgery' || role === 'doctor')) it.data = hideMoney(it.data, role);
    if ((role === 'surgery' && !it.wait) || o.settle === 'pending') it.surg = parseJsonOr(o.surg, null);
    return it;
  });
  if (role === 'staff' || role === 'manager') { /* audit2 #7: qdOk = «حذف از صف» would work (the same rule as queueDelete: queued, untouched); the server still checks on the press */
    const W = results.filter(o => o.queue === 'waiting'), c = W.filter(o => { const d = parseJsonOr(o.data, {}) || {}; return (o.status || '') === 'queued' && !o.lost && !d.s && !d.sx && !d.fx7back && !d.lost; }).map(o => String(o.id));
    const T = c.length ? await findPlansWithActivity(db, c) : new Set(), C = new Set(c); items.forEach(x => { if (x.queue === 'waiting') x.qdOk = C.has(String(x.id)) && !T.has(String(x.id)) ? 1 : 0; }); }
  const extra = {};
  if (role === 'staff') { const ids = items.filter(x => x.sg).map(x => x.id); if (ids.length) { const rx = await db.prepare(`SELECT plan, MAX(at) at FROM rxlog WHERE plan IN (${ids.map(() => '?').join(',')}) GROUP BY plan`).bind(...ids).all(); const m = {}; rx.results.forEach(r => m[r.plan] = r.at); items.forEach(x => { if (x.sg) x.sg.rxAt = m[x.id] || ''; }); } }
  if (role === 'staff' || role === 'consultant') {
    /* audit2 #30: the phone is the plan's current mobile (a number corrected after the task was made); #33: fx4w = the plan changed after it was confirmed and waits for the consultant */
    const t = await db.prepare(`SELECT t.id, t.plan, t.name, COALESCE(substr(NULLIF(json_extract(p.data,'$.h.phone'),''),1,30), t.phone) phone, t.kind, t.due, t.done, t.doneAt, t.note, t.info, (p.status='modified' AND json_extract(p.data,'$.fx4chg') IS NOT NULL) fx4w FROM tasks t LEFT JOIN plans p ON p.id=t.plan AND json_valid(p.data) WHERE (t.done=0 AND t.due<=?) OR t.doneAt>=? ORDER BY t.due`).bind(addDays(60), new Date(Date.now() - 864e5).toISOString()).all();
    t.results.forEach(x => { if (!Number(x.fx4w)) delete x.fx4w; else x.fx4w = 1; });
    extra.tasks = t.results.filter(x => role === 'consultant' ? CONS_KINDS[x.kind] : true);
  }
  if (role === 'staff' || role === 'surgery' || role === 'manager') {
    const a = await db.prepare(`SELECT ${APPT_COLS} FROM appts WHERE day>=? AND day<=? AND st<>'cancel' ORDER BY day, time`).bind(td, addDays(1)).all();
    if (role === 'manager') a.results.forEach(x => { x.phone = ''; });
    extra.appts = role === 'surgery' ? a.results.filter(x => x.day === td && x.kind !== 'visit' && x.kind !== 'other' && isAppointmentVisibleToSurgeon(x)) : a.results;
  }
  if (role === 'consultant') {
    const c = await db.prepare(`SELECT id, plan, name, kind, part, amount, due, no, bank, st FROM pays WHERE kind='chq' AND st IN ('wait','bounce') AND due<=? ORDER BY due`).bind(addDays(7)).all();
    extra.chq = c.results;
    extra.rfd = (await db.prepare(`SELECT id, plan, name, amount, note, at, by FROM refunds WHERE st='open' ORDER BY at`).all()).results;
    const u = await db.prepare(`SELECT id, name, data, lost, total FROM plans WHERE queue='undecided'`).all();
    extra.und = u.results.map(o => ({ id: o.id, name: o.name, phone: (parseJsonOr(o.data, {}).h || {}).phone || '', lost: parseJsonOr(o.lost, {}), total: Number(o.total) || 0 }));
  }
  if (role === 'staff' || role === 'consultant') {
    const ik = await db.prepare(`SELECT tok, name, phone, data, filledAt, created, st FROM intake WHERE st IN ('new','filled') AND exp > ? ORDER BY created DESC LIMIT 200`).bind(nowIso()).all();
    extra.intake = ik.results.map(x => ({ tok: x.tok, st: x.st, name: x.name || '', phone: x.phone || '', at: x.filledAt || x.created, p: x.st === 'filled' ? (parseJsonOr(x.data, {}).p || null) : null }));
  }
  if (role === 'surgery') {
    const ln = await db.prepare(`SELECT id, name, pros FROM plans WHERE pros IS NOT NULL AND json_valid(pros) AND json_extract(pros,'$.stage')='lab' AND COALESCE(queue,'') NOT IN ('lost')`).all();
    const ol = new Set((await db.prepare(`SELECT DISTINCT plan FROM labs WHERE st NOT IN ('done','cancel')`).all()).results.map(x => x.plan));
    extra.labNeed = ln.results.filter(o => !ol.has(o.id)).map(o => { const pr = parseJsonOr(o.pros, {}) || {}; return { id: o.id, name: o.name, days: pr.at ? Math.floor((Date.now() - Date.parse(pr.at)) / 864e5) : 0, after: pr.after || '', redo: pr.after && pr.redo ? (pr.redo[pr.after] || 0) : 0, repair: pr.repair ? 1 : 0, type: getProsthesisType(pr) }; });
    extra.prosDec = await listUndecidedProsthesisPatients(db, td);
  }
  if (role === 'staff') {
    try { extra.fnext = await getNextFileNumber(db); } catch (e) { extra.fnext = ''; }
    extra.past = (await db.prepare(`SELECT ${APPT_COLS} FROM appts WHERE st='set' AND day<? AND day>=? AND time<>'' ORDER BY day, time`).bind(td, addDays(-30)).all()).results;
    extra.pidle = await listIdleProsthesisPatients(db, td);
    extra.labLate = (await db.prepare(`SELECT l.id, l.plan, l.name, l.st, l.due FROM labs l LEFT JOIN plans p ON p.id=l.plan WHERE l.st IN ('new','recv','making','redo') AND l.due<>'' AND l.due<? AND NOT (p.pros IS NOT NULL AND json_valid(p.pros) AND COALESCE(json_extract(p.pros,'$.stage'),'') IN ('pause','fail')) ORDER BY l.due`).bind(td).all()).results;
    const sa = (extra.appts || []).filter(a => a.plan && SURGERY_APPOINTMENT_KINDS.includes(a.kind) && a.st === 'set'); const sids = [...new Set(sa.map(a => a.plan))];
    if (sids.length) { const q = sids.map(() => '?').join(','); const [sg, pc] = await db.batch([db.prepare(`SELECT id, sign FROM plans WHERE id IN (${q})`).bind(...sids), db.prepare(`SELECT plan, COUNT(*) n FROM pays WHERE plan IN (${q}) AND st<>'del' GROUP BY plan`).bind(...sids)]);
      const S = {}; sg.results.forEach(x => S[x.id] = !!x.sign); const P = {}; pc.results.forEach(x => P[x.plan] = x.n); sa.forEach(a => { if (!S[a.plan]) a.nosign = 1; if (!P[a.plan]) a.nopay = 1; }); }
    const s = await db.prepare(`SELECT id, name, total, data, surg FROM plans WHERE settle='pending'`).all();
    const M = await loadPlansWithMoney(db, s.results.map(o => o.id)); extra.settle = [];
    for (const o of s.results) { const sg = parseJsonOr(o.surg, {}) || {}, b = M[o.id] ? await loadPatientBalance(db, M[o.id]) : null, x = { id: o.id, name: o.name, phone: (parseJsonOr(o.data, {}).h || {}).phone || '', ...splitOpenSurgeryDifference(o, (Number(sg.diff) || 0) - (Number(sg.settledDiff) || 0), b), at: sg.finishedAt || '' };
      /* a part of it (or all) was paid already: due = what is still to be received */
      if (x.diff > 0 && !x.allPros && b) { const due = b.rfOpen > 0 ? x.diff : surgeryDifferenceToCollect(o, b); if (due < x.diff) x.due = due; }
      extra.settle.push(x); }
  }
  const key = role === 'consultant' ? (x => x.consultAt || x.queuedAt) : role === 'surgery' ? (x => x.surgAt || x.queuedAt) : (x => x.queuedAt);
  items.sort((a, b) => key(a) < key(b) ? -1 : 1);
  return Object.assign({ ok: true, ver: v, sv, items }, extra);
}
/* automatic appointments without an hour whose day passed are listed with the unresolved past visits */
async function addPastApptsWithoutHour(db, r, role, td) {
  if (role === 'staff' && r && Array.isArray(r.past)) { try { const add = (await db.prepare(`SELECT ${APPT_COLS} FROM appts WHERE st='set' AND day<? AND day>=? AND COALESCE(time,'')='' ORDER BY day LIMIT 300`).bind(td, addDays(-30)).all()).results; const have = new Set(r.past.map(a => a.id)); r.past = r.past.concat(add.filter(a => !have.has(a.id))); } catch (e) { console.error('fix7b past', e && e.message); } }
}
/* the automatic follow-ups of the patients, at most once a minute (reception's page asks for the queue all day) */
async function refreshPatientFlow(db) {
  if (Date.now() - LAST_FOLLOW_UP_RUN_AT > 60000) { LAST_FOLLOW_UP_RUN_AT = Date.now(); try { await runAutomaticFollowUps(db); } catch (e) { console.error('m53a tick', e && e.message); } }
}
/* a closed file leaves the cartables; its money work stays, marked m54cl */
async function hideClosedFilesFromQueue(db, r) {
  try { if (r && r.ok) { const CL = await loadClosedFileIds(db); if (CL.length) { const S = new Set(CL);
    const PS = Array.isArray(r.tasks) && r.tasks.some(x => x && x.kind === 'nodis' && S.has(x.plan)) ? new Set((await db.prepare("SELECT id FROM plans WHERE COALESCE(settle,'')='pending' AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(CL)).all()).results.map(x => x.id)) : new Set();
    for (const k of Object.keys(r)) { const L = r[k]; if (!Array.isArray(L) || !L.length || typeof L[0] !== 'object' || !L[0]) continue;
      r[k] = L.filter(x => { if (!x) return true; if (k === 'items') return !(S.has(x.id) && !ACTIVE_PATIENT_QUEUES.includes(x.queue || ''));
        const cl = S.has(x.plan) || (x.plan === undefined && S.has(x.id)); if (!cl) return true;
        if (CLOSED_FILE_KEPT_LISTS[k] || (k === 'tasks' && isMoneyTask(x.kind, PS.has(x.plan) ? 'pending' : ''))) { x.m54cl = 1; return true; } return false; }); } } } } catch (e) { console.error('m54a closed', e && e.message); }
}
/* owner, 2026-11-18: patients whose surgery cost difference waits for settlement belong to reception's cartable, not the consultant's:
   the consultant's queue does not carry them (unless the patient is in the consultant's own queue for a plan). Reception already has the list
   «تسویه‌ی اختلاف جراحی» and the full settlement form. */
function leaveSettlementsToReception(r, role) {
  try { if (role === 'consultant' && r && r.ok && Array.isArray(r.items)) r.items = r.items.filter(x => !(x && x.settle === 'pending' && x.queue !== 'consult' && x.queue !== 'consulting')); } catch (e) { console.error('m54b', e && e.message); }
}
