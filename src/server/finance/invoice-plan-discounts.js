/* the consultant's general discount, the cash discount and the surgical guide as they enter an invoice */
/* audit2 money R2 (#11): the consultant's global discount an invoice holds — the recorded gdT (capped by the invoice's own discount); an older invoice
   without it: «خودکار» = its whole discount less the cash discount in it, otherwise only a note in exactly the format pk1 writes (null = not known) */
function getInvoiceGlobalDiscount(v) { if (!v) return null; if (v.cr) return Number(v.gdT) || 0; /* of a correction in the closed period: + or - */ const D = (Number(v.discC) || 0) + (Number(v.discD) || 0);
  if (v.gdT !== null && v.gdT !== undefined && v.gdT !== '') return Math.max(0, Math.min(D, Number(v.gdT) || 0));
  if (v.by === 'خودکار') return Math.max(0, D - getInvoiceCashDiscount(v));
  const n = String(v.note || ''), i = n.lastIndexOf(GLOBAL_DISCOUNT_LABEL); if (i < 0) return null; const m = /^(?: \((.*)\))?: (\d+)(?= · |$)/.exec(n.slice(i + GLOBAL_DISCOUNT_LABEL.length));
  return m ? Math.max(0, Math.min(D, Number(m[2]))) : null; }
/* td2 #8: the cash discount of a plan for its automatic invoices — {pct, cap, pay}: pay = the plan's terms (roundCashDiscount); after the surgery day reception's «نقد جراحی با تخفیف» (surg.m52d: its
   amount is the cap), else a plan whose terms give the page's cash discount (isCashDiscountActive: 100% cash of the surgery part, the consultant's or reception's
   «نقدی کامل»); the plan's own terms of option 3 never give one. null = none. heal: the surgery sessions (getSurgerySessionKey) whose healing
   the plan's own discount covers too — those of a plan agreed before the healing mark (imp.ip.hlc, owner 2026-12-21: healing gets no cash discount on marked plans, earlier plans keep
   theirs), but never a session that decides its healing itself (ses.hlm, owner 2026-12-26: every surgery day since), as the page counts its surgery day (surgActual.hl); oth: and the «سایر خدمات» of the sessions, as the surgery cost of the file has them and as the discount given on the file does (surgeryDiscountLines).
   Both only for surgery recorded since that count (fileCountsDiscountByPart), an earlier file's invoices stay without them as they were recorded.
   gdS: the surgery share of the general discount in an earlier file whose surgery ended without a difference: such a file costs what its plan does, so only that share is left out of what
   the 5% is taken of, though its invoices hold the crowns' share too; null = everything they hold is left out, as its sessions were counted */
async function getPlanCashDiscountTerms(db, plan) { const o = await getRow(db, plan); if (!o) return null; const d = parseJsonOr(o.data, {}) || {}, sg = parseJsonOr(o.surg, {}) || {};
  if (sg.m52d && typeof sg.m52d === 'object') return { pct: Number(sg.m52d.pct) > 0 ? Number(sg.m52d.pct) : 5, cap: Number(sg.m52d.amt) || 0, pay: d.pay };
  if (isPartialCashOption(d)) return null;
  if (isCashDiscountActive(d, Number(o.total) || 0)) { const pct = getCashDiscountPercent(d.pay || {}); if (!(pct > 0)) return null; const now = fileCountsDiscountByPart(sg), g = readGlobalDiscount(d), sh = g && !now && sg.finished && !Number(sg.diff) && !isPaperCourseEnd(d, sg) ? readGlobalDiscountShares(d, g.amt) : null;
    return { pct, cap: null, pay: d.pay, heal: now && healingMarkOf(d) === '' ? sg.sessions.filter(s => s && !s.arc && !s.hlm).map(getSurgerySessionKey) : [], oth: now, gdS: sh ? sh.S : null }; }
  return null; }
/* the lines the discount given on the file (surg.m52d) is taken of: the surgery services and the «سایر خدمات» of its sessions, as the surgery cost of the file counts them;
   never the healing deposit */
const surgeryDiscountLines = (lines, CK) => lines.filter(l => l && (l.cat === 's' || isOtherServiceLine(l)) && !isHealingDepositLine(l, CK)).reduce((a, l) => a + (Number(l.amt) || 0), 0);
/* the lines the plan's own cash discount is taken of (terms: getPlanCashDiscountTerms) */
const planDiscountLines = (lines, CK, terms) => lines.filter(l => (l.cat === 's' || (terms.oth && isOtherServiceLine(l))) && (!isHealingDepositLine(l, CK) || (terms.heal || []).includes(surgerySessionOfWork(l.wk)))).reduce((a, l) => a + (Number(l.amt) || 0), 0);
const CASH_DISCOUNT_NOTE_PATTERN = / ?· ?تخفیف نقدی [\d.]+٪: \d+|^تخفیف نقدی [\d.]+٪: \d+ ?·? ?/g;
/* the cash discount amount an invoice row holds (its cd), 0 = none */
const getInvoiceCashDiscount = v => { if (!v || !v.cd) return 0; const c = typeof v.cd === 'string' ? parseJsonOr(v.cd, null) : v.cd; return c && typeof c === 'object' ? (v.cr ? Number(c.a) || 0 : Math.max(0, Number(c.a) || 0)) : 0; };

/* ---- pk1 (owner request, 2026-11-09): the consultant's global discount goes into the day's automatic invoice (clinic / doctor / proportional share);
   the surgical guide (amount per jaw) becomes a service line on the first surgery day ---- */
const SURGICAL_GUIDE_SERVICE = 'سرجیکال گاید', GLOBAL_DISCOUNT_LABEL = 'تخفیف کلی مشاور';
const parseDiscountOrGuideAmount = v => { const n = Math.round(Number(String(v == null ? '' : v).replace(/[^\d.]/g, ''))); return Number.isFinite(n) && n > 0 && n <= 1e13 ? n : 0; };
const readGlobalDiscount = d => { const p = (d && d.pay) || {}; const amt = parseDiscountOrGuideAmount(p.gdAmt); if (!amt) return null; return { amt, w: ['c', 'd', 't'].includes(p.gdw) ? p.gdw : 'c', why: trimToLength(String(p.gdwhy || '').trim(), 200) }; };
/* the discount by plan part on the automatic invoices, and what follows that count (the cash discount's base, the healing of a plan agreed before the
   healing mark, a discount the plan no longer has), is for surgery recorded since: each such session carries its own stored mark (ses.gdp = 1: the page
   counted its amount that way; storeSurgerySession keeps it only when every earlier session has it, a correction keeps the stored value). A file with an
   earlier session, or with none on the site, keeps the earlier count on all its invoices, also when one of them is built again, so what was recorded
   for it stays (owner: no recount of the past). The paper course of a paper file (ses.arc) counts for neither */
const countsDiscountByPart = ses => !!ses && Number(ses.gdp) === 1;
const fileCountsDiscountByPart = sg => { const S = (sg && Array.isArray(sg.sessions) ? sg.sessions : []).filter(s => s && !s.arc); return S.length > 0 && S.every(countsDiscountByPart); };
/* the mark of a session about to be recorded after the sessions `earlier` */
function keepDiscountByPartMark(ses, earlier) { if (countsDiscountByPart(ses) && (earlier || []).every(s => !s || s.arc || countsDiscountByPart(s))) ses.gdp = 1; else delete ses.gdp; return ses; }
/* the two shares of that discount as the plan stores them (pay.gdS of the surgery part, pay.gdP of the prosthesis part); null = not stored: one pool */
const readGlobalDiscountShares = (d, amt) => { const p = (d && d.pay) || {}, has = v => v !== undefined && v !== null && String(v).trim() !== ''; if (!has(p.gdS) || !has(p.gdP)) return null;
  const S = Math.min(amt, parseDiscountOrGuideAmount(p.gdS)); return { S, P: Math.min(amt - S, parseDiscountOrGuideAmount(p.gdP)) }; };
/* the part of the prosthesis share that goes with `billed` tomans of the plan's crown work: the share is taken of the crowns at the ratio the plan gives it (share : the crowns' price before
   it), as the patient's file gives each crown its own part. A clinic whose steps are priced below the plan's crown gives the same percent of them, and an implant taken out or put back moves nothing */
const crownDiscountShare = (sh, d, billed) => { const full = (Number(d && d.parts && d.parts.P) || 0) + sh.P; return full > 0 ? Math.min(sh.P, Math.round(sh.P * billed / full)) : 0; };
/* what is left of each share for one more automatic invoice, so that the books hold what the patient's file holds (the page's surgActual): the surgery
   share on surgery services, whole; the prosthesis share on the crown work, by its amount (crownDiscountShare), and with it what of the surgery share is above the surgery work done (above:
   discountAboveSurgeryWork), which the file takes off the crowns. days: the live invoices of the plan by day (listHeldDiscountByDay), each { gd, s, p } = the discount it holds, its surgery
   services and its crown work: the discount counts for the surgery share up to the surgery services and the rest for the prosthesis share. own: what the day counted now held until now; it is
   told apart in the same way, so that the surgery share this day held itself is not looked for on another day, but it is not taken off. now: { s, p } = the surgery services and the crown work of
   the invoice counted now. What the crowns' invoices hold above their share (surgery was recorded after them) is off the surgery share too: onP, never given twice (a toman of rounding per day
   is none); what the surgery did not take of its share because of it (kept) stays with the crowns when more of them are made */
function generalDiscountLeftByPart(sh, d, days, now, above) {
  let uS = 0, uP = 0, ownS = 0, billed = 0; days.forEach(v => { const s = Math.max(0, Math.min(v.gd, v.s, sh.S - uS - ownS)); if (v.own) { ownS += s; return; } uS += s; uP += v.gd - s; billed += v.p; });
  const over = uP - crownDiscountShare(sh, d, billed), onP = over > days.length ? Math.min(over, sh.S - uS - ownS) : 0, S = sh.S - uS - onP, kept = onP ? Math.min(over, Math.max(0, sh.S - uS - Math.min(S, now.s) - above)) : 0;
  return { S, onP, P: Math.max(0, crownDiscountShare(sh, d, billed + now.p) + above + kept - uP) }; }
/* what of the surgery share S of the general discount is above the surgery work done, with the file's cost less it: only when nothing is left of the work in the file (its cost
   without the prosthesis share, the healing and «سایر خدمات»), and never what the surgery services of its invoices (books) can still take */
async function discountAboveSurgeryWork(db, d, sg, S, books) {
  if (!(S > 0) || !sg || !Array.isArray(sg.sessions) || !sg.sessions.length || sg.prs == null) return 0;
  const heal = healingUnitPrices(sg, await getHealingTariff(db, d)).reduce((a, x) => a + x, 0), oth = sumPendingOtherServices({ sessions: sg.sessions });
  return (Number(sg.actual) || 0) - (Number(sg.prs) || 0) - heal - oth > 1 ? 0 : Math.max(0, S - Math.max(0, await books())); }
/* V: the live invoices of the plan, each with held = the amount of the general discount it holds and own = it is of the day that is counted now → [{ gd, s, p, own }] in the order of the days,
   those without crowns first: on a day with surgery and crowns only what they leave of the surgery share can be of its surgery. The automatic invoice of a day and the
   differences posted for it later (cr, + or -) are one: what that day holds now */
async function listHeldDiscountByDay(db, o, V) {
  const CK = await clinicIncomeKeys(db, o.id), beside = listSessionsBesideCrowns(o), D = new Map();
  V.forEach(v => { const day = v.cr ? (parseJsonOr(v.cr, {}) || {}).day || v.day : v.day, key = v.by === 'خودکار' ? day : v.id, e = D.get(key) || { day, gd: 0, s: 0, p: 0, own: false }, l = parseJsonOr(v.lines, []); D.set(key, e);
    e.gd += v.held; e.s += sumDiscountedServices(l, 's', CK); e.p += sumDiscountedServices(l, 'p', CK, beside); if (v.own) e.own = true; });
  return [...D.values()].map(e => Object.assign(e, { gd: Math.max(0, e.gd), s: Math.max(0, e.s), p: Math.max(0, e.p) })).sort((a, b) => (a.p > 0) - (b.p > 0) || (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)); }
/* the services of a plan part (cat) that the general discount is taken of; never of the healing, which the patient's file charges in full beside it (the page's surgActual), nor of the
   prosthesis sessions beside the crowns of the plan (beside: listSessionsBesideCrowns) */
const listDiscountedServices = (L, cat, CK, beside) => (Array.isArray(L) ? L : []).filter(l => l && l.cat === cat && !isHealingDepositLine(l, CK) && !(beside && beside.has(prosthesisSessionOfWork(l.wk))));
const sumDiscountedServices = (L, cat, CK, beside) => listDiscountedServices(L, cat, CK, beside).reduce((a, l) => a + (Number(l.amt) || 0), 0);
/* the prosthesis sessions of a file whose work is not a step of the plan's crowns (a second delivery, a night guard, a re-cement …): the patient pays them in full, the plan's discount is not of
   them. marked: only those recorded since the file asks for a typed second delivery (followsTypedAmountRules), an earlier one stays as it was invoiced */
const listSessionsBesideCrowns = (o, marked) => new Set((((o && parseJsonOr(o.pros, null)) || {}).sess || []).filter(s => s && s.ty && !PROSTHESIS_STEPS_WITH_TEETH[s.ty] && (!marked || followsTypedAmountRules(s))).map(prosthesisSessionKey));
/* the general discount on an invoice by who bears it (w: c the clinic, d the doctor, t both by their parts of the income). parts: [[amount, the lines it is taken of], …]; the doctors' part of
   each is taken of the shares of its own lines only → { dC, dD, lines: those of the invoice with the share each doctor keeps (feeNet; x.kept of calculateInvoice) } */
function divideGeneralDiscount(w, lines, parts) {
  let dC = 0, dD = 0; const off = new Map();
  parts.forEach(([a0, X]) => { const t = X.reduce((s, l) => s + l.amt, 0), f = X.reduce((s, l) => s + (l.fee || 0), 0), a = Math.min(t, Math.max(0, a0)); if (!a) return;
    const d = w === 'c' ? 0 : Math.min(f, w === 'd' ? a : Math.round(a * f / t)); dD += d; dC += a - d; spreadDoctorDiscount(X, d).forEach((s, i) => off.set(X[i], s)); });
  return { dC, dD, lines: lines.map(l => Object.assign({}, l, { feeNet: (l.fee || 0) - (off.get(l) || 0) })) }; }
/* a confirmed plan gets a new total without the plan form (brand or plan chosen at reception, treatment type changed): the amounts of its general discount
   that the form stored (pay.gdAmt / gdS / gdP) follow the new plan. gd = { d, dS, dP } as the page counted them for it, taken only when they fit the plan's
   own terms: a percent of the amount before the discount (S + P: the page's parts after it; H: the ticked healing in S, never discounted), a toman amount
   as typed. A request without them (a page opened before this) → null: the stored amounts stay */
function readSentGeneralDiscount(pay, gd, S, P, H) {
  if (!pay || !gd || typeof gd !== 'object') return null;
  const v = Number(toEnglishDigits(String(pay.gdv == null ? '' : pay.gdv)).replace(/[^\d.]/g, '')) || 0; if (!(v > 0)) return null;
  const N = x => Math.round(Number(x)), d = N(gd.d), dS = N(gd.dS), dP = N(gd.dP); S = N(S); P = N(P); H = Math.max(0, N(H) || 0);
  if (![d, dS, dP, S, P].every(x => Number.isFinite(x) && x >= 0 && x < 1e13) || dS + dP > d) return null;
  if (pay.gdm === 'p') { const pc = Math.min(100, v); if (![0, H].some(h => Math.abs(d - (S + P - h + d) * pc / 100) <= 2)) return null; }
  else if (d > Math.round(v) || (d < Math.round(v) && S + P > H + 1)) return null;
  return { d, dS, dP }; }
function storeGeneralDiscountAmounts(pay, g) { if (pay && g) { pay.gdAmt = String(g.d); pay.gdS = String(g.dS); pay.gdP = String(g.dP); } }
const readSurgicalGuide = d => { const p = (d && d.pay) || {}; const j = ['U', 'L', 'B'].includes(p.sgdj) ? p.sgdj : ''; const a = parseDiscountOrGuideAmount(p.sgda); if (!j || !a) return null; const n = j === 'B' ? 2 : 1; return { n, a, amt: n * a, j }; };
/* what the live invoices of a file hold of its general discount, the differences posted for closed days too (null: the file has none) */
async function readHeldGeneralDiscount(db, plan) {
  const o = await getRow(db, plan), g = o && readGlobalDiscount(parseJsonOr(o.data, {}) || {}); if (!g) return null;
  const V = (await db.prepare("SELECT day, by, note, discC, discD, gdT, cd, cr, lines FROM fin_inv WHERE plan=? AND st='ok' ORDER BY day, no").bind(plan).all()).results;
  return { amt: g.amt, V, held: V.reduce((a, v) => a + (getInvoiceGlobalDiscount(v) || 0), 0) }; }
/* the general discount that the invoices of the file can hold now (due: the surgery share, as far as the automatic invoices have surgery work or crowns that take what is above it, and the share
   of the crown work in them) and the days whose automatic invoice has crowns (V: the live invoices). null: a file whose invoices do not hold the discount by plan part */
async function readDiscountDueByPart(db, plan, V) {
  const o = await getRow(db, plan), d = (o && parseJsonOr(o.data, {})) || {}, sg = parseJsonOr(o && o.surg, null), g = readGlobalDiscount(d), sh = g && fileCountsDiscountByPart(sg) ? readGlobalDiscountShares(d, g.amt) : null; if (!sh) return null;
  const CK = await clinicIncomeKeys(db, plan), beside = listSessionsBesideCrowns(o), sum = (L, cat) => L.reduce((a, v) => a + sumDiscountedServices(parseJsonOr(v.lines, []), cat, CK, beside), 0), auto = V.filter(v => v.by === 'خودکار');
  const P = crownDiscountShare(sh, d, sum(V, 'p')), above = Math.min(await discountAboveSurgeryWork(db, d, sg, sh.S, async () => sum(V, 's')), Math.max(0, sum(auto, 'p') - P)), byHand = V.filter(v => v.by !== 'خودکار').reduce((a, v) => a + (getInvoiceGlobalDiscount(v) || 0), 0);
  return { due: Math.min(sh.S, sum(auto, 's') + byHand + above) + P, days: listAutoInvoiceDays(V.filter(v => sum([v], 'p') > 0)) }; }
/* gd: what an invoice of such a file holds of the general discount, as it is recorded → what of it is of its surgery services; the rest is the share of its crown work (lines) */
async function surgeryPartOfHeldDiscount(db, plan, gd, lines, CK) {
  const o = await getRow(db, plan), d = (o && parseJsonOr(o.data, {})) || {}, g = readGlobalDiscount(d), sh = g && readGlobalDiscountShares(d, g.amt); if (!(gd > 0) || !sh) return gd;
  return Math.max(0, gd - crownDiscountShare(sh, d, sumDiscountedServices(lines, 'p', CK, listSessionsBesideCrowns(o)))); }
/* the works of a day changed (before: readHeldGeneralDiscount before the change). What the invoices lack then of the general discount the other days of the file take at once — an open day with
   its invoice built again (rebuildOpenDayForDiscount), a closed one with a difference of today; a day that held more than its share gives that back, and the day itself is counted once more and
   takes it. What they hold above it the crowns' own days give back, the last one first. By plan part a toman of rounding per day is neither. → the text for the person, '' when nothing moved */
async function moveGeneralDiscount(db, plan, before, day, by, role) {
  const T = []; let G = before && await readHeldGeneralDiscount(db, plan); if (!G) return '';
  const X = await readDiscountDueByPart(db, plan, G.V), due = X ? X.due : G.amt, near = X ? X.days.length : 0, all = G.held, count = async d => { T.push(await countDayForDiscount(db, plan, d, by, role)); G = await readHeldGeneralDiscount(db, plan); };
  if (X ? all < due - near : all < before.held) { for (const d of listAutoInvoiceDays(G.V).filter(d => d !== day)) { if (G.held >= due - near) break; await count(d); }
    if (G.held < all && listAutoInvoiceDays(G.V).includes(day)) await count(day); }
  if (X) for (const d of X.days.filter(d => d !== day).reverse()) { if (G.held <= due + near) break; await count(d); }
  return T.filter(Boolean).join(' '); }
/* the days with an automatic invoice (V: live invoices), a day whose difference is posted later too; and one of them counted again with the general discount of now: an open day has its
   invoice built again, a closed one gets a difference of today → the text for the person, '' without one */
const listAutoInvoiceDays = V => [...new Set(V.map(v => v.cr ? (parseJsonOr(v.cr, {}) || {}).day : v.by === 'خودکار' ? v.day : ''))].filter(Boolean).sort();
async function countDayForDiscount(db, plan, day, by, role, agreed) {
  if (!await isDayInClosedPeriod(db, day)) return rebuildOpenDayForDiscount(db, plan, day, by, role);
  const B = Object.assign(await readBooksBeforeCorrection(db, plan, day), { agreed }), now = B.was && agreed === 'cash' ? await countClosedDayInvoice(db, plan, day, null, true) : B.was, P = now && await postCorrectionDifference(db, plan, B, now, 0, by, role); return (P && P.warn) || ''; }
/* the plan was agreed again, or its treatment type changed, after days of it were invoiced, and its general discount is another one now (was, pay: the plan's payment terms before and
   now; was null: a plan changed since it was agreed, its terms of that time are not known): the automatic invoices follow it at once, as the file's cost does. Twice, for a day counted
   first still sees what the later ones held before. Only for surgery recorded since the discount is counted by plan part: an earlier file's invoices stay as they were recorded */
const generalDiscountTerms = pay => ['gdAmt', 'gdS', 'gdP', 'gdw'].map(k => k === 'gdw' ? String((pay || {})[k] || 'c') : parseDiscountOrGuideAmount((pay || {})[k])).join('|');
async function followGeneralDiscount(db, plan, was, pay, by, role) {
  try { if (was && generalDiscountTerms(was) === generalDiscountTerms(pay)) return; const o = await getRow(db, plan); if (!o || !fileCountsDiscountByPart(parseJsonOr(o.surg, null))) return;
    await initInvoiceLinkColumns(db); const V = (await db.prepare("SELECT day, by, cr, gdT FROM fin_inv WHERE plan=? AND st='ok' AND by='خودکار'").bind(plan).all()).results, D = listAutoInvoiceDays(V);
    if (!was && !parseDiscountOrGuideAmount((pay || {}).gdAmt) && !V.some(v => Number(v.gdT))) return;
    for (const d of D.length > 1 ? D.concat(D) : D) await countDayForDiscount(db, plan, d, by, role, true);
    await settlePostedDiscount(db, plan, by, role); } catch (e) { console.error('general discount of the plan', plan, e && e.message); } }
/* so too the cash discount of the plan's own terms, given, taken off or of another percent by an agreement after days of the surgery were invoiced. After a surgery done as planned the automatic
   invoices follow at once (followAgreedCashTerms; was: the plan and its total before, null: a plan changed since it was agreed). The recorded cost of a surgery that goes on, or of other work than
   the plan, is counted with the new terms only by the next session, or by the same-day edit of the last one: the invoices follow then (followCashTermsAtSession), and stay with the recorded cost until that. An open day keeps every line
   and share, only the discount changes; a closed one gets a difference of today. A file with the discount given on it (surg.m52d) follows that one. The old course of a paper file is no surgery
   of the plan: its end and its sessions count for nothing here (planSurgerySessions). A surgery done as planned of a file from before the general discount was counted by plan part ended with
   a difference that no work made (isCashCountDifference): it goes with the terms it came from */
const agreedCashTerms = (d, total) => !isPartialCashOption(d) && isCashDiscountActive(d, total) ? getCashDiscountPercent(d.pay || {}) + '|' + isExactCashDiscount(d.pay) : '';
/* is the difference of such a surgery only what its count left out of the 5% too much: the percent of the crowns' share of the general discount (was: the plan's terms then; to the toman only, and nothing forgiven for it) */
function isCashCountDifference(was, sg) { const d = was.d, g = readGlobalDiscount(d), sh = g && !fileCountsDiscountByPart(sg) && isExactCashDiscount(d.pay) && agreedCashTerms(d, was.total) ? readGlobalDiscountShares(d, g.amt) : null;
  return !!sh && sh.P > 0 && !Number(sg.waived) && Math.abs((Number(sg.diff) || 0) - sh.P * getCashDiscountPercent(d.pay) / 100) <= 1; }
async function followAgreedCashTerms(db, plan, was, by, role) {
  let o = await getRow(db, plan); const sg = parseJsonOr(o && o.surg, null) || {}, d = parseJsonOr(o && o.data, {}) || {}; if (!sg.finished || isPaperCourseEnd(d, sg) || (was && agreedCashTerms(was.d, was.total) === agreedCashTerms(d, Number(o.total) || 0))) return '';
  if (Number(sg.diff)) { if (!was || !isCashCountDifference(was, sg)) return ''; await clearSurgeryDifference(db, plan, { by, _role: role }, was); o = await getRow(db, plan); }
  return followCashTerms(db, o, by, role); }
/* edited: the last session itself was recorded before the new terms and is counted with them now (it keeps the time of its first save) */
async function followCashTermsAtSession(db, plan, by, role, edited) {
  const o = await getRow(db, plan), d = parseJsonOr(o && o.data, {}) || {}, S = planSurgerySessions(d, parseJsonOr(o && o.surg, null)), before = S[S.length - 2] || (edited ? S[0] : null);
  return before && String(d.ctotAt || '') > String(before.savedAt || '') ? followCashTerms(db, o, by, role) : ''; }
async function followCashTerms(db, o, by, role) {
  try { const sg = parseJsonOr(o.surg, null) || {}, d = parseJsonOr(o.data, {}) || {}, now = agreedCashTerms(d, Number(o.total) || 0); if (!planSurgerySessions(d, sg).length || sg.m52d) return '';
    await initFinance(db); await initInvoiceLinkColumns(db); const V = (await db.prepare("SELECT day, by, cr, cd FROM fin_inv WHERE plan=? AND st='ok' AND by='خودکار'").bind(o.id).all()).results; if (!now && !V.some(v => getInvoiceCashDiscount(v))) return '';
    for (const day of listAutoInvoiceDays(V)) if (await isDayInClosedPeriod(db, day)) await countDayForDiscount(db, o.id, day, by, role, 'cash'); else await bringDifferencesIntoDay(db, o.id, day); /* an opened period: the discount is taken of the works of the day with the differences posted for it */
    return await cashDiscountInvoices(db, o.id, by, role); } catch (e) { console.error('cash discount of the plan', o && o.id, e && e.message); return ''; } }
async function findOrCreateSurgicalGuideService(db) {
  let s = await db.prepare('SELECT id FROM fin_svc WHERE name=?').bind(SURGICAL_GUIDE_SERVICE).first();
  if (!s) { await db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind('svpk1sgd', SURGICAL_GUIDE_SERVICE, 's', 0, 'doctor', 990).run(); s = { id: 'svpk1sgd' }; }
  return s.id;
}
