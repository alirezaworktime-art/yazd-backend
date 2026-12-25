/* editing a lab order (teeth, bases / pontics, brands) and starting an order in several parts */
async function editLabOrder(db, req, me) {
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const d = parseJsonOr(l.data, {}) || {}, x = req.x || {}, ch = [], now = nowIso();
  const TK = v => /^([UL][RL][1-8]|[1-4][1-8])$/.test(v);
  const set = (k, v, lbl) => { if (v === undefined) return; const o = d[k] === undefined ? '' : d[k]; if (JSON.stringify(o) === JSON.stringify(v)) return; ch.push({ k, l: lbl, o: Array.isArray(o) ? o.join(' ') : String(o), n: Array.isArray(v) ? v.join(' ') : String(v) }); d[k] = v; };
  let name = l.name, due = l.due;
  if (x.name !== undefined) { const n = trimToLength(x.name, 80); if (n.length < 2) return { ok: false, error: 'نام بیمار را بنویسید.' }; if (n !== l.name) { ch.push({ k: 'name', l: 'نام بیمار', o: l.name, n }); name = n; } }
  if (x.due !== undefined) { if (!isDay(x.due)) return { ok: false, error: 'تاریخ تحویل را درست بنویسید.' }; if (x.due !== l.due) { ch.push({ k: 'due', l: 'تحویل', o: l.due, n: x.due }); due = x.due; } }
  if (x.acct !== undefined) { const a = x.acct ? await db.prepare('SELECT id,name FROM lab_acct WHERE id=?').bind(String(x.acct)).first() : null; if (x.acct && !a) return { ok: false, error: 'طرف حساب پیدا نشد.' }; set('acct', a ? a.id : '', 'طرف حساب'); if (a) d.acctName = a.name; }
  if (x.teeth !== undefined) { let t = (Array.isArray(x.teeth) ? x.teeth : []).map(v => trimToLength(v, 4)).filter(TK).slice(0, 32); const o = (d.teeth || []).length; if (t.slice().sort().join() === (d.teeth || []).slice().sort().join()) t = (d.teeth || []).slice(); set('teeth', t, 'دندان‌ها'); if (t.length !== o) d.cntChange = { from: o, to: t.length, at: now, by: trimToLength(me.name, 60), seen: 0 }; if (Array.isArray(d.pon)) d.pon = d.pon.filter(k => t.includes(k)); if (Array.isArray(d.parts) && d.parts.length) { const had = d.parts.filter(p => (p.teeth || []).length || p.empty); d.parts.forEach(p => { p.teeth = (p.teeth || []).filter(k => t.includes(k)); }); t.filter(k => !d.parts.some(p => p.teeth.includes(k))).forEach(k => { const p = d.parts.find(q => q.teeth.some(z => z[0] === k[0])) || d.parts[d.parts.length - 1]; p.teeth.push(k); }); had.forEach(p => { if (p.teeth.length) delete p.empty; else p.empty = 1; /* no unit of its work is left (a part started without teeth is one unit) */ }); } }
  /* lab15 #7 (owner, 2026-12-13): reception / supervisor set which teeth are pontics (the rest of the teeth are the implant bases); the amount follows the teeth (open invoice re-made below); a delivered or invoiced order only by the supervisor */
  if (x.pon !== undefined) { if (!me.sup && (['ready', 'done'].includes(l.st) || await db.prepare("SELECT 1 x FROM lab_inv WHERE lab=? AND st NOT IN ('void','cancel') AND fac IS NOT NULL LIMIT 1").bind(l.id).first())) return { ok: false, error: 'پایه و پونتیک کار تحویل‌شده یا فاکتورشده را فقط سرپرست تغییر می‌دهد.' };
    const t = Array.isArray(d.teeth) ? d.teeth : []; set('pon', [...new Set((Array.isArray(x.pon) ? x.pon : []).map(v => trimToLength(v, 4)).filter(TK))].filter(k => t.includes(k)), 'پونتیک'); }
  if (x.shade !== undefined) set('shade', trimToLength(x.shade, 20), 'رنگ');
  if (x.box !== undefined) set('box', trimToLength(parseRoundedNumber(x.box) ? String(parseRoundedNumber(x.box)) : '', 20), 'جعبه');
  if (x.note !== undefined) set('note', trimToLength(x.note, 1000), 'توضیح');
  if (x.doc !== undefined) set('doc', trimToLength(x.doc, 80), 'پزشک');
  if (x.prio !== undefined) set('prio', x.prio === 'urgent' ? 'urgent' : '', 'اولویت');
  if (x.wtid !== undefined && Number(x.wtid)) { const w = (await getLabDefinitions(db)).wts.find(w => w.id === Number(x.wtid)); if (w && w.id !== Number(d.wtid)) { const P = Array.isArray(d.parts) ? d.parts : [];
    if (new Set(P.map(p => Number(p.wtid))).size > 1) return { ok: false, error: 'بخش‌های این سفارش نوع کار متفاوت دارند؛ نوع کار آن از این‌جا عوض نمی‌شود.' };
    ch.push({ k: 'wt', l: 'نوع کار', o: d.wt || '', n: w.name }); P.forEach(p => { p.wtid = w.id; p.wt = w.name; }); d.wtid = w.id; d.wt = P.length ? P.map(p => p.wt).join(' + ') : w.name; } }
  if (!ch.length) return { ok: true, same: true };
  d.edits = (Number(d.edits) || 0) + 1; d.editLog = (d.editLog || []).concat([{ at: now, by: trimToLength(me.name, 60), ch }]).slice(-30);
  const log = parseJsonOr(l.log, []) || []; log.push({ st: '', at: now, by: trimToLength(me.name, 60), note: 'ویرایش سفارش: ' + ch.map(c => c.l + ' «' + (c.o || '—') + '» ← «' + (c.n || '—') + '»').join('، '), lab: 1 });
  await db.batch([db.prepare('UPDATE labs SET name=?, due=?, data=?, log=?, upd=? WHERE id=?').bind(name, due, JSON.stringify(d), JSON.stringify(log.slice(-80)), now, l.id), bumpLabVersion(db), bumpQueueVersion(db)]);
  let r = null; const inv = await db.prepare(`SELECT id FROM lab_inv WHERE lab=? AND st='open'`).bind(l.id).first(); if (inv && ch.some(c => ['acct', 'teeth', 'wt', 'pon'].includes(c.k))) r = await createLabLedgerRowsForOrder(db, l.id, me.name, (me.sup && ch.some(c => ['acct', 'wt'].includes(c.k))) ? 'list' : 'keep', parseJsonOr(l.data, {}) || {});
  /* priced: the order has a ledger row that is not in an issued invoice, and it follows the order (manual rows that went with it to its account are no doubt about its amount) */
  const priced = r && r.ok && (!r.warn || r.warn === r.moved) && await db.prepare("SELECT 1 x FROM lab_inv WHERE lab=? AND st<>'void' AND fac IS NULL AND COALESCE(kind,'')='' LIMIT 1").bind(l.id).first();
  return Object.assign({ ok: true, ch }, r && r.warn ? { warn: r.warn } : {}, r && r.moved ? { moved: r.moved } : {}, priced ? { priced: 1 } : {});
}

const toTextList = (x, n) => (Array.isArray(x) ? x : (x === undefined || x === null || x === '' ? [] : [x])).map(v => trimToLength(String(v), 80)).filter(Boolean).slice(0, n || 60);
const cleanToothBrands = x => { const o = {}; if (x && typeof x === 'object') for (const k of Object.keys(x).slice(0, 32)) { if (/^([UL][RL][1-8])$/.test(k) && trimToLength(x[k], 60)) o[k] = trimToLength(x[k], 60); } return o; };
const isUniversalToothKey = v => /^([UL][RL][1-8])$/.test(v);
const appendLabOrderLog = (l, e) => { const g = parseJsonOr(l.log, []) || []; g.push(Object.assign({ st: '', at: nowIso(), lab: 1 }, e)); return JSON.stringify(g.slice(-80)); };
/* the ledger knows the rows of an order's parts by the parts' names p1, p2 …. The same division started again keeps its names; when the teeth are divided anew the parts
   get names that no part of the order had before, so the row of an earlier part is not taken for the row of another one (partNo: the highest number used) */
function nameLabParts(d, teethOfParts) {
  const cur = Array.isArray(d.parts) ? d.parts : [], seen = (d.partsOld || []).concat(cur), key = t => [...(t || [])].sort().join(' '), left = cur.slice();
  const same = teethOfParts.map(t => { const i = left.findIndex(p => key(p.teeth) === key(t)); return i < 0 ? '' : left.splice(i, 1)[0].p; }); if (cur.length && !left.length && same.every(Boolean)) return same;
  const last = Math.max(Number(d.partNo) || 0, 0, ...seen.map(p => Number(String(p.p).slice(1)) || 0)); if (last) d.partNo = last + teethOfParts.length;
  return teethOfParts.map((t, i) => 'p' + (last + i + 1));
}
/* the earlier shapes of an order that is started again (partsOld), the last of each name; p '' is the whole order. The ledger knows the teeth of an earlier part's row only from here,
   so a part that has a row is never left out, whatever the number of restarts */
async function listEarlierLabParts(db, lid, d) {
  const cur = Array.isArray(d.parts) && d.parts.length ? d.parts : d.wtid ? [{ p: '', teeth: d.teeth || [], wtid: d.wtid, wt: d.wt || '' }] : [], all = (d.partsOld || []).filter(p => !cur.some(c => c.p === p.p)).concat(cur);
  const billed = (await db.prepare(`SELECT DISTINCT part FROM lab_inv WHERE lab=? AND st<>'void' AND part IS NOT NULL`).bind(lid).all()).results.map(r => r.part);
  return all.filter((p, i) => i >= all.length - 16 || billed.includes(p.p));
}
/* start with parts */
async function startMultiPartLabOrder(db, req) {
  const me = await getLabActor(db, req); if (!me.recep && !me.sup && !me.nw) return { ok: false, error: 'شروع کار با حساب پذیرش یا سرپرست لابراتوار است.' };
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const steps0 = await listLabSteps(db, l.id);
  if (!['new', 'recv', 'redo'].includes(l.st) && !(l.st === 'making' && !steps0.length)) return { ok: false, error: 'این سفارش در حال ساخت است یا بسته شده.' };
  const defs = await getLabDefinitions(db), d = parseJsonOr(l.data, {}) || {}, P = req.parts.slice(0, 8), parts = [], ops = [db.prepare('DELETE FROM lab_step WHERE lab=?').bind(l.id)];
  const cleanTeeth = x => (Array.isArray((x || {}).teeth) ? x.teeth : []).map(v => trimToLength(v, 4)).filter(isUniversalToothKey).slice(0, 32), names = nameLabParts(d, P.map(cleanTeeth));
  let idx = 0;
  for (let i = 0; i < P.length; i++) {
    const x = P[i] || {}, wt = defs.wts.find(w => w.id === Number(x.wt)); if (!wt) return { ok: false, error: `نوع کارِ بخش ${i + 1} را انتخاب کنید.` };
    const proc = defs.procs.find(p => p.id === Number(x.proc || wt.proc)); if (!proc || !proc.steps.length) return { ok: false, error: `برای بخش ${i + 1} پروسه تعریف نشده؛ پروسه را انتخاب کنید.` };
    const teeth = cleanTeeth(x);
    const label = trimToLength(x.label, 40) || (teeth.length ? teeth.join(' ') : 'بخش ' + (i + 1)), p = names[i];
    parts.push({ p, label, teeth, wtid: wt.id, wt: wt.name, proc: proc.id, procName: proc.name });
    proc.steps.forEach(s => { const dp = defs.depts.find(z => z.id === Number(s.d));
      ops.push(db.prepare('INSERT INTO lab_step (id,lab,idx,dept,dname,grp,st,part) VALUES (?,?,?,?,?,?,?,?)').bind(uuid(), l.id, idx++, Number(s.d), dp ? dp.name : '؟', Number(s.g) ? (i + 1) * 100 + Number(s.g) : 0, 'pend', p)); });
  }
  if (parts.length < 2) return { ok: false, error: 'برای سفارش چندبخشی دست‌کم دو بخش لازم است.' };
  if (steps0.length || Array.isArray(d.parts)) d.partsOld = await listEarlierLabParts(db, l.id, d); d.parts = parts; d.wt = parts.map(p => p.wt).join(' + '); d.wtid = parts[0].wtid; d.proc = parts[0].proc; d.procName = parts.map(p => p.procName).join(' + ');
  d.renew = (Number(d.renew) || 0) + (steps0.length ? 1 : 0);
  if (req.box !== undefined) d.box = trimToLength(req.box, 20); if (req.prio !== undefined) d.prio = req.prio === 'urgent' ? 'urgent' : '';
  const note = trimToLength(req.note, 500), msg = 'دریافت و شروع کار چندبخشی: ' + parts.map(p => p.label + ' ← ' + p.wt).join(' · ') + closeOutsourcingOfSteps(d, steps0.map(s => s.id), me.name);
  ops.push(db.prepare(`UPDATE labs SET st='making' WHERE id=?`).bind(l.id), bumpQueueVersion(db)); await db.batch(ops);
  const o2 = []; await queueCurrentLabStepSave(db, Object.assign({}, l, { st: 'making' }), d, o2, { st: 'making', at: nowIso(), by: me.name, note: msg + (note ? ' — ' + note : ''), lab: 1 }); await db.batch(o2);
  try { await completeClinicScanSteps(db, l.id); } catch (e) { }
  return { ok: true };
}
