/* the impacted teeth of a surgery session as invoice works, counted and priced as the patient's file does */
/* Owner, 2026-12-28 («جراحی دندان نهفته» = the page's itemCost): a canine quadrant is charged for each tooth marked in it (cn:<quadrant><tooth>; none marked: one), a wisdom
   quadrant for one; a quadrant with its own tariff in the plan (ip['c@UR']) at that tariff, the others at the tariff of the kind; without a price (left empty or typed 0, of the
   quadrant or of the kind) the file charges nothing: the invoice has the tooth at 0, with the doctor's share of the table, as an EXT IMPLANT without a price. → [{ kd, part, keys, price, own, marks }]: part = the part of the work key («.kc» / «.kw»; a quadrant with its own tariff is a work of its own, «.kcur»);
   keys = one per unit; own: 1 when the price is the quadrant's own; marks = who did each (a tooth without a mark follows its quadrant's). */
const canineTeeth = (I, k) => k.startsWith('c:') ? I.filter(t => t.startsWith('cn:' + k.slice(2))) : [];
function listImpactedWorks(d, ses) {
  const ip = (((d && d.s) || {}).surg || {}).ip || {}, I = listSelectedKeys((((ses && ses.s) || {}).surg || {}).isel), st = ((ses && ses.st) || {}).surg || {}, W = new Map();
  for (const kd of ['c', 'w']) for (const k of I.filter(z => z.startsWith(kd + ':'))) {
    const q = k.slice(2), T = canineTeeth(I, k), v = ip[kd + '@' + q], own = v !== undefined && v !== null && v !== '', price = parseTariffAmount(own ? v : ip[kd]);
    const part = '.k' + kd + (own ? q.toLowerCase() : ''), w = W.get(part) || { kd, part, keys: [], price, own: own ? 1 : 0, marks: {} }; W.set(part, w);
    (T.length ? T : [k]).forEach(z => { w.keys.push(z); const m = st[z] || st[k]; if (m) w.marks[z] = m; }); }
  return [...W.values()]; }
/* the impacted teeth of a session for the comparison of two sessions of one day (dropRepeatedWorks), one key per unit: a canine quadrant whose teeth are marked stands for those teeth, so
   another canine of the same quadrant in a second session is another tooth, not a repeat. byQuadrant: the quadrants some session of the day recorded without a tooth: which tooth it
   was is not known, so they are compared as a quadrant */
const impactedUnitKeys = (I, byQuadrant) => I.filter(k => k.startsWith('cn:') ? !byQuadrant.has('c:' + k.slice(3, 5)) : byQuadrant.has(k) || !canineTeeth(I, k).length);
/* the part of a work's key that tells its tariff: every part but the doctor's («.x…») and the twin number. A unit recorded at one tariff is never the price of a work at another: an impacted
   tooth corrected to a quadrant (or a kind) of another tariff is billed at that tariff, as the patient's file charges it */
const getWorkTariffPart = k => (/^s:[^@#]+@[^.#]*([^#]*)/.exec(String(k || '')) || ['', ''])[1].replace(/\.x[0-9a-z]+/g, '');
