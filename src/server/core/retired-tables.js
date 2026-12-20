/* ---- Retired sections (owner, 2026-11-30): «سایر کلینیک‌ها» (oc1–oc3, m19) and «تعامل لابراتوار و پزشک» (lf1, lf2, m20) were taken off the site.
   Their actions, roles and passwords are gone. Their tables stay, with every row that was recorded, and backupAll / importAll (prosthesis/042)
   still carry them, so the backups and the nightly copy keep the old records. Nothing writes to these tables any more. ---- */
let OC_READY = false;
async function ocInit(db) {
  if (OC_READY) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS oc_clinic (id TEXT PRIMARY KEY, name TEXT, ord INTEGER, active INTEGER DEFAULT 1, svc TEXT, ob INTEGER DEFAULT 0, obDay TEXT, upd TEXT, by TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS oc_work (id TEXT PRIMARY KEY, clinic TEXT, day TEXT, patient TEXT, items TEXT, amount INTEGER, note TEXT, at TEXT, by TEXT, upd TEXT, st TEXT DEFAULT 'ok')`),
    db.prepare(`CREATE TABLE IF NOT EXISTS oc_pay (id TEXT PRIMARY KEY, clinic TEXT, day TEXT, kind TEXT, amount INTEGER, due TEXT, no TEXT, bank TEXT, cst TEXT, note TEXT, at TEXT, by TEXT, upd TEXT, st TEXT DEFAULT 'ok')`),
    db.prepare(`CREATE INDEX IF NOT EXISTS oc_work_day ON oc_work(day)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS oc_pay_day ON oc_pay(day)`)]);
  OC_READY = true;
}
let OC2_OK = false;
async function oc2Init(db) {
  if (OC2_OK) return; await ocInit(db);
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS oc_pat (id TEXT PRIMARY KEY, clinic TEXT, name TEXT, note TEXT, at TEXT, by TEXT, upd TEXT, st TEXT DEFAULT \'ok\')'),
    db.prepare('CREATE TABLE IF NOT EXISTS oc_ses (id TEXT PRIMARY KEY, clinic TEXT, pat TEXT, n INTEGER, day TEXT, imp TEXT, items TEXT, amount INTEGER, last INTEGER DEFAULT 0, note TEXT, work TEXT, at TEXT, by TEXT, upd TEXT, st TEXT DEFAULT \'ok\')'),
    db.prepare('CREATE TABLE IF NOT EXISTS oc_pros (id TEXT PRIMARY KEY, clinic TEXT, pat TEXT, stage TEXT, day TEXT, amount INTEGER, note TEXT, work TEXT, at TEXT, by TEXT, st TEXT DEFAULT \'ok\')'),
    db.prepare('CREATE INDEX IF NOT EXISTS oc_ses_pat ON oc_ses (pat)'), db.prepare('CREATE INDEX IF NOT EXISTS oc_pros_pat ON oc_pros (pat)'), db.prepare('CREATE INDEX IF NOT EXISTS oc_pat_cl ON oc_pat (clinic)')]);
  for (const c of ['src TEXT', 'ref TEXT']) { try { await db.prepare('ALTER TABLE oc_work ADD COLUMN ' + c).run(); } catch (e) { } }
  OC2_OK = true;
}
let OC3_OK = false;
async function oc3Init(db) {
  if (OC3_OK) return; await oc2Init(db);
  for (const c of ['kind TEXT', 's TEXT']) { try { await db.prepare('ALTER TABLE oc_ses ADD COLUMN ' + c).run(); } catch (e) { } }
  await db.prepare('CREATE TABLE IF NOT EXISTS oc_plan (id TEXT PRIMARY KEY, clinic TEXT, pat TEXT, s TEXT, note TEXT, at TEXT, by TEXT, upd TEXT, st TEXT DEFAULT \'ok\')').run();
  OC3_OK = true;
}
let LF_READY = false;
async function lfInit(db) {
  if (LF_READY) return;
  await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS lf_case (id TEXT PRIMARY KEY, no INTEGER UNIQUE, st TEXT, at TEXT, upd TEXT, data TEXT)'),
    db.prepare('CREATE INDEX IF NOT EXISTS lf_case_upd ON lf_case (upd)'),
    db.prepare('CREATE TABLE IF NOT EXISTS lf_img (id TEXT PRIMARY KEY, cs TEXT, at TEXT, d TEXT)'),
    db.prepare('CREATE INDEX IF NOT EXISTS lf_img_cs ON lf_img (cs)')]);
  LF_READY = true;
}
