/* ===== p5: online intake, post-op/prescription templates, win-back, attendance, performance, simple accounting ===== */
/* ---- fix5: separate counter for the public intake form ---- */
const getIntakeAttemptKey = ip => 'failik:' + normalizeIpAddress(ip) + ':' + Math.floor(Date.now() / 9e5);
async function isIntakeLimitReached(db, ip) { return (Number(await kvGet(db, getIntakeAttemptKey(ip))) || 0) >= 20; }
async function countIntakeAttempt(db, ip) { await db.prepare(`INSERT INTO kv (k, v, t) VALUES (?, '1', ?) ON CONFLICT(k) DO UPDATE SET v = CAST(v AS INTEGER) + 1, t = excluded.t`).bind(getIntakeAttemptKey(ip), Date.now()).run(); }

/* -- online intake form (public page /f#token) -- */
async function intakeNew(db, req) {
  const tok = createRandomHex(18), now = nowIso();
  if (Math.random() < 0.05) await db.prepare(`DELETE FROM intake WHERE created < ?`).bind(new Date(Date.now() - 90 * 864e5).toISOString()).run();
  await db.prepare('INSERT INTO intake (tok,created,exp,st,name,phone,data,sign,plan,by,filledAt) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .bind(tok, now, new Date(Date.now() + 10 * 864e5).toISOString(), 'new', trimToLength(req.name, 100), trimToLength(req.phone, 30), '', '', '', trimToLength(req.by, 60), '').run();
  return { ok: true, tok };
}
async function intakeRow(db, req) {
  const tok = String(req.tok || ''), ip = trimToLength(req._ip, 60) || 'x';
  if (await isIntakeLimitReached(db, ip)) return { err: 'تلاش زیاد بود؛ کمی بعد دوباره امتحان کنید.' };
  const r = /^[0-9a-f]{36}$/.test(tok) ? await db.prepare('SELECT * FROM intake WHERE tok=?').bind(tok).first() : null;
  if (!r) { await countIntakeAttempt(db, ip); await new Promise(x => setTimeout(x, 500)); return { err: 'این لینک معتبر نیست؛ لطفاً با کلینیک تماس بگیرید.' }; }
  if (r.st === 'used' || r.exp < nowIso()) return { err: 'این فرم بسته شده است. اگر لازم است کلینیک لینک تازه می‌فرستد.' };
  return { r };
}
async function intakeGet(db, req) {
  const { r, err } = await intakeRow(db, req); if (err) return { ok: false, error: err };
  const s = await readSettings(db), d = parseJsonOr(r.data, {});
  const fl = r.st === 'filled';
  return { ok: true, clinic: s.clinic || '', consent: s.consent || '', name: fl ? '' : (r.name || ''), phone: fl ? '' : (r.phone || ''), filled: fl, p: fl ? null : (d.p || null) };
}
async function intakeSubmit(db, req) {
  const { r, err } = await intakeRow(db, req); if (err) return { ok: false, error: err };
  if (r.st === 'filled') return { ok: false, error: 'این فرم قبلاً فرستاده شده است. اگر چیزی را باید اصلاح کنید، روز مراجعه به پذیرش بگویید.' };
  const p = cleanPatient(req.p); if (!p.name) return { ok: false, error: 'نام و نام خانوادگی را بنویسید.' };
  if (!/^0?9\d{9}$/.test(String(p.phone || '').replace(/[^\d]/g, '').replace(/^98/, '0'))) return { ok: false, error: 'شماره‌ی موبایل را درست بنویسید.' };
  const sign = String(req.sign || '');
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sign) || sign.length > 90000) return { ok: false, error: 'لطفاً رضایت‌نامه را امضا کنید.' };
  const data = { p: { name: p.name, nid: p.nid, phone: p.phone, age: p.age, city: p.city, ref: p.ref, note: p.note, med: p.med }, consent: trimToLength(req.consent, 6000) };
  await db.batch([db.prepare(`UPDATE intake SET st='filled', name=?, phone=?, data=?, sign=?, filledAt=? WHERE tok=?`).bind(p.name, p.phone, JSON.stringify(data), sign, nowIso(), r.tok), bumpQueueVersion(db)]);
  return { ok: true };
}
async function intakeUse(db, tok, plan, by) {
  const r = await db.prepare(`SELECT * FROM intake WHERE tok=? AND st='filled'`).bind(String(tok || '')).first(); if (!r) return;
  const ops = [db.prepare(`UPDATE intake SET st='used', plan=? WHERE tok=?`).bind(plan, r.tok), bumpQueueVersion(db)];
  const d = parseJsonOr(r.data, {});
  if (r.sign) ops.push(db.prepare('INSERT INTO files (id,plan,kind,name,mime,size,thumb,data,note,at,by,del) VALUES (?,?,?,?,?,?,?,?,?,?,?,0)')
    .bind(uuid(), plan, 'doc', 'امضای رضایت‌نامه (فرم آنلاین)', 'image/png', Math.round(r.sign.length * 3 / 4), r.sign.length < 60000 ? r.sign : '', r.sign.split(',')[1], trimToLength('امضا شده در ' + (r.filledAt || '').slice(0, 16).replace('T', ' ') + ' — ' + (d.consent || ''), 300), nowIso(), trimToLength(by, 60)));
  await db.batch(ops);
}
async function intakeDel(db, req) { await db.batch([db.prepare(`UPDATE intake SET st='used' WHERE tok=?`).bind(String(req.tok || '')), bumpQueueVersion(db)]); return { ok: true }; }
