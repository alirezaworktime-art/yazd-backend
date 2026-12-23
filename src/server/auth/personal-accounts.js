/* ---- personal accounts (manager) and the change log ---- */
const USER_ROLES = ['doctor', 'consultant', 'staff', 'surgery', 'lab', 'inventory', 'manager', 'accountant'];
/* userSave: a person may have several roles; the roles are checked first, then the user is saved. A lab employee who is switched off no longer holds
   waiting steps. */
async function userSave(db, req) {
  await initUserRolesColumn(db); const u = (req && req.u) || {}; let roles = null; /* m42 */
  if (Array.isArray(u.roles)) { roles = [...new Set(u.roles.filter(x => USER_ROLES.includes(x)))]; if (!roles.length) return { ok: false, error: 'دست‌کم یک نقش انتخاب کنید.' };
    u.role = roles.includes('lab') ? 'lab' : roles[0]; }
  const r = await (async () => { /* base */
    const u = req.u || {}, name = trimToLength(String(u.name || '').trim(), 60), role = USER_ROLES.includes(u.role) ? u.role : '', pw = String(u.pw || ''), now = nowIso();
    if (name.length < 2) return { ok: false, error: 'نام را کامل بنویسید.' };
    if (!role) return { ok: false, error: 'نقش را انتخاب کنید.' };
    const old = u.id ? await db.prepare('SELECT * FROM users WHERE id=?').bind(String(u.id)).first() : null;
    if (u.id && !old) return { ok: false, error: 'این کاربر پیدا نشد.' };
    if (!old && !pw) return { ok: false, error: 'برای کاربر تازه رمز بگذارید.' };
    let ph = old ? old.ph : '', pk = old ? old.pk || '' : '';
    if (pw) {
      if (pw.length < 8) return { ok: false, error: 'رمز باید دست‌کم ۸ حرف یا رقم باشد.' };
      const clash = await findPasswordClash(db, pw, '', old ? old.id : '', false);
      ph = await hashPassword(pw); pk = await getPasswordTag(pw);
      if (clash) return { ok: false, error: 'این رمز قابل استفاده نیست؛ رمز دیگری انتخاب کنید.' };
    }
    const active = u.active === false || u.active === 0 ? 0 : 1, by = trimToLength(req.by, 60);
    let labj = old ? old.lab || null : null; if (role === 'lab' && u.lab && typeof u.lab === 'object') { const LD = await getLabDefinitions(db), dep = new Set(LD.depts.map(d => d.id)); labj = JSON.stringify({ depts: (Array.isArray(u.lab.depts) ? u.lab.depts : []).map(Number).filter(x => dep.has(x)).slice(0, 120), sup: u.lab.sup ? 1 : 0, recep: u.lab.recep ? 1 : 0, designer: u.lab.designer ? 1 : 0, nw: u.lab.nw ? 1 : 0 }); } /* lab15 #2: nw = «پذیرش کار تازه» */
    if (active && !ph) return { ok: false, error: 'برای فعال کردن این حساب اول رمز بگذارید.' };
    if (old) await db.prepare('UPDATE users SET name=?, role=?, ph=?, pk=?, active=?, upd=?, by=?, lab=? WHERE id=?').bind(name, role, ph, pk || null, active, now, by, labj, old.id).run();
    else await db.prepare('INSERT INTO users (id,name,role,ph,pk,active,created,upd,by,lab) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(uuid(), name, role, ph, pk, active, now, now, by, labj).run();
    PASSWORD_CACHE.clear(); QUEUE_CACHE.clear(); if (role === 'lab' || (old && old.role === 'lab')) await bumpLabDefinitionsVersion(db).run();
    return { ok: true };
  })();
  /* m36: an employee who is switched off no longer holds waiting steps */
  try { const u = (req && req.u) || {}; if (r && r.ok && u.id && u.role === 'lab' && (u.active === false || u.active === 0)) {
    const x = await db.prepare(`UPDATE lab_step SET asg=NULL, asg_name=NULL WHERE asg=? AND st='pend' AND lab IN (SELECT id FROM labs WHERE st IN ('new','recv','making','redo'))`).bind(String(u.id)).run();
    if (x.meta && x.meta.changes) await db.batch([bumpLabVersion(db), bumpQueueVersion(db)]); } } catch (e) { console.error('m36 userSave', e && e.message); }
  try { if (r && r.ok && roles) { const row = u.id ? { id: String(u.id) } : await db.prepare('SELECT id FROM users WHERE name=? AND role=? ORDER BY created DESC LIMIT 1').bind(trimToLength(String(u.name || '').trim(), 60), u.role).first(); /* m42 */
    if (row) { await db.prepare('UPDATE users SET roles=? WHERE id=?').bind(JSON.stringify(roles), row.id).run(); PASSWORD_CACHE.clear(); } } } catch (e) { console.error('m42 save', e && e.message); return { ok: false, error: 'نقش‌ها ذخیره نشد. دوباره تلاش کنید.' }; }
  return r;
}
