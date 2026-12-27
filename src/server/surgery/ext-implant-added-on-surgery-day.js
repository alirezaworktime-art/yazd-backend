/* EXT IMPLANT teeth added on the surgery day to an agreed plan without an EXT IMPLANT price */
/* owner, 2026-12-27 («هر دندان ۲ میلیون»): each such tooth is charged the starting price of the settings (prices.exi_start, else the page's PLAN_SECTION_BY_ID.exi.def); the
   agreed amount of the plan stays. The page puts the price it counted with and those teeth on the session, ses.exa = { p, k }, and the invoice bills them at that price, on their own
   line (buildExtImplantWorkKey, added). A session recorded without exa is billed as it was. */
const addedExtImplantTeeth = ses => { const a = ses && ses.exa, sel = listSelectedKeys((((ses && ses.s) || {}).exi || {}).sel); return a && Array.isArray(a.k) && Number(a.p) > 0 ? a.k.filter(k => sel.includes(k)) : []; };
/* the price of such teeth recorded again on the same day: the page counts them once, in the first session that has the tooth (withoutRepeatedExtImplants), so what a correction moves of the cost
   depends on the other sessions of the day */
function repeatedExtImplantPrice(sessions) { const had = new Set(); let t = 0; for (const ses of sessions || []) { if (!ses || ses.arc || !ses.at) continue; const day = tehranDay(ses.at);
  t += addedExtImplantTeeth(ses).filter(k => had.has(day + k)).length * (Number((ses.exa || {}).p) || 0); listSelectedKeys(((ses.s || {}).exi || {}).sel).forEach(k => had.add(day + k)); } return t; }
/* the session of a request: its exa names selected teeth only; a correction keeps the recorded price */
function cleanAddedExtImplants(ses, old) { const a = ses.exa; delete ses.exa; if (!a || typeof a !== 'object' || !Array.isArray(a.k)) return;
  const p = addedExtImplantTeeth(old).length ? Number(old.exa.p) : parseTariffAmount(a.p), sel = listSelectedKeys(((ses.s || {}).exi || {}).sel), k = [...new Set(a.k.map(String))].filter(t => /^[UL][RL][1-8]$/.test(t) && sel.includes(t));
  if (k.length && p > 0 && p <= 1e10) ses.exa = { p, k }; }
/* a page from before this rule (cnt below 3) prices such teeth at nothing: refused, or counted again by a page that can (rc). In a new session, or added by a correction */
const pricesAddedExtImplantWrong = (sg, req) => !(Number(req.cnt) > 2) && ((sg && sg.sessions) || []).some(x => x && !x.arc && addedExtImplantTeeth(x).length);
function addedExtImplantGuard(o, sg, req, old) { const ses = req && req.session; if (!o || !ses || typeof ses !== 'object' || req[SERVER_AMOUNTS_MARK]) return null;
  if (Number(req.cnt) > 2) { cleanAddedExtImplants(ses, old); return null; }
  const d = parseJsonOr(o.data, {}) || {}, sel = x => listSelectedKeys((((x && x.s) || {}).exi || {}).sel), has = sel(d).concat(sel(old));
  const added = isPlanAgreed(o.status, d) && createPlanTariffLookup(d)('exi') === '' && sel(ses).some(k => !has.includes(k));
  return added || pricesAddedExtImplantWrong(sg, req) ? { ok: false, error: req.rc ? EARLIER_SESSION_CHANGED_ERROR : REFRESH_AND_RETRY_ERROR } : null; }
