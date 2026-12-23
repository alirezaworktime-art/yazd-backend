const fx7Ev = (db, plan, kind, title, detail, by, role) => db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), plan, nowIso(), tcut(by, 60), role || '', kind, 'fin', title, tcut(detail, 500));

const rcmEv = (db, plan, who, role, title, detail) => db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), plan, nowIso(), tcut(who, 60), role, 'rcm1', 'fin', tcut(title, 200), tcut(detail, 500));

const PAYFIX_F = ['kind', 'part', 'amount', 'due', 'no', 'bank', 'pos', 'acct', 'meth', 'payee', 'ctype', 'note', 'st'];
let PAYFIX_INIT = false;
async function payFixInit(db) {
  if (PAYFIX_INIT) return;
  try { await db.prepare('ALTER TABLE pays ADD COLUMN ed INTEGER').run(); } catch (e) { }
  try { await db.prepare('ALTER TABLE pays ADD COLUMN fol TEXT').run(); } catch (e) { } /* a moved part of a cheque share: the cheque (its grp, else its id) whose status it follows */
  try { await db.prepare('ALTER TABLE pays ADD COLUMN cday TEXT').run(); } catch (e) { } /* the day a cheque was cashed / bounced */
  try { await db.prepare('ALTER TABLE pays ADD COLUMN cver INTEGER').run(); } catch (e) { }
  await db.prepare('CREATE TABLE IF NOT EXISTS pay_hist (id TEXT PRIMARY KEY, pid TEXT, plan TEXT, at TEXT, by TEXT, role TEXT, act TEXT, reason TEXT, old TEXT, nw TEXT)').run();
  try { await db.prepare('CREATE INDEX IF NOT EXISTS pay_hist_plan ON pay_hist(plan, at)').run(); } catch (e) { }
  await rcmInit(db); PAYFIX_INIT = true;
}
const paySnap = p => { if (!p) return null; const s = { day: tehranDay(p.at) }; PAYFIX_F.forEach(k => { s[k] = p[k] == null ? '' : p[k]; }); s.amount = Number(p.amount) || 0; return s; };
const payHistOp = (db, row, act, reason, by, role, old, nw) => db.prepare('INSERT INTO pay_hist (id,pid,plan,at,by,role,act,reason,old,nw) VALUES (?,?,?,?,?,?,?,?,?,?)')
  .bind(uuid(), row.id, row.plan, nowIso(), tcut(by, 60), role || '', act, tcut(reason, 300), JSON.stringify(old || null), JSON.stringify(nw || null));
const payWho = req => tcut(req && req.by, 60) || ((req && req._user && req._user.name) || '');
async function payHistOf(db, plan) {
  await payFixInit(db);
  return ((await db.prepare('SELECT pid, at, by, role, act, reason, old, nw FROM pay_hist WHERE plan=? ORDER BY at').bind(plan).all()).results || []).map(h => Object.assign({}, h, { old: parse(h.old, null), nw: parse(h.nw, null) }));
}
