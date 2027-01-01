/* an overdenture base placed with a fixture of another group than the plan's is charged for the fixture placed */
/* owner, 2026-12-29 («برند کاشته‌شده»): such a base costs the tariff of the group placed, in the patient's file (the page, overdentureFixtureDifference) and on the invoice, as an
   ordinary implant does (placedImplantCharge). Only in a session with ses.ovp, sent by the page that priced it so and kept by every correction (SESSION_RULES): a session recorded
   before stays as it was recorded. A base with the plan's own group, a re-implanted one and All on X are charged as they were */
/* the charge of the base on tooth k, or null when it is priced as before. brand: the group the plan was priced with */
function overdentureFixtureCharge(ses, k, m, brand, TP, prices) {
  if (!m || !m.b || m.rs === 'redo' || !listSelectedKeys((((ses && ses.s) || {}).ovd || {}).sel).includes(k)) return null;
  const c = placedImplantCharge(m, brand, TP, prices); return !c.kind && c.g === brand && (m.g || m.br || brand) === brand ? null : c;
}
const chargesOverdentureByFixture = ses => !!ses && !ses.arc && Number(ses.ovp) === 1;
const hasOverdentureOfAnotherGroup = (ses, brand) => Object.entries((ses && ses.imp) || {}).some(([k, m]) => overdentureFixtureCharge(ses, k, m, brand, () => '', {}));
const planGroupOf = o => { const b = (parseJsonOr(o && o.data, {}) || {}).brand; return isImplantGroupKey(b) ? b : ''; };
/* a page from before this rule (cnt below 4) prices such recorded sessions at the plan's group */
const pricesOverdentureWrong = (o, sg, req) => !(Number(req.cnt) > 3) && ((sg && sg.sessions) || []).some(x => chargesOverdentureByFixture(x) && hasOverdentureOfAnotherGroup(x, planGroupOf(o)));
/* such a page also may not record a new session with one, nor add one to a session of this rule: refused, or counted again by a page that can (rc) */
function overdentureFixtureGuard(o, sg, req, old) { const ses = req && req.session; if (!o || !ses || typeof ses !== 'object' || req[SERVER_AMOUNTS_MARK]) return null;
  if (Number(req.cnt) > 3) { if (Number(ses.ovp) === 1) ses.ovp = 1; else delete ses.ovp; return null; }
  delete ses.ovp; const wrong = pricesOverdentureWrong(o, sg, req) || ((!old || chargesOverdentureByFixture(old)) && !ses.arc && hasOverdentureOfAnotherGroup(ses, planGroupOf(o)));
  return wrong ? { ok: false, error: req.rc ? EARLIER_SESSION_CHANGED_ERROR : REFRESH_AND_RETRY_ERROR } : null; }
