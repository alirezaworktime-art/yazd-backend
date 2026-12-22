/* ---------- m43d (owner, 2026-11-17): temporary prosthesis — PMMA tooth by tooth, Essix and denture by jaw, each with its own tariff.
   Paper files: two new treatments «روکش موقت Essix» (esx) and «روکش موقت دنچر» (dnt), counted by jaw (scan U / L / B like the surgical guide);
   in «مراحل پروتز» the PMMA steps carry teeth and the Essix step carries the jaw. Accounting: two services so the manager can set tariff and
   doctor share for each. ---------- */
const M43D_ES = 'روکش موقت Essix', M43D_DN = 'روکش موقت دنچر';
try { ARC6_K.esx = 1; ARC6_K.dnt = 1; M2_NO_I.esx = 1; M2_NO_I.dnt = 1; M1_ARC_NM.esx = M43D_ES; M1_ARC_NM.dnt = M43D_DN; M14_SVC.tmp_es = M43D_ES; M14_SVC.tmp_dn = M43D_DN;
  if (!M35_KEYS.includes('esx')) M35_KEYS.push('esx', 'dnt'); A13_TEETH.pmma = 1; A13_TEETH.pmmail = 1; } catch (e) { console.error('m43d maps', e && e.message); }
let M43D_READY = false;
/* finInit — one definition of the patch layers pros2 (042: the finance tables and the first seed, once per process) and m43d (the two
   temporary-prosthesis services, once per process; this part also runs when the tables were already set up). */
async function finInit__0(db) {
  if (!FIN_INIT) { FIN_INIT = true;
    await db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS fin_acc (code TEXT PRIMARY KEY, name TEXT, type TEXT, parent TEXT, sys INTEGER DEFAULT 0, active INTEGER DEFAULT 1)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS fin_doc (id TEXT PRIMARY KEY, no INTEGER, day TEXT, desc TEXT, src TEXT, ref TEXT, sig TEXT, by TEXT, at TEXT, st TEXT, vby TEXT, vat TEXT, vnote TEXT)`),
      db.prepare(`CREATE INDEX IF NOT EXISTS fin_doc_ref ON fin_doc(src, ref)`), db.prepare(`CREATE INDEX IF NOT EXISTS fin_doc_no ON fin_doc(no)`), db.prepare(`CREATE INDEX IF NOT EXISTS fin_doc_day ON fin_doc(day)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS fin_line (id TEXT PRIMARY KEY, doc TEXT, day TEXT, acc TEXT, party TEXT, pname TEXT, dr INTEGER, cr INTEGER, note TEXT, live INTEGER DEFAULT 1, rec INTEGER DEFAULT 0)`),
      db.prepare(`CREATE INDEX IF NOT EXISTS fin_line_acc ON fin_line(acc, day)`), db.prepare(`CREATE INDEX IF NOT EXISTS fin_line_ap ON fin_line(party, acc, day)`), db.prepare(`CREATE INDEX IF NOT EXISTS fin_line_day ON fin_line(day)`), db.prepare(`CREATE INDEX IF NOT EXISTS fin_line_doc ON fin_line(doc)`), db.prepare(`CREATE INDEX IF NOT EXISTS fin_line_party ON fin_line(party)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS fin_svc (id TEXT PRIMARY KEY, name TEXT, cat TEXT, price INTEGER, rule TEXT, ord INTEGER, active INTEGER DEFAULT 1)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS fin_payee (id TEXT PRIMARY KEY, name TEXT, kind TEXT, ord INTEGER, active INTEGER DEFAULT 1)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS fin_fee (svc TEXT, payee TEXT, amount INTEGER, PRIMARY KEY (svc, payee))`),
      db.prepare(`CREATE TABLE IF NOT EXISTS fin_inv (id TEXT PRIMARY KEY, no INTEGER, day TEXT, plan TEXT, party TEXT, pname TEXT, nid TEXT, phone TEXT, pfile TEXT, lines TEXT, total INTEGER, discC INTEGER, discD INTEGER, parts INTEGER, net INTEGER, fees INTEGER, note TEXT, by TEXT, at TEXT, st TEXT, doc TEXT)`),
      db.prepare(`CREATE INDEX IF NOT EXISTS fin_inv_day ON fin_inv(day)`), db.prepare(`CREATE INDEX IF NOT EXISTS fin_inv_party ON fin_inv(party)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS fin_bank (id TEXT PRIMARY KEY, name TEXT, kind TEXT, accno TEXT, acc TEXT, active INTEGER DEFAULT 1)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS fin_chqo (id TEXT PRIMARY KEY, no TEXT, bank TEXT, payee TEXT, party TEXT, acc TEXT, amount INTEGER, day TEXT, due TEXT, st TEXT, note TEXT, by TEXT, at TEXT, doc TEXT, pdoc TEXT)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS fin_emp (id TEXT PRIMARY KEY, name TEXT, uid TEXT, base INTEGER, hourly INTEGER, allow INTEGER, insured INTEGER DEFAULT 1, active INTEGER DEFAULT 1, note TEXT)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS fin_payroll (id TEXT PRIMARY KEY, month TEXT, emp TEXT, data TEXT, gross INTEGER, net INTEGER, st TEXT, doc TEXT, at TEXT, by TEXT)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS fin_budget (month TEXT, acc TEXT, amount INTEGER, PRIMARY KEY (month, acc))`),
      db.prepare(`CREATE TABLE IF NOT EXISTS fin_cost (k TEXT PRIMARY KEY, cost INTEGER)`)]);
    await xlSeed(db);
    if (!(await db.prepare('SELECT code FROM fin_acc LIMIT 1').first())) {
      const ops = FIN_ACC.map(([c, n, t, p]) => db.prepare('INSERT OR IGNORE INTO fin_acc (code,name,type,parent,sys,active) VALUES (?,?,?,?,1,1)').bind(c, n, t, p));
      const bid = 'bank-main'; ops.push(db.prepare('INSERT OR IGNORE INTO fin_acc (code,name,type,parent,sys,active) VALUES (?,?,?,?,0,1)').bind('110301', 'بانک اصلی', 'A', '1103'), db.prepare('INSERT OR IGNORE INTO fin_bank (id,name,kind,accno,acc,active) VALUES (?,?,?,?,?,1)').bind(bid, 'بانک اصلی', 'bank', '', '110301'));
      ops.push(db.prepare('INSERT OR IGNORE INTO fin_bank (id,name,kind,accno,acc,active) VALUES (?,?,?,?,?,1)').bind('cash-main', 'صندوق کلینیک', 'cash', '', '1101'), db.prepare('INSERT OR IGNORE INTO fin_bank (id,name,kind,accno,acc,active) VALUES (?,?,?,?,?,1)').bind('pos-main', 'کارتخوان‌ها', 'pos', '', '1104'));
      const pid = {}; FIN_PAYEE.forEach(([n, k], i) => { pid[n] = 'py' + i; ops.push(db.prepare('INSERT OR IGNORE INTO fin_payee (id,name,kind,ord,active) VALUES (?,?,?,?,1)').bind('py' + i, n, k, i)); });
      FIN_SVC.forEach(([n, c, p, rule], i) => ops.push(db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind('sv' + i, n, c, p, rule || 'doctor', i)));
      for (const [n, k] of FIN_PAYEE) { if (k !== 'doctor') continue; for (const i in FIN_FEE_STD) ops.push(db.prepare('INSERT OR IGNORE INTO fin_fee (svc,payee,amount) VALUES (?,?,?)').bind('sv' + i, pid[n], FIN_FEE_STD[i]));
        (FIN_FEE_PROS[n] || []).forEach((v, j) => { if (v) ops.push(db.prepare('INSERT OR REPLACE INTO fin_fee (svc,payee,amount) VALUES (?,?,?)').bind('sv' + (14 + j), pid[n], v)); }); }
      ops.push(db.prepare('INSERT OR REPLACE INTO fin_fee (svc,payee,amount) VALUES (?,?,?)').bind('sv3', pid['د.علوی کیا'], 4000000));
      ops.push(db.prepare('INSERT OR REPLACE INTO fin_fee (svc,payee,amount) VALUES (?,?,?)').bind('sv33', pid['آسایش'], 600000), db.prepare('INSERT OR REPLACE INTO fin_fee (svc,payee,amount) VALUES (?,?,?)').bind('sv33', pid['کارگر'], 600000),
        db.prepare('INSERT OR REPLACE INTO fin_fee (svc,payee,amount) VALUES (?,?,?)').bind('sv38', pid['کارگر'], 450000), db.prepare('INSERT OR REPLACE INTO fin_fee (svc,payee,amount) VALUES (?,?,?)').bind('sv43', pid['مرتضی پور'], 160000));
      for (let i = 0; i < ops.length; i += 80) await db.batch(ops.slice(i, i + 80));
    }
  }
  if (!M43D_READY) { M43D_READY = true; try { const s = await settings(db), P = (s && s.prices) || {}, tmp = await db.prepare(`SELECT ord FROM fin_svc WHERE name=?`).bind(M1_ARC_NM.tmp).first(), ord = (tmp && Number(tmp.ord)) || 900;
    await db.batch([['svm43es', M43D_ES, 'tmp_es'], ['svm43dn', M43D_DN, 'tmp_dn']].map(([id, n, k]) => db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) SELECT ?,?,?,?,?,?,1 WHERE NOT EXISTS (SELECT 1 FROM fin_svc WHERE name=?)').bind(id, n, 'p', m14N((P[k] || {}).price) || 0, 'doctor', ord, n))); } catch (e) { M43D_READY = false; console.error('m43d init', e && e.message); } }
}
/* finInit layer 1 (was finance/surgeon-day-fees.js) */
async function finInit(db) { if (FIN_INIT) return finInit__0.apply(this, arguments); let fresh = false;
  try { fresh = !(await db.prepare('SELECT code FROM fin_acc LIMIT 1').first()); } catch (e) { fresh = true; }
  const r = await finInit__0.apply(this, arguments);
  if (fresh) { try { await db.prepare('INSERT OR IGNORE INTO kv (k,v,t) VALUES (?,?,?)').bind('td2fee', JSON.stringify({ at: nowIso(), st: 'fresh' }), Date.now()).run(); await db.prepare('INSERT OR IGNORE INTO kv (k,v,t) VALUES (?,?,?)').bind('td2feeApply', JSON.stringify({ at: nowIso(), st: 'fresh' }), Date.now()).run(); } catch (e) { console.error('td2 fresh', e && e.message); } }
  return r; }
const M43D_J = ['U', 'L', 'B'];
/* the m43d parts of a6Lines0 (esx / dnt jaws) and a13Chk (PMMA without teeth) are merged into archive/063-arc6 and archive/110-arc13 */

