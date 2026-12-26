/* reception's entries: admission, editing it, reopening a file, deleting an untouched admission */
/* new course: the new file remembers the old one and the old one lists the new */
/* a new admission. The link between the old and the new course is also written when the file was already there, i.e. on a repeated send. */
async function queueAdd(db, p, id, by) {
  const prev = trimToLength(p && p.prev, 60); /* ex1 c): read before the patient is cleaned */
  p = cleanPatient(p);
  { const e = getPatientPhoneError(p); if (e) return { ok: false, error: e }; }
  id = trimToLength(id, 60) || uuid();
  if (!(await getRow(db, id))) {
    const now = nowIso();
    const o = { id, name: p.name, nid: p.nid, status: 'queued', total: 0, edits: 0, createdAt: now, updatedAt: now, queue: 'waiting', queuedAt: now,
      data: JSON.stringify({ h: { name: p.name, nid: p.nid, date: p.date, phone: p.phone, age: p.age, asst: p.asst, city: p.city, ref: p.ref, pOnly: p.pOnly, nophone: p.nophone ? 1 : 0, iOnly: p.iOnly ? 1 : 0, oOnly: p.oOnly ? 1 : 0 }, med: p.med, note: p.note, status: 'queued' }) };
    await db.batch([putRow(db, o), bumpQueueVersion(db)]);
  }
  const r = { ok: true, id };
  /* ex1 c) */
  if (r && r.ok && prev && r.id && prev !== r.id) { try { const po = await getRow(db, prev), no = await getRow(db, r.id);
    if (po && no && ['confirmed', 'modified'].includes(po.status || '')) { const nd = parseJsonOr(no.data, {}) || {}, pd = parseJsonOr(po.data, {}) || {}; nd.h = nd.h || {};
      if (nd.h.prev !== po.id) {
        /* a patient on the surgeon's list with sessions recorded goes back to «ادامه‌ی جراحی» (or «جراحی‌شده»): there reception can close the former surgery */
        if (po.queue === 'surgery' && hasSurgerySession(po) && (parseJsonOr(po.pros, null) || {}).stage !== 'done') await cancelSurgeryToday(db, { id: po.id, by, reason: REFERRED_TO_PLAN_REASON }, 'staff');
        nd.h.prev = po.id; nd.h.prevJ = po.jalali || ''; pd.next = [...new Set((Array.isArray(pd.next) ? pd.next : []).concat([no.id]))].slice(-10);
        await db.batch([db.prepare('UPDATE plans SET data=? WHERE id=?').bind(JSON.stringify(nd), no.id), db.prepare('UPDATE plans SET data=? WHERE id=?').bind(JSON.stringify(pd), po.id),
          db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), po.id, nowIso(), '', 'staff', 'ex1Next', 'plan', 'دوره‌ی درمان تازه آغاز شد', trimToLength('پرونده‌ی تازه ' + no.id, 300)), bumpQueueVersion(db)]); } } } catch (e) { console.error('ex1 prev', e && e.message); } }
  return r;
}
async function queueUpdate(db, id, p, req, role) {
  p = cleanPatient(p);
  const o = await getRow(db, id);
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (req && req.p0 && typeof req.p0 === 'object') { const d1 = parseJsonOr(o.data, {}) || {}, h1 = d1.h || {}, l = cleanPatient(req.p0), p0 = {}; for (const k of Object.keys(l)) if (k in req.p0) p0[k] = l[k];
    const cur = cleanPatient(Object.assign({}, h1, { name: h1.name || o.name, nid: h1.nid || o.nid, note: d1.note, med: d1.med })), ph = p.phone;
    /* the three type ticks are one field (at most one is on): never merged from two saves */
    const ty = x => TYPE_KEYS.map(k => x[k] ? 1 : 0).join(''); p.type = ty(p); cur.type = ty(cur); if (TYPE_KEYS.every(k => k in p0)) p0.type = ty(p0);
    const bad = keepNewer(p, p0, cur, Object.keys(p).filter(k => !TYPE_KEYS.includes(k))); if (bad.length) return { ok: false, error: keepNewerMsg(bad) };
    TYPE_KEYS.forEach((k, i) => { p[k] = Number(p.type[i]); }); delete p.type; if (p.phone !== ph) p.nophone = cur.nophone; /* «موبایل ندارد» follows the mobile that was kept */ }
  { const e = getPatientPhoneError(p); if (e) return { ok: false, error: e }; }
  /* owner, 2026-12-17: reception's own section (who the patient is: name, national id, phone, age, city, referrer, medical history, note) is
     editable at any stage. The treatment type (فقط پروتز / فقط پایه / فقط اوردنچر) too (owner, 2026-12-20): after the waiting stage the change is
     priced and written to the history (plans/treatment-type-change.js); a confirmed file waiting again (sent back to the doctor) too: its total is owed */
  const W = o.queue === 'waiting' && !['confirmed', 'modified'].includes(o.status || ''), d = parseJsonOr(o.data, {}), now = nowIso(), h0 = d.h || {};
  const tc = W ? null : treatmentTypeChange(o, d, p, req && req.type, await getHealingTariff(db, d));
  if (tc && tc.error) return { ok: false, error: tc.error };
  d.h = Object.assign(h0, { name: p.name, nid: p.nid, date: p.date, phone: p.phone, age: p.age, asst: p.asst, city: p.city, ref: p.ref, nophone: p.nophone ? 1 : 0 }, W ? { pOnly: p.pOnly, iOnly: p.iOnly ? 1 : 0, oOnly: p.oOnly ? 1 : 0 } : tc ? tc.nx : {});
  d.note = p.note; d.med = p.med;
  let total = Number(o.total) || 0;
  if (tc) total = await typeChangeInto(db, o, d, tc, now, req, role);
  const [set, still] = typeChangeSurgerySql(tc), [sv, wv] = typeChangeSurgeryValues(o, tc);
  const r = await db.prepare(`UPDATE plans SET name=?, nid=?, data=?, total=?, updatedAt=?${set} WHERE id=? AND (queue=? OR ?) AND COALESCE(total,0)=?${still}`).bind(p.name, p.nid, JSON.stringify(d), total, now, ...sv, id, o.queue || '', W ? 0 : 1, Number(o.total) || 0, ...wv).run();
  if (!r.meta.changes) return { ok: false, error: 'پرونده هم‌زمان تغییر کرد؛ دوباره باز کنید و ثبت کنید.' };
  if (tc) { await typeChangeDone(db, o.id, d, tc, now, role); }
  await bumpQueueVersion(db).run();
  try { const ph0 = String(((parseJsonOr(o.data, {}) || {}).h || {}).phone || ''); if (ph0 !== String(p.phone || '')) await syncPatientPhone(db, o.id, ph0); } catch (e) { console.error('phSync queueUpdate', e && e.message); }
  return tc ? { ok: true, total, was: tc.old, type: tc.nx } : { ok: true };
}
const REFERRED_TO_PLAN_REASON = 'ارجاع به پزشک طرح درمان', hasSurgerySession = o => !!(((parseJsonOr(o.surg, null) || {}).sessions || []).length || Number(o.surgN));
/* queueReopen: a patient on the surgeon's list without a recorded session leaves it, and the same plan is reopened (owner, 2026-12-26: a second file is only
   for a surgery that has begun). In the order they run: fix7e («ارسال به پزشک» keeps «فقط پروتز» for a patient whose prosthesis case started
   without surgery here), pros2 (the main part), fix7a A11 (after a reopen the still-open surgery appointments, past ones too, are closed). */
async function queueReopen(db, id, p, req, role) {
  try { const o = await getRow(db, trimToLength(id, 60));
    if (o && isProsthesisOnly(o) && !(p && (p.pOnly || p.iOnly || p.oOnly))) { const sg = parseJsonOr(o.surg, null) || {}; const pr = parseJsonOr(o.pros, null);
      if (pr && pr.stage && !(sg.sessions || []).some(s => Object.keys(s.imp || {}).length)) p = Object.assign({}, p || {}, { pOnly: 1 }); } } catch (e) { console.error('fix7e reopen', e && e.message); }
  /* the reopening itself */
  p = cleanPatient(p);
  { const e = getPatientPhoneError(p); if (e) return { ok: false, error: e }; }
  const o = await getRow(db, trimToLength(id, 60));
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const q = o.queue || '';
  if (['waiting', 'reviewing', 'consult', 'consulting'].includes(q)) return { ok: false, error: 'این بیمار همین الان در کارتابل است.' };
  const onList = q === 'surgery' && !hasSurgerySession(o); if (!onList && (q === 'surgery' || q === 'surgdone' || q === 'surgpart')) return { ok: false, error: 'طرح این بیمار در مرحله‌ی جراحی است؛ برای او طرح تازه بسازید.' };
  const d = parseJsonOr(o.data, {}), now = nowIso(), ph0 = String((d.h || {}).phone || '');
  /* a change of the treatment type in the same form is priced and written to the history as in queueUpdate */
  const tc = treatmentTypeChange(o, d, p, req && req.type, await getHealingTariff(db, d)); if (tc && tc.error) return { ok: false, error: tc.error };
  d.h = Object.assign(d.h || {}, { name: p.name, nid: p.nid, date: p.date, phone: p.phone, age: p.age, asst: p.asst, city: p.city, ref: p.ref, nophone: p.nophone ? 1 : 0 }, tc ? tc.nx : {});
  d.note = p.note; d.med = p.med;
  let total = Number(o.total) || 0;
  if (tc) total = await typeChangeInto(db, o, d, tc, now, req, role); else d.updatedAt = now;
  if (onList) { const c = await cancelSurgeryToday(db, { id: o.id, _user: req && req._user, by: p.asst, reason: REFERRED_TO_PLAN_REASON }, 'staff'); if (!c.ok) return c; }
  const [set, still] = typeChangeSurgerySql(tc), [sv, wv] = typeChangeSurgeryValues(o, tc);
  const r = await db.prepare(`UPDATE plans SET name=?, nid=?, data=?, total=?, updatedAt=?, queue='waiting', queuedAt=?, lost=NULL${set} WHERE id=? AND (queue IS NULL OR queue IN ('','done','undecided','lost')) AND COALESCE(total,0)=?${still}`).bind(p.name, p.nid, JSON.stringify(d), total, now, now, ...sv, o.id, Number(o.total) || 0, ...wv).run();
  if (!r.meta.changes) return { ok: false, error: 'وضعیت این بیمار همین حالا عوض شد؛ دوباره امتحان کنید.' };
  if (tc) await typeChangeDone(db, o.id, d, tc, now, role);
  await db.batch([closeTasks(db, o.id, ['book', 'fol1', 'fol4', 'fol3', 'reno'], 'طرح بازنگری شد'), db.prepare(`UPDATE appts SET st='cancel' WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft')`).bind(o.id, tehranDay())]);
  await bumpQueueVersion(db).run();
  const out = { ok: true, id: o.id };
  try { if (ph0 !== String(p.phone || '')) await syncPatientPhone(db, o.id, ph0); } catch (e) { console.error('phSync queueReopen', e && e.message); }
  if (out && out.ok !== false && out.id) { try { const ca = await cancelOpenSurgeryAppointments(db, out.id, tehranDay()); if (ca.length) await bumpQueueVersion(db).run(); } catch (e) { console.error('fx7a reopen', e && e.message); } }
  return out;
}
async function queueDelete(db, id) {
  const o = await getRow(db, id);
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o.status === 'confirmed' || o.status === 'modified' || o.jalali) return { ok: false, error: 'طرح این بیمار قبلاً تأیید شده؛ پرونده حذف نمی‌شود. اگر بیمار منصرف شده، «انصراف» ثبت کنید.' };
  { const [a1, a2, a3] = await db.batch([db.prepare("SELECT COUNT(*) n FROM pays WHERE plan=? AND st<>'del'").bind(o.id), db.prepare("SELECT COUNT(*) n FROM appts WHERE plan=? AND st<>'cancel'").bind(o.id), db.prepare('SELECT COUNT(*) n FROM labs WHERE plan=?').bind(o.id)]);
    if ((a1.results[0] || {}).n || (a2.results[0] || {}).n || (a3.results[0] || {}).n) return { ok: false, error: 'این بیمار پرداخت، نوبت یا کار لابراتوار دارد؛ پرونده حذف نمی‌شود.' }; }
  /* audit2 #7: only an untouched admission is deleted — never a plan the doctor wrote, a file sent back by the consultant or reopened after «بیمار رفت», or one with files / notes */
  { const d = parseJsonOr(o.data, {}) || {}, E = await hasPlanActivity(db, o.id);
    if ((o.status || '') !== 'queued' || d.s || d.sx || d.fx7back || d.lost || o.lost || E) return { ok: false, error: 'پرونده طرح درمان دارد؛ «بیمار رفت» را بزنید' }; }
  const r = await db.prepare(`DELETE FROM plans WHERE id=? AND queue='waiting' AND status='queued'`).bind(id).run();
  if (!r.meta.changes) return { ok: false, error: 'پزشک پرونده را باز کرده؛ دیگر قابل حذف نیست.' };
  await bumpQueueVersion(db).run();
  return { ok: true };
}
/* audit2 #7: files, notes, the patient's online form, any invoice / recorded work / refund / prescription, or a history of a written plan / return / «بیمار رفت»
   (events) mean that a reception entry cannot be deleted. One grouped look-up for many ids (the reception queue shows «حذف از صف» only where it would work);
   a table that does not exist yet has no rows, any other read error counts as touched (never delete on a doubt). */
const PLAN_ACTIVITY_TABLES = ['files', 'fx_note', 'intake', 'fin_inv', 'xl_work', 'refunds', 'rxlog'], PLAN_ACTIVITY_EVENTS = ['save', 'toConsult', 'confirm', 'queueReopen', 'undecided', 'undecidedSet', 'bookLost', 'bookUndo', 'fx7aBack', 'fx7aLeft'];
async function findPlansWithActivity(db, ids) {
  const S = new Set(), V = [...new Set((ids || []).map(String))].filter(Boolean); if (!V.length) return S;
  try { await initNotesTable(db); } catch (e) { }
  for (let i = 0; i < V.length; i += 80) { const s = V.slice(i, i + 80), ph = s.map(() => '?').join(',');
    const Q = PLAN_ACTIVITY_TABLES.map(t => [`SELECT DISTINCT plan FROM ${t} WHERE plan IN (${ph})`, s]).concat([[`SELECT DISTINCT plan FROM events WHERE plan IN (${ph}) AND kind IN (${PLAN_ACTIVITY_EVENTS.map(() => '?').join(',')})`, s.concat(PLAN_ACTIVITY_EVENTS)]]);
    for (const [sql, b] of Q) { try { ((await db.prepare(sql).bind(...b).all()).results || []).forEach(r => S.add(String(r.plan))); } catch (e) { if (!/no such table/i.test(String(e && e.message))) s.forEach(x => S.add(x)); } } }
  return S;
}
async function hasPlanActivity(db, id) { return (await findPlansWithActivity(db, [id])).has(String(id)); }
async function queueOpen(db, id, role) {
  const from = role === 'consultant' ? 'consult' : 'waiting', to = role === 'consultant' ? 'consulting' : 'reviewing';
  const r = await db.prepare('UPDATE plans SET queue=? WHERE id=? AND queue=?').bind(to, String(id || ''), from).run();
  if (r.meta.changes) await bumpQueueVersion(db).run();
  const o = await getRow(db, id);
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  return { ok: true, id: o.id, data: role === 'doctor' ? hideMoney(parseJsonOr(o.data, {}), role) : parseJsonOr(o.data, {}), status: o.status, jalali: o.jalali, emailStatus: o.emailStatus, pdfName: o.fileName, edits: Number(o.edits) || 0 };
}
