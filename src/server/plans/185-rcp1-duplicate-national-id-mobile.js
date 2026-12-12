/* ---------- rcp1 (owner, 2026-12-10): reception admission — a national id or mobile number that is already on another file is refused unless the reception
   confirmed it («این کد ملی / موبایل برای ‹نام› ثبت شده. می‌خواهی ادامه بدهی؟» → ادامه). queueAdd and queueUpdate; a new treatment period of the same
   patient (prev) and a retry of the same admission are not duplicates. The answer carries dup: [{id, name, f: 'nid'|'phone'}] for the page's question. ---------- */
const rcp1Dg = v => toEnD(String(v || '')).replace(/\D/g, '');
const rcp1Ph = v => { const d = rcp1Dg(v); return d.length >= 10 ? d.slice(-10) : ''; }; /* 0912…, +98912…, 0098912… are one number */
async function rcp1Dup(db, p, self) {
  p = p || {}; const nid = rcp1Dg(p.nid), ph = p.nophone ? '' : rcp1Ph(p.phone);
  if (nid.length < 5 && !ph) return [];
  /* the file being edited and its own earlier / later treatment periods are the same patient */
  const skip = new Set([self]); if (self) { try { const o = await getRow(db, self); const d = o ? (parse(o.data, {}) || {}) : {}; if (d.h && d.h.prev) skip.add(String(d.h.prev)); (Array.isArray(d.next) ? d.next : []).forEach(x => skip.add(String(x))); } catch (e) { } }
  const { results } = await db.prepare("SELECT id, name, nid, CASE WHEN json_valid(data) THEN json_extract(data,'$.h.phone') END ph, CASE WHEN json_valid(data) THEN json_extract(data,'$.h.name') END hn FROM plans").all();
  const out = [];
  for (const r of results || []) {
    if (!r || skip.has(r.id)) continue;
    const f = nid.length >= 5 && rcp1Dg(r.nid) === nid ? 'nid' : ph && rcp1Ph(r.ph) === ph ? 'phone' : '';
    if (f) out.push({ id: r.id, name: String(r.name || r.hn || '').slice(0, 200), f });
    if (out.length >= 5) break;
  }
  return out;
}
/* the refusal; null when the admission may go on */
/* cl15 #15 (owner, 2026-12-12): only a national id already on another file is refused, and with no override (dupOk is ignored): the page offers to
   open that file instead. The same mobile (or name) is allowed. */
async function rcp1Gate(db, req, self) {
  if (!req || (req.patient && req.patient.prev)) return null;
  if (self && req.action === 'queueAdd' && (await getRow(db, self))) return null; /* the same admission sent again */
  const d = (await rcp1Dup(db, Object.assign({}, req.patient || {}, { nophone: 1 }), self)).filter(x => x.f === 'nid'); if (!d.length) return null;
  const x = d[0];
  return { ok: false, error: `این کد ملی تکراری است: برای «${x.name || 'بیمار بدون نام'}» ثبت شده است. پرونده‌ی همان بیمار را باز کنید.`, dup: d };
}
/* read only: the page asks before sending (rcp1Dup {patient, id}) → {ok, dup} */
STAFF_ACTIONS.rcp1Dup = 1; AUDIT_SKIP.rcp1Dup = 1;
/* the gate runs here, before every other step of queueAdd / queueUpdate (e.g. fx7a's claim of an online form), so a refusal changes nothing */
{ const _arR1 = arc6Route; arc6Route = async function (db, req, role) { if (req && (req.action === 'queueAdd' || req.action === 'queueUpdate')) { const g = await rcp1Gate(db, req, typeof req.id === 'string' ? req.id.slice(0, 60) : ''); if (g) return g; }
  if (req && req.action === 'rcp1Dup') { if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با این ورود ممکن نیست.' }; return { ok: true, dup: (req.patient && req.patient.prev) ? [] : await rcp1Dup(db, req.patient, typeof req.id === 'string' ? req.id.slice(0, 60) : '') }; } return _arR1.apply(this, arguments); }; }
