const LAB_ORDER_STATUSES = ['new', 'recv', 'making', 'ready', 'redo', 'done', 'cancel'];

/* ---------- lab5 (owner, 2026-10-30): Hani sections in the lab cartable — definitions (accounts, boxes, staff, price lists), order lists + edit,
   «دفتر معین فاکتورها», comprehensive reports, general settings, file management (+ count-change notices) ---------- */
const LAB_OFFICE_SEED = {"acc":[],"pl":[],"box":["1","2","3","4","5","6","7","8","9","10","11","12","13","14","15","16","17","18","19","20","21","22","23","24","25","26","27","28","29","30","31","32","33","34","35","36","37","38","39","40","41","42","43","44","45","46","47","48","49","50"]};
const DEFAULT_LAB_SETTINGS = { lab_name: 'لابراتوار تخصصی حانی', phone1: '', phone2: '', address: '', national_id: '', economic_code: '', work_start: '08:00', work_end: '17:00', currency: 'ریال', vat: 0, auto_invoice: 1, color_required: 0, box_required: 0, def_acct: '', invoice_for: 'acct', bank: '' };
let LAB_OFFICE_READY = false;
async function initLabOfficeTables(db) {
  if (LAB_OFFICE_READY) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS lab_acct (id TEXT PRIMARY KEY, name TEXT, kind TEXT, clinic TEXT, phone TEXT, code TEXT, plist INTEGER, note TEXT, active INTEGER, created TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS lab_plist (id INTEGER PRIMARY KEY, name TEXT, cur TEXT, items TEXT, active INTEGER, upd TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS lab_box (no TEXT PRIMARY KEY, note TEXT, active INTEGER, sort INTEGER)'),
    db.prepare('CREATE TABLE IF NOT EXISTS lab_inv (id TEXT PRIMARY KEY, no INTEGER, lab TEXT, acct TEXT, at TEXT, day TEXT, lines TEXT, sum INTEGER, disc INTEGER, vat INTEGER, total INTEGER, st TEXT, note TEXT, by TEXT, upd TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS lab_pay (id TEXT PRIMARY KEY, acct TEXT, day TEXT, amount INTEGER, method TEXT, note TEXT, by TEXT, created TEXT, del INTEGER DEFAULT 0)'),
    db.prepare('CREATE INDEX IF NOT EXISTS lab_inv_acct ON lab_inv (acct, day)'), db.prepare('CREATE INDEX IF NOT EXISTS lab_inv_lab ON lab_inv (lab)'), db.prepare('CREATE INDEX IF NOT EXISTS lab_pay_acct ON lab_pay (acct, day)')]);
  if (!(await kvGet(db, 'l5seed'))) {
    const now = nowIso(), ops = [];
    for (const l of LAB_OFFICE_SEED.pl) ops.push(db.prepare('INSERT OR IGNORE INTO lab_plist (id,name,cur,items,active,upd) VALUES (?,?,?,?,1,?)').bind(l.id, l.n, l.cur || 'ریال', JSON.stringify(l.it.map((i, k) => ({ n: i.n, v: i.v || '', u: i.u, p: i.p, b: i.b || 0, w: i.w || [], s: k }))), now));
    for (const a of LAB_OFFICE_SEED.acc) ops.push(db.prepare('INSERT OR IGNORE INTO lab_acct (id,name,kind,clinic,phone,code,plist,note,active,created) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(a.id, a.n, /کلینیک|دانشگاه|خانه کارگر|لابراتوار/.test(a.n) ? 'clinic' : 'doctor', a.cl || '', a.ph || '', a.c || '', a.pl || null, 'از هانی', a.a ? 1 : 0, now));
    LAB_OFFICE_SEED.box.forEach((n, i) => ops.push(db.prepare('INSERT OR IGNORE INTO lab_box (no,note,active,sort) VALUES (?,?,1,?)').bind(String(n), '', i)));
    ops.push(kvSet(db, 'l5seed', now));
    for (let i = 0; i < ops.length; i += 80) await db.batch(ops.slice(i, i + 80));
  }
  LAB_OFFICE_READY = true;
}
async function getLabSettings(db) { return Object.assign({}, DEFAULT_LAB_SETTINGS, parseJsonOr(await kvGet(db, 'l5set'), {}) || {}); }
const parseRoundedNumber = v => Math.max(0, Math.round(Number(String(v ?? '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[,،٬\s]/g, '')) || 0));
const toTehranDate = iso => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)); } catch (e) { return String(iso || '').slice(0, 10); } };
const LAB_ORDER_STATUS_LABELS = { new: 'سفارش تازه', recv: 'دریافت‌شده', making: 'در حال ساخت', ready: 'ارسال‌شده به کلینیک', redo: 'برگشت برای اصلاح', done: 'تحویل‌شده', cancel: 'لغو' };

let LAB_LEDGER_READY = false;
async function initLabLedgerTables(db) {
  if (LAB_LEDGER_READY) return; await initLabWorkflowTables(db); await initLabOfficeTables(db);
  for (const [t, c] of [['lab_step', 'part TEXT'], ['lab_step', 'dc INTEGER'], ['lab_inv', 'part TEXT'], ['lab_inv', 'fac TEXT'], ['lab_inv', 'mat INTEGER'], ['lab_inv', 'matinfo TEXT'], ['lab_inv', 'dpct REAL'], ['lab_inv', 'kind TEXT'], ['lab_pay', 'type TEXT'], ['lab_pay', 'chq TEXT'], ['lab_pay', 'chqday TEXT'], ['lab_pay', 'fac TEXT']]) { try { await db.prepare(`ALTER TABLE ${t} ADD COLUMN ${c}`).run(); } catch (e) { } }
  await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS lab_fac (id TEXT PRIMARY KEY, no INTEGER, acct TEXT, title TEXT, day TEXT, at TEXT, sum INTEGER, disc INTEGER, total INTEGER, st TEXT, note TEXT, by TEXT, del INTEGER DEFAULT 0)'),
    db.prepare('CREATE INDEX IF NOT EXISTS lab_inv_fac ON lab_inv (fac)'), db.prepare('CREATE INDEX IF NOT EXISTS lab_fac_acct ON lab_fac (acct)')]);
  LAB_LEDGER_READY = true;
}

/* ---- m26 (owner, 2026-11-13): lab definitions like the lab's own site (Hani): (1) department: «الزام ارسال برای تست» (the step cannot be completed before a «ارسال جهت تست» in its own turn) and a description; (2) account: more numbers, e-mail, region and address (lab_acct.ext, JSON); (3) boxes: delete several empty boxes at once ---- */

const LAB_ACCOUNT_EXTRA_FIELDS = [['tel', 20, 1], ['m2', 20, 1], ['m3', 20, 1], ['m4', 20, 1], ['t2', 20, 1], ['t3', 20, 1], ['t4', 20, 1], ['email', 80, 0], ['region', 40, 0], ['prov', 40, 0], ['city', 40, 0], ['addr', 300, 0]];
const toEnglishDigitsForLab = v => String(v ?? '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
