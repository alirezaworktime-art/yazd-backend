/* ---- invoices (visit bills) ---- */
/* fa1 N: the prosthesis-log rows a paper file's form writes (entry / edit: «the next stage is X», not work done that day) — never invoice lines */
const A6_LOGN = /^(ورود از پرونده‌ی کاغذی|ویرایش پرونده‌ی کاغذی|پرونده‌ی کاغذی؛)/;
/* audit2: a note-only «سایر» prosthesis session and a partial crown delivery (m61DelivPart) are logged at the current stage but are never a billable step */
const A2_NOBILL = /^(جلسه‌ی پروتز: سایر|تحویل روکش دندان )/;
/* audit2 M1 review: the first day of the new rules (kv «m1from», set once). Days before it keep the old rules (a person's form stops the automatic
   invoice; prosthesis log rows bill as before), so a rebuild never changes a day recorded under the old code.
   audit2 money W3: it is the day AFTER this release first ran — on the release day itself forms and automatic invoices were already saved under the old
   code (no work links), so that whole day stays under the old rules (a link-less form of that day is never read as «holds nothing»). */
async function m1From(db) {
  const nx = addDays(1, tehranDay()); try { let v = await kvGet(db, 'm1from'); if (!isDay(v)) { await db.prepare('INSERT OR IGNORE INTO kv (k,v,t) VALUES (?,?,?)').bind('m1from', nx, Date.now()).run(); v = await kvGet(db, 'm1from'); } return isDay(v) ? v : nx; } catch (e) { return nx; }
}
/* audit2 M1 review: fin_inv.cov — on a person's form that replaced an automatic invoice, the automatic lines the person reviewed ({svc,id,qty}); additive, idempotent */
let M1_INIT = false;
async function m1Init(db) { if (M1_INIT) return; await finInit(db); try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN cov TEXT').run(); } catch (e) { }
  /* audit2 money R2: m1a — on an automatic invoice that xlAuto reduced or voided because of a person's form, the invoice as it was recorded before
     ({by:[the person's invoice ids], xv: voided by xlAuto, lines, discC, discD, parts, note, pfile}); on a person's form that replaced the automatic invoice
     in place, that invoice ({self:1, ...}). Voiding the person's form restores it from here (finInvVoid). gdT — the consultant's global discount (pk1) the
     invoice holds, written by pk1 and carried by a person's save; additive, idempotent */
  try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN m1a TEXT').run(); } catch (e) { }
  try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN gdT INTEGER').run(); } catch (e) { }
  /* audit2 money R6 (A): rt — on a person's in-place form (cov), the identities (tooth / day work) of its lines that were no current work of the day when
     the line was saved and are no cover row of the form (a corrected tooth number typed over a cover row); see finInvSave / xlAuto; additive, idempotent */
  try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN rt TEXT').run(); } catch (e) { }
  /* audit2 money W1 (work link, owner): fr — on a person's form, the works the person removed on purpose as free ([{wk, qty, wkn}]); wkw — the lasting
     warnings xlAuto writes on a person's form (a linked work that is gone, or more units held than were done); additive, idempotent */
  try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN fr TEXT').run(); } catch (e) { }
  try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN wkw TEXT').run(); } catch (e) { }
  /* td2 #8: cd — the 5% cash discount an automatic invoice holds inside its clinic discount ({a: amount, b: the surgery amount it was taken of, p: %});
     written by finInvSave's td2 part, carried by a person's save; additive, idempotent */
  try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN cd TEXT').run(); } catch (e) { }
  /* sid — the sendId of the form that saved the invoice last (the same form sent again is no other person's change); additive, idempotent */
  try { await db.prepare('ALTER TABLE fin_inv ADD COLUMN sid TEXT').run(); } catch (e) { }
  await wkuInit(db); /* audit2 money W8: the per-unit price ledger (backup / import / bkInit) */
  M1_INIT = true; }
/* audit2 money W8 (fa1-d; owner: a recorded amount never changes by itself). wk_unit — the per-unit frozen price ledger of the works of a day >= m1from:
   one row per unit of a work (plan, day, wk = the work link, n = 1, 2, … in the order the units were added), written by the server only (xlAuto), the
   first time that unit is billed (on the automatic invoice, or a person's form line holding a unit nothing recorded yet): its service (svc, wkc), payee
   (payee, wkp as recorded in the session), amount (amt), doctor / assistant share (fee, fee0) and the init / label of its line. Every later rebuild of
   the automatic invoice (a unit added, removed, back from a person's form, a void restore, a form saved again) bills each unit with exactly its recorded
   amount and share; only a unit the ledger does not have is priced with today's tariff and share. A work that shrinks loses its LAST units first (LIFO:
   the rows above the new quantity are deleted), so the units left keep their own amounts — nothing is ever averaged. A person's form holds the FIRST
   units of a work, the automatic invoice the rest. The table has an id (plan|day|wk|n) and a plan column, so the backup, the import and a full delete /
   restore of a file (m33) carry it like every other table.
   audit2 money W10 (verifier: a positional ledger double-billed a recorded price when an EARLIER form gave its unit back): each unit also records
   WHO bills it (h: a person's form id for its lines, «f:» + form id for its free marks, «c» a unit covered by a sibling work, «a» the automatic
   invoice). wkuAssign hands the units out on every rebuild — each live form keeps its own units first (its lowest numbers; a form that holds fewer
   gives back its highest ones), then the forms in their order (no), their free marks, the cover and the automatic invoice take the units nobody
   keeps (lowest number first), and only then are new units (today's tariff) numbered; units nobody takes any more go (the highest numbers: LIFO).
   So a unit given back by a form returns to the automatic invoice with ITS OWN recorded amount and share, and the forms still holding units keep
   theirs. A ledger row written before W10 (h empty) belongs to nobody, so the first hand-out is exactly the W9 order (forms the first units). */
let WKU_INIT = false;
async function wkuInit(db) { if (WKU_INIT) return;
  await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS wk_unit (id TEXT PRIMARY KEY, plan TEXT, day TEXT, wk TEXT, n INTEGER, svc TEXT, wkc TEXT, payee TEXT, wkp TEXT, init TEXT, wkn TEXT, why TEXT, fee0 INTEGER, amt INTEGER, fee INTEGER, src TEXT, at TEXT)'),
    db.prepare('CREATE INDEX IF NOT EXISTS wk_unit_pd ON wk_unit (plan, day)')]);
  try { await db.prepare('ALTER TABLE wk_unit ADD COLUMN h TEXT').run(); } catch (e) { } /* audit2 money W10: who bills the unit (additive, idempotent) */
  /* audit2 money W13: t — the teeth of the work when it was last billed (an assistant's extraction: a tooth that moves to another assistant takes its
     recorded unit with it); pf — a unit whose person was corrected: {o: the payee it was first recorded for, f: {payee: that person's share of this unit}} */
  try { await db.prepare('ALTER TABLE wk_unit ADD COLUMN t TEXT').run(); } catch (e) { }
  try { await db.prepare('ALTER TABLE wk_unit ADD COLUMN pf TEXT').run(); } catch (e) { }
  /* audit2 money W14: tt — the ONE tooth whose work created this unit (an assistant's extraction); the unit follows its tooth (xlAuto). W13's t (the
     work's whole tooth list) is no longer written; it is read once to seed tt on a row written before W14 */
  try { await db.prepare('ALTER TABLE wk_unit ADD COLUMN tt TEXT').run(); } catch (e) { }
  /* td4 review: sp — on a clinic-income line (td4 #8), the doctor whose share the unit's recorded fee is; a unit is never paid to another doctor at it */
  try { await db.prepare('ALTER TABLE wk_unit ADD COLUMN sp TEXT').run(); } catch (e) { }
  /* audit2 money (owner decision 2026-12-14, «مبلغ ثبت‌شده‌ی قبلی»): wk_rec — the record of a unit nobody bills any more (its tooth done by no work, its
     work gone from the day, or fewer units of it), kept so that when the tooth / unit is done again it comes back at its recorded amount and share, never
     at today's tariff. k: 'T:<work code>|<tooth>' (a per-tooth unit) or 'W:<work>' (any other unit); u: the unit as recorded (JSON). Used once, then deleted. */
  await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS wk_rec (id TEXT PRIMARY KEY, plan TEXT, day TEXT, k TEXT, u TEXT, at TEXT)'), db.prepare('CREATE INDEX IF NOT EXISTS wk_rec_pd ON wk_rec (plan, day)')]);
  WKU_INIT = true; }
/* audit2 money: the kept records of a plan's day: {k: [{id, u}] in id order} */
async function wkrGet(db, plan, day) { await wkuInit(db); const M = {};
  (await db.prepare('SELECT id, k, u FROM wk_rec WHERE plan=? AND day=? ORDER BY id').bind(String(plan), String(day)).all()).results.forEach(r => { const u = parse(r.u, null); if (u) (M[r.k] = M[r.k] || []).push({ id: r.id, u }); }); return M; }
const wkrKey = (k, u) => { const cd = wkCd(wkOrg(k, u)) || wkCd(k); return u && u.tt && cd ? 'T:' + cd + '|' + u.tt : 'W:' + k; };
const WKR_F = ['svc', 'wkc', 'payee', 'wkp', 'init', 'wkn', 'why', 'fee0', 'amt', 'fee', 'pf', 'tt'];
const wkrU = u => { const o = {}; WKR_F.forEach(f => { if (u && u[f] !== undefined && u[f] !== null) o[f] = u[f]; }); return o; };
/* audit2 money: a work done again with fewer units than it needs takes its kept records back first — the same in xlAuto and the preview (wkView).
   verifier round 1 (F2/F3): (a) a per-tooth work (TK) that does a tooth no unit of its code records takes that tooth's kept record ('T:'); (b) any other
   work takes, in order, its own kept records, then the units of a work of the same tooth / service that left the day in this rebuild and no form holds
   (a repeat corrected from one session to another the same day), then the kept records of that tooth / service from another session of the day — one
   tooth, one record, so a correction never re-prices it. sig: an implant's tooth ('t:UR6'), else the work code. onRow(k, n, rec) for a kept record used,
   onMove(j, n, k, n2) for a unit moved from a left work */
const wkSigT = k => { const m = /^t:([^@]+)@/.exec(String(k || '')); return m ? 't:' + m[1] : wkCd(k) || ''; };
function wkRestore(LG, PK, SQ, TK, nxt, onRow, HF, onMove) { if (!PK) return; TK = TK || {};
  const live1 = (cd, t) => Object.keys(LG).some(j => wkCd(j) === cd && Object.values(LG[j] || {}).some(u => Number(u.n) >= 1 && u.svc && String(u.tt || '') === String(t)));
  Object.keys(PK).filter(key => key.startsWith('T:')).sort().forEach(key => { const P = PK[key]; if (!P || !P.length) return; const i = key.lastIndexOf('|'), cd = key.slice(2, i), t = key.slice(i + 1);
    if (live1(cd, t)) return; const o = String((P[0].u || {}).wk || ''), C = Object.keys(SQ).filter(j => SQ[j] > 0 && wkCd(j) === cd && (TK[j] || []).includes(t)).sort(), k = C.includes(o) ? o : C[0]; if (!k) return;
    const e = P.shift(), n = nxt(k); LG[k] = LG[k] || {}; LG[k][n] = Object.assign(wkrU(e.u), { n, wk: k, tt: t, src: 'back' }); if (LG[k][0]) delete LG[k][0]; onRow(k, n, e); });
  const units = k => Object.keys(LG[k] || {}).map(Number).filter(n => n >= 1);
  Object.keys(SQ).sort().forEach(k => { if (!(SQ[k] > 0) || TK[k]) return; let need = SQ[k] - units(k).length; if (need <= 0) return; const g = wkSigT(k);
    const put = (u, src) => { const n = nxt(k); LG[k] = LG[k] || {}; LG[k][n] = Object.assign(wkrU(u), { n, wk: k, src }); if (LG[k][0]) delete LG[k][0]; need--; return n; };
    const own = PK['W:' + k] || []; while (need > 0 && own.length) { const e = own.shift(); onRow(k, put(e.u, 'back'), e); }
    if (!g) return;
    Object.keys(LG).sort().forEach(j => { if (need <= 0 || j === k || SQ[j] > 0 || TK[j] || wkSigT(j) !== g || (HF && HF[j] && HF[j].length)) return;
      units(j).sort((x, y) => x - y).forEach(n => { if (need <= 0) return; const u = LG[j][n]; delete LG[j][n]; const n2 = put(u, 'move'); if (onMove) onMove(j, n, k, n2); }); });
    Object.keys(PK).filter(key => key.startsWith('W:') && key !== 'W:' + k && wkSigT(key.slice(2)) === g).sort().forEach(key => { const P = PK[key]; while (need > 0 && P.length) { const e = P.shift(); onRow(k, put(e.u, 'back'), e); } }); }); }
/* the units of a plan's day: {wk: {n: unit}} */
async function wkuGet(db, plan, day) { await wkuInit(db); const M = {};
  (await db.prepare('SELECT * FROM wk_unit WHERE plan=? AND day=? ORDER BY wk, n').bind(String(plan), String(day)).all()).results.forEach(u => { (M[u.wk] = M[u.wk] || {})[Number(u.n)] = u; }); return M; }
const wkuPut = (db, plan, day, wk, n, u, src) => db.prepare('INSERT OR REPLACE INTO wk_unit (id,plan,day,wk,n,svc,wkc,payee,wkp,init,wkn,why,fee0,amt,fee,src,at,h,t,pf,tt,sp) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .bind(String(plan) + '|' + day + '|' + wk + '|' + n, String(plan), day, wk, n, String(u.svc || ''), String(u.wkc || ''), String(u.payee || ''), typeof u.wkp === 'string' ? u.wkp : null, String(u.init || ''), tcut(u.wkn || '', 200), tcut(u.why || '', 160), u.fee0 ? 1 : 0, Math.round(Number(u.amt) || 0), Math.round(Number(u.fee) || 0), src, nowIso(), u.h ? String(u.h) : null, u.t ? String(u.t) : null, u.pf ? String(u.pf) : null, u.tt ? String(u.tt) : null, u.sp ? String(u.sp) : null);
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
/* audit2 money W27 (verifier round 26): a line that gave its unit to the identity cover (wkuAssign: the cover's units are reserved first) bills another
   unit of its work instead — that replacement notes the line and the unit it stands in for (pf.lx {h, n, a, f}). The line still OWNS its unit: it keeps
   it in the placement (a held unit never moves) and takes it back when the cover ends, so which unit a line holds never depends on whether the cover
   arose and ended between its saves (one save == several saves). wkLxB: per holder, the units its replacements stand in for; wkOwn: a unit the holder
   owns (its own h and not a replacement, or a unit a replacement of it stands in for) */
const wkLxB = U => { const B = {}; Object.keys(U || {}).forEach(n => { const u = U[n], x = wkLx(u); if (x && String(u.h || '') === x.h && U[x.n] && Number(x.n) !== Number(n)) (B[x.h] = B[x.h] || new Set()).add(Number(x.n)); }); return B; };
const wkOwn = (U, B, n, h) => { const u = U[n] || {}, x = wkLx(u); return (String(u.h || '') === h && !(x && x.h === h && U[x.n] && Number(x.n) !== Number(n))) || !!(B[h] && B[h].has(Number(n))); };
const wkOrd = (U, N, cur) => N.slice().sort((a, b) => { const x = (U || {})[a] || {}, y = (U || {})[b] || {}, r = cur ? (cur.includes(x.tt) ? 0 : 1) - (cur.includes(y.tt) ? 0 : 1) : 0;
  if (r) return r; if (!x.tt || !y.tt) return a - b; const d = (Number(x.amt) || 0) - (Number(y.amt) || 0) || (Number(x.fee) || 0) - (Number(y.fee) || 0); if (d) return d;
  const p = String(x.tt || ''), q = String(y.tt || ''); return p < q ? -1 : p > q ? 1 : a - b; });
function wkuAssign(U, H, nx0, cur) { const N = wkOrd(U, Object.keys(U || {}).map(Number).filter(n => n >= 1), cur), A = {}, used = new Set();
  /* audit2 money W27 (verifier round 26, P3 by the order of a new form vs the identity cover): the cover's units (pre) are reserved even from a line that
     holds one — a line of the covering work that took the covered tooth's unit BEFORE the cover arose gives it up and takes a free unit (or a new one), so
     which unit a line bills depends only on the final state, never on whether the line was saved before or after the cover */
  const RS = new Set([].concat(...H.map(x => x.pre || []))), B = wkLxB(U);
  const own = (x, h) => { if (!x.keep || !h) return; for (const n of N) { if (A[x.h].length >= x.d) break; if (!used.has(n) && !RS.has(n) && wkOwn(U, B, n, h)) { A[x.h].push(n); used.add(n); } } };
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
   NEW unit for each such tooth without one (fresh). One rule for xlAuto and finInvSave (wkuForm) */
const wkCovH = (U, ct, d) => { ct = ct || []; const cn = Object.keys(U || {}).map(Number).filter(n => n >= 1).sort((x, y) => x - y).filter(n => ct.includes(U[n].tt));
  return { h: 'c', d: Number(d) || 0, pre: cn, fresh: ct.filter(t => !cn.some(n => U[n].tt === t)).length }; };
/* the holders of every work over the persons' forms in their order ([{h: form id, lines, fr}]): first every form's linked lines — W11: each LINE is its
   own holder (form id + «#» + the line's key wkl, see wklSet), then every form's free marks — {wk: [{h, f (the form), d, keep: 1}]}; xlAuto adds the
   cover («c») and the automatic invoice («a») after them */
const wklOf = (z, i) => z && z.wkl ? String(z.wkl) : '@' + i, wkuHL = (h, z, i) => String(h) + '#' + wklOf(z, i);
function wkuForms(F) { const L = {}, R = {};
  F.forEach(v => { const d = {}, f = {};
    (Array.isArray(v.lines) ? v.lines : []).forEach((z, i) => { if (!(z && z.wk && z.svc && wkQ(z.qty) > 0)) return; const h = wkuHL(v.h, z, i), x = d[h] || (d[h] = { k: String(z.wk), h, f: String(v.h), d: 0, keep: 1 }); x.d += Math.round(wkQ(z.qty)); });
    (Array.isArray(v.fr) ? v.fr : []).forEach(z => { if (z && z.wk && wkQ(z.qty) > 0) f[z.wk] = (f[z.wk] || 0) + Math.round(wkQ(z.qty)); });
    Object.values(d).forEach(x => { (L[x.k] = L[x.k] || []).push(x); delete x.k; }); Object.keys(f).forEach(k => (R[k] = R[k] || []).push({ h: 'f:' + v.h, d: f[k], keep: 1 })); });
  const O = {}; new Set(Object.keys(L).concat(Object.keys(R))).forEach(k => { O[String(k)] = (L[k] || []).concat(R[k] || []); }); return O; }
/* the units of each linked line of one form (the form's units of a work in number order, its lines of that work in turn): [[n…] per line, or null] */
function wkuLines(lines, AS, h) { const o = {}; return (Array.isArray(lines) ? lines : []).map((z, i) => { if (!z || !z.wk || !z.svc || !(wkQ(z.qty) > 0) || !AS[z.wk]) return null;
  const k = z.wk, hl = wkuHL(h, z, i), q = Math.round(wkQ(z.qty)), s = o[k + '|' + hl] || 0; o[k + '|' + hl] = s + q; return ((AS[k].A || {})[hl] || []).slice(s, s + q); }); }
/* audit2 money W11 (verifier X1 / L / L2 / LF: «lowest own units in line order» moved a kept line onto the unit of a removed one). Every linked line of
   a person's form has its own key (wkl, stored in the line), so the ledger names the LINE that bills each unit (wk_unit.h = form id + «#» + wkl).
   The page echoes the key back; a re-save without it (an older page, another client) is matched to its stored line by the work AND the stored amount
   (same service, payee, quantity), else by its stored unit price (only the quantity changed), else by the work and the amount — never by line order.
   A line that matches no stored line is a new line (a new key); a stored line nothing matches is removed (its units are free again). */
function wklSet(lines, oL) { const L = (Array.isArray(lines) ? lines : []).filter(l => l && typeof l === 'object'), nil = v => v === undefined || v === null || v === '', used = new Set();
  const O = (Array.isArray(oL) ? oL : []).map((z, i) => ({ z, i })).filter(o => o.z && o.z.wk && o.z.svc && o.z.wkl), lk = L.filter(l => l.wk && l.svc);
  L.forEach(l => { const s = typeof l.wkl === 'string' ? l.wkl : ''; delete l.wkl; if (!s || !l.wk || !l.svc) return; const o = O.find(o => !used.has(o.i) && o.z.wkl === s && o.z.wk === l.wk); if (o) { used.add(o.i); l.wkl = s; } });
  [(l, z) => z.svc === l.svc && z.payee === l.payee && !nil(l.amtFix) && Number(l.amtFix) === Number(z.amt) && wkQ(l.qty) === Number(z.qty),
    (l, z) => z.svc === l.svc && z.payee === l.payee && nil(l.amtFix) && !nil(l.price) && Number(l.price) === Number(z.price),
    (l, z) => !nil(l.amtFix) && Number(l.amtFix) === Number(z.amt)].forEach(t => lk.forEach(l => { if (l.wkl) return; const o = O.find(o => !used.has(o.i) && o.z.wk === l.wk && t(l, o.z)); if (o) { used.add(o.i); l.wkl = o.z.wkl; } }));
  const ks = new Set(O.map(o => o.z.wkl)); lk.forEach(l => { if (l.wkl) return; let k; do k = 'l' + uuid().replace(/-/g, '').slice(0, 9); while (ks.has(k)); ks.add(k); l.wkl = k; }); }
/* audit2 money W17 (verifier round 16, D1): what ONE recorded unit u bills on a person's form line l of work w (w: the work's suggested line): its
   recorded amount whenever the unit is of the line's service (or the same work code on the work's own row) — WHOEVER the line pays (a unit's amount is
   the patient's, never re-priced because the line names another doctor / assistant); the share: the unit's recorded share when the line pays the
   person it was recorded for, else that person's own recorded share of this unit (pf, a corrected person) or today's table for the line's service
   and payee; a no-share unit (fee0): today's table, as before. null: no recorded unit of this line (a new unit: today's tariff and share).
   One rule for finInvSave (wkuForm), xlAuto (the units a form records) and the page (fiUA). */
const wkuOn = (u, l, w, FEE) => { if (!u || !u.svc || !(Number(u.n) >= 1) || !l) return null; w = w || {};
  if (!(u.svc === l.svc || (!!w.wkc && u.wkc === w.wkc && (l.svc === w.svc || l.svc === w.wkns)))) return null;
  const fT = (FEE || {})[l.svc + '|' + l.payee] || 0, P = u.payee === l.payee ? null : wkPf(u);
  return { a: Number(u.amt) || 0, f: Number(u.fee0) ? fT : !P ? Number(u.fee) || 0 : P.f[l.payee] !== undefined ? Number(P.f[l.payee]) || 0 : fT }; };
/* a recorded total split over n units without losing a rial (the remainder on the last unit) */
const wkuSplit = (t, n) => { t = Math.round(Number(t) || 0); if (n <= 0) return []; const b = Math.trunc(t / n), a = Array(n).fill(b); a[n - 1] = t - b * (n - 1); return a; };
/* audit2 money W9 (fa1-d; verifier T1) + W10: a person's form line linked to a work takes units of it — the units wkuAssign hands this form (its own
   units first, then the free ones; see wk_unit) as the save will leave them, each line of the work in turn; exactly what xlAuto records after the save.
   A unit the ledger already recorded keeps its recorded amount and share on the form too (same payee; the same service, or the same work code on the
   work's own row): a line without a typed price or amount (the page sends the tariff as «no price») gets amtFix = the recorded units' amounts +
   today's tariff for the others, and every linked line without a sent share (feeFix) gets the recorded units' shares + today's share for the others —
   so moving a recorded unit from the automatic invoice to a form (or saving a form again from the list / Excel form) never re-prices it with today's
   tables. W10 (verifier defects 1 / B): a form opened from the list sends its STORED unit price back; when only the quantity changed, that price is
   not the person's — it is taken as «no price» when the stored line was exactly its recorded units (same work, service, payee and unit price, and
   its stored amount = the recorded amounts of the units it held), so a raised or lowered quantity never multiplies a stored (or averaged) unit price.
   A typed price / amount is the person's own (kept). Server-priced services (svpk*) keep their own rules. Lines of days before m1from never get here. */
/* audit2 money W17 (verifier round 16, D1 / D2): the unit ledger as the save will leave it — the per-tooth placement (wkPlace, the function xlAuto runs
   after the save) on a copy of the ledger, with every live form of the day and THIS form as it will be saved. A unit this save releases (a line relinked
   from the assistant who held it to the one who now does its tooth) is placed exactly as xlAuto will place it — it follows its tooth at its recorded
   amount — so the relinked line takes that recorded unit (wkuForm) and the cover of the other forms' held units is read from what they really hold.
   sg: finSuggest of the day; null when the day has no ledger rows. */
async function wkPlan(db, plan, day, x, oth, sg) {
  const LG = await wkuGet(db, plan, day); if (!Object.keys(LG).length) return null;
  const old = x.id ? await db.prepare('SELECT no, by, lines, fr FROM fin_inv WHERE id=?').bind(String(x.id)).first() : null, myNo = old ? Number(old.no) : Infinity, me = String(x.id || '') || '\u0001new';
  const O = oth.map(v => ({ h: String(v.id), no: Number(v.no) || 0, lines: parse(v.lines, []) || [], fr: parse(v.fr, []) || [] })), srt = L => L.slice().sort((p, q) => p.no - q.no);
  const HN = wkuForms(srt(O.concat([{ h: me, no: myNo, lines: Array.isArray(x.lines) ? x.lines : [], fr: Array.isArray(x.fr) ? x.fr : [] }])));
  const V = await wkView(db, LG, sg, HN, { plan, day });
  return { LG, LP: V.LP, HN, HW: V.P.HW, TK: V.TK, CT: V.P.CT, COV: V.CV.cov || {}, old, me, myNo, O, srt }; }
/* audit2 money W20: the per-tooth placement (wkPlace) of a day on a COPY of its ledger — HN: the holders of every live form (wkuForms), sg: finSuggest
   of the day. finInvSave (wkPlan, with the form being saved) and finSuggest (the live forms) read held units, extra units and covers from it, exactly
   as xlAuto will place them */
async function wkView(db, LG, sg, HN, pd) {
  const [fe, pe] = await db.batch([db.prepare('SELECT svc, payee, amount FROM fin_fee'), db.prepare('SELECT id, kind FROM fin_payee WHERE active=1')]), FEE = {}; fe.results.forEach(r => { FEE[r.svc + '|' + r.payee] = Number(r.amount) || 0; });
  const cl = (pe.results.find(p => p.kind === 'clinic') || {}).id || '', SL = ((sg && sg.lines) || []).filter(l => l && l.qty > 0), TK = {}, SQ = {}, L0M = {}, MS = new Set(((sg && sg.wkMiss) || []).map(m => m && m.wk));
  SL.forEach(l => { if (l.wk && typeof l.wkt === 'string') TK[l.wk] = l.wkt.split(',').filter(Boolean); if (!l.svc) { MS.add(l.wk); return; } if (!l.wk) return; SQ[l.wk] = (SQ[l.wk] || 0) + (Number(l.qty) || 0);
    if (!L0M[l.wk]) L0M[l.wk] = Object.assign({ payee: l.payee || cl, init: l.init || l.payee || cl, wkn: l.wkn || '', why: (l.why || '') + (l.payee ? '' : ' · پزشک مشخص نشد') }, typeof l.wkp === 'string' ? { wkp: l.wkp } : {}); });
  const LP = JSON.parse(JSON.stringify(LG));
  if (pd) { const PK = await wkrGet(db, pd.plan, pd.day), nx = k => Math.max(0, ...Object.keys(LP[k] || {}).map(Number)) + 1; wkRestore(LP, PK, SQ, TK, nx, () => {}, HN, null); } /* audit2 money: as xlAuto will */
  const P = wkPlace(LP, { TK, SQ, L0M, HF: HN, FEE, DN: {}, isMiss: k => MS.has(k) });
  /* audit2 money W23: which held units are orphans (w.orf) — exactly xlAuto's cover over every live form (wkCover; only the identity cover is left) */
  const HA = {}; Object.keys(HN || {}).forEach(k => { HA[k] = (HN[k] || []).reduce((a, x) => a + (Number(x.d) || 0), 0); });
  const CV = wkCover(SQ, HA, j => !wkTyped(SL.find(l => l.wk === j)), k => P.HWJ[k] || [], k => P.HW.filter(w => w.k === k).length), ix = {};
  P.HW.forEach(w => { if (w.j) { const i = ix[w.k] || 0; ix[w.k] = i + 1; if ((CV.tk[w.k] || [])[i]) return; } w.orf = 1; });
  return { LP, P, TK, CV }; }
async function wkuForm(db, plan, day, x, W, oth, PL) {
  if (!PL) return; const { LG, LP, HN, old, me, myNo, O, srt } = PL;
  const oL = old ? parse(old.lines, []) || [] : [], oA = !!old && old.by === 'خودکار', HO = wkuForms(srt(O.concat(old && !oA ? [{ h: me, no: myNo, lines: oL, fr: parse(old.fr, []) || [] }] : [])));
  if (oA) oL.forEach((z, i) => { if (z && z.wk && z.svc && wkQ(z.qty) > 0) (HO[z.wk] = HO[z.wk] || []).push({ h: wkuHL(me, z, i), d: Math.round(wkQ(z.qty)), keep: 0 }); }); /* the automatic invoice edited in place: it held the units nobody keeps */
  const AN = {}, AO = {}; Object.keys(LP).forEach(k => { AN[k] = wkuAssign(LP[k], (HN[k] || []).concat((PL.COV || {})[k] > 0 ? [wkCovH(LP[k], (PL.CT || {})[k], PL.COV[k])] : []), 0, (PL.TK || {})[k]); }); /* W26: the cover's units reserved first, as xlAuto */ Object.keys(LG).forEach(k => { AO[k] = wkuAssign(LG[k], HO[k] || []); }); /* W17: the new form on the ledger as placed (LP), the stored form on the ledger now */
  const NL = wkuLines(x.lines, AN, me), OL = wkuLines(oL, AO, me), usedO = new Set();
  const [sv, fe, pe] = await db.batch([db.prepare('SELECT id, price FROM fin_svc'), db.prepare('SELECT svc, payee, amount FROM fin_fee'), db.prepare('SELECT id, kind FROM fin_payee')]);
  const SVP = {}, FEE = {}, CL = new Set(); sv.results.forEach(r => { SVP[r.id] = Number(r.price) || 0; }); fe.results.forEach(r => { FEE[r.svc + '|' + r.payee] = Number(r.amount) || 0; }); pe.results.forEach(r => { if (r.kind === 'clinic') CL.add(r.id); });
  const nil = v => v === undefined || v === null || v === '';
  const FEEm = FEE, on1 = (u, l) => wkuOn(u, l, W[l.wk], FEEm), usedP = new Set(), TP0 = new Map(); /* F7: the plan-tariff price taken off a line, put back when no unit priced it */
  (Array.isArray(x.lines) ? x.lines : []).forEach((l, li) => { const N = NL[li]; if (!N || SVP[l.svc] === undefined || /^svpk/.test(l.svc)) return; const k = l.wk, U = LP[k] || {}, U0 = LG[k] || {}, fk = l.sp && CL.has(l.payee) && !CL.has(l.sp) ? String(l.sp) : l.payee /* td4: a clinic-income line's share is its doctor's */, fT = FEE[l.svc + '|' + fk] || 0;
    /* verifier round 4 (F7): a price that is exactly the suggestion's plan tariff (tp) of this work is no typed price — the page copies it from finSuggest;
       the units are priced from the ledger (a recorded unit keeps its amount) and a new unit at the plan tariff (wkNewP), never the tariff over a record */
    if (W[k] && W[k].tp && l.svc === W[k].svc /* round 5 (F8): only on the work's own service — a changed service keeps the typed price */ && !nil(l.price) && nil(l.amtFix) && Math.round(Number(String(l.price).replace(/[^0-9.]/g, ''))) === Math.round(Number(W[k].price))) { TP0.set(l, l.price); l.price = ''; }
    /* audit2 money W20 (owner policy P5): an unchanged line is unchanged money — a re-save (the list / Excel form; no share or a share / amount equal to the
       stored one sent) of a stored line of this person's form whose link (work + line key), service, payee and quantity did not change keeps the stored
       line's amount AND share exactly, whoever it pays; only a changed line is priced again from the ledger / the new-unit rule below */
    if (old && !oA && nil(l.feeFix)) { const j = oL.findIndex((z, i) => !usedP.has(i) && z && z.wk === k && z.svc === l.svc && z.payee === l.payee && String(z.sp || '') === String(l.sp || '') /* td4: a clinic-income line's doctor */ && Number(z.qty) === wkQ(l.qty) && !!z.fee0 === !!l.fee0
        && (!l.wkl || !z.wkl || z.wkl === l.wkl) && (nil(l.price) || Number(l.price) === Number(z.price)) && (nil(l.amtFix) || Number(l.amtFix) === Number(z.amt)));
      /* audit2 money W27: a stored line still billing the record a cover took from it (pf.lx, xlAuto's lasting warning) whose price the accountant cleared
         (no price, no amount sent) is priced again from the units it holds now — exactly what the page shows; sent unchanged it keeps its stored money (P5) */
      const stale = j >= 0 && nil(l.price) && nil(l.amtFix) && (() => { const z = oL[j], on = N || [], U1 = LP[k] || {}, hl = wkuHL(me, z, j), X = on.filter(n => U1[n] && (wkLx(U1[n]) || {}).h === hl);
        return X.length > 0 && on.every(n => U1[n]) && on.reduce((t, n) => t + (X.includes(n) ? Number(wkLx(U1[n]).a) || 0 : Number(U1[n].amt) || 0), 0) === Number(z.amt); })();
      if (j >= 0 && stale) usedP.add(j);
      else if (j >= 0) { usedP.add(j); const z = oL[j]; l.price = z.price; l.amtFix = z.amt; if (!l.fee0 && (!CL.has(l.payee) || (l.sp && !CL.has(l.sp)))) l.feeFix = z.fee; /* td4 review: a clinic-income line keeps its doctor's share too */ return; } }
    /* W10: the stored unit price sent back with a changed quantity (no amount sent) — the stored line was its recorded units, so it is no typed price */
    if (!nil(l.price) && nil(l.amtFix)) { const j = oL.findIndex((z, i) => !usedO.has(i) && OL[i] && z.wk === k && z.svc === l.svc && z.payee === l.payee && Number(z.price) === Number(l.price) && (!l.wkl || !z.wkl || z.wkl === l.wkl));
      if (j >= 0) { usedO.add(j); const z = oL[j], on = OL[j]; if (on.length && on.every(n => on1(U0[n], z)) && on.reduce((t, n) => t + (Number(U0[n].amt) || 0), 0) === Number(z.amt)) l.price = ''; } }
    let m = 0, ra = 0, rf = 0; const P = [];
    N.forEach(n => { const r = on1(U[n], l); if (r) { m++; ra += r.a; rf += fk !== l.payee && (Number(U[n].fee0) || String(U[n].sp || '') !== fk) ? fT : r.f; /* td4: a clinic-income unit's recorded share only for its own doctor (as xlAuto) */ P.push(r.a); } else { const p0 = wkNewP(W[l.wk], l.svc, SVP); ra += p0; rf += fT; P.push(p0); } });
    if (!m) { if (TP0.has(l)) l.price = TP0.get(l); return; } /* round 6 note: no recorded unit priced it — the plan tariff sent stays */ const q = N.length || 1;
    if (nil(l.price) && nil(l.amtFix)) { l.amtFix = ra; l.price = P.every(p => p === P[0]) ? P[0] : Math.round(ra / q); }
    if (!l.fee0 && (!CL.has(l.payee) || fk !== l.payee) && nil(l.feeFix)) l.feeFix = rf; }); }
/* audit2 money W1 (owner decision): every line of a person's form on a day >= m1from is LINKED to one recorded work of that plan and day (wk), never
   guessed from its text. A work's identity: a day work by its own id (w:…), an implant by its tooth AND its session (t:16@key), any other work by its
   service and the recorded session / log row it comes from (s:svc@key — wkb, the session's own save time; never its doctor or its place in the list).
   audit2 money W3: on a day >= m1from finSuggest never merges works of two sessions (or two log rows) into one line, and the key is always part of the
   identity (never added only while a twin exists) — so correcting a session's doctor or tooth, adding or removing another session never renames the
   work of a session that is still there. Only a line with no key at all falls back to s:svc:payee. wkn: the Persian label (the page's list, warnings);
   two works with the same label get «(۲)», «(۳)» … in list order (the label is text only, never the identity) */
const wkH = v => { const s = String(v === undefined || v === null ? '' : v); let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const wkSK = ses => 'S' + wkH((ses && (ses.savedAt || ses.at)) || (ses ? 'n' + ses.n : '')); /* a surgery session: its save time (kept by a correction, m42d) */
function wkLabel(l, pe) { const t = /\| دندان (\S+)/.exec(String(l && l.why || '')), p = (pe || []).find(x => x && x.id === l.payee), q = Number(l && l.qty) || 0;
  return (t ? 'دندان ' + t[1] + ' · ' : '') + String(l && l.name || '') + (/^w:/.test(String(l && l.wk || '')) ? ' · کار امروز' : '') + (p && p.kind !== 'clinic' ? ' · ' + p.name : '') + (q > 1 ? ' × ' + q : ''); }
/* audit2 money W7: on a day >= m1from a line looked up by a fixed service name carries wkc — that name, normalised (the KIND of work); the «s:» part of
   its id is that code, never the fin_svc row, so deactivating, renaming or replacing a service row never renames a recorded work */
const wkCode = l => l && l.wkc ? 'c' + wkH(l.wkc) : String(l && l.svc || '');
function wkTag(lines, pe) { const L = lines || [], m = {}, nl = {}, ml = {};
  L.forEach(l => { if (!l) return; let k = l.ref ? String(l.ref) : ''; if (!k) { const t = xlLineId(l); k = l.wkb ? (t || 's:' + wkCode(l)) + '@' + l.wkb : t || 's:' + l.svc + ':' + (l.payee || ''); }
    m[k] = (m[k] || 0) + 1; if (m[k] > 1) k += '#' + m[k]; /* never two works with one id (two lines of one session and service: list order) */
    l.wk = k; l.wkn = wkLabel(l, pe); nl[l.wkn] = (nl[l.wkn] || 0) + 1; delete l.wkb; });
  L.forEach(l => { if (!l || !(nl[l.wkn] > 1)) return; ml[l.wkn] = (ml[l.wkn] || 0) + 1; if (ml[l.wkn] > 1) l.wkn += ' (' + String(ml[l.wkn]).replace(/\d/g, c => '۰۱۲۳۴۵۶۷۸۹'[c]) + ')'; }); return lines; }
const wkQ = v => Math.max(0, Math.min(999, Number(String(v === undefined || v === null ? '' : v).replace(/[^\d.]/g, '')) || 0));
/* what one person's form holds: f(wk, qty, label, free) for each linked line and each free mark (a line without wk holds nothing) */
function wkEach(v, f) { (parse(v && v.lines, []) || []).forEach((z, i) => { if (z && z.wk && z.svc && wkQ(z.qty) > 0) f(String(z.wk), wkQ(z.qty), z.wkn || z.name || '', 0, wkuHL(v && v.id, z, i)); });
  (parse(v && v.fr, []) || []).forEach(z => { if (z && z.wk && wkQ(z.qty) > 0) f(String(z.wk), wkQ(z.qty), z.wkn || '', 1); }); }
/* audit2 money W5 (defect 2; owner rule: units billed = units done). A same-day correction that moves a held unit to another doer of the same
   session (an extraction tooth to another assistant, z.st.ext) leaves the person's form holding more units of the first work than were done (or a work
   that is gone) while the second work is new. Such extra units first COVER the free units of the sibling works — the same session and the same service
   (wkGrp: the key without its «.x…» doer part and «#n» twin number) — before anything goes on the automatic invoice: the count billed stays the count
   done, and the form is never touched (its recorded amount and doctor / assistant share stay frozen, fa1-d). It is never silent: every form whose extra
   units cover a sibling gets a lasting warning naming both works, so the accountant moves the line to the right doer (and share) through the «کار»
   list. A sibling whose price is typed (pk4 amount, guide …) is a different price basis: it is NOT covered — but it is not put on the automatic
   invoice either (that would bill it twice); it stays visible as unbilled with its own warning («refuse» path). Only «s:» works have a group
   (an implant's tooth change stays a gone / new work, as the owner decided in W1).
   W: {wk: units done}, H: {wk: units held by the live persons' forms, gone works too}, okJ(j): j may be covered. Returns {cov: {wk: units covered},
   mv: [{k, j, n, ok}], left: {wk: extra units nothing covers}} — deterministic (held works by key, siblings in the order of the day's works). */
const wkGrp = k => { const m = /^(s:[^@#]+@[^#]+?)(?:\.x[^#]*)?(?:#\d+)?$/.exec(String(k || '')); return m ? m[1] : ''; };
/* audit2 money W20 (owner policy P1 / P2 / P3 — «پیش‌فرض پیشنهادی، با دستور ادامه‌ی مالک»; replaces the W16–W19 amount / order heuristics, which made
   the money depend on the order of saves): the ONLY cover is the exact tooth. pref(k) — one entry per held unit of k whose recorded tooth k no longer
   does (and that stands for no other tooth of k, wkPlace step 2): the sibling (same session, another assistant) that now does exactly that tooth. That
   held unit covers that sibling's unit of that tooth when the sibling has a free unit (not held by another form); nothing else is ever covered — no
   cover by amount, no «any sibling» loop, no generic first-sibling cover. A held unit nothing covers stays an extra unit (left): the form keeps billing
   it at its recorded amount, the automatic invoice bills every unheld done tooth at its own recorded / new price, and both carry a lasting warning
   (xlAuto). Deterministic per tooth: the result depends only on the final state. tk: {k: [true / false per pref entry, in order]}.
   X(k): the held units of k known to stand for none of its teeth (wkPlace HW) — R(k), the units of k its forms hold for its own teeth, is
   min(done, held − X(k)); a work's free units (cap) are the done ones no form holds for it and nothing covers */
function wkCover(W, H, okJ, pref, X) { const cov = {}, mv = [], left = {}, E = {}, tk = {};
  const R = k => Math.max(0, Math.min(Number(W[k]) || 0, (Number(H[k]) || 0) - (X ? Number(X(k)) || 0 : 0)));
  const cap = j => (Number(W[j]) || 0) - R(j) - (cov[j] || 0);
  const take = (k, j, c) => { cov[j] = (cov[j] || 0) + c; E[k] -= c; const m = mv.find(m => m.k === k && m.j === j); if (m) m.n += c; else mv.push({ k, j, n: c, ok: okJ ? !!okJ(j) : true }); };
  const K = Object.keys(H).sort().filter(k => { E[k] = (Number(H[k]) || 0) - R(k); return E[k] > 0; });
  K.forEach(k => { const g = wkGrp(k); tk[k] = (pref ? pref(k) || [] : []).map(j => { if (g && E[k] > 0 && j !== k && W[j] !== undefined && cap(j) > 0) { take(k, j, 1); return true; } return false; }); }); /* W23: pref = the identity work only (wkPlace) */
  K.forEach(k => { if (E[k] > 0) left[k] = E[k]; });
  const rep = {}; Object.keys(H).forEach(k => { rep[k] = R(k); });
  return { cov, mv, left, tk, rep }; }
/* the form id of a ledger holder (a form line «id#key» or a free mark «f:id») */
const wkHOwner = h => String(h || '').replace(/^f:/, '').split('#')[0];
/* audit2 money W16: a minimum-cost maximum matching of nu units to ns slots (E[i]: the slots unit i may take, [{s, c}]) — the most units placed, then the
   least total cost (successive shortest augmenting paths; a few units and teeth). Returns the slot of each unit, -1 for none. */
function wkMatch(nu, ns, E) { const mu = new Array(nu).fill(-1), ms = new Array(ns).fill(-1), cOf = (i, s) => (E[i].find(e => e.s === s) || {}).c;
  for (let round = 0; round <= nu; round++) { const dU = mu.map(m => m < 0 ? 0 : Infinity), dS = new Array(ns).fill(Infinity), pS = new Array(ns).fill(-1), pU = new Array(nu).fill(-1);
    for (let it = 0, ch = true; ch && it <= 2 * (nu + ns) + 2; it++) { ch = false;
      for (let i = 0; i < nu; i++) { if (dU[i] === Infinity) continue; for (const e of E[i]) { if (mu[i] === e.s) continue; const d = dU[i] + e.c; if (d < dS[e.s]) { dS[e.s] = d; pS[e.s] = i; ch = true; } } }
      for (let s = 0; s < ns; s++) { const i = ms[s]; if (i < 0 || dS[s] === Infinity) continue; const d = dS[s] - cOf(i, s); if (d < dU[i]) { dU[i] = d; pU[i] = s; ch = true; } } }
    let b = -1; for (let s = 0; s < ns; s++) if (ms[s] < 0 && dS[s] < Infinity && (b < 0 || dS[s] < dS[b])) b = s;
    if (b < 0) break;
    for (let s = b, k = 0; s >= 0 && k <= nu; k++) { const i = pS[s], p = mu[i] >= 0 ? pU[i] : -1; mu[i] = s; ms[s] = i; s = p; } }
  return mu; }
/* audit2 money W17 (verifier round 16, D1 / D2): the placement of the per-tooth units (W14–W16, until W16 inside xlAuto) is ONE function. xlAuto runs
   it on the ledger before it bills; finInvSave runs the SAME placement on a copy of the ledger with the person's form as it will be saved — so a form
   line is priced from the units it will really bill (D1: a held unit the form releases, its line relinked to the assistant who now does the tooth,
   follows its tooth to that assistant at its recorded amount and the line takes it — never today's tariff for a unit already recorded), and the
   cover of a held unit is read from the units each form really holds (D2). c: {TK: {wk: teeth now}, SQ: {wk: units done}, L0M: {wk: the work's line
   — payee, wkp, init, wkn, why}, isMiss(k), HF: wkuForms of the live forms, FEE, DN: {} (numbers deleted in this rebuild), row(k, n) / del(k, n) /
   mark(k, u): the ledger writes (xlAuto: after the save; finInvSave: none)}. LG is changed in place. Returns {HW: held units whose tooth left their
   work [{k, t, h, wkn}], HS: {k|n: holder}, CT, HWJ} — see xlAuto (finance/049) for the rules of each step. */
const wkB = k => String(k).replace(/\.x[0-9a-z]+(?=(#\d+)?$)/, '');
/* audit2 money W23: the person + service of an assistant's per-tooth work, without its session («s:<code>@<session>.x<person>» → «s:<code>.x<person>») */
const wkSig = k => { const m = /^(s:[^@#]+)@[^#]*?(\.x[0-9a-z]+)(?:#\d+)?$/.exec(String(k || '')); return m ? m[1] + m[2] : ''; };
/* audit2 money W28: the service code of a per-tooth work («s:<code>@…» → «s:<code>»; '' for any other work) — the record of a tooth is (service code, tooth) */
const wkCd = k => { const m = /^(s:[^@#]+)@/.exec(String(k || '')); return m ? m[1] : ''; };
/* audit2 money W28: a recorded unit u of work k as it stands on work j for tooth t (L: j's line — payee, wkp, init, wkn, why): its recorded service and
   amount, the share of j's person (his own recorded share of this unit, pf, else today's table), its origin (pf.k: the work it was first recorded in) kept.
   One rule for a unit that moves (wkPlace), the cover's record (xlAuto covOf) and a tooth recorded again while a held unit keeps its first record (xlAuto) */
const wkAt = (u, k, j, L, t, n2, FEE) => { L = L || {}; const py = L.payee || '', P = wkPfK(wkPf(u), u); if (!P.k) P.k = String(k); delete P.lx; const fee = wkFeeFor(u, py, P, FEE);
  return Object.assign({}, u, { wk: j, n: n2, payee: py, wkp: typeof L.wkp === 'string' ? L.wkp : null, init: L.init || '', wkn: L.wkn || u.wkn, why: L.why || u.why, fee, pf: wkPfS(P, j, py, fee), h: 'a', tt: t, t: null, src: 'move' }); };
/* audit2 money W28 (P3 — the hidden record depends only on the tooth's record and the final state, verifier o4): a unit that moves keeps of its shares
   (pf.f) only its first person's (pf.o — the tooth's record) and the share of the person it is billed for now (u.payee: u.fee) — the share of a person
   it was billed for only on the way is history, not the tooth's record («A → B → A» == «A»; a person it comes back to gets today's share, as when it
   never went there). wkPfS: the pf as stored — only the first person's share (the current one's is the row's fee), the origin dropped where it is the
   unit's own work, and no pf at all when what is left says nothing (first person = payee, his recorded share, no link): a unit that came back home is
   stored as one that never moved */
const wkPfK = (P, u) => { const f = {}, o = String(P.o || ''), p = String(u.payee || ''); if (o in P.f) f[o] = P.f[o]; if (p !== o) f[p] = Number(u.fee) || 0; P.f = f; return P; };
const wkPfS = (P, j, py, fee) => { const Q = Object.assign({}, P, { f: Object.assign({}, P.f) }); if (Q.k === String(j)) delete Q.k; if (!Q.lx) delete Q.lx;
  Object.keys(Q.f).forEach(p => { if (p !== String(Q.o || '')) delete Q.f[p]; }); /* the current person's share is the row's fee (wkPf reads it back) */
  if (!Q.k && !Q.lx && String(Q.o || '') === String(py || '') && Object.keys(Q).every(x => x === 'o' || x === 'f') && Object.keys(Q.f).every(p => p === String(py || '') && Number(Q.f[p]) === Number(fee))) return '';
  return JSON.stringify(Q); };
/* audit2 money W27: the work a per-tooth unit was first recorded in (pf.k, written when it first moves; a unit never moved: its own work) */
const wkOrg = (k, u) => { const P = u && u.pf ? parse(u.pf, null) : null; return P && typeof P.k === 'string' && P.k ? P.k : String(k); };
/* audit2 money W27: the record a cover took from the line that bills this unit (pf.lx: {h line, a amount, f share}) — see xlAuto */
const wkLx = u => { const P = u && u.pf ? parse(u.pf, null) : null; return P && P.lx && typeof P.lx === 'object' ? P.lx : null; };
const wkPf = u => { const P = (u.pf ? parse(u.pf, null) : null) || {}; if (!P.o) P.o = u.payee || ''; if (!P.f || typeof P.f !== 'object') P.f = {}; if (!(u.payee in P.f)) P.f[u.payee || ''] = Number(u.fee) || 0; return P; };
const wkFeeFor = (u, py, P, FEE) => Number(u.fee0) ? 0 : P.f[py] !== undefined ? Number(P.f[py]) || 0 : FEE[u.svc + '|' + py] || 0;
function wkPlace(LG, c) {
  const TK = c.TK || {}, SQ = c.SQ || {}, L0M = c.L0M || {}, HF = c.HF || {}, FEE = c.FEE || {}, DN = c.DN || {}, isMiss = c.isMiss || (() => false), row = c.row || (() => {}), uidK = (k, n) => k + '|' + n;
  const unitsOf = k => Object.keys(LG[k] || {}).map(Number).filter(n => n >= 1).sort((x, y) => x - y);
  const nxt = k => Math.max(Object.keys(LG[k] || {}).map(Number).reduce((m, n) => Math.max(m, n), 0), DN[k] || 0) + 1; /* a deleted number is never reused in this rebuild */
  const delU = (k, n) => { if (c.del) c.del(k, n); delete LG[k][n]; DN[k] = Math.max(DN[k] || 0, n); };
  const mark0 = k => { if (!unitsOf(k).length && !LG[k][0]) { const u = { svc: '', amt: 0, fee: 0, fee0: 0 }; if (c.mark) c.mark(k, u); LG[k][0] = Object.assign({ n: 0, wk: k }, u); } };
  const TW = Object.keys(LG).filter(k => !isMiss(k) && (TK[k] || unitsOf(k).some(n => LG[k][n].tt || LG[k][n].t))); /* the works with per-tooth units */
  TW.forEach(k => { const N = unitsOf(k), o = new Set(N.map(n => LG[k][n].tt).filter(Boolean)), S = N.filter(n => !LG[k][n].tt); if (!S.length) return;
    const r = LG[k][S.find(n => LG[k][n].t) || S[0]], F = (r.t ? String(r.t).split(',') : TK[k] || []).filter(t => t && !o.has(t));
    S.forEach(n => { const t = F.shift(); if (t) { LG[k][n].tt = t; row(k, n); } }); });
  /* the units each live form line / free mark keeps (wkuAssign's own rule: its own units — W20: those on a tooth its work still does first — W23: then by
     tooth, up to its quantity; lines first) */
  const CUR = k => TK[k] || [];
  const HS = {}; Object.keys(LG).forEach(k => { const N = wkOrd(LG[k], unitsOf(k), CUR(k)), c = {}, X = HF[k] || [], B = wkLxB(LG[k]);
    [x => x.h, x => x.f].forEach(g => X.forEach(x => { const hh = g(x); if (!x.keep || !hh) return; for (const n of N) { if ((c[x.h] || 0) >= x.d) break; if (!HS[uidK(k, n)] && wkOwn(LG[k], B, n, hh)) { HS[uidK(k, n)] = x.h; c[x.h] = (c[x.h] || 0) + 1; } } })); });
  const HW = []; /* held units whose tooth left their work and that stand for no tooth of it (lasting warning) */
  /* audit2 money W20 (owner policy P1 / P3, «پیش‌فرض پیشنهادی، با دستور ادامه‌ی مالک»; replaces the W14–W19 swaps, redirects and «corrected tooth» step,
     which made the money depend on the order of saves): in a per-tooth work a recorded unit IS the record of its tooth — the placement depends only on the
     teeth each work does now, the units and who holds them, never on earlier saves:
     (1) a unit on a tooth its work still does keeps it (a unit a form holds first; a second unheld unit of one tooth goes);
     (2) an unheld unit whose tooth left its work follows that tooth to the sibling (same session, another assistant) that does it now, with its recorded
     service and amount and the new person's share (his own recorded share of this unit if he had one, else today's table) — unless that sibling already
     has a unit on that tooth; otherwise (nobody does the tooth) it is removed (today's tariff when done again: one save == any sequence of saves);
     (3) a unit a person's form holds NEVER moves and its recorded tooth (tt) is never rewritten — W23 (P1'): it stands only for its own tooth, see below.
     W26 (verifier round 25; the seeded property test W26-3 with two sessions): an UNHELD unit follows its tooth only within its session (2) — it never
     moves to the same person's work in another session (W23 did, «identity» first): a move across sessions composed with a move within a session (a
     tooth given to another assistant, then the session dropping it while that assistant does it in the other session — or the reverse) carried a recorded
     amount to a work neither rule allows in one save, so several saves billed other money than one save. Identity (P1') stays only for a HELD unit (3):
     the form's unit stands for the tooth the same person now does in another session (the cover; that tooth's own unit is recorded and not billed) */
  const sk = (j, t) => j + '|' + t, CL = {}, HL = [], HAD = new Set(), CV1 = {};
  /* audit2 money W23 (P1' identity): the work of the SAME person and service (another session of the day) that now does tooth t — the same (person +
     service, tooth), so the same unit */
  const idw = (k, t) => { const g = wkSig(k); return g ? Object.keys(SQ).sort().find(j => j !== k && SQ[j] > 0 && wkSig(j) === g && L0M[j] && CUR(j).includes(t)) || '' : ''; };
  /* audit2 money W27 (verifier round 26, V1 / V6 / H1b — production and W25 parity; P3 kept): an UNHELD unit is the record of its (person + service,
     tooth) — where it stands depends only on the work it was first recorded in (its origin, pf.k; a unit never moved: its own work) and on the final
     state, never on where earlier saves put it: (0) its origin work if that still does the tooth; else (1) the work of the SAME person and service in
     another session of the day that does it (identity — a corrected session row: same person, same service, same tooth, so the same record; W26 had
     dropped it and re-priced the tooth at today's tariff); else (2) the work of another person in the origin's session that does it (W6 / W20: a
     corrected person). The candidates depend on the origin only, so one save and any sequence of saves reach the same works (W26-3 found that W23's
     «identity first» from the CURRENT work composed with a move within a session reached a work no single save allows — a person AND a session
     changed). Several units for one (work, tooth): the lower step first, then (step 0) the lowest recorded amount and share as wkOrd, (steps 1-2) the
     highest recorded amount, the lowest share, then the work and number; a unit that gets no work goes (today's tariff when the tooth is done again) */
  /* audit2 money W28 (verifier round 27, O1 / D: a person AND a session changed in one intermediate save — A s1 → B s2 → A s1 billed the tooth again at
     today's tariff, because B s2 was no candidate and the record was deleted on the way): (3) else ANY other work of the day of the same service code that
     does the tooth (another person in another session) — the record of a tooth is (service code, tooth): its amount is the patient's and never changes
     because the doer was corrected (his share: his own recorded share of this unit, else today's table, as every move). So the candidates are every work
     that does the tooth with that service — one save and any sequence of saves reach the same record; the steps only rank the works when several do it.
     A unit is removed only when nobody does its tooth with that service (W9: today's tariff when it is done again) */
  const UN = [];
  TW.slice().sort().forEach(k => wkOrd(LG[k], unitsOf(k), CUR(k)).forEach(n => { const u = LG[k][n], t = u.tt; if (!t) return; HAD.add(k);
    if (HS[uidK(k, n)]) { if (CUR(k).includes(t) && !CL[sk(k, t)]) CL[sk(k, t)] = { k, n }; else HL.push({ k, n }); return; }
    UN.push({ k, n }); }));
  const place = (k, n, j, t) => { const u = LG[k][n];
    delU(k, n); const G = LG[j] = LG[j] || {}, n2 = nxt(j); CL[sk(j, t)] = { k: j, n: n2 }; /* W27: the origin stays the work it was first recorded in */
    G[n2] = Object.assign(wkAt(u, k, j, L0M[j], t, n2, FEE), { id: uidK(j, n2) });
    row(j, n2); };
  /* (2): one unit per tooth — several leaving units of one tooth (rare: a held unit released while a sibling's own unit of that tooth exists) — the one with
     the highest recorded amount, then the lowest share, then the work and number (a stable order of the units themselves) */
  { const PR = [], ix = {}; UN.forEach((x, i) => { const u = LG[x.k][x.n], t = u.tt, o = wkOrg(x.k, u), g = wkSig(o), b = wkB(o), cd = wkCd(o); ix[x.k + '|' + x.n] = i;
      Object.keys(SQ).concat(x.k).filter((j, q, a) => a.indexOf(j) === q).sort().forEach(j => { if (!CUR(j).includes(t) || (j !== x.k && !(SQ[j] > 0 && L0M[j]))) return;
        const r = j === o ? 0 : g && wkSig(j) === g ? 1 : b !== o && wkB(j) === b ? 2 : cd && wkCd(j) === cd ? 3 : -1; if (r >= 0) PR.push({ k: x.k, n: x.n, j, r, t, i }); }); });
    PR.sort((p, q) => { if (p.r !== q.r) return p.r - q.r; const u = LG[p.k][p.n], v = LG[q.k][q.n]; if (p.t !== q.t) return String(p.t) < String(q.t) ? -1 : 1;
      if (p.j !== q.j) return p.j < q.j ? -1 : 1; if (p.r === 0) return p.i - q.i; /* step 0: wkOrd within the work */
      return (Number(v.amt) || 0) - (Number(u.amt) || 0) || (Number(u.fee) || 0) - (Number(v.fee) || 0) || (p.k < q.k ? -1 : p.k > q.k ? 1 : p.n - q.n); });
    const done = new Set(); PR.forEach(p => { const id = p.k + '|' + p.n; if (done.has(id) || CL[sk(p.j, p.t)]) return; done.add(id); if (p.j === p.k) CL[sk(p.k, p.t)] = { k: p.k, n: p.n }; else place(p.k, p.n, p.j, p.t); });
    UN.forEach(x => { if (!done.has(x.k + '|' + x.n)) { if (c.park) c.park(x.k, x.n, LG[x.k][x.n]); delU(x.k, x.n); } }); } /* audit2 money: its record is kept (wk_rec) */
  /* (3) audit2 money W23 (owner policy P1' «فقط دندان خودش», decided 2026-12-11; replaces W14's «a held unit stands for a spare tooth of its work», the
     W20 exact-tooth cover of a sibling and the W21 / W22 set-aside of another unit — they made the money depend on the order of saves): a unit a person's
     form line or free mark holds stands ONLY for its own recorded tooth (tt) in its own work. It never stands for another tooth of its work or a sibling's
     tooth, and it never sets aside, displaces or deletes any other recorded unit. Only identity is kept: when the SAME person still does that tooth for
     the same service in another work row of the day (idw), the held unit is that tooth — it covers it there (one held unit per tooth, not a tooth another
     form holds). Every other held unit whose tooth its work no longer does is an orphan (HW without j): its form keeps billing it at what the line bills,
     the automatic invoice bills every unheld done tooth at its own recorded (or today's) price, and both carry the lasting warning (xlAuto) */
  const HLS = HL.slice().sort((x, y) => x.k < y.k ? -1 : x.k > y.k ? 1 : String(LG[x.k][x.n].tt) < String(LG[y.k][y.n].tt) ? -1 : String(LG[x.k][x.n].tt) > String(LG[y.k][y.n].tt) ? 1 : x.n - y.n);
  HLS.forEach(({ k, n }) => { const u = LG[k][n], t = u.tt, j0 = CUR(k).includes(t) ? '' : idw(k, t), c0 = j0 && CL[sk(j0, t)]; let j = '';
    /* audit2 money W27 (verifier round 26): the cover stands also when that tooth's unit is held by a line of the covering work (saved before the cover
       arose) — the line gives it up and takes a free unit of its work (wkuAssign: the cover's units are reserved first), exactly as a line saved after the
       cover; so one rule for every order of saves */
    if (j0 && !CV1[sk(j0, t)]) { CV1[sk(j0, t)] = 1; j = j0; if (!c0) CL[sk(j0, t)] = { k, n }; }
    HW.push(Object.assign({ k, n, t, h: HS[uidK(k, n)], wkn: (L0M[k] || {}).wkn || u.wkn || '' }, j ? { j } : {})); });
  HAD.forEach(k => mark0(k));
  /* audit2 money W9 (one rule) for every other work that left the day: all its units go (a per-tooth unit a form holds stays, see above) */
  Object.keys(LG).forEach(k => { if (SQ[k] > 0 || isMiss(k)) return; const g = unitsOf(k).filter(n => !(TW.includes(k) && HS[uidK(k, n)])); if (!g.length) return; g.forEach(n => { if (c.park) c.park(k, n, LG[k][n]); delU(k, n); }); mark0(k); }); /* audit2 money: the records are kept (wk_rec) */
  /* the teeth a held unit stands for in another work of the same person (identity, P1'): the cover of that work takes that tooth's unit (or a new unit for
     it; the unit is kept in the ledger, only not billed while covered); HWJ: per work, that work of each held unit (HW order); REP: the held units of a work
     that stand for one of its own teeth (the rest are extra) */
  const CT = {}, HWJ = {}, REP = {}; HW.forEach(w => { if (w.j) { (CT[w.j] = CT[w.j] || []).push(w.t); (HWJ[w.k] = HWJ[w.k] || []).push(w.j); } });
  Object.keys(HS).forEach(x => { const k = x.slice(0, x.lastIndexOf('|')); REP[k] = (REP[k] || 0) + 1; }); HW.forEach(w => { REP[w.k]--; });
  return { HW, HS, CT, HWJ, REP }; }
/* a work line whose price is typed (not the service tariff) — never covered by another work's units (wkCover okJ) */
/* audit2 money W20 (owner policy P6): the service / brand of a work changed in the session (an implant's brand, …) while a person's form line still bills
   its recorded unit with the old service — the line is not changed (its recorded amount and share stay), but the form, the automatic invoice and
   finSuggest say so with both services and the difference to today's tariff of the new one, until the line is saved again with the work's service.
   z: the form line, U: the recorded units it holds, w: the work's line now (svc, wkc), SN: {svc id: name}, SP: {svc id: tariff}. A unit the form itself
   recorded first (src «form») counts only when its work code differs (the accountant may bill a work with another service on purpose — W1). */
const wkRl = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '٬').replace(/\d/g, c => '۰۱۲۳۴۵۶۷۸۹'[c]) + ' ریال';
function wkSvcChg(z, U, w, SN, SP) { if (!z || !w || !z.svc || !w.svc || z.svc === w.svc) return ''; const o = SN[z.svc] || '', n = SN[w.svc] || ''; if (!n || o === n) return '';
  if (!(U || []).some(u => u && u.svc === z.svc && (String(u.src || '') !== 'form' || (!!u.wkc && !!w.wkc && u.wkc !== w.wkc)))) return '';
  const q = wkQ(z.qty) || 1, d = Math.round((Number(SP[w.svc]) || 0) * q) - (Number(z.amt) || 0);
  return '«' + (w.wkn || z.wkn || '') + '»: خدمتِ این کار در جلسه از «' + o + '» به «' + n + '» عوض شده، ولی ردیف صورتحساب دستی هنوز «' + o + '» را با ' + wkRl(z.amt) + ' حساب می‌کند'
    + (d ? ' (با تعرفه‌ی امروز «' + n + '» ' + wkRl(Math.abs(d)) + (d > 0 ? ' بیشتر' : ' کمتر') + ' می‌شود)' : '') + ' — ردیف را اصلاح و دوباره ذخیره کنید'; }
/* td1 #15: a plan-tariff price (tp) is no typed price — the line is priced by the unit ledger like any other */
/* td1 #15 (merge): the price of a NEW unit of work s (its suggestion line) on service sv — the patient's plan tariff when the line carries one (tp),
   else today's list price; every path that records a new unit (automatic invoice, cover, a person's form) uses it, so they agree */
const wkNewP = (s, sv, SVP) => s && s.tp && s.svc === sv && (Number(s.price) > 0 || s.lg /* a base of All on X «لانگ» beyond the plan's price: 0 */) ? Math.round(Number(s.price)) : (Number(SVP[sv]) || 0);
const wkTyped = l => !!l && (!!l.shOnly /* td4 #8: a share-only line has no amount */ || (!l.tp && ((l.price !== undefined && l.price !== '' && l.price !== null) || /#pk4:amt=/.test(String(l.why || '')))));
/* audit2 money W7 (fa1-d; a recorded work never depends on the service catalog): on a day >= m1from, after wkTag, the service row of every line with a
   work code (wkc) is chosen in this order — (1) the service its units were recorded with (W8: the unit ledger wk_unit, same id and code; a day recorded
   before the ledger: its recorded automatic line, the live automatic invoice first, then m1a / voided automatic invoices), even when the catalog's active
   row of that name is now another row (a replaced row) or none (deactivated / renamed): the recorded units keep their service, amount and share;
   (2) the ACTIVE row of the name; (3) the last row the code was found under (kv «wkcsvc») when that row is still ACTIVE (a renamed row); (4) the active
   fallback named by the line (wkf: the Korean brand row — production's rule); (5) the service a live person's form gave the work (the work stays a work
   that form holds; W25: only that — no unit is ever billed automatically on it, wkna). audit2 money W8 (production parity): a work is never billed automatically on an INACTIVE row it was never recorded with — an inactive
   row is no longer looked up by name or by the kv entry, and a line whose row is inactive gets wkna: only its recorded units are billed, a unit the
   ledger does not have stays off the invoice with the lasting «never recorded» warning (xlAuto). audit2 money W9: when an ACTIVE row resolves for the
   work (step 2, 3, 4 or a form's active row) and it is not the recorded row, the line gets wkns (that row): a unit the ledger does not have is billed on
   it at today's tariff and share, on its own line (xlAuto), while the recorded units keep their own row, amount and share; only a work no active row
   resolves keeps its new units off the invoice (wkna, wkMiss). wkcur: the active row of the name (or none). A line whose row is not the active row of its name gets
   wkv (1: the recorded service kept, 2: another row used) — xlAuto writes a lasting Persian warning for it. A work nothing resolves is never dropped
   silently: it leaves the lines (nothing can bill it) and is listed in r.wkMiss (xlAuto's warning; the page shows it). */
/* audit2 money W15: the session part of an assistant's extraction work id («…@<session>.x<person>» → «…@<session>»; xlAuto's wkB) */
const wkBase = k => String(k).replace(/\.x[0-9a-z]+(?=(#\d+)?$)/, '');
async function wkSvcFix(db, r, plan, day) {
  const L = Array.isArray(r.lines) ? r.lines : []; r.wkMiss = [];
  try { if (L.some(l => l && l.wkc)) {
    const SV = (await db.prepare('SELECT id, name, active FROM fin_svc').all()).results, byId = {}; SV.forEach(s => { byId[s.id] = s; });
    const act = c => SV.find(s => Number(s.active) === 1 && normN(s.name) === c) || null, on = s => !!s && Number(s.active) === 1;
    let map = {}; try { map = JSON.parse((await kvGet(db, 'wkcsvc')) || '{}') || {}; } catch (e) { map = {}; } let mch = false;
    const V = (await db.prepare(`SELECT by, st, lines, m1a FROM fin_inv WHERE plan=? AND day=? ORDER BY CASE WHEN st='ok' AND by='خودکار' THEN 0 ELSE 1 END, no DESC`).bind(String(plan), day).all()).results;
    const RA = [], RP = []; V.forEach(v => { const m = v.m1a ? parse(v.m1a, null) : null; if (v.by === 'خودکار') RA.push(...(parse(v.lines, []) || [])); if (m && Array.isArray(m.lines)) RA.push(...m.lines); if (v.by !== 'خودکار' && v.st === 'ok') RP.push(...(parse(v.lines, []) || [])); });
    const LG = await wkuGet(db, plan, day); /* audit2 money W8: the unit ledger is the record of a work's service */
    L.forEach(l => { if (!l || !l.wkc) return; const cur = act(l.wkc), U = Object.values(LG[l.wk] || {}).filter(u => u.wkc === l.wkc && u.svc && byId[u.svc]).sort((a, b) => a.n - b.n);
      const z = U.length ? { svc: U[0].svc } : (LG[l.wk] ? null : RA.find(z => z && z.wk === l.wk && z.wkc === l.wkc && z.svc && byId[z.svc])); /* a day recorded before the ledger: its recorded line */
      /* audit2 money W9: the ACTIVE row a unit the ledger does not have is billed on (production's lookup: the active row of the name, the active row
         of the kv entry, the active Korean fallback; then the active row a live person's form gave the work) — also when the work's recorded units keep
         another row (a replaced row: the old row deactivated, a new active row of the same name added) */
      const pf = RP.find(y => y && y.wk === l.wk && y.svc && byId[y.svc]), nw = cur || (map[l.wkc] && on(byId[map[l.wkc]]) ? byId[map[l.wkc]] : null) || (l.wkf ? act(l.wkf) : null); /* W25: never the row a person's form gave the work (D2) */
      let s = z ? byId[z.svc] : nw, bor = false; if (!s && pf) s = byId[pf.svc];
      /* audit2 money W15 (verifier D1 / R3; design point 2): an assistant's extraction work no active row resolves, whose tooth was recorded on a SIBLING
         work (same session, another assistant — the tooth was given to this person): the recorded unit follows its tooth here (xlAuto), so the work keeps
         the service that unit was recorded with (an inactive row: wkna — only recorded units are billed, never a new one) instead of leaving the day as
         «never recorded» and losing the recorded unit */
      if (!s && l.wkt && wkBase(l.wk) !== String(l.wk)) { const T = String(l.wkt).split(',').filter(Boolean), has = u => T.includes(String(u.tt || '')) || (!u.tt && String(u.t || '').split(',').some(t => T.includes(t)));
        const y = Object.keys(LG).sort().filter(j => j !== l.wk && wkBase(j) === wkBase(l.wk)).map(j => Object.values(LG[j]).filter(u => Number(u.n) >= 1 && u.wkc === l.wkc && u.svc && byId[u.svc] && has(u)).sort((a, b) => a.n - b.n)[0]).find(Boolean);
        if (y) { s = byId[y.svc]; bor = true; } }
      if (cur && map[l.wkc] !== cur.id) { map[l.wkc] = cur.id; mch = true; }
      if (!s) { l.svc = ''; return; } l.svc = s.id; l.name = s.name; if (!cur || cur.id !== s.id) l.wkv = z || bor ? 1 : 2; if (!on(s) || !nw) l.wkna = 1; /* audit2 money W25 (verifier round 24, D2; production parity): no ACTIVE row of the work's own service (name, kv entry, Korean fallback) — only its recorded units are billed, a new unit stays off the automatic invoice with the lasting warning, even on an active row a person's form or an old record gave it */
      l.wkcur = cur ? cur.id : ''; if (nw && nw.id !== s.id) { l.wkns = nw.id; l.wknv = !cur || cur.id !== nw.id ? 2 : 0; } });
    if (mch) await kvSet(db, 'wkcsvc', JSON.stringify(map)).run();
  } } catch (e) { console.error('wkSvcFix', e && e.message); }
  L.forEach(l => { if (l) delete l.wkf; });
  r.wkMiss = L.filter(l => l && l.wkc && !l.svc).map(l => ({ wk: l.wk, wkn: l.wkn || l.name || '', qty: Number(l.qty) || 0 }));
  if (r.wkMiss.length) { console.error('wkSvcFix: works without a service row', plan, day, r.wkMiss.map(m => m.wkn).join(' / ')); r.lines = L.filter(l => !(l && l.wkc && !l.svc)); }
}
/* audit2 money R2 (#11): the consultant's global discount an invoice holds — the recorded gdT (capped by the invoice's own discount); an older invoice
   without it: «خودکار» = its whole discount, otherwise only a note in exactly the format pk1 writes (null = not known) */
function pk1T(v) { if (!v) return null; const D = (Number(v.discC) || 0) + (Number(v.discD) || 0);
  if (v.gdT !== null && v.gdT !== undefined && v.gdT !== '') return Math.max(0, Math.min(D, Number(v.gdT) || 0));
  if (v.by === 'خودکار') return D;
  const n = String(v.note || ''), i = n.lastIndexOf(PK1_TAG); if (i < 0) return null; const m = /^(?: \((.*)\))?: (\d+)(?= · |$)/.exec(n.slice(i + PK1_TAG.length));
  return m ? Math.max(0, Math.min(D, Number(m[2]))) : null; }
/* td2 #8: the cash discount of a plan for its automatic invoices — {pct, cap}: after the surgery day reception's «نقد جراحی با تخفیف» (surg.m52d: its
   amount is the cap), else a plan whose terms give the page's cash discount (j1DiscOn: 100% cash of the surgery part, the consultant's or reception's
   «نقدی کامل»); option 3 never has one. null = none */
async function td2CdPlan(db, plan) { const o = await getRow(db, plan); if (!o) return null; const d = parse(o.data, {}) || {}, sg = parse(o.surg, {}) || {};
  if (pl10Opt3(d)) return null;
  if (sg.m52d && typeof sg.m52d === 'object' && Number(sg.m52d.amt) > 0) return { pct: Number(sg.m52d.pct) > 0 ? Number(sg.m52d.pct) : 5, cap: Number(sg.m52d.amt) };
  if (j1DiscOn(d, Number(o.total) || 0)) { const pct = j1Pct(d.pay || {}); return pct > 0 ? { pct, cap: null } : null; }
  return null; }
const TD2_CDRE = / ?· ?تخفیف نقدی [\d.]+٪: \d+|^تخفیف نقدی [\d.]+٪: \d+ ?·? ?/g;
const TD2_HL = () => typeof TD1_HL !== 'undefined' ? TD1_HL : 'هیلینگ امانی'; /* the healing deposit (surgery/196) is refunded on return: never discounted */
/* td4: every healing deposit line, the re-implant one («هیلینگ امانی · کاشت مجدد», finance/reimplant-half-tariff.js) too — that one only for a new
   record (K: clinicIncomeKeys of the plan; its work key's record), an older one was discounted and stays so */
const td2HlLine = (l, K) => !!l && (l.name === TD2_HL() || (l.name === rhName(TD2_HL()) && (!K || K.has(String(String(l.wk || '').split('@')[1] || '').split('.')[0]))));
/* the cash discount amount an invoice row holds (its cd), 0 = none */
const td2CdA = v => { if (!v || !v.cd) return 0; const c = typeof v.cd === 'string' ? parse(v.cd, null) : v.cd; return c && typeof c === 'object' ? Math.max(0, Number(c.a) || 0) : 0; };
/* which recorded line is which: a day work by its own id, an implant by its tooth (xlAuto and the cover of a person's form) */
function xlLineId(l) { if (!l) return ''; if (l.ref) return String(l.ref); const m = /\| دندان (\S+)/.exec(String(l.why || '')); return m ? 't:' + m[1] : ''; }
/* gbr1: GBR units beyond one on a tooth (surgery day, s.icnt['gn:UR6'] = '2' → 1 extra; at most 20 per tooth; only teeth still selected) */
function gbrExtra(x) { if (!x || !x.icnt || typeof x.icnt !== 'object') return 0; const sel = Array.isArray(x.sel) ? x.sel : Object.keys(x.sel || {}).filter(k => x.sel[k]); let e = 0;
  sel.forEach(k => { if (!/^[UL][RL][1-8]$/.test(k)) return; const n = Math.min(20, parseInt(toEnD(String(x.icnt['gn:' + k] == null ? '' : x.icnt['gn:' + k])), 10) || 0); if (n > 1) e += n - 1; }); return e; }
/* td1 (owner, 2026-12-14): a surgery service goes to the doctor who did its units («قلم پزشک» / section assistant, p5Who), not always to the
   surgeon; implants and uncovering stay with the surgeon. td1Shares(ses, id, total, surgeon, payee, w8) → [[payee, qty]]: units (w8 = weight of
   a doctor's keys, e.g. GBR units) go to their doctor, what is left to the surgeon; a one-per-session service (total 1) goes to the doctor with most units. */
function td1Shares(ses, id, total, surgeon, payee, w8) { if (!total) return []; let w = null; try { w = p5Who(ses, id); } catch (e) { w = null; }
  const E = Object.entries(w || {}).filter(([, k]) => k && k.length); if (!E.length) return [[surgeon, total]];
  if (total === 1) { const top = E.slice().sort((a, b) => b[1].length - a[1].length)[0]; return [[payee(top[0]) || surgeon, 1]]; }
  const M = new Map(); let left = total; for (const [nm, keys] of E) { const q = Math.min(left, w8 ? w8(keys) : keys.length); if (q <= 0) continue; const p = payee(nm) || surgeon, k = p ? p.id : ''; const e = M.get(k) || [p, 0]; e[1] += q; M.set(k, e); left -= q; }
  if (left > 0) { const k = surgeon ? surgeon.id : '', e = M.get(k) || [surgeon, 0]; e[1] += left; M.set(k, e); } return [...M.values()]; }
/* td1 (owner, 2026-12-14): «GBR ستاره‌دار» — units marked with a star on the surgery day (icnt 'gs:'+tooth, at most the tooth's GBR units):
   the patient pays them as any GBR, but they are booked as their own service «GBR ستاره‌دار», always to the surgeon, out of the clinic's GBR counts */
const TD1_STAR = 'GBR ستاره‌دار';
/* td1 #15 (owner, 2026-12-14): the automatic invoice prices every service at the patient's own plan tariff (what the patient was quoted), so the
   cartable's «کل هزینه‌ی درمان» follows the plan; a service the plan has no tariff for keeps the service list price. td1Tp(d) → (sec, item) → price | '' */
const td1Num = v => Math.round(Number(String(v == null ? '' : v).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[^0-9]/g, '')) || 0);
function td1Tp(d) { const PS = (d && d.s && typeof d.s === 'object') ? d.s : {}; return (sec, it) => { const x = PS[sec]; if (!x) return '';
  const v = it === undefined ? x.price : it.startsWith('bp:') ? (x.bp || {})[it.slice(3)] : (x.ip || {})[it]; const n = td1Num(v); return n > 0 ? n : ''; }; }
function gbrUnits(x, k) { const ic = (x && x.icnt) || {}; return Math.max(1, Math.round(Number(String(ic['gn:' + k] || '').replace(/[^0-9]/g, '')) || 0)); }
function gbrStar(x, keys) { if (!x || !x.icnt || typeof x.icnt !== 'object') return 0; const sel = keys || (Array.isArray(x.sel) ? x.sel : Object.keys(x.sel || {}).filter(k => x.sel[k])); let n = 0;
  for (const k of sel) { const v = Math.round(Number(String(x.icnt['gs:' + k] || '').replace(/[^0-9]/g, '')) || 0); if (v > 0) n += Math.min(v, gbrUnits(x, k)); } return n; }
/* td2 (owner, 2026-12-17): surgery-day GBR without a tooth chart — the session's totals of GBR (n) and GBR* «ستاره‌دار» (s), and how many of each every
   doctor did: ses.s.gbr.gt = { n, s, by: { doctor: count }, sby: { doctor: count } } (the section's cnt = n + s, so the price is (n + s) × the GBR tariff).
   td2Gt(ses) → { n, s, by: [[doctor, count]], sby: [[doctor, count]] } with what no doctor was given added to the surgeon (ses.by); null = an older session
   (teeth + icnt gn: / gs:, billed as before). td2GtClean(gt) → the stored shape (whole numbers, at most 40 of each kind, 12 doctors) or null. */
const TD2_GMAX = 40;
const td2N = v => Math.max(0, Math.min(TD2_GMAX, Math.round(Number(toEnD(String(v == null ? '' : v)).replace(/[^0-9]/g, '')) || 0)));
function td2GtClean(g) { if (!g || typeof g !== 'object' || Array.isArray(g)) return null; const n = td2N(g.n), s = td2N(g.s);
  const map = (m, tot) => { const o = {}; let left = tot; for (const [k0, v] of Object.entries(m && typeof m === 'object' && !Array.isArray(m) ? m : {}).slice(0, 12)) { const k = tcut(k0, 60), q = Math.min(left, td2N(v)); if (!k || q <= 0) continue; o[k] = (o[k] || 0) + q; left -= q; } return o; };
  return Object.assign({ n, s, by: map(g.by, n), sby: map(g.sby, s) }, g.r === undefined || g.r === null || g.r === '' ? {} : { r: Math.min(n, td2N(g.r)) }, g.rs === undefined || g.rs === null || g.rs === '' ? {} : { rs: Math.min(s, td2N(g.rs)) }); } /* r: units of a re-implanted tooth (half tariff) */
function td2Gt(ses) { const x = ses && ses.s && ses.s.gbr, g = x && td2GtClean(x.gt); if (!g) return null; const sur = tcut(ses.by, 60);
  const L = (m, tot) => { const E = Object.entries(m).filter(([, q]) => q > 0), left = tot - E.reduce((a, [, q]) => a + q, 0); if (left > 0) { const e = E.find(([k]) => k === sur); if (e) e[1] += left; else E.push([sur, left]); } return E; };
  return { n: g.n, s: g.s, r: g.r || 0, rs: g.rs || 0, by: L(g.by, g.n), sby: L(g.sby, g.s) }; }
/* the section of a session that carries gt, made consistent for every other reader: no teeth, no jaw counts, no per-tooth GBR counts, cnt = n + s */
function td2GbrClean(ses) { try { const x = ses && ses.s && typeof ses.s === 'object' ? ses.s.gbr : null; if (!x || typeof x !== 'object' || x.gt === undefined) return;
  const g = td2GtClean(x.gt); if (!g || !(g.n + g.s)) { delete x.gt; if (g) { x.cnt = ''; x.sel = []; } return; }
  x.gt = g; x.sel = []; x.jc = { U: '', L: '' }; x.cnt = String(g.n + g.s);
  if (x.icnt && typeof x.icnt === 'object') Object.keys(x.icnt).forEach(k => { if (/^g[ns]:/.test(k)) delete x.icnt[k]; });
  if (ses.st && ses.st.gbr) { delete ses.st.gbr; if (!Object.keys(ses.st).length) delete ses.st; } } catch (e) { console.error('td2 gbr', e && e.message); } }
/* audit2 money (owner decision 2026-12-14, «یک دندان، یک ردیف»): on a day >= m1from a tooth (or sinus side / quadrant / area / impacted tooth) recorded with
   the same work in two sessions of the SAME day is one work: the first session in order bills it, a later session's repeat is left out of the day's works
   (so it is never billed twice) and a lasting warning names it — the manual fix (owner «هشدار + اصلاح دستی»). A new implant of a tooth: the same; a
   re-implant after a failure (rs ≠ new) is a deliberate second fixture and stays. The same work of the tooth on an EARLIER day: billed as recorded, only a
   warning (owner, 2026-12-14: «فقط هشدار»). a2Dedup(sg, day) → { M: session → its copy without the repeats, W: warnings }; a pure function of the record. */
const A2_SEC = { gbr: 'GBR', sin: 'سینوس', alv: 'آلوئولوپلاستی', fgg: 'FGG', surg: 'جراحی نهفته', ext: 'نسج سخت (کشیدن دندان)', pon: 'پوینتیک', exi: 'EXT IMPLANT' };
/* verifier round 1 (F1): the repeat a person's form holds is the one that stays (so the form never holds a work the day left out while the other
   session's copy is billed again); held: the work ids the live forms of the day link (a2Held). Each section's work code as finSuggest names it. */
const A2_SVC = { gbr: () => 'GBR 1', sin: k => /^o/.test(k) ? 'سینوس باز 1' : 'سینوس بسته', alv: () => 'آلوئولوپلاستی', fgg: () => 'FGG', surg: () => 'دندان نهفته', ext: () => 'EXT IMPLANT', pon: () => 'پوینتیک', exi: () => 'EXT IMPLANT' };
/* EXT IMPLANT (extraction with immediate implant, owner 2026-12-20) shares the service name of the older extraction code: its work is told apart by the
   key part «.ei» right after the session key (exiKb), never stripped by a2Base */
const EXI_K = '.ei', exiKb = (sk, kb) => sk + EXI_K + String(kb || sk).slice(String(sk).length);
const a2Base = w => String(w || '').replace(/#\d+$/, '').replace(/(\.(x|k)[0-9a-z]*)+$/, ''); /* verifier round 2 (F5): every per-doctor / per-kind part */
/* verifier round 3 (F6): how many units the live forms hold of each work (lines + free marks), by its base id */
async function a2Held(db, plan, day) { const H = new Map(); try { (await db.prepare("SELECT lines, fr FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by<>'خودکار'").bind(String(plan), String(day)).all()).results
  .forEach(v => [].concat(parse(v.lines, []) || [], parse(v.fr, []) || []).forEach(z => { if (z && z.wk) { const b = a2Base(z.wk); H.set(b, (H.get(b) || 0) + (Number(z.qty) || 0)); } })); } catch (e) { }
  /* what is held under the extraction's service name counts for its older name too */
  try { const nw = 's:c' + wkH(normN(TD2_EXT)) + '@', od = 's:c' + wkH(normN(TD2_EXT_OLD)) + '@';
    [...H.keys()].forEach(k => { if (k.startsWith(nw)) { const o = od + k.slice(nw.length); H.set(o, (H.get(o) || 0) + (H.get(k) || 0)); } }); } catch (e) { }
  return H; }
function a2Dedup(sg, day, held) {
  const M = new Map(), W = [], prev = {}, on = v => Array.isArray(v) ? v.map(String) : v && typeof v === 'object' ? Object.keys(v).filter(k => v[k]) : [], H = held instanceof Map ? held : new Map();
  const fa = s => String(s).replace(/\d/g, c => '۰۱۲۳۴۵۶۷۸۹'[c]), lbl = k => fa(String(k).replace(/^[ocw]:?/, '')), jd = ses => { try { return ux2J(tehranDay(ses.at)); } catch (e) { return tehranDay(ses.at); } };
  const S = (sg && sg.sessions) || [], keysOf = ses => { const R = []; Object.entries((ses && ses.imp) || {}).forEach(([k, m]) => { if (!m || !XL_RS[m.rs] || m.rs === 'new') R.push(['imp', 'sel', k]); });
    const X = (ses && ses.s) || {}; Object.keys(A2_SEC).forEach(id => { const x = X[id]; if (!x) return; ['sel', 'isel'].forEach(f => on(x[f]).forEach(k => R.push([id, f, k]))); }); return R; };
  const wkOf = (id, k, ses) => id === 'imp' ? ['t:' + k + '@' + wkSK(ses)] : [A2_SVC[id](k)].concat(id === 'gbr' ? [TD1_STAR] : []).map(n => 's:c' + wkH(normN(n)) + '@' + wkSK(ses) + (id === 'exi' ? EXI_K : '')); /* verifier round 2 (F4): a starred GBR is the same tooth */
  /* owner decision 2026-12-14 («تعداد فک»): a jaw count (jc U / L, no tooth) of the same section in two sessions of the same day may be a repeat — both are
     billed (nothing is lost) and a lasting warning asks the accountant to check */
  const JC = {}; S.forEach((ses, i) => { if (!ses || ses.arc || !ses.at || tehranDay(ses.at) !== day) return; const X = ses.s || {};
    Object.keys(A2_SEC).forEach(id => { const jc = (X[id] || {}).jc || {}; ['U', 'L'].forEach(j => { if (!(parseInt(toEnD(String(jc[j] == null ? '' : jc[j])), 10) > 0)) return; const q = id + '|' + j;
      if (JC[q]) W.push('«' + A2_SEC[id] + '» با تعداد فک ' + (j === 'U' ? 'بالا' : 'پایین') + ' در جلسه‌ی ' + fa(ses.n || i + 1) + ' و جلسه‌ی ' + fa(JC[q]) + ' همان روز ثبت شده؛ هر دو حساب شد — اگر تکراری است، دستی اصلاح کنید'); else JC[q] = ses.n || i + 1; }); }); });
  /* td2: GBR / GBR* recorded as totals (no teeth) in two sessions of the same day — both billed, a lasting warning asks the accountant to check */
  { const GT = []; S.forEach((ses, i) => { if (!ses || ses.arc || !ses.at || tehranDay(ses.at) !== day) return; const g = td2Gt(ses); if (g && g.n + g.s > 0) GT.push(ses.n || i + 1); });
    if (GT.length > 1) W.push('«GBR» با تعداد کل در جلسه‌های ' + GT.map(fa).join(' و ') + ' همان روز ثبت شده؛ همه حساب شد — اگر تکراری است، دستی اصلاح کنید'); }
  const OC = {}, ord = []; S.forEach((ses, i) => { if (!ses || ses.arc || !ses.at) return; const d = tehranDay(ses.at); if (d > day) return; const R = keysOf(ses);
    if (d < day) { R.forEach(([id, , k]) => { const q = id + '|' + k; if (!prev[q]) prev[q] = jd(ses); }); return; }
    R.forEach(([id, f, k]) => { const q = id + '|' + k; if (!OC[q]) { OC[q] = []; ord.push(q); } OC[q].push({ ses, i, id, f, k }); }); });
  /* verifier round 3 (F6): units of a work now (its session's section: teeth / sides / areas + jaw counts + extra GBR units); a held count above what stays
     done means the form bills that occurrence — it is the one kept (then a held one, then the first) */
  const nOf = (id, ses) => { if (id === 'imp') return 1; const x = ((ses && ses.s) || {})[id] || {}, jc = x.jc || {}, n = v => parseInt(toEnD(String(v == null ? '' : v)), 10) || 0;
    return on(x.sel).length + on(x.isel).length + n(jc.U) + n(jc.L) + n(x.cnt) + (id === 'gbr' ? gbrExtra(x) : 0); };
  const NC = new Map(), nKey = o => (o.id === 'imp' ? o.k : o.id) + '@' + wkSK(o.ses), nCur = o => NC.has(nKey(o)) ? NC.get(nKey(o)) : (NC.set(nKey(o), nOf(o.id, o.ses)), NC.get(nKey(o)));
  const hq = o => wkOf(o.id, o.k, o.ses).reduce((a, w) => a + (H.get(w) || 0), 0);
  const drop = new Map(); ord.forEach(q => { const L = OC[q], x0 = L[0], nm = x0.id === 'imp' ? 'ایمپلنت' : A2_SEC[x0.id];
    if (prev[q]) W.push('«' + nm + '» دندان/ناحیه‌ی ' + lbl(x0.k) + ' در روز ' + prev[q] + ' هم ثبت شده؛ احتمالاً تکراری است — حساب شد، بررسی کنید');
    if (L.length < 2) return; const keep = L.find(o => hq(o) > nCur(o) - 1) || L.find(o => hq(o) > 0) || L[0], nk = keep.ses.n || keep.i + 1;
    L.forEach(o => { if (o === keep) return; NC.set(nKey(o), nCur(o) - 1); (drop.get(o.ses) || drop.set(o.ses, []).get(o.ses)).push(o);
      W.push('«' + nm + '» دندان/ناحیه‌ی ' + lbl(o.k) + ' در جلسه‌ی ' + fa(o.ses.n || o.i + 1) + ' دوباره ثبت شده (همان روز در جلسه‌ی ' + fa(nk) + ' هم هست)؛ یک بار حساب شد — اگر واقعاً دو بار انجام شده، دستی اضافه کنید'); }); });
  drop.forEach((L, ses) => { const c = Object.assign({}, ses, { imp: Object.assign({}, ses.imp || {}), s: Object.assign({}, ses.s || {}) });
    L.forEach(({ id, f, k }) => { if (id === 'imp') { delete c.imp[k]; return; } const x = c.s[id] = Object.assign({}, c.s[id]);
      x[f] = Array.isArray(x[f]) ? x[f].filter(z => String(z) !== k) : Object.assign({}, x[f], { [k]: false });
      if (x.st && typeof x.st === 'object' && x.st[k] !== undefined) { x.st = Object.assign({}, x.st); delete x.st[k]; } });
    M.set(ses, c); });
  return { M, W: [...new Set(W)] }; }
/* the suggested invoice lines of a patient's day: the day's works, the pontics of its surgery sessions and the typed «سایر خدمات» rows */
async function finSuggest0(db, req) {
  await m43Init(db); /* every brand group has its own service row */
  const r = await suggestDayWorkLines(db, req); if (!r || r.ok === false || !Array.isArray(r.lines)) return r;
  await addPonticLines(db, req, r);
  await addOtherServiceLines(db, req, r);
  return r;
}
/* surgery sessions and prosthesis steps of the day, with the patient and his balance */
async function suggestDayWorkLines(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const day = isDay(req.day) ? req.day : tehranDay(), s = await settings(db), d = parse(o.data, {}), h = d.h || {}, sg = parse(o.surg, {}) || {}, pr = parse(o.pros, null);
  if (rhDay(sg, day)) await reimplantHalfServices(db); /* re-implant: the half-tariff services and shares, before the catalog is read */
  const [sv, pe] = await db.batch([db.prepare('SELECT * FROM fin_svc WHERE active=1'), db.prepare('SELECT * FROM fin_payee WHERE active=1')]);
  const byName = n => sv.results.find(x => normN(x.name) === normN(n)), payee = n => { const k = normN(n); return k ? pe.results.find(p => normN(p.name) === k || (k.length > 3 && (normN(p.name).includes(k) || k.includes(normN(p.name))))) : null; };
  /* audit2 money W3: on a day >= m1from a work of one session (or log row) is never merged with the same service of another — each keeps its own line and key */
  const M1D = day >= await m1From(db);
  /* audit2 money W6: wkp — the person's name AS RECORDED in the session / log row (normalised) that the payee was looked up by; xlAuto keeps a recorded
     line's payee, amount and share when only the catalog lookup changed (same work, same wkp) */
  const wkP = n => typeof n === 'string' ? normN(n) : '';
  /* audit2 money W7: on a day >= m1from a work is recorded even when no ACTIVE service row has its name (svc '' here; wkSvcFix gives it the service of its
     recorded line, or another row, or lists it as unbilled with a warning) — never dropped silently; the work code wkc is the fixed name */
  /* td1 #15: price — the patient's plan tariff of the line (tp); a line with another price is a line of its own */
  const TP = td1Tp(d), out = [], add = (svc, qty, who, why, wkb, wkp, price) => { const x = byName(svc); if (!qty || (!x && !M1D)) return; const sid = x ? x.id : '', c = normN(svc), pr = price === undefined || price === null ? '' : price;
    const e = out.find(l => (M1D ? l.wkc === c : l.svc === sid) && l.payee === (who ? who.id : '') && (!M1D || (l.wkb === wkb && l.wkp === wkP(wkp))) && (l.price === undefined ? '' : l.price) === pr); if (e) e.qty += qty; else out.push(Object.assign({ svc: sid, name: x ? x.name : svc, qty, payee: who ? who.id : '', why, wkb, wkp: wkP(wkp) }, M1D ? { wkc: c } : {}, pr === '' ? {} : { price: pr, tp: 1 })); };
  const surgeon0 = payee(s.surgeon) || payee(TD2_SURG0) /* td2: the default surgeon */ || payee(h.doc), doc = payee(h.doc) || surgeon0; let surgeon = surgeon0;
  const DD = M1D ? a2Dedup(sg, day, await a2Held(db, o.id, day)) : null; /* audit2 money: one tooth, one record (a2Dedup) */
  let LGP = null, stop = null; /* All on X «لانگ»: longAoxPrices; stop: a surgery the patient did not go on with (surgStop) — what is left of the price is billed on that day, as a session without works */
  if (M1D && td2On(((d.s || {}).aox || {}).isel).concat(...(sg.sessions || []).map(x => td2On((((x && x.s) || {}).aox || {}).isel))).includes('t:long')) { const RC = {};
    (await db.prepare("SELECT wk, amt, why FROM wk_unit WHERE plan=? AND n>0 AND (wk LIKE 't:%' OR wk LIKE 's:%.lg')").bind(String(o.id)).all()).results.forEach(u => { RC[String(u.wk).replace(/^s:.*@(.+)\.lg$/, 'rest@$1')] = { amt: Number(u.amt) || 0, lg: / \| لانگ · /.test(String(u.why || '')) }; });
    const SS = (sg.sessions || []).map(x => x && DD.M.get(x) || x), m0 = await m1From(db), old = SS.filter(x => x && !x.arc && x.imp && tehranDay(x.at) < m0);
    /* a session of a day before the unit ledger: its recorded amounts are read from the invoices of that day */
    if (old.length) (await db.prepare("SELECT day, lines FROM fin_inv WHERE plan=? AND day<? AND st='ok'").bind(String(o.id), m0).all()).results.forEach(v => (parse(v.lines, []) || []).forEach(l => { const k = (/ \| دندان (\S+)/.exec(String((l && l.why) || '')) || [])[1], x = k && old.find(z => z.imp[k] && tehranDay(z.at) === v.day); if (x) RC['t:' + k + '@' + wkSK(x)] = { amt: Number(l.amt) || 0, lg: false }; }));
    if (sg.stopped && sg.stopped.at && SS.length) { const i = SS.findIndex(x => x && String(x.at) > String(sg.stopped.at)); stop = { at: sg.stopped.at, by: (SS[(i < 0 ? SS.length : i) - 1] || {}).by, s: {}, imp: {} }; SS.splice(i < 0 ? SS.length : i, 0, stop); }
    LGP = longAoxPrices(d, Object.assign({}, sg, { sessions: SS }), TP, RC, day); }
  for (const ses0 of (sg.sessions || []).concat(LGP && stop || [])) { const ses = DD && ses0 && DD.M.get(ses0) || ses0;
    if (!ses || ses.arc || tehranDay(ses.at) !== day) continue; /* fa1 N: a paper-course session (ses.arc) is already in the paper file's lines with its doctor share (m35Arc) — never on an invoice */
    surgeon =payee(ses.by) || surgeon0; const sk = wkSK(ses); /* audit2 money W1 R2: the session's own key (the work identity of its lines) */
    const BR = { it: 'هزینه جراحی ایتالیایی', ko: 'هزینه جراحی کره ای', sw: 'هزینه جراحی سویسی', rt: 'هزینه جراحی رووت', ir: 'هزینه جراحی ایرانی' }; /* m43c: every brand group on its own row */
    const AX = (S0 => { const x = S0.aox; return x && typeof x === 'object' ? td2On(x.sel) : []; })(ses.s || {}); /* td2 #3: an All on X fixture without a price group (typed by hand) → td2AoxG, never the plan's other brand */
    const AXP = td2AoxPrices(d, ses.s || {}, ses.imp || {}, TP) || {}, LX = (LGP && LGP.get(ses)) || { k: {}, rest: 0 }; /* td2 #3: «کره‌ای هم مجاز» — each Plus base at the price surgActual charges */
    Object.entries(ses.imp || {}).forEach(([k, m0]) => { const m = AX.includes(k) && !BR[(m0 && (m0.g || m0.br)) || ''] ? Object.assign({}, m0, { g: td2AoxG(d, sg) }) : m0; const nm = BR[(m && (m.g || m.br)) || ''] || BR[sg.brand || ''] || 'هزینه جراحی کره ای', x0 = byName(nm), x = x0 || (M1D ? null : byName('هزینه جراحی کره ای')); if (!x && !M1D) return; const rs = m && XL_RS[m.rs] ? m.rs : 'new';
      const g0 = (m && (m.g || m.br)) || sg.brand || '', spT = ((((d.s || {}).imp || {}).sp) || []), lb = LX.k[k], pp = lb ? lb.price : rs === 'new' && !(Array.isArray(spT) ? spT.includes(k) : spT && spT[k]) ? (AXP[k] !== undefined ? AXP[k] : TP('imp', 'bp:' + g0)) : ''; /* td1 #15: an ordinary new implant at the plan's brand tariff */
      /* audit2 money W7: the brand row asked for is the work code; without an active row of it the recorded line's service is kept (wkSvcFix), the
         Korean row is only the last fallback (with a warning) */
      out.push(Object.assign({ svc: x ? x.id : '', name: x ? x.name : nm, qty: 1, payee: surgeon ? surgeon.id : '', ...(pp === '' ? {} : { price: pp, tp: 1 }), ...(lb ? { lg: 1 } : {}), fee0: rs === 'new' ? 0 : 1, wkb: sk, wkp: wkP(ses.by), why: XL_RS[rs] + ' | ' + [m && m.b, m && m.sys].filter(Boolean).join(' ') + ' | ' + xlSize(m) + ' | دندان ' + k + (lb ? ' | لانگ · ' + lb.kind : '') }, M1D ? { wkc: normN(nm), wkf: x0 ? '' : normN('هزینه جراحی کره ای') } : {})); });
    if (LX.rest > 0) { add(TD2_MISC, 1, surgeon, 'مانده‌ی مبلغ جراحی All on X | لانگ · مانده‌ی مبلغ', sk + '.lg', ses.by, LX.rest); const e = out.find(l => l.wkb === sk + '.lg'); if (e) Object.assign(e, { fee0: 1, lg: 1 }); } /* no doctor share: every implant has its own */
    const S = ses.s || {}, cnt = k => { /* ord1 */ const x = S[k]; if (!x) return 0; const n = Array.isArray(x.sel) ? x.sel.length : Object.values(x.sel || {}).filter(Boolean).length, jc = x.jc || {}; return n + (parseInt(toEnD(jc.U), 10) || 0) + (parseInt(toEnD(jc.L), 10) || 0) + (parseInt(toEnD(x.cnt), 10) || 0); };
    /* td1 (owner, 2026-12-14) + audit2 money: each doctor's share of a section is its own work — the surgeon's share keeps the session key (as before),
       another doctor's gets the session key + .x<his name> (as the extraction lines, finance/024); wkp = the name the payee was found by */
    const kbOf = w => !M1D || !w || !surgeon || w.id === surgeon.id ? sk : sk + '.x' + wkH(normN(w.name)), wpOf = w => !w || !surgeon || w.id === surgeon.id ? ses.by : w.name;
    const G2 = td2Gt(ses); /* td2: the session's GBR / GBR* totals split per doctor (no teeth); each doctor's units are his work, the starred ones «GBR ستاره‌دار» */
    if (G2) { G2.by.forEach(([nm, q]) => { const w = payee(nm) || surgeon; add('GBR 1', q, w, 'GBR', kbOf(w), wpOf(w), TP('gbr')); }); G2.sby.forEach(([nm, q]) => { const w = payee(nm) || surgeon; add(TD1_STAR, q, w, 'GBR ستاره‌دار', kbOf(w), wpOf(w), TP('gbr')); }); }
    else if (cnt('gbr')) { const st = gbrStar(S.gbr); td1Shares(ses, 'gbr', cnt('gbr') + gbrExtra(S.gbr) - st, surgeon, payee, K => K.length + gbrExtra({ sel: K, icnt: (S.gbr || {}).icnt }) - gbrStar(S.gbr, K)).forEach(([w, q]) => add('GBR 1', q, w, 'GBR', kbOf(w), wpOf(w), TP('gbr'))); if (st) add(TD1_STAR, st, surgeon, 'GBR ستاره‌دار (جراح)', kbOf(surgeon), wpOf(surgeon), TP('gbr')); } /* gbr1: + the extra GBR units typed per tooth on the surgery day; td1: per doctor */
    const sin = S.sin && Array.isArray(S.sin.isel) ? S.sin.isel : []; const sinW = re => { const K = sin.filter(k => re.test(k)), ses2 = Object.assign({}, ses, { s: Object.assign({}, S, { sin: Object.assign({}, S.sin, { sel: [], isel: K }) }) }); return td1Shares(ses2, 'sin', K.length, surgeon, payee); }; /* td1 #15 (owner, 2026-12-14): one line per side (×count), as the plan prices it */
    const td1U = id => { const x = S[id]; if (!x) return 0; const on = v => Array.isArray(v) ? v.length : Object.values(v || {}).filter(Boolean).length; return cnt(id) + on(x.isel); }; /* units of a section: teeth / quadrants / areas (+ jaw counts) */
    sinW(/^o/).forEach(([w, q]) => add('سینوس باز 1', q, w, 'سینوس', kbOf(w), wpOf(w), TP('sin', 'o'))); sinW(/^c/).forEach(([w, q]) => add('سینوس بسته', q, w, 'سینوس', kbOf(w), wpOf(w), TP('sin', 'c')));
    td1Shares(ses, 'alv', td1U('alv'), surgeon, payee).forEach(([w, q]) => add('آلوئولوپلاستی', q, w, 'آلوئولوپلاستی', kbOf(w), wpOf(w), TP('alv'))); td1Shares(ses, 'fgg', td1U('fgg'), surgeon, payee).forEach(([w, q]) => add('FGG', q, w, 'FGG', kbOf(w), wpOf(w), TP('fgg')));
    td1Shares(ses, 'exi', td1U('exi'), surgeon, payee).forEach(([w, q]) => add('EXT IMPLANT', q, w, 'EXT IMPLANT (کشیدن و کاشت فوری)', M1D ? exiKb(sk, kbOf(w)) : kbOf(w), wpOf(w), TP('exi'))); /* each tooth at the plan's EXT IMPLANT tariff; the implant of the tooth is its own line */
    { const x = S.surg || {}, on = v => Array.isArray(v) ? v : Object.keys(v || {}).filter(k => v[k]), I = on(x.isel), rest = td1U('surg') - I.length; /* impacted canine (c:) / wisdom (w:) each at its own plan tariff */
      for (const kd of ['c', 'w']) { const K = I.filter(k => k.startsWith(kd + ':')); if (!K.length) continue; const ses2 = Object.assign({}, ses, { s: Object.assign({}, S, { surg: Object.assign({}, x, { sel: [], isel: K }) }) }); td1Shares(ses2, 'surg', K.length, surgeon, payee).forEach(([w, q]) => add('دندان نهفته', q, w, 'جراحی نهفته', kbOf(w) + (M1D ? '.k' + kd : ''), wpOf(w), TP('surg', kd))); } /* merge review: each kind its own work (a canine never takes a wisdom tooth's recorded unit) */
      if (rest > 0) { const ses2 = Object.assign({}, ses, { s: Object.assign({}, S, { surg: Object.assign({}, x, { isel: [] }) }) }); td1Shares(ses2, 'surg', rest, surgeon, payee).forEach(([w, q]) => add('دندان نهفته', q, w, 'جراحی نهفته', kbOf(w), wpOf(w))); } } /* td1 #15: × the units (each quadrant / area / tooth), each doctor his own */
    if (Number(ses.hl) > 0) add(TD1_HL, Math.round(Number(ses.hl)), null, 'هیلینگ امانی (فقط پایه)', sk, ses.by, TP('imp', 'ioh') || td1Num((((s || {}).prices || {}).io_heal || {}).price) || ''); /* td2: no plan tariff → the settings «هیلینگ · هر واحد» */ /* td1 #16: the healings closed, clinic income, refunded on return (surgery/196); audit2: the session's own work */
    /* td3 (owner, 2026-12-20): uncovery — one for every implant unit placed in the session (implants, All on X and overdenture bases, as the patient's
       cost counts them), at the patient's plan tariff (pay.unc); the surgeon's share for the same count. A plan without that tariff: the service
       list price (td1 #15, as every service without a plan tariff). */
    { const im = ses.imp && typeof ses.imp === 'object' ? Object.keys(ses.imp) : null, /* the implant teeth with a fixture recorded (a repeated one taken off by a2Dedup is not counted again) */ nu = sessionUncoveryUnits(ses, S, im);
      if (nu > 0) add('آنکاوری', nu, surgeon, 'آنکاوری', sk, ses.by, uncNum((d.pay || {}).unc) || '');
      /* re-implant: the surgery of that tooth at half tariff, its uncovery and healing too (finance/reimplant-half-tariff.js) */
      if (M1D) reimplantHalfMove(out, reimplantHalfUnits(ses, G2, { uncTeeth: im, uncP: uncNum((d.pay || {}).unc) || '', hlP: TP('imp', 'ioh') || td1Num((((s || {}).prices || {}).io_heal || {}).price) || '' }), { add, payee, surgeon, kbOf, wpOf, sk, TP }); }
    if (ses.sa) add('سدیشن 1', 1, payee(ses.sa), 'سدیشن', sk, ses.sa); if (ses.sa2) add('سدیشن 2', 1, payee(ses.sa2), 'سدیشن', sk, ses.sa2);
  }
  /* td4 #8: the doctor who uncovered gets his uncovery share on that day; the patient paid the uncovery with the surgery (clinic income), so this line
     has no amount. Only teeth of the visit sessions (a paper file's uncovery is in its own lines). td4 review: read ONLY from the uncovery-share record
     of this day (one per base and life, finance/surgeon-day-fees.js) */
  { const G = new Map(), R = await uncRecsOn(db, o.id, day), L = uncLives(sg);
    for (const r of R.sort((a, b) => a.tooth < b.tooth ? -1 : a.tooth > b.tooth ? 1 : 0)) { const x = L.find(z => z.k === r.tooth && z.life === r.life); if (!x) continue;
      const rh = reimplantTeeth(x.ses).includes(r.tooth) ? 1 : 0, by = String(r.by || ''), g = rh + '|' + by; /* a re-implanted base: the half service's share (td3 #15) */
      if (!G.has(g)) G.set(g, { by, rh, K: [] }); G.get(g).K.push(r.tooth); }
    G.forEach(({ by, rh, K }) => { const nm = rh && byName(rhName('آنکاوری')) ? rhName('آنکاوری') : 'آنکاوری', xu = byName(nm); if (!xu && !M1D) return; const w = payee(by) || surgeon0;
      out.push(Object.assign({ svc: xu ? xu.id : '', name: xu ? xu.name : nm, qty: K.length, payee: w ? w.id : '', price: 0, amtFix: 0, shOnly: 1,
        why: 'سهم آنکاوری دندان ' + K.join('، ') + (rh ? ' · کاشت مجدد' : '') + ' (هزینه با جراحی گرفته شده)', wkb: 'U' + wkH(day + '|' + normN(by) + (rh ? '|rh' : '')), wkp: wkP(by) }, M1D ? { wkc: normN(nm) } : {})); }); }
  /* audit2 #3 (raw 28): a pros.log row only says which stage the patient is in (an uncovery appointment done → «impr», prosSet, m61 «مرحله‌ی بعد», undo …);
     it is billed only on a day with a real prosthesis session (pr.sess, not «سایر»). A typed session (pk4) is billed by its own lines (surgery/024),
     an older session without a type keeps the lines it had; a day with no session bills no prosthesis work. */
  const prReal = !!(pr && Array.isArray(pr.sess) && pr.sess.some(z => z && z.work && z.work !== 'other' && tehranDay(z.at) === day)) || (pr && day < await m1From(db)); /* audit2 M1 review: a day before this release keeps its old lines */
  if (prReal && Array.isArray(pr.log)) { const F4 = await td4From(db) /* td4: an older step keeps its old payee (prosthesisDoctorOf) */, map = pr.map || {}, na = Object.values(map).filter(v => v === 'a').length || 1, np = Object.values(map).filter(v => v === 'p').length;
    pr.log.filter(l => l && tehranDay(l.at) === day && !A6_LOGN.test(String(l.note || '')) && !A2_NOBILL.test(String(l.note || ''))).forEach(l => { const who = payee(l.by) || prosthesisDoctorOf(pr, s, payee, l.at, F4, doc) /* td4: a step of the shared account → the prosthesis doctor of that day */, re = l.rep ? 'مجدد ' : '', lk = 'L' + wkH(l.at);
      if (l.k === 'impr') { add('قالبگیری ' + re + 'پایه', na, who, 'قالب‌گیری', lk, l.by); if (np) add('قالبگیری ' + re + 'پوینتیک', np, who, 'قالب‌گیری', lk, l.by); }
      if (l.k === 'deliv') { add('تحویل ' + re + 'پایه', na, who, 'تحویل پروتز', lk, l.by); if (np) add('تحویل ' + re + 'پوینتیک', np, who, 'تحویل پروتز', lk, l.by); }
      if (l.k === 'tryin') add('امتحان رزین', 1, who, 'امتحان پروتز', lk, l.by); if (l.k === 'rabt') add('امتحان رزین اباتمنت', 1, who, 'امتحان پروتز', lk, l.by); });
    out.forEach(l => { if (!/مجدد/.test(l.name) || l.init) return; const f0 = pr.log.find(z => z.k === (/قالبگیری/.test(l.name) ? 'impr' : 'deliv') && !z.rep), w = (f0 && payee(f0.by)) || prosthesisDoctorOf(pr, s, payee, f0 && f0.at, F4, doc); if (w) l.init = w.id; }); }
  const bal = await db.prepare('SELECT COALESCE(SUM(dr-cr),0) b FROM fin_line WHERE live=1 AND acc=? AND party=?').bind('1106', partyOfPlan(o.id)).first();
  return Object.assign({ ok: true, lines: out, patient: { plan: o.id, name: o.name || '', nid: o.nid || h.nid || '', phone: h.phone || '', doc: h.doc || '' }, balance: bal.b }, DD && DD.W.length ? { a2dup: DD.W } : {});
}
/* the pontics of the day's surgery sessions (an error adds nothing) */
async function addPonticLines(db, req, r) {
  try {
    const o = await getRow(db, req.id); if (!o) return; const day = isDay(req.day) ? req.day : tehranDay(), sg = parse(o.surg, {}) || {}, d = parse(o.data, {}) || {}, h = d.h || {}, s = await settings(db);
    let n = 0, by = '', pk = ''; const M1D = day >= await m1From(db), G = []; /* audit2 money W3: a day >= m1from — one pontic line per session (its own doctor and key) */
    const DDp = M1D ? a2Dedup(sg, day, await a2Held(db, o.id, day)) : null;
    for (const ses0 of (sg.sessions || [])) { const ses = DDp && ses0 && DDp.M.get(ses0) || ses0; if (!ses || ses.arc || tehranDay(ses.at) !== day) continue; /* fa1 N */ const x = (ses.s || {}).pon; if (!x) continue; const k = Array.isArray(x.sel) ? x.sel.length : Object.values(x.sel || {}).filter(Boolean).length; if (k) { n += k; by = by || ses.by || ''; pk = pk || wkSK(ses); G.push({ n: k, by: ses.by || '', pk: wkSK(ses), ses }); } }
    if (!n) return;
    const [sv, pe] = await db.batch([db.prepare("SELECT * FROM fin_svc WHERE active=1"), db.prepare('SELECT * FROM fin_payee WHERE active=1')]);
    const svc = sv.results.find(x => normN(x.name) === normN('پوینتیک')); if ((!svc && !M1D) || r.lines.some(l => (svc && l.svc === svc.id) || l.wkc === normN('پوینتیک'))) return; /* audit2 money W7: a day >= m1from keeps the work without an active row (wkSvcFix) */
    const payee = nm => { const k = normN(nm); return k ? pe.results.find(p => normN(p.name) === k || (k.length > 3 && (normN(p.name).includes(k) || k.includes(normN(p.name))))) : null; };
    /* td1 (owner, 2026-12-14): each doctor's pontics (td1Shares) at the plan's pontic tariff (td1 #15); audit2 money W3: on a day >= m1from one line per
       session and doctor (the session's own doctor keeps the session key; another doctor: key .x<his name>), before it one line per doctor for the day */
    const w0 = payee(by) || payee(s.surgeon) || payee(h.doc), ppon = td1Tp(d)('pon'), T = new Map();
    for (const g of G) { const own = payee(g.by) || w0; for (const [w, q] of td1Shares(g.ses, 'pon', g.n, own, payee)) { const id = w ? w.id : '', other = !!(w && own && w.id !== own.id), kb = M1D ? (other ? g.pk + '.x' + wkH(normN(w.name)) : g.pk) : pk, k = (M1D ? kb : '') + '|' + id;
      const e = T.get(k) || { w, q: 0, kb, wp: other ? w.name : (M1D ? g.by : by) }; e.q += q; T.set(k, e); } }
    for (const e of T.values()) r.lines.push(Object.assign({ svc: svc ? svc.id : '', name: svc ? svc.name : 'پوینتیک', qty: e.q, payee: e.w ? e.w.id : '', why: e.w && w0 && e.w.id !== w0.id ? 'پوینتیک' : 'پوینتیک (جراح)', wkb: e.kb, wkp: typeof e.wp === 'string' ? normN(e.wp) : '' }, M1D ? { wkc: normN('پوینتیک') } : {}, ppon === '' ? {} : { price: ppon, tp: 1 })); /* audit2 money W6: wkp — see finSuggest0 */
  } catch (e) { }
}
/* «سایر خدمات» typed in the day's surgery sessions: one line per priced row, for the doctor who did it */
async function addOtherServiceLines(db, req, r) {
  try { const day = isDay(req.day) ? req.day : tehranDay(); if (!(day >= await m1From(db))) return; /* a day before the work identities: as it was */
    const o = await getRow(db, req.id); if (!o) return; const sg = parse(o.surg, {}) || {}, S = (sg.sessions || []).filter(x => x && !x.arc && Array.isArray(x.oth) && x.oth.length && tehranDay(x.at) === day); if (!S.length) return;
    const s = await settings(db), h = (parse(o.data, {}) || {}).h || {};
    const [sv, pe] = await db.batch([db.prepare('SELECT * FROM fin_svc WHERE active=1'), db.prepare('SELECT * FROM fin_payee WHERE active=1')]);
    const byName = n => sv.results.find(x => normN(x.name) === normN(n)), payee = n => { const k = normN(n); return k ? pe.results.find(p => normN(p.name) === k || (k.length > 3 && (normN(p.name).includes(k) || k.includes(normN(p.name))))) : null; };
    for (const ses of S) { const sk = wkSK(ses), X = Array.isArray(ses.othx) ? ses.othx : [];
      ses.oth.slice(0, 20).forEach((x, i) => { const t = String((x && x.t) || '').trim(), amt = Math.round(Number(x && x.amt) || 0); if (!t || !(amt > 0)) return; /* a row without an amount is free: nothing to bill */
        const xx = X[i] && typeof X[i] === 'object' ? X[i] : {}, n = otherServiceCount(xx);
        const nm = (t.startsWith(M45_GD) && byName(PK1_SVC) ? PK1_SVC : byName(t) ? byName(t).name : TD2_MISC), x0 = byName(nm), q = x.u || amt % n === 0 ? n : 1; /* td4 #5: a unit-priced row: n × the typed amount; an older row: its total split when it divides */
        const who = payee(xx.doc) || payee(ses.by) || payee(s.surgeon) || payee(TD2_SURG0) || payee(h.doc);
        r.lines.push({ svc: x0 ? x0.id : '', name: x0 ? x0.name : nm, qty: q, price: x.u ? amt : amt / q, tp: 1 /* the amount typed on the surgery day, priced like a plan tariff */, payee: who ? who.id : '',
          why: 'سایر خدمات: ' + tcut(t, 60) + (q !== n ? ' (' + n + ' عدد)' : '') + (Array.isArray(xx.teeth) && xx.teeth.length ? ' (' + xx.teeth.slice(0, 16).join('، ') + ')' : ''), wkb: sk + '.o' + i, wkp: normN(xx.doc || ses.by || ''), wkc: normN(nm) }); }); }
  } catch (e) { console.error('td2 oth', e && e.message); } }
/* a day inside the closed accounting period (finSet.lockDay) */
const dayClosed = async (db, day) => { const l = (await finSet(db)).lockDay || ''; return !!l && day <= l; };
/* the works of a patient's day as the automatic invoice would bill them: t = their amount (a recorded unit at its recorded amount), f = {doctor: share} */
async function dayWorkValue(db, plan, day) { await finInit(db); await xl3Init(db); await m1Init(db);
  const sug = await finSuggest(db, { id: plan, day }), LG = await wkuGet(db, plan, day), o = await getRow(db, plan), RD = pk2Redo(parse(o && o.surg, {}) || {}, day), r = { t: 0, f: {} };
  const [sv, fe] = await db.batch([db.prepare('SELECT id, price FROM fin_svc'), db.prepare('SELECT svc, payee, amount FROM fin_fee')]), P = {}, F = {}; sv.results.forEach(x => { P[x.id] = Number(x.price) || 0; }); fe.results.forEach(x => { F[x.svc + '|' + x.payee] = Number(x.amount) || 0; });
  for (const l of (sug && sug.lines) || []) { const q = Number(l.qty) || 0, who = String(l.sp || l.payee || ''), rd = (/#pk2:([A-Z]{2}\d)/.exec(String(l.why || '')) || [])[1]; if (!(q > 0)) continue;
    const pr = rd && RD[rd] ? Number(RD[rd].rp) || 0 : l.price !== undefined && l.price !== null && l.price !== '' ? Number(l.price) || 0 : P[l.svc] || 0, typed = /\.o\d+$/.test(String(l.wk || '')) || !!rd;
    const R = Object.values(LG[l.wk] || {}).filter(u => Number(u.n) >= 1 && u.svc === l.svc);
    for (let i = 0; i < q; i++) { const u = R[i], n = Math.min(1, q - i); if (!l.shOnly) r.t += (u && !typed ? Number(u.amt) || 0 : pr) * n;
      if (!l.fee0 && !rd && who) r.f[who] = (r.f[who] || 0) + (u && String(u.sp || u.payee || '') === who ? Number(u.fee) || 0 : F[l.svc + '|' + who] || 0) * n; } }
  r.t = Math.round(r.t); return r; }
/* a surgery session corrected inside the closed period: its invoice and books stay as they are — the person is told and an event is written.
   was: dayWorkValue before the correction. Returns the warning, '' when nothing billed changed */
async function closedDayWarning(db, plan, day, was, n, by, role) {
  const now = await dayWorkValue(db, plan, day), d = now.t - was.t, N = {}; (await db.prepare("SELECT id, name FROM fin_payee WHERE kind<>'clinic'").all()).results.forEach(p => { N[p.id] = p.name; });
  const W = [...new Set(Object.keys(was.f).concat(Object.keys(now.f)))].filter(k => N[k] && Math.round(now.f[k] || 0) !== Math.round(was.f[k] || 0)); if (!d && !W.length) return '';
  const say = fig => 'این جلسه (' + ux2J(day) + ') در دوره‌ی بسته‌ی حسابداری است: صورتحساب و دفتر آن روز عوض نشد.' + (d ? ' این اصلاح ' + ux2N(Math.abs(d)) + ' تومان ' + (d > 0 ? 'به مبلغ کارهای جلسه اضافه' : 'از مبلغ کارهای جلسه کم') + ' کرد که در حسابداری نیامد.' : '')
    + (W.length ? ' سهم پزشک هم عوض نشد: ' + W.map(k => { const x = Math.round((now.f[k] || 0) - (was.f[k] || 0)); return N[k] + (fig ? ' ' + ux2N(Math.abs(x)) + ' تومان ' + (x > 0 ? 'کمتر' : 'بیشتر') + ' از کار ثبت‌شده' : ''); }).join('، ') + '.' : '') + ' به حسابدار خبر بدهید.';
  await db.batch([fx7Ev(db, plan, 'surgFix', 'اصلاح جلسه‌ی ' + n + ' در دوره‌ی بسته: صورتحساب و دفتر عوض نشد', say(false), by, role), bump(db)]);
  return say(role === 'manager'); /* the shares themselves only for the manager */ }
async function finInvCalc(db, x) {
  const [sv, pe, fe] = await db.batch([db.prepare('SELECT * FROM fin_svc'), db.prepare('SELECT * FROM fin_payee'), db.prepare('SELECT * FROM fin_fee')]);
  const S = {}, P = {}, F = {}; sv.results.forEach(s => S[s.id] = s); pe.results.forEach(p => P[p.id] = p); fe.results.forEach(f => F[f.svc + '|' + f.payee] = f.amount);
  const lines = []; let err = '';
  for (const l of (Array.isArray(x.lines) ? x.lines : []).slice(0, 80)) {
    const s = S[l.svc], q = Math.max(0, Math.min(999, Number(String(l.qty).replace(/[^\d.]/g, '')) || 0)); if (!s || !q) continue;
    const p = P[l.payee] || null; if (s.rule !== 'clinic' && !p) { err = 'برای «' + s.name + '» پزشک یا همکار را انتخاب کنید.'; break; }
    if (s.rule === 'clinic' && !l.init) { err = 'برای «' + s.name + '» پزشک اولیه را انتخاب کنید.'; break; }
    const price = l.price !== undefined && l.price !== '' ? pAmt(l.price) : s.price, amt = l.amtFix !== undefined && l.amtFix !== '' && l.amtFix !== null ? pAmt(l.amtFix) : Math.round(price * q);
    const fee0 = l.fee0 ? 1 : 0, fx = l.feeFix !== undefined && l.feeFix !== '' && l.feeFix !== null ? pAmt(l.feeFix) : null, clin = !p || p.kind === 'clinic';
    const sp = clin && l.sp && P[l.sp] && P[l.sp].kind !== 'clinic' ? P[l.sp] : null; /* td4 #8: a clinic-income line still pays the doctor who did the work his share */
    const fee = fee0 || (clin && !sp) ? 0 : fx !== null ? fx : Math.round((F[s.id + '|' + (sp || p).id] || 0) * q);
    const ln = { svc: s.id, name: s.name, cat: /\.lg$/.test(String(l.wk || '')) ? 's' : s.cat /* the rest of an All on X «لانگ» is surgery income (and surgery part of the cash discount) */, qty: q, price, amt, payee: p ? p.id : '', pname: p ? p.name : 'کلینیک', fee, fee0, why: tcut(l.why, 160), init: tcut(l.init, 40), initName: P[l.init] ? P[l.init].name : '' };
    if (sp) { ln.sp = sp.id; ln.spn = sp.name; } if (l.ci && clin) ln.ci = 1; if (l.shOnly) ln.shOnly = 1;
    if (l.ref) ln.ref = tcut(l.ref, 60); /* the id of the day work behind this line (only when given) */
    if (l.wk) { ln.wk = tcut(l.wk, 120); if (l.wkn) ln.wkn = tcut(l.wkn, 200); if (typeof l.wkp === 'string') ln.wkp = tcut(l.wkp, 120); if (typeof l.wkc === 'string' && l.wkc) ln.wkc = tcut(l.wkc, 120); if (typeof l.wkl === 'string' && l.wkl) ln.wkl = tcut(l.wkl, 40); } /* audit2 money W1: the work this line stands for (finInvSave checks it) */
    if (fx !== null && clin && !sp) ln.xfee = fx; /* the Excel's «مبلغ کل» of a clinic row: report only, no journal */
    lines.push(ln);
  }
  if (err) return { err };
  const total = lines.reduce((a, l) => a + l.amt, 0), discC = pAmt(x.discC), parts = pAmt(x.parts), feeSum = lines.reduce((a, l) => a + l.fee, 0);
  let discD = pAmt(x.discD); if (discD > feeSum) return { err: 'تخفیف سهم پزشک بیشتر از جمع سهم پزشکان در این صورتحساب است.' };
  if (discC + discD > total) return { err: 'جمع تخفیف‌ها بیشتر از هزینه‌ی خدمات است.' };
  /* layer M5 (finance/076; replaces the first even split): the doctors' discount is shared only over lines with a doctor share; the remainder goes to the last of those */
  const L = lines.filter(l => (Number(l.fee) || 0) > 0), feeSumD = L.reduce((s, l) => s + l.fee, 0), dd = Number(discD) || 0;
  lines.forEach(l => { l.feeNet = Number(l.fee) || 0; });
  if (dd > 0 && feeSumD > 0) { let left = Math.min(dd, feeSumD);
    L.forEach((l, i) => { let s = i === L.length - 1 ? left : Math.round(dd * l.fee / feeSumD); s = Math.max(0, Math.min(s, l.fee, left)); l.feeNet = l.fee - s; left -= s; });
    for (const l of L.slice().reverse()) { if (left <= 0) break; const s = Math.min(l.feeNet, left); l.feeNet -= s; left -= s; } }
  return { lines, total, discC, discD, parts, net: total - discC - discD + parts, fees: lines.reduce((s, l) => s + l.feeNet, 0) };
}
/* finInvSave — one definition, contains layers, in the order they run: pk4 (prosthesis/118), pk2 (finance/116) and pk1 (finance/115) prepare the
   lines of an automatic invoice (each one: an error is only logged); M5 / M7 (finance/076) checks the amounts and the closed cash day, maps the
   payments, and after the base drops the cache FX7_X and fixes transfers; invoices (the base) writes the invoice, its document and the payments. */
async function finInvSave(db, req, role) {
  if ((role === 'staff' || role === 'consultant') && req && req.by === 'خودکار') req = Object.assign({}, req, { by: role === 'staff' ? 'منشی' : 'مشاور' }); /* audit2 #4: only the server writes «خودکار» */
  try { if (req && req.inv && typeof req.inv === 'object') { delete req.inv.gdT; delete req.inv.cd; } } catch (e) { } /* audit2 money R2: gdT is written by pk1 only; td2 #8: cd by the td2 part only */
  /* pk4: the automatic invoice drops the price — put the typed amount of a prosthesis session (or 0 for a redo) back */
  try { const x = req && req.inv; if (req && req.by === 'خودکار' && x && Array.isArray(x.lines)) x.lines.forEach(l => { const m = /#pk4:amt=(\d+)/.exec(String(l && l.why || '')); if (m) { const a = Number(m[1]), q = Math.max(1, Number(l.qty) || 1); l.price = Math.round(a / q); l.amtFix = a; if (!a) l.fee0 = 1; } }); } catch (e) { console.error('pk4 finInvSave', e && e.message); }
  /* pk2: the automatic invoice drops the price — put the typed re-implant tariff back by tooth */
  try { const x = req && req.inv; if (req && req.by === 'خودکار' && x && x.plan && !String(x.plan).startsWith('x:') && Array.isArray(x.lines) && x.lines.some(l => l && /#pk2:/.test(String(l.why || '')))) {
    const o = await getRow(db, x.plan); const sg = o ? (parse(o.surg, {}) || {}) : {}, R = pk2Redo(sg, isDay(x.day) ? x.day : tehranDay());
    x.lines.forEach(l => { const m = /#pk2:([A-Z]{2}\d)/.exec(String(l.why || '')); if (m && R[m[1]] && (l.price === '' || l.price === undefined)) { l.price = R[m[1]].rp; l.qty = 1; l.fee0 = 1; } }); } } catch (e) { console.error('pk2 finInvSave', e && e.message); }
  /* pk1: the surgical guide line gets the consultant's price, and what is left of the consultant's global discount goes on the automatic invoice */
  try { const x = req && req.inv; if (req && req.by === 'خودکار' && x && x.plan && !String(x.plan).startsWith('x:')) {
    const o = await getRow(db, x.plan), d = o ? (parse(o.data, {}) || {}) : {}; const g = o && !req._cdOnly ? pk1Gd(d) : null, sg = o ? pk1Sgd(d) : null;
    if (sg && Array.isArray(x.lines)) { const sid = await pk1SgdSvc(db); x.lines.forEach(l => { if (l && l.svc === sid && (l.price === '' || l.price === undefined)) { l.price = sg.a; l.qty = sg.n; } }); }
    if (g) { const c = await finInvCalc(db, Object.assign({}, x, { discC: 0, discD: 0 })); if (!c.err && c.lines && c.lines.length) {
      await m1Init(db); const others = (await db.prepare(`SELECT id, discC, discD, note, by, gdT FROM fin_inv WHERE plan=? AND st='ok' AND (note LIKE ? OR gdT>0)`).bind(x.plan, '%' + PK1_TAG + '%').all()).results.filter(v => v.id !== x.id); /* audit2 #2 + review: every live invoice that kept the discount counts, whoever wrote it and on any day */
      /* audit2 money R2 (#11): only the global discount itself counts (gdT) — a person's own extra clinic / doctor discount on that invoice never uses up
         the consultant's discount; an older invoice without gdT keeps the old count (its whole discount) */
      const used = others.reduce((a, v) => a + (v.gdT !== null && v.gdT !== undefined && v.gdT !== '' ? pk1T(v) : (Number(v.discC) || 0) + (Number(v.discD) || 0)), 0), rem = Math.max(0, g.amt - used), total = c.total, feeSum = c.lines.reduce((a, l) => a + (l.fee || 0), 0);
      let dC = 0, dD = 0;
      if (rem > 0 && total > 0) { if (g.w === 'c') dC = Math.min(total, rem); else if (g.w === 'd') { dD = Math.min(feeSum, rem); dC = Math.min(total - dD, rem - dD); } else { dD = Math.min(feeSum, Math.round(rem * feeSum / total)); dC = Math.min(total - dD, rem - dD); } }
      x.discC = dC; x.discD = dD; x.gdT = dC + dD; const base = String(x.note || '').replace(new RegExp(' · ' + PK1_TAG + '[^·]*'), '').trim();
      x.note = dC + dD > 0 ? (base ? base + ' · ' : '') + PK1_TAG + (g.why ? ' (' + g.why + ')' : '') + ': ' + (dC + dD) : base; } } } } catch (e) { console.error('pk1 finInvSave', e && e.message); }
  /* td2 #8 (owner, 2026-12-17): the 5% cash discount of a patient who paid the surgery part 100% cash is a negative «تخفیف نقدی» row of the automatic
     invoice — part of its clinic discount (doctor shares untouched), so the invoices add up to what the patient paid. Taken of the surgery services of the
     invoice (less the consultant's global discount on it), cumulative over the plan's live invoices: all invoices together hold the page's rounded
     discount of all their surgery amounts (one plan, one rounding); xlAuto passes the clinic discount without the invoice's old cash discount. A recorded
     automatic invoice without it gets it only from the manager's rebuild or when the discount is given or changed (_cdOnly, cashDiscountInvoices); a new one, or one that holds it, always. */
  try { const x = req && req.inv; if (req && req.by === 'خودکار' && x && x.plan && !String(x.plan).startsWith('x:')) { await m1Init(db);
    const o0 = x.id ? await db.prepare('SELECT cd, gdT FROM fin_inv WHERE id=?').bind(String(x.id)).first() : null;
    if (req._cdOnly && o0) x.gdT = o0.gdT; /* only the cash discount changes: the consultant's global discount stays as recorded */
    if (!o0 || o0.cd || req._cdRe || req._cdOnly) { const P = await td2CdPlan(db, x.plan);
      x.note = String(x.note || '').replace(TD2_CDRE, '').trim();
      if (P) { const c = await finInvCalc(db, Object.assign({}, x, { discC: 0, discD: 0 })); if (!c.err) { const CK = await clinicIncomeKeys(db, String(x.plan));
        const sb = c.lines.filter(l => l.cat === 's' && !td2HlLine(l, CK)).reduce((a, l) => a + (Number(l.amt) || 0), 0), base = Math.max(0, sb - Math.min(sb, Math.max(0, Number(x.gdT) || 0)));
        if (base > 0) { const oth = ((await db.prepare("SELECT cd FROM fin_inv WHERE plan=? AND st='ok' AND cd IS NOT NULL AND id<>?").bind(x.plan, String(x.id || '')).all()).results || []).map(v => parse(v.cd, null)).filter(v => v && typeof v === 'object');
          const oa = oth.reduce((s, v) => s + (Number(v.a) || 0), 0), ob = oth.reduce((s, v) => s + (Number(v.b) || 0), 0);
          let cum = j1Rnd((ob + base) * P.pct / 100); if (P.cap !== null) cum = Math.min(cum, P.cap);
          const room = Math.max(0, c.total - pAmt(x.discC) - pAmt(x.discD)), a = Math.max(0, Math.min(room, cum - oa));
          x.cd = { a, b: base, p: P.pct }; if (a > 0) { x.discC = pAmt(x.discC) + a; x.note = (x.note ? x.note + ' · ' : '') + 'تخفیف نقدی ' + P.pct + '٪: ' + a; } } } } } } } catch (e) { console.error('td2 cd finInvSave', e && e.message); }
  /* M5 / M7 */
  await fx7Init(db); const x = req.inv || {};
  const e = fx7AmtList(x.pays, 'دریافت') || fx7AmtErr(x.discC, 'تخفیف کلینیک') || fx7AmtErr(x.discD, 'تخفیف پزشک') || fx7AmtErr(x.parts, 'فروش قطعات'); if (e) return { ok: false, error: e };
  const P = Array.isArray(x.pays) ? x.pays.filter(p => p && p.amount) : [];
  if (P.length && role !== 'accountant' && await fx7Closed(db, tehranDay())) return { ok: false, error: FX7_CLOSED(tehranDay()) };
  for (const p of P) if (p.kind === 'card' && !p.pos && !FIN1_ACC.includes(p.acct)) return { ok: false, error: 'کارتخوان (یا حساب کارت‌به‌کارت) را انتخاب کنید.' };
  const pays = []; for (const p of (Array.isArray(x.pays) ? x.pays : [])) pays.push(await fx7MapPay(db, fx7NoXfer(p)));
  let MOVED = null; /* audit2 money W1 R2: the old day / patient of a person's form that was moved (its automatic invoice is rebuilt after the save) */
  const out = await (async req => { /* invoices (base); it works on a copy of the request whose pays are the mapped ones */
  const x = req.inv || {}, set = await finSet(db), day = isDay(x.day) ? x.day : ''; let SUG = null; await m1Init(db);
  if (!day) return { ok: false, error: 'تاریخ صورتحساب را درست بنویسید.' };
  let plan = tcut(x.plan, 60), pname = tcut(x.pname, 120);
  if (plan) { const o = await getRow(db, plan); if (!o) return { ok: false, error: 'بیمار پیدا نشد.' }; pname = o.name || pname; }
  else { if (!pname) return { ok: false, error: 'نام بیمار را بنویسید.' }; plan = 'x:' + normN(pname).slice(0, 40) + ':' + String(x.phone || x.nid || '').replace(/[^\d]/g, '').slice(-10); }
  /* audit2 money W1 R2: a retried save of a new form (same sendId, the first answer lost) is answered «already saved» before any check — the stored
     first save must never count against its own retry (work-link quantity) */
  if (!x.id && x.sendId && await db.prepare('SELECT id FROM fin_inv WHERE id=?').bind(tcut(x.sendId, 60)).first()) {
    const pre = 'iv-' + tcut(x.sendId, 60).slice(0, 36) + '-', e = await invPaysOther(db, invNewPays(x, req.by, i => pre + i), pre, true); if (e) return { ok: false, error: e };
    return { ok: true, id: tcut(x.sendId, 60), dup: true }; }
  /* audit2 money W1 R2: a person's form moved to another day or patient. Its links belong to the works of its old day, so a move with any link or free
     mark is refused (never re-linked silently to a same-named work of the new day); a move without links is allowed and the old day's automatic
     invoice is rebuilt after the save (finInvSave's end), so nothing of the old day is left unbilled */
  if (x.id && req.by !== 'خودکار') { const o1 = await db.prepare('SELECT day, plan, m1a FROM fin_inv WHERE id=?').bind(String(x.id)).first();
    if (o1 && (o1.day !== day || o1.plan !== plan)) { const m = o1.m1a ? parse(o1.m1a, null) : null; MOVED = { day: o1.day, plan: o1.plan, rec: m && Array.isArray(m.lines) ? m.lines : [] };
      if ((Array.isArray(x.lines) ? x.lines : []).some(l => l && l.wk) || (Array.isArray(x.fr) ? x.fr : []).some(z => z && z.wk && wkQ(z.qty) > 0))
        return { ok: false, error: (o1.day !== day ? 'تاریخ' : 'بیمارِ') + ' این صورتحساب عوض شده ولی ردیف‌هایش به کارهای ثبت‌شده‌ی همان روز قبلی وصل‌اند (یا علامت «رایگان» دارد). برای روز دیگر صورتحساب تازه ثبت کنید؛ اگر واقعاً باید جابه‌جا شود، اول همه‌ی ردیف‌ها را «بدون کار (خدمت اضافه)» کنید و علامت‌های رایگان را بردارید.' }; } }
  if (role === 'staff' || role === 'consultant') { /* audit2 #4 (raw 37): reception / consultant write only today's form; of a recorded invoice only today's
       automatic one of the same patient and day. Each line's price is the recorded one (same service; its amount too when the quantity is unchanged) or
       the tariff — never the request's; only a service without a tariff (price 0, e.g. «خدمات ۳») takes the typed amount. */
    const td = tehranDay(); if (day !== td) return { ok: false, error: 'صورتحساب روزهای دیگر را فقط حسابدار ثبت یا ویرایش می‌کند.' };
    const o0 = x.id ? await db.prepare('SELECT by, day, plan, lines FROM fin_inv WHERE id=?').bind(String(x.id)).first() : null;
    if (o0 && (o0.by !== 'خودکار' || o0.day !== td || o0.plan !== plan)) return { ok: false, error: 'ویرایش صورتحساب ثبت‌شده فقط با حسابدار است.' };
    const SV = {}; (await db.prepare('SELECT id, price FROM fin_svc').all()).results.forEach(r => { SV[r.id] = Number(r.price) || 0; });
    const rec = o0 ? (parse(o0.lines, []) || []).filter(Boolean) : [], q0 = v => Math.max(0, Math.min(999, Number(String(v).replace(/[^\d.]/g, '')) || 0));
    /* audit2 M1 review: a service the server prices itself (guide, re-implant, prosthesis session: ids svpk*, tariff 0) is never free-priced — it takes the
       price of today's suggestion line of the same service, and without one only the accountant records it */
    try { SUG = plan.startsWith('x:') ? null : await finSuggest(db, { id: plan, day }); } catch (e) { SUG = null; }
    const sl = ((SUG && SUG.lines) || []).filter(Boolean).slice(); let bad = '';
    /* audit2 money W1 R2: on a day >= m1from a line takes only the recorded line of its own work (the same link, or both without one) — never the
       recorded price of another work of the same service and doctor */
    const M1S = day >= await m1From(db);
    x.lines = (Array.isArray(x.lines) ? x.lines : []).map(l => { if (!l || typeof l !== 'object') return l; const same = z => !M1S || String(z.wk || '') === String(l.wk || ''); let i = rec.findIndex(z => z.svc === l.svc && z.payee === l.payee && same(z)); if (i < 0) i = rec.findIndex(z => z.svc === l.svc && same(z));
      if (i >= 0) { const z = rec.splice(i, 1)[0]; return Object.assign({}, l, { price: z.price, amtFix: q0(l.qty) === Number(z.qty) ? z.amt : undefined }); }
      if (SV[l.svc] > 0) return Object.assign({}, l, { price: '', amtFix: undefined });
      if (/^svpk/.test(String(l.svc || ''))) { const k = sl.findIndex(z => z.svc === l.svc); if (k < 0) { bad = bad || String(l.svc); return l; } const z = sl.splice(k, 1)[0];
        const pz = z.price !== undefined && z.price !== '' ? Number(z.price) || 0 : 0, mz = /#pk4:amt=(\d+)/.exec(String(z.why || '')), az = z.amtFix !== undefined && z.amtFix !== '' ? Number(z.amtFix) : mz ? Number(mz[1]) : NaN;
        return Object.assign({}, l, { price: pz, amtFix: Number.isFinite(az) && q0(l.qty) === Number(z.qty) ? az : undefined }); }
      return l; });
    if (bad) return { ok: false, error: 'این خدمت را سامانه از کار انجام‌شده قیمت می‌گذارد؛ ثبت آن بدون کار امروز فقط با حسابدار است.' };
    /* audit2 M1 review: the discounts stay the recorded ones; only the 5% cash discount the owner allows reception can be added on top */
    { const cap = (o0 ? (await db.prepare('SELECT discC, discD FROM fin_inv WHERE id=?').bind(String(x.id)).first()) : null) || { discC: 0, discD: 0 }, c0 = await finInvCalc(db, x); /* the discounts as the invoice will store them */
      const lim = (Number(cap.discC) || 0) + (Number(cap.discD) || 0) + (c0.err ? 0 : Math.round((c0.total || 0) * 0.05)), dd = c0.err ? 0 : (Number(c0.discC) || 0) + (Number(c0.discD) || 0);
      if (dd > lim) return { ok: false, error: 'تخفیف بیش از ۵٪ نقدی را فقط حسابدار ثبت می‌کند.' }; } }
  if (role === 'staff' || role === 'consultant') { /* sec8 X1 */ let z = new Set(); try { const sg = plan.startsWith('x:') ? null : (SUG || await finSuggest(db, { id: plan, day })); z = new Set(((sg && sg.lines) || []).filter(l => l && l.fee0).map(l => l.svc)); } catch (e) { }
    x.lines = (Array.isArray(x.lines) ? x.lines : []).map(l => Object.assign({}, l, { feeFix: undefined, fee0: l && z.has(l.svc) ? 1 : 0 })); }
  /* audit2 money W1 (owner decision): a person's form on a day >= m1from links each line to one recorded work of that plan and day (wk) or to none
     (an extra service). The server checks every link against the works of the day (an unknown / gone work is refused), the quantity against what the
     other live forms of the day hold, and keeps the works removed on purpose as free (fr). The page's own wkn / ref and any other stored field are
     never taken from the request. Days before m1from: no links (as before). */
  let FR = null; const WKON = req.by !== 'خودکار' && !plan.startsWith('x:') && day >= await m1From(db);
  if (req.by !== 'خودکار') {
    x.lines = (Array.isArray(x.lines) ? x.lines : []).map(l => { if (!l || typeof l !== 'object') return l; const z = Object.assign({}, l); delete z.wkn; delete z.wkp; delete z.wkc; /* audit2 money W6 / W7: only xlAuto records wkp and wkc */ if (WKON) delete z.ref; if (!WKON || typeof z.wk !== 'string' || !z.wk) delete z.wk; return z; });
    if (WKON) {
      let sg = null; try { sg = SUG || await finSuggest(db, { id: plan, day }); } catch (e) { sg = null; }
      if (!sg || !sg.ok) return { ok: false, error: 'کارهای ثبت‌شده‌ی این روز خوانده نشد؛ دوباره امتحان کنید.' };
      const W = {}; (sg.lines || []).forEach(l => { if (l && l.wk && Number(l.qty) > 0) W[l.wk] = l; });
      const say = k => { const t = /^t:([^#@]+)/.exec(k); return t ? 'دندان ' + t[1] : /^w:/.test(k) ? 'کار امروز' : 'خدمت'; };
      const me = String(x.id || tcut(x.sendId, 60) || ''), oth = (await db.prepare(`SELECT id, no, lines, fr FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by<>'خودکار' ORDER BY no`).bind(plan, day).all()).results.filter(v => v.id !== me);
      /* audit2 money W5 (defect 2): what the other forms hold includes the units their extra units cover on a sibling work (wkCover) — so a unit
         already held that way is never linked (billed) a second time */
      const HA = {}; oth.forEach(v => wkEach(v, (k, n) => { HA[k] = (HA[k] || 0) + n; })); const WQ = {}; Object.keys(W).forEach(k => { WQ[k] = Number(W[k].qty) || 0; });
      { const o0 = x.id ? await db.prepare('SELECT lines FROM fin_inv WHERE id=?').bind(String(x.id)).first() : null; wklSet(x.lines, o0 ? parse(o0.lines, []) || [] : []); } /* audit2 money W11: each linked line's own key (W17: before the placement below) */
      /* audit2 money W16 (CV): an extra unit covers the sibling that does the tooth it was recorded for (the ledger: a unit of k on a tooth k no longer does).
         W17 (D2): the ledger as this save will leave it (wkPlan) and only the units the OTHER forms hold — the forms whose extra units HA counts */
      const PL = await wkPlan(db, plan, day, x, oth, sg), OI = new Set(oth.map(v => String(v.id)));
      /* W20 (owner policy P1 / P2): the other forms' extra held units (wkPlace HW, the placement this save leaves) cover only the exact tooth; a work's
         held units are only those its forms hold for its own teeth — an extra unit of another form (its tooth taken out) never blocks a done tooth */
      const HWO = (PL ? PL.HW : []).filter(w => OI.has(wkHOwner(w.h))), HOI = HWO.filter(w => w.j);
      const CV = wkCover(WQ, HA, j => !wkTyped(W[j]), k => HOI.filter(x => x.k === k).map(x => x.j), k => HWO.filter(w => w.k === k).length), held = {}; Object.keys(W).forEach(k => { const n = (CV.rep[k] || 0) + (CV.cov[k] || 0); if (n) held[k] = n; });
      const mine = {}; let bad = '';
      x.lines.forEach(l => { if (bad || !l || !l.wk) return; const w = W[l.wk]; if (!w) { bad = 'یک ردیف به کاری پیوند خورده که در کارهای ثبت‌شده‌ی این بیمار در این روز نیست (' + say(l.wk) + '). کار درست را از فهرست «کار» انتخاب کنید یا «بدون کار (خدمت اضافه)» را بزنید.'; return; }
        l.wkn = w.wkn; if (l.svc) mine[l.wk] = (mine[l.wk] || 0) + wkQ(l.qty); });
      if (bad) return { ok: false, error: bad };
      /* audit2 money W1 R2: a free mark is a 100% discount on that work — only the accountant (or the manager) sets one; reception and the consultant
         remove a linked line back to the automatic invoice only */
      if (role !== 'accountant' && role !== 'manager' && (Array.isArray(x.fr) ? x.fr : []).some(z => z && typeof z === 'object' && wkQ(z.qty) > 0)) return { ok: false, error: 'علامت «رایگان» (کار بدون هزینه) را فقط حسابدار می‌گذارد؛ ردیف را با «برگشت به صورتحساب خودکار» بردارید.' };
      const F = {}; for (const z of (Array.isArray(x.fr) ? x.fr : []).slice(0, 80)) { if (!z || typeof z !== 'object') continue; const k = String(z.wk || ''), n = wkQ(z.qty); if (!n) continue;
        if (!W[k]) return { ok: false, error: 'کاری که «رایگان» علامت خورده (' + say(k) + ') در کارهای ثبت‌شده‌ی این روز نیست؛ علامت آن را بردارید.' }; F[k] = (F[k] || 0) + n; mine[k] = (mine[k] || 0) + n; }
      /* audit2 money W20 (owner policy P2): a form that ALREADY holds more units of a work than are free (a tooth taken out of the work or given to another
         assistant after the form was saved — it keeps billing them, with a lasting warning) may be saved again keeping or lowering that quantity; a save
         that adds such an extra unit is refused */
      const OM = {}; if (x.id) { const o1 = await db.prepare('SELECT by, lines, fr FROM fin_inv WHERE id=?').bind(String(x.id)).first(); if (o1 && o1.by !== 'خودکار') wkEach(o1, (k, n) => { OM[k] = (OM[k] || 0) + n; }); }
      /* audit2 money W21 (verifier round 20) / W23 (owner policy P1', fixes the W20 «too strict» check): XA — this form's held units that stand for no
         tooth of their own work in the placement this save leaves (wkPlan HW, an identity cover included); XN / XO — its ORPHAN held units (wkView orf: the
         tooth no longer done in its work, covering nothing) after / before the save, on the same ledger. A save is refused only when it INCREASES the number
         of this form's orphans of a work (XN > XO) — a raise that takes a free done tooth while an existing orphan stays is accepted — or when it holds more
         units for the work's own teeth than are free (mine − XA > cap) */
      const XA = {}, XN = {}, XO = {}; if (PL) { PL.HW.forEach(w => { if (wkHOwner(w.h) !== PL.me) return; XA[w.k] = (XA[w.k] || 0) + 1; if (w.orf) XN[w.k] = (XN[w.k] || 0) + 1; });
        if (PL.old && PL.old.by !== 'خودکار') { const VO = await wkView(db, PL.LG, sg, wkuForms(PL.srt(PL.O.concat([{ h: PL.me, no: PL.myNo, lines: parse(PL.old.lines, []) || [], fr: parse(PL.old.fr, []) || [] }]))), { plan, day });
          VO.P.HW.forEach(w => { if (wkHOwner(w.h) === PL.me && w.orf) XO[w.k] = (XO[w.k] || 0) + 1; }); } }
      for (const k of Object.keys(mine)) { const w = W[k], all = Number(w.qty) || 0, cap = Math.max(0, all - (held[k] || 0)), xa = XA[k] || 0;
        if ((XN[k] || 0) > (XO[k] || 0)) return { ok: false, error: '«' + w.wkn + '»: با این ذخیره صورتحساب ' + (XN[k] || 0) + ' واحدِ ثبت‌شده از این کار را نگه می‌دارد که دندانش دیگر در این کار انجام نشده (پیش از این ذخیره ' + (XO[k] || 0) + ' واحد؛ این کار ' + all + ' واحد دارد'
          + (held[k] ? '؛ بعضی در صورتحساب دیگری از همین روز' : '') + '). تعداد را کم کنید یا کار درست را از فهرست «کار» انتخاب کنید.' };
        if (mine[k] - xa > cap && mine[k] > (OM[k] || 0)) { const g = wkGrp(k), sib = g ? Object.keys(W).find(j => j !== k && wkGrp(j) === g && (Number(W[j].qty) || 0) - (held[j] || 0) - (mine[j] || 0) > 0) : ''; /* audit2 money W5: the doer changed in the session */
          return { ok: false, error: 'تعداد «' + w.wkn + '» در این صورتحساب (' + mine[k] + (xa ? '، از جمله ' + xa + ' واحد که دندانش دیگر در این کار نیست' : '') + ') بیشتر از تعداد آزاد این کار است (' + cap + ' از ' + all + (held[k] ? '؛ بقیه در صورتحساب دیگری از همین روز' : '') + (OM[k] ? '؛ این صورتحساب پیش‌تر ' + OM[k] + ' واحد آن را داشت' : '') + ').' + (sib ? ' دستیار یا پزشکِ این کار در جلسه عوض شده؛ واحد اضافه را در فهرست «کار» به «' + W[sib].wkn + '» بدهید.' : '') }; } }
      const FA = Object.keys(F).map(k => ({ wk: k, qty: F[k], wkn: W[k].wkn })); FR = FA.length ? JSON.stringify(FA) : null;
      await wkuForm(db, plan, day, x, W, oth, PL); } }
  const c = await finInvCalc(db, x); if (c.err) return { ok: false, error: c.err };
  if (!c.lines.length && !c.parts && !FR) return { ok: false, error: 'دست‌کم یک خدمت یا فروش قطعه وارد کنید.' };
  const old = x.id ? await db.prepare('SELECT * FROM fin_inv WHERE id=?').bind(String(x.id)).first() : null;
  if (x.id && !old) return { ok: false, error: 'صورتحساب پیدا نشد.' };
  if (old && old.st === 'void') return { ok: false, error: 'این صورتحساب باطل شده است.' };
  if (old && set.lockDay && old.day <= set.lockDay) return { ok: false, error: 'دوره‌ی این صورتحساب بسته شده است.' };
  if (old && (role === 'staff' || role === 'consultant') && old.by !== 'خودکار') return { ok: false, error: 'ویرایش صورتحساب ثبت‌شده فقط با حسابدار است.' };
  if (old && req._cdOnly && String(x.at) !== String(old.at || '')) return { ok: false, again: 1, error: 'saved meanwhile' }; /* cashDiscountInvoices reads it again */
  /* x.at: when the invoice the form was opened from was saved; saved again since then by another form → refused, so that change is not erased */
  if (old && req.by !== 'خودکار' && x.at && String(x.at) !== String(old.at || '') && !(x.sendId && old.sid === tcut(x.sendId, 60))) return { ok: false, error: 'این صورتحساب بعد از باز شدن فرم عوض شده است؛ فرم را ببندید و دوباره باز کنید. چیزی ثبت نشد.' };
  const party = partyOfPlan(plan), id = old ? old.id : (tcut(x.sendId, 60) || uuid());
  /* an automatic rebuild that changes nothing leaves the invoice and its voucher as they are (no void and re-post) */
  if (old && req.by === 'خودکار' && old.by === 'خودکار' && !(Array.isArray(x.pays) && x.pays.length) && old.day === day && old.plan === plan && (old.pname || '') === pname && old.lines === JSON.stringify(c.lines)
    && ['total', 'discC', 'discD', 'parts', 'net', 'fees'].every(k => (Number(old[k]) || 0) === c[k]) && (old.note || '') === tcut(x.note, 500) && (old.nid || '') === tcut(x.nid, 20) && (old.phone || '') === tcut(x.phone, 30) && (old.pfile || '') === tcut(x.pfile, 30)
    && (old.doc ? !!(await db.prepare(`SELECT id FROM fin_doc WHERE id=? AND st<>'void'`).bind(old.doc).first()) : !c.net && !c.fees)) return { ok: true, id, same: true };
  if (!old && x.sendId && await db.prepare('SELECT id FROM fin_inv WHERE id=?').bind(id).first()) return { ok: true, id, dup: true };
  const inc = {}; c.lines.forEach(l => { const a = l.cat === 's' ? '4101' : l.cat === 'p' ? '4102' : '4105'; inc[a] = (inc[a] || 0) + l.amt; });
  const L = [];
  if (c.net > 0) L.push({ acc: '1106', dr: c.net, party, pname }); else if (c.net < 0) L.push({ acc: '1106', cr: -c.net, party, pname });
  if (c.discC + c.discD) L.push({ acc: '4201', dr: c.discC + c.discD, note: 'تخفیف کلینیک ' + c.discC + ' / پزشک ' + c.discD });
  Object.keys(inc).forEach(a => L.push({ acc: a, cr: inc[a] }));
  if (c.parts) L.push({ acc: '4103', cr: c.parts, note: 'فروش قطعات' });
  const fee = {}, fp = l => l.sp || l.payee; /* td4 #8: a clinic-income line's share is the doctor's (sp) */ c.lines.forEach(l => { if (l.feeNet > 0) fee[fp(l)] = (fee[fp(l)] || 0) + l.feeNet; });
  Object.keys(fee).forEach(pid => { const z = c.lines.find(l => fp(l) === pid) || {}, nm = (z.sp ? z.spn : z.pname) || ''; L.push({ acc: '5101', dr: fee[pid], party: 'd:' + pid, pname: nm }, { acc: '2103', cr: fee[pid], party: 'd:' + pid, pname: nm }); });
  /* xl2 */ const r = L.some(l => pAmt(l.dr) || pAmt(l.cr)) ? finPostOps(db, { day, desc: 'صورتحساب ' + pname + (x.note ? ' — ' + x.note : ''), src: 'inv', ref: id, by: req.by, lines: L }, set) : { ops: [], id: '' };
  if (r.error) return { ok: false, error: r.error };
  const ops = old && old.doc ? finVoidOps(db, old.doc, req.by, 'ویرایش صورتحساب') : [];
  ops.push(...r.ops);
  /* audit2 M1 review: a person's form that replaces the automatic invoice keeps what that invoice held (cov) — the lines the person removed or reduced
     are never billed again by a later automatic invoice of the day; an automatic invoice has none */
  const cov = req.by === 'خودکار' || WKON ? null : old && old.cov ? old.cov : old && old.by === 'خودکار' ? JSON.stringify((parse(old.lines, []) || []).filter(z => z && z.svc).map(z => ({ svc: z.svc, id: xlLineId(z), qty: Number(z.qty) || 0 }))) : null;
  /* audit2 money R6 (A): rt (see m1Init). A line of an in-place form whose identity was no current work when it was saved is the row the person typed
     again (a corrected tooth number), never the line of a work recorded later with that number; it keeps the mark on later saves while it stays on the
     form, so the meaning of a saved line never changes with the time a later session is saved */
  let rt = null;
  if (cov) { const cid = new Set((parse(cov, []) || []).map(z => String(z && z.id || '')).filter(Boolean)), o1 = new Set(old && old.rt ? parse(old.rt, []) || [] : []);
    let cur = null; try { const sg = SUG || (plan.startsWith('x:') ? null : await finSuggest(db, { id: plan, day })); if (sg && sg.ok) cur = new Set((sg.lines || []).filter(l => l && Number(l.qty) > 0).map(xlLineId).filter(Boolean)); } catch (e) { cur = null; }
    const R = new Set(); c.lines.forEach(l => { const k = xlLineId(l); if (k && !cid.has(k) && (o1.has(k) || (cur && !cur.has(k)))) R.add(k); }); rt = JSON.stringify([...R]); }
  /* audit2 money R2: m1a (see m1Init) is kept on every save; a person's form that replaces the automatic invoice in place keeps that invoice as recorded
     ({self:1}), so voiding the form restores it. gdT: an automatic save takes pk1's amount; a person's save keeps the recorded one */
  const m1a = req.by !== 'خودکار' && old && old.by === 'خودکار' ? JSON.stringify(Object.assign({ by: [] }, old.m1a ? parse(old.m1a, {}) || {} : { lines: parse(old.lines, []) || [], discC: Number(old.discC) || 0, discD: Number(old.discD) || 0, parts: Number(old.parts) || 0, note: old.note || '', pfile: old.pfile || '', cd: old.cd || null }, { self: 1 }))
    : old ? old.m1a || null : null;
  const gdT = req.by === 'خودکار' ? (x.gdT !== undefined && x.gdT !== null && x.gdT !== '' ? Number(x.gdT) || 0 : null) : old ? (old.gdT !== undefined && old.gdT !== null && old.gdT !== '' ? Number(old.gdT) : old.by === 'خودکار' && String(old.note || '').includes(PK1_TAG) ? pk1T(old) : null) : null;
  /* td2 #8: cd — an automatic save takes the td2 part's amount; a person's save keeps the recorded one */
  const cdV = req.by === 'خودکار' ? (x.cd && typeof x.cd === 'object' ? JSON.stringify(x.cd) : null) : old ? old.cd || null : null;
  ops.push(db.prepare(`INSERT OR REPLACE INTO fin_inv (id,no,day,plan,party,pname,nid,phone,pfile,lines,total,discC,discD,parts,net,fees,note,by,at,st,doc,cov,m1a,gdT,rt,fr,wkw,cd,sid) VALUES (?,${old ? '?' : m33NoNext('fin_inv')},?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'ok',?,?,?,?,?,?,?,?,?)`)
    .bind(...[id].concat(old ? [old.no] : []), day, plan, party, pname, tcut(x.nid, 20), tcut(x.phone, 30), tcut(x.pfile, 30), JSON.stringify(c.lines), c.total, c.discC, c.discD, c.parts, c.net, c.fees, tcut(x.note, 500), tcut(req.by, 60), nowIso(), r.id, cov, m1a, gdT, rt, FR, null, cdV, tcut(x.sendId, 60) || null));
  // money taken at the counter goes through the normal payments (same as the consultant's), so cash/cheques are never counted twice
  { const ps = (Array.isArray(x.pays) ? x.pays : []).map(p => p && p.kind === 'card' && p.pos ? String(p.pos) : '').filter(Boolean); if (ps.length) { await posInit(db); for (const q0 of ps) if (!(await db.prepare("SELECT id FROM fin_bank WHERE id=? AND kind='pos'").bind(q0).first())) return { ok: false, error: 'کارتخوان انتخاب‌شده پیدا نشد.' }; } } /* fx4 */
  const sk = String(x.sendId || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
  /* a payment added while editing: its id comes from the form's sendId, so the same form sent again adds nothing */
  const payPre = 'iv-' + id.slice(0, 36) + '-' + (old ? 'e' + (sk.length >= 8 ? sk + '-' : Date.now().toString(36)) : ''), newPays = invNewPays(x, req.by, i => payPre + i);
  newPays.forEach(q => {
    ops.push(...closedCashOps(db, q.kind === 'cash' ? { [tehranDay()]: q.amount } : {}, 'NOT EXISTS (SELECT 1 FROM pays WHERE id=?)', q.id));
    ops.push(db.prepare('INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(q.id, plan, pname, q.kind, q.part, q.amount, q.due, q.no, q.bank, q.kind === 'chq' ? 'wait' : 'ok', nowIso(), q.by, 'صورتحساب ' + day, nowIso(), q.pos || '')); });
  { const e = await invPaysOther(db, newPays, payPre); if (e) return { ok: false, error: e }; }
  ops.push(bump(db));
  await db.batch(ops); /* one batch: the voucher, the invoice, its money and the closed day's expected cash together */
  FIN_SYNC_AT = 0; FIN_FP = '';
  return { ok: true, id, was: old ? Number(old.total) || 0 : null, total: c.total, wasNet: old ? Number(old.net) || 0 : null, net: c.net }; /* audit2 #4 (+ review: net): the totals before / after go to the change log */
  })(Object.assign({}, req, { inv: Object.assign({}, x, { pays }) })); FX7_X = null;
  if (out && out.ok && x.plan) { try { await fx7FixXfer(db, String(x.plan)); } catch (z) { } }
  /* audit2 M1 review: a person's form on a day that already has an automatic invoice: the automatic one is reduced (or voided) at once, so the same work
     is never billed twice (xlAuto keeps the old rule for days before this release) */
  if (out && out.ok && !out.same && !out.dup && req.by !== 'خودکار' && x.plan && !String(x.plan).startsWith('x:') && isDay(x.day)) { try { await xlAuto(db, String(x.plan), x.day, req.by); } catch (z) { console.error('m1 xlAuto', z && z.message); } }
  /* audit2 money W1 R2: the old day of a moved form (a day >= m1from only: an older day is never rebuilt by itself) */
  if (out && out.ok && !out.same && !out.dup && MOVED && MOVED.plan && !String(MOVED.plan).startsWith('x:') && isDay(MOVED.day) && MOVED.day >= await m1From(db)) { try { await xlAuto(db, String(MOVED.plan), MOVED.day, req.by, false, MOVED.rec.length ? { rec: MOVED.rec } : null); } catch (z) { console.error('m1 xlAuto moved', z && z.message); } }
  return out;
}
/* the payments typed on an invoice form, with their ids; then: the same form sent again with another payment (changed, taken out or voided meanwhile; pre = the start of this form's payment ids): the first one is already recorded, so nothing is saved and the person is told */
function invNewPays(x, by, payId) {
  const L = []; (Array.isArray(x.pays) ? x.pays : []).slice(0, 20).forEach((p, i) => { const q = cleanPay(Object.assign({ part: 's' }, p, { by })); if (!q.part) q.part = 's'; /* fx3 */ if (!q.kind || !q.amount || (q.kind === 'chq' && !q.due)) return; L.push(Object.assign(q, { id: payId(i) })); });
  return L;
}
async function invPaysOther(db, L, pre, all) {
  const R = ((await db.prepare('SELECT id, kind, part, amount, due, no, bank, pos, st FROM pays WHERE substr(id,1,?)=?').bind(pre.length, pre).all()).results || []).filter(e => /^\d+$/.test(String(e.id).slice(pre.length)));
  for (const p of L) { const e = R.find(z => z.id === p.id);
    if (e && e.st === 'del') return 'دریافت ' + ux2N(Number(e.amount) || 0) + ' تومان این فرم قبلاً ثبت و بعد باطل شده است؛ دوباره ثبت نشد. صورتحساب را از فهرست باز کنید و دریافت را اضافه کنید.';
    if (e && (Number(e.amount) !== p.amount || ['kind', 'part', 'due', 'no', 'bank', 'pos'].some(k => String(e[k] || '') !== String(p[k] || '')))) return paySentMsg(e.amount);
    if (!e && all) return 'این صورتحساب قبلاً ثبت شده و دریافت ' + ux2N(p.amount) + ' تومان در آن ثبت نشد. صورتحساب را از فهرست باز کنید و دریافت را اضافه کنید.'; }
  { const e = R.find(z => z.st !== 'del' && !L.some(p => p.id === z.id)); if (e) return paySentMsg(e.amount); }
  return '';
}
/* finInvVoid (with the M5 layer) is defined in finance/076-m5 */
async function finInvList(db, req, role) {
  const from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay(), q = tcut(req.q, 60);
  let sql = 'SELECT * FROM fin_inv WHERE day>=? AND day<=?', a = [from, to];
  if (req.party) { sql = 'SELECT * FROM fin_inv WHERE party=?'; a = [String(req.party)]; }
  if (q && role === 'manager') { sql += ' AND (pname LIKE ? OR pfile LIKE ? OR CAST(no AS TEXT)=?)'; a.push('%' + q + '%', '%' + q + '%', q); }
  else if (q) { sql += ' AND (pname LIKE ? OR nid LIKE ? OR phone LIKE ? OR pfile LIKE ? OR CAST(no AS TEXT)=?)'; a.push('%' + q + '%', '%' + q + '%', '%' + q + '%', '%' + q + '%', q); }
  const { results } = await db.prepare(sql + ' ORDER BY day DESC, no DESC LIMIT 2000').bind(...a).all();
  /* td3 #9 (owner, 2026-12-20): the accountant (and the manager) see the same «بدهکار» / «بستانکار» / «بعداً» of each patient as reception */
  let bal; if ((role === 'accountant' || role === 'manager') && !req.party) { try { const ids = [...new Set(results.map(r => r.plan).filter(p => p && typeof p === 'string' && !p.startsWith('x:')))].slice(0, 300); bal = ids.length ? await rcmBalMap(db, ids) : {}; } catch (e) { console.error('inv badges', e && e.message); } }
  return { ok: true, from, to, bal, items: results.map(r => { const L = parse(r.lines, []); if (role !== 'accountant' && role !== 'manager') L.forEach(l => { delete l.fee; delete l.feeNet; }); if (role === 'manager') { r.phone = ''; r.nid = ''; } return Object.assign(r, { lines: L, fees: role === 'staff' ? undefined : r.fees }); }) };
}
