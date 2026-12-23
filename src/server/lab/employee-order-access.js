/* the work list of a plain lab employee: only his own open orders, without money */
function ownOrdersOnly(req, r) {
  try { if (req.action === 'labList' && r && r.ok && Array.isArray(r.items) && m40Plain(r.me)) { const id = r.me.id;
    r.items = r.items.filter(x => !['done', 'cancel'].includes(x.st) && ((r.me.nw && L15_NEW.includes(x.st)) || (x.steps || []).some(s => (s.st === 'pend' || s.st === 'acc') && (s.asg === id || s.acc_by === id)))).map(x => Object.assign({}, x, { data: m40Data(x.data), log: m40Log(x.log) })); r.m40 = 1; } }
  catch (e) { console.error('m40 list', e && e.message); if (req.action === 'labList' && r && m40Plain(r.me)) return { ok: false, error: 'فهرست کارها آماده نشد. دوباره تلاش کنید.' }; }
  return r;
}

/* ---------- m40 (owner, 2026-11-17): a plain lab employee (not supervisor, not reception, not the shared password) reaches only the orders that were
   referred to him: a step assigned to him, started by him or finished by him. He sees the sheet, files and steps of those orders without the customer
   account and money; lists, search, reports, definitions-editing, ledger and settings answer «دسترسی ندارید». Checked here, not only hidden in the page. ---------- */
const m40Plain = me => !!(me && me.id && me.id !== 'shared' && !me.sup && !me.recep);
const M40_NO = { ok: false, error: 'این بخش برای حساب شما باز نیست. فقط کارهایی که به شما ارجاع شده در دسترس است.', m40: 1 };
const M40_NOT = { ok: false, error: 'این کار به شما ارجاع نشده است.', m40: 1 };
/* lab15 #2: a new work (not started) is open to a person with «پذیرش کار تازه» */
const L15_NEW = ['new', 'recv', 'redo'];
async function l15New(db, me, lid) { if (!me || !me.nw || !lid) return false; const l = await db.prepare('SELECT st FROM labs WHERE id=?').bind(String(lid)).first(); return !!(l && L15_NEW.includes(l.st)); }
async function m40Mine(db, me, lid) { if (!lid) return false; if (await l15New(db, me, lid)) return true;
  return !!(await db.prepare('SELECT 1 AS y FROM lab_step WHERE lab=? AND (asg=? OR acc_by=? OR done_by=?) LIMIT 1').bind(String(lid), me.id, me.id, me.id).first()); }
function m40Data(d) { if (!d || typeof d !== 'object') return d; const o = {}; for (const k of Object.keys(d)) if (!/^(acct|acctName|pay|price|cost|inv|fac|plist|disc)/.test(k)) o[k] = d[k]; return o; }
const m40Log = L => (Array.isArray(L) ? L : []).filter(e => !/تومان|مبلغ|قیمت|فاکتور|صورت.?حساب|تعرفه/.test(JSON.stringify(e)));
async function m40Me(db, req) { if (!req || req._role !== 'lab') return null; const me = await l2Me(db, req); return m40Plain(me) ? me : null; }
/* steps: only on my orders; referring others stays with reception */

/* the rest of the lab operations */
const M40_OPS = { perf: 1, seen: 1 };

/* definitions: names only (needed for department names and choosing the next person) — checked in labDefs */
/* starting, creating, searching patients, changing the order state, returns from the clinic: not for a plain employee when called directly
   (req._m40in marks a call made from inside an allowed step operation; the dispatcher removes that mark from every incoming request) */
