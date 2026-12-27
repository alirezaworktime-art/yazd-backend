/* the brand of All on X and the price of each of its bases */
/* ---------- owner, 2026-12-17: All on X brand of a plan. The doctor ticks «کره‌ای هم مجاز» in the plan's All on X card (s.aox.isel 'ko:ok');
   without it the patient's All on X is Italian only (never Iranian or another brand). A plan that already chose Korean keeps Korean.
   getAllOnXBrands(d) → the brands offered for the plan's All on X, or null when the plan has no All on X. ---------- */
function listSelectedKeys(v) { return Array.isArray(v) ? v.filter(Boolean) : Object.keys(v || {}).filter(k => v[k]); }
function getAllOnXBrands(d) { const x = d && d.s && d.s.aox; if (!x || typeof x !== 'object') return null;
  if (!listSelectedKeys(x.sel).length && !(Number(String(x.cnt || '').replace(/[^0-9]/g, '')) > 0)) return null;
  return listSelectedKeys(x.isel).includes('ko:ok') || (d && d.brand === 'ko') ? ['it', 'ko'] : ['it']; }
/* the brand row of an All on X fixture placed on the surgery day whose price group is not Italian / Korean (typed by hand): Korean only when the plan
   allows it and its brand is Korean, else Italian */
function getAllOnXFixtureBrand(d, sg) { const B = getAllOnXBrands(d) || ['it']; return B.includes('ko') && ((sg && sg.brand === 'ko') || (d && d.brand === 'ko')) ? 'ko' : 'it'; }
/* the brand chosen later (recordChosenBrand): only a brand the plan offers */

/* td2 #3 (owner): the invoice of an All on X session of a plan with «کره‌ای هم مجاز» bills each Plus base as surgActual charges it (on the page): a Korean fixture at the plan's Korean implant tariff, an Italian one at the plan's All on X Plus price (ip.cb),
   the Upper-jaw zygoma / pterygoid / nasal bases at their own prices, so the invoice net equals the patient's charge. A plan without the option and
   the long-term All on X keep the old pricing; a recorded invoice keeps its numbers (fa1).
   The prices of a jaw are those of its counts (icnt), dealt to its teeth: first to the bases already recorded (had: { tooth: amount }), so a correction that adds a base gives it the
   price the others left; then a fixture that names its kind has the price of that kind; the rest by their order. A base that failed in the session is one of them (failed: a session that bills it, ses.axf).
   getAllOnXFixturePrices(d, S, imp, TP, { failed, had }) → { tooth: price } for the session's new All on X fixtures, or null */
function getAllOnXFixturePrices(d, S, imp, TP, { failed = false, had = {} } = {}) { try {
  const P = d && d.s && d.s.aox, x = S && S.aox; if (!P || !x || typeof x !== 'object' || !listSelectedKeys(P.isel).includes('ko:ok') || listSelectedKeys(x.isel).includes('t:long')) return null;
  const n = v => Number(String(v == null ? '' : v).replace(/[^0-9]/g, '')) || 0, on = listSelectedKeys(x.sel), ic = (x.icnt && typeof x.icnt === 'object') ? x.icnt : {};
  const jaw = j => on.filter(k => /^\d:\d+$/.test(k) && k.split(':')[0] === (j === 'U' ? '0' : '1')).reduce((a, k) => a + n(k.split(':')[1]), 0);
  let left = jaw('U'); const mx = []; for (const [k, pk] of [['z', 'mz'], ['t', 'mt'], ['n', 'mn']]) { const v = Math.min(left, n(ic['mx:U:' + k])); left -= v; for (let i = 0; i < v; i++) mx.push({ k, p: TP('aox', pk) || 0 }); }
  const Pn = left + jaw('L'), kp = TP('imp', 'bp:ko'), cb = TP('aox', 'cb'); if (Pn && (!kp || !cb)) return null; /* no Plus base: the zygoma / pterygoid / nasal ones still have their own prices */
  const fx = on.filter(k => !/:/.test(k) && imp && imp[k] && (!imp[k].rs || imp[k].rs === 'new' || (failed && imp[k].rs === 'fail'))); if (!fx.length) return null;
  const isKo = k => { const g = imp[k].g || imp[k].br || ''; return g === 'ko' || (!['it', 'ko', 'sw', 'rt', 'ir'].includes(g) && getAllOnXFixtureBrand(d, null) === 'ko'); };
  const out = {}; let slots = Pn;
  fx.forEach(k => { const a = had[k]; if (!(a > 0)) return; const i = k[0] === 'U' ? mx.findIndex(x => x.p === a) : -1; if (i >= 0) mx.splice(i, 1); else if (slots > 0 && a === (isKo(k) ? kp : cb)) slots--; else return; out[k] = a; });
  fx.forEach(k => { const i = k[0] === 'U' && out[k] === undefined && !isKo(k) ? mx.findIndex(x => x.k === detectFixtureKind([imp[k].b, imp[k].sys].filter(Boolean).join(' '))) : -1; if (i >= 0) out[k] = mx.splice(i, 1)[0].p; });
  fx.filter(k => out[k] === undefined && isKo(k)).forEach(k => { if (slots > 0) { out[k] = kp; slots--; } }); fx.filter(k => out[k] === undefined && !isKo(k)).forEach(k => { if (slots > 0) { out[k] = cb; slots--; } });
  fx.filter(k => out[k] === undefined).forEach(k => { if (mx.length) out[k] = mx.shift().p; }); return out; } catch (e) { console.error('td2 aox price', e && e.message); return null; } }
/* the invoice of an All on X «لانگ» (owner, 2026-12-22): every base on its own line with its kind (پلاس، زایگوما، تریگوئید، نازال) and brand; the bases of
   the plan together are exactly the plan's Long surgery price (ip.lt): split equally over the planned bases in whole tomans, what is left over on the
   last base — of the session that ends the surgery or places the last planned one. A base already recorded keeps its amount (R) and the next ones share
   what is left; a base beyond the plan is 0. One that failed in the session is 0 too, its part is billed with the base placed instead or as the rest;
   recorded with its part before (a new implant corrected to a failed one) it keeps it and the next ones share what is left. A session recorded before this rule keeps the brand tariff, and nothing is added to it.
   longAoxPrices(d, sg, TP, R, day) → Map(session → { k: { tooth: { price?, kind? } }, rest }) or null; R: the recorded units { 't:tooth@session key': { amt,
   lg } } and { 'rest@session key': { amt } }; rest: what a finished surgery still leaves (fewer bases than planned, or one taken out later), on the last
   session of the day asked for; a recorded rest stays, only new bases of its own day take from it */
const LONG_KIND = { z: 'زایگوما', t: 'تریگوئید', n: 'نازال' };
function longAoxPrices(d, sg, TP, R, day) {
  const P = d && d.s && d.s.aox, lt = Number(TP('aox', 'lt')) || 0; if (!P || !(lt > 0)) return null;
  const n = v => Number(String(v == null ? '' : v).replace(/[^0-9]/g, '')) || 0, chips = x => listSelectedKeys(x && x.sel).filter(k => /^\d:\d+$/.test(k)).reduce((a, k) => a + n(k.split(':')[1]), 0);
  const mx = x => { const c = (x && x.icnt) || {}; return { z: n(c['mx:U:z']), t: n(c['mx:U:t']), n: n(c['mx:U:n']) }; }, sum = m => m.z + m.t + m.n;
  const S = (sg.sessions || []).filter(x => x && !x.arc && x.at), last = S[S.length - 1], L = [];
  for (const ses of S) { const A = ses.s && ses.s.aox; if (!A || !listSelectedKeys(A.isel).includes('t:long')) continue; const im = ses.imp || {}, on = listSelectedKeys(A.sel).filter(k => !k.includes(':')), own = listSelectedKeys(((ses.s || {}).imp || {}).sel);
    const jawOf = Object.keys(im).filter(k => on.length ? on.includes(k) : !own.includes(k)), K = jawOf.filter(k => !(im[k] && IMPLANT_RESULT_LABELS[im[k].rs] && im[k].rs !== 'new')), F = jawOf.filter(k => im[k] && im[k].rs === 'fail'), unit = (x, k) => R['t:' + k + '@' + getSurgerySessionKey(x)],
      rec = k => unit(ses, k) || S.filter(x => x !== ses && tehranDay(x.at) === tehranDay(ses.at) && !(x.imp || {})[k]).map(x => unit(x, k)).find(Boolean); /* taken out of another session of that day, its unit moves here with its amount (placeUnitsByTooth) */
    L.push({ ses, A, im, K, F, rec, old: K.some(k => rec(k) && !rec(k).lg) }); }
  if (!L.length) return null;
  const all = L.reduce((a, x) => a + x.K.length, 0), N = Math.max(chips(P), all), pm = mx(P), capped = sum(pm) > 0, out = new Map();
  let left = Math.max(0, lt - L.reduce((a, x) => a + x.K.concat(x.F).reduce((b, k) => b + (x.rec(k) ? x.rec(k).amt : 0), 0), 0)), slots = N - L.reduce((a, x) => a + x.K.filter(x.rec).length, 0);
  const keep = new Map(); S.forEach(ses => { const r = R['rest@' + getSurgerySessionKey(ses)], dy = tehranDay(ses.at); if (!r || !(left > 0) || L.some(x => tehranDay(x.ses.at) === dy && x.K.some(k => !x.rec(k)))) return; const a = Math.min(r.amt, left); keep.set(ses, a); left -= a; });
  for (const x of L) { const o = { k: {}, rest: 0 }; out.set(x.ses, o); const fresh = x.K.filter(k => !x.rec(k)); if (x.old) { slots -= fresh.length; continue; }
    x.F.forEach(k => { o.k[k] = { kind: LONG_KIND[detectFixtureKind([x.im[k].b, x.im[k].sys].filter(Boolean).join(' '))] || 'پلاس', price: x.rec(k) ? x.rec(k).amt : 0 }; });
    /* the kind: written on the fixture or the plan's special row, else the counts of the session / plan on the upper jaw from the back: تریگوئید، زایگوما، … نازال in front */
    const c = sum(mx(x.A)) ? mx(x.A) : Object.assign({}, pm), sp = ((d.s || {}).imp || {}).sp, kind = {};
    if (capped) for (const t of ['z', 't', 'n']) c[t] = Math.min(c[t], pm[t]);
    const take = (k, t) => { kind[k] = t; if (c[t] > 0) c[t]--; if (pm[t] > 0) pm[t]--; };
    x.K.forEach(k => { const m = x.im[k] || {}, r = Array.isArray(sp) ? sp.find(z => z && z.k === k) : null, b = [m.b, m.sys, r && r.b].filter(Boolean).join(' '); const t = /زایگوما|zygoma/i.test(b) ? 'z' : /نازال|nasal/i.test(b) ? 'n' : /تریگوئید|pteryg/i.test(b) ? 't' : ''; if (t) take(k, t); });
    const up = x.K.filter(k => /^U/.test(k) && !kind[k]).sort((a, b) => n(b) - n(a)); ['t', 'z'].forEach(t => { while (c[t] > 0 && up.length) take(up.shift(), t); }); while (c.n > 0 && up.length) take(up.pop(), 'n');
    const end = (sg.finished && x.ses === last) || slots <= fresh.length, u = Math.floor(left / Math.max(1, end ? fresh.length : slots));
    x.K.forEach(k => { o.k[k] = { kind: LONG_KIND[kind[k]] || 'پلاس', price: x.rec(k) ? x.rec(k).amt : u }; });
    if (end && fresh.length) o.k[fresh[fresh.length - 1]].price = left - u * (fresh.length - 1);
    left -= end && fresh.length ? left : u * fresh.length; slots -= fresh.length; }
  if (sg.finished && left > 0 && all && !L.some(x => x.old)) { const to = S.filter(x => tehranDay(x.at) === day).pop() || last; keep.set(to, (keep.get(to) || 0) + left); }
  keep.forEach((a, ses) => { if (!out.has(ses)) out.set(ses, { k: {}, rest: 0 }); out.get(ses).rest = a; });
  return out; }
