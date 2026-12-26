/* editing a lab order (teeth, bases / pontics, brands) and starting an order in several parts */
/* the teeth of an order in parts after an edit (t: the teeth of the order now). Each new tooth goes, in this order,
   1. to the place of a tooth of its jaw that this edit took off: its number was corrected (first the numbers that are new to the order, then those that were in a part before);
   2. back into the part it was taken off earlier;
   3. into a part that has no teeth any more, whatever its jaw: a correction made in two edits, or to the other jaw. That part is still being made, and it is not billed while it is empty;
   4. to the first part with teeth of its jaw, or the last part.
   off: the teeth taken off a part and not replaced (kept, also as an empty list, on a part that was emptied); bare: a part that was started without teeth. Also for the groups of an order
   not started yet (data.split). Returns [{ p, teeth }]: the teeth that could as well be of a part of another work, with the part each went into: that decides their price */
function placeTeethInParts(parts, t) {
  const at = k => (k[1] === 'R' ? -k[2] : k[2] - 1) || 0, sameJaw = (a, b) => a[0] === b[0], free = [], said = [], jaws = parts.map(p => p.teeth || []);
  parts.forEach(p => { const T = p.teeth || []; if (!T.length && !p.off) p.bare = 1; p.teeth = T.filter(k => t.includes(k));
    T.filter(k => !t.includes(k)).forEach(k => free.push({ p, k, now: 1 })); if (!T.length && !p.bare) (p.off.length ? p.off : ['']).forEach(k => free.push({ p, k })); });
  const added = t.filter(k => !parts.some(p => p.teeth.includes(k))), home = new Map(added.map(k => [k, parts.find(p => (p.off || []).includes(k))])), into = new Map(), empty = parts.filter(p => !p.teeth.length), ways = [];
  for (const k of added) { const h = home.get(k); if (h) ways.push({ k, p: h, f: free.find(f => f.p === h && !f.now && f.k === k), step: 2, far: 0 });
    free.forEach(f => { const same = sameJaw(k, f.k), step = same && f.now ? (h ? 1 : 0) : 3; if (step < 3 || empty.includes(f.p)) ways.push({ k, p: f.p, f, step, far: Math.abs(at(k) - at(f.k)) + (same ? 0 : 100) }); }); }
  const join = (k, p, f) => { into.set(k, p); p.teeth.push(k); if (f) f.taken = 1; parts.forEach(q => { if (q.off) q.off = q.off.filter(z => z !== k && !(f && q === p && z === f.k)); }); };
  for (const w of ways.sort((x, y) => x.step - y.step || x.far - y.far)) if (!into.has(w.k) && !(w.f && w.f.taken)) join(w.k, w.p, w.f);
  added.filter(k => !into.has(k)).forEach(k => join(k, parts.find(q => q.teeth.some(z => sameJaw(z, k))) || parts[parts.length - 1]));
  free.filter(f => f.now && !f.taken).forEach(f => { f.p.off = [...new Set((f.p.off || []).concat(f.k))]; });
  for (const k of added) { const p = into.get(k), h = home.get(k), jaw = q => jaws[parts.indexOf(q)].some(z => sameJaw(z, k));
    const near = parts.filter(q => q === p || q === h || free.some(f => f.p === q && f.now && sameJaw(f.k, k)) || (h ? free.some(f => f.p === q && f.now && !f.taken) : jaw(q) || (q.off || []).length > 0 || free.some(f => f.p === q && !f.now)));
    if (new Set((near.length > 1 || h || jaw(p) ? near : parts).map(q => Number(q.wtid))).size > 1) { const x = said.find(v => v.p === p); if (x) x.teeth.push(k); else said.push({ p, teeth: [k] }); } }
  return said;
}
const nameLabTeeth = T => T.map(k => formatPersianNumber(/^[UL]/.test(k) ? toFdiToothNumber(k) : k)).join('، ');
/* a part whose teeth were all taken off while the order still has other work: there is nothing left to bill in it */
const isLabPartEmptied = (d, p) => !p.bare && !!p.off && !(p.teeth || []).length && (d.parts || []).some(q => (q.teeth || []).length || q.bare);
async function editLabOrder(db, req, me) {
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const d = parseJsonOr(l.data, {}) || {}, x = req.x || {}, ch = [], now = nowIso();
  const TK = v => /^([UL][RL][1-8]|[1-4][1-8])$/.test(v);
  const set = (k, v, lbl) => { if (v === undefined) return; const o = d[k] === undefined ? '' : d[k]; if (JSON.stringify(o) === JSON.stringify(v)) return; ch.push({ k, l: lbl, o: Array.isArray(o) ? o.join(' ') : String(o), n: Array.isArray(v) ? v.join(' ') : String(v) }); d[k] = v; };
  let name = l.name, due = l.due, placed = [], joined = [];
  if (x.name !== undefined) { const n = trimToLength(x.name, 80); if (n.length < 2) return { ok: false, error: 'نام بیمار را بنویسید.' }; if (n !== l.name) { ch.push({ k: 'name', l: 'نام بیمار', o: l.name, n }); name = n; } }
  if (x.due !== undefined) { if (!isDay(x.due)) return { ok: false, error: 'تاریخ تحویل را درست بنویسید.' }; if (x.due !== l.due) { ch.push({ k: 'due', l: 'تحویل', o: l.due, n: x.due }); due = x.due; } }
  if (x.acct !== undefined) { const a = x.acct ? await db.prepare('SELECT id,name FROM lab_acct WHERE id=?').bind(String(x.acct)).first() : null; if (x.acct && !a) return { ok: false, error: 'طرف حساب پیدا نشد.' }; set('acct', a ? a.id : '', 'طرف حساب'); if (a) d.acctName = a.name; }
  if (x.teeth !== undefined) { let t = (Array.isArray(x.teeth) ? x.teeth : []).map(v => trimToLength(v, 4)).filter(TK).slice(0, 32); const o = (d.teeth || []).length; const same = T => T.slice().sort().join() === (d.teeth || []).slice().sort().join(); if (!same(t)) t = [...new Set(t)]; /* a number typed twice is one tooth */ if (same(t)) t = (d.teeth || []).slice(); set('teeth', t, 'دندان‌ها'); if (t.length !== o) d.cntChange = { from: o, to: t.length, at: now, by: trimToLength(me.name, 60), seen: 0 }; if (Array.isArray(d.pon)) d.pon = d.pon.filter(k => t.includes(k)); if (Array.isArray(d.split) && d.split.length) placeTeethInParts(d.split, t); if (Array.isArray(d.parts) && d.parts.length) { const before = parseJsonOr(l.data, {}).teeth || []; joined = t.filter(k => before.includes(k) && !d.parts.some(p => (p.teeth || []).includes(k))); placed = placeTeethInParts(d.parts, t); } }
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
  /* priced: the order has a ledger row that is not in an issued invoice, and nothing about its amount is in doubt (manual rows that went with it to its account are no doubt) */
  const says = placed.map(v => 'دندان ' + nameLabTeeth(v.teeth) + ' در بخش «' + (v.p.label || v.p.p) + '» با نوع کار «' + (v.p.wt || d.wt || '') + '» قرار گرفت. بخش‌های این سفارش نوع کار متفاوت دارند؛ اگر این درست نیست، مبلغ را از «دفتر معین فاکتورها» اصلاح کنید.').join(' ')
    /* the order was started with a tooth in no part: the row that is there was made without it, and this edit did not count the rows again */
    + (joined.length && !r && await db.prepare("SELECT 1 x FROM lab_inv WHERE lab=? AND st<>'void' AND COALESCE(kind,'')='' LIMIT 1").bind(l.id).first() ? ' دندان ' + nameLabTeeth(joined) + ' تا الان در هیچ بخشی نبود و ردیف این سفارش بدون آن حساب شده است؛ مبلغ را در «دفتر معین فاکتورها» بررسی کنید.' : '');
  const priced = r && r.ok && !says && (!r.warn || r.warn === r.moved) && await db.prepare("SELECT 1 x FROM lab_inv WHERE lab=? AND st<>'void' AND fac IS NULL AND COALESCE(kind,'')='' LIMIT 1").bind(l.id).first();
  if (r && !r.ok) r.warn = 'مبلغ ردیف این سفارش در «دفتر معین» عوض نشد. ' + (r.error || ''); /* no account is found for the order */
  const warn = [r && r.warn, says.trim()].filter(Boolean).join(' ');
  return Object.assign({ ok: true, ch }, warn ? { warn } : {}, r && r.moved ? { moved: r.moved } : {}, priced ? { priced: 1 } : {});
}

const toTextList = (x, n) => (Array.isArray(x) ? x : (x === undefined || x === null || x === '' ? [] : [x])).map(v => trimToLength(String(v), 80)).filter(Boolean).slice(0, n || 60);
const cleanToothBrands = x => { const o = {}; if (x && typeof x === 'object') for (const k of Object.keys(x).slice(0, 32)) { if (/^([UL][RL][1-8])$/.test(k) && trimToLength(x[k], 60)) o[k] = trimToLength(x[k], 60); } return o; };
const isUniversalToothKey = v => /^([UL][RL][1-8])$/.test(v);
const appendLabOrderLog = (l, e) => { const g = parseJsonOr(l.log, []) || []; g.push(Object.assign({ st: '', at: nowIso(), lab: 1 }, e)); return JSON.stringify(g.slice(-80)); };
/* start with parts */
async function startMultiPartLabOrder(db, req) {
  const me = await getLabActor(db, req); if (!me.recep && !me.sup && !me.nw) return { ok: false, error: 'شروع کار با حساب پذیرش یا سرپرست لابراتوار است.' };
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const steps0 = await listLabSteps(db, l.id);
  if (!['new', 'recv', 'redo'].includes(l.st) && !(l.st === 'making' && !steps0.length)) return { ok: false, error: 'این سفارش در حال ساخت است یا بسته شده.' };
  const defs = await getLabDefinitions(db), d = parseJsonOr(l.data, {}) || {}, P = req.parts.slice(0, 8), parts = [], ops = [db.prepare('DELETE FROM lab_step WHERE lab=?').bind(l.id)];
  let idx = 0;
  for (let i = 0; i < P.length; i++) {
    const x = P[i] || {}, wt = defs.wts.find(w => w.id === Number(x.wt)); if (!wt) return { ok: false, error: `نوع کارِ بخش ${i + 1} را انتخاب کنید.` };
    const proc = defs.procs.find(p => p.id === Number(x.proc || wt.proc)); if (!proc || !proc.steps.length) return { ok: false, error: `برای بخش ${i + 1} پروسه تعریف نشده؛ پروسه را انتخاب کنید.` };
    const teeth = (Array.isArray(x.teeth) ? x.teeth : []).map(v => trimToLength(v, 4)).filter(isUniversalToothKey).slice(0, 32);
    const label = trimToLength(x.label, 40) || (teeth.length ? teeth.join(' ') : 'بخش ' + (i + 1)), p = 'p' + (i + 1);
    parts.push({ p, label, teeth, wtid: wt.id, wt: wt.name, proc: proc.id, procName: proc.name });
    proc.steps.forEach(s => { const dp = defs.depts.find(z => z.id === Number(s.d));
      ops.push(db.prepare('INSERT INTO lab_step (id,lab,idx,dept,dname,grp,st,part) VALUES (?,?,?,?,?,?,?,?)').bind(uuid(), l.id, idx++, Number(s.d), dp ? dp.name : '؟', Number(s.g) ? (i + 1) * 100 + Number(s.g) : 0, 'pend', p)); });
  }
  if (parts.length < 2) return { ok: false, error: 'برای سفارش چندبخشی دست‌کم دو بخش لازم است.' };
  /* a tooth in no part would be made and billed by nobody */
  const alone = (d.teeth || []).filter(k => isUniversalToothKey(k) && !parts.some(q => q.teeth.includes(k))); if (alone.length) return { ok: false, error: 'دندان ' + nameLabTeeth(alone) + ' در هیچ بخشی نیست. آن را در یکی از بخش‌ها انتخاب کنید؛ اگر ساخته نمی‌شود، اول از «ویرایش سفارش» برش دارید.' };
  /* the sheet was open while the order was edited: a tooth that is no longer in the order would be billed */
  const gone = (d.teeth || []).length ? parts.flatMap(q => q.teeth).filter(k => !d.teeth.some(z => z === k || z === toFdiToothNumber(k))) : []; if (gone.length) return { ok: false, error: 'دندان ' + nameLabTeeth([...new Set(gone)]) + ' دیگر در این سفارش نیست؛ سفارش را دوباره باز کنید و از نو شروع کنید.' };
  if (Array.isArray(d.parts)) d.partsOld = (d.partsOld || []).concat(d.parts).slice(-16); d.parts = parts; d.wt = parts.map(p => p.wt).join(' + '); d.wtid = parts[0].wtid; d.proc = parts[0].proc; d.procName = parts.map(p => p.procName).join(' + ');
  d.renew = (Number(d.renew) || 0) + (steps0.length ? 1 : 0);
  if (req.box !== undefined) d.box = trimToLength(req.box, 20); if (req.prio !== undefined) d.prio = req.prio === 'urgent' ? 'urgent' : '';
  const note = trimToLength(req.note, 500), msg = 'دریافت و شروع کار چندبخشی: ' + parts.map(p => p.label + ' ← ' + p.wt).join(' · ') + closeOutsourcingOfSteps(d, steps0.map(s => s.id), me.name);
  ops.push(db.prepare(`UPDATE labs SET st='making' WHERE id=?`).bind(l.id), bumpQueueVersion(db)); await db.batch(ops);
  const o2 = []; await queueCurrentLabStepSave(db, Object.assign({}, l, { st: 'making' }), d, o2, { st: 'making', at: nowIso(), by: me.name, note: msg + (note ? ' — ' + note : ''), lab: 1 }); await db.batch(o2);
  try { await completeClinicScanSteps(db, l.id); } catch (e) { }
  return { ok: true };
}
