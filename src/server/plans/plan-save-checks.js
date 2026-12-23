/* a form saved from an older copy: p0 = the values the page loaded into the form, cur = the recorded ones now. A field the user left alone keeps the newer
   recorded value (written into p); a field changed both here and meanwhile by a colleague comes back in the list, and the save is refused. No p0 = no check. */
function keepNewer(p, p0, cur, keys) {
  const s = v => toTrimmedEnglishDigits(v && typeof v === 'object' ? JSON.stringify(v) : v).replace(/\s+/g, ' '), bad = [];
  for (const k of keys) { if (!p0 || typeof p0 !== 'object' || !(k in p0)) continue; const c = s(cur[k]), l = s(p0[k]), n = s(p[k]);
    if (c === l || c === n) continue; if (n === l) p[k] = cur[k] == null ? '' : cur[k]; else bad.push(k); }
  return bad;
}
const RECEPTION_FIELD_LABELS = { name: 'نام', nid: 'کد ملی', date: 'تاریخ', phone: 'موبایل', nophone: 'موبایل ندارد', age: 'سن', asst: 'پذیرنده', city: 'شهر', ref: 'معرف', note: 'توضیح', med: 'سابقه‌ی پزشکی', doc: 'پزشک', pfile: 'شماره پرونده', type: 'نوع درمان' };
const keepNewerMsg = bad => 'پرونده هم‌زمان تغییر کرد (' + [...new Set(bad.map(k => RECEPTION_FIELD_LABELS[k] || k))].join('، ') + ')؛ دوباره باز کنید و ثبت کنید.';

/* ---- fix6b: business-logic fixes (review-logic2 A1–A9, B1, B6) ---- */
const STALE_PLAN_ERROR = 'این پرونده در این فاصله تغییر کرده است؛ دوباره باز کنید.';

/* A4: every plan the client opens carries its version (queue also reaches the client through ping) */
/* queue: the fix6b A4 part (tag _v) is merged into the single definition (core/000) */
/* the version tag _v of fx4Post's answer is set at the end of finishMoneyInAnswer (finance/053) */
/* A4: version the form was opened with (data.updatedAt) */
async function checkPlanVersion(db, rec) {
  if (!rec || !rec.data || typeof rec.data !== 'object') return {};
  const v = rec.data._v, sgd = rec.data.sgDiff; delete rec.data._v; delete rec.data.sgDiff;
  const row = rec.id ? await getRow(db, String(rec.id)) : null, od = row ? (parseJsonOr(row.data, {}) || {}) : {};
  if (row && typeof v === 'string' && String(od.updatedAt || '') !== v) return { err: { ok: false, stale: 1, error: STALE_PLAN_ERROR } };
  if (od.fx6b && rec.data.fx6b === undefined) rec.data.fx6b = od.fx6b;
  return { row, sgd: sgd === 'zero' ? 'zero' : '', fresh: !!(row && typeof v === 'string') }; /* fresh: the form was opened on the version now stored (fa1 J: save) */
}
/* save: the fix6b A4 part (checkPlanVersion before, the version tag «ver» after) is inside the single definition (prosthesis/042) */
/* confirm: the fix6b parts (A4 version, A2 mark fx6b, A3 clearSurgeryDifference) are inside the single definition (prosthesis/042) */
/* A3: the consultant said the new plan already contains the earlier surgery difference */
async function clearSurgeryDifference(db, id, req) {
  const o = await getRow(db, String(id || '')); if (!o) return; const sg = parseJsonOr(o.surg, null); if (!sg || !Number(sg.diff)) return;
  const now = nowIso(), from = Number(sg.diff) || 0;
  sg.fx6z = { at: now, from, settled: Number(sg.settledDiff) || 0, planned: Number(sg.planned) || 0, by: trimToLength((req._user && req._user.name) || req.by, 60) };
  sg.diff = 0; sg.settledDiff = 0; sg.planned = Number(o.total) || 0;
  await db.batch([db.prepare("UPDATE plans SET surg=?, settle=CASE WHEN settle='pending' THEN '' ELSE settle END WHERE id=?").bind(JSON.stringify(sg), o.id),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, trimToLength((req._user && req._user.name) || req.by, 60), req._role || 'consultant', 'fx6z', 'fin', 'اختلاف هزینه‌ی جراحی قبلی صفر شد (در طرح تازه آمده)', 'اختلاف قبلی ' + from + ' تومان'), bumpQueueVersion(db)]);
}
