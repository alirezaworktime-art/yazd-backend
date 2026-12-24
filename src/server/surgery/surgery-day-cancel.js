/* «امروز جراحی نشد»: every patient on the surgeon's list goes back where he came from */
/* «امروز جراحی نشد»: every patient on the surgeon's list goes back where he came from; today's surgery appointment is not «done» */
async function cancelSurgeryToday(db, req, role) {
  if (!['staff', 'surgery', 'consultant', 'manager'].includes(role)) return { ok: false, error: 'این کار با این ورود ممکن نیست.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o.queue !== 'surgery') return { ok: false, error: 'این بیمار در کارتابل جراحی نیست.' };
  const why = trimToLength(req.reason, 300); if (why.length < 3) return { ok: false, error: 'دلیل را بنویسید.' };
  const sg = parseJsonOr(o.surg, null) || {}, back = sg.fx7back && typeof sg.fx7back === 'object' ? sg.fx7back : null, n = (sg.sessions || []).length || Number(o.surgN) || 0;
  const to = !n ? 'done' : back ? (back.q === 'surgdone' || back.q === 'surgpart' ? back.q : (back.fin ? 'surgdone' : 'surgpart')) : (sg.finishedAt ? 'surgdone' : 'surgpart');
  delete sg.fx7back; if (to === 'surgdone') sg.finished = true; else if (to === 'surgpart') sg.finished = false;
  /* a session corrected while the patient waited for the surgeon: the difference, the cash discount and the amounts forgiven of the finished surgery follow it now */
  const by = trimToLength((req._user && req._user.name) || req.by, 60), fixed = to === 'surgdone' && back && (Array.isArray(sg.fixl) ? sg.fixl : []).some(f => f && String(f.at) > String(back.at || '')); let settle = o.settle || '', cd = null, fgCut = 0;
  if (fixed) { sg.diff = (Number(sg.actual) || 0) - (Number(sg.planned) || 0); cd = await refitSurgeryDiscount(db, o, sg, sg.finishedAt); fgCut = await fitForgivenToCost(db, o, parseJsonOr(o.surg, null) || {}, sg);
    const nd = sg.diff - (Number(sg.settledDiff) || 0); settle = nd ? 'pending' : (o.settle === 'done' || Number(sg.settledDiff) ? 'done' : ''); }
  const now = nowIso(), td = tehranDay(), who = by, ops = cd ? [prepareDiscountRefitEvent(db, o.id, cd, by, role, 'اصلاح جلسه')] : []; if (fgCut) ops.push(forgivenCutEvent(db, o.id, fgCut, by, role));
  ops.push(db.prepare("UPDATE plans SET queue=?, surg=?, settle=?, surgAt=CASE WHEN ?='done' THEN '' ELSE surgAt END WHERE id=? AND queue='surgery'").bind(to, JSON.stringify(sg), settle, to, o.id));
  const apIds = back && Array.isArray(back.ap) ? back.ap.map(String).slice(0, 20) : null, apNote = 'انجام نشد — ' + why;
  const apSet = "UPDATE appts SET st='cancel', note=substr(CASE WHEN COALESCE(note,'')='' THEN ? ELSE note || ' · ' || ? END,1,300) WHERE plan=? AND st='done' AND ";
  if (apIds) { if (apIds.length) ops.push(db.prepare(apSet + 'id IN (' + apIds.map(() => '?').join(',') + ')').bind(apNote, apNote, o.id, ...apIds)); }
  else ops.push(db.prepare(apSet + "day=? AND kind IN ('surg','tooth','soft')").bind(apNote, apNote, o.id, td));
  let title;
  if (to === 'done') { ops.push(closeTasks(db, o.id, ['book'], 'جایگزین شد'), taskIns(db, o, 'book', td, trimToLength('جراحی انجام نشد: ' + why, 300))); title = 'جراحی انجام نشد؛ بیمار به نوبت‌دهی برگشت'; }
  else if (to === 'surgpart') { if (!(await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0").bind(o.id).first())) ops.push(taskIns(db, o, 'book', td, 'cont')); title = 'جلسه‌ی امروز جراحی انجام نشد؛ بیمار به «ادامه‌ی جراحی» برگشت'; }
  else { title = 'جلسه‌ی اضافه‌ی جراحی انجام نشد؛ بیمار به «جراحی‌شده» برگشت';
    /* audit2 #23: a re-implant that did not happen keeps its booking (toSurgery closed it): an open removed failure gets the «reimp» booking task again */
    const pr = parseJsonOr(o.pros, null) || {}, rf = (pr.stage === 'fail' && pr.fail && pr.fail.removed) || (pr.fails || []).some(f => f && f.cont && f.removed && !f.end && !f.pon && !f.wo); /* review: not a tooth made a pontic / left out (m61) */
    if (rf && !(await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0").bind(o.id).first())) { ops.push(taskIns(db, o, 'book', td, 'reimp')); title += '؛ نوبت‌دهی کاشت دوباره برگشت'; } }
  ops.push(db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, who, role, 'fx5sc', 'plan', title, trimToLength(why, 500)), bumpQueueVersion(db));
  await db.batch(ops);
  if (fgCut) { VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; }
  if (fixed && (sg.m52d || await hasPostedDiscount(db, o.id))) await cashDiscountInvoices(db, o.id, by, role);
  return { ok: true, back: to };
}
