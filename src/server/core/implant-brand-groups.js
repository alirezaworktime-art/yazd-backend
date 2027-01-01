/* implant brands, sizes and price groups of the settings: the built-in and the added groups, and the consultant's and manager's form */
/* owner, 2026-12-29: the consultant and the manager define a brand with its sizes and its group; the amount is always the tariff of the group (settings.prices.imp.bp[k]).
   settings.groups holds only the added groups, { k, n, off, svc }: k is given here and never reused; off = no longer offered, still named and priced wherever it was used;
   svc = the name of its surgery service in the accounting when that differs from the group's name (a group renamed after its service was used). A group is never deleted. */
const BUILT_IN_IMPLANT_GROUPS = [{ k: 'ir', n: 'ایرانی' }, { k: 'ko', n: 'کره‌ای' }, { k: 'it', n: 'ایتالیایی' }, { k: 'sw', n: 'سوئیسی' }, { k: 'rt', n: 'Root' }];
const BUILT_IN_GROUP_KEYS = BUILT_IN_IMPLANT_GROUPS.map(g => g.k), BUILT_IN_GROUP_SPELLINGS = ['ایران', 'کره', 'ایتالیا', 'سوئیس', 'سویسی', 'روت', 'رووت'];
/* the first added group, there from the start without a tariff (owner: «مستقل» = one group like the others) */
const FIRST_ADDED_GROUPS = [{ k: 'g1', n: 'مستقل' }];
const IMPLANT_GROUP_LIMIT = 60, IMPLANT_CATALOG_LIMIT = 300, ROOT_GROUP_TARIFF = 21000000;
const isAddedGroupKey = k => typeof k === 'string' && /^g[1-9]\d{0,3}$/.test(k);
/* a key of any group, also one the settings no longer offer: what a plan, a session or a paper file recorded is always kept */
const isImplantGroupKey = k => BUILT_IN_GROUP_KEYS.includes(k) || isAddedGroupKey(k);
const listAddedGroups = s => Array.isArray(s && s.groups) ? s.groups : FIRST_ADDED_GROUPS;
const listImplantGroups = s => BUILT_IN_IMPLANT_GROUPS.concat(listAddedGroups(s)).map(g => ({ k: g.k, n: g.n, off: g.off ? 1 : 0 }));
const isImplantGroup = (s, k) => listImplantGroups(s).some(g => g.k === k);
const getImplantGroupName = (s, k) => (listImplantGroups(s).find(g => g.k === k) || {}).n || '';
/* the implant tariffs per group: of the settings, else the starting ones */
const getGroupTariffs = s => (((s && s.prices) || {}).imp || DEFAULT_PRICES.imp).bp || {};
/* the tariff of a group in the settings, 0 = none */
const getGroupTariff = (s, k) => Number(String(getGroupTariffs(s)[k] || '').replace(/[^\d]/g, '')) || (k === 'rt' ? ROOT_GROUP_TARIFF : 0);
const listAddedGroupTariffs = prices => { const bp = getGroupTariffs({ prices }); return Object.fromEntries(Object.keys(bp).filter(k => isAddedGroupKey(k) && bp[k]).map(k => [k, bp[k]])); };
const groupNameKey = n => personNameKey(toEnglishDigits(n)).toLowerCase();
/* names the site reads as a special implant or as a brand with its own group (a fixture named so is priced by that): never the name of a group. Whole words only: «یوروتکنیکا», «پروتز فوری» and
   JDental are names like any other. A word also counts when it was written in pieces («j d», «زایگو ما») or with a half-space, and with a number behind it (Root2) */
const RESERVED_GROUP_WORD = /^((zygo|nasal|pteryg|stra?uman|زایگوم|زیگوم|زاگوم|نازال|تریگوئ|تریگویی|پتریگو|اشترومن|استرومن|اشترامن|استرامن|اشتراومن|استراومن).*|(zyg|pter|ptg|stra?um|roots?|avita|jd(plus|evolution|icon|octa)?|تریگو|روت|رووت|جیدی|اویتا|آویتا)\d*)$/;
const splitNameWords = n => toEnglishDigits(n).normalize('NFKC').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\p{M}/gu, '').replace(/([a-z])(?=[A-Z])/g, '$1 ').toLowerCase().split(/[^\p{L}\d]+/u).filter(Boolean);
function isReservedGroupName(n) {
  return [String(n).replace(/\u200c/g, ''), String(n)].some(x => { const W = splitNameWords(x); return W.some((_, i) => W.slice(i).some((_, j) => RESERVED_GROUP_WORD.test(W.slice(i, i + j + 1).join('')))); });
}
const cleanSizeList = (L, max, len) => [...new Set((Array.isArray(L) ? L : []).map(v => trimToLength(v, len)).filter(Boolean))].slice(0, max);
/* rows of the catalogue; a group key the settings do not know is kept as it came when it is an added one (an offline copy), else empty */
function cleanCatalog(c) {
  return (Array.isArray(c) ? c : []).slice(0, IMPLANT_CATALOG_LIMIT).map(x => Object.assign({ g: isImplantGroupKey(x && x.g) ? x.g : '', b: trimToLength(x && x.b, 60), sys: trimToLength(x && x.sys, 60),
    d: cleanSizeList(x && x.d, 40, 8), l: cleanSizeList(x && x.l, 40, 8), h: cleanSizeList(x && x.h, 40, 20) }, x && x.off ? { off: 1 } : {})).filter(x => x.b);
}
const catalogRowKey = x => normalizeText(x && x.b) + '|' + normalizeText(x && x.sys);
/* a whole settings save never writes the catalogue (runImplantBrandsOp does). A page from before the form of brands still sends its own: does it say the same as the stored one? The order, the
   spelling of the numbers and a group that page has no name for do not count */
function isSameCatalog(cur, sent) {
  const sizes = L => cleanSizeList((Array.isArray(L) ? L : []).map(v => toEnglishDigits(v).replace(/[^\d.×x*]/g, '')), 40, 20).sort().join(','), row = x => [normalizeText(x.b), normalizeText(x.sys), sizes(x.d), sizes(x.l), sizes(x.h)].join('|');
  const left = cleanCatalog(cur), L = cleanCatalog(sent); return L.length === left.length && L.every(x => { const i = left.findIndex(c => row(c) === row(x) && (!x.g || x.g === c.g)); return i >= 0 && left.splice(i, 1).length === 1; });
}
/* the tariffs per group sent with a whole settings save: a group that was not sent, or an added one sent empty, keeps its tariff */
function mergeSentGroupTariffs(cur, sent) {
  const out = Object.assign({}, sent), old = getGroupTariffs(cur);
  if (sent.imp) { const bp = Object.assign({}, sent.imp.bp); Object.keys(old).forEach(k => { if (bp[k] === undefined || (isAddedGroupKey(k) && !bp[k])) bp[k] = old[k]; }); out.imp = Object.assign({}, sent.imp, { bp }); }
  return out;
}
/* settings of a backup put back: an added group made after that backup stays, with its tariff and its brands (a plan or an invoice may name it) */
function keepGroupsMissingInBackup(cur, back) {
  if (!cur || !back || typeof back !== 'object') return back; const own = Array.isArray(back.groups) ? back.groups : [] /* a backup from before the groups knows none, not even the first one */, known = new Set(own.map(g => g.k)), extra = listAddedGroups(cur).filter(g => !known.has(g.k)); if (!extra.length) return back;
  const bp = Object.fromEntries(extra.map(g => [g.k, getGroupTariffs(cur)[g.k]]).filter(x => x[1])), prices = Object.assign({}, back.prices), rows = new Set((back.catalog || []).map(catalogRowKey));
  if (Object.keys(bp).length) { const imp = prices.imp || DEFAULT_PRICES.imp; prices.imp = Object.assign({}, imp, { bp: Object.assign({}, imp.bp, bp) }); }
  return Object.assign({}, back, { groups: own.concat(extra), prices, catalog: (back.catalog || []).concat((cur.catalog || []).filter(x => !known.has(x.g) && isAddedGroupKey(x.g) && !rows.has(catalogRowKey(x)))) });
}
/* the mark of what the form showed: groups, brands and group tariffs. A save made on an older list is refused with the fresh one */
const getImplantListVersion = s => hashText(JSON.stringify([listAddedGroups(s), s.catalog || [], Object.entries(getGroupTariffs(s)).filter(x => x[1]).sort()]));

/* names of the added groups as last read from the settings, for a label that cannot wait for them */
let ADDED_GROUP_NAMES = {};
const getBrandLabel = k => k === 'ref' ? 'ارجاع به مشاور' : (BUILT_IN_IMPLANT_GROUPS.find(g => g.k === k) || {}).n || ADDED_GROUP_NAMES[k] || '';
const IMPLANT_LIST_CHANGED = 'همین حالا کسی این فهرست را عوض کرد. فهرست تازه شد؛ نوشته‌ی خود را ببینید و دوباره ذخیره کنید.';
const formatGroupTariff = v => Number(v).toLocaleString('fa-IR') + ' تومان';
/* one change of the groups or brands: op saveGroup { k?, n, price }, saveBrand { was?: { b, sys }, x }, off { k } or { b, sys } with off 0 / 1; ver = getImplantListVersion of the list on the screen */
async function runImplantBrandsOp(db, req, role) {
  if (role !== 'consultant' && role !== 'manager') return { ok: false, error: 'برند و گروه ایمپلنت را مشاور یا مدیر تعیین می‌کند.' };
  const op = String(req.op || 'list'), answer = async x => { const settings = await readSettings(db); return Object.assign({ ok: true, settings, ver: getImplantListVersion(settings) }, x); };
  if (op === 'list') return answer();
  const change = { saveGroup: saveImplantGroup, saveBrand: saveImplantBrand, off: setImplantOffered }[op]; if (!change) return { ok: false, error: 'درخواست درست نیست.' };
  const stock = op === 'saveBrand' && req.was ? await db.prepare("SELECT DISTINCT b, sys FROM inv_items WHERE kind='fix' AND mto IS NULL").all() : { results: [] }; req._stockBrands = new Set(stock.results.map(catalogRowKey));
  let done = null;
  const saved = await updateStoredSettings(db, cur => {
    if (String(req.ver || '') !== getImplantListVersion(cur)) { done = { ok: false, stale: 1, error: IMPLANT_LIST_CHANGED }; return null; }
    const next = Object.assign({}, cur, { groups: listAddedGroups(cur).map(g => Object.assign({}, g)), catalog: cleanCatalog(cur.catalog), prices: Object.assign({}, cur.prices) });
    done = change(next, req); return done.ok && !done.same ? next : null; });
  if (!saved && done.ok && !done.same) return { ok: false, error: 'ذخیره نشد؛ دوباره بزنید.' };
  if (!done.ok) return done.stale ? Object.assign(await answer(), done) : done;
  if (done.same) return answer({ same: 1 });
  req.note = done.note; /* the change log: what was, what is */
  if (op === 'saveGroup') { try { await keepGroupServiceName(db, done.k); await syncSettingsToAccounting(db); } catch (e) { console.error('implant groups to accounting', e && e.message); } }
  return answer({ k: done.k });
}
function saveImplantGroup(s, req) {
  const k = trimToLength(req.k, 6), own = s.groups.find(g => g.k === k), builtIn = BUILT_IN_GROUP_KEYS.includes(k); if (k && !own && !builtIn) return { ok: false, error: 'این گروه پیدا نشد.' };
  const raw = toEnglishDigits(req.price == null ? '' : req.price).replace(/[^\d]/g, ''), price = Number(raw) || 0, was = getGroupTariff(s, k), old = own ? own.n : builtIn ? getImplantGroupName(s, k) : '';
  if (raw.length > 12) return { ok: false, error: 'تعرفه درست نیست.' };
  if (builtIn && !price) return { ok: false, error: 'تعرفه‌ی این گروه را بنویسید.' };
  const n = builtIn ? old : trimToLength(String(req.n || '').replace(/\s+/g, ' '), 31);
  if (!builtIn) { if (!n) return { ok: false, error: 'نام گروه را بنویسید.' }; if (n.length > 30) return { ok: false, error: 'نام گروه حداکثر ۳۰ حرف باشد.' }; if (!/[\p{L}]/u.test(n) || /[|<>]/.test(n)) return { ok: false, error: 'نام گروه درست نیست.' };
    const key = groupNameKey(n); if (listImplantGroups(s).some(g => g.k !== k && groupNameKey(g.n) === key) || BUILT_IN_GROUP_SPELLINGS.some(x => groupNameKey(x) === key)) return { ok: false, error: 'گروه «' + n + '» در فهرست هست.' };
    if (n !== old && isReservedGroupName(n)) return { ok: false, error: '«' + n + '» نام یک نوع خاص یا یک برند شناخته‌شده است و نام گروه نمی‌شود. نام دیگری بنویسید.' };
    /* the surgery service of a group renamed after a use keeps the former name: another group with that name would share its works, tariff and doctor shares */
    const N = listBrandSurgeryServices(s); if (n !== old && Object.keys(N).some(x => x !== k && normalizeName(N[x]) === normalizeName(BRAND_SURGERY_SERVICE_PREFIX + n))) return { ok: false, error: '«' + n + '» نام قبلی گروه دیگری است و در حسابداری با همان نام ثبت شده است. نام دیگری بنویسید.' }; }
  if (k && n === old && price === was) return { ok: true, same: 1 };
  let g = own; if (!k) { if (s.groups.length >= IMPLANT_GROUP_LIMIT) return { ok: false, error: 'تعداد گروه‌ها بیش از حد است.' }; g = { k: 'g' + (Math.max(0, ...s.groups.map(x => Number(x.k.slice(1)) || 0)) + 1), n }; s.groups.push(g); }
  if (g && g.n !== n) { if (!g.svc) g.svc = BRAND_SURGERY_SERVICE_PREFIX + g.n; g.n = n; }
  const imp = Object.assign({ price: '' }, s.prices.imp), id = g ? g.k : k; imp.bp = Object.assign({}, getGroupTariffs(s), { [id]: price ? String(price) : '' }); s.prices.imp = imp;
  return { ok: true, k: id, note: 'گروه ایمپلنت «' + n + '»' + (!k ? ' ساخته شد' : n !== old ? ' (قبلاً «' + old + '»)' : '') + ': تعرفه ' + (k && was !== price ? 'از ' + (was ? formatGroupTariff(was) : 'خالی') + ' به ' : '') + (price ? formatGroupTariff(price) : 'خالی') };
}
/* the row a request means: its place on the screen (the same list, see ver) when the brand and system there are the ones sent — a system may have several rows — else the first row of them */
const findCatalogRow = (s, i, was) => { const key = catalogRowKey(was), at = s.catalog[Number.isInteger(i) ? i : -1]; return at && catalogRowKey(at) === key ? at : s.catalog.find(c => catalogRowKey(c) === key); };
function saveImplantBrand(s, req) {
  const x = req.x && typeof req.x === 'object' ? req.x : {}, sent = k => (Array.isArray(x[k]) ? x[k] : []).map(v => toEnglishDigits(v).replace(/[٫/]/g, '.').trim()).filter(Boolean);
  const row = cleanCatalog([{ g: x.g, b: toEnglishDigits(x.b).replace(/\s+/g, ' '), sys: toEnglishDigits(x.sys).replace(/\s+/g, ' '), d: sent('d'), l: sent('l'), h: sent('h') }])[0], S = 'برند «' + (row ? [row.b, row.sys].filter(Boolean).join(' ') : '') + '»';
  if (!row) return { ok: false, error: 'نام برند را بنویسید.' }; if (/[|<>]/.test(row.b + row.sys)) return { ok: false, error: 'نام برند درست نیست.' };
  if (!row.g || !isImplantGroup(s, row.g)) return { ok: false, error: 'گروه برند را انتخاب کنید.' };
  const size = v => /^\d{1,2}(\.\d{1,2})?$/.test(v) && Number(v) > 0; for (const [k, n] of [['d', 'قطر'], ['l', 'طول']]) { const bad = row[k].find(v => !size(v)); if (bad) return { ok: false, error: n + ' «' + bad + '» عدد درستی نیست.' }; if (!row[k].length) return { ok: false, error: 'دست‌کم یک ' + n + ' بنویسید.' }; if (new Set(sent(k)).size > 40) return { ok: false, error: 'تعداد ' + n + 'ها بیش از ۴۰ است.' }; row[k].sort((a, b) => a - b); }
  const was = req.was ? findCatalogRow(s, req.i, req.was) : null; if (req.was && !was) return { ok: false, error: 'این برند پیدا نشد.' };
  if (!(was && catalogRowKey(was) === catalogRowKey(row)) && s.catalog.some(c => c !== was && catalogRowKey(c) === catalogRowKey(row))) return { ok: false, error: S + ' با همین سیستم در فهرست هست.' };
  if (was && catalogRowKey(was) !== catalogRowKey(row) && req._stockBrands.has(catalogRowKey(was))) return { ok: false, error: 'از «' + [was.b, was.sys].filter(Boolean).join(' ') + '» در انبار کالا ثبت شده و نامش عوض نمی‌شود. برند تازه بسازید و این یکی را از فهرست بردارید.' };
  const text = c => 'گروه ' + (getImplantGroupName(s, c.g) || 'نامشخص') + '، قطر ' + c.d.join(' ') + '، طول ' + c.l.join(' ') + (c.h.length ? '، هیلینگ ' + c.h.join(' ') : ''), before = was && text(was), name0 = was && [was.b, was.sys].filter(Boolean).join(' ');
  if (was) { if (was.b === row.b && was.sys === row.sys && before === text(row)) return { ok: true, same: 1 };
    if (was.g !== row.g) s.catalog.forEach(c => { if (c !== was && c.g === was.g && catalogRowKey(c) === catalogRowKey(was)) c.g = row.g; }); /* the other rows of the system go with it: one brand, one tariff */ Object.assign(was, row); } else { if (s.catalog.length >= IMPLANT_CATALOG_LIMIT) return { ok: false, error: 'تعداد برندها بیش از حد است.' }; s.catalog.push(row); }
  return { ok: true, note: S + (was ? ' (قبلاً «' + name0 + '»: ' + before + ')' : ' اضافه شد') + ': ' + text(row) };
}
function setImplantOffered(s, req) {
  const off = Number(req.off) ? 1 : 0, k = trimToLength(req.k, 6), g = k ? s.groups.find(x => x.k === k) : findCatalogRow(s, req.i, req); if (!g) return { ok: false, error: k && BUILT_IN_GROUP_KEYS.includes(k) ? 'گروه‌های اصلی از فهرست برداشته نمی‌شوند.' : 'پیدا نشد.' };
  if ((g.off ? 1 : 0) === off) return { ok: true, same: 1 }; if (off) g.off = 1; else delete g.off;
  return { ok: true, k, note: (k ? 'گروه ایمپلنت «' + g.n : 'برند «' + [g.b, g.sys].filter(Boolean).join(' ')) + '» ' + (off ? 'از فهرست انتخاب برداشته شد' : 'به فهرست انتخاب برگشت') };
}
