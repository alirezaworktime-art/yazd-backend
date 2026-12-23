/* who bills each recorded unit: the lines of a person's form or the automatic invoice */
/* audit2 money W10: hand out the units of ONE work. U: {n: ledger row} (n >= 1 are units; h = who bills it now), H: the holders in order [{h, d (units
   wanted), keep (a person's form line / free mark: keeps its own units first)}]. Returns {A: {h: [n…] ascending}, drop: [n…] (units nobody takes)}.
   W14 (a unit follows its tooth): a holder may name units it takes from the free ones first (pre) and how many NEW units it takes before any other
   free unit (fresh) — the cover of a tooth whose recorded unit a person's form still holds; nx0: the first new number allowed (never the number of a
   ledger row this rebuild deletes) */
/* audit2 money W20: units in number order, those rank 0 first (a line that keeps fewer units than it held keeps the units on a tooth its work still does).
   audit2 money W23 (owner policy P1' «فقط دندان خودش»): which unit a holder keeps or takes never depends on the ledger number (a unit that moved gets a
   new number, so the number tells the save history) — the units on a tooth the work still does first, then by their recorded data: the lowest recorded
   amount, then the lowest share (a form holds the work's earliest-priced units, the automatic invoice the later ones — W10), then the tooth (tt); the
   number only between units equal in all of these. A work without teeth keeps the number order (its units never move: the number is the order they
   were recorded in, so a shrink stays LIFO) */
/* audit2 money W27 (verifier round 26): a line that gave its unit to the identity cover (assignWorkUnits: the cover's units are reserved first) bills another
   unit of its work instead — that replacement notes the line and the unit it stands in for (pf.lx {h, n, a, f}). The line still OWNS its unit: it keeps
   it in the placement (a held unit never moves) and takes it back when the cover ends, so which unit a line holds never depends on whether the cover
   arose and ended between its saves (one save == several saves). groupReplacedUnitsByHolder: per holder, the units its replacements stand in for; isUnitOwnedByHolder: a unit the holder
   owns (its own h and not a replacement, or a unit a replacement of it stands in for) */
const groupReplacedUnitsByHolder = U => { const B = {}; Object.keys(U || {}).forEach(n => { const u = U[n], x = getReplacedUnit(u); if (x && String(u.h || '') === x.h && U[x.n] && Number(x.n) !== Number(n)) (B[x.h] = B[x.h] || new Set()).add(Number(x.n)); }); return B; };
const isUnitOwnedByHolder = (U, B, n, h) => { const u = U[n] || {}, x = getReplacedUnit(u); return (String(u.h || '') === h && !(x && x.h === h && U[x.n] && Number(x.n) !== Number(n))) || !!(B[h] && B[h].has(Number(n))); };
const sortUnitsForHolding = (U, N, cur) => N.slice().sort((a, b) => { const x = (U || {})[a] || {}, y = (U || {})[b] || {}, r = cur ? (cur.includes(x.tt) ? 0 : 1) - (cur.includes(y.tt) ? 0 : 1) : 0;
  if (r) return r; if (!x.tt || !y.tt) return a - b; const d = (Number(x.amt) || 0) - (Number(y.amt) || 0) || (Number(x.fee) || 0) - (Number(y.fee) || 0); if (d) return d;
  const p = String(x.tt || ''), q = String(y.tt || ''); return p < q ? -1 : p > q ? 1 : a - b; });
function assignWorkUnits(U, H, nx0, cur) { const N = sortUnitsForHolding(U, Object.keys(U || {}).map(Number).filter(n => n >= 1), cur), A = {}, used = new Set();
  /* audit2 money W27 (verifier round 26, P3 by the order of a new form vs the identity cover): the cover's units (pre) are reserved even from a line that
     holds one — a line of the covering work that took the covered tooth's unit BEFORE the cover arose gives it up and takes a free unit (or a new one), so
     which unit a line bills depends only on the final state, never on whether the line was saved before or after the cover */
  const RS = new Set([].concat(...H.map(x => x.pre || []))), B = groupReplacedUnitsByHolder(U);
  const own = (x, h) => { if (!x.keep || !h) return; for (const n of N) { if (A[x.h].length >= x.d) break; if (!used.has(n) && !RS.has(n) && isUnitOwnedByHolder(U, B, n, h)) { A[x.h].push(n); used.add(n); } } };
  H.forEach(x => { A[x.h] = A[x.h] || []; own(x, x.h); }); H.forEach(x => own(x, x.f)); /* W11: a line keeps ITS units; a row written before W11 (h = the form) goes to the form's lines after */
  const pool = N.filter(n => !used.has(n)); let nx = Math.max(Object.keys(U || {}).map(Number).reduce((m, n) => Math.max(m, n), 0) + 1, Number(nx0) || 0);
  /* audit2 money W26 (verifier round 25, defect 1): the units a holder names (pre — the cover's units of the teeth a held unit stands for) and its NEW
     units for such teeth (fresh) are reserved for it BEFORE any holder takes a free unit — a new form line never takes a covered tooth's unit (it would
     move the cover onto another done tooth that then nobody bills); which unit is covered depends only on the teeth and the held units, never on the
     order of the holders or on the lowest recorded amount */
  H.forEach(x => { (x.pre || []).forEach(n => { const i = pool.indexOf(n); if (A[x.h].length < x.d && i >= 0) { A[x.h].push(n); pool.splice(i, 1); } });
    for (let f = Number(x.fresh) || 0; f > 0 && A[x.h].length < x.d; f--) A[x.h].push(nx++); });
  H.forEach(x => { while (A[x.h].length < x.d && pool.length) A[x.h].push(pool.shift()); });
  H.forEach(x => { while (A[x.h].length < x.d) A[x.h].push(nx++); A[x.h].sort((a, b) => a - b); });
  return { A, drop: pool }; }
/* audit2 money W26: the cover holder («c») of one work — d units, the units of U on the teeth ct a held unit of the same person stands for (pre) and a
   NEW unit for each such tooth without one (fresh). One rule for rebuildAutoInvoice and saveInvoice (priceFormLinesFromWorkUnits) */
const buildCoverHolder = (U, ct, d) => { ct = ct || []; const cn = Object.keys(U || {}).map(Number).filter(n => n >= 1).sort((x, y) => x - y).filter(n => ct.includes(U[n].tt));
  return { h: 'c', d: Number(d) || 0, pre: cn, fresh: ct.filter(t => !cn.some(n => U[n].tt === t)).length }; };
/* the holders of every work over the persons' forms in their order ([{h: form id, lines, fr}]): first every form's linked lines — W11: each LINE is its
   own holder (form id + «#» + the line's key wkl, see assignInvoiceLineKeys), then every form's free marks — {wk: [{h, f (the form), d, keep: 1}]}; rebuildAutoInvoice adds the
   cover («c») and the automatic invoice («a») after them */
const getInvoiceLineKey = (z, i) => z && z.wkl ? String(z.wkl) : '@' + i, getLineHolderId = (h, z, i) => String(h) + '#' + getInvoiceLineKey(z, i);
function collectFormUnitHolders(F) { const L = {}, R = {};
  F.forEach(v => { const d = {}, f = {};
    (Array.isArray(v.lines) ? v.lines : []).forEach((z, i) => { if (!(z && z.wk && z.svc && parseQuantity(z.qty) > 0)) return; const h = getLineHolderId(v.h, z, i), x = d[h] || (d[h] = { k: String(z.wk), h, f: String(v.h), d: 0, keep: 1 }); x.d += Math.round(parseQuantity(z.qty)); });
    (Array.isArray(v.fr) ? v.fr : []).forEach(z => { if (z && z.wk && parseQuantity(z.qty) > 0) f[z.wk] = (f[z.wk] || 0) + Math.round(parseQuantity(z.qty)); });
    Object.values(d).forEach(x => { (L[x.k] = L[x.k] || []).push(x); delete x.k; }); Object.keys(f).forEach(k => (R[k] = R[k] || []).push({ h: 'f:' + v.h, d: f[k], keep: 1 })); });
  const O = {}; new Set(Object.keys(L).concat(Object.keys(R))).forEach(k => { O[String(k)] = (L[k] || []).concat(R[k] || []); }); return O; }
/* the units of each linked line of one form (the form's units of a work in number order, its lines of that work in turn): [[n…] per line, or null] */
function listUnitsPerInvoiceLine(lines, AS, h) { const o = {}; return (Array.isArray(lines) ? lines : []).map((z, i) => { if (!z || !z.wk || !z.svc || !(parseQuantity(z.qty) > 0) || !AS[z.wk]) return null;
  const k = z.wk, hl = getLineHolderId(h, z, i), q = Math.round(parseQuantity(z.qty)), s = o[k + '|' + hl] || 0; o[k + '|' + hl] = s + q; return ((AS[k].A || {})[hl] || []).slice(s, s + q); }); }
/* audit2 money W11 (verifier X1 / L / L2 / LF: «lowest own units in line order» moved a kept line onto the unit of a removed one). Every linked line of
   a person's form has its own key (wkl, stored in the line), so the ledger names the LINE that bills each unit (wk_unit.h = form id + «#» + wkl).
   The page echoes the key back; a re-save without it (an older page, another client) is matched to its stored line by the work AND the stored amount
   (same service, payee, quantity), else by its stored unit price (only the quantity changed), else by the work and the amount — never by line order.
   A line that matches no stored line is a new line (a new key); a stored line nothing matches is removed (its units are free again). */
function assignInvoiceLineKeys(lines, oL) { const L = (Array.isArray(lines) ? lines : []).filter(l => l && typeof l === 'object'), nil = v => v === undefined || v === null || v === '', used = new Set();
  const O = (Array.isArray(oL) ? oL : []).map((z, i) => ({ z, i })).filter(o => o.z && o.z.wk && o.z.svc && o.z.wkl), lk = L.filter(l => l.wk && l.svc);
  L.forEach(l => { const s = typeof l.wkl === 'string' ? l.wkl : ''; delete l.wkl; if (!s || !l.wk || !l.svc) return; const o = O.find(o => !used.has(o.i) && o.z.wkl === s && o.z.wk === l.wk); if (o) { used.add(o.i); l.wkl = s; } });
  [(l, z) => z.svc === l.svc && z.payee === l.payee && !nil(l.amtFix) && Number(l.amtFix) === Number(z.amt) && parseQuantity(l.qty) === Number(z.qty),
    (l, z) => z.svc === l.svc && z.payee === l.payee && nil(l.amtFix) && !nil(l.price) && Number(l.price) === Number(z.price),
    (l, z) => !nil(l.amtFix) && Number(l.amtFix) === Number(z.amt)].forEach(t => lk.forEach(l => { if (l.wkl) return; const o = O.find(o => !used.has(o.i) && o.z.wk === l.wk && t(l, o.z)); if (o) { used.add(o.i); l.wkl = o.z.wkl; } }));
  const ks = new Set(O.map(o => o.z.wkl)); lk.forEach(l => { if (l.wkl) return; let k; do k = 'l' + uuid().replace(/-/g, '').slice(0, 9); while (ks.has(k)); ks.add(k); l.wkl = k; }); }
