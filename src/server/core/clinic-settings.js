/* the clinic settings: read, clean and save (prices, catalog, medicines) and the SMS number of the plan PDF */
async function readSettings(db) {
  const s = parseJsonOr(await kvGet(db, 'settings'), {});
  const out = Object.assign({}, DEFAULT_SETTINGS, s);
  out.prices = Object.assign({}, DEFAULT_PRICES, s.prices || {});
  out.catalog = s.catalog || []; out.groups = listAddedGroups(s);
  out.surgPwSet = !!(await kvGet(db, 'pw:surgery'));
  out.invPwSet = !!(await kvGet(db, 'pw:inventory'));
  out.labPwSet = !!(await kvGet(db, 'pw:lab'));
  out.mgrPwSet = !!(await kvGet(db, 'pw:manager'));
  /* stgpw: a manager can already log in (shared password or a personal account) — the consultant's one-time «رمز ورود مدیر» box is then hidden */
  out.mgrAny = out.mgrPwSet || !!(await db.prepare(`SELECT 1 FROM users WHERE role='manager' AND active=1`).first());
  out.staffPwSet = !!(await kvGet(db, 'pw:staff'));
  out.docPwSet = !!(await kvGet(db, 'pw:doctor'));
  out.consPwSet = !!(await kvGet(db, 'pw:consultant'));
  try { ADDED_GROUP_NAMES = Object.fromEntries(out.groups.map(g => [g.k, g.n])); SETTINGS_SURGEON_NAME = String(out.surgeon || '').trim(); } catch (e) { } /* the default surgeon, for the parts that cannot wait for the settings */
  return out;
}
function cleanPrices(p) {
  const out = {}, n = v => String(v == null ? '' : v).replace(/[^\d]/g, '').slice(0, 15);
  Object.keys(p || {}).slice(0, 200).forEach(k => { if (!/^[a-z_]{2,10}$/.test(k)) return; const v = p[k] || {}, bp = v.bp || {};
    out[k] = { price: n(v.price), bp: Object.fromEntries(Object.keys(bp).filter(isImplantGroupKey).slice(0, 80).map(g => [g, n(bp[g])])) }; });
  return out;
}
/* one change of the stored settings, written only when nobody else wrote them in between (else worked out again on the fresh ones). change(settings) → the new settings, or null = leave them */
async function updateStoredSettings(db, change) {
  for (let i = 0; i < 6; i++) {
    const raw = await kvGet(db, 'settings'), next = change(Object.assign({}, DEFAULT_SETTINGS, parseJsonOr(raw, {}))); if (!next) return false;
    const v = JSON.stringify(next), r = raw === null ? await db.prepare('INSERT OR IGNORE INTO kv (k,v,t) VALUES (?,?,?)').bind('settings', v, Date.now()).run() : await db.prepare("UPDATE kv SET v=?, t=? WHERE k='settings' AND v=?").bind(v, Date.now(), raw).run();
    if (r.meta.changes) { await kvSet(db, 'sver', String(Date.now())).run(); return true; }
  }
  return false;
}
async function setSettings(db, s, role) {
  if (s && s.mgrPw && role !== 'manager' && (role !== 'consultant' || await kvGet(db, 'pw:manager') || await db.prepare(`SELECT 1 FROM users WHERE role='manager' AND active=1`).first())) return { ok: false, error: 'رمز مدیر را فقط خود مدیر می‌تواند عوض کند (از ورود مدیر، بخش «کاربران»).' };
  if (s && (s.staffPw || s.docPw || s.consPw) && role !== 'manager') return { ok: false, error: 'رمزهای مشترک منشی، پزشک و مشاور را فقط مدیر از بخش «کاربران» عوض می‌کند.' };
 if (s && (s.surgPw || s.invPw || s.labPw) && role !== 'manager') return { ok: false, error: 'رمزهای مشترک دستیار جراحی، انباردار و لابراتوار را فقط مدیر از بخش «کاربران» عوض می‌کند.' };
  s = s || {}; PASSWORD_CACHE.clear();
  if (s.recipient && (String(s.recipient).length > 254 || !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(String(s.recipient)))) return { ok: false, error: 'ایمیل گیرنده درست نیست.' };
  if (s.catalog !== undefined && !isSameCatalog((await readSettings(db)).catalog, s.catalog)) return { ok: false, error: 'این صفحه قدیمی است و فهرست برندهای آن با فهرست فعلی فرق دارد. صفحه را تازه کنید و دوباره ذخیره کنید؛ برندها در فرم تازه‌ی «گروه و برند ایمپلنت» عوض می‌شوند.' }; /* nothing of it is stored */
  /* what this save sent over the settings as they are at the moment of writing */
  const merge = cur => ({ recipient: s.recipient !== undefined ? String(s.recipient || '').trim() : (cur.recipient || ''), clinic: s.clinic !== undefined ? String(s.clinic || '').slice(0, 200) : (cur.clinic || ''), doctor: s.doctor !== undefined ? String(s.doctor || '').slice(0, 200) : (cur.doctor || ''),
    phone: s.phone !== undefined ? String(s.phone || '').slice(0, 100) : (cur.phone || ''), surgeon: s.surgeon !== undefined ? trimToLength(s.surgeon, 80) : (cur.surgeon || ''), prosDoc: s.prosDoc !== undefined ? trimToLength(s.prosDoc, 80) : (cur.prosDoc || ''), assts: Array.isArray(s.assts) ? s.assts.map(x => trimToLength(x, 80)).filter(Boolean).slice(0, 20) : (cur.assts || []), prices: s.prices ? Object.assign({}, cur.prices || {}, mergeSentGroupTariffs(cur, cleanPrices(s.prices))) : (cur.prices || {}),
    catalog: cur.catalog || [] /* brands and groups are changed only by runImplantBrandsOp */, groups: listAddedGroups(cur),
    recep: Array.isArray(s.recep) ? s.recep.map(x => trimToLength(x, 60)).filter(Boolean).slice(0, 30) : (cur.recep || []),
    holidays: Array.isArray(s.holidays) ? s.holidays.map(x => String(x || '').trim()).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)).slice(0, 60) : (cur.holidays || []), /* ex1 */
    docs: Array.isArray(s.docs) ? s.docs.map(x => trimToLength(x, 80)).filter(Boolean).slice(0, 30) : (cur.docs || []),
    nonClin: Array.isArray(s.nonClin) ? s.nonClin.map(x => trimToLength(x, 80)).filter(Boolean).slice(0, 30) : (cur.nonClin || []),
    consent: s.consent !== undefined ? trimToLength(s.consent, 6000) : (cur.consent || ''),
    anesText: s.anesText !== undefined ? trimToLength(s.anesText, 4000) : (cur.anesText || ''), /* anesthesia instructions page of the plan PDF */
    cons2: s.cons2 && typeof s.cons2 === 'object' ? Object.fromEntries(['ext', 'nerve', 'sed', 'minor'].map(k => [k, trimToLength(s.cons2[k], 2000)])) : (cur.cons2 || null), /* cons2 */
    cap: s.cap !== undefined ? Math.max(0, Math.min(50, parseInt(toEnglishDigits(s.cap), 10) || 0)) : (cur.cap || 0) });
  // every password must differ from all the others (old and new); salted hashes are compared by verifying the plaintext
  const NEWPW = [];
  for (const [f, r, lbl] of ROLE_PASSWORD_FIELDS) {
    if (!s[f]) continue;
    if (String(s[f]).trim() === '-') { if (REQUIRED_PASSWORD_ROLES[r]) return { ok: false, error: `رمز مشترک ${lbl} را نمی‌توان برداشت؛ فقط می‌توان آن را عوض کرد.` }; await db.prepare('DELETE FROM kv WHERE k=?').bind('pw:' + r).run(); s[f] = ''; continue; }
    if (String(s[f]).length < 8) return { ok: false, error: `رمز ${lbl} حداقل ۸ حرف باشد.` };
    NEWPW.push([r, String(s[f]), lbl]);
  }
  for (const [r, pw, lbl] of NEWPW) {
    const c = NEWPW.some(([r2, pw2]) => r2 !== r && pw2 === pw) ? 'role' : await findPasswordClash(db, pw, r, '', true);
    if (c === 'role') return { ok: false, error: `رمز ${lbl} نباید با رمز بخش‌های دیگر یکی باشد.` };
    if (c === 'user') return { ok: false, error: `رمز ${lbl} با رمز یکی از حساب‌های شخصی یکی است؛ رمز دیگری انتخاب کنید.` };
  }
  if (!(await updateStoredSettings(db, merge))) return { ok: false, error: 'تنظیمات ذخیره نشد؛ دوباره ذخیره کنید.' };
  for (const [r, pw] of NEWPW) await kvSet(db, 'pw:' + r, await hashPassword(pw)).run();
  PASSWORD_CACHE.clear();
  const r = { ok: true, settings: await readSettings(db) };
  try { r.m14 = await syncSettingsToAccounting(db); } catch (e) { console.error('m14 sync', e && e.message); } /* the doctors and payees of the accounting follow the settings */
  return r;
}
function cleanMed(m) {
  m = m || {}; const y = {}, tx = {};
  Object.keys(m.y || {}).slice(0, 40).forEach(k => { if (m.y[k]) y[String(k).slice(0, 20)] = 1; });
  Object.keys(m.t || {}).slice(0, 10).forEach(k => { if (y[k]) tx[String(k).slice(0, 20)] = String(m.t[k] || '').slice(0, 300); });
  return { y, t: tx, other: String(m.other || '').slice(0, 1000) };
}

/* X1: a catalog id from the request is kept only when it already exists or is a plain slug */
async function cleanCatalogId(db, tb, raw) {
  const v = trimToLength(raw, 40); if (!v) return '';
  if (/^[a-z0-9-]{1,40}$/.test(v)) return v;
  const o = await db.prepare(`SELECT id FROM ${tb} WHERE id=?`).bind(v).first();
  return o ? v : '';
}

/* ---------- m57a (owner, 2026-11-20): the number the patient texts when they decide to be treated (printed in the PDF of a patient who wants
   to think). Kept in kv m57sms; runClinicSmsNumberOp {op: get|set, v}: everyone who prints the plan may read it, only the manager sets it. ---------- */
async function runClinicSmsNumberOp(db, req, role) {
  const op = String(req.op || 'get');
  if (op === 'get') return { ok: true, v: String((await kvGet(db, 'm57sms')) || '') };
  if (op !== 'set') return { ok: false, error: 'درخواست درست نیست.' };
  if (role !== 'manager') return { ok: false, error: 'این تنظیم با مدیر است.' };
  const v = toEnglishDigits(String(req.v || '')).replace(/[^\d]/g, '').slice(0, 13);
  if (v && !(v.length >= 8 && v.length <= 13)) return { ok: false, error: 'شماره‌ی پیامک درست نیست.' };
  await db.batch([kvSet(db, 'm57sms', v)]); return { ok: true, v };
}
