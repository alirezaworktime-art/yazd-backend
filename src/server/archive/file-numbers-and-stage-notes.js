/* ---- fx1: file number after surgery, notes on every stage, archive of paper files ---- */
const FX_ST = { reg: 'پذیرش', plan: 'طرح درمان', cons: 'مشاوره', surg: 'جراحی', sut: 'بخیه و ترخیص', unc: 'آنکاوری', impr: 'قالب‌گیری', lab: 'لابراتوار', try: 'امتحان پروتز', deliv: 'تحویل پروتز', chk: 'چکاپ و پیگیری', arc: 'بایگانی (پرونده‌ی کاغذی)', other: 'سایر' };
const FX_W = { staff: 1, doctor: 1, consultant: 1, surgery: 1, accountant: 1 };
Object.assign(STAFF_ACTIONS, { fxNote: 1, fxFile: 1, fxArc: 1 }); Object.assign(DOC_ACTIONS, { fxNote: 1 }); Object.assign(SURG_ACTIONS, { fxNote: 1 }); Object.assign(ACC_ACTIONS, { fxNote: 1 }); Object.assign(MGR_ACTIONS, { fxNote: 1 });
Object.assign(EV_CAT, { fxNote: 'plan', fxFile: 'plan', fxArc: 'plan' });
let FX_READY = false;
/* fxInit = layers fx1 (base: table + index) + nt2 (columns author, tos once; NT2_MIG in plans/107) */
async function fxInit(db) {
  if (!FX_READY) {
    await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS fx_note (id TEXT PRIMARY KEY, plan TEXT, at TEXT, stage TEXT, role TEXT, by TEXT, kind TEXT, text TEXT, img TEXT, upd TEXT, updBy TEXT, del INTEGER DEFAULT 0)'),
      db.prepare('CREATE INDEX IF NOT EXISTS fx_note_plan ON fx_note (plan, at)')]);
    FX_READY = true;
  }
  if (NT2_MIG) return; for (const c of ['author', 'tos']) { try { await db.prepare('ALTER TABLE fx_note ADD COLUMN ' + c + ' TEXT').run(); } catch (e) { } } NT2_MIG = true; /* nt2 */
}
const fxNum = v => String(v == null ? '' : v).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).trim();
const FX_FILE_RE = /^[0-9A-Za-z\u0600-\u06FF\/\-_. ]{1,20}$/;
const fxFileUsed = async (db, f, id) => { try { return await db.prepare("SELECT id, name FROM plans INDEXED BY plans_hfile WHERE json_valid(data) AND CAST(json_extract(data,'$.h.file') AS TEXT)=? AND id<>? LIMIT 1").bind(f, id || '').first(); } catch (e) { return db.prepare("SELECT id, name FROM plans WHERE json_valid(data) AND CAST(json_extract(data,'$.h.file') AS TEXT)=? AND id<>? LIMIT 1").bind(f, id || '').first(); } }; /* pf1: use the index */
async function fxMaxNo(db) {
  let n = xlNum(await kvGet(db, 'xl:fileno'));
  if (!n) { const { results } = await db.prepare("SELECT json_extract(data,'$.h.file') f FROM plans WHERE json_valid(data)").all(); results.forEach(r => { const f = xlNum(r.f); if (f > n && f < 10000000) n = f; }); if (n < 1000) n = 1000; await kvSet(db, 'xl:fileno', String(n)).run(); }
  return n;
}
async function fxNextNo(db) { let n = (await fxMaxNo(db)) + 1; for (let i = 0; i < 30 && await fxFileUsed(db, String(n), ''); i++) n++; return String(n); }
/* keep the number and the archive data when a form saved in a browser does not carry them */
function fxKeep(old, nd) { if (!nd || typeof nd !== 'object') return; const oh = (old && old.h) || {}; nd.h = nd.h || {}; for (const k of ['file', 'arc']) if (oh[k] && !nd.h[k]) nd.h[k] = oh[k]; for (const k of ['arc', 'parts', 'quote']) if (old && old[k] && !nd[k]) nd[k] = old[k]; }
/* the stage a new note belongs to by default (same steps as the path bar of the patient file) */
function fxStage(o, tasks) {
  const pr = parse(o.pros, null), q = o.queue || '';
  if (pr && pr.stage) { const s = pr.stage;
    if (s === 'done') return 'chk'; if (s === 'deliv') return 'deliv'; if (['rabt', 'frame', 'bite', 'tryin', 'jig'].includes(s)) return 'try'; if (s === 'lab') return 'lab'; if (s === 'impr') return 'impr';
    if (s === 'heal') return (tasks || []).some(t => t.kind === 'uncover' && !Number(t.done)) ? 'unc' : 'impr';
    if (s === 'fail' || s === 'pause') return 'other'; return 'sut'; }
  if (q === 'surgery') return 'surg'; if (q === 'surgdone' || q === 'surgpart') return 'sut';
  if (q === 'consult' || q === 'consulting' || q === 'undecided') return 'cons'; if (q === 'waiting' || q === 'reviewing') return 'plan';
  if (o.status === 'confirmed' || o.status === 'modified') return 'cons';
  return 'reg';
}
const fxNotes = async (db, plan) => { await fxInit(db); return db.prepare('SELECT id, at, stage, role, by, kind, text, img, upd, updBy, author, tos FROM fx_note WHERE plan=? AND del=0 ORDER BY at').bind(plan).all().then(r => r.results); }; /* nt2 */
async function fxFile(db, req, role) {
  if (role !== 'staff' && role !== 'consultant') return { ok: false, error: 'شماره پرونده را پذیرش (منشی) یا مشاور ثبت می‌کند.' };
  if (req.op === 'next') return { ok: true, next: await fxNextNo(db) };
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const f = fxNum(req.file);
  if (!f) return { ok: false, error: 'شماره پرونده را بنویسید.' };
  if (!FX_FILE_RE.test(f)) return { ok: false, error: 'شماره پرونده را درست بنویسید (حداکثر ۲۰ حرف؛ عدد، حرف، / یا -).' };
  const ex = await fxFileUsed(db, f, o.id); if (ex) return { ok: false, error: 'شماره پرونده‌ی ' + f + ' قبلاً به «' + (ex.name || 'بیمار دیگر') + '» داده شده است.' };
  const d = parse(o.data, {}) || {}; d.h = d.h || {}; const old = d.h.file ? String(d.h.file) : '';
  const paper = d.h.arc && d.h.pfile; /* the paper number and the site number are one number */
  if (old === f && !(paper && String(d.h.pfile) !== f)) return { ok: true, file: f, old };
  d.h.file = f; if (paper) d.h.pfile = f;
  const ops = [db.prepare('UPDATE plans SET data=? WHERE id=?').bind(JSON.stringify(d), o.id), bump(db)];
  if (/^\d{1,7}$/.test(f) && Number(f) > await fxMaxNo(db)) ops.push(kvSet(db, 'xl:fileno', f));
  await db.batch(ops);
  return { ok: true, file: f, old };
}
/* fxNote = layers fx1 (base) + nt2 (author required on add/edit; author + recipients saved) + pk3 (lab: stage «لابراتوار», default author, only its own notes) */
async function fxNote__0(db, req, role) {
  const op = String((req && req.op) || 'list');
  if (role === 'lab') { /* pk3 */
    if (op === 'add' || op === 'edit') { req.stage = 'lab'; if (!tcut(String(req.author || '').trim(), 60)) req.author = tcut(req.by, 60) || 'لابراتوار'; }
    if (op === 'edit' || op === 'del') { const n = await db.prepare('SELECT role FROM fx_note WHERE id=? AND del=0').bind(tcut(req.nid, 60)).first(); if (!n) return { ok: false, error: 'این توضیح پیدا نشد.' }; if (n.role !== 'lab') return { ok: false, error: 'لابراتوار فقط توضیح‌های خودش را می‌تواند تغییر دهد.' }; } }
  if (op === 'add' || op === 'edit') { if (!tcut(String(req.author || '').trim(), 60)) return { ok: false, error: 'نویسنده‌ی توضیح را بنویسید.' }; } /* nt2 */
  const nt2Who = nid => db.prepare('UPDATE fx_note SET author=?, tos=? WHERE id=?').bind(tcut(String(req.author || '').trim(), 60), JSON.stringify([...new Set((Array.isArray(req.to) ? req.to : []).map(String).filter(k => NT2_K.includes(k)))]), nid).run(); /* nt2 */
  await fxInit(db);
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (op === 'list') { const t = await db.prepare('SELECT kind, done FROM tasks WHERE plan=?').bind(o.id).all(); return { ok: true, notes: await fxNotes(db, o.id), stage: fxStage(o, t.results) }; }
  if (!FX_W[role]) return { ok: false, error: 'با این ورود فقط می‌توانید توضیحات را ببینید.' };
  const who = tcut(req.by, 60) || '', now = nowIso();
  if (op === 'del') {
    const n = await db.prepare('SELECT id FROM fx_note WHERE id=? AND plan=? AND del=0').bind(tcut(req.nid, 60), o.id).first(); if (!n) return { ok: false, error: 'این توضیح پیدا نشد.' };
    await db.prepare('UPDATE fx_note SET del=1, upd=?, updBy=? WHERE id=?').bind(now, who, n.id).run();
    return { ok: true, id: o.id };
  }
  const kind = req.kind === 'pen' ? 'pen' : 'text', text = tcut(req.text, kind === 'pen' ? 300 : 4000), img = kind === 'pen' ? String(req.img || '') : '';
  if (kind === 'pen' && !(img.length < 700000 && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(img))) return { ok: false, error: 'نوشته‌ی دستی ذخیره نشد؛ دوباره بنویسید.' };
  if (kind === 'text' && !text) return { ok: false, error: 'متن توضیح خالی است.' };
  const stage = typeof req.stage === 'string' && Object.prototype.hasOwnProperty.call(FX_ST, req.stage) ? req.stage : 'other';
  if (op === 'add') {
    const id = uuid();
    await db.prepare('INSERT INTO fx_note (id,plan,at,stage,role,by,kind,text,img,upd,updBy,del) VALUES (?,?,?,?,?,?,?,?,?,?,?,0)').bind(id, o.id, now, stage, role, who, kind, text, img, '', '').run();
    if (o.queue === 'waiting') await bump(db).run(); /* audit2 #7: the reception card drops «حذف از صف» at once (a note makes the admission no longer deletable) */
    if (id) await nt2Who(id);
    return { ok: true, id: o.id, nid: id, stage };
  }
  if (op === 'edit') {
    const n = await db.prepare('SELECT id FROM fx_note WHERE id=? AND plan=? AND del=0').bind(tcut(req.nid, 60), o.id).first(); if (!n) return { ok: false, error: 'این توضیح پیدا نشد.' };
    await db.prepare('UPDATE fx_note SET stage=?, kind=?, text=?, img=?, upd=?, updBy=? WHERE id=?').bind(stage, kind, text, img, now, who, n.id).run();
    if (n.id) await nt2Who(n.id);
    return { ok: true, id: o.id, nid: n.id, stage };
  }
  return { ok: false, error: 'درخواست نامعتبر' };
}
/* fxNote layer 1 (was archive/notes-for-all-roles.js) */
async function fxNote__1(db, req, role) {
  const op = String((req && req.op) || 'list');
  if (role === 'lab' && !(await nt3LabOk(db, req, String((req && req.id) || '')))) return M40_NOT;
  const nm = req && req._user && tcut(String(req._user.name || '').trim(), 60);
  if ((op === 'edit' || op === 'del') && req && req.nid) { /* the note's own cartable (or the manager) changes it; the writer never changes */
    await fxInit(db); const n = await db.prepare('SELECT role, author, by FROM fx_note WHERE id=? AND del=0').bind(tcut(req.nid, 60)).first();
    if (n && role !== 'manager' && n.role !== role) return { ok: false, error: 'هر توضیح را فقط کارتابلی که آن را نوشته (یا مدیر) تغییر می‌دهد.' };
    if (n && op === 'edit') req.author = tcut(String(n.author || n.by || '').trim(), 60) || nm || req.author; }
  else if (nm && op === 'add') req.author = nm;
  const r = await fxNote__0.apply(this, arguments);
  if (role === 'lab' && r && r.ok && Array.isArray(r.notes)) r.notes = r.notes.filter(nt3ForLab);
  return r; }
/* fxNote layer 2 (was auth/record-author-stamp.js) */
async function fxNote(db) { const r = await fxNote__1.apply(this, arguments);
  try { const L = r && r.ok !== false && Array.isArray(r.notes) ? r.notes : null; const ids = L ? L.map(x => x && x.id).filter(Boolean).slice(0, 400) : [];
    if (ids.length) { const M = {}; (await db.prepare(`SELECT id, wrec, wupd FROM fx_note WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results.forEach(x => { M[x.id] = x; });
      L.forEach(x => { const m = x && M[x.id]; if (m) { if (m.wrec) x.wrec = m.wrec; if (m.wupd) x.wupd = m.wupd; } }); } } catch (e) { console.error('who1 notes', e && e.message); }
  return r; }
async function fxArc0(db, req, role) {
  if (role !== 'staff' && role !== 'consultant') return { ok: false, error: 'پرونده‌ی کاغذی را پذیرش (منشی) یا مشاور وارد می‌کند.' };
  const a = req.arc && typeof req.arc === 'object' ? req.arc : {}, who = tcut(req.by, 60) || '', now = nowIso(), td = tehranDay();
  const h = { name: tcut(a.name, 200), phone: tcut(fxNum(a.phone), 30), nid: tcut(fxNum(a.nid), 30), age: tcut(fxNum(a.age), 10), city: tcut(a.city, 60), doc: tcut(a.doc, 80), file: fxNum(a.file) };
  if (!h.name) return { ok: false, error: 'نام بیمار را بنویسید.' };
  if (h.file && !FX_FILE_RE.test(h.file)) return { ok: false, error: 'شماره پرونده را درست بنویسید (حداکثر ۲۰ حرف؛ عدد، حرف، / یا -).' };
  const okDay = v => isDay(v) && v <= td ? v : '';
  const imps = (Array.isArray(a.imps) ? a.imps : []).slice(0, 40).filter(x => x && typeof x === 'object' && /^(UR|UL|LL|LR)[1-8]$/.test(String(x.t)))
    .map(x => ({ t: String(x.t), b: tcut(x.b, 60), sys: tcut(x.sys, 60), g: ['ir', 'ko', 'it', 'sw', 'rt'].includes(x.g) ? x.g : '', d: tcut(fxNum(x.d), 8), l: tcut(fxNum(x.l), 8), day: okDay(x.day), by: tcut(x.by, 80) }));
  const day0 = okDay(a.day);
  const A3 = arc3Ses(a, td, now, h.doc); if (A3 && A3.error) return { ok: false, error: A3.error }; const A3d = Array.isArray(A3) ? A3.map(x => x.at.slice(0, 10)) : null; /* arc3 */
  const arc = { imps, other: tcut(a.other, 2000), note: tcut(a.note, 3000), day: day0 };
  const fx2amt = v => Math.max(0, Math.min(1e12, parseInt(fxNum(v).replace(/[^\d]/g, ''), 10) || 0)); /* fx2 */
  const visits = (Array.isArray(a.visits) ? a.visits : []).slice(0, 100).filter(x => x && typeof x === 'object' && okDay(x.day)).map(x => ({ day: okDay(x.day), svc: tcut(x.svc, 120), teeth: tcut(x.teeth, 80), doc: tcut(x.doc, 80), cost: fx2amt(x.cost), paid: fx2amt(x.paid), method: FX2_M[x.method] ? x.method : 'cash', no: tcut(x.no, 40), note: tcut(x.note, 300) })).sort((p, q) => p.day < q.day ? -1 : 1);
  arc.visits = visits; const vTotal = visits.reduce((s, x) => s + x.cost, 0); arc.vt = vTotal; /* fx4 */ const aCost = arc4Amt(a.cost); if (aCost) arc.cost = aCost; const aTotal = aCost || vTotal; /* arc4 */
  // one surgery session per surgery day (the implant card, the surgery report and the prosthesis use these)
  const byDay = {}; imps.forEach(x => { const k = x.day || day0 || td; (byDay[k] = byDay[k] || []).push(x); });
  const days = Object.keys(byDay).sort();
  const sessions = A3d ? A3 : days.map((dd, i) => { const imp = {}, sel = {}; byDay[dd].forEach(x => { let k = x.t; while (imp[k]) k += 'b'; imp[k] = { b: x.b, sys: x.sys, g: x.g, d: x.d, l: x.l, ht: 'heal', hs: '', rs: 'new', note: 'پرونده‌ی کاغذی' }; sel[k] = true; });
    return { n: i + 1, at: dd + 'T10:00:00+03:30', savedAt: now, by: byDay[dd].map(x => x.by).find(Boolean) || h.doc || '', s: { imp: { sel } }, imp, fu: [], note: 'از پرونده‌ی کاغذی (بایگانی)', arc: 1 }; });
  const lastDay = A3d ? (A3d.length ? A3d[A3d.length - 1] : '') : (days.length ? days[days.length - 1] : '');
  const surg = sessions.length ? { sessions, finished: true, finishedAt: lastDay + 'T12:00:00Z', lastDay, planned: 0, actual: 0, diff: 0, arc: 1, dis: { at: now, by: who, care: false, note: 'بایگانی (پرونده‌ی کاغذی)' } } : null;
  if (h.file) { const ex = await fxFileUsed(db, h.file, tcut(req.id, 80)); if (ex) return { ok: false, error: 'شماره پرونده‌ی ' + h.file + ' قبلاً به «' + (ex.name || 'بیمار دیگر') + '» داده شده است.' }; }
  const fileOps = () => (/^\d{1,7}$/.test(h.file) ? fxMaxNo(db).then(m => Number(h.file) > m ? [kvSet(db, 'xl:fileno', h.file)] : []) : Promise.resolve([]));
  if (req.id) { /* edit an archived file: patient data, implants, other treatments, note (the prosthesis continues in its own flow) */
    const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
    const d = parse(o.data, {}) || {}; if (!(d.h && d.h.arc)) return { ok: false, error: 'این پرونده از بایگانی کاغذی نیست.' };
    const a0 = d.arc || {}, ph0 = String((d.h || {}).phone || ''); d.h = Object.assign(d.h, h, { arc: 1 }); if (!h.file) delete d.h.file;
    d.arc = Object.assign(arc, { at: a0.at || now, by: a0.by || '', upd: now, updBy: who });
    const sg0 = parse(o.surg, null), keep = ((sg0 && sg0.sessions) || []).filter(x => x && !x.arc); /* sessions done later on the site stay */
    let sg = surg ? Object.assign({}, sg0 || {}, keep.length ? { sessions: surg.sessions } : surg, { dis: (sg0 && sg0.dis) || surg.dis }) : (keep.length ? Object.assign({}, sg0) : null);
    if (sg) { sg.sessions = (surg ? surg.sessions : []).concat(keep).map((x, i) => Object.assign(x, { n: i + 1 })); if (keep.length) sg.lastDay = [sg.lastDay || '', ...keep.map(x => tehranDay(x.at))].sort().pop(); }
    await db.batch([db.prepare('UPDATE plans SET name=?, nid=?, data=?, surg=?, surgN=?, updatedAt=? WHERE id=?').bind(h.name, h.nid, JSON.stringify(d), sg ? JSON.stringify(sg) : '', sg ? (sg.sessions || []).length : 0, now, o.id), bump(db), ...(await fileOps())]);
    if (!d.fx4c) await db.prepare('UPDATE plans SET total=? WHERE id=?').bind(aTotal, o.id).run(); if (!req._arcSame) { await db.batch(fx2PayOps(db, Object.assign({}, o, { name: h.name }), visits, who, now)); FIN_FP = ''; FIN_SYNC_AT = 0; /* perf2: the next accounting read posts it */ } /* fx2 + fx4 */
    try { if (ph0 !== String(h.phone || '')) await phSync(db, o.id, ph0); } catch (e) { console.error('phSync fxArc', e && e.message); } /* audit2 #30 */
    return { ok: true, id: o.id, edit: 1 };
  }
  const open = !!a.open, type = PR2_TYPES.includes(a.type) ? a.type : 'fix', P = pr2Path(type);
  let st = String(a.stage || ''), task = '';
  if (open) { if (st === 'unc' || st === 'imprw') { task = st === 'unc' ? 'uncover' : 'impr'; st = P.includes('heal') ? 'heal' : P[0]; } else if (!P.includes(st) || st === 'done') return { ok: false, error: 'مرحله‌ی فعلی درمان را انتخاب کنید.' }; }
  const id = 'arc-' + uuid(), first = day0 || (A3d ? A3d[0] : days[0]) || td;
  const data = { h: Object.assign({}, h, { arc: 1, date: pr2J(first) }), arc: Object.assign(arc, { at: now, by: who }), s: {}, status: 'confirmed', updatedAt: now };
  if (!h.file) delete data.h.file;
  const o = { id, name: h.name, nid: h.nid, status: 'confirmed', jalali: pr2J(first), total: aTotal, edits: 0, createdAt: now, updatedAt: now, queue: surg ? 'surgdone' : 'done', queuedAt: now, doneAt: now, doneDay: td,
    data: JSON.stringify(data), surg: surg ? JSON.stringify(surg) : '', surgN: sessions.length, surgAt: surg ? now : '' };
  const pros = open ? { type, stage: st, at: now, ready: '', arc: 1, log: [{ k: st, at: now, by: who, note: 'ورود از پرونده‌ی کاغذی (بایگانی)؛ ادامه‌ی درمان' }] }
    : { type, stage: 'done', at: now, arc: 1, log: [{ k: 'done', at: now, by: who, note: 'پرونده‌ی کاغذی؛ درمان قبلاً تمام شده' }] };
  const ops = [putRow(db, o), db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pros), id), bump(db), ...(await fileOps())];
  if (task) ops.push(taskIns(db, o, task, okDay(a.due) || (isDay(a.due) ? a.due : td), imps.map(x => x.t).join(','), h.phone));
  await db.batch(ops);
  if (visits.length) { await db.batch(fx2PayOps(db, o, visits, who, now)); FIN_FP = ''; FIN_SYNC_AT = 0; /* perf2: the next accounting read posts it */ } /* fx2 */
  return { ok: true, id };
}

