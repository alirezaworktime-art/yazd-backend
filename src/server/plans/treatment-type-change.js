/* only prosthesis / only implants / complete: starting the prosthesis, and changing the type and its price later */
/* ---------- prosthesis-only plan confirmed → prosthesis starts at impression, reception books the impression ---------- */
function getPlannedProsthesisType(d) { const s = (d && d.s) || {}; const on = k => { const v = s[k]; return v && typeof v === 'object' && ((Array.isArray(v.sel) && v.sel.length) || (v.sel && typeof v.sel === 'object' && Object.keys(v.sel).length) || Number(v.cnt) > 0); }; return on('aox') ? 'aox' : on('ovd') ? 'ovd' : 'fix'; }

/* who changed the treatment type; its history line, and the prosthesis works of a patient who becomes «فقط پایه» */
/* the new amounts of a type change go into the plan data; returns the new total */
async function typeChangeInto(db, o, d, tc, now, req, role) {
  const ev = await loadTotalHistoryIfNeeded(db, o.id, d); tc.payWas = Object.assign({}, d.pay); recordNewPlanTotal(d, tc.old, tc.total, now, ev); if (tc.parts) d.parts = tc.parts; storeGeneralDiscountAmounts(d.pay, tc.gd); /* the general discount of the plan with the new type: the invoices read it */ if (tc.gdv != null) { d.pay.gdv = tc.gdv; if (tc.typed) d.pay.gdTyped = tc.typed; else delete d.pay.gdTyped; } /* discountLeftOnSurgery */ if (tc.q7t) { if (tc.q7t.length) d.q7t = tc.q7t; else delete d.q7t; }
  /* a session whose healings changed with the type: the books of its day before the change (null: an open day), for followRecordedHealings */
  if (tc.surg && tc.surg.healed.length) { const p = await getHealingTariff(db, d), ip = d.s && d.s.imp && d.s.imp.ip; if (ip && healingMarkOf(d) !== '0' && ownHealingPrice(d) === null) ip.ioh = String(p); /* one healing price per file (keepHealingPrice) */
    tc.books = []; for (const x of tc.surg.healed.filter(z => z.m).concat(listDaysOfChangedJaws(parseJsonOr(o.surg, {}) || {}, tc.surg.sg, '') /* a later day that charges a healing its earlier session no longer has, or the other way round */)) if (!tc.books.some(b => b.day === x.day)) tc.books.push({ ...x, shut: await readBooksBeforeCorrection(db, o.id, x.day) }); for (const b of tc.books) if (b.shut) b.shut.type = true; }
  d.h.typeBy = typeChangeBy(req, role); d.h.typeAt = now; return tc.total; }
/* the invoices of the days whose recorded healings changed with the type follow the file, as after a correction of the session: an open day's is built again, a closed one gets a difference of today */
async function followRecordedHealings(db, id, tc, by, role) {
  for (const b of tc.books || []) try { if (b.shut) await postBooksAfterCorrection(db, id, b.shut, b.n, by, role); else { await rebuildAutoInvoice(db, id, b.day, by); await settlePostedDiscount(db, id, by, role); } } catch (e) { console.error('type change healing', id, e && e.message); } }
const typeChangeBy = (req, role) => trimToLength((req && req._user && req._user.name) || ({ staff: 'منشی', consultant: 'مشاور', manager: 'مدیر' })[role] || '', 60);
/* the surgery record written with the new total in one statement, only while it is the one that was read: [set, where], values in that order */
const typeChangeSurgerySql = tc => tc && tc.surg ? [', surg=?, settle=?', ' AND surg=?'] : ['', ''];
const typeChangeSurgeryValues = (o, tc) => tc && tc.surg ? [[JSON.stringify(tc.surg.sg), tc.surg.settle], [o.surg]] : [[], []];
async function typeChangeDone(db, id, d, tc, now, role) {
  await db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), id, now, d.h.typeBy, role || '', 'planType', 'plan', 'نوع درمان عوض شد', trimToLength(tc.detail, 300)).run();
  if (tc.surg && tc.surg.less) { await db.batch([forgivenCutEvent(db, id, tc.surg.less, d.h.typeBy, role || '')]); VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0; }
  await followRecordedHealings(db, id, tc, d.h.typeBy, role);
  /* the prosthesis is back: its share of the general discount leaves the surgery invoices (when it goes, the agreed surgery part stays as it is, and so do they) */
  if (tc.toIOnly) await clearImplantOnlyProsthesis(db, id); else await followGeneralDiscount(db, id, tc.payWas, d.pay, d.h.typeBy, role); }

/* ---- pl11 (owner, 2026-11-05): reception «فقط ایمپلنت» (surgery only; no prosthesis stage, impression or lab tasks) and «فقط اوردنچر» ---- */
const isImplantOnly = o => { try { return !!(((parseJsonOr(o && o.data, {}) || {}).h || {}).iOnly); } catch (e) { return false; } };
async function clearImplantOnlyProsthesis(db, id) {
  if (!id) return; const o = await getRow(db, String(id)); if (!o || !isImplantOnly(o)) return;
  await db.batch([db.prepare('UPDATE plans SET pros=NULL WHERE id=? AND pros IS NOT NULL').bind(o.id), closeTasks(db, o.id, ['impr', 'labready', 'pcall', 'pweek', 'pfail'], 'فقط ایمپلنت — پروتز جای دیگر'), bumpQueueVersion(db)]);
}

/* ---- treatment type after the waiting stage (owner, 2026-12-20): reception, the consultant or the manager may change «فقط پروتز / فقط پایه
   ایمپلنت / فقط اوردنچر» at any stage. Only «فقط پایه» changes money: the prosthesis part leaves the plan (total less the stored prosthesis part)
   or comes back (the page prices the prosthesis part; it is added to the stored total);
   the amounts stored per plan for reception's choice (data.q7t) are of the old type: typeChangeAmounts. The history keeps who, when, before and
   after; version and accepted amount follow the new total (recordNewPlanTotal), so balance, settlement, invoice and reports all read the new total. ---- */
const TYPE_KEYS = ['pOnly', 'iOnly', 'oOnly'];
const treatmentTypeLabel = h => h && h.iOnly ? 'فقط پایه ایمپلنت' : h && h.pOnly ? 'فقط پروتز' : h && h.oOnly ? 'فقط اوردنچر' : 'کامل';
/* the prosthesis part of the stored total: the stored parts (scaled when they no longer add up), else the page's split of the old plan */
function storedProsthesisPart(d, old, was) {
  const pt = d && d.parts, S = pt && Number(pt.S), P = pt && Number(pt.P), N = v => Math.round(Number(v));
  if (Number.isFinite(S) && Number.isFinite(P) && S >= 0 && P >= 0 && S + P > 0) return Math.abs(S + P - old) <= 1 ? P : old - Math.round(old * S / (S + P));
  const ws = was && N(was.S), wp = was && N(was.P);
  if (Number.isFinite(ws) && Number.isFinite(wp) && ws >= 0 && wp >= 0 && Math.abs(ws + wp - old) <= 1) return wp;
  return null;
}
/* td4 #4 (owner, 2026-12-21): the healing a ticked plan (imp.ip.hlc '1') has in its total, for a type: «فقط پایه» charges it on every implant unit,
   any other type only on overdenture bases (the page's calcPlanHealing); a typed count (imp.ip.iohn) wins. hp = the plan's healing tariff. */
function planHealingForType(d, iOnly, hp) { const S = (d && d.s) || {}, ip = (S.imp && S.imp.ip) || {}; if (String(ip.hlc) !== '1' || !(hp > 0)) return 0;
  const byUnits = !!healingModeOf(d), ovd = uncoveryUnits({ ovd: S.ovd }); if (byUnits ? !uncoveryUnits(S) : !iOnly && !ovd) return 0; /* a plan with the healing of every implant unit (imp.ip.hlm): the same for every type */
  const n = String(ip.iohn == null ? '' : ip.iohn).trim() !== '' ? parseDecimalOrZero(String(ip.iohn)) : iOnly || byUnits ? uncoveryUnits(S) : ovd; return Math.round(n * hp); }
/* the stored amounts of the plans when «فقط پایه» changes. Plan not chosen yet, or no brand to choose: they go, and plan / brand are chosen as on a plan
   without them (recordChosenPlan checks the page's amounts against the total). Plan chosen, brand still open: the total is not of this plan yet, so the page's new
   amounts of it (amt.q7t) replace the stored ones, no higher without the prosthesis part and no lower with it, but for the ticked healing. null = refused */
function typeChangeAmounts(d, iOnly, amt, hp) {
  const q = d.q7t; if (!(Array.isArray(q) && q.length === 1 && d.brand === 'ref' && d.pay && d.pay.blater)) return [];
  if (healingByCount(d) && !(amt && amt.healUnits)) return null; /* an older page: its amounts are without the healing by units */
  if (!pageCountsExact(d.pay, amt)) return null; /* an older page: its amounts are rounded */
  const x = (amt && amt.q7t) || {}, old = (q[0] && q[0].t) || {}, H = Math.max(planHealingForType(d, 0, hp), planHealingForType(d, 1, hp)), t = {};
  for (const k of IMPLANT_BRAND_CODES) { if (!(Number(old[k]) > 0)) continue; const v = Math.round(Number(x.t && x.t[k])); if (!(v > 0 && v < 1e13) || (iOnly ? v > Number(old[k]) + H : v < Number(old[k]) - H)) return null; t[k] = v; }
  return [Object.assign({ t }, x.p === 0 || x.p === 1 ? { p: x.p } : {})];
}
/* the prosthesis part comes back to a plan agreed as «فقط پایه ایمپلنت» with a general discount in toman: that discount was all on the surgery part and is
   now split by the two parts, so adding the page's prosthesis part (already less its share) to the stored total would take that share off twice. The page
   counts the stored plan with both types (amt.wasGd, amt.gd: the discount before and after, each fitting the plan's terms); when its total is the server's
   total t plus exactly the share that left the surgery part, it is the plan's total. On a plan whose surgery part is all in cash the cash discount is of
   the surgery part after its share of the general discount, so it grows with the share that left: the page's surgery parts before and after
   (amt.was.S, amt.parts.S; apart by that share and the healing that follows the type) give it, counted as the plan's terms count it (roundCashDiscount,
   never of the ticked healing). A cash amount typed in the terms: not worked out here. A percent discount needs none of this (each part keeps its own
   percent). null = the server's total stays */
function completeTypeTotalWithDiscountShare(d, amt, t, hp) {
  const p = (d && d.pay) || {}; if (p.gdm === 'p' || !amt || !amt.parts || !amt.was) return null;
  const H1 = planHealingForType(d, 0, hp), H0 = planHealingForType(d, 1, hp), g1 = readSentGeneralDiscount(p, amt.gd, amt.parts.S, amt.parts.P, H1), g0 = readSentGeneralDiscount(p, amt.wasGd, amt.was.S, amt.was.P, H0);
  const x = Math.round(Number(amt.total)); if (!g0 || !g1 || !(g0.dS > g1.dS) || !Number.isFinite(x) || x < 0 || x >= 1e13) return null;
  let cash = 0; /* what the cash discount grows by */
  if (!isPartialCashOption(d) && isCashDiscountActive(d, t)) { if (!isBlankValue(p.cash)) return null;
    const S0 = Math.round(Number(amt.was.S)), S1 = Math.round(Number(amt.parts.S)), pct = getCashDiscountPercent(p), of = (S, H) => roundCashDiscount(p, Math.max(0, S - H) * pct / 100);
    if (Math.abs(S1 - S0 - (g0.dS - g1.dS) - (H1 - H0)) > 2) return null; cash = of(S1, H1) - of(S0, H0); }
  return Math.abs(x - (t + g0.dS - g1.dS - cash)) <= 1 ? x : null; }
/* the healings a plan that is not charged by count (healingByCount: older plans, ticked or without the mark) charges only as «فقط پایه», and its sessions recorded as another type do not name: each base
   closed with a healing gets its tick (ses.hlk, ses.hl), as the surgery day of a «فقط پایه» file and a correction of the session record it — cover bases have none, and no base has one when the plan charges
   no healing (imp.ip.hlc '0'). A session left without them would be counted as an old one of a «فقط پایه» file: a healing for every implant. Only the sessions of the plan (planSurgerySessions): the old course
   of a paper file is not priced by it. Changes the sessions of sg;
   → [{ i, day, n, m, hl, hlk }], what each changed session had (putHealingsBack) and how many healings it got (m: 0 = its invoice stays untouched) */
function tickHealingsOfBases(d, sg) { const L = [], free = healingMarkOf(d) === '0', own = planSurgerySessions(d, sg);
  sg.sessions.forEach((s, i) => { if (!own.includes(s) || Number(s.hlr) || (isTypedCount(s.hl) && !Array.isArray(s.hlk))) return; const imp = s.imp && typeof s.imp === 'object' ? s.imp : {}, had = Array.isArray(s.hlk) ? s.hlk : [];
    const K = Object.keys(imp).filter(k => had.includes(k) || (!free && imp[k] && isHealingCover(imp[k].ht) && !(Number(s.ucf) && imp[k].rs === 'fail' && !Number(imp[k].rep)))); if (isTypedCount(s.hl) && K.length === had.length) return;
    L.push({ i, day: tehranDay(s.at), n: i + 1, m: K.length - had.length, hl: s.hl, hlk: s.hlk }); s.hlk = K; cleanSessionHealing(s); }); return L; }
function putHealingsBack(sg, L) { return L.map(x => { const s = sg.sessions[x.i]; for (const k of ['hl', 'hlk']) if (x[k] === undefined) delete s[k]; else s[k] = x[k]; return { day: x.day, n: x.n, m: x.m }; }); }
/* a plan with an ended surgery agreed again with another total: the prosthesis part of the plan that surgery was counted with is kept beside it (surg.planP: t its total, p its prosthesis part, g the
   general discount that was taken off it), for a later change of the treatment type and for what the parts cost now (calculatePartCosts). o: the row before the new agreement → the statements to add to its batch */
const countedPlanOf = (d, planned, p) => ({ t: planned, p, g: crownsGeneralDiscount(d, null) });
/* what the general discount of the plan takes off crowns of `price` toman (before it; null: the crowns of the plan). null: a discount stored without its parts */
function crownsGeneralDiscount(d, price) { const g = readGlobalDiscount(d), sh = g && readGlobalDiscountShares(d, g.amt); return !g ? 0 : !sh ? null : price == null ? sh.P : crownDiscountShare(sh, d, price); }
function keepCountedPlanOps(db, o) { const sg = o && parseJsonOr(o.surg, null), d = (o && parseJsonOr(o.data, null)) || {}, T = Number(o && o.total) || 0; if (!sg || !sg.finishedAt || sg.prs == null || isPaperCourseEnd(d, sg) || Math.abs((Number(sg.planned) || 0) - T) > 1) return [];
  const p = storedProsthesisPart(d, T, null); return p == null ? [] : [db.prepare("UPDATE plans SET surg=json_set(surg,'$.planP',json(?)) WHERE id=? AND surg=?").bind(JSON.stringify(countedPlanOf(d, Number(sg.planned) || 0, p)), o.id, o.surg)]; }
/* that prosthesis part while the difference is still the one of that plan; null = not known */
const countedPlanKept = sg => sg.planP && Number(sg.planP.t) === Number(sg.planned) ? Number(sg.planP.p) : null;
/* a correction counted the crowns of an ended surgery again with the plan of now, its general discount too: so is the prosthesis part they are compared with */
function recountCountedPlan(sg, d) { const p = countedPlanKept(sg); if (p == null || !sg.finished) return; const was = sg.planP.g, now = was == null ? null : crownsGeneralDiscount(d, p + was); if (now == null) delete sg.planP; else sg.planP = { t: sg.planP.t, p: p + was - now, g: now }; }
/* a file with surgery sessions: their cost (surg.actual) carries the crowns of the implants placed (surg.prs), so when the prosthesis part leaves the plan it
   leaves the sessions too, and when it comes back their crowns come back — else the file total (plan + actual - planned) loses or keeps them twice.
   Leaving: the stored share; the healings of the bases closed with one, charged only as «فقط پایه», come in (tickHealingsOfBases; the cash discount of a plan agreed before the healing mark covers them too,
   as in its invoices: getPlanCashDiscountTerms), and the invoices follow (healed: the days). heal: the more healing in the plan itself (planHealingForType), 0 for a plan without the mark: its healing was
   never in its total, so what comes in is an open difference. Kept in sg.typeCut: a / n the cost left and the sessions, ret the healings returned by then, hl what tickHealingsOfBases changed, st the settlement as it was left;
   was / diff / prs / planned / planP / settled the cost, its difference, the crowns, the plan it was counted with (countedPlanOf) and the settlement before.
   Coming back: as it was while the cost is still the one left then; work done exactly as planned gets the plan's part (not with such a healing: the plan has it on every implant or on none, the work on the
   bases closed with one); other work is priced by the page (amt.surg: n sessions, d what their cost grows by, prs the crowns in it). planned = the new total, and a settled difference stays settled.
   A patient sent to surgery again (surg.finished off): the difference of the end before (the file counts it, or the work recorded since: surgeryDifferenceNow) is kept, so the crowns leave and enter it too. When the cost moved since that end (a
   session not ended yet, a correction), the end's own crowns are those kept by toSurgery (surg.endPrs), or its implants' share of all: the next end counts everything again.
   Agreed again since the last session (stays): the cost and its crowns stay as recorded until the next session counts them with the plan of now; only the healings follow the type already, in the sessions, their
   cost and their invoices, else that session would count one for every implant and the invoices none.
   That is while the file counts no difference of an end. Once it does, the crowns are in that difference: they leave it and come back as they would have before the new agreement, against the plan it was
   counted with (then: countedPlanKept; coming back, the one kept in typeCut while planned is still the one left, typeCut.pl). That plan not known (agreed again before this was kept): as recorded.
   null: nothing to change (no sessions, only the old course of a paper file, sessions saved without prs, a cost that does not fit its difference); else { sg, settle } or { error } */
function surgeryForNewType(o, d, old, total, toIOnly, P, amt, heal, hp) {
  const sg = parseJsonOr(o.surg, null); if (!sg || isPaperCourseSurgery(d, sg) || sg.prs == null || !Array.isArray(sg.sessions) || !sg.sessions.length) return null;
  const a = Number(sg.actual), p = Number(sg.prs), diff = Number(sg.diff) || 0, settled = Number(sg.settledDiff) || 0, n = sg.sessions.length;
  const again = !sg.finished && !!sg.finishedAt && !isPaperCourseEnd(d, sg), moved = again && Math.abs(a - (Number(sg.planned) || 0) - diff) > 1, ended = sg.finished || (again && !moved);
  const placedIn = L => L.reduce((t, s) => t + Object.keys((s && s.imp) || {}).length, 0), own = planSurgerySessions(d, sg), placed = placedIn(own), before = placed ? placedIn(own.filter(s => String((s && (s.savedAt || s.at)) || '') <= String(sg.finishedAt))) / placed : 1; /* the part of the implants placed by the end before */
  const endCrowns = sg.finished ? p : sg.endPrs != null ? Number(sg.endPrs) : Math.round(p * before), planned = Number(sg.planned) || 0, agreedAgain = Math.abs(planned - old) > 1, counted = sg.finished || again; /* counted: the file counts the difference of an end */
  /* agreed again: the crowns of the plan the difference was counted with (work done as planned: its own crowns), or its total before the crowns left */
  const then = !agreedAgain || !counted ? null : !toIOnly ? (sg.typeCut && sg.typeCut.pl === planned ? sg.typeCut.planned : null) : countedPlanKept(sg) != null ? countedPlanKept(sg) : ended && !diff ? endCrowns : null, stays = agreedAgain && then == null;
  if (then != null) { old = planned; total = toIOnly ? planned - then : then; if (toIOnly) o = Object.assign({}, o, { total: planned, data: Object.assign({}, d, { parts: { S: planned - then, P: then } }) }); }
  const counts = !toIOnly ? null : then == null ? (agreedAgain ? null : countedPlanOf(d, planned, Math.max(0, old + heal - total))) : countedPlanKept(sg) != null ? sg.planP : { t: planned, p: then, g: null }; /* the plan the crowns that leave were counted with */
  const endCost = old + diff; if (!Number.isFinite(a) || !Number.isFinite(p) || (sg.finished && Math.abs(a - planned - diff) > 1)) return null;
  const state = () => ({ d: Number(sg.settledDiff) || 0, p: sg.settledPrs, s: o.settle || '' }), cut = sg.typeCut, x = (amt && amt.surg) || {}, grows = Math.round(Number(x.d)), sent = Number(x.n) === n && Number.isFinite(grows); delete sg.typeCut;
  const work = toIOnly && settled ? settled - settledProsthesisShare(sg, calculatePartCosts(o, sg).dP) : settled; /* of what was settled, the part that is not crowns */
  const ret = Number(sg.hlRet) || 0, back = !toIOnly && cut && cut.a === a && cut.n === n && !(cut.hl && cut.ret !== ret); let actual, prs = 0, typeCut = null, healed = [], more = 0;
  /* the healings of the sessions in toman; those recorded by the end before */
  const pct = healingMarkOf(d) === '' && !sg.m52d && !isPartialCashOption(d) && isCashDiscountActive(d, total) ? getCashDiscountPercent(d.pay || {}) : 0, sum = L => healingUnitPrices({ sessions: L }, hp).reduce((t, x) => t + x, 0), worth = L => sum(L) - roundCashDiscount(d.pay || {}, sum(L.filter(s => !(s && s.hlm))) * pct / 100) /* a session that decides its healing itself has no discount on it */, byEnd = () => sg.sessions.filter(s => String((s && (s.savedAt || s.at)) || '') <= String(sg.finishedAt));
  const kept = () => ({ n, was: a, diff, prs: p, endPrs: sg.endPrs, planned: Number(sg.planned) || 0, ...(counts ? { planP: counts } : {}), settled: state(), ...(healed.length ? { hl: healed, ret } : {}) }), left = (c, settle) => { sg.typeCut = Object.assign({ a: sg.actual, pl: sg.planned }, c, { st: { d: Number(sg.settledDiff) || 0, p: sg.settledPrs, s: settle } }); };
  const restSettled = () => { sg.settledDiff = cut.settled.d; if (cut.settled.p != null) sg.settledPrs = cut.settled.p; else delete sg.settledPrs; return sg.diff === cut.diff || sg.diff === cut.settled.d ? cut.settled.s : 'pending'; }, untouched = () => JSON.stringify(cut.st) === JSON.stringify(state()); /* nothing was settled meanwhile */
  let came = 0; if (toIOnly && !healingByCount(d)) { const h0 = worth(sg.sessions), e0 = again ? worth(byEnd()) : 0; healed = tickHealingsOfBases(d, sg); came = worth(sg.sessions) - h0; more = again ? worth(byEnd()) - e0 : came; }
  if (then != null && toIOnly && heal > 0) total += more; /* the plan of now has the ticked healing in its total: what came in is no difference */
  if (stays) { let settle = o.settle || '';
    if (toIOnly) { const c = kept(); sg.actual = a + came; if (counted && heal > 0) sg.planned = c.planned + came; else if (counted && more) { sg.diff = diff + more; settle = 'pending'; } if (healed.length) left(c, settle); }
    else if (!(back && cut.hl)) return null;
    else { healed = putHealingsBack(sg, cut.hl); Object.assign(sg, { actual: cut.was, prs: cut.prs, planned: cut.planned });
      if (counted) { sg.diff = cut.diff; if (cut.endPrs != null) sg.endPrs = cut.endPrs; else delete sg.endPrs; settle = untouched() ? restSettled() : sg.diff - settled ? 'pending' : ''; } }
    return { sg, settle, from: a, less: 0, healed }; }
  if (toIOnly) {
    actual = (ended && !diff && !(heal > 0) ? total : Math.max(0, a - p)) + came;
    typeCut = kept(); }
  else if (back && (then != null || heal > 0 || !(ended && !diff && !cut.diff))) { actual = cut.was; prs = cut.prs; }
  else if (then == null && ended && !diff && !(heal > 0)) { actual = total; prs = P; }
  else { prs = Math.round(Number(x.prs)); if (!sent || !(prs >= 0) || !(a + grows >= prs) || a + grows >= 1e13) return { error: PLAN_TOTAL_MISMATCH_ERROR }; actual = a + grows; }
  if (back && cut.hl) healed = putHealingsBack(sg, cut.hl);
  Object.assign(sg, { actual, prs, planned: total }); if (!toIOnly && then != null && cut.planP) sg.planP = cut.planP; let settle = o.settle || '';
  if (ended || moved) { sg.diff = actual - total; if (!sg.finished) sg.endPrs = prs;
    if (moved && back) { sg.diff = cut.diff; if (cut.endPrs != null) sg.endPrs = cut.endPrs; else delete sg.endPrs; }
    else if (moved) { sg.endPrs = toIOnly ? 0 : Math.round(prs * before); sg.diff = endCost - (toIOnly ? endCrowns : 0) + (toIOnly ? more : Math.round((actual - a) * before)) - total; }
    if (back && untouched()) settle = restSettled();
    else { const now = diff !== settled ? sg.diff - work : toIOnly && !(heal > 0) ? more : 0; /* a difference still open stays open with what is left of it, and the healings that came in are open */ settleWholeDifference(sg); if (now) { sg.settledDiff -= now; delete sg.settledPrs; }
      settle = now ? 'pending' : settle === 'pending' ? '' : settle; } }
  const less = toIOnly ? fitForgivenToCrowns(o, sg, old + diff - total - (Number(sg.diff) || 0)) : 0; /* money forgiven for the crowns never becomes a credit */
  if (typeCut) left(typeCut, settle);
  return { sg, settle, from: a, less, healed };
}
/* a general discount in toman of a file with surgery sessions, when the crowns leave the plan: their share of it (pay.gdP) leaves with them — the new total, the cost of the sessions and the
   invoices keep the surgery share only (pay.gdS). So that is the plan's discount from then on (pay.gdv), and every later count of the page and of the invoices is the same as the file. The discount as it was
   typed is kept beside it (pay.gdTyped: v typed, k kept) and is the plan's again when they come back, unless somebody typed another one meanwhile (the page:
   discountBeforeTypeChange). A percent needs none of this. Not for a surgery recorded before the discount was counted by plan part: its invoices hold the whole discount and stay so.
   → { v, k } or null */
const typedDiscountOf = pay => Math.round(Number(toEnglishDigits(String((pay || {}).gdv == null ? '' : pay.gdv)).replace(/[^\d.]/g, ''))) || 0;
function discountLeftOnSurgery(d, sg) { const g = readGlobalDiscount(d), sh = g && d.pay.gdm !== 'p' && fileCountsDiscountByPart(sg) ? readGlobalDiscountShares(d, g.amt) : null, v = typedDiscountOf(d.pay);
  return sh && sh.S < v && sh.S + sh.P === g.amt ? { v: String(d.pay.gdv), k: sh.S } : null; }
function payBeforeTypeChange(d) { const p = d.pay || {}, c = p.gdTyped; return c && p.gdm !== 'p' && typedDiscountOf(p) === c.k ? Object.assign({}, p, { gdv: c.v }) : null; }
/* null = same type; { error } = refused; else the new flags, total, parts, the general discount of the new type (gd, when the page sent one that fits), the
   surgery record of the new type (surg, surgeryForNewType) and the history line. hp: the plan's healing tariff (td4 #4) */
function treatmentTypeChange(o, d, p, amt, hp) {
  const h0 = d.h || {}, nx = {}; TYPE_KEYS.forEach(k => { nx[k] = p[k] ? 1 : 0; });
  if (nx.pOnly + nx.iOnly + nx.oOnly > 1) return { error: 'فقط یکی از «فقط پروتز»، «فقط پایه ایمپلنت» و «فقط اوردنچر» را بزنید.' };
  if (TYPE_KEYS.every(k => (h0[k] ? 1 : 0) === nx[k])) return null;
  const old = Number(o.total) || 0, agreed = ['confirmed', 'modified'].includes(o.status || ''), N = v => Math.round(Number(v));
  let total = old, parts = d.parts && typeof d.parts === 'object' ? Object.assign({}, d.parts) : null;
  if ((h0.iOnly ? 1 : 0) !== nx.iOnly) {
    const pr = parseJsonOr(o.pros, null);
    if (nx.iOnly && pr && Array.isArray(pr.sess) && pr.sess.length) return { error: 'برای این بیمار جلسه‌ی پروتز ثبت شده است؛ «فقط پایه ایمپلنت» با پروتز انجام‌شده جور نیست.' };
    if (agreed && nx.iOnly) { /* the prosthesis part leaves the plan */
      const P = storedProsthesisPart(d, old, amt && amt.was);
      if (P == null) return { error: PLAN_AMOUNT_MISSING_ERROR };
      total = Math.max(0, old - Math.max(0, P) + planHealingForType(d, 1, hp) - planHealingForType(d, 0, hp)); parts = { S: total, P: 0 }; /* td4 #4: the healing follows the type */
    } else if (agreed) { /* the prosthesis part comes back, priced by the page from the stored plan */
      const P = N(amt && amt.parts && amt.parts.P); /* the prosthesis part is never discounted: it adds to the stored total as it is */
      if (!Number.isFinite(P) || P < 0 || old + P >= 1e13) return { error: PLAN_TOTAL_MISMATCH_ERROR };
      const dH = planHealingForType(d, 0, hp) - planHealingForType(d, 1, hp); /* td4 #4: a ticked healing «کامل» does not charge leaves the surgery part */
      total = Math.max(0, old + P + dH); const x = completeTypeTotalWithDiscountShare(d, amt, total, hp); if (x != null) total = x; parts = { S: Math.max(0, total - P), P };
    } else if (amt && Number.isFinite(N(amt.total)) && N(amt.total) >= 0 && N(amt.total) < 1e13) total = N(amt.total); /* a plan not agreed yet: the page's amount (not owed) */
  }
  let q7t, gdv = null; /* undefined = as stored */
  if (d.q7t && (h0.iOnly ? 1 : 0) !== nx.iOnly) { q7t = typeChangeAmounts(d, nx.iOnly, amt, hp); if (!q7t) return { error: PLAN_TOTAL_MISMATCH_ERROR }; }
  const surg = agreed && (h0.iOnly ? 1 : 0) !== nx.iOnly ? surgeryForNewType(o, d, old, total, nx.iOnly, parts.P, amt, planHealingForType(d, 1, hp) - planHealingForType(d, 0, hp), hp) : null; if (surg && surg.error) return { error: surg.error };
  const detail = 'نوع درمان از «' + treatmentTypeLabel(h0) + '» به «' + treatmentTypeLabel(nx) + '»' + (total !== old ? ' · جمع طرح از ' + old + ' به ' + total : '') + (surg && surg.sg.actual !== surg.from ? ' · هزینه‌ی جراحی انجام‌شده از ' + surg.from + ' به ' + surg.sg.actual : '');
  const typed = agreed && h0.iOnly && !nx.iOnly ? payBeforeTypeChange(d) : null, left = surg && nx.iOnly ? discountLeftOnSurgery(d, surg.sg) : null;
  let gd = agreed && (h0.iOnly ? 1 : 0) !== nx.iOnly && amt && amt.parts ? readSentGeneralDiscount(typed || d.pay, amt.gd, amt.parts.S, amt.parts.P, planHealingForType(d, nx.iOnly, hp)) : null;
  if (typed) { if (!gd) return { error: PLAN_TOTAL_MISMATCH_ERROR }; gdv = typed.gdv; } /* a page opened before: its prosthesis part is not of the whole discount */
  if (left) { gd = { d: left.k, dS: left.k, dP: 0 }; gdv = left.k.toLocaleString('en-US'); }
  return { nx, total, parts, old, detail: detail + (gdv != null ? ' · تخفیف کلی مشاور از ' + typedDiscountOf(d.pay) + ' به ' + typedDiscountOf({ gdv }) : ''), toIOnly: !!nx.iOnly && !h0.iOnly, q7t, gd, gdv, typed: left, surg };
}
