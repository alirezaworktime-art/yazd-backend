/* ---------- stt2 (owner, 2026-12-07): the clinic's own dental terms and correction table for voice to text (the page's
   ui/stt2-dental-terms.js; the voice itself never comes here). Kept in kv stt2 as {terms, fix} (two texts, one entry per line).
   stt2 {op: get|set, v}: every role that writes notes may read it; only the manager sets it. ---------- */
async function stt2(db, req, role) {
  const op = String(req.op || 'get');
  const read = async () => { let v = {}; try { v = JSON.parse((await kvGet(db, 'stt2')) || '{}') || {}; } catch (e) { v = {}; } return { terms: String(v.terms || ''), fix: String(v.fix || '') }; };
  if (op === 'get') return { ok: true, v: await read() };
  if (op !== 'set') return { ok: false, error: 'درخواست درست نیست.' };
  if (role !== 'manager') return { ok: false, error: 'این تنظیم با مدیر است.' };
  const v = req.v && typeof req.v === 'object' ? req.v : {};
  const clean = (s, max) => String(s == null ? '' : s).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 400).map(x => x.slice(0, 200)).join('\n').slice(0, max);
  const out = { terms: clean(v.terms, 20000), fix: clean(v.fix, 20000) };
  await db.batch([kvSet(db, 'stt2', JSON.stringify(out))]); return { ok: true, v: out };
}
Object.assign(STAFF_ACTIONS, { stt2: 1 }); Object.assign(MGR_ACTIONS, { stt2: 1 }); Object.assign(DOC_ACTIONS, { stt2: 1 }); Object.assign(SURG_ACTIONS, { stt2: 1 });
Object.assign(ACC_ACTIONS, { stt2: 1 }); Object.assign(LAB_ACTIONS, { stt2: 1 }); Object.assign(INV_ACTIONS, { stt2: 1 }); /* audit: only a manager's set is logged (auth/009) */
