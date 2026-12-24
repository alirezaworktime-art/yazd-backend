/* discharge after surgery (reception): why it is refused, the printed prescription, the drug tracking code */
/* the discharge. «rxcOnly» only corrects the drug tracking code. Each part reads the row again by itself;
   a refusal leaves by «break», so that the tracking-code part at the end still sees the answer. */
async function dischargePatient(db, req) {
  if (req && req.rxcOnly) return saveDrugTrackingCode(db, req, 'staff');
  let r;
  chk: {
    /* fix7b A8: the prescription must be printed after the last surgery session */
    { const o = await getRow(db, req.id); if (o) { const e = await getOutdatedPrescriptionError(db, o); if (e) { r = { ok: false, error: e }; break chk; } } }
    /* fix6b B6: discharge says why it is refused */
    {
      const o = await getRow(db, req.id); if (o) { const sg = parseJsonOr(o.surg, null);
        if (o.queue === 'surgery') { r = { ok: false, error: 'این بیمار هنوز در کارتابل جراحی است؛ ترخیص بعد از ثبت جلسه‌ی جراحی ممکن است.' }; break chk; }
        if (!sg || !(sg.sessions || []).length) { r = { ok: false, error: 'برای این بیمار جلسه‌ی جراحی ثبت نشده است؛ ترخیص بعد از ثبت جراحی ممکن است.' }; break chk; }
        if (!(o.queue === 'surgdone' || o.queue === 'surgpart')) { r = { ok: false, error: 'این بیمار در مرحله‌ی ترخیص نیست (جراحی او بسته شده یا طرح دوباره باز شده است).' }; break chk; }
        if (!sg.lastDay) { r = { ok: false, error: 'تاریخ آخرین جلسه‌ی جراحی این بیمار ثبت نشده است.' }; break chk; } }
    }
    /* the discharge itself */
    const o = await getRow(db, req.id); if (!o) { r = { ok: false, error: 'این بیمار پیدا نشد.' }; break chk; }
    const sg = parseJsonOr(o.surg, null);
    if (!sg || !(o.queue === 'surgdone' || o.queue === 'surgpart') || !sg.lastDay) { r = { ok: false, error: 'این بیمار در مرحله‌ی ترخیص نیست.' }; break chk; }
    if (sg.dis) { r = { ok: true }; break chk; }
    if (!((parseJsonOr(o.data, {}) || {}).h || {}).file) { r = { ok: false, error: 'اول شماره پرونده‌ی بیمار را ثبت کنید.' }; break chk; }
    /* owner, 2026-12-10: an open surgery-cost difference does not stop discharge — it stays in the balance and is settled from «تعیین تکلیف مالی» */
    const rx = await db.prepare('SELECT at FROM rxlog WHERE plan=? ORDER BY at DESC LIMIT 1').bind(o.id).first();
    if (!rx || tehranDay(Date.parse(rx.at)) < sg.lastDay) { r = { ok: false, error: 'اول نسخه و دستورات بعد از جراحی را چاپ کنید.' }; break chk; }
    const dis = { at: nowIso(), by: trimToLength(req.by, 60), care: !!req.care, note: trimToLength(req.note, 500) };
    await db.batch([db.prepare(`UPDATE plans SET surg=json_set(surg,'$.dis',json(?)) WHERE id=? AND json_valid(surg)`).bind(JSON.stringify(dis), o.id), bumpQueueVersion(db)]);
    r = { ok: true };
  }
  /* m35: the drug tracking code of this discharge (optional) */
  try { const c = cleanDrugTrackingCode(req && req.rxc); if (r && r.ok && c) await db.batch([db.prepare(`UPDATE plans SET surg=json_set(surg,'$.dis.rxc',?) WHERE id=? AND json_valid(surg) AND json_extract(surg,'$.dis') IS NOT NULL`).bind(c, req.id), bumpQueueVersion(db)]); } catch (e) { console.error('m35 rxc', e && e.message); }
  return r;
}

/* A8: the prescription must be printed after the last surgery session (not earlier the same day) */
async function getOutdatedPrescriptionError(db, o) {
  const sg = parseJsonOr(o.surg, null) || {}; if (sg.dis || !['surgdone', 'surgpart'].includes(o.queue || '') || !sg.lastDay) return '';
  if (!((parseJsonOr(o.data, {}) || {}).h || {}).file) return ''; /* checked with an open cost difference too (discharge does not wait for it) */
  const last = (sg.sessions || []).reduce((m, s) => String(s && s.savedAt || '') > m ? String(s.savedAt) : m, '');
  const rx = await db.prepare('SELECT at FROM rxlog WHERE plan=? ORDER BY at DESC LIMIT 1').bind(o.id).first();
  if (rx && last && String(rx.at) < last) return 'نسخه‌ی چاپ‌شده مال قبل از آخرین جلسه‌ی جراحی است؛ نسخه و دستورات بعد از جراحی را دوباره چاپ کنید.';
  return '';
}
/* A5 / W1: the payment gate asks only for a step that can happen, and its note / «collect» task are written only after the step succeeded */
function isSurgeryReferralBlocked(o) { const q = o.queue || ''; return q === 'lost' || q === 'surgery' || (o.status !== 'confirmed' && o.status !== 'modified') || !o.sign || !['', 'done', 'surgdone', 'surgpart'].includes(q); }
async function isDischargeBlocked(db, o) {
  const sg = parseJsonOr(o.surg, null), q = o.queue || '';
  if (!sg || !(sg.sessions || []).length || !(q === 'surgdone' || q === 'surgpart') || !sg.lastDay || sg.dis) return true;
  if (!((parseJsonOr(o.data, {}) || {}).h || {}).file) return true; /* an open cost difference does not stop discharge, so the payment question is asked then too */
  const rx = await db.prepare('SELECT at FROM rxlog WHERE plan=? ORDER BY at DESC LIMIT 1').bind(o.id).first();
  if (!rx || tehranDay(Date.parse(rx.at)) < sg.lastDay) return true;
  return !!(await getOutdatedPrescriptionError(db, o));
}

/* ---- m35: drug tracking code at discharge (one code for the whole prescription; optional), kept in surg.dis.rxc; can be corrected later ---- */
const cleanDrugTrackingCode = v => trimToLength(toTrimmedEnglishDigits(String(v == null ? '' : v)).replace(/\s+/g, ' ').trim(), 60);
async function saveDrugTrackingCode(db, req, role) { if (!['staff', 'manager', 'surgery'].includes(role)) return { ok: false, error: 'اجازه‌ی این کار را ندارید.' };
  const o = await getRow(db, trimToLength(req.id, 80)); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' }; const sg = parseJsonOr(o.surg, null); if (!sg || !sg.dis) return { ok: false, error: 'این بیمار هنوز ترخیص نشده است.' };
  const c = cleanDrugTrackingCode(req.rxc); await db.batch([db.prepare(`UPDATE plans SET surg=json_set(surg,'$.dis.rxc',?) WHERE id=? AND json_valid(surg)`).bind(c, o.id), bumpQueueVersion(db)]); return { ok: true, rxc: c }; }
