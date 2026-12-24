/* a lab step sent to an outside company and coming back */
/* the finished or skipped step comes back from an outside company by itself */
async function endStepOutsourcing(db, req) {
  try { if (req.lid && req.sid) { const s = await db.prepare('SELECT st FROM lab_step WHERE id=?').bind(String(req.sid)).first(); if (s && isLabStepFinished(s)) { let by = ''; try { by = (await getLabActor(db, req)).name || ''; } catch (e) { } await returnOutsourcedLabStep(db, req.lid, String(req.sid), by || 'لابراتوار', 1); } } } catch (e) { console.error('m27 labStep', e && e.message); }
}

/* «برون‌سپاری دپارتمان»: a step goes to an outside company (out), comes back (outBack), and their list (outs) */
async function runLabOutsourcingOp(db, req, role) {
  const op = String((req && req.op) || '');
  if (role !== 'lab' && role !== 'manager') return { ok: false, error: 'این بخش برای لابراتوار است.' };
  await initLabOfficeTables(db); const me = await getLabActor(db, req), sup = role === 'manager' || (role === 'lab' && me.sup);
  if (!sup && !me.recep) return { ok: false, error: 'برون‌سپاری با حساب سرپرست یا پذیرش لابراتوار است.' };
  if (op === 'outs') { const st = req.st === 'out' || req.st === 'back' ? req.st : '', items = [];
    const R = (await db.prepare("SELECT id, no, name, st, data FROM labs WHERE json_valid(data) AND json_type(data,'$.outs')='object' AND json_extract(data,'$.del') IS NULL ORDER BY upd DESC LIMIT 3000").all()).results;
    for (const l of R) { const d = parseJsonOr(l.data, {}) || {}; for (const [sid, o] of Object.entries(d.outs || {})) { if (!o || (st && o.st !== st)) continue; const day = String(o.at || '').slice(0, 10); if (isDay(req.from) && day < req.from) continue; if (isDay(req.to) && day > req.to) continue;
      items.push({ lid: l.id, sid, no: l.no, name: l.name || '', lst: l.st, doc: d.doc || '', acct: d.acctName || '', co: o.co, note: o.note || '', at: o.at, by: o.by || '', dname: o.dname || '', st: o.st, back_at: o.back_at || '', back_by: o.back_by || '' }); } }
    items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return { ok: true, items: items.slice(0, 1000), cos: [...new Set(items.map(x => x.co))].sort() }; }
  const lid = String(req.lid || ''), sid = String(req.sid || '');
  if (op === 'outBack') { const ok = await returnOutsourcedLabStep(db, lid, sid, me.name || 'لابراتوار', 0); return ok ? { ok: true } : { ok: false, error: 'این مرحله در برون‌سپاری نیست.' }; }
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(lid).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const d = parseJsonOr(l.data, {}) || {}, log = parseJsonOr(l.log, []) || []; if (d.del) return { ok: false, error: 'این سفارش حذف شده است.' };
  if (l.st !== 'making') return { ok: false, error: 'فقط مرحله‌ی سفارشِ در حال ساخت برون‌سپاری می‌شود.' };
  const s = (await listLabSteps(db, l.id)).find(x => x.id === sid); if (!s) return { ok: false, error: 'این مرحله پیدا نشد.' };
  if (s.st !== 'pend' && s.st !== 'acc') return { ok: false, error: 'این مرحله تمام شده است.' };
  const co = trimToLength(String(req.co || '').trim(), 80), note = trimToLength(String(req.note || '').trim(), 300); if (co.length < 2) return { ok: false, error: 'نام شرکت یا لابراتوار بیرونی را بنویسید.' };
  d.outs = d.outs && typeof d.outs === 'object' ? d.outs : {}; if (d.outs[sid] && d.outs[sid].st === 'out') return { ok: false, error: 'این مرحله همین حالا در برون‌سپاری است (' + d.outs[sid].co + ').' };
  const now = nowIso(); d.outs[sid] = { co, note, at: now, by: trimToLength(me.name, 60), dept: s.dept, dname: s.dname || '', st: 'out' };
  log.push({ st: '', at: now, by: trimToLength(me.name, 60), note: 'برون‌سپاری دپارتمان: ' + (s.dname || '') + ' → ' + co + (note ? ' — ' + note : ''), lab: 1 });
  await db.batch([db.prepare('UPDATE labs SET data=?, log=?, upd=? WHERE id=?').bind(JSON.stringify(d), JSON.stringify(log.slice(-80)), now, l.id), bumpLabVersion(db), bumpQueueVersion(db)]);
  return { ok: true, out: d.outs[sid] };
}

/* ---- m27 (owner, 2026-11-13): «برون‌سپاری دپارتمان» like the lab's own site (Hani): a waiting / accepted step of an order is handed to an outside company; it is listed in «دپارتمان‌های برون‌سپاری‌شده» until it comes back (by hand, or when the step is completed). Stored on the order: labs.data.outs[<step id>] ---- */
const returnOutsourcedLabStep = async (db, lid, sid, by, auto) => { const l = await db.prepare('SELECT id, data, log FROM labs WHERE id=?').bind(String(lid)).first(); if (!l) return false; const d = parseJsonOr(l.data, {}) || {}, o = d.outs && d.outs[sid]; if (!o || o.st !== 'out') return false; const now = nowIso(), log = parseJsonOr(l.log, []) || [];
  o.st = 'back'; o.back_at = now; o.back_by = trimToLength(by, 60); log.push({ st: '', at: now, by: trimToLength(by, 60), note: 'برگشت از برون‌سپاری: ' + (o.dname || '') + ' — ' + o.co + (auto ? ' (با تکمیل مرحله)' : ''), lab: 1 });
  await db.batch([db.prepare('UPDATE labs SET data=?, log=?, upd=? WHERE id=?').bind(JSON.stringify(d), JSON.stringify(log.slice(-80)), now, l.id), bumpLabVersion(db), bumpQueueVersion(db)]); return true; };
/* steps that are removed, skipped or closed together: their open outsourcing is closed in d (the caller saves it); returns the text for the caller's log line */
const closeOutsourcingOfSteps = (d, sids, by) => { const now = nowIso(), L = []; for (const sid of sids) { const o = d.outs && d.outs[sid]; if (!o || o.st !== 'out') continue; o.st = 'back'; o.back_at = now; o.back_by = trimToLength(by, 60); L.push((o.dname || '') + ' — ' + o.co); } return L.length ? '؛ برگشت از برون‌سپاری: ' + L.join('، ') : ''; };
