/* one person with several roles, and switching the shared passwords on and off */
/* ping tells the page which roles this person holds */
function addLoginRoles(req, r) {
  if (req.action === 'ping' && r && r.ok && req._user && Array.isArray(req._user.roles)) { r.roles = req._user.roles; r.uid = req._user.id; }
}

/* ---------- m42 (owner, 2026-11-17): clinic staff accounts — one person may hold several roles with one password and picks the cartable after login
   (request field «as»); the manager may switch off the shared password of a cartable (never the manager's own). Roles: the eight existing ones. ---------- */
const SHARED_PASSWORD_ROLES = ['staff', 'doctor', 'consultant', 'surgery', 'lab', 'inventory'];
let USER_ROLES_COLUMN_READY = false;
async function initUserRolesColumn(db) { if (USER_ROLES_COLUMN_READY) return; try { await db.prepare('ALTER TABLE users ADD COLUMN roles TEXT').run(); } catch (e) { } USER_ROLES_COLUMN_READY = true; }
const getUserRoles = u => { let r = []; try { r = JSON.parse((u && u.roles) || '[]'); } catch (e) { } r = (Array.isArray(r) ? r : []).filter(x => USER_ROLES.includes(x)); if (u && USER_ROLES.includes(u.role) && !r.includes(u.role)) r.unshift(u.role); return [...new Set(r)]; };
async function loadDisabledSharedPasswords(db) { try { const o = JSON.parse((await kvGet(db, 'pwoff')) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
/* the list of personal accounts with the roles of each */
async function userList(db) { await initUserRolesColumn(db);
  const { results } = await db.prepare('SELECT id, name, role, active, created, upd, by, lab, CASE WHEN ph IS NOT NULL AND ph<>\'\' THEN 1 ELSE 0 END hp FROM users ORDER BY active DESC, role, name').all();
  const r = { ok: true, items: results };
  try { const m = new Map((await db.prepare('SELECT id, role, roles FROM users').all()).results.map(u => [u.id, getUserRoles(u)])); (r.items || []).forEach(x => { x.roles = m.get(x.id) || [x.role]; }); } catch (e) { console.error('m42 list', e && e.message); }
  return r; }
/* shared passwords of the cartables: state and switch (manager only) */
async function runSharedPasswordsOp(db, req) { await initUserRolesColumn(db); const off = await loadDisabledSharedPasswords(db), cnt = {};
  (await db.prepare('SELECT role, roles FROM users WHERE active=1').all()).results.forEach(u => getUserRoles(u).forEach(r => { cnt[r] = (cnt[r] || 0) + 1; }));
  if (req.action === 'pwShared') { const role = String(req.role || '');
    if (!SHARED_PASSWORD_ROLES.includes(role)) return { ok: false, error: role === 'manager' ? 'رمز مشترک مدیر همیشه روشن می‌ماند.' : 'این کارتابل رمز مشترکِ قابل خاموش کردن ندارد.' };
    const turnOff = !!req.off;
    if (turnOff && !(cnt[role] > 0) && !req.ack) return { ok: false, error: 'هیچ حساب شخصی فعالی با این نقش نیست. اگر رمز مشترک خاموش شود، تا ساختن حساب شخصی کسی نمی‌تواند وارد این کارتابل شود.' };
    if (turnOff) off[role] = { at: nowIso(), by: trimToLength(req.by, 60) }; else delete off[role];
    await kvSet(db, 'pwoff', JSON.stringify(off)).run(); PASSWORD_CACHE.clear(); req.st = role; req.note = turnOff ? 'رمز مشترک خاموش شد' : 'رمز مشترک روشن شد'; }
  return { ok: true, roles: SHARED_PASSWORD_ROLES, off: Object.fromEntries(SHARED_PASSWORD_ROLES.map(r => [r, off[r] ? 1 : 0])), count: cnt }; }
