/* the work list of a plain lab employee: only his own open orders, without money */
function keepOwnLabOrders(req, r) {
  try { if (req.action === 'labList' && r && r.ok && Array.isArray(r.items) && isPlainLabEmployee(r.me)) { const id = r.me.id;
    r.items = r.items.filter(x => !['done', 'cancel'].includes(x.st) && ((r.me.nw && UNSTARTED_LAB_STATUSES.includes(x.st)) || (x.steps || []).some(s => (s.st === 'pend' || s.st === 'acc') && (s.asg === id || s.acc_by === id)))).map(x => Object.assign({}, x, { data: hideLabMoneyFields(x.data), log: hideMoneyLogEntries(x.log) })); r.m40 = 1; } }
  catch (e) { console.error('m40 list', e && e.message); if (req.action === 'labList' && r && isPlainLabEmployee(r.me)) return { ok: false, error: 'فهرست کارها آماده نشد. دوباره تلاش کنید.' }; }
  return r;
}

/* ---------- m40 (owner, 2026-11-17): a plain lab employee (not supervisor, not reception, not the shared password) reaches only the orders that were
   referred to him: a step assigned to him, started by him or finished by him. He sees the sheet, files and steps of those orders without the customer
   account and money; lists, search, reports, definitions-editing, ledger and settings answer «دسترسی ندارید». Checked here, not only hidden in the page. ---------- */
const isPlainLabEmployee = me => !!(me && me.id && me.id !== 'shared' && !me.sup && !me.recep);
const LAB_SECTION_DENIED = { ok: false, error: 'این بخش برای حساب شما باز نیست. فقط کارهایی که به شما ارجاع شده در دسترس است.', m40: 1 };
const LAB_ORDER_NOT_REFERRED = { ok: false, error: 'این کار به شما ارجاع نشده است.', m40: 1 };
/* lab15 #2: a new work (not started) is open to a person with «پذیرش کار تازه» */
const UNSTARTED_LAB_STATUSES = ['new', 'recv', 'redo'];
async function canAcceptNewLabOrder(db, me, lid) { if (!me || !me.nw || !lid) return false; const l = await db.prepare('SELECT st FROM labs WHERE id=?').bind(String(lid)).first(); return !!(l && UNSTARTED_LAB_STATUSES.includes(l.st)); }
async function canAccessLabOrder(db, me, lid) { if (!lid) return false; if (await canAcceptNewLabOrder(db, me, lid)) return true;
  return !!(await db.prepare('SELECT 1 AS y FROM lab_step WHERE lab=? AND (asg=? OR acc_by=? OR done_by=?) LIMIT 1').bind(String(lid), me.id, me.id, me.id).first()); }
function hideLabMoneyFields(d) { if (!d || typeof d !== 'object') return d; const o = {}; for (const k of Object.keys(d)) if (!/^(acct|acctName|pay|price|cost|inv|fac|plist|disc)/.test(k)) o[k] = d[k]; return o; }
const hideMoneyLogEntries = L => (Array.isArray(L) ? L : []).filter(e => !/تومان|مبلغ|قیمت|فاکتور|صورت.?حساب|تعرفه/.test(JSON.stringify(e)));
async function getPlainLabEmployee(db, req) { if (!req || req._role !== 'lab') return null; const me = await getLabActor(db, req); return isPlainLabEmployee(me) ? me : null; }
/* steps: only on my orders; referring others stays with reception */

/* the rest of the lab operations */
const LAB_EMPLOYEE_OPS = { perf: 1, seen: 1 };

/* definitions: names only (needed for department names and choosing the next person) — checked in runLabDefinitionsOp */
/* starting, creating, searching patients, changing the order state, returns from the clinic: not for a plain employee when called directly
   (req._m40in marks a call made from inside an allowed step operation; the dispatcher removes that mark from every incoming request) */
