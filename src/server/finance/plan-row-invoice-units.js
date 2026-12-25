/* what the automatic invoice bills for the plan rows a surgery session did, as the surgery-day sheet charges them: the kind of each placed implant */
/* The surgery-day sheet charges every row of the plan a session did at the patient's own plan tariff (surgActual on the page), and the automatic
   invoice bills the same figure (owner, 2026-12-14: the price of an invoice line is the plan tariff, so the invoice follows what the patient was
   charged). Recorded invoices never change by themselves: only a session recorded under these rules carries ses.pl = 1 (recordSurgerySession; a
   correction keeps the stored value, like ses.ci) and is billed this way; an older session keeps the lines and prices it was billed with. */
const billsEveryPlanRow = ses => !!ses && Number(ses.pl) === 1;
/* the kind of an implant by its name — the page's detectSpecialImplantType: zygoma, nasal, pterygoid, Root, Straumann */
const detectSpecialImplantKind = b => { b = String(b || ''); return /زایگوما|zygoma/i.test(b) ? 'z' : /نازال|nasal/i.test(b) ? 'n' : /تریگوئید|پتریگوئید|pteryg/i.test(b) ? 't' : /root|روت/i.test(b) ? 'rt' : /stra?uman|اشترومن|استرومن/i.test(b) ? 'sw' : ''; };
const SPECIAL_IMPLANT_KIND_LABELS = { z: 'زایگوما', n: 'نازال', t: 'تریگوئید' }, SPECIAL_IMPLANT_SETTINGS_KEYS = { z: 'aox_z', n: 'aox_n', t: 'aox_t' };
/* a new fixture of the implant row priced by its kind, as the page's surgeryToothImplantPrice: the kind is the name of the fixture placed (m.b, m.sys); a
   fixture without a name keeps the plan's «موارد خاص» row of the tooth. Zygoma / nasal / pterygoid → { price, kind, kd }: the plan's tariff of that kind
   (imp.ip.spz / spn / spt; empty: today's settings, the page's getDefaultSpecialImplantTariff). Root / Straumann → { price, g }: its own price group, also
   when the fixture was typed by hand (the plan's tariff of that group, else today's settings, Root 21,000,000). null: an ordinary fixture (its catalog
   group, else the plan's brand). */
function findSpecialImplant(d, settings, m, k) {
  const P = (d && d.s && d.s.imp && typeof d.s.imp === 'object') ? d.s.imp : {}, ip = P.ip || {}, nm = m ? String(m.b || '') + ' ' + String(m.sys || '') : '';
  let ty = m && nm.trim() ? detectSpecialImplantKind(nm) : '';
  if (!ty && !(m && m.b) && ip.m43) { const r = (Array.isArray(P.sp) ? P.sp : []).find(x => x && x.k === k); ty = r ? detectSpecialImplantKind(r.b) : ''; }
  const T = (settings && settings.prices) || {};
  if (ty === 'rt' || ty === 'sw') { const v = parseTariffAmount((P.bp || {})[ty]) || parseTariffAmount(((T.imp || {}).bp || {})[ty]) || (ty === 'rt' ? 21000000 : 0); return v ? { price: v, g: ty } : null; }
  if (!SPECIAL_IMPLANT_KIND_LABELS[ty]) return null;
  const price = parseTariffAmount(ip['sp' + ty]) || parseTariffAmount((T['sp_' + ty] || {}).price || (T[SPECIAL_IMPLANT_SETTINGS_KEYS[ty]] || {}).price || ((T.imp || {}).bp || {}).it);
  return price ? { price, kind: SPECIAL_IMPLANT_KIND_LABELS[ty], kd: ty } : null; }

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
/* [{ svc, sec, sel, isel, qty, price, why, … }]: sel / isel = the keys of the units (who did each: splitUnitsByDoctor), w8 = the units of a doctor's keys */
function listPlanRowUnits(d, ses) {
  const P = (d && d.s && typeof d.s === 'object') ? d.s : {}, S = (ses && ses.s && typeof ses.s === 'object') ? ses.s : {}, out = [], num = parseTariffAmount, on = listSelectedKeys;
  const sec = id => (S[id] && typeof S[id] === 'object' && P[id] && typeof P[id] === 'object') ? S[id] : null, teeth = x => on(x.sel).filter(isToothKey), chips = x => on(x.sel).filter(k => !isToothKey(k));
  const put = (svc, id, sel, isel, qty, price, why, o) => { if (qty > 0 && price > 0) out.push(Object.assign({ svc, sec: id, sel, isel, qty, price, why }, o || {})); };
  { const x = sec('ram'); if (x) put(PAPER_LINE_OTHER_SERVICES.ram, 'ram', teeth(x), [], countJawUnits(x), num(P.ram.price), 'پیوند استخوان بلاک راموس'); }
  { const x = sec('sub'); if (x) put(PLAN_ROW_SERVICE_NAMES.sub, 'sub', teeth(x), [], countJawUnits(x), num(P.sub.price), 'ایمپلنت ساب‌پریوستئال'); }
  { const x = sec('tmp'); if (x) { const ip = P.tmp.ip || {}, C = chips(x);
      if (ip.m43d) { put(PAPER_LINE_OTHER_SERVICES.tmp, 'tmp', teeth(x), [], countJawUnits(x), num(P.tmp.price), 'روکش موقت PMMA', { tmp: 1 }); /* PMMA by tooth, Essix and denture by jaw, each at its own tariff */
        [['1', ESSIX_SERVICE_NAME, 'es'], ['2', TEMPORARY_DENTURE_SERVICE_NAME, 'dn']].forEach(([g, svc, k]) => { const K = TEMPORARY_JAW_NAMES.map(j => g + ':' + j).filter(c => C.includes(c)); put(svc, 'tmp', K, [], K.length, num(ip[k]), svc, { tmp: 1 }); }); }
      else put(PAPER_LINE_OTHER_SERVICES.tmp, 'tmp', on(x.sel), [], countJawUnits(x) || (C.length ? 1 : 0), num(P.tmp.price), 'روکش موقت', { tmp: 1 }); } }
  { const x = sec('anes'); if (x) { const I = on(x.isel), ip = P.anes.ip || {}, it = ['ga', 'sd'].find(k => I.some(z => z.startsWith(k + ':'))); /* the chosen kind's own tariff; a plan of the single price: that price once */
      if (it) put(it === 'ga' ? PLAN_ROW_SERVICE_NAMES.general : PLAN_ROW_SERVICE_NAMES.sedation, 'anes', [], I.filter(z => z.startsWith(it + ':')), 1, num(ip[it]), it === 'ga' ? 'بیهوشی عمومی' : 'سدیشن (تعرفه‌ی طرح)', it === 'sd' ? { sedation: 1 } : null);
      else if (chips(x).length || String(x.text || '').trim()) put(PAPER_LINE_OTHER_SERVICES.anes, 'anes', on(x.sel), [], 1, num(P.anes.price), 'بیهوشی'); } }
  { const x = sec('vip'); if (x) { const I = on(x.isel), ic = (x.icnt && typeof x.icnt === 'object') ? x.icnt : {}, ip = P.vip.ip || {}, w8 = K => K.reduce((a, z) => a + (num(ic[z]) || 1), 0); /* each quadrant × its count */
      ['cgf', 'mem'].forEach(k => { const K = I.filter(z => z.startsWith(k + ':')); put(PLAN_ROW_SERVICE_NAMES[k], 'vip', [], K, w8(K), num(ip[k]), PLAN_ROW_SERVICE_NAMES[k], { w8 }); }); } }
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
    if (u.sedation) { const named = typeof ses.sa === 'string' && ses.sa ? payee(ses.sa) : null, w = named || splitUnitsByDoctor(ses2, u.sec, 1, surgeon, payee)[0][0]; add(u.svc, 1, w, u.why, sk, named ? ses.sa : wpOf(w), u.price); sedation = true; continue; }
    splitUnitsByDoctor(ses2, u.sec, u.qty, surgeon, payee, u.w8).forEach(([w, q]) => add(u.svc, q, w, u.why, u.tmp ? buildTemporaryWorkKey(sk, kbOf(w)) : kbOf(w), wpOf(w), u.price)); }
  return sedation; }

/* ---------- impacted teeth, as the page counts and prices them (itemCost of «جراحی دندان نهفته») ----------
   A canine quadrant is charged for each tooth marked in it (cn:<quadrant><tooth>; none marked: one), a wisdom quadrant for one; a quadrant with its
   own tariff in the plan (ip['c@UR']) is charged at it, the others at the tariff of the kind; a quadrant whose own tariff is typed 0 is charged nothing
   and has no line (as a plan row the patient is charged nothing for). → the works of a session, [{ part, keys, price, marks }]:
   part = the kind's part of the work key («.kc» / «.kw», as before); a quadrant with its own tariff is a work of its own («.kcur»); keys = one per
   unit; marks = who did each (a tooth without a mark follows its quadrant's); price '' = the kind's tariff (the caller's plan tariff lookup). */
function listImpactedWorks(d, ses) { const ip = (((d && d.s) || {}).surg || {}).ip || {}, x = ((ses && ses.s) || {}).surg || {}, I = listSelectedKeys(x.isel), st = ((ses && ses.st) || {}).surg || {}, W = new Map();
  for (const kd of ['c', 'w']) for (const k of I.filter(z => z.startsWith(kd + ':'))) { const q = k.slice(kd.length + 1), T = kd === 'c' ? I.filter(z => z.startsWith('cn:' + q)) : [], keys = T.length ? T : [k], v = ip[kd + '@' + q], own = v !== undefined && v !== ''; /* the page's getQuadrantItemTariff */
    if (own && !parseTariffAmount(v)) continue;
    const part = '.k' + kd + (own ? q.toLowerCase() : ''), w = W.get(part) || { kd, part, keys: [], price: own ? parseTariffAmount(v) : '', marks: {} }; W.set(part, w);
    keys.forEach(z => { w.keys.push(z); const m = st[z] || st[k]; if (m) w.marks[z] = m; }); }
  return [...W.values()]; }
