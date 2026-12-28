/* the tables of accounting, made once per server start */
let TEMPORARY_SERVICES_READY = false;
/* the finance tables and their first content, then the two services of the temporary prosthesis; each once per process */
async function setUpFinanceTables(db) {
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
    await seedExcelServices(db);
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
    await getPatientDifferenceAccount(db);
  }
  if (!TEMPORARY_SERVICES_READY) { TEMPORARY_SERVICES_READY = true; try { const s = await readSettings(db), P = (s && s.prices) || {}, tmp = await db.prepare(`SELECT ord FROM fin_svc WHERE name=?`).bind(PAPER_LINE_OTHER_SERVICES.tmp).first(), ord = (tmp && Number(tmp.ord)) || 900;
    await db.batch([['svm43es', ESSIX_SERVICE_NAME, 'tmp_es'], ['svm43dn', TEMPORARY_DENTURE_SERVICE_NAME, 'tmp_dn']].map(([id, n, k]) => db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) SELECT ?,?,?,?,?,?,1 WHERE NOT EXISTS (SELECT 1 FROM fin_svc WHERE name=?)').bind(id, n, 'p', parseSettingsPrice((P[k] || {}).price) || 0, 'doctor', ord, n))); } catch (e) { TEMPORARY_SERVICES_READY = false; console.error('m43d init', e && e.message); } }
}
/* initFinance: a brand-new database gets the doctor tariffs in the current unit from the start, so the one-time conversions of old tariffs are marked as done */
async function initFinance(db) {
  let fresh = false;
  if (!FIN_INIT) { try { fresh = !(await db.prepare('SELECT code FROM fin_acc LIMIT 1').first()); } catch (e) { fresh = true; } }
  await setUpFinanceTables(db);
  if (!SERVICE_PRICE_CORRECTION_RUN) SERVICE_PRICE_CORRECTION_RUN = correctServicePrices(db).catch(e => { SERVICE_PRICE_CORRECTION_RUN = null; console.error('service prices', e && e.message); });
  await SERVICE_PRICE_CORRECTION_RUN;
  if (fresh) { try { await db.prepare('INSERT OR IGNORE INTO kv (k,v,t) VALUES (?,?,?)').bind('td2fee', JSON.stringify({ at: nowIso(), st: 'fresh' }), Date.now()).run(); await db.prepare('INSERT OR IGNORE INTO kv (k,v,t) VALUES (?,?,?)').bind('td2feeApply', JSON.stringify({ at: nowIso(), st: 'fresh' }), Date.now()).run(); } catch (e) { console.error('td2 fresh', e && e.message); } }
}
