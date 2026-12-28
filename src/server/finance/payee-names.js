/* one person, one payee: a doctor's name written in two ways («ئ» or «ی», a half space …) is the same person in accounting */
/* Owner, 2026-12-28. personNameKey compares the names of people only. normalizeName (voucher-posting.js) stays as it is: the keys of recorded works, services and
   patients are made with it. Two payees with one key count as one: works, shares and reports go to the one that has the share table (the active one first); a row recorded for the other keeps
   its own id and is shown under the one name. */
const personNameKey = n => normalizeName(String(n || '').replace(/[\u064b-\u065f\u0670\u0640\u0621\u200b-\u200f\u2060\ufeff\u00a0]/g, '').replace(/[ئىي]/g, 'ی').replace(/[أإآٱ]/g, 'ا').replace(/ؤ/g, 'و').replace(/[ةۀ]/g, 'ه'));
/* the payees with the number of services each has a share of */
const preparePayeeList = (db, active) => db.prepare(`SELECT p.*, (SELECT COUNT(*) FROM fin_fee f WHERE f.payee=p.id AND f.amount>0) shares FROM fin_payee p${active ? ' WHERE p.active=1' : ''} ORDER BY p.rowid`);
/* rows (preparePayeeList) → Map: the id of each payee → the row that stands for the person */
function listSamePersonPayees(rows) { const G = new Map(), M = new Map(), better = (a, b) => (Number(b.active) !== 0) - (Number(a.active) !== 0) || (Number(b.shares) || 0) - (Number(a.shares) || 0);
  rows.forEach(p => { const k = p.kind === 'clinic' ? '' : personNameKey(p.name); if (!k) { M.set(p.id, p); return; } if (!G.has(k)) G.set(k, []); G.get(k).push(p); });
  G.forEach(L => { const one = L.slice().sort(better)[0]; L.forEach(p => M.set(p.id, one)); }); return M; }
/* rows → name → the payee or null: the exact name, then the same person in another spelling, then a part of the name. workName: the spelling the works of this name are keyed by
   (the payee that has just this spelling, also when it is not the one that stands for the person), so a recorded work keeps its key */
const UNNAMED_CLINIC_DOCTOR = 'پزشک کلینیک'; /* not a person: a work recorded for it is the clinic's, also when a doctor row has that name (from the settings list) */
function buildPayeeFinder(rows) { const ONE = listSamePersonPayees(rows), L = rows.map(p => ({ p, n: normalizeName(p.name), k: personNameKey(p.name) })), clinic = rows.find(p => p.kind === 'clinic') || null;
  const part = (key, f) => key.length > 3 ? L.find(x => x[f].includes(key) || key.includes(x[f])) : null;
  return name => { const n = normalizeName(name), k = personNameKey(name); if (!n) return null; if (clinic && k === personNameKey(UNNAMED_CLINIC_DOCTOR)) return clinic;
    const x = L.find(z => z.n === n) || (k && L.find(z => z.k === k)) || part(n, 'n') || (k && part(k, 'k')); if (!x) return null;
    const one = ONE.get(x.p.id); return one === x.p ? one : Object.assign({}, one, { workName: x.p.name }); }; }
/* the name a payee's works are keyed by; the same doctor in the same spelling (another spelling keeps its own work key) */
const payeeWorkName = p => (p && (p.workName || p.name)) || '';
const isSameWorkDoctor = (a, b) => a.id === b.id && payeeWorkName(a) === payeeWorkName(b);
/* shares: { 'service|payee': amount } — a spelling without its own amount has the amount of the person (rows: preparePayeeList) */
function fillSamePersonShares(shares, rows) { const ONE = listSamePersonPayees(rows), G = new Map(); rows.forEach(p => { const o = ONE.get(p.id); if (!G.has(o)) G.set(o, []); G.get(o).push(p.id); });
  const twins = [...G].filter(([, L]) => L.length > 1); if (!twins.length) return shares; const services = new Set(Object.keys(shares).map(k => k.slice(0, k.lastIndexOf('|'))));
  twins.forEach(([one, L]) => services.forEach(svc => { const k = [one.id, ...L].map(id => svc + '|' + id).find(x => Number(shares[x]) > 0); if (k) L.forEach(id => { if (!(Number(shares[svc + '|' + id]) > 0)) shares[svc + '|' + id] = shares[k]; }); })); return shares; }
/* the catalog for the forms: one = the id of the payee that stands for the person, on every other spelling of him (the forms do not offer it); feesSame = the shares such a row has
   from the person (the settings keep showing the table as it is typed: fees) */
function addSamePersonToCatalog(c) { const ONE = listSamePersonPayees(c.payeeRows), own = Object.fromEntries(c.fees.map(f => [f.svc + '|' + f.payee, Number(f.amount) || 0])), all = fillSamePersonShares(Object.assign({}, own), c.payeeRows);
  c.payees.forEach(p => { const o = ONE.get(p.id); if (o && o.id !== p.id) p.one = o.id; }); c.feesSame = Object.keys(all).filter(k => all[k] !== own[k]).map(k => { const i = k.lastIndexOf('|'); return { svc: k.slice(0, i), payee: k.slice(i + 1), amount: all[k] }; });
  delete c.payeeRows; return c; }
/* what a person records for another spelling goes to the payee of the person; a spelling the stored invoice L0 already has stays on it */
async function useOnePayeePerPerson(db, lines, L0) { const ONE = listSamePersonPayees((await preparePayeeList(db).all()).results), had = new Set((L0 || []).filter(Boolean).flatMap(l => [l.payee, l.sp, l.init]));
  return lines.map(l => { if (!l || typeof l !== 'object') return l; const z = Object.assign({}, l); ['payee', 'sp', 'init'].forEach(k => { const o = z[k] && !had.has(z[k]) ? ONE.get(z[k]) : null; if (o) z[k] = o.id; }); return z; }); }
/* the reports show a person once, whichever spelling was recorded: id, name, ids (every id of the person), lines (the lines of an invoice with the one payee and name) */
async function loadPayeePeople(db) { const rows = (await preparePayeeList(db).all()).results, ALL = listSamePersonPayees(rows), M = new Map(), N = new Map();
  const twice = new Set([...ALL].filter(([id, p]) => p.id !== id).map(([, p]) => p)); ALL.forEach((p, id) => { if (twice.has(p)) { M.set(id, p); N.set(personNameKey(p.name), p.name); } });
  const id = x => (M.get(x) || { id: x }).id, name = n => (N.size && N.get(personNameKey(n))) || n;
  return { id, name, ids: x => M.has(x) ? [...M].filter(([, p]) => p === M.get(x)).map(([k]) => k) : [x],
    lines: L => !M.size ? L : (L || []).map(l => { if (!l) return l; const z = Object.assign({}, l); [['payee', 'pname'], ['sp', 'spn'], ['init', 'initName']].forEach(([k, n]) => { const p = M.get(l[k]); if (p) { z[k] = p.id; z[n] = p.name; } }); return z; }) }; }
