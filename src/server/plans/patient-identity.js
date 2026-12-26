/* name, national id and phone of a patient: checks, cleaning and the search for duplicates */
const isValidNationalId = v => String(v || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/\D/g, '').length === 10;
const phoneValid = v => /^09\d{9}$/.test(String(v || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/\D/g, ''));
const getPatientPhoneError = p => { if (!p || p.nophone) return ''; const ph = toEnglishDigits(String(p.phone || '')).replace(/\D/g, ''); return /^09\d{9}$/.test(ph) ? '' : 'شماره موبایل بیمار را وارد کنید (۰۹ و ۹ رقم)؛ اگر موبایل ندارد، «موبایل ندارد» را بزنید.'; }; /* id1 */
function cleanPatient(p) { p = p || {}; return { name: trimToLength(p.name, 200), nid: trimToLength(p.nid, 30), date: trimToLength(p.date, 30), phone: trimToLength(p.phone, 30), nophone: p.nophone ? 1 : 0, age: trimToLength(p.age, 10), asst: trimToLength(p.asst, 100), city: trimToLength(p.city, 60), ref: trimToLength(p.ref, 100), note: trimToLength(p.note, 2000), med: cleanMed(p.med), pOnly: p.pOnly ? 1 : 0, iOnly: p.iOnly ? 1 : 0, oOnly: p.oOnly ? 1 : 0 }; }

/* ---- id1 (owner, 2026-11-05): patient identity — mobile required at reception («موبایل ندارد» tick allowed), same-name prompt;
   cheques: number and bank required everywhere. ---- */
const MOBILE_NUMBER_PATTERN = /^09\d{9}$/;

/* ---------- rcp1 (owner, 2026-12-10): reception admission — a national id or mobile number that is already on another file is refused unless the reception
   confirmed it («این کد ملی / موبایل برای ‹نام› ثبت شده. می‌خواهی ادامه بدهی؟» → ادامه). queueAdd and queueUpdate; a new treatment period of the same
   patient (prev) and a retry of the same admission are not duplicates. The answer carries dup: [{id, name, f: 'nid'|'phone'}] for the page's question. ---------- */
const keepDigitsOnly = v => toEnglishDigits(String(v || '')).replace(/\D/g, '');
const normalizePhoneNumber = v => { const d = keepDigitsOnly(v); return d.length >= 10 ? d.slice(-10) : ''; }; /* 0912…, +98912…, 0098912… are one number */
/* the first file of a patient's linked files (h.prev of each names the one before it); two files with the same first file are one patient */
async function findFirstLinkedFile(db, id) { let at = String(id || ''); const seen = new Set(); while (at && !seen.has(at) && seen.size < 30) { seen.add(at); const o = await getRow(db, at), p = o ? ((parseJsonOr(o.data, {}) || {}).h || {}).prev : ''; if (!p) break; at = String(p); } return at; }
const areLinkedFiles = async (db, a, b) => !!a && !!b && (await findFirstLinkedFile(db, a)) === (await findFirstLinkedFile(db, b));
/* read only: the page asks before sending (action rcp1Dup {patient, id}) → {ok, dup} */
async function findDuplicatePatients(db, p, self) {
  p = p || {}; const nid = keepDigitsOnly(p.nid), ph = p.nophone ? '' : normalizePhoneNumber(p.phone);
  if (nid.length < 5 && !ph) return [];
  /* the file being edited and its own earlier / later treatment periods are the same patient */
  const skip = new Set([self]); if (self) { try { const o = await getRow(db, self); const d = o ? (parseJsonOr(o.data, {}) || {}) : {}; if (d.h && d.h.prev) skip.add(String(d.h.prev)); (Array.isArray(d.next) ? d.next : []).forEach(x => skip.add(String(x))); } catch (e) { } }
  const { results } = await db.prepare("SELECT id, name, nid, CASE WHEN json_valid(data) THEN json_extract(data,'$.h.phone') END ph, CASE WHEN json_valid(data) THEN json_extract(data,'$.h.name') END hn FROM plans WHERE typeof(id)<>'' ORDER BY +rowid").all();
  const out = [];
  for (const r of results || []) {
    if (!r || skip.has(r.id)) continue;
    const f = nid.length >= 5 && keepDigitsOnly(r.nid) === nid ? 'nid' : ph && normalizePhoneNumber(r.ph) === ph ? 'phone' : '';
    if (f && !(self && await areLinkedFiles(db, self, r.id))) out.push({ id: r.id, name: String(r.name || r.hn || '').slice(0, 200), f });
    if (out.length >= 5) break;
  }
  return out;
}
/* the refusal; null when the admission may go on. queueAdd / queueUpdate ask it before every other step, so a refusal changes nothing */
/* cl15 #15 (owner, 2026-12-12): only a national id already on another file is refused, and with no override (dupOk is ignored): the page offers to
   open that file instead. The same mobile (or name) is allowed. */
async function rejectDuplicateNationalId(db, req, self) {
  if (!req) return null;
  if (req.patient && req.patient.prev) { /* a new file linked to the former one: only of the same patient */
    const po = await getRow(db, trimToLength(req.patient.prev, 60)), a = keepDigitsOnly(po && po.nid), b = keepDigitsOnly(req.patient.nid);
    return a.length >= 5 && b.length >= 5 && a !== b ? { ok: false, error: `کد ملی با پرونده‌ی قبلی «${po.name || 'بیمار بدون نام'}» یکی نیست؛ پرونده‌ی تازه به آن وصل نمی‌شود. کد ملی را درست کنید یا بیمار را از نو پذیرش کنید.` } : null; }
  if (self && req.action === 'queueAdd' && (await getRow(db, self))) return null; /* the same admission sent again */
  const d = (await findDuplicatePatients(db, Object.assign({}, req.patient || {}, { nophone: 1 }), self)).filter(x => x.f === 'nid'); if (!d.length) return null;
  const x = d[0];
  return { ok: false, error: `این کد ملی تکراری است: برای «${x.name || 'بیمار بدون نام'}» ثبت شده است. پرونده‌ی همان بیمار را باز کنید.`, dup: d };
}
