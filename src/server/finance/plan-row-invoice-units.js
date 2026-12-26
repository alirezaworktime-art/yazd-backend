/* what the automatic invoice bills for the plan rows a surgery session did, as the surgery-day sheet charges them */
/* The surgery-day sheet charges every row of the plan a session did at the patient's own plan tariff (surgActual on the page), and the automatic
   invoice bills the same figure (owner, 2026-12-14: the price of an invoice line is the plan tariff, so the invoice follows what the patient was
   charged). Recorded invoices never change by themselves: only a session recorded under these rules carries ses.pl = 1 (NEW_SESSION_RULES; a
   correction keeps the stored value) and is billed this way; an older session keeps the lines and prices it was billed with. */
const billsEveryPlanRow = ses => !!ses && Number(ses.pl) === 1;

/* ---------- the plan rows that had no invoice line: ramus block graft, subperiosteal implant, temporary crown, anesthesia / sedation, VIP ----------
   The sheet charges each of them count × the plan's tariff (the page's sectionTariffTotals with applyAnesthesiaTariff and
   applyTemporaryProsthesisTotals); the invoice now has a line for each at the same count and tariff. A row the patient is charged nothing for (no
   count, or no tariff in the plan) has no line. The service row of a line is found by name; one the list lacks is made once (ensurePlanRowServices)
   with price 0 — the line always carries the plan's tariff — and without a doctor share, until the manager gives the row one in the share table. */
const PLAN_ROW_SERVICE_NAMES = { sub: 'ایمپلنت ساب‌پریوستئال', general: 'بیهوشی عمومی', sedation: 'سدیشن 1', cgf: 'CGF', mem: 'ممبران و تگ' }, TEMPORARY_JAW_NAMES = ['بالا', 'پایین'];
const isToothKey = k => /^[UL][RL]\d$/.test(k);
/* units counted by jaw, as the page's teethQty: the count typed for a jaw, else the teeth selected in it */
const countJawUnits = x => { const T = listSelectedKeys(x && x.sel).filter(isToothKey), jc = (x && x.jc) || {}; return ['U', 'L'].reduce((a, j) => a + (parseTariffAmount(jc[j]) || T.filter(k => k[0] === j).length), 0); };
/* the temporary crown is charged in the surgery part of the plan, so its lines are surgery income whatever the category of their service row: the work
   key carries «.tm» right after the session key (as the «.ei» of EXT IMPLANT), and calculateInvoice reads the category from it (as for «.lg») */
const TEMPORARY_WORK_KEY_PART = '.tm', buildTemporaryWorkKey = (sk, kb) => sk + TEMPORARY_WORK_KEY_PART + String(kb || sk).slice(String(sk).length);
const isSurgeryPartWorkId = wk => /\.lg$/.test(String(wk || '')) /* the rest of an All on X «لانگ» */ || /@[^@.#]+\.tm(?=[.#]|$)/.test(String(wk || ''));
/* every plan row the session did, charged or not: [{ row, svc, sec, sel, isel, qty, price, why, … }]: price = the plan's tariff now (0 = none); sel / isel = the
   keys of the units (who did each: splitUnitsByDoctor), w8 = the units of a doctor's keys; tmpByKind = the temporary crown is priced by kind (PMMA, Essix, denture) */
function listDonePlanRows(d, ses, tmpByKind) {
  const P = (d && d.s && typeof d.s === 'object') ? d.s : {}, S = (ses && ses.s && typeof ses.s === 'object') ? ses.s : {}, out = [], num = parseTariffAmount, on = listSelectedKeys;
  const sec = id => S[id] && typeof S[id] === 'object' ? S[id] : null, plan = id => P[id] && typeof P[id] === 'object' ? P[id] : {}, teeth = x => on(x.sel).filter(isToothKey), chips = x => on(x.sel).filter(k => !isToothKey(k));
  const put = (row, svc, id, sel, isel, qty, price, why, o) => { if (qty > 0) out.push(Object.assign({ row, svc, sec: id, sel, isel, qty, price, why }, o || {})); };
  { const x = sec('ram'); if (x) put('ram', PAPER_LINE_OTHER_SERVICES.ram, 'ram', teeth(x), [], countJawUnits(x), num(plan('ram').price), 'پیوند استخوان بلاک راموس'); }
  { const x = sec('sub'); if (x) put('sub', PLAN_ROW_SERVICE_NAMES.sub, 'sub', teeth(x), [], countJawUnits(x), num(plan('sub').price), 'ایمپلنت ساب‌پریوستئال'); }
  { const x = sec('tmp'); if (x) { const p = plan('tmp'), ip = p.ip || {}, C = chips(x);
      if (tmpByKind) { put('tmp', PAPER_LINE_OTHER_SERVICES.tmp, 'tmp', teeth(x), [], countJawUnits(x), num(p.price), 'روکش موقت PMMA', { tmp: 1 }); /* PMMA by tooth, Essix and denture by jaw, each at its own tariff */
        [['1', ESSIX_SERVICE_NAME, 'es'], ['2', TEMPORARY_DENTURE_SERVICE_NAME, 'dn']].forEach(([g, svc, k]) => { const K = TEMPORARY_JAW_NAMES.map(j => g + ':' + j).filter(c => C.includes(c)); put('tmp.' + k, svc, 'tmp', K, [], K.length, num(ip[k]), svc, { tmp: 1 }); }); }
      else put('tmp', PAPER_LINE_OTHER_SERVICES.tmp, 'tmp', on(x.sel), [], countJawUnits(x) || (C.length ? 1 : 0), num(p.price), 'روکش موقت', { tmp: 1 }); } }
  { const x = sec('anes'); if (x) { const I = on(x.isel), p = plan('anes'), ip = p.ip || {}, it = ['ga', 'sd'].find(k => I.some(z => z.startsWith(k + ':'))); /* the chosen kind's own tariff; a plan of the single price: that price once */
      if (it) put('anes.' + it, it === 'ga' ? PLAN_ROW_SERVICE_NAMES.general : PLAN_ROW_SERVICE_NAMES.sedation, 'anes', [], I.filter(z => z.startsWith(it + ':')), 1, num(ip[it]), it === 'ga' ? 'بیهوشی عمومی' : 'سدیشن (تعرفه‌ی طرح)', it === 'sd' ? { sedation: 1 } : null);
      else if (chips(x).length || String(x.text || '').trim()) put('anes', PAPER_LINE_OTHER_SERVICES.anes, 'anes', on(x.sel), [], 1, num(p.price), 'بیهوشی'); } }
  { const x = sec('vip'); if (x) { const I = on(x.isel), ic = (x.icnt && typeof x.icnt === 'object') ? x.icnt : {}, ip = plan('vip').ip || {}, w8 = K => K.reduce((a, z) => a + (num(ic[z]) || 1), 0); /* each quadrant × its count */
      ['cgf', 'mem'].forEach(k => { const K = I.filter(z => z.startsWith(k + ':')); put('vip.' + k, PLAN_ROW_SERVICE_NAMES[k], 'vip', [], K, w8(K), num(ip[k]), PLAN_ROW_SERVICE_NAMES[k], { w8 }); }); } }
  return out; }

/* ---------- ses.rowTariffs: what each unit of the plan rows was charged at when it was recorded ----------
   The plan may be changed after the surgery (a price typed or cleared, a quadrant given its own tariff) and approved again; the recorded cost of the session
   does not follow, so its invoice must not either. The server writes the tariffs with the session, and what the session is billed for is read from them:
     rows      { row: [tariff of the first unit, of the second, …, then of the units taken off] } — 0 = that unit was charged nothing and is never billed, also when
               the plan has a price now;
     teeth     { unit key of an impacted tooth: [the tariff it was charged at («.kc» of the kind, «.kcur» the quadrant's own: getImpactedTariff), the amount, and
               for a tooth corrected to another quadrant the tariff of where it is now, when that is another one] };
     off       [[unit key, what the plan charged for it when it was taken off, …its record]] — the impacted teeth taken off, the last one last;
     tmpByKind the temporary crown was priced by kind.
   A manager's correction moves the recorded cost by the difference it makes at the tariffs of the plan now (surgFix), and the records follow the same steps:
   a unit that was there keeps its record and a unit added is recorded at the tariff of now. An impacted tooth corrected to another place takes the record along when
   that makes no difference in price, in one correction or in two (taken off, then another put in at the price the first was taken off at). Of units recorded
   at different tariffs the one the plan charges now leaves (that is what the cost goes down by), whichever tooth was taken off; the teeth left share the other records.
   The record of a unit taken off is kept, so it comes back at its recorded amount (owner, 2026-12-14) — «charged nothing» too when the correction took a price
   off the cost for it, since its return only puts that price back; not when it took nothing: done again, that unit is charged at the tariff of now.
   The same-day edit (edited) counts the whole session again at the plan of now, so its record is written again too; an impacted tooth still at the tariff it was
   recorded at keeps its work. */
const ROW_TARIFF_UNITS_MAX = 100; /* units after these are as the last one */
function buildRowTariffs(d, ses, old, edited) {
  const before = old && billsEveryPlanRow(old) ? old.rowTariffs || buildRowTariffs(d, old) : null, kept = before && !edited ? before : null;
  const byKind = kept && kept.tmpByKind !== undefined ? kept.tmpByKind : ((((d && d.s) || {}).tmp || {}).ip || {}).m43d ? 1 : 0, rows = buildRowRecords(d, ses, kept && old, (kept || {}).rows, byKind);
  return Object.assign({ rows }, buildImpactedRecords(d, ses, before && old, before, edited), Object.keys(rows).some(k => /^tmp/.test(k)) ? { tmpByKind: byKind } : {}); }
/* the units of the plan rows: counted, not told apart, so of a row [the units done, then those taken off, the last one first] */
function buildRowRecords(d, ses, old, recorded, byKind) {
  const rows = {}, had = {}, units = q => Math.min(q, ROW_TARIFF_UNITS_MAX), D = listDonePlanRows(d, ses, byKind); if (old) listDonePlanRows(d, old, byKind).forEach(u => { had[u.row] = u; });
  Object.keys(recorded || {}).forEach(k => { const L = rows[k] = recorded[k].slice(), u = had[k], left = units((D.find(x => x.row === k) || { qty: 0 }).qty); if (!u) return;
    for (let n = Math.min(units(u.qty), L.length); n > left; n--) { const i = L.slice(0, n).findLastIndex(p => p > 0 === u.price > 0), [p] = L.splice(i < 0 ? n - 1 : i, 1); if (p > 0 || u.price > 0) L.splice(n - 1, 0, p); } });
  D.forEach(u => { const L = rows[u.row] = rows[u.row] || []; while (L.length < units(u.qty)) L.push(u.price); });
  Object.keys(rows).forEach(k => { if (!rows[k].length) delete rows[k]; });
  return rows; }
/* the impacted teeth: each its own record → { teeth, off } */
function buildImpactedRecords(d, ses, old, before, edited) {
  const now = z => getImpactedTariff(d, z), quadrant = z => z.replace('cn:', 'c:').slice(0, 4), was = (before && before.teeth) || {}, teeth = {}, off = edited ? [] : ((before && before.off) || []).slice();
  const units = listImpactedUnits(ses), had = old ? listImpactedUnits(old).filter(z => was[z] && !(edited && now(z)[1] !== was[z][1])) : [], left = had.filter(z => !units.includes(z)), added = () => units.filter(z => !teeth[z]);
  const sameQuadrant = (a, b) => quadrant(a) === quadrant(b), sameKind = (a, b) => a[0] === b[0], record = (z, from, r) => sameQuadrant(z, from) ? r : [r[0], r[1]].concat(now(z)[0] === r[0] ? [] : now(z)[0]); /* the record r of one tooth, taken by another */
  units.filter(z => had.includes(z)).forEach(z => { teeth[z] = was[z]; });
  for (const same of [sameQuadrant, (a, b) => sameKind(a, b) && now(a)[1] === now(b)[1]]) added().forEach(z => { const i = left.findIndex(y => same(y, z)); if (i >= 0) { const [y] = left.splice(i, 1); teeth[z] = record(z, y, was[y]); } });
  if (!edited) left.forEach(y => { let r = was[y]; const p = now(y)[1], at = r[1] === p ? [] : units.filter(z => sameKind(z, y) && teeth[z] && teeth[z][1] === p), z = at.findLast(x => sameQuadrant(x, y)) || at[at.length - 1];
    if (z) [r, teeth[z]] = [record(y, z, teeth[z]), record(z, y, r)];
    if (r[1] !== 0 || p) off.push([y, p, ...r]); });
  /* put back: the tooth's own record, else one taken off at the price charged now; first a record of another amount than was taken off the cost for it — its return settles that difference */
  const back = [(o, z) => o[0] === z, (o, z) => sameQuadrant(o[0], z) && o[1] === now(z)[1], (o, z) => sameKind(o[0], z) && o[1] === now(z)[1]];
  for (const same of back.map(f => (o, z) => o[1] !== o[3] && f(o, z)).concat(back)) added().forEach(z => { const i = off.findLastIndex(o => same(o, z)); if (i >= 0) { const [[y, , ...r]] = off.splice(i, 1); teeth[z] = record(z, y, r); } });
  added().forEach(z => { teeth[z] = now(z); });
  return Object.assign({ teeth }, off.length ? { off: off.slice(-ROW_TARIFF_UNITS_MAX) } : {}); }
const readRowTariffs = (d, ses) => (ses && ses.rowTariffs) || buildRowTariffs(d, ses);

/* the units of the plan rows a session is billed for: those that were charged when they were recorded, at the plan's tariff now (a unit with a recorded amount keeps it:
   finance/recorded-unit-ledger.js), or at the recorded tariff when the plan has none any more: ofRecord, a price for a unit that has no recorded amount yet, which
   never replaces one — also under the manager's rebuild, since the plan has no tariff to put in its place (rebuildAutoInvoice) */
function listPlanRowUnits(d, ses) { const R = readRowTariffs(d, ses), whole = ses.whole ? listDonePlanRows(d, ses.whole, R.tmpByKind) : null; /* a repeat taken off by dropRepeatedWorks: the record is of the whole session; what is left of a row is its charged units first */
  return listDonePlanRows(d, ses, R.tmpByKind).map(u => { const L = (R.rows || {})[u.row] || [], charged = p => Number(p) > 0, n = whole ? (whole.find(x => x.row === u.row) || u).qty : u.qty;
    return Object.assign(u, { qty: Math.min(u.qty, L.slice(0, n).filter(charged).length + (charged(L.length ? L[L.length - 1] : u.price) ? Math.max(0, n - L.length) : 0)), price: u.price || Number(L.find(charged)) || 0, ofRecord: !u.price }); }).filter(u => u.qty > 0 && u.price > 0); }
/* the works of the plan rows «one tooth, one record» looks at (dropRepeatedWorks), told by tooth, jaw or quadrant: [{ id, f, k, row, svc, base, idle }]: base = the
   work id its line is billed under; idle = the kind of a temporary crown («0:PMMA») beside its teeth, which are what is charged: it goes with a repeat, without a warning. A tooth in a jaw with a typed count is not one: the count is what is charged (countJawUnits) */
const getRecordedTemporaryKind = ses => Number(((ses && ses.rowTariffs) || {}).tmpByKind) || 0;
function listRepeatablePlanRowWorks(ses) { if (!billsEveryPlanRow(ses)) return []; const S = ses.s || {}, kind = getRecordedTemporaryKind(ses), sk = getSurgerySessionKey(ses), out = [];
  for (const id of ['ram', 'sub', 'tmp', 'vip']) for (const f of ['sel', 'isel']) for (const k of listSelectedKeys((S[id] || {})[f])) { if (isToothKey(k) && parseTariffAmount(((S[id] || {}).jc || {})[k[0]])) continue;
    const u = listDonePlanRows({}, { s: { [id]: { [f]: [k] } } }, kind)[0]; if (u) out.push({ id, f, k, row: u.row, svc: u.svc, base: 's:c' + hashText(normalizeName(u.svc)) + '@' + (u.tmp ? buildTemporaryWorkKey(sk) : sk), idle: id === 'tmp' && /^0:/.test(k) && countJawUnits(S.tmp) > 0 }); }
  return out; }
/* how many units of a row are left in a session without some of its keys ([{ id, f, k }]) */
const countPlanRowUnitsWithout = (ses, row, gone) => { const s = Object.assign({}, ses.s); gone.forEach(({ id, f, k }) => { s[id] = Object.assign({}, s[id], { [f]: listSelectedKeys((s[id] || {})[f]).filter(z => z !== k) }); });
  return (listDonePlanRows({}, { s }, getRecordedTemporaryKind(ses)).find(u => u.row === row) || { qty: 0 }).qty; };
/* the patient was charged nothing for it when it was recorded: all units of a plan row, or an impacted tooth / quadrant (key) */
const isRowUncharged = (ses, row) => { const L = (((ses && ses.rowTariffs) || {}).rows || {})[row], q = (listDonePlanRows({}, ses, getRecordedTemporaryKind(ses)).find(u => u.row === row) || { qty: 0 }).qty; return !!L && q > 0 && !L.slice(0, q).some(p => Number(p) > 0); };
const isImpactedUncharged = (ses, key) => { const T = ((ses && ses.rowTariffs) || {}).teeth || {}, K = listImpactedUnits(ses).filter(z => z === key || z.replace('cn:', 'c:').slice(0, 4) === key); return K.length > 0 && K.every(z => T[z] && T[z][1] === 0); };
/* what of those rows a day may hold twice without a tooth to tell it by — a jaw's units when one session typed a count, an anesthesia / sedation:
   [{ key, svc, where, typed }] of a session, the charged ones only */
function listCountedPlanRowWorks(ses) { if (!billsEveryPlanRow(ses)) return []; const S = ses.s || {}, kind = getRecordedTemporaryKind(ses), out = [];
  listDonePlanRows({}, { s: { anes: S.anes } }, kind).forEach(u => { if (!isRowUncharged(ses, u.row)) out.push({ key: u.row, svc: u.svc, where: '', typed: 1 }); });
  for (const id of ['ram', 'sub', 'tmp']) for (const j of ['U', 'L']) { const typed = parseTariffAmount(((S[id] || {}).jc || {})[j]), teeth = listSelectedKeys((S[id] || {}).sel).filter(k => isToothKey(k) && k[0] === j).length; if (!typed && !teeth) continue;
    const u = listDonePlanRows({}, { s: { [id]: { jc: { [j]: '1' } } } }, kind)[0]; if (u && !isRowUncharged(ses, u.row)) out.push({ key: id + '|' + j, svc: u.svc, where: ' با تعداد فک ' + (j === 'U' ? 'بالا' : 'پایین'), typed: typed ? 1 : 0 }); }
  return out; }
/* the service rows those lines of the day need, before the catalog is read */
async function ensurePlanRowServices(db, d, sg, day) {
  const N = new Map(); for (const ses of ((sg && sg.sessions) || [])) if (ses && !ses.arc && tehranDay(ses.at) === day && billsEveryPlanRow(ses)) listPlanRowUnits(d, ses).forEach(u => N.set(normalizeName(u.svc), u));
  if (!N.size) return 0;
  const have = new Set((await db.prepare('SELECT name FROM fin_svc').all()).results.map(x => normalizeName(x.name))), ops = [];
  N.forEach((u, c) => { if (!have.has(c)) ops.push(db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind('svpr' + hashText(c), u.svc, u.tmp ? 'p' : 's', 0, 'doctor', 991)); });
  if (ops.length) { await db.batch(ops); try { VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; } catch (e) { } }
  return ops.length; }
/* the lines of a session's plan rows: each unit to the doctor who did it (splitUnitsByDoctor; nobody marked: the surgeon). The sedation of the plan is the
   session's «سدیشن 1» work (the session key, as the sedation recorded by a name), to the named person when the session has one. → true when it billed the sedation */
function addPlanRowLines(d, ses, o) { const { add, payee, surgeon, kbOf, wpOf, sk } = o, S = ses.s || {}; let sedation = false;
  for (const u of listPlanRowUnits(d, ses)) { const ses2 = Object.assign({}, ses, { s: Object.assign({}, S, { [u.sec]: Object.assign({}, S[u.sec], { sel: u.sel, isel: u.isel }) }) });
    if (u.sedation) { const named = typeof ses.sa === 'string' && ses.sa ? payee(ses.sa) : null, w = named || splitUnitsByDoctor(ses2, u.sec, 1, surgeon, payee)[0][0]; add(u.svc, 1, w, u.why, sk, named ? ses.sa : wpOf(w), u.price, u.ofRecord); sedation = true; continue; }
    splitUnitsByDoctor(ses2, u.sec, u.qty, surgeon, payee, u.w8).forEach(([w, q]) => add(u.svc, q, w, u.why, u.tmp ? buildTemporaryWorkKey(sk, kbOf(w)) : kbOf(w), wpOf(w), u.price, u.ofRecord)); }
  return sedation; }

/* ---------- impacted teeth, as the page counts and prices them (itemCost of «جراحی دندان نهفته») ----------
   A canine quadrant is charged for each tooth marked in it (cn:<quadrant><tooth>; none marked: one), a wisdom quadrant for one; a quadrant with its
   own tariff in the plan (ip['c@UR']) is charged at it, the others at the tariff of the kind; a quadrant whose own tariff is typed 0 is charged nothing
   and has no line (as a plan row the patient is charged nothing for). → the works of a session, [{ kd, part, keys, price, now, marks }]:
   part = the kind's part of the work key («.kc» / «.kw», as before); a quadrant with its own tariff is a work of its own («.kcur»); keys = one per
   unit; marks = who did each (a tooth without a mark follows its quadrant's); price '' = no tariff when it was recorded (the caller's plan tariff lookup, else the list
   price), now = the plan's tariff of it today, 0 where it has none any more (the manager's rebuild).
   What a unit was charged at is what the session was recorded with (ses.rowTariffs), not what the plan says now, and the recorded amount is in the work key too
   («.kcur.k<amount>»): units recorded at two tariffs are two works, so one never takes the other's price. */
/* one key per unit: the teeth of a canine quadrant (cn:UR3), the quadrant itself when none is marked (c:UR), a wisdom quadrant (w:LL) */
const listImpactedUnits = ses => { const I = listSelectedKeys((((ses && ses.s) || {}).surg || {}).isel); return I.filter(k => /^[cw]:/.test(k)).flatMap(k => { const T = canineTeeth(I, k); return T.length ? T : [k]; }); };
/* a unit at the tariffs of the plan now: [part, tariff], as the page's getQuadrantItemTariff — 0: its quadrant is typed 0, '': the plan has no tariff of the kind (the list price) */
function getImpactedTariff(d, z) { const ip = (((d && d.s) || {}).surg || {}).ip || {}, kd = z[0], q = z.replace(/^cn?:|^w:/, '').slice(0, 2), v = ip[kd + '@' + q], own = v !== undefined && v !== '';
  return own ? ['.k' + kd + q.toLowerCase(), parseTariffAmount(v)] : ['.k' + kd, parseTariffAmount(ip[kd]) || '']; }
function listImpactedWorks(d, ses) { const st = ((ses && ses.st) || {}).surg || {}, W = new Map(), R = readRowTariffs(d, ses).teeth || {};
  for (const z of listImpactedUnits(ses)) { const [tariff, was, where] = R[z] || getImpactedTariff(d, z), kd = tariff[2], source = where || tariff, today = getImpactedTariff(d, kd + ':' + source.slice(3).toUpperCase()); if (was === 0) continue;
    const part = was ? tariff + '.k' + was.toString(36) : '.k' + kd, now = (today[0] === source && today[1]) || 0, id = part + '|' + now; if (!W.has(id)) W.set(id, { kd, part, keys: [], price: was, now, marks: {} }); const w = W.get(id);
    w.keys.push(z); const m = st[z] || st[z.replace('cn:', 'c:').slice(0, 4)]; if (m) w.marks[z] = m; }
  return [...W.values()]; }
