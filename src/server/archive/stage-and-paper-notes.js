/* ---- fx1: file number after surgery, notes on every stage, archive of paper files ---- */
const FX_ST = { reg: 'پذیرش', plan: 'طرح درمان', cons: 'مشاوره', surg: 'جراحی', sut: 'بخیه و ترخیص', unc: 'آنکاوری', impr: 'قالب‌گیری', lab: 'لابراتوار', try: 'امتحان پروتز', deliv: 'تحویل پروتز', chk: 'چکاپ و پیگیری', arc: 'بایگانی (پرونده‌ی کاغذی)', other: 'سایر' };
const FX_W = { staff: 1, doctor: 1, consultant: 1, surgery: 1, accountant: 1, lab: 1, manager: 1, inventory: 1 };
let FX_READY = false;
/* the notes table with its index, and the columns author and tos (added once) */
async function fxInit(db) {
  if (!FX_READY) {
    await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS fx_note (id TEXT PRIMARY KEY, plan TEXT, at TEXT, stage TEXT, role TEXT, by TEXT, kind TEXT, text TEXT, img TEXT, upd TEXT, updBy TEXT, del INTEGER DEFAULT 0)'),
      db.prepare('CREATE INDEX IF NOT EXISTS fx_note_plan ON fx_note (plan, at)')]);
    FX_READY = true;
  }
  if (NT2_MIG) return; for (const c of ['author', 'tos']) { try { await db.prepare('ALTER TABLE fx_note ADD COLUMN ' + c + ' TEXT').run(); } catch (e) { } } NT2_MIG = true; /* nt2 */
}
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
/* the notes of a patient, for every role */
async function fxNote(db, req, role) {
  const refused = await checkNoteWriter(db, req, role); if (refused) return refused;
  const r = await listOrSaveNote(db, req, role);
  if (role === 'lab' && r && r.ok && Array.isArray(r.notes)) r.notes = r.notes.filter(nt3ForLab);
  await addNoteRecorders(db, r);
  return r;
}
/* a note is written in the name of the signed-in person; only its own cartable (or the manager) changes it, and its writer never changes */
async function checkNoteWriter(db, req, role) {
  const op = String((req && req.op) || 'list');
  if (role === 'lab' && !(await nt3LabOk(db, req, String((req && req.id) || '')))) return M40_NOT;
  const nm = req && req._user && tcut(String(req._user.name || '').trim(), 60);
  if ((op === 'edit' || op === 'del') && req && req.nid) {
    await fxInit(db); const n = await db.prepare('SELECT role, author, by FROM fx_note WHERE id=? AND del=0').bind(tcut(req.nid, 60)).first();
    if (n && role !== 'manager' && n.role !== role) return { ok: false, error: 'هر توضیح را فقط کارتابلی که آن را نوشته (یا مدیر) تغییر می‌دهد.' };
    if (n && op === 'edit') req.author = tcut(String(n.author || n.by || '').trim(), 60) || nm || req.author; }
  else if (nm && op === 'add') req.author = nm;
  return null;
}
/* who recorded and who last changed each note */
async function addNoteRecorders(db, r) {
  try { const L = r && r.ok !== false && Array.isArray(r.notes) ? r.notes : null; const ids = L ? L.map(x => x && x.id).filter(Boolean).slice(0, 400) : [];
    if (ids.length) { const M = {}; (await db.prepare(`SELECT id, wrec, wupd FROM fx_note WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results.forEach(x => { M[x.id] = x; });
      L.forEach(x => { const m = x && M[x.id]; if (m) { if (m.wrec) x.wrec = m.wrec; if (m.wupd) x.wupd = m.wupd; } }); } } catch (e) { console.error('who1 notes', e && e.message); }
}
/* add / edit need an author and store the recipients; the lab writes at the stage «لابراتوار», with a default author, and changes only its own notes */
async function listOrSaveNote(db, req, role) {
  const op = String((req && req.op) || 'list');
  if (role === 'lab') {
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

/* ---- arc10: paper files — notes for the uncover doctor / prosthesis doctor / lab (kept in data.arc.msgs, lab notes go out with the lab order); pontic + uncover doctor is always «پزشک کلینیک» ---- */
/* the notes of a paper file, cleaned: text, recipients (NT2_K), day and author */
const a10Msgs = v => (Array.isArray(v) ? v : []).slice(0, 20).map(m => m && typeof m === 'object' ? { t: tcut(String(m.t || '').trim(), 1000), to: [...new Set((Array.isArray(m.to) ? m.to : []).map(String).filter(k => NT2_K.includes(k)))], day: isDay(m.day) ? m.day : '', by: tcut(String(m.by || '').trim(), 60) } : null).filter(m => m && m.t && m.to.length);
const a10LabMsg = p => { try { return a10Msgs(((parse(p.data, {}) || {}).arc || {}).msgs).filter(m => m.to.includes('lab')).map(m => m.t); } catch (e) { return []; } };

/* ---- nt2: notes with date, writer and recipients — paper-file notes (data.arc.msgs: day + by typed by hand, recipients) and stage notes (fx_note: date automatic, writer + recipients by hand) ---- */
const NT2_K = ['surg', 'unc', 'pros', 'lab', 'plan', 'cons', 'staff'];
let NT2_MIG = false;
/* a10Msgs: in archive/105-arc10; fxInit, fxNote: merged into archive/050-fx1 */
