const LAB_FILE_KINDS = ['scan', 'design', 'photo', 'other', 'ophoto', 'pphoto'];
const LAB_FILE_EXTENSION_PATTERN = /\.(stl|ply|obj|zip|rar|7z|dcm|3oxz|constructioninfo|jpg|jpeg|jfif|png|webp|heic|heif|gif|bmp|tif|tiff|pdf|mp4|mov|html|htm|txt|webm|ogg|oga|m4a|mp3|wav|aac)$/i;
const LAB_FILE_CHUNK_LIMIT = 1450000, LAB_FILE_SIZE_LIMIT = 120 * 1024 * 1024;

async function searchLabFiles(db, req) {
  const W = ['f.del=0', 'f.done=1', "f.lab<>''"], B = [] /* up2: patient-file scans are not lab files */, q = trimToLength(String(req.q || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/^#/, '').trim(), 60);
  if (q) { if (/^\d+$/.test(q)) { W.push('(l.no=? OR f.name LIKE ?)'); B.push(Number(q), '%' + q + '%'); } else { W.push('(f.name LIKE ? OR l.name LIKE ?)'); B.push('%' + q + '%', '%' + q + '%'); } }
  if (req.kind) { W.push('f.kind=?'); B.push(trimToLength(req.kind, 20)); }
  const lim = 80, off = Math.max(0, Number(req.page || 0)) * lim, base = `FROM lab_file f LEFT JOIN labs l ON l.id=f.lab WHERE ${W.join(' AND ')}`;
  const rows = (await db.prepare(`SELECT f.id, f.lab, f.kind, f.name, f.size, f.gz, f.by, f.role, f.at, l.no, l.name AS pname, l.st, l.data ${base} ORDER BY f.at DESC LIMIT ? OFFSET ?`).bind(...B, lim, off).all()).results;
  const tot = await db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(f.size),0) s ${base}`).bind(...B).first();
  const kinds = (await db.prepare(`SELECT kind, COUNT(*) n, COALESCE(SUM(size),0) s FROM lab_file WHERE del=0 AND done=1 AND lab<>'' GROUP BY kind`).all()).results;
  const ids = [...new Set(rows.map(r => r.lab))], st = {};
  if (ids.length) for (const s of (await db.prepare(`SELECT * FROM lab_step WHERE lab IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results) (st[s.lab] = st[s.lab] || []).push(s);
  return { ok: true, total: tot.n, size: tot.s, kinds, files: rows.map(r => { const x = toLabOrderRow({ id: r.lab, st: r.st, data: r.data, name: r.pname, no: r.no }, st[r.lab]); return { id: r.id, lab: r.lab, kind: r.kind, name: r.name, size: r.size, by: r.by, at: r.at, no: r.no, pname: r.pname, st: r.st, cur: x.cur || (LAB_ORDER_STATUS_LABELS[r.st] || r.st || '') }; }) };
}

/* a long file name is cut but keeps its extension */
const cleanLabFileName = n => { n = String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim(); if (n.length <= 120) return n; const m = n.match(/(\.[A-Za-z0-9]{1,16})$/), ext = m ? m[1] : ''; return n.slice(0, 119 - ext.length).trim() + '…' + ext; };

/* ---- up2: intraoral scans kept in the patient file (lab_file rows with lab='' + plan), listed, attached to a lab order without a new upload ---- */
const INTRAORAL_SCAN_FILE_PATTERN = /\.(stl|ply|obj|zip|rar|7z|dcm|3oxz|constructioninfo)$/i;

/* one order: checked in getLabOrder */
/* files of an order — runLabFileOp, in run order: m40 (here: a plain lab employee, only his orders) → up2 (scans of the patient file, lab='',
   ops begin without lid + pid / chunk / del of such a file / plist / attach) → lab8 (file names keep the extension; «نظارت» events fileUp / fileDel) → lab2 (files of a lab order, ops begin / chunk / get / del) */
async function runLabFileOp(db, req, role) {
  const op = String((req && req.op) || '');
  /* m40 */
  { const me40 = role === 'lab' ? await getPlainLabEmployee(db, req) : null;
    if (me40) { if (op === 'plist' || op === 'attach') return LAB_ORDER_NOT_REFERRED; /* scans of the clinic patient file are not a lab order's files */
      let lid = String(req.lid || '');
      /* a file action follows the file's own order: the order sent with it must be the same one */
      if (req.fid) { const f = await db.prepare('SELECT lab FROM lab_file WHERE id=?').bind(String(req.fid)).first(); if (f) { if (lid && lid !== String(f.lab || '')) return LAB_ORDER_NOT_REFERRED; lid = String(f.lab || ''); } }
      if (!(await canAccessLabOrder(db, me40, lid))) return LAB_ORDER_NOT_REFERRED; } }
  /* up2: patient-file scans */
  if (op === 'begin' && !req.lid && req.pid) {
    if (role === 'manager' || role === 'lab' || role === 'inventory') return { ok: false, error: 'اسکن پرونده را پذیرش، مشاور یا پزشک می‌گذارد.' };
    const o = await getRow(db, String(req.pid)); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
    const name = cleanLabFileName(req.name), size = Number(req.size) || 0, n = Number(req.n) || 0;
    if (!INTRAORAL_SCAN_FILE_PATTERN.test(name)) return { ok: false, error: 'اینجا فقط فایل اسکن (STL، PLY، OBJ، ZIP، RAR، 7Z، DCM) گذاشته می‌شود.' };
    if (size <= 0 || size > LAB_FILE_SIZE_LIMIT) return { ok: false, error: 'حجم فایل بیش از ۱۲۰ مگابایت است.' };
    if (n < 1 || n > 200) return { ok: false, error: 'درخواست نامعتبر' };
    const c = await db.prepare("SELECT COUNT(*) c FROM lab_file WHERE plan=? AND lab='' AND del=0").bind(o.id).first(); if (c && c.c >= 60) return { ok: false, error: 'این پرونده بیش از ۶۰ فایل اسکن دارد.' };
    const me = await getLabActor(db, req), who = me.name || ROLE_LABELS_FOR_LAB[role] || role, id = uuid();
    await db.prepare('INSERT INTO lab_file (id,lab,plan,kind,name,size,gz,n,done,by,uid,role,at,del) VALUES (?,?,?,?,?,?,?,?,0,?,?,?,?,0)').bind(id, '', o.id, 'scan', name, size, req.gz ? 1 : 0, n, trimToLength(req.by, 60) || who, me.id || null, role, nowIso()).run();
    return { ok: true, id };
  }
  if ((op === 'chunk' || op === 'del') && req.fid) { /* patient-file scans: no lab order, no lab log */
    const f = await db.prepare("SELECT * FROM lab_file WHERE id=? AND del=0 AND lab=''").bind(String(req.fid)).first();
    if (f) {
      const mine = f.role === role || ['staff', 'consultant'].includes(role);
      if (op === 'del') { if (!mine) return { ok: false, error: 'فایل را فقط کسی که گذاشته یا پذیرش حذف می‌کند.' }; await db.batch([db.prepare('UPDATE lab_file SET del=1 WHERE id=?').bind(f.id), db.prepare('DELETE FROM lab_fchunk WHERE fid=?').bind(f.id), bumpLabVersion(db)]); return { ok: true }; }
      if (f.done) return { ok: true, done: 1 };
      if (f.role !== role) return { ok: false, error: 'این کار مجاز نیست.' };
      const i = Number(req.i), d = String(req.d || '');
      if (!Number.isInteger(i) || i < 0 || i >= f.n || !d || d.length > LAB_FILE_CHUNK_LIMIT || !/^[A-Za-z0-9+/=]+$/.test(d)) return { ok: false, error: 'تکه‌ی فایل نامعتبر است.' };
      await db.prepare('INSERT OR REPLACE INTO lab_fchunk (fid,i,d) VALUES (?,?,?)').bind(f.id, i, d).run();
      const c = await db.prepare('SELECT COUNT(*) c FROM lab_fchunk WHERE fid=?').bind(f.id).first();
      if (c.c >= f.n) { await db.batch([db.prepare('UPDATE lab_file SET done=1, at=? WHERE id=?').bind(nowIso(), f.id), bumpLabVersion(db)]); return { ok: true, done: 1 }; }
      return { ok: true, done: 0 };
    }
  }
  if (op === 'plist') {
    const { results } = await db.prepare("SELECT id, kind, name, size, gz, n, done, by, role, at FROM lab_file WHERE plan=? AND lab='' AND del=0 ORDER BY at").bind(String(req.pid || '')).all();
    return { ok: true, files: results };
  }
  if (op === 'attach') {
    if (role === 'manager') return { ok: false, error: 'مدیر فایل اضافه نمی‌کند.' };
    const f = await db.prepare("SELECT * FROM lab_file WHERE id=? AND del=0 AND lab=''").bind(String(req.fid || '')).first(); if (!f || !f.done) return { ok: false, error: 'این اسکن پیدا نشد یا کامل بارگذاری نشده.' };
    const l = await db.prepare('SELECT id, plan FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l || l.plan !== f.plan) return { ok: false, error: 'این سفارش پیدا نشد.' };
    const ex = await db.prepare('SELECT id FROM lab_file WHERE lab=? AND name=? AND size=? AND del=0').bind(l.id, f.name, f.size).first(); if (ex) return { ok: true, id: ex.id, same: 1 };
    const id = uuid();
    await db.batch([db.prepare('INSERT INTO lab_file (id,lab,plan,kind,name,size,gz,n,done,by,uid,role,at,del) VALUES (?,?,?,?,?,?,?,?,1,?,?,?,?,0)').bind(id, l.id, l.plan, 'scan', f.name, f.size, f.gz, f.n, f.by, f.uid, role, nowIso()),
      db.prepare('INSERT INTO lab_fchunk (fid,i,d) SELECT ?, i, d FROM lab_fchunk WHERE fid=?').bind(id, f.id), bumpLabVersion(db)]);
    try { await completeClinicScanSteps(db, l.id); } catch (e) { }
    return { ok: true, id };
  }
  /* lab8: the name keeps its extension; the file row as it was before the change, for the «نظارت» event */
  if (op === 'begin') req = Object.assign({}, req, { name: cleanLabFileName(req.name) });
  const f0 = op === 'del' || op === 'chunk' ? await db.prepare('SELECT * FROM lab_file WHERE id=?').bind(String(req.fid || '')).first() : null;
  const upEv = async () => { if (f0 && !f0.done) await recordLabEvent(db, req, f0.lab, 'fileUp', { detail: f0.name + ' (' + Math.round((f0.size || 0) / 1024) + ' KB)' }); };
  /* lab2: files of a lab order */
  const me = await getLabActor(db, req), who = me.name || ROLE_LABELS_FOR_LAB[role] || role;
  const mine = f => role === 'lab' ? (me.id ? f.uid === me.id : (!f.uid && f.role === 'lab')) || me.sup : f.role === role;
  if (op === 'begin') {
    const l = await db.prepare('SELECT id, plan, st FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
    if (role === 'manager') return { ok: false, error: 'مدیر فایل اضافه نمی‌کند.' };
    const name = trimToLength(String(req.name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_'), 120), size = Number(req.size) || 0, n = Number(req.n) || 0, kind = LAB_FILE_KINDS.includes(req.kind) ? req.kind : 'other';
    if (!LAB_FILE_EXTENSION_PATTERN.test(name)) return { ok: false, error: 'نوع این فایل پذیرفته نیست (STL، PLY، OBJ، ZIP، عکس، PDF، ویدئو).' };
    if (size <= 0 || size > LAB_FILE_SIZE_LIMIT) return { ok: false, error: 'حجم فایل بیش از ۱۲۰ مگابایت است.' };
    if (n < 1 || n > 200) return { ok: false, error: 'درخواست نامعتبر' };
    const c = await db.prepare('SELECT COUNT(*) c FROM lab_file WHERE lab=? AND del=0').bind(l.id).first(); if (c && c.c >= 60) return { ok: false, error: 'این سفارش بیش از ۶۰ فایل دارد.' };
    const id = uuid();
    await db.prepare('INSERT INTO lab_file (id,lab,plan,kind,name,size,gz,n,done,by,uid,role,at,del) VALUES (?,?,?,?,?,?,?,?,0,?,?,?,?,0)').bind(id, l.id, l.plan, kind, name, size, req.gz ? 1 : 0, n, who, me.id || null, role, nowIso()).run();
    return { ok: true, id };
  }
  const f = await db.prepare('SELECT * FROM lab_file WHERE id=? AND del=0').bind(String(req.fid || '')).first(); if (!f) return { ok: false, error: 'این فایل پیدا نشد.' };
  if (op === 'chunk') {
    if (f.done) { await upEv(); return { ok: true, done: 1 }; } /* upEv: only when the row was not yet done when f0 was read */
    if (!mine(f)) return { ok: false, error: 'این کار مجاز نیست.' };
    const i = Number(req.i), d = String(req.d || '');
    if (!Number.isInteger(i) || i < 0 || i >= f.n || !d || d.length > LAB_FILE_CHUNK_LIMIT || !/^[A-Za-z0-9+/=]+$/.test(d)) return { ok: false, error: 'تکه‌ی فایل نامعتبر است.' };
    await db.prepare('INSERT OR REPLACE INTO lab_fchunk (fid,i,d) VALUES (?,?,?)').bind(f.id, i, d).run();
    const c = await db.prepare('SELECT COUNT(*) c FROM lab_fchunk WHERE fid=?').bind(f.id).first();
    if (c.c >= f.n) { await db.batch([db.prepare('UPDATE lab_file SET done=1, at=? WHERE id=?').bind(nowIso(), f.id), bumpLabVersion(db)]); if (f.role !== 'lab') await completeClinicScanSteps(db, f.lab); await upEv(); return { ok: true, done: 1 }; }
    return { ok: true, done: 0 };
  }
  if (op === 'get') {
    if (!f.done) return { ok: false, error: 'بارگذاری این فایل کامل نشده.' };
    const i = Number(req.i) || 0, c = await db.prepare('SELECT d FROM lab_fchunk WHERE fid=? AND i=?').bind(f.id, i).first();
    if (!c) return { ok: false, error: 'تکه‌ی فایل پیدا نشد.' };
    return { ok: true, d: c.d, n: f.n, gz: f.gz, name: f.name, size: f.size };
  }
  if (op === 'del') {
    if (!mine(f) && !(role !== 'lab' && ['staff', 'consultant'].includes(role) && f.role !== 'lab')) return { ok: false, error: 'فایل را فقط کسی که گذاشته (یا سرپرست) حذف می‌کند.' };
    await db.batch([db.prepare('UPDATE lab_file SET del=1 WHERE id=?').bind(f.id), db.prepare('DELETE FROM lab_fchunk WHERE fid=?').bind(f.id), bumpLabVersion(db)]);
    if (f0) await recordLabEvent(db, req, f0.lab, 'fileDel', { detail: f0.name });
    return { ok: true };
  }
  return { ok: false, error: 'درخواست نامعتبر' };
}
