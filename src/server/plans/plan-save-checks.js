/* saving a plan from an older copy: field by field for reception, by version for the doctor and the consultant */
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

/* every plan a page opens carries its version _v (data.updatedAt), and a save or a confirm brings it back */
/* A4: version the form was opened with (data.updatedAt) */
async function checkPlanVersion(db, rec) {
  if (!rec || !rec.data || typeof rec.data !== 'object') return {};
  const v = rec.data._v, sgd = rec.data.sgDiff; delete rec.data._v; delete rec.data.sgDiff; delete rec.data._discountTurnsExact;
  const row = rec.id ? await getRow(db, String(rec.id)) : null, od = row ? (parseJsonOr(row.data, {}) || {}) : {};
  if (row && typeof v === 'string' && String(od.updatedAt || '') !== v) return { err: { ok: false, stale: 1, error: STALE_PLAN_ERROR } };
  if (od.fx6b && rec.data.fx6b === undefined) rec.data.fx6b = od.fx6b;
  return { row, sgd: sgd === 'zero' ? 'zero' : '', fresh: !!(row && typeof v === 'string') }; /* fresh: the form was opened on the version now stored (fa1 J: save) */
}
/* an agreed plan changed after the surgery (its total T0 and data d0 before; not a plan that already has the surgery difference in it): the amounts of the surgery day move with it, so the difference
   stays that of the work done, and a prosthesis part that left the plan or changed its price is no change of the surgery cost. Crowns the sessions had less than a prosthesis part that is not in the
   plan any more are not taken off the surgery cost either; they are kept (sg.prsOff) for the day the part comes back. Sessions priced on this very plan while it waited to be accepted: only its
   prosthesis part is noted */
async function moveSurgeryCostWithPlan(db, id, T0, d0) {
  const o = await getRow(db, String(id || '')), sg = parseJsonOr(o && o.surg, null); if (!sg || sg.arc || !(sg.sessions || []).length || sg.prs == null || !(Number(sg.planned) > 0)) return;
  const now = calculatePartCosts({ total: o.total, data: o.data, surg: {} }, {}), was = calculatePartCosts({ total: T0, data: d0, surg: {}, _j1ev: await loadTotalHistoryIfNeeded(db, id, d0) }, {}), was0 = was.S0 + was.P0, T = Number(o.total) || 0, dT = T - Number(sg.planned);
  const P0 = !dT && was0 !== T ? now.P0 : prosthesisPartAtSurgery(sg, was0, was.S0, was.P0), dP = now.P0 - P0; if (!dP && !dT && (sg.prosPlan == null || sg.prosPlan === now.P0)) return;
  const prs = Number(sg.prs) || 0, left = prs - (Number(sg.prsOff) || 0) + dP, keep = Math.max(0, left), x = keep - prs - dP;
  sg.prs = keep; sg.prosPlan = now.P0; if (keep > left) sg.prsOff = keep - left; else delete sg.prsOff; sg.actual = (Number(sg.actual) || 0) + dT + x; sg.planned = T; let settle = o.settle || '';
  if (x && sg.diff != null) { const open = Number(sg.diff) - (Number(sg.settledDiff) || 0); sg.diff = Number(sg.diff) + x; if (!open) sg.settledDiff = (Number(sg.settledDiff) || 0) + x; else if (!(open + x) && settle === 'pending') settle = ''; }
  await db.batch([db.prepare('UPDATE plans SET surg=?, settle=? WHERE id=? AND surg=?').bind(JSON.stringify(sg), settle, o.id, o.surg), bumpQueueVersion(db)]);
}
/* A3: the consultant said the new plan already contains the earlier surgery difference */
async function clearSurgeryDifference(db, id, req) {
  const o = await getRow(db, String(id || '')); if (!o) return; const sg = parseJsonOr(o.surg, null); if (!sg || !Number(sg.diff)) return;
  const now = nowIso(), from = Number(sg.diff) || 0;
  sg.fx6z = { at: now, from, settled: Number(sg.settledDiff) || 0, planned: Number(sg.planned) || 0, by: trimToLength((req._user && req._user.name) || req.by, 60) };
  sg.diff = 0; sg.settledDiff = 0; sg.planned = Number(o.total) || 0; if (sg.prosPlan != null) sg.prosPlan = calculatePartCosts({ total: o.total, data: o.data, surg: {} }, {}).P0;
  await db.batch([db.prepare("UPDATE plans SET surg=?, settle=CASE WHEN settle='pending' THEN '' ELSE settle END WHERE id=?").bind(JSON.stringify(sg), o.id),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, trimToLength((req._user && req._user.name) || req.by, 60), req._role || 'consultant', 'fx6z', 'fin', 'اختلاف هزینه‌ی جراحی قبلی صفر شد (در طرح تازه آمده)', 'اختلاف قبلی ' + from + ' تومان'), bumpQueueVersion(db)]);
}
