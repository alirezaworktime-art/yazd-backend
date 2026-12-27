/* the ledger wk_unit: the recorded amount and share of every billed unit of a work */
/* audit2 money W8 (fa1-d; owner: a recorded amount never changes by itself). wk_unit — the per-unit frozen price ledger of the works of a day >= m1from:
   one row per unit of a work (plan, day, wk = the work link, n = 1, 2, … in the order the units were added), written by the server only (rebuildAutoInvoice), the
   first time that unit is billed (on the automatic invoice, or a person's form line holding a unit nothing recorded yet): its service (svc, wkc), payee
   (payee, wkp as recorded in the session), amount (amt), doctor / assistant share (fee, fee0) and the init / label of its line. Every later rebuild of
   the automatic invoice (a unit added, removed, back from a person's form, a void restore, a form saved again) bills each unit with exactly its recorded
   amount and share; only a unit the ledger does not have is priced with today's tariff and share. A work that shrinks loses its LAST units first (LIFO:
   the rows above the new quantity are deleted), so the units left keep their own amounts — nothing is ever averaged. A person's form holds the FIRST
   units of a work, the automatic invoice the rest. The table has an id (plan|day|wk|n) and a plan column, so the backup, the import and a full delete /
   restore of a file (m33) carry it like every other table.
   audit2 money W10 (verifier: a positional ledger double-billed a recorded price when an EARLIER form gave its unit back): each unit also records
   WHO bills it (h: a person's form id for its lines, «f:» + form id for its free marks, «c» a unit covered by a sibling work, «a» the automatic
   invoice). assignWorkUnits hands the units out on every rebuild — each live form keeps its own units first (its lowest numbers; a form that holds fewer
   gives back its highest ones), then the forms in their order (no), their free marks, the cover and the automatic invoice take the units nobody
   keeps (lowest number first), and only then are new units (today's tariff) numbered; units nobody takes any more go (the highest numbers: LIFO).
   So a unit given back by a form returns to the automatic invoice with ITS OWN recorded amount and share, and the forms still holding units keep
   theirs. A ledger row written before W10 (h empty) belongs to nobody, so the first hand-out is exactly the W9 order (forms the first units). */
let WKU_INIT = false;
async function initWorkUnitTables(db) { if (WKU_INIT) return;
  await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS wk_unit (id TEXT PRIMARY KEY, plan TEXT, day TEXT, wk TEXT, n INTEGER, svc TEXT, wkc TEXT, payee TEXT, wkp TEXT, init TEXT, wkn TEXT, why TEXT, fee0 INTEGER, amt INTEGER, fee INTEGER, src TEXT, at TEXT)'),
    db.prepare('CREATE INDEX IF NOT EXISTS wk_unit_pd ON wk_unit (plan, day)')]);
  try { await db.prepare('ALTER TABLE wk_unit ADD COLUMN h TEXT').run(); } catch (e) { } /* audit2 money W10: who bills the unit (additive, idempotent) */
  /* audit2 money W13: t — the teeth of the work when it was last billed (an assistant's extraction: a tooth that moves to another assistant takes its
     recorded unit with it); pf — a unit whose person was corrected: {o: the payee it was first recorded for, f: {payee: that person's share of this unit}} */
  try { await db.prepare('ALTER TABLE wk_unit ADD COLUMN t TEXT').run(); } catch (e) { }
  try { await db.prepare('ALTER TABLE wk_unit ADD COLUMN pf TEXT').run(); } catch (e) { }
  /* audit2 money W14: tt — the ONE tooth whose work created this unit (an assistant's extraction); the unit follows its tooth (rebuildAutoInvoice). t (the
     work's whole tooth list) is only read, once, to seed tt on a row written without it */
  try { await db.prepare('ALTER TABLE wk_unit ADD COLUMN tt TEXT').run(); } catch (e) { }
  /* td4 review: sp — on a clinic-income line (td4 #8), the doctor whose share the unit's recorded fee is; a unit is never paid to another doctor at it */
  try { await db.prepare('ALTER TABLE wk_unit ADD COLUMN sp TEXT').run(); } catch (e) { }
  /* audit2 money (owner decision 2026-12-14, «مبلغ ثبت‌شده‌ی قبلی»): wk_rec — the record of a unit nobody bills any more (its tooth done by no work, its
     work gone from the day, or fewer units of it), kept so that when the tooth / unit is done again it comes back at its recorded amount and share, never
     at today's tariff. k: 'T:<work code>|<tooth>' (a per-tooth unit) or 'W:<work>' (any other unit); u: the unit as recorded (JSON). Used once, then deleted. */
  await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS wk_rec (id TEXT PRIMARY KEY, plan TEXT, day TEXT, k TEXT, u TEXT, at TEXT)'), db.prepare('CREATE INDEX IF NOT EXISTS wk_rec_pd ON wk_rec (plan, day)')]);
  WKU_INIT = true; }
/* audit2 money: the kept records of a plan's day: {k: [{id, u}] in id order} */
async function loadKeptUnitRecords(db, plan, day) { await initWorkUnitTables(db); const M = {};
  (await db.prepare('SELECT id, k, u FROM wk_rec WHERE plan=? AND day=? ORDER BY id').bind(String(plan), String(day)).all()).results.forEach(r => { const u = parseJsonOr(r.u, null); if (u) (M[r.k] = M[r.k] || []).push({ id: r.id, u }); }); return M; }
const getKeptUnitRecordKey = (k, u) => { const cd = getWorkServiceKey(getOriginalWorkOfUnit(k, u)) || getWorkServiceKey(k); return u && u.tt && cd ? 'T:' + cd + '|' + u.tt : 'W:' + k; };
const KEPT_UNIT_FIELDS = ['svc', 'wkc', 'payee', 'wkp', 'init', 'wkn', 'why', 'fee0', 'amt', 'fee', 'pf', 'tt'];
const pickKeptUnitFields = u => { const o = {}; KEPT_UNIT_FIELDS.forEach(f => { if (u && u[f] !== undefined && u[f] !== null) o[f] = u[f]; }); return o; };
/* audit2 money: a work done again with fewer units than it needs takes its kept records back first — the same in rebuildAutoInvoice and the preview (previewUnitPlacement).
   verifier round 1 (F2/F3): (a) a per-tooth work (TK) that does a tooth no unit of its code records takes that tooth's kept record ('T:'); (b) any other
   work takes, in order, its own kept records, then the units of a work of the same tooth / service that left the day in this rebuild and no form holds
   (a repeat corrected from one session to another the same day), then the kept records of that tooth / service from another session of the day — one
   tooth, one record, so a correction never re-prices it. The «سایر خدمات» (typed text and amount) are only of their own session, never (b) of another one. sig: an implant's tooth ('t:UR6'), else the work code. onRow(k, n, rec) for a kept record used,
   onMove(j, n, k, n2) for a unit moved from a left work */
const getToothOrServiceKey = k => { const m = /^t:([^@]+)@/.exec(String(k || '')), g = m ? '' : getWorkServiceKey(k); return m ? 't:' + m[1] : g ? g + getWorkTariffPart(k) : ''; };
/* the part of a work's key that tells its tariff: an impacted canine / wisdom tooth, a quadrant with its own tariff (listImpactedWorks), the temporary crown,
   the EXT IMPLANT … — every part but the doctor's («.x…») and the twin number. A unit recorded at one tariff is never the price of a work at another: a
   correction that moves an impacted tooth to a quadrant (or a kind) of another tariff is billed at that tariff, as the patient's file charges it */
const getWorkTariffPart = k => (/^s:[^@#]+@[^.#]*([^#]*)/.exec(String(k || '')) || ['', ''])[1].replace(/\.x[0-9a-z]+/g, '');
function restoreKeptUnits(LG, PK, SQ, TK, nxt, onRow, HF, onMove) { if (!PK) return; TK = TK || {};
  const live1 = (cd, t) => Object.keys(LG).some(j => getWorkServiceKey(j) === cd && Object.values(LG[j] || {}).some(u => Number(u.n) >= 1 && u.svc && String(u.tt || '') === String(t)));
  Object.keys(PK).filter(key => key.startsWith('T:')).sort().forEach(key => { const P = PK[key]; if (!P || !P.length) return; const i = key.lastIndexOf('|'), cd = key.slice(2, i), t = key.slice(i + 1);
    if (live1(cd, t)) return; const o = String((P[0].u || {}).wk || ''), C = Object.keys(SQ).filter(j => SQ[j] > 0 && getWorkServiceKey(j) === cd && (TK[j] || []).includes(t)).sort(), k = C.includes(o) ? o : C[0]; if (!k) return;
    const e = P.shift(), n = nxt(k); LG[k] = LG[k] || {}; LG[k][n] = Object.assign(pickKeptUnitFields(e.u), { n, wk: k, tt: t, src: 'back' }); if (LG[k][0]) delete LG[k][0]; onRow(k, n, e); });
  const units = k => Object.keys(LG[k] || {}).map(Number).filter(n => n >= 1);
  Object.keys(SQ).sort().forEach(k => { if (!(SQ[k] > 0) || TK[k]) return; let need = SQ[k] - units(k).length; if (need <= 0) return; const g = isOtherServiceLine({ wk: k }) ? '' : getToothOrServiceKey(k);
    const put = (u, src) => { const n = nxt(k); LG[k] = LG[k] || {}; LG[k][n] = Object.assign(pickKeptUnitFields(u), { n, wk: k, src }); if (LG[k][0]) delete LG[k][0]; need--; return n; };
    const own = PK['W:' + k] || []; while (need > 0 && own.length) { const e = own.shift(); onRow(k, put(e.u, 'back'), e); }
    if (!g) return;
    Object.keys(LG).sort().forEach(j => { if (need <= 0 || j === k || SQ[j] > 0 || TK[j] || getToothOrServiceKey(j) !== g || (HF && HF[j] && HF[j].length)) return;
      units(j).sort((x, y) => x - y).forEach(n => { if (need <= 0) return; const u = LG[j][n]; delete LG[j][n]; const n2 = put(u, 'move'); if (onMove) onMove(j, n, k, n2); }); });
    Object.keys(PK).filter(key => key.startsWith('W:') && key !== 'W:' + k && getToothOrServiceKey(key.slice(2)) === g).sort().forEach(key => { const P = PK[key]; while (need > 0 && P.length) { const e = P.shift(); onRow(k, put(e.u, 'back'), e); } }); }); }
/* the recorded amounts of the fixtures of a session (sk: its key): { tooth: amount } */
async function readRecordedBaseAmounts(db, plan, sk) { await initWorkUnitTables(db); const M = {}; (await db.prepare("SELECT wk, amt FROM wk_unit WHERE plan=? AND n>0 AND wk LIKE 't:%'").bind(String(plan)).all()).results.forEach(u => { const m = /^t:([^@]+)@(.+)$/.exec(u.wk); if (m && m[2] === sk) M[m[1]] = Number(u.amt) || 0; }); return M; }
/* the units of a plan's day: {wk: {n: unit}} */
async function loadWorkUnits(db, plan, day) { await initWorkUnitTables(db); const M = {};
  (await db.prepare('SELECT * FROM wk_unit WHERE plan=? AND day=? ORDER BY wk, n').bind(String(plan), String(day)).all()).results.forEach(u => { (M[u.wk] = M[u.wk] || {})[Number(u.n)] = u; }); return M; }
const prepareWorkUnitSave = (db, plan, day, wk, n, u, src) => db.prepare('INSERT OR REPLACE INTO wk_unit (id,plan,day,wk,n,svc,wkc,payee,wkp,init,wkn,why,fee0,amt,fee,src,at,h,t,pf,tt,sp) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .bind(String(plan) + '|' + day + '|' + wk + '|' + n, String(plan), day, wk, n, String(u.svc || ''), String(u.wkc || ''), String(u.payee || ''), typeof u.wkp === 'string' ? u.wkp : null, String(u.init || ''), trimToLength(u.wkn || '', 200), trimToLength(u.why || '', 160), u.fee0 ? 1 : 0, Math.round(Number(u.amt) || 0), Math.round(Number(u.fee) || 0), src, nowIso(), u.h ? String(u.h) : null, u.t ? String(u.t) : null, u.pf ? String(u.pf) : null, u.tt ? String(u.tt) : null, u.sp ? String(u.sp) : null);
/* audit2 money W28 (P3 — the hidden record depends only on the tooth's record and the final state, verifier o4): a unit that moves keeps of its shares
   (pf.f) only its first person's (pf.o — the tooth's record) and the share of the person it is billed for now (u.payee: u.fee) — the share of a person
   it was billed for only on the way is history, not the tooth's record («A → B → A» == «A»; a person it comes back to gets today's share, as when it
   never went there). serializeUnitShares: the pf as stored — only the first person's share (the current one's is the row's fee), the origin dropped where it is the
   unit's own work, and no pf at all when what is left says nothing (first person = payee, his recorded share, no link): a unit that came back home is
   stored as one that never moved */
const trimUnitShares = (P, u) => { const f = {}, o = String(P.o || ''), p = String(u.payee || ''); if (o in P.f) f[o] = P.f[o]; if (p !== o) f[p] = Number(u.fee) || 0; P.f = f; return P; };
const serializeUnitShares = (P, j, py, fee) => { const Q = Object.assign({}, P, { f: Object.assign({}, P.f) }); if (Q.k === String(j)) delete Q.k; if (!Q.lx) delete Q.lx;
  Object.keys(Q.f).forEach(p => { if (p !== String(Q.o || '')) delete Q.f[p]; }); /* the current person's share is the row's fee (readUnitShares reads it back) */
  if (!Q.k && !Q.lx && String(Q.o || '') === String(py || '') && Object.keys(Q).every(x => x === 'o' || x === 'f') && Object.keys(Q.f).every(p => p === String(py || '') && Number(Q.f[p]) === Number(fee))) return '';
  return JSON.stringify(Q); };
/* audit2 money W27: the work a per-tooth unit was first recorded in (pf.k, written when it first moves; a unit never moved: its own work) */
const getOriginalWorkOfUnit = (k, u) => { const P = u && u.pf ? parseJsonOr(u.pf, null) : null; return P && typeof P.k === 'string' && P.k ? P.k : String(k); };
/* audit2 money W27: the record a cover took from the line that bills this unit (pf.lx: {h line, a amount, f share}) — see rebuildAutoInvoice */
const getReplacedUnit = u => { const P = u && u.pf ? parseJsonOr(u.pf, null) : null; return P && P.lx && typeof P.lx === 'object' ? P.lx : null; };
const readUnitShares = u => { const P = (u.pf ? parseJsonOr(u.pf, null) : null) || {}; if (!P.o) P.o = u.payee || ''; if (!P.f || typeof P.f !== 'object') P.f = {}; if (!(u.payee in P.f)) P.f[u.payee || ''] = Number(u.fee) || 0; return P; };
const getUnitShareForPayee = (u, py, P, FEE) => Number(u.fee0) ? 0 : P.f[py] !== undefined ? Number(P.f[py]) || 0 : FEE[u.svc + '|' + py] || 0;
