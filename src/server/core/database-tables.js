/* the base tables of the database, made on the first request */
let DATABASE_READY = false;
async function initDatabase(db) {
  if (DATABASE_READY) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS plans (id TEXT PRIMARY KEY, name TEXT, nid TEXT, status TEXT, jalali TEXT, total REAL, emailStatus TEXT, emailError TEXT, emailTo TEXT, emailedAt TEXT,
      fileId TEXT, fileName TEXT, edits INTEGER, createdAt TEXT, updatedAt TEXT, data TEXT, queue TEXT, queuedAt TEXT, doneAt TEXT, consultAt TEXT, doneDay TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS plans_queue ON plans(queue)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT, t INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_items (id TEXT PRIMARY KEY, k TEXT UNIQUE, kind TEXT, b TEXT, sys TEXT, d TEXT, l TEXT, name TEXT, unit TEXT, min INTEGER, qty INTEGER, upd TEXT, act INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_moves (id TEXT PRIMARY KEY, item TEXT, delta INTEGER, qty INTEGER, type TEXT, at TEXT, by TEXT, note TEXT, ref TEXT, refName TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS inv_moves_at ON inv_moves(at)`)
  ]);
  // surgery-day columns (added after launch; ALTER fails harmlessly when the column already exists)
  for (const c of ['surg TEXT', 'surgN INTEGER', 'surgAt TEXT', 'settle TEXT', 'photo TEXT']) { try { await db.prepare('ALTER TABLE plans ADD COLUMN ' + c).run(); } catch (e) { } }
  await db.prepare(`CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, plan TEXT, name TEXT, phone TEXT, kind TEXT, due TEXT, done INTEGER, doneAt TEXT, note TEXT, by TEXT, created TEXT, info TEXT)`).run();
  await initTreatmentFlow(db);
  await initInventoryTables(db);
  await initConsignmentTables(db);
  await initLabWorkflowTables(db);
  await initProsthesisReferralColumn(db);
  DATABASE_READY = true;
}

/* ---------- treatment-flow extensions: payments, prosthesis + lab, appointments, recall, undecided plans, consent, patient link, dashboard ---------- */
async function initTreatmentFlow(db) {
  await createTreatmentTables(db);
  await scheduleDoctorShareRebuild(db);
  try { await getClinicIncomeRuleStart(db); } catch (e) { } /* the release time, set at the first start */
  await scheduleSurgeonFeeUpdate(db);
  await makeEarlierCashDiscountsExact(db); /* before the first page is answered; an error there is logged and tried again */
}
async function createTreatmentTables(db) {
  for (const c of ['pros TEXT', 'sign TEXT', 'tok TEXT', 'snap TEXT', 'lost TEXT', 'fprint TEXT', 'fprintF TEXT']) { try { await db.prepare('ALTER TABLE plans ADD COLUMN ' + c).run(); } catch (e) { } }
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS pays (id TEXT PRIMARY KEY, plan TEXT, name TEXT, kind TEXT, part TEXT, amount INTEGER, due TEXT, no TEXT, bank TEXT, st TEXT, at TEXT, by TEXT, note TEXT, upd TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS pays_plan ON pays(plan)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, plan TEXT, kind TEXT, name TEXT, mime TEXT, size INTEGER, thumb TEXT, data TEXT, note TEXT, at TEXT, by TEXT, del INTEGER DEFAULT 0)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS files_plan ON files(plan)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT, role TEXT, ph TEXT UNIQUE, active INTEGER, created TEXT, upd TEXT, by TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS audit (n INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, role TEXT, action TEXT, target TEXT, info TEXT, ip TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS audit_at ON audit(at)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS labs (id TEXT PRIMARY KEY, plan TEXT, name TEXT, st TEXT, data TEXT, due TEXT, created TEXT, upd TEXT, log TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS refunds (id TEXT PRIMARY KEY, plan TEXT, name TEXT, amount INTEGER, note TEXT, st TEXT, by TEXT, at TEXT, paidAt TEXT, paidBy TEXT, method TEXT, upd TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS labs_plan ON labs(plan)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS appts (id TEXT PRIMARY KEY, plan TEXT, name TEXT, phone TEXT, day TEXT, time TEXT, dur INTEGER, kind TEXT, doc TEXT, note TEXT, st TEXT, sms TEXT, created TEXT, by TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS appts_day ON appts(day)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS tasks_plan ON tasks(plan)`),
    db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS plans_tok ON plans(tok)`)
  ]);
  try { await db.prepare('ALTER TABLE pays ADD COLUMN pos TEXT').run(); } catch (e) { }
  for (const t of ['refunds', 'pays']) { try { await db.prepare(`ALTER TABLE ${t} ADD COLUMN pc TEXT`).run(); } catch (e) { } } /* money given back: what the parts of the plan cost then (partCostsForRefund) */
  try { await db.prepare('ALTER TABLE users ADD COLUMN pk TEXT').run(); } catch (e) { }
  try { await db.prepare('CREATE INDEX IF NOT EXISTS users_pk ON users(pk)').run(); } catch (e) { }
  try { await db.prepare('ALTER TABLE appts ADD COLUMN task TEXT').run(); } catch (e) { } try { await db.prepare('ALTER TABLE appts ADD COLUMN onl TEXT').run(); } catch (e) { } await initAppointmentReferralColumns(db);
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS intake (tok TEXT PRIMARY KEY, created TEXT, exp TEXT, st TEXT, name TEXT, phone TEXT, data TEXT, sign TEXT, plan TEXT, by TEXT, filledAt TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS rxlog (id TEXT PRIMARY KEY, plan TEXT, at TEXT, by TEXT, items TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, plan TEXT, at TEXT, user TEXT, role TEXT, kind TEXT, cat TEXT, title TEXT, detail TEXT, undo TEXT, undone INTEGER DEFAULT 0)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS events_plan ON events(plan, at)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS rxlog_plan ON rxlog(plan)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS wb (id TEXT PRIMARY KEY, plan TEXT, kind TEXT, until TEXT, note TEXT, by TEXT, at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS att (id TEXT PRIMARY KEY, uid TEXT, name TEXT, role TEXT, day TEXT, inAt TEXT, outAt TEXT, inIp TEXT, outIp TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS att_day ON att(day)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS exp (id TEXT PRIMARY KEY, day TEXT, cat TEXT, amount INTEGER, pay TEXT, note TEXT, by TEXT, at TEXT, del INTEGER DEFAULT 0)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS exp_day ON exp(day)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS cash (day TEXT PRIMARY KEY, cashIn INTEGER, cardIn INTEGER, chqN INTEGER, chqSum INTEGER, cashOut INTEGER, counted INTEGER, diff INTEGER, note TEXT, by TEXT, at TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS pays_at ON pays(at)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS appts_plan ON appts(plan)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS plans_doneDay ON plans(doneDay)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS plans_settle ON plans(settle) WHERE settle='pending'`),
    db.prepare(`CREATE INDEX IF NOT EXISTS tasks_kind_done_due ON tasks(kind, done, due)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS pays_kind_st_due ON pays(kind, st, due)`)
  ]);
  /* fa1 K: a cash close stores the carry-over it was closed with (rows closed before keep these empty) */
  /* openIn: 1 = the opening of a first close was entered by the clerk (rev4: a first close with no entered opening stores opening 0 and openIn 0) */
  for (const c of ['opening', 'xOut', 'xIn', 'accIn', 'accOut', 'expected', 'openIn']) { try { await db.prepare('ALTER TABLE cash ADD COLUMN ' + c + ' INTEGER').run(); } catch (e) { } }
  try { await db.prepare('ALTER TABLE cash ADD COLUMN laterVouchers TEXT').run(); } catch (e) { } /* the accountant's vouchers recorded on the day after its close, and what each did to it (finance/cash-box.js) */
  try { await db.prepare(`CREATE INDEX IF NOT EXISTS plans_surg_lastDay ON plans(json_extract(surg,'$.lastDay')) WHERE queue IN ('surgdone','surgpart') AND json_valid(surg)`).run(); } catch (e) { }
  await createQueryIndexes(db); /* perf2 */
  try { await db.prepare('PRAGMA cache_size=-65536').run(); } catch (e) { }
  try { await autoApprovePrescriptionTemplates(db); } catch (e) { }
  try { await repairDiscountOnlySettlements(db); } catch (e) { }
  try { await restoreManualPaymentVouchers(db); } catch (e) { }
  try { await backfillHistoryFromAudit(db); } catch (e) { }
  try { await healingOffOnce(db); } catch (e) { console.error('healing off once', e && e.message); }
}
