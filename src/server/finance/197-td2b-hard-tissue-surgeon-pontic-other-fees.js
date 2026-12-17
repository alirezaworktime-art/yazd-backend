/* ---------- td2b (owner, 2026-12-17) ----------
   #2 every extraction (surgery day, paper file) is the accounting service «نسج سخت 1» (not «EXT IMPLANT»); the price stays what the patient pays
      (the plan's extraction tariff, else the settings extraction tariff); the doctor share comes from the «نسج سخت 1» fees. A day whose extractions
      were already recorded as «EXT IMPLANT» keeps that work, its recorded units, amounts and shares (td2Ext).
   #4 a surgery section with nobody named (no surgeon on the session, no assistant) = the default surgeon: settings «جراح», else دکتر علوی‌کیا (td2Surg).
   #5 pontic: clinic income; the doctor gets only the share the manager sets in the share table (default 0; every other pontic fee goes, td2Fee).
   #6 «سایر خدمات» of a surgery session: one invoice line per row (service by its name, else «متفرقه»; the row's amount; its count and doctor), and the
      patient's balance owes the rows of a surgery not finished yet (after the finish the surgery difference holds them).
   #13 doctor shares and the service prices still at the Excel rial seed values: once ÷10 (td2Fee), then the automatic invoices are built again with
      today's shares (td2FeeApply, the manager's «اعمال تعرفه و سهم امروز» over every day). ---------- */
const TD2_EXT = 'نسج سخت 1', TD2_EXT_OLD = 'EXT IMPLANT', TD2_SURG0 = 'دکتر علوی‌کیا', TD2_PON = 'پوینتیک', TD2_MISC = 'متفرقه';
let TD2_SURG = '';
/* the default surgeon: the settings surgeon (kept from the last settings read), else دکتر علوی‌کیا */
const td2Surg = () => TD2_SURG || TD2_SURG0;
{ const _st2 = settings; settings = async function () { const r = await _st2.apply(this, arguments); try { TD2_SURG = String((r && r.surgeon) || '').trim(); } catch (e) { } return r; }; }
/* #2: the service of the extractions of a plan's day */
async function td2Ext(db, plan, day) {
  try { if (!(day >= await m1From(db))) return TD2_EXT_OLD; /* a day before the work identities: as it was */
    const c = normN(TD2_EXT_OLD), LG = await wkuGet(db, plan, day);
    if (Object.values(LG).some(W => Object.values(W || {}).some(u => u && u.wkc === c))) return TD2_EXT_OLD;
    const ids = new Set((await db.prepare('SELECT id, name FROM fin_svc').all()).results.filter(x => normN(x.name) === c).map(x => x.id));
    const V = (await db.prepare('SELECT lines, m1a FROM fin_inv WHERE plan=? AND day=?').bind(String(plan), String(day)).all()).results;
    for (const v of V) { const m = v.m1a ? parse(v.m1a, null) : null; const L = [].concat(parse(v.lines, []) || [], m && Array.isArray(m.lines) ? m.lines : []);
      if (L.some(z => z && (z.wkc === c || ids.has(z.svc)))) return TD2_EXT_OLD; }
    return TD2_EXT; } catch (e) { console.error('td2 ext', e && e.message); return TD2_EXT_OLD; } }
/* the extraction tariff of the settings (what the plan form prices an extraction at) */
async function td2ExtP(db) { try { const s = await settings(db); return m14N((((s || {}).prices || {}).ext || {}).price) || ''; } catch (e) { return ''; } }
/* one tooth, one record (a2Dedup): a person's form holding the extraction work under its new code counts for the same work */
{ const _a2h = a2Held; a2Held = async function (db, plan, day) { const H = await _a2h.apply(this, arguments);
  try { const nw = 's:c' + wkH(normN(TD2_EXT)) + '@', od = 's:c' + wkH(normN(TD2_EXT_OLD)) + '@';
    [...H.keys()].forEach(k => { if (k.startsWith(nw)) { const o = od + k.slice(nw.length); H.set(o, (H.get(o) || 0) + (H.get(k) || 0)); } }); } catch (e) { } return H; }; }
/* paper files: «کشیدن دندان» 1 / 2 / 3 → «نسج سخت 1» (a line whose share was recorded keeps its record) */
try { M1_ARC_NM.ext = TD2_EXT; M1_ARC_NM.ext2 = TD2_EXT; M1_ARC_NM.ext3 = TD2_EXT; ['ext2', 'ext3'].forEach(k => { if (!M35_KEYS.includes(k)) M35_KEYS.push(k); }); } catch (e) { console.error('td2 arc', e && e.message); }
/* #6 healing: the service «هیلینگ امانی» follows the settings «هیلینگ · هر واحد» */
try { M14_SVC.io_heal = TD1_HL; } catch (e) { }
/* #5 pontic is clinic income: its doctor share comes only from the manager's share table */
const td2Pon = s => !!s && normN(s.name) === normN(TD2_PON);
/* #6 «سایر خدمات»: a line is one of them by its work id (…@<session>.o<row>) */
const td2OthL = l => !!l && /@S[0-9a-z]+\.o\d+(#\d+)?$/.test(String(l.wk || ''));
{ const _fs2 = finSuggest0; finSuggest0 = async function (db, req) { const r = await _fs2.apply(this, arguments); if (!r || r.ok === false || !Array.isArray(r.lines)) return r;
  try { const day = isDay(req.day) ? req.day : tehranDay(); if (!(day >= await m1From(db))) return r; /* a day before the work identities: as it was */
    const o = await getRow(db, req.id); if (!o) return r; const sg = parse(o.surg, {}) || {}, S = (sg.sessions || []).filter(x => x && !x.arc && Array.isArray(x.oth) && x.oth.length && tehranDay(x.at) === day); if (!S.length) return r;
    const s = await settings(db), h = (parse(o.data, {}) || {}).h || {};
    const [sv, pe] = await db.batch([db.prepare('SELECT * FROM fin_svc WHERE active=1'), db.prepare('SELECT * FROM fin_payee WHERE active=1')]);
    const byName = n => sv.results.find(x => normN(x.name) === normN(n)), payee = n => { const k = normN(n); return k ? pe.results.find(p => normN(p.name) === k || (k.length > 3 && (normN(p.name).includes(k) || k.includes(normN(p.name))))) : null; };
    for (const ses of S) { const sk = wkSK(ses), X = Array.isArray(ses.othx) ? ses.othx : [];
      ses.oth.slice(0, 20).forEach((x, i) => { const t = String((x && x.t) || '').trim(), amt = Math.round(Number(x && x.amt) || 0); if (!t || !(amt > 0)) return; /* a row without an amount is free: nothing to bill */
        const xx = X[i] && typeof X[i] === 'object' ? X[i] : {}, n = Math.max(1, Math.min(99, Number(xx.n) || (Array.isArray(xx.teeth) ? xx.teeth.length : 0) || 1));
        const nm = (t.startsWith(M45_GD) && byName(PK1_SVC) ? PK1_SVC : byName(t) ? byName(t).name : TD2_MISC), x0 = byName(nm), q = amt % n === 0 ? n : 1;
        const who = payee(xx.doc) || payee(ses.by) || payee(s.surgeon) || payee(TD2_SURG0) || payee(h.doc);
        r.lines.push({ svc: x0 ? x0.id : '', name: x0 ? x0.name : nm, qty: q, price: amt / q, tp: 1 /* the amount typed on the surgery day, priced like a plan tariff */, payee: who ? who.id : '',
          why: 'سایر خدمات: ' + tcut(t, 60) + (q !== n ? ' (' + n + ' عدد)' : '') + (Array.isArray(xx.teeth) && xx.teeth.length ? ' (' + xx.teeth.slice(0, 16).join('، ') + ')' : ''), wkb: sk + '.o' + i, wkp: normN(xx.doc || ses.by || ''), wkc: normN(nm) }); }); }
  } catch (e) { console.error('td2 oth', e && e.message); } return r; }; }
/* the rows of the sessions after the last finish (a surgery not finished): owed now; the finish puts them in the surgery difference */
function td2OthOpen(sg) { const f = String((sg && sg.finishedAt) || ''); let a = 0;
  for (const x of ((sg && sg.sessions) || [])) { if (!x || x.arc || !Array.isArray(x.oth) || !(String(x.savedAt || x.at || '') > f)) continue; for (const y of x.oth.slice(0, 20)) a += Math.max(0, Math.round(Number(y && y.amt) || 0)); } return a; }
{ const _b2 = fx4BalCalc; fx4BalCalc = function (o) { const r = _b2.apply(this, arguments); try { const sg = typeof (o && o.surg) === 'string' ? (parse(o.surg, {}) || {}) : ((o && o.surg) || {}), a = td2OthOpen(sg);
  if (a > 0 && r && !r.lost) { r.total += a; r.rest += a; r.credit = r.hold ? 0 : Math.max(0, r.paid - r.total - r.rfOpen); r.othOpen = a; } } catch (e) { } return r; }; }
/* #13 the doctor shares and the service prices of the clinic's Excel were seeded in rial; the seeds are in toman now (prosthesis/042, finance/048).
   td2Fee, once per database (kv td2fee, written in the same batch as the change): every fin_fee amount ÷10, except a row the manager typed in the
   share table (fin_share: that doctor or «همه»); the pontic fees go (#5: only the share table gives one); a service price still at its rial seed value
   and not taken from the settings ÷10. A database seeded after this release is already in toman: it is only marked. */
const TD2_SVC_RIAL = { 'GBR 1': 10500000, 'GBR 2': 10500000, 'GBR مجدد': 10500000, 'هزینه جراحی ایتالیایی': 10500000, 'پوینتیک': 10500000, 'نسج سخت 1': 8000000, 'نسج نرم 1': 4000000,
  'سینوس باز 1': 12500000, 'سینوس بسته': 6250000, 'ریج اسپلیت': 6250000, 'آلوئولوپلاستی': 20000000, 'آنکاوری': 1600000, 'FGG': 75000000, 'APF': 25000000,
  'قالبگیری پایه': 4590000, 'تحویل پایه': 10710000, 'قالبگیری پوینتیک': 10710000, 'تحویل پوینتیک': 10710000, 'قالبگیری مجدد پایه': 4590000, 'قالبگیری مجدد پوینتیک': 4590000,
  'تحویل مجدد پایه': 10710000, 'تحویل مجدد پوینتیک': 10710000, 'قالبگیری سایر کلینیک ها': 5000000, 'مابه التفاوت هزینه قالبگیری پایه': 5000000, 'دندان نهفته': 5000000, 'دندان عقل': 5000000,
  'قالبگیری پایه ESSIX- PMMA': 5000000, 'امتحان رزین': 5000000, 'EXT IMPLANT': 5000000, 'هزینه هلینگ': 5000000, 'چسب مجدد': 5000000, 'معاینه': 5000000, 'کاشت مجدد': 5000000,
  'سدیشن 1': 5000000, 'سدیشن 2': 5000000, 'اصلاحیه': 5000000, 'بیس و وکس': 5000000, 'کشیدن بخیه': 5000000, 'خرید ژل': 5000000, 'متفرقه': 5000000, 'نسج سخت 2': 5000000,
  'نسج نرم 2': 5000000, 'سینوس باز 2': 5000000, 'بستن هیلینگ': 5000000, 'هزینه جراحی کره ای': 5000000, 'آلوئولوپلاستی2': 40000000 };
let TD2_FEE_P = null;
async function td2Fee(db) {
  if (await kvGet(db, 'td2fee')) return null;
  const [sh, fe, sv] = await db.batch([db.prepare('SELECT svc, payee FROM fin_share'), db.prepare('SELECT svc, payee, amount FROM fin_fee'), db.prepare('SELECT id, name, price, rule FROM fin_svc')]);
  const SH = new Set(sh.results.map(x => x.svc + '|' + x.payee)), PON = new Set(sv.results.filter(td2Pon).map(x => x.id)), ops = [], L = { fee: 0, keep: 0, pon: 0, svc: [] };
  for (const f of fe.results) { if (SH.has(f.svc + '|' + f.payee) || SH.has(f.svc + '|*')) { L.keep++; continue; }
    if (PON.has(f.svc)) { ops.push(db.prepare('DELETE FROM fin_fee WHERE svc=? AND payee=?').bind(f.svc, f.payee)); L.pon++; continue; }
    const a = Number(f.amount) || 0; if (!a) continue; ops.push(db.prepare('UPDATE fin_fee SET amount=? WHERE svc=? AND payee=? AND amount=?').bind(Math.round(a / 10), f.svc, f.payee, a)); L.fee++; }
  /* the prices the settings give (m14Sync) are toman already */
  const s = await settings(db), P = (s && s.prices) || {}, want = new Set();
  Object.entries(M14_SVC).forEach(([k, n]) => { if (m14N((P[k] || {}).price)) want.add(normN(n)); }); Object.entries(M14_BR).forEach(([b, n]) => { if (m14N(((P.imp || {}).bp || {})[b])) want.add(normN(n)); });
  for (const x of sv.results) { const r = TD2_SVC_RIAL[x.name], p = Number(x.price) || 0; if (!r || p !== r || want.has(normN(x.name))) continue;
    ops.push(db.prepare('UPDATE fin_svc SET price=? WHERE id=? AND price=?').bind(Math.round(p / 10), x.id, p)); L.svc.push([x.name, p, Math.round(p / 10)]); }
  /* the pontic line is billed to the doctor who did it, so the share table, the invoice and «گزارش پزشکان» all give him the share the manager sets (0 until
     then) and the rest is the clinic's: a pontic row kept as «کلینیک» would never take a share */
  for (const x of sv.results) if (td2Pon(x) && x.rule === 'clinic') { ops.push(db.prepare("UPDATE fin_svc SET rule='doctor' WHERE id=?").bind(x.id)); L.ponRule = 1; }
  ops.push(kvSet(db, 'td2fee', JSON.stringify(Object.assign({ at: nowIso(), st: 'done' }, L))));
  await db.batch(ops); /* one batch: the mark and the change go together */
  try { FIN_FP = ''; FIN_SYNC_AT = 0; } catch (e) { }
  console.log('td2 fee: shares ÷10', L.fee, '· manager rows kept', L.keep, '· pontic fees removed', L.pon, '· prices ÷10', L.svc.length);
  return L; }
/* a database whose finance tables are seeded now gets toman seeds: marked, never divided */
{ const _fi2 = finInit; finInit = async function (db) { if (FIN_INIT) return _fi2.apply(this, arguments); let fresh = false;
  try { fresh = !(await db.prepare('SELECT code FROM fin_acc LIMIT 1').first()); } catch (e) { fresh = true; }
  const r = await _fi2.apply(this, arguments);
  if (fresh) { try { await db.prepare('INSERT OR IGNORE INTO kv (k,v,t) VALUES (?,?,?)').bind('td2fee', JSON.stringify({ at: nowIso(), st: 'fresh' }), Date.now()).run(); await db.prepare('INSERT OR IGNORE INTO kv (k,v,t) VALUES (?,?,?)').bind('td2feeApply', JSON.stringify({ at: nowIso(), st: 'fresh' }), Date.now()).run(); } catch (e) { console.error('td2 fresh', e && e.message); } }
  return r; }; }
/* every share read goes through m43Init: the change is made before any invoice is priced (one run at a time) */
{ const _m43t2 = m43Init; m43Init = async function (db) { await _m43t2.apply(this, arguments);
  if (!TD2_FEE_P) TD2_FEE_P = td2Fee(db).catch(e => { TD2_FEE_P = null; console.error('td2 fee', e && e.message); }); await TD2_FEE_P; }; }
/* then, once: the automatic invoices of every open day are built again with today's shares (as «اعمال تعرفه و سهم امروز»); a person's form and a
   closed cash day are left; the counts and totals are kept in kv td2feeApply */
let TD2_AP = false;
async function td2FeeApply(db) { if (TD2_AP) return; TD2_AP = true;
  try { if (await kvGet(db, 'td2feeApply')) return; await m43Init(db); const T = { done: 0, skip: 0, changed: 0, notes: [] }; let after = '';
    for (let i = 0; i < 2000; i++) { const r = await m43Apply(db, { from: '2000-01-01', after }); T.done += r.done || 0; T.skip += r.skip || 0; T.changed += r.changed || 0; if (r.note) T.notes.push(r.note); if (!r.next) break; after = r.next; }
    await db.batch([kvSet(db, 'td2feeApply', JSON.stringify(Object.assign({ at: nowIso(), st: 'done' }, T, { notes: T.notes.slice(0, 40) })))]);
    console.log('td2 fee apply: automatic invoices', T.done, 'changed', T.changed, 'skipped', T.skip); } catch (e) { TD2_AP = false; console.error('td2 fee apply (tried again on the next request)', e && e.message); return; }
  await td2Rebuild(db); }
/* td2 (owner: every change follows everywhere, nothing fixed by hand): once after the fee change, every automatic invoice is rebuilt as the manager's
   «بازسازی سهم هر پزشک» does (services, plan tariffs, GBR split, hard tissue, cash discount); a person's form and a closed day are left (td1Reshare);
   the counts are kept in kv td2rs; 'start' without 'done' runs again */
let TD2_RS = false;
async function td2Rebuild(db) { if (TD2_RS) return; TD2_RS = true;
  try { const v = parse(await kvGet(db, 'td2rs'), null); if (v && v.st === 'done') return;
    await db.batch([kvSet(db, 'td2rs', JSON.stringify({ at: nowIso(), st: 'start' }))]);
    const r = await td1Reshare(db, { op: 'run', by: 'خودکار (td2)' }, 'manager');
    await db.batch([kvSet(db, 'td2rs', JSON.stringify({ at: nowIso(), st: 'done', days: r.days, same: r.same, change: r.change, done: r.done, human: r.human, failed: r.failed }))]);
    console.log('td2 rebuild: days', r.days, 'changed', r.done, 'manual kept', r.human, 'failed', r.failed); } catch (e) { TD2_RS = false; console.error('td2 rebuild (tried again on the next request)', e && e.message); } }
let TD2_AP_SCHED = false;
{ const _ei2 = extInit; extInit = async function (db) { const r = await _ei2.apply(this, arguments); if (TD2_AP_SCHED) return r; TD2_AP_SCHED = true;
  try { if (await kvGet(db, 'td2feeApply')) { const v = parse(await kvGet(db, 'td2rs'), null); if (!(v && v.st === 'done') && !(v && v.st === 'empty')) { const x = await db.prepare("SELECT count(*) AS n FROM fin_inv WHERE by='خودکار' AND st='ok'").first(); if (!(Number(x && x.n) > 0)) await db.batch([kvSet(db, 'td2rs', JSON.stringify({ at: nowIso(), st: 'empty' }))]); else setTimeout(() => { td2Rebuild(db).catch(() => { }); }, 25000); } } else { let n = 0; try { const x = await db.prepare("SELECT count(*) AS n FROM fin_inv WHERE by='خودکار' AND st='ok'").first(); n = Number(x && x.n) || 0; } catch (e) { n = 0; }
    if (!n) { TD2_AP = true; TD2_RS = true; await db.batch([kvSet(db, 'td2feeApply', JSON.stringify({ at: nowIso(), st: 'empty' })), kvSet(db, 'td2rs', JSON.stringify({ at: nowIso(), st: 'empty' }))]); } else { console.log('td2 fee apply: scheduled'); setTimeout(() => { td2FeeApply(db).catch(() => { }); }, 25000); } } }
  catch (e) { TD2_AP_SCHED = false; console.error('td2 fee apply check', e && e.message); } return r; }; }
