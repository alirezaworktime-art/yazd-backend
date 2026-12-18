/* ---------- m43c (owner, 2026-11-17): the manager enters the doctors' tariffs in his own cartable — patient tariff and doctor share apart; the share of
   a service is «مبلغ» or «درصد» (of the service's patient tariff); one table for all doctors, with exceptions for one doctor; implant surgery has its
   own row per brand group (ایرانی، کره‌ای، ایتالیایی، سوئیسی، Root). The rules are kept in fin_share and written into fin_fee — the table the invoices,
   the reports and the paper files already read — so nothing else in accounting changes. First week after rollout: a change is applied to the earlier
   automatic invoices too (owner's rule); after that only new work. ---------- */
const M43_IR = 'هزینه جراحی ایرانی', M43_KO = 'هزینه جراحی کره ای', M43_RT = 'هزینه جراحی رووت';
let M43_READY = false;
async function m43Init__0(db) { if (M43_READY) return; await finInit(db);
  await db.prepare('CREATE TABLE IF NOT EXISTS fin_share (svc TEXT, payee TEXT, mode TEXT, val REAL, upd TEXT, by TEXT, PRIMARY KEY (svc, payee))').run();
  try { const sv = (await db.prepare('SELECT id, name, price, ord FROM fin_svc').all()).results, by = n => sv.find(x => normN(x.name) === normN(n)), ko = by(M43_KO), ops = [];
    let ir = by(M43_IR); const rt = by(M43_RT);
    if (!ir && ko) { const s = await settings(db), p = m14N((((s.prices || {}).imp || {}).bp || {}).ir) || Number(ko.price) || 0; ir = { id: 'svm43ir' };
      ops.push(db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind(ir.id, M43_IR, 's', p, 'doctor', (Number(ko.ord) || 0)),
        db.prepare('INSERT OR IGNORE INTO fin_fee (svc,payee,amount) SELECT ?, payee, amount FROM fin_fee WHERE svc=?').bind(ir.id, ko.id)); }
    if (rt && ko && !(await db.prepare('SELECT 1 y FROM fin_fee WHERE svc=? LIMIT 1').bind(rt.id).first())) ops.push(db.prepare('INSERT OR IGNORE INTO fin_fee (svc,payee,amount) SELECT ?, payee, amount FROM fin_fee WHERE svc=?').bind(rt.id, ko.id));
    if (!(await kvGet(db, 'm43Start'))) ops.push(kvSet(db, 'm43Start', nowIso()));
    if (ops.length) await db.batch(ops); } catch (e) { console.error('m43 init', e && e.message); }
  M43_READY = true; }
/* m43Init layer 1 (was finance/195-td1-gbr-star.js) */
async function m43Init__1(db) { await m43Init__0.apply(this, arguments); await td1StarInit(db); }
/* m43Init layer 2 (was surgery/196-td1-healing.js) */
async function m43Init__2(db) { await m43Init__1.apply(this, arguments); await td1HlInit(db); }
/* m43Init layer 3 (was finance/197-td2b-hard-tissue-surgeon-pontic-other-fees.js) */
async function m43Init(db) { await m43Init__2.apply(this, arguments);
  if (!TD2_FEE_P) TD2_FEE_P = td2Fee(db).catch(e => { TD2_FEE_P = null; console.error('td2 fee', e && e.message); }); await TD2_FEE_P; }
try { M1_BR.ir = M43_IR; M14_BR.ir = M43_IR; } catch (e) { }
/* implants of a live surgery session are invoiced on their own brand row (before: Iranian and Root went to the Korean row) */
/* finSuggest0 (finance/044) calls m43Init first (layer m43c) */
const m43Amt = (r, price) => { const v = Number(r.val) || 0; return r.mode === 'p' ? Math.round((Number(price) || 0) * Math.min(100, Math.max(0, v)) / 100) : Math.max(0, Math.round(v)); };
/* write the rules into fin_fee: an exception for the doctor, else the rule for all doctors; a service without any rule keeps its old per-doctor amounts */
async function m43Mat(db) { await m43Init(db); if (!(await m35Back(db))) return 0; /* fa1 E: paper-file shares are recorded before the table changes; until then fin_fee is not written */
  const [sv, pe, sh] = await db.batch([db.prepare('SELECT id, name, price, rule FROM fin_svc'), db.prepare(`SELECT id FROM fin_payee WHERE kind='doctor'`), db.prepare('SELECT * FROM fin_share')]);
  const R = {}; sh.results.forEach(r => { R[r.svc + '|' + r.payee] = r; }); const ops = []; let n = 0;
  for (const s of sv.results) { if (s.rule === 'clinic' && !td2Pon(s)) continue; /* td2 #5: the pontic is clinic income with a share the manager sets */ const def = R[s.id + '|*'];
    for (const p of pe.results) { const r = R[s.id + '|' + p.id] || def; if (!r) continue; const a = m43Amt(r, s.price);
      ops.push(a ? db.prepare('INSERT OR REPLACE INTO fin_fee (svc,payee,amount) VALUES (?,?,?)').bind(s.id, p.id, a) : db.prepare('DELETE FROM fin_fee WHERE svc=? AND payee=?').bind(s.id, p.id)); n++; } }
  for (let i = 0; i < ops.length; i += 80) await db.batch(ops.slice(i, i + 80));
  if (n) { try { FIN_FP = ''; FIN_SYNC_AT = 0; } catch (e) { } }
  return n; }
const m43Week = async db => { const t = Date.parse((await kvGet(db, 'm43Start')) || ''); return Number.isFinite(t) ? Math.max(0, Math.ceil((t + 7 * 864e5 - Date.now()) / 864e5)) : 0; };
async function m43Get(db) { await m43Mat(db);
  const [sv, pe, fe, sh] = await db.batch([db.prepare('SELECT * FROM fin_svc ORDER BY ord, name'), db.prepare('SELECT * FROM fin_payee ORDER BY ord, name'), db.prepare('SELECT * FROM fin_fee'), db.prepare('SELECT svc, payee, mode, val FROM fin_share')]);
  const n = await db.prepare(`SELECT COUNT(*) c FROM fin_inv WHERE st='ok' AND by='خودکار' AND day>=?`).bind(tehranDay()).first(); /* what m43Apply touches: today and later */
  return { ok: true, svc: sv.results, payees: pe.results, fees: fe.results, shares: sh.results, weekLeft: await m43Week(db), autoInv: (n && n.c) || 0, brandSvc: [M43_IR, M43_KO, M14_BR.it, M14_BR.sw, M43_RT] }; }
async function m43Save(db, req) { await m43Init(db); if (!(await m35Back(db, 1))) return { ok: false, error: M35_E_BF }; /* fa1 E: no share rule changes before the paper-file shares are recorded */
  const rows = (Array.isArray(req.rows) ? req.rows : []).slice(0, 2000), by = tcut(req.by, 60) || 'مدیر', now = nowIso(), ops = [];
  const sv = new Set((await db.prepare('SELECT id FROM fin_svc').all()).results.map(x => x.id)), pe = new Set((await db.prepare(`SELECT id FROM fin_payee WHERE kind='doctor'`).all()).results.map(x => x.id)); let n = 0;
  for (const r of rows) { const svc = tcut(r && r.svc, 40), payee = r && r.payee === '*' ? '*' : tcut(r && r.payee, 40); if (!sv.has(svc) || !(payee === '*' || pe.has(payee))) return { ok: false, error: 'خدمت یا پزشک ناشناخته است؛ صفحه را تازه کنید.' };
    const mode = r.mode === 'p' ? 'p' : r.mode === 'a' ? 'a' : '', raw = toEnD(String(r.val == null ? '' : r.val)).replace(/[^\d.]/g, ''), val = raw === '' ? NaN : Number(raw);
    if (!mode || !Number.isFinite(val)) { ops.push(db.prepare('DELETE FROM fin_share WHERE svc=? AND payee=?').bind(svc, payee)); n++; continue; }
    if (mode === 'p' && val > 100) return { ok: false, error: 'درصد سهم پزشک نمی‌تواند بیشتر از ۱۰۰ باشد.' };
    if (mode === 'a' && val > 1e12) return { ok: false, error: 'مبلغ سهم پزشک نامعتبر است.' };
    ops.push(db.prepare('INSERT OR REPLACE INTO fin_share (svc,payee,mode,val,upd,by) VALUES (?,?,?,?,?,?)').bind(svc, payee, mode, mode === 'p' ? Math.round(val * 100) / 100 : Math.round(val), now, by)); n++; }
  for (let i = 0; i < ops.length; i += 80) await db.batch(ops.slice(i, i + 80));
  const mat = await m43Mat(db); req.note = n + ' ردیف سهم پزشک';
  return Object.assign(await m43Get(db), { saved: n, mat }); }
/* automatic invoices are built again with today's tariffs and shares (hand-made invoices and closed days are left). Recorded days stay fixed (owner):
   without an explicit date range (from / to) only the invoices of today and later are touched; what it changed is written to the change log */
async function m43Apply(db, req) { await m43Init(db); const after = tcut(req.after, 80), lim = 25, from = isDay(req.from) ? req.from : tehranDay(), to = isDay(req.to) ? req.to : '';
  const { results } = await db.prepare(`SELECT id, plan, day FROM fin_inv WHERE st='ok' AND by='خودکار' AND day>=? AND (?='' OR day<=?) AND id>? ORDER BY id LIMIT ?`).bind(from, to, to, after, lim).all(); let done = 0, skip = 0;
  const row = id => db.prepare('SELECT st, doc, total, fees FROM fin_inv WHERE id=?').bind(id).first(), amt = (v, k) => v && v.st === 'ok' ? Number(v[k]) || 0 : 0, c = { n: 0, t0: 0, t1: 0, f0: 0, f1: 0 };
  for (const v of results) { try { if (!v.plan || String(v.plan).startsWith('x:') || await fx7Closed(db, v.day)) { skip++; continue; } const a = await row(v.id); await xlAuto(db, v.plan, v.day, 'خودکار', true); done++;
    const b = await row(v.id); if (a && b && (a.doc !== b.doc || a.st !== b.st)) { c.n++; c.t0 += amt(a, 'total'); c.t1 += amt(b, 'total'); c.f0 += amt(a, 'fees'); c.f1 += amt(b, 'fees'); } } catch (e) { skip++; console.error('m43 apply', e && e.message); } }
  try { FIN_FP = ''; FIN_SYNC_AT = 0; } catch (e) { }
  const m = n => Math.round(n).toLocaleString('en-US'), out = { ok: true, done, skip, changed: c.n, next: results.length === lim ? results[results.length - 1].id : '' };
  if (c.n) out.note = c.n + ' صورتحساب خودکار با سهم امروز (و تعرفه‌ی طرح هر بیمار) دوباره ساخته شد: جمع از ' + m(c.t0) + ' به ' + m(c.t1) + ' · سهم پزشک از ' + m(c.f0) + ' به ' + m(c.f1); else out.same = true; /* nothing changed: no row in the change log */
  return out; }
/* a changed patient tariff moves the percent shares with it: m43Mat is called at the end of m14Sync (finance/129) and of finCatSave (finance/043) */
Object.assign(MGR_ACTIONS, { m43Get: 1, m43Save: 1, m43Apply: 1 }); AUDIT_SKIP.m43Get = 1;


