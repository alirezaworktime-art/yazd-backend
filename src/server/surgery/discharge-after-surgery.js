/* B6: discharge says why it is refused */
/* discharge: these reasons are the fix6b B6 part of the single definition (surgery/014) */
/* 13. discharge after surgery (reception): prescription printed, care explained, (rcm1: an open cost difference no longer stops it) */
/* the discharge. «rxcOnly» only corrects the drug tracking code. Each part reads the row again by itself;
   a refusal leaves by «break», so that the tracking-code part at the end still sees the answer. */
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

/* A8: the prescription must be printed after the last surgery session (not earlier the same day) */
async function fx7bRxErr(db, o) {
  const sg = parse(o.surg, null) || {}; if (sg.dis || !['surgdone', 'surgpart'].includes(o.queue || '') || !sg.lastDay) return ''; /* m45b */
  if (!((parse(o.data, {}) || {}).h || {}).file) return ''; /* rcm1: checked with an open cost difference too (discharge no longer waits for it) */
  const last = (sg.sessions || []).reduce((m, s) => String(s && s.savedAt || '') > m ? String(s.savedAt) : m, '');
  const rx = await db.prepare('SELECT at FROM rxlog WHERE plan=? ORDER BY at DESC LIMIT 1').bind(o.id).first();
  if (rx && last && String(rx.at) < last) return 'نسخه‌ی چاپ‌شده مال قبل از آخرین جلسه‌ی جراحی است؛ نسخه و دستورات بعد از جراحی را دوباره چاپ کنید.';
  return '';
}
/* fx4Gate sets req._fx7defer while it runs, and fx4AckLog then only collects into req._fx7acks */
/* A5 / W1: the payment gate asks only for a step that can happen, and its note / «collect» task are written only after the step succeeded */
function fx7bRefBad(o) { const q = o.queue || ''; return q === 'lost' || q === 'surgery' || (o.status !== 'confirmed' && o.status !== 'modified') || !o.sign || !['', 'done', 'surgdone', 'surgpart'].includes(q); }
async function fx7bDisBad(db, o) {
  const sg = parse(o.surg, null), q = o.queue || '';
  if (!sg || !(sg.sessions || []).length || !(q === 'surgdone' || q === 'surgpart') || !sg.lastDay || sg.dis) return true; /* m45b */
  if (!((parse(o.data, {}) || {}).h || {}).file) return true; /* rcm1: an open cost difference no longer stops discharge, so the payment question is asked then too */
  const rx = await db.prepare('SELECT at FROM rxlog WHERE plan=? ORDER BY at DESC LIMIT 1').bind(o.id).first();
  if (!rx || tehranDay(Date.parse(rx.at)) < sg.lastDay) return true;
  return !!(await fx7bRxErr(db, o));
}
/* W4 (follow-up): «undo» of a closed follow-up does not create a second open one of the same kind (taskDone) */
/* an appointment set back to «تعیین‌شده» reopens its follow-up task; another open task of the same kind is merged, not doubled */
/* B2: an uncovering of earlier implants does not close the suture visit of a later session that is not due yet */

/* ---- m35: drug tracking code at discharge (one code for the whole prescription; optional), kept in surg.dis.rxc; can be corrected later ---- */
const m35Rxc = v => tcut(fxNum(String(v == null ? '' : v)).replace(/\s+/g, ' ').trim(), 60);
async function m35RxcSet(db, req, role) { if (!['staff', 'manager', 'surgery'].includes(role)) return { ok: false, error: 'اجازه‌ی این کار را ندارید.' };
  const o = await getRow(db, tcut(req.id, 80)); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' }; const sg = parse(o.surg, null); if (!sg || !sg.dis) return { ok: false, error: 'این بیمار هنوز ترخیص نشده است.' };
  const c = m35Rxc(req.rxc); await db.batch([db.prepare(`UPDATE plans SET surg=json_set(surg,'$.dis.rxc',?) WHERE id=? AND json_valid(surg)`).bind(c, o.id), bump(db)]); return { ok: true, rxc: c }; }
