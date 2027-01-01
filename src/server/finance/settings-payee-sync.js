/* the manager settings and accounting kept in step: payees, patient tariffs (fin_svc), doctor shares (fin_fee) */
/* the settings extraction tariff (ext) is not a service price: extractions are «نسج سخت 1» at the patient's tariff; EXT IMPLANT has its own tariff (exi_start, the price a new plan starts with: owner, 2026-12-27); both healing services (deposit and cost) follow the settings «هیلینگ · هر واحد» */
const SETTINGS_SERVICE_NAMES = { exi_start: 'EXT IMPLANT', gbr: 'GBR 1', sin_o: 'سینوس باز 1', sin_c: 'سینوس بسته', alv: 'آلوئولوپلاستی', hard: 'نسج سخت 1', pon: 'پوینتیک', fgg: 'FGG', arc_unc: 'آنکاوری', crw: 'هزینه روکش', ram: 'پیوند استخوان بلاک راموس', cbct: 'CT scan', tmp: 'روکش موقت', arc_sgd: 'سرجیکال گاید', tmp_es: 'روکش موقت Essix', tmp_dn: 'روکش موقت دنچر', io_heal: ['هیلینگ امانی', 'هیلینگ'] };
const BRAND_SURGERY_SERVICES = { ko: 'هزینه جراحی کره ای', it: 'هزینه جراحی ایتالیایی', sw: 'هزینه جراحی سویسی', rt: 'هزینه جراحی رووت', ir: 'هزینه جراحی ایرانی' };
/* the surgery service of each added group: «هزینه جراحی <name of the group>», made once when the group gets a tariff. A work is known by the name of its service, so a service that was
   used keeps its name when the group is renamed (groups[].svc) */
const BRAND_SURGERY_SERVICE_PREFIX = 'هزینه جراحی ', groupServiceId = k => 'brand-' + k, isGroupServiceId = id => /^brand-g\d+$/.test(String(id || ''));
const listBrandSurgeryServices = s => Object.assign({}, BRAND_SURGERY_SERVICES, Object.fromEntries(listAddedGroups(s).map(g => [g.k, g.svc || BRAND_SURGERY_SERVICE_PREFIX + g.n])));
const parseSettingsPrice = v => Number(String(v == null ? '' : v).replace(/[^\d]/g, '')) || 0;
/* the service row of an added group: the active one of its name, else its own row by id (its name may have been changed in the list of services) */
const findGroupService = (s, k, rows) => { const n = normalizeName(listBrandSurgeryServices(s)[k]); return rows.find(x => Number(x.active) === 1 && normalizeName(x.name) === n) || rows.find(x => x.id === groupServiceId(k)); };
/* the surgery service known by the name n (what a paper file records), when no service has that name any more: its own row, renamed in the list of services. A built-in one by the id it was
   made with, unless that row is another service of the first list (a list made in another order) */
function findRenamedSurgeryService(s, n, rows) {
  const N = listBrandSurgeryServices(s), k = Object.keys(N).find(x => normalizeName(N[x]) === normalizeName(n)); if (!k) return undefined; if (isAddedGroupKey(k)) return findGroupService(s, k, rows);
  const i = FIN_SVC.findIndex(x => normalizeName(x[0]) === normalizeName(n)), id = i >= 0 ? 'sv' + i : k === 'ir' ? 'svm43ir' : '', x = rows.find(r => r.id === id);
  return x && !FIN_SVC.some(f => normalizeName(f[0]) === normalizeName(x.name)) && !Object.values(N).some(v => normalizeName(v) === normalizeName(x.name)) ? x : undefined;
}
/* the missing service of every group with a tariff. used: the groups an implant to be billed has — theirs is there and active, whatever happened to the list of services, so no implant stays off the invoice */
async function ensureGroupServices(db, s, used) {
  const G = listAddedGroups(s).filter(g => used ? used.includes(g.k) : getGroupTariff(s, g.k)); if (!G.length) return; const N = listBrandSurgeryServices(s);
  const rows = (await db.prepare('SELECT id, name, ord, active FROM fin_svc').all()).results, ko = rows.find(x => normalizeName(x.name) === normalizeName(BRAND_SURGERY_SERVICES.ko)), ops = [];
  for (const g of G) { const x = findGroupService(s, g.k, rows);
    if (!x) ops.push(db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind(groupServiceId(g.k), N[g.k], 's', getGroupTariff(s, g.k), 'doctor', Number(ko && ko.ord) || 0));
    else if (used && Number(x.active) !== 1) ops.push(db.prepare('UPDATE fin_svc SET active=1 WHERE id=?').bind(x.id)); }
  if (ops.length) await db.batch(ops);
}
/* a renamed group: its service takes the new name too while no invoice or work has it; one that was used keeps the name it has */
async function keepGroupServiceName(db, k) {
  const g = listAddedGroups(await readSettings(db)).find(x => x.k === k); if (!g || !g.svc) return; await initFinance(db); await initWorkUnitTables(db); await initDayWorkTable(db);
  const id = groupServiceId(k), name = BRAND_SURGERY_SERVICE_PREFIX + g.n, st = await readSettings(db), names = listBrandSurgeryServices(st), rows = (await db.prepare('SELECT id, name FROM fin_svc').all()).results, own = rows.find(x => x.id === id), other = rows.some(x => x.id !== id && [g.svc, name].some(n => normalizeName(n) === normalizeName(x.name)));
  if (other || Object.keys(names).some(x => x !== k && normalizeName(names[x]) === normalizeName(name))) return;
  if (own) { const used = await db.prepare('SELECT 1 y FROM fin_inv WHERE lines LIKE ? UNION SELECT 1 FROM wk_unit WHERE svc=? UNION SELECT 1 FROM xl_work WHERE svc=? UNION SELECT 1 FROM plans WHERE data LIKE ? LIMIT 1').bind('%"' + id + '"%', id, id, '%"sv":' + JSON.stringify(own.name) + '%').first(); if (used) return; await db.prepare('UPDATE fin_svc SET name=? WHERE id=?').bind(name, id).run(); }
  await updateStoredSettings(db, cur => Object.assign({}, cur, { groups: listAddedGroups(cur).map(x => { if (x.k !== k || x.n !== g.n) return x; const y = Object.assign({}, x); delete y.svc; return y; }) }));
}
async function syncSettingsToAccounting(db) {
  await initFinance(db); await backfillPaperFileShares(db); /* fa1 E: before new doctors' names reach the payees */ const s = await readSettings(db); await ensureGroupServices(db, s);
  const [sv, pe] = await db.batch([db.prepare('SELECT * FROM fin_svc'), db.prepare('SELECT * FROM fin_payee')]);
  const ops = [], add = [], L = a => Array.isArray(a) ? a : String(a || '').split(/\n+/);
  const has = n => { const k = personNameKey(n); return !k || pe.results.some(p => personNameKey(p.name) === k) || add.some(x => personNameKey(x[0]) === k); }; /* another spelling of a name («ئ» / «ی») is the same person */
  [[L(s.docs), 'doctor'], [L(s.assts), 'doctor'], [[s.surgeon], 'doctor'], [[s.prosDoc], 'doctor'], [L(s.recep), 'staff']].forEach(([arr, kind]) => arr.forEach(n => { n = trimToLength(String(n || '').trim(), 80); if (n && !has(n)) add.push([n, kind]); }));
  add.slice(0, 40).forEach(([n, k], i) => ops.push(db.prepare('INSERT INTO fin_payee (id,name,kind,ord,active) VALUES (?,?,?,?,1)').bind('py' + createRandomHex(5), n, k, 200 + i)));
  const P = s.prices || {}, want = {};
  Object.entries(SETTINGS_SERVICE_NAMES).forEach(([k, n]) => { const v = parseSettingsPrice((P[k] || {}).price); if (v) [].concat(n).forEach(x => { want[normalizeName(x)] = v; }); });
  Object.entries(listBrandSurgeryServices(s)).forEach(([b, n]) => { const v = parseSettingsPrice(((P.imp || {}).bp || {})[b]); if (v) want[normalizeName(n)] = v; });
  listAddedGroups(s).forEach(g => { const x = findGroupService(s, g.k, sv.results), v = getGroupTariff(s, g.k); if (x && v && !want[normalizeName(x.name)]) want[normalizeName(x.name)] = v; }); /* renamed in the list of services */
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
