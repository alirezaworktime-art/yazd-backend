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
