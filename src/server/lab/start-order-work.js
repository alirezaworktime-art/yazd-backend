async function l2Build(db, l, proc, defs, fromIdx, designer) {
  const ops = []; let steps = await l2Steps(db, l.id);
  if (fromIdx >= 0 && steps.length) {
    steps.filter(s => s.idx >= fromIdx && (s.part || '') === ((steps.find(z => z.idx === fromIdx) || {}).part || '')).forEach(s => ops.push(db.prepare(`UPDATE lab_step SET st='pend', acc_by=NULL, acc_name=NULL, acc_at=NULL, done_by=NULL, done_name=NULL, done_at=NULL, dc=NULL WHERE id=?`).bind(s.id)));
  } else {
    ops.push(db.prepare('DELETE FROM lab_step WHERE lab=?').bind(l.id));
    proc.steps.forEach((s, i) => { const dp = defs.depts.find(x => x.id === Number(s.d));
      const des = designer && dp && /طراح|design|cad/i.test(dp.name);
      ops.push(db.prepare('INSERT INTO lab_step (id,lab,idx,dept,dname,grp,st,asg,asg_name) VALUES (?,?,?,?,?,?,?,?,?)').bind(uuid(), l.id, i, Number(s.d), dp ? dp.name : '؟', Number(s.g) || 0, 'pend', des ? designer.id : null, des ? designer.name : null)); });
  }
  return ops;
}
/* labStart: the lab receives an order and builds its steps. The box must be in the list; an order with parts starts by l6StartParts; a full start moves
   data.parts to data.partsOld. After it: the «نظارت» events, then the work type is remembered for the order's stage (errors there are swallowed). */
async function labStart(db, req) {
  if (req && !req._m40in) { const emp = await m40Me(db, req); if (emp && !(await l15New(db, emp, req.lid))) return M40_NO; } /* a plain lab employee starts only a new order he may accept; _m40in: called from inside an allowed step */
  await m36Mig(db);
  const req0 = req, l0 = await db.prepare('SELECT st, data FROM labs WHERE id=?').bind(String(req.lid || '')).first(), b0 = l0 ? String((parse(l0.data, {}) || {}).box || '') : '';
  if (req.box !== undefined && String(req.box).trim()) { try { req = Object.assign({}, req, { box: await l8BoxOk(db, req.box) }); } catch (x) { return { ok: false, error: x.message }; } }
  /* after a successful start (both paths): the events with the checked req, then the work type with the request as it came */
  const after = async r => {
    if (r && r.ok) { const l1 = await db.prepare('SELECT data FROM labs WHERE id=?').bind(String(req.lid || '')).first(), d = parse(l1 && l1.data, {}) || {}, from = req.from !== undefined && req.from !== '' && req.from !== null && Number(req.from) >= 0;
      await l8Ev(db, req, req.lid, 'start', { detail: (from ? 'شروع اصلاح از مرحله‌ی ' + (Number(req.from) + 1) : 'دریافت و شروع کار') + (d.wt ? ' · ' + d.wt : '') + (d.procName ? ' · پروسه ' + d.procName : '') });
      if (String(d.box || '') !== b0) await l8Ev(db, req, req.lid, 'box', { detail: 'جعبه: ' + (b0 || '—') + ' ← ' + (d.box || '—') }); }
    if (r && r.ok) {
      try { const from = req0.from !== undefined && req0.from !== '' && req0.from !== null && Number(req0.from) >= 0, f = l0 ? (parse(l0.data, {}) || {}).for : '';
        if (!from && req0.wt && f && !(Array.isArray(req0.parts) && req0.parts.length)) { const m = parse(await kvGet(db, 'm36:stwt'), {}) || {}; if (String(m[f]) !== String(Number(req0.wt))) { m[f] = Number(req0.wt); await db.batch([kvSet(db, 'm36:stwt', JSON.stringify(m))]); } }
        await m36After(db, req0.lid, { next: req0.asg }); } catch (e) { console.error('m36 after start', e && e.message); }
    }
    return r; };
  await l6Init(db);
  if (Array.isArray(req.parts) && req.parts.length) return after(await l6StartParts(db, req));
  const me = await l2Me(db, req); if (!me.recep && !me.sup && !me.nw) return { ok: false, error: 'شروع کار با حساب پذیرش یا سرپرست لابراتوار است.' };
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const steps0 = await l2Steps(db, l.id);
  if (!['new', 'recv', 'redo'].includes(l.st) && !(l.st === 'making' && !steps0.length)) return { ok: false, error: 'این سفارش در حال ساخت است یا بسته شده.' };
  const defs = await l2Defs(db), d = parse(l.data, {}) || {};
  const wt = defs.wts.find(w => w.id === Number(req.wt)), from = steps0.length && Number.isInteger(Number(req.from)) && Number(req.from) >= 0 && req.from !== '' && req.from !== null ? Number(req.from) : -1;
  if (from < 0 && !wt) return { ok: false, error: 'نوع کار را انتخاب کنید.' };
  const proc = defs.procs.find(p => p.id === Number(req.proc || (wt && wt.proc)));
  if (from < 0 && (!proc || !proc.steps.length)) return { ok: false, error: 'برای این نوع کار پروسه تعریف نشده؛ پروسه را انتخاب کنید.' };
  if (from >= 0 && !steps0.some(s => s.idx === from)) return { ok: false, error: 'مرحله‌ی انتخاب‌شده پیدا نشد.' };
  let designer = null; if (req.designer) { const s = defs.staff.find(x => x.id === String(req.designer)); if (!s) return { ok: false, error: 'طراح پیدا نشد.' }; designer = { id: s.id, name: s.name }; }
  const ops = await l2Build(db, l, proc, defs, from, designer);
  if (from < 0) { d.wt = wt.name; d.wtid = wt.id; d.proc = proc.id; d.procName = proc.name; if (designer) d.designer = designer; else delete d.designer; d.renew = (Number(d.renew) || 0) + (steps0.length ? 1 : 0); }
  else if (designer) { d.designer = designer; ops.push(db.prepare(`UPDATE lab_step SET asg=?, asg_name=? WHERE lab=? AND idx>=? AND (dname LIKE '%طراح%')`).bind(designer.id, designer.name, l.id, from)); }
  if (req.box !== undefined) d.box = tcut(req.box, 20);
  if (req.colors !== undefined) d.colors = (Array.isArray(req.colors) ? req.colors : []).map(c => tcut(c, 12)).filter(Boolean).slice(0, 6);
  if (req.prio !== undefined) d.prio = req.prio === 'urgent' ? 'urgent' : '';
  const now = nowIso(), note = tcut(req.note, 500);
  const fromS = from >= 0 ? steps0.find(s => s.idx === from) : null;
  const msg = from >= 0 ? 'شروع اصلاح از مرحله‌ی «' + fromS.dname + '»' : (steps0.length ? 'شروع دوباره (همه‌ی مراحل): ' : 'دریافت و شروع کار: ') + wt.name + (designer ? ' · طراح: ' + designer.name : '') + m27Drop(d, steps0.map(s => s.id), me.name);
  ops.push(db.prepare(`UPDATE labs SET st='making' WHERE id=?`).bind(l.id), bump(db));
  await db.batch(ops);
  const ops2 = []; await l2SaveCur(db, Object.assign({}, l, { st: 'making' }), d, ops2, { st: 'making', at: now, by: me.name, note: msg + (note ? ' — ' + note : ''), lab: 1 });
  await db.batch(ops2);
  await l2AutoScan(db, l.id);
  if (!(req.from !== '' && req.from !== null && req.from !== undefined && Number(req.from) >= 0)) { const l6 = await db.prepare('SELECT id, data FROM labs WHERE id=?').bind(String(req.lid || '')).first(); const d6 = l6 ? parse(l6.data, {}) || {} : {}; if (d6.parts) { d6.partsOld = (d6.partsOld || []).concat(d6.parts).slice(-16); delete d6.parts; await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(d6), l6.id).run(); } }
  return after({ ok: true });
}

/* «رزین پیچ‌شونده» tab: fixed short process (owner): اسکن کیلینیک → طراحی رزین → پرینت رزین → رزین پیچ شونده → ارسال به کلینیک */
const L4_RS = 990001, L4_RS_STEPS = [29, 5, 6, 21, 7];
let L4_OK = false;
async function lab4Init(db) {
  if (L4_OK) return; await l2Init(db);
  const have = (await db.prepare(`SELECT id FROM lab_dept WHERE id IN (${L4_RS_STEPS.join(',')})`).all()).results.map(r => r.id);
  const steps = L4_RS_STEPS.filter(id => have.includes(id)).map(d => ({ d, g: 0 }));
  if (!steps.length) { L4_OK = true; return; }
  const p = await db.prepare('SELECT id FROM lab_proc WHERE id=?').bind(L4_RS).first(), w = await db.prepare('SELECT id FROM lab_wt WHERE id=?').bind(L4_RS).first();
  if (!p || !w) {
    await db.batch([db.prepare('INSERT OR IGNORE INTO lab_proc (id,name,steps,active) VALUES (?,?,?,1)').bind(L4_RS, 'رزین پیچ‌شونده', JSON.stringify(steps)),
      db.prepare('INSERT OR IGNORE INTO lab_wt (id,name,proc,active,sort) VALUES (?,?,?,1,-1)').bind(L4_RS, 'رزین پیچ‌شونده', L4_RS), kvSet(db, 'l2ver', String(Date.now()))]);
  }
  L4_OK = true;
}
/* lab4Start: with no work type chosen, the one remembered for the order's stage is used (an error there is ignored), else the «رزین پیچ‌شونده» process */
async function lab4Start(db, req) {
  if (req && !req._m40in) { const emp = await m40Me(db, req); if (emp && !(await l15New(db, emp, req.lid))) return M40_NO; } /* a plain lab employee starts only a new order he may accept; _m40in: called from inside an allowed step */
  try { const fromSet = req.from !== undefined && req.from !== '' && req.from !== null; /* m36 */
    if (!req.wt && !req.proc && !fromSet && !(Array.isArray(req.parts) && req.parts.length)) { const l = await db.prepare('SELECT data FROM labs WHERE id=?').bind(String(req.lid || '')).first(), f = l ? (parse(l.data, {}) || {}).for : '', m = parse(await kvGet(db, 'm36:stwt'), {}) || {};
      if (f && m[f]) { await l2Init(db); const w = (await l2Defs(db)).wts.find(x => x.id === Number(m[f]) && x.active); if (w) req = Object.assign({}, req, { wt: w.id }); } } } catch (e) { }
  await lab4Init(db);
  const fromSet = req.from !== undefined && req.from !== '' && req.from !== null;
  if (!req.wt && !req.proc && !fromSet) { const l = await db.prepare('SELECT data FROM labs WHERE id=?').bind(String(req.lid || '')).first(); const f = l ? (parse(l.data, {}) || {}).for : ''; if (l && (!f || f === 'tryin' || !L4_FOR.includes(f))) req = Object.assign({}, req, { wt: L4_RS }); }
  return labStart(db, req);
}
