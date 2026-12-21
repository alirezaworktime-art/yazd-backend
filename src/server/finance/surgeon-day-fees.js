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

/* #2: the service of the extractions of a plan's day */
async function td2Ext(db, plan, day) {
  try { if (!(day >= await m1From(db))) return TD2_EXT_OLD; /* a day before the work identities: as it was */
    const c = normN(TD2_EXT_OLD), LG = await wkuGet(db, plan, day);
    if (Object.entries(LG).some(([wk, W]) => !String(wk).includes(EXI_K) && Object.values(W || {}).some(u => u && u.wkc === c))) return TD2_EXT_OLD; /* an EXT IMPLANT work (.ei) is not an extraction */
    const ids = new Set((await db.prepare('SELECT id, name FROM fin_svc').all()).results.filter(x => normN(x.name) === c).map(x => x.id));
    const V = (await db.prepare('SELECT lines, m1a FROM fin_inv WHERE plan=? AND day=?').bind(String(plan), String(day)).all()).results;
    for (const v of V) { const m = v.m1a ? parse(v.m1a, null) : null; const L = [].concat(parse(v.lines, []) || [], m && Array.isArray(m.lines) ? m.lines : []);
      if (L.some(z => z && !String(z.wkb || '').includes(EXI_K) && !String(z.wk || '').includes(EXI_K) && (z.wkc === c || ids.has(z.svc)))) return TD2_EXT_OLD; }
    return TD2_EXT; } catch (e) { console.error('td2 ext', e && e.message); return TD2_EXT_OLD; } }
/* the extraction tariff of the settings (what the plan form prices an extraction at) */
async function td2ExtP(db) { try { const s = await settings(db); return m14N((((s || {}).prices || {}).ext || {}).price) || ''; } catch (e) { return ''; } }
/* one tooth, one record (a2Dedup): a person's form holding the extraction work under its new code counts for the same work */

/* paper files: «کشیدن دندان» 1 / 2 / 3 → «نسج سخت 1» (a line whose share was recorded keeps its record) */
try { M1_ARC_NM.ext = TD2_EXT; M1_ARC_NM.ext2 = TD2_EXT; M1_ARC_NM.ext3 = TD2_EXT; ['ext2', 'ext3'].forEach(k => { if (!M35_KEYS.includes(k)) M35_KEYS.push(k); }); } catch (e) { console.error('td2 arc', e && e.message); }
/* #6 healing: the service «هیلینگ امانی» follows the settings «هیلینگ · هر واحد» */
try { M14_SVC.io_heal = TD1_HL; } catch (e) { }
/* #5 pontic is clinic income: its doctor share comes only from the manager's share table */
const td2Pon = s => !!s && normN(s.name) === normN(TD2_PON);
/* td4 #8 (owner, 2026-12-21): pontic, crowns (the impression / try-in / delivery steps of the crown), uncovery and healing are clinic income — the
   invoice line is the clinic's (payee «کلینیک», l.ci = 1) and the doctor who did the work gets his share apart (l.sp), from the manager's share table
   (fin_fee of the service for him; none → 0), on the day he did it. Uncovery: the patient pays it with the surgery (a clinic line with no share); the
   doctor who uncovered gets his share on the uncovery day (a share-only line without an amount, shOnly). Re-implant half services follow their base. */
/* the redo steps («… مجدد …») stay as they were: already the clinic's, no share */
const CLINIC_INCOME_SVC = [TD2_PON, 'آنکاوری', 'هیلینگ امانی', 'قالبگیری پایه', 'قالبگیری پوینتیک', 'تحویل پایه', 'تحویل پوینتیک', 'امتحان رزین', 'امتحان رزین اباتمنت', 'قالبگیری روکش دندانی', 'هزینه روکش', 'مابه التفاوت پوینتیک'];
const clinicIncomeBase = n => normN(String(n || '').split(' · کاشت مجدد')[0]);
const clinicIncomeService = n => { const k = clinicIncomeBase(n); return !!k && CLINIC_INCOME_SVC.some(x => normN(x) === k); };
/* the suggested lines of a day (finSuggest, after the work ids are set): each clinic-income line goes to the clinic, its doctor to l.sp */
function clinicIncomeLines(lines, pe) { const P = pe || [], clinic = P.find(p => p.kind === 'clinic'); if (!clinic) return lines;
  const byName = n => { const k = normN(n); return k ? P.find(p => p.kind !== 'clinic' && normN(p.name) === k) || P.find(p => p.kind !== 'clinic' && k.length > 3 && (normN(p.name).includes(k) || k.includes(normN(p.name)))) || null : null; };
  for (const l of (lines || [])) { if (!l || !clinicIncomeService(l.name)) continue; const p = P.find(x => x.id === l.payee), unc = clinicIncomeBase(l.name) === normN('آنکاوری');
    let w = p && p.kind !== 'clinic' ? p : null; if (!p && !unc) w = byName(l.wkp) || byName(td2Surg()); /* healing: the doctor of the session */
    if (unc && !l.shOnly && /^آنکاوری( · کاشت مجدد|$)/.test(String(l.why || ''))) w = null; /* the uncovery charged with the surgery session: its share is the uncovering doctor's, on that day */
    l.payee = clinic.id; l.ci = 1; if (w) { l.sp = w.id; if (!l.init) l.init = w.id; } else delete l.sp; }
  return lines; }
/* td4 review: the uncovery-share record — ONE per base and life (plan, tooth, life = the time of the visit session that placed it; a re-implant is a
   new life): the day its share is paid on, to whom, and where it comes from (src 'unc': the uncovery day; 'surg': an old-shape share on the surgery
   day that stays). Written once and never changed — by p5Unc for an uncovery, by uncRecSeed for older data (td4ci, or the first time the plan is
   billed); the invoice reads only it (finSuggest0), so one share per base and life whatever the order, the locks, the forms or a reopened period. */
let UNC_REC_INIT = false;
async function uncRecInit(db) { if (UNC_REC_INIT) return; await db.prepare('CREATE TABLE IF NOT EXISTS unc_rec (plan TEXT, tooth TEXT, life TEXT, day TEXT, by TEXT, src TEXT, at TEXT, PRIMARY KEY (plan, tooth, life))').run(); UNC_REC_INIT = true; }
/* the lives of a plan's bases: [{k, life, ses}] — every visit session (not archived) with that implant tooth */
const uncLives = sg => { const L = []; ((sg && sg.sessions) || []).forEach(s => { if (s && !s.arc && s.at) Object.keys(s.imp || {}).forEach(k => L.push({ k, life: String(s.at), ses: s })); }); return L; };
/* the life a tooth is in at a time: its latest placement at or before it (none: its first) */
const uncLifeAt = (L, k, t) => { const M = L.filter(x => x.k === k).sort((a, b) => a.life < b.life ? -1 : 1); return M.filter(x => x.life <= String(t || '')).pop() || M[0] || null; };
const uncRecPut = (db, plan, k, life, day, by, src) => db.prepare('INSERT OR IGNORE INTO unc_rec (plan, tooth, life, day, by, src, at) VALUES (?,?,?,?,?,?,?)').bind(String(plan), k, life, day, tcut(by, 80), src, nowIso());
/* a day the td4 clinic-income rebuild leaves as it is (td4ci): before the work identities (m1), a closed period or cash day, a person's form */
async function td4Kept(db, plan, day) { if (day < await m1From(db)) return true; const set = await finSet(db); if ((set && set.lockDay) && day <= set.lockDay) return true;
  if (await fx7Closed(db, day)) return true; return !!(await db.prepare("SELECT id FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by<>'خودکار'").bind(String(plan), day).first()); }
/* the old-shape uncovery share of a day (a non-clinic-income «آنکاوری» line with a share): its payee's name, or null */
async function uncOldShare(db, plan, day) { for (const v of (await db.prepare("SELECT lines FROM fin_inv WHERE plan=? AND day=? AND st='ok'").bind(String(plan), day).all()).results) {
    const l = (parse(v.lines, []) || []).find(z => z && /^آنکاوری/.test(String(z.name || '')) && !z.ci && !z.shOnly && Number(z.fee) > 0); if (l) return l.pname || td2Surg(); } return null; }
/* the records of a plan, every life without one decided once from its data: an old-shape share on its surgery day stays there (src 'surg') when that
   day or its uncovery day is left as it is (td4Kept) or the base is not uncovered yet and the surgery day is left; else the uncovery (pr.unc of that
   life) pays it on its day (src 'unc'); a life with neither has no record yet (its uncovery will write one) */
async function uncRecs(db, o, pr, sg) { await uncRecInit(db); const plan = String(o.id), L = uncLives(sg); if (!L.length) return [];
  const R = (await db.prepare('SELECT * FROM unc_rec WHERE plan=?').bind(plan).all()).results, has = new Set(R.map(r => r.tooth + '|' + r.life)), U = (pr && pr.unc && typeof pr.unc === 'object') ? pr.unc : {}, ops = [], OS = {};
  for (const x of L) { if (has.has(x.k + '|' + x.life)) continue; const u = U[x.k] && U[x.k].at && (uncLifeAt(L, x.k, U[x.k].at) || {}).life === x.life ? U[x.k] : null, d0 = tehranDay(x.life);
    if (OS[d0] === undefined) OS[d0] = await uncOldShare(db, plan, d0); const old = OS[d0], d1 = u ? tehranDay(u.at) : '';
    if (old && ((u && (await td4Kept(db, plan, d0) || await td4Kept(db, plan, d1))) || (!u && await td4Kept(db, plan, d0)))) ops.push(uncRecPut(db, plan, x.k, x.life, d0, old, 'surg'));
    else if (u) ops.push(uncRecPut(db, plan, x.k, x.life, d1, await uncoveryDoer(db, plan, u.by, d1), 'unc')); }
  if (!ops.length) return R; await db.batch(ops); return (await db.prepare('SELECT * FROM unc_rec WHERE plan=?').bind(plan).all()).results; }
/* #6 «سایر خدمات»: a line is one of them by its work id (…@<session>.o<row>) */
const td2OthL = l => !!l && /@S[0-9a-z]+\.o\d+(#\d+)?$/.test(String(l.wk || ''));

/* td4 #5 (owner, 2026-12-21): the amount typed in a row is the price of ONE unit (row.u = 1), the row costs count × amount (count = the row's «تعداد»
   in othx, else its teeth, else 1). A row saved before td4 has no u: its amount stays the whole cost (old sessions bill as before). The patient cost, the
   balance and the invoice line all use this rule. */
const otherServiceCount = x => Math.max(1, Math.min(99, Number(x && x.n) || (x && Array.isArray(x.teeth) ? x.teeth.length : 0) || 1));
const otherServiceRowTotal = (row, x) => { const a = Math.max(0, Math.round(Number(row && row.amt) || 0)); return row && row.u ? a * otherServiceCount(x) : a; };
/* the rows of the sessions after the last finish (a surgery not finished): owed now; the finish puts them in the surgery difference */
function td2OthOpen(sg) { const f = String((sg && sg.finishedAt) || ''); let a = 0;
  for (const x of ((sg && sg.sessions) || [])) { if (!x || x.arc || !Array.isArray(x.oth) || !(String(x.savedAt || x.at || '') > f)) continue; const X = Array.isArray(x.othx) ? x.othx : []; x.oth.slice(0, 20).forEach((y, i) => { a += otherServiceRowTotal(y, X[i]); }); } return a; }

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

/* every share read goes through m43Init: the change is made before any invoice is priced (one run at a time) */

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

