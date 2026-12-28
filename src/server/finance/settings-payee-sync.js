/* the manager settings and accounting kept in step: payees, patient tariffs (fin_svc), doctor shares (fin_fee) */
/* the settings extraction tariff (ext) is not a service price: extractions are «نسج سخت 1» at the patient's tariff; EXT IMPLANT has its own tariff (exi_start, the price a new plan starts with: owner, 2026-12-27); both healing services (deposit and cost) follow the settings «هیلینگ · هر واحد» */
const SETTINGS_SERVICE_NAMES = { exi_start: 'EXT IMPLANT', gbr: 'GBR 1', sin_o: 'سینوس باز 1', sin_c: 'سینوس بسته', alv: 'آلوئولوپلاستی', hard: 'نسج سخت 1', pon: 'پوینتیک', fgg: 'FGG', arc_unc: 'آنکاوری', crw: 'هزینه روکش', ram: 'پیوند استخوان بلاک راموس', cbct: 'CT scan', tmp: 'روکش موقت', arc_sgd: 'سرجیکال گاید', tmp_es: 'روکش موقت Essix', tmp_dn: 'روکش موقت دنچر', io_heal: ['هیلینگ امانی', 'هیلینگ'] };
const BRAND_SURGERY_SERVICES = { ko: 'هزینه جراحی کره ای', it: 'هزینه جراحی ایتالیایی', sw: 'هزینه جراحی سویسی', rt: 'هزینه جراحی رووت', ir: 'هزینه جراحی ایرانی' };
const parseSettingsPrice = v => Number(String(v == null ? '' : v).replace(/[^\d]/g, '')) || 0;
async function syncSettingsToAccounting(db) {
  await initFinance(db); await backfillPaperFileShares(db); /* fa1 E: before new doctors' names reach the payees */ const s = await readSettings(db);
  const [sv, pe] = await db.batch([db.prepare('SELECT * FROM fin_svc'), db.prepare('SELECT * FROM fin_payee')]);
  const ops = [], add = [], L = a => Array.isArray(a) ? a : String(a || '').split(/\n+/);
  const has = n => { const k = personNameKey(n); return !k || pe.results.some(p => personNameKey(p.name) === k) || add.some(x => personNameKey(x[0]) === k); }; /* another spelling of a name («ئ» / «ی») is the same person */
  [[L(s.docs), 'doctor'], [L(s.assts), 'doctor'], [[s.surgeon], 'doctor'], [[s.prosDoc], 'doctor'], [L(s.recep), 'staff']].forEach(([arr, kind]) => arr.forEach(n => { n = trimToLength(String(n || '').trim(), 80); if (n && !has(n)) add.push([n, kind]); }));
  add.slice(0, 40).forEach(([n, k], i) => ops.push(db.prepare('INSERT INTO fin_payee (id,name,kind,ord,active) VALUES (?,?,?,?,1)').bind('py' + createRandomHex(5), n, k, 200 + i)));
  const P = s.prices || {}, want = {};
  Object.entries(SETTINGS_SERVICE_NAMES).forEach(([k, n]) => { const v = parseSettingsPrice((P[k] || {}).price); if (v) [].concat(n).forEach(x => { want[normalizeName(x)] = v; }); });
  Object.entries(BRAND_SURGERY_SERVICES).forEach(([b, n]) => { const v = parseSettingsPrice(((P.imp || {}).bp || {})[b]); if (v) want[normalizeName(n)] = v; });
  let np = 0; sv.results.forEach(x => { const v = want[normalizeName(x.name)]; if (v && Number(x.price) !== v) { ops.push(db.prepare('UPDATE fin_svc SET price=? WHERE id=?').bind(v, x.id)); np++; } });
  for (let i = 0; i < ops.length; i += 80) await db.batch(ops.slice(i, i + 80));
  const r = { payees: add.length, prices: np };
  /* a changed patient tariff moves the percent shares with it (error only logged) */
  try { await writeDoctorShareAmounts(db); } catch (e) { console.error('m43 sync', e && e.message); }
  return r;
}
async function getManagerCatalog(db, req, role) {
  if (role !== 'manager') return { ok: false, error: 'این بخش با ورود مدیر است.' };
  await initFinance(db); const [sv, pe, fe] = await db.batch([db.prepare('SELECT * FROM fin_svc ORDER BY ord, name'), db.prepare('SELECT * FROM fin_payee ORDER BY ord, name'), db.prepare('SELECT * FROM fin_fee')]);
  return { ok: true, svc: sv.results, payees: pe.results, fees: fe.results };
}
async function saveManagerCatalogEntry(db, req, role) {
  if (role !== 'manager') return { ok: false, error: 'این بخش با ورود مدیر است.' };
  if (!['payee', 'fees', 'svc'].includes(String(req.t || ''))) return { ok: false, error: 'نوع ناشناخته' };
  await initFinance(db);
  if (req.t === 'payee') { const n = trimToLength(String((req.x || {}).name || '').trim(), 80); if (!n) return { ok: false, error: 'نام را بنویسید.' }; const P = (await preparePayeeList(db).all()).results, z = P.find(p => normalizeName(p.name) === normalizeName(n)) || P.find(p => personNameKey(p.name) === personNameKey(n)), e = z && listSamePersonPayees(P).get(z.id); if (e) return { ok: true, id: e.id, dup: 1 }; }
  return saveCatalogEntry(db, { t: req.t, x: req.x || {} });
}
