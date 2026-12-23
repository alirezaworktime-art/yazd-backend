/* the history of a patient: writing a line, reading it, filling it from the change log, hiding money */
/* writes the history line of a change; the row also carries who recorded it (wrapDbWithAuthorStamp) */
async function logPatientEvent(db, req, out) {
  db = wrapDbWithAuthorStamp(db, req);
  if (!req || !req._role || !out || out.ok === false || out.same || out.stale) return;
  if (!EVENT_CATEGORY_BY_ACTION[req.action] && req.action !== 'payAdd' && req.action !== 'wbSnooze') return;
  const plan = await resolveEventPlanId(db, req, out); if (!plan) return;
  const t = await describePatientEvent(db, req, out); if (!t) return;
  const who = (req._user && req._user.name) || (typeof req.by === 'string' && req.by.trim()) || '';
  const eid = uuid(); await db.prepare('INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,?,0)')
    .bind(eid, plan, nowIso(), trimToLength(who, 60), req._role, trimToLength(req.action, 30), EVENT_CATEGORY_BY_ACTION[req.action] || 'fin', trimToLength(t[0], 200), trimToLength(t[1] || '', 500), out._undo ? JSON.stringify(out._undo).slice(0, 20000) : '').run();
  return eid;
}
/* the history of a patient; only the newest change can be undone, and each line says who recorded it */
async function listPatientHistory(db, req, role) {
  const id = String(req.id || ''); if (!id) return { ok: false, error: 'شناسه نیست.' };
  const lim = Math.min(500, Math.max(20, Number(req.limit) || 300));
  const r = await db.prepare('SELECT id, at, user, role, kind, cat, title, detail, undone, CASE WHEN undo<>\'\' THEN 1 ELSE 0 END canUndo FROM events WHERE plan=? ORDER BY at DESC LIMIT ?').bind(id, lim).all();
  let items = r.results.map(e => Object.assign(e, { who: e.user || HISTORY_ROLE_LABELS[e.role] || e.role, canUndo: e.canUndo && !e.undone && Date.now() - Date.parse(e.at) < 864e5 ? 1 : 0 }));
  if (role === 'doctor' || role === 'surgery') items = items.filter(e => e.cat !== 'fin').map(e => Object.assign(e, { title: maskMoneyInText(e.title), detail: maskMoneyInText(e.detail) }));
  if (!['staff', 'consultant', 'doctor'].includes(role)) items.forEach(e => { e.canUndo = 0; });
  const nw = await getNewestPatientEvent(db, String(req.id || '')); items.forEach(x => { if (!nw || x.id !== nw.id) x.canUndo = 0; });
  try { if (items.length) { const ids = items.map(e => e.id), M = {};
    for (let i = 0; i < ids.length; i += 200) { const part = ids.slice(i, i + 200); (await db.prepare(`SELECT id, wrec FROM events WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part).all()).results.forEach(x => { M[x.id] = x.wrec; }); }
    items.forEach(e => { const t = formatAuthorStamp(M[e.id]); if (t) { e.who0 = e.who; e.who = t; e.wk = (parseJsonOr(M[e.id], {}) || {}).k || ''; } }); } } catch (e) { console.error('who1 events', e && e.message); }
  return { ok: true, items };
}
/* one-time: rebuild history from the audit table */
async function backfillHistoryFromAudit(db) {
  if (await kvGet(db, 'hist1')) return;
  const { results } = await db.prepare(`SELECT a.* FROM audit a JOIN plans p ON p.id=a.target WHERE a.action IN ('queueAdd','queueUpdate','queueOpen','queueReopen','toConsult','save','confirm','undecided','undecidedSet','bookLost','bookUndo','toSurgery','surgSave','surgStop','settleDone','discharge','rxGive','payAdd','paySet','refundPay','apptSave','apptSet','taskDone','prosSet','labNew','labSet','fileAdd','fileDel','setPhoto','patLink') ORDER BY a.at`).all();
  const ops = [];
  for (const r of results) {
    const i = parseJsonOr(r.info, {}) || {}; let title = '', detail = '';
    const T = { queueAdd: 'پذیرش شد', queueUpdate: 'اطلاعات پذیرش ویرایش شد', queueOpen: 'پزشک طرح درمان را باز کرد', queueReopen: 'دوباره به کارتابل پزشک فرستاده شد', toConsult: 'طرح به مشاور ارسال شد', save: 'طرح ذخیره شد', confirm: 'طرح تأیید شد', undecided: 'بیمار مردد است', undecidedSet: 'تصمیم بیمار مردد ثبت شد', bookLost: 'انصراف داد؛ به بایگانی رفت', bookUndo: 'انصراف برگردانده شد', toSurgery: 'به جراحی ارجاع شد', surgSave: 'جلسه‌ی جراحی ثبت شد', surgStop: 'جراحی ناتمام بسته شد', settleDone: 'تسویه‌ی اختلاف هزینه', discharge: 'ترخیص شد', rxGive: 'نسخه چاپ شد', payAdd: 'پرداخت ثبت شد', paySet: 'وضعیت پرداخت تغییر کرد', refundPay: 'استرداد پرداخت شد', apptSave: 'نوبت ثبت شد', apptSet: 'وضعیت نوبت تغییر کرد', taskDone: 'کار انجام شد', prosSet: 'مرحله‌ی پروتز تغییر کرد', labNew: 'سفارش لابراتوار ثبت شد', labSet: 'وضعیت لابراتوار تغییر کرد', fileAdd: 'فایل اضافه شد', fileDel: 'فایل حذف شد', setPhoto: 'عکس بیمار ثبت شد', patLink: 'لینک بیمار ساخته شد' };
    title = T[r.action] || r.action;
    if (r.action === 'payAdd' && i.pay) title += ': ' + (PAYMENT_KIND_LABELS[i.pay.kind] || '') + ' ' + formatToman(i.pay.amount);
    if (r.action === 'paySet') title = (i.payRow ? (PAYMENT_KIND_LABELS[i.payRow.kind] || '') + ' ' + formatToman(i.payRow.amount) + ' ' : 'پرداخت ') + (PAYMENT_STATUS_LABELS[i.st] || i.st || '');
    if (r.action === 'apptSave' && i.appt) { title = 'نوبت ثبت شد: ' + (APPOINTMENT_KIND_LABELS[i.appt.kind] || i.appt.kind || ''); detail = [i.appt.day, i.appt.time].filter(Boolean).join(' · '); }
    if (r.action === 'apptSet' && i.st) title = 'نوبت: ' + (APPOINTMENT_STATUS_LABELS[i.st] || i.st);
    if (r.action === 'prosSet' && i.stage) title = 'مرحله‌ی پروتز: ' + (PROSTHESIS_STAGE_LABELS[i.stage] || i.stage);
    if (r.action === 'labSet' && i.st) title = 'لابراتوار: ' + (HISTORY_LAB_STATUS_LABELS[i.st] || i.st);
    if (r.action === 'surgSave') { title = i.finish ? 'جلسه‌ی جراحی ثبت و درمان جراحی تمام شد' : 'جلسه‌ی جراحی ثبت شد'; if (i.actual) detail = 'هزینه‌ی واقعی ' + formatToman(i.actual) + (i.est ? ' (برآورد)' : ''); /* audit2 M1 review: the change log holds the stored amount */ }
    if (r.action === 'confirm' && i.next) detail = { book: 'نوبت جراحی بعداً', today: 'جراحی همین امروز' }[i.next] || '';
    if (r.action === 'taskDone' && i.undo) title = 'انجام کار برگردانده شد';
    if (i.note && !detail) detail = String(i.note).slice(0, 200);
    ops.push(db.prepare('INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,\'\',0)').bind(uuid(), r.target, r.at, trimToLength(r.user || '', 60), r.role || '', r.action, EVENT_CATEGORY_BY_ACTION[r.action] || 'fin', trimToLength(title, 200), trimToLength(detail, 500)));
  }
  for (let i = 0; i < ops.length; i += 100) await db.batch(ops.slice(i, i + 100));
  await kvSet(db, 'hist1', nowIso()).run();
}

/* R1: money in history titles/details is blanked for doctor and surgery (any run of ≥5 digits, separators allowed) */
function maskMoneyInText(s) {
  return String(s == null ? '' : s).replace(/[0-9۰-۹]{1,3}(?:[,٬][0-9۰-۹]{3})+|[0-9۰-۹]{5,}/g, m => m.replace(/[^0-9۰-۹]/g, '').length >= 5 ? '—' : m);
}
