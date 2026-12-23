/* gbr1: GBR units beyond one on a tooth (surgery day, s.icnt['gn:UR6'] = '2' → 1 extra; at most 20 per tooth; only teeth still selected) */
function gbrExtra(x) { if (!x || !x.icnt || typeof x.icnt !== 'object') return 0; const sel = Array.isArray(x.sel) ? x.sel : Object.keys(x.sel || {}).filter(k => x.sel[k]); let e = 0;
  sel.forEach(k => { if (!/^[UL][RL][1-8]$/.test(k)) return; const n = Math.min(20, parseInt(toEnD(String(x.icnt['gn:' + k] == null ? '' : x.icnt['gn:' + k])), 10) || 0); if (n > 1) e += n - 1; }); return e; }
/* td1 (owner, 2026-12-14): «GBR ستاره‌دار» — units marked with a star on the surgery day (icnt 'gs:'+tooth, at most the tooth's GBR units):
   the patient pays them as any GBR, but they are booked as their own service «GBR ستاره‌دار», always to the surgeon, out of the clinic's GBR counts */
const TD1_STAR = 'GBR ستاره‌دار';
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

/* ---------- td1 (owner, 2026-12-14): the service «GBR ستاره‌دار» (finance/044) exists in every database — made once from «GBR 1»: same price, category,
   doctor fees (fin_fee) and shares (fin_share), right after it in the list. The manager can change its price / shares like any service. ---------- */
let TD1_STAR_READY = false;
async function td1StarInit(db) { if (TD1_STAR_READY) return; try {
  const sv = (await db.prepare('SELECT id, name, cat, price, rule, ord FROM fin_svc').all()).results, g = sv.find(x => normN(x.name) === normN('GBR 1'));
  if (!sv.some(x => normN(x.name) === normN(TD1_STAR)) && g) await db.batch([
    db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind('svtd1gs', TD1_STAR, g.cat || 's', Number(g.price) || 0, g.rule || 'doctor', (Number(g.ord) || 0)),
    db.prepare('INSERT OR IGNORE INTO fin_fee (svc,payee,amount) SELECT ?, payee, amount FROM fin_fee WHERE svc=?').bind('svtd1gs', g.id),
    db.prepare('INSERT OR IGNORE INTO fin_share (svc,payee,mode,val,upd,by) SELECT ?, payee, mode, val, upd, by FROM fin_share WHERE svc=?').bind('svtd1gs', g.id)]);
  TD1_STAR_READY = true; } catch (e) { console.error('td1 star', e && e.message); } }
