/* ---------- td2 #3 (owner, 2026-12-17): All on X brand of a plan. The doctor ticks «کره‌ای هم مجاز» in the plan's All on X card (s.aox.isel 'ko:ok');
   without it the patient's All on X is Italian only (never Iranian or another brand). A plan that already chose Korean keeps Korean.
   td2AoxBr(d) → the brands offered for the plan's All on X, or null when the plan has no All on X. ---------- */
function td2On(v) { return Array.isArray(v) ? v.filter(Boolean) : Object.keys(v || {}).filter(k => v[k]); }
function td2AoxBr(d) { const x = d && d.s && d.s.aox; if (!x || typeof x !== 'object') return null;
  if (!td2On(x.sel).length && !(Number(String(x.cnt || '').replace(/[^0-9]/g, '')) > 0)) return null;
  return td2On(x.isel).includes('ko:ok') || (d && d.brand === 'ko') ? ['it', 'ko'] : ['it']; }
/* the brand row of an All on X fixture placed on the surgery day whose price group is not Italian / Korean (typed by hand): Korean only when the plan
   allows it and its brand is Korean, else Italian */
function td2AoxG(d, sg) { const B = td2AoxBr(d) || ['it']; return B.includes('ko') && ((sg && sg.brand === 'ko') || (d && d.brand === 'ko')) ? 'ko' : 'it'; }
/* the brand chosen later (pl10Brand): only a brand the plan offers */
{ const _pl10b = pl10Brand; pl10Brand = async function (db, req, role) {
  try { const o = await getRow(db, String(req && req.id || '')); const B = o ? td2AoxBr(parse(o.data, {}) || {}) : null;
    if (B && !B.includes(String(req.brand || ''))) return { ok: false, error: B.includes('ko') ? 'برای All on X فقط برند ایتالیایی یا کره‌ای.' : 'برای All on X این بیمار فقط برند ایتالیایی (در طرح «کره‌ای هم مجاز» زده نشده).' }; } catch (e) { console.error('td2 aox brand', e && e.message); }
  return _pl10b.apply(this, arguments); }; }
/* td2 #3 (owner): the invoice of an All on X session of a plan with «کره‌ای هم مجاز» bills each Plus base as surgActual charges it (page:
   surgery/surgery-day.js td2AoxKo): a Korean fixture at the plan's Korean implant tariff, an Italian one at the plan's All on X Plus price (ip.cb),
   the Upper-jaw zygoma / pterygoid / nasal bases at their own prices, so the invoice net equals the patient's charge. A plan without the option and
   the long-term All on X keep the old pricing; a recorded invoice keeps its numbers (fa1).
   td2AoxPrices(d, S, imp, TP) → { tooth: price } for the session's new All on X fixtures, or null */
function td2AoxPrices(d, S, imp, TP) { try {
  const P = d && d.s && d.s.aox, x = S && S.aox; if (!P || !x || typeof x !== 'object' || !td2On(P.isel).includes('ko:ok') || td2On(x.isel).includes('t:long')) return null;
  const n = v => Number(String(v == null ? '' : v).replace(/[^0-9]/g, '')) || 0, on = td2On(x.sel), ic = (x.icnt && typeof x.icnt === 'object') ? x.icnt : {};
  const jaw = j => on.filter(k => /^\d:\d+$/.test(k) && k.split(':')[0] === (j === 'U' ? '0' : '1')).reduce((a, k) => a + n(k.split(':')[1]), 0);
  let left = jaw('U'); const mx = []; for (const [k, pk] of [['z', 'mz'], ['t', 'mt'], ['n', 'mn']]) { const v = Math.min(left, n(ic['mx:U:' + k])); left -= v; for (let i = 0; i < v; i++) mx.push(TP('aox', pk) || 0); }
  const Pn = left + jaw('L'), kp = TP('imp', 'bp:ko'), cb = TP('aox', 'cb'); if (!Pn || !kp || !cb) return null;
  const fx = on.filter(k => !/:/.test(k) && imp && imp[k] && (!imp[k].rs || imp[k].rs === 'new')); if (!fx.length) return null;
  const isKo = k => { const g = imp[k].g || imp[k].br || ''; return g === 'ko' || (!['it', 'ko', 'sw', 'rt', 'ir'].includes(g) && td2AoxG(d, null) === 'ko'); };
  const out = {}; let slots = Pn; fx.filter(isKo).forEach(k => { if (slots > 0) { out[k] = kp; slots--; } }); fx.filter(k => !isKo(k)).forEach(k => { if (slots > 0) { out[k] = cb; slots--; } });
  fx.filter(k => out[k] === undefined).forEach(k => { if (mx.length) out[k] = mx.shift(); }); return out; } catch (e) { console.error('td2 aox price', e && e.message); return null; } }
/* td2 #10 (owner): the manager edits every section — reception's too (the patient's name, age, city, referrer, medical history, note). The manager login
   never sees the mobile and national id, so the recorded ones are kept (never emptied by the manager's form); the change is in the audit log and events. */
MGR_ACTIONS.queueUpdate = 1;
{ const _artd2 = arc6Route; arc6Route = async function (db, req, role) {
  if (req && req.action === 'queueUpdate' && role === 'manager') { const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
    const h = ((parse(o.data, {}) || {}).h) || {}; req.patient = Object.assign({}, req.patient && typeof req.patient === 'object' ? req.patient : {}, { phone: h.phone || '', nid: o.nid || h.nid || '', nophone: h.nophone ? 1 : 0 }); req.dupOk = 1; }
  return _artd2.apply(this, arguments); }; }
