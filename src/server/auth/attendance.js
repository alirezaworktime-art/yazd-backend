/* -- attendance (personal accounts only, from the clinic internet) -- */
async function loadClinicNetworks(db) { return parseJsonOr(await kvGet(db, 'attIps'), []) || []; }
async function getMyAttendance(db, req) {
  const ips = await loadClinicNetworks(db), mine = normalizeIpAddress(req._ip || ''), inside = !ips.length ? false : ips.some(x => x.k === mine);
  if (!req._user) return { ok: true, personal: false, inside, set: ips.length > 0 };
  const { results } = await db.prepare('SELECT * FROM att WHERE uid=? AND day=? ORDER BY inAt').bind(req._user.id, tehranDay()).all();
  return { ok: true, personal: true, inside, set: ips.length > 0, rows: results };
}
async function recordAttendance(db, req) {
  if (!req._user) return { ok: false, error: 'برای ثبت ورود و خروج باید با حساب شخصی وارد شوید.' };
  const ips = await loadClinicNetworks(db); if (!ips.some(x => x.k === normalizeIpAddress(req._ip || ''))) return { ok: false, error: 'ثبت ورود و خروج فقط با اینترنت (وای‌فای) خود کلینیک ممکن است.' };
  const day = tehranDay(), now = nowIso(), open = await db.prepare(`SELECT * FROM att WHERE uid=? AND day=? AND (outAt IS NULL OR outAt='') ORDER BY inAt DESC`).bind(req._user.id, day).first();
  if (req.type === 'in') { if (open) return { ok: false, error: 'ورود امروز شما قبلاً ثبت شده است.' }; await db.prepare('INSERT INTO att (id,uid,name,role,day,inAt,outAt,inIp,outIp) VALUES (?,?,?,?,?,?,?,?,?)').bind(uuid(), req._user.id, req._user.name, req._role, day, now, '', trimToLength(req._ip, 60), '').run(); }
  else { if (!open) return { ok: false, error: 'ورودی باز برای امروز ثبت نشده است.' }; await db.prepare('UPDATE att SET outAt=?, outIp=? WHERE id=?').bind(now, trimToLength(req._ip, 60), open.id).run(); }
  return { ok: true };
}
async function manageClinicNetworks(db, req) {
  let ips = await loadClinicNetworks(db);
  if (req.op === 'add') { const k = normalizeIpAddress(req._ip || ''); if (!k || k === 'x') return { ok: false, error: 'آدرس اینترنت این دستگاه پیدا نشد.' }; if (!ips.some(x => x.k === k)) ips.push({ k, label: trimToLength(req.label, 60) || 'اینترنت کلینیک', at: nowIso() }); }
  if (req.op === 'del') ips = ips.filter(x => x.k !== String(req.k || ''));
  if (req.op) await kvSet(db, 'attIps', JSON.stringify(ips.slice(0, 20))).run();
  return { ok: true, ips, mine: normalizeIpAddress(req._ip || '') };
}
async function getAttendanceReport(db, req) {
  const from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay();
  const { results } = await db.prepare('SELECT uid, name, role, day, inAt, outAt FROM att WHERE day>=? AND day<=? ORDER BY day, inAt').bind(from, to).all();
  return { ok: true, rows: results, from, to };
}
const ROLE_LABELS = { doctor: 'پزشک', consultant: 'مشاور', staff: 'پذیرش', surgery: 'دستیار جراحی', lab: 'لابراتوار', inventory: 'انبار', manager: 'مدیر' };
