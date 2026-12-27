/* the healing abutments given as a refundable deposit: count, price, charge and return */
const getHealingDepositName = () => typeof HEALING_DEPOSIT_SERVICE !== 'undefined' ? HEALING_DEPOSIT_SERVICE : 'هیلینگ امانی'; /* the healing deposit is refunded on return: never discounted */
/* td4: every healing deposit line, the re-implant one («هیلینگ امانی · کاشت مجدد», finance/reimplant-half-tariff.js) too — that one only for a new
   record (K: clinicIncomeKeys of the plan; its work key's record), an older one was discounted and stays so */
const isHealingDepositLine = (l, K) => !!l && (l.name === getHealingDepositName() || l.name === HEALING_COST_SERVICE || l.name === getReimplantServiceName(HEALING_COST_SERVICE) /* healing as a cost: never discounted either */ || (l.name === getReimplantServiceName(getHealingDepositName()) && (!K || K.has(String(String(l.wk || '').split('@')[1] || '').split('.')[0]))));

/* ---------- owner, 2026-12-14: healing abutments of «فقط پایه ایمپلنت» patients (h.iOnly) are charged as a refundable deposit
   - the surgery day records how many healings were closed (ses.hl, 0..99); the surgery amount takes hl × the plan's healing tariff (imp.ip.ioh,
     else settings prices.io_heal) instead of the plan (which shows it only as an estimate, outside the treatment cost);
   - accounting: the service «هیلینگ امانی» (clinic, a normal service) × hl at that tariff;
   - «عودت هیلینگ» (returnHealingDeposit, reception / consultant / accountant / manager): n returned healings ≤ closed − returned; the file's cost falls by
     n × the tariff (sg.hlBack, calculatePatientBalance) and whatever of it the patient had paid becomes an open refund (paid out by the accountant as any refund). ---------- */
const HEALING_DEPOSIT_SERVICE = 'هیلینگ امانی';
/* owner, 2026-12-23: healing for every implant patient, by the number of fixtures placed (cover or healing alike). The plan says how (imp.ip.hlm): 'c' = a
   cost (the service «هیلینگ», not refundable), 'd' = a deposit («هیلینگ امانی», given back on return); a plan without hlm keeps the rules above. A session of
   the present page carries hlr: 1 and hl = the number typed (hla: 0; without hla: healingOfEveryFixture), or hla: 1 and hl = the automatic one, all its implant units (charged: sessionsWithChargedHealings); units of re-implanted teeth at half */
const HEALING_COST_SERVICE = 'هیلینگ';
const healingModeOf = d => { const v = (((((d || {}).s) || {}).imp || {}).ip || {}).hlm; return v === 'c' || v === 'd' ? v : ''; };
const healingByCount = d => !!healingModeOf(d) && healingMarkOf(d) === '1';
/* owner, 2026-12-26: healing is no longer in the treatment plan; each surgery session decides for itself, whatever the plan says: ses.hl = the number charged (0 = the
   tick «هزینه هیلینگ» of the surgery sheet is off) and ses.hlm = 'c' a cost / 'd' a deposit. A session recorded before that has no hlm and goes by its plan. A plan
   agreed earlier with healing in its total keeps it there: the surgery cost takes the place of the plan's, so it is never charged twice */
const healingTypeOf = (d, ses) => ses && (ses.hlm === 'c' || ses.hlm === 'd') ? ses.hlm : healingModeOf(d) === 'c' ? 'c' : 'd';
const healingServiceOf = (d, ses) => ses && Number(ses.hlr) && healingTypeOf(d, ses) === 'c' ? HEALING_COST_SERVICE : HEALING_DEPOSIT_SERVICE;
/* a session / the surgery record with only the healings that can be returned: those charged as a cost count for none */
const depositOfSession = (d, x) => x && healingTypeOf(d, x) === 'c' ? Object.assign({}, x, { hl: null }) : x;
const healingDepositsOf = (d, sg) => Object.assign({}, sg, { sessions: ((sg && Array.isArray(sg.sessions) && sg.sessions) || []).map(x => depositOfSession(d, x)) });
const parseHealingCount = v => { const n = Math.round(Number(String(v == null ? '' : v).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))); return Number.isFinite(n) ? Math.max(0, Math.min(99, n)) : 0; };
/* the healing price written in the plan (imp.ip.ioh), 0 too; null = none written */
const ownHealingPrice = d => { const v = ((((d || {}).s || {}).imp || {}).ip || {}).ioh; return String(v == null ? '' : v).trim() === '' ? null : parseTariffAmount(v) || 0; };
async function getHealingTariff(db, d) { const a = ownHealingPrice(d); if (a !== null) return a;
  try { const s = await readSettings(db); return parseTariffAmount((((s || {}).prices || {}).io_heal || {}).price) || 0; } catch (e) { return 0; } }
/* One healing price per file: fixed when its first surgery session that can carry healings is recorded, kept in the plan (imp.ip.ioh; '0' = none charged), and
   used from then on by the page and the server for every session, count, invoice line, correction and return. A save or a settings change cannot move it.
   A file operated before this rule with no price in its plan: fixed at first use at the price of chargedHealingPrice. */
const chargedHealings = (d, x) => !x || x.arc ? 0 : isTypedCount(x.hl) ? parseHealingCount(x.hl) : ((d || {}).h || {}).iOnly ? uncoveryUnits(x.s) : 0; /* without a count: an old «فقط پایه» session, charged by its implants */
const healingPriceFixed = (d, sg) => ((sg && sg.sessions) || []).some(x => x && !x.arc && (Number(x.hlr) || healingMarkOf(d) !== '0') && (isTypedCount(x.hl) || chargedHealings(d, x) > 0)); /* a session of a plan with the tick off recorded before the surgery day decided by itself fixed none */
/* the statements that write the fixed price; p: the price of the first session, when it is not the plan's (healingPriceGuard) */
async function keepHealingPrice(db, o, sg, p) { const d = parseJsonOr(o.data, {}) || {}, im = (d.s || {}).imp, own = ownHealingPrice(d); if (!im || typeof im !== 'object' || !healingPriceFixed(d, sg)) return [];
  const q = p != null ? p : own !== null ? own : await chargedHealingPrice(db, o, d); return q === own ? [] : [healingPriceIntoPlan(db, o.id, q)]; }
const healingPriceIntoPlan = (db, id, p) => db.prepare("UPDATE plans SET data=json_set(CASE WHEN json_type(data,'$.s.imp.ip')='object' THEN data ELSE json_set(data,'$.s.imp.ip',json('{}')) END,'$.s.imp.ip.ioh',?) WHERE id=? AND json_valid(data)").bind(String(p), id);
/* the price of the file: the plan's; a plan without one (a session recorded before the price was kept): the newest healing line of its surgery-day invoices;
   never invoiced: the settings */
async function chargedHealingPrice(db, o, d) { if (ownHealingPrice(d) === null) { await initFinance(db);
    for (const v of (await db.prepare("SELECT lines FROM fin_inv WHERE plan=? AND st='ok' ORDER BY day DESC, no DESC").bind(o.id).all()).results) { const L = parseJsonOr(v.lines, []) || [], one = nm => L.find(l => l && normalizeName(l.name) === normalizeName(nm));
      const l = one(HEALING_DEPOSIT_SERVICE), l2 = l ? null : one(getReimplantServiceName(HEALING_DEPOSIT_SERVICE)); if (l || l2) return l ? Number(l.price) || 0 : (Number(l2.price) || 0) * 2; } }
  return getHealingTariff(db, d); }
/* the healing price the page counted the amount with against the price of the file. The page of now sends it (req.hp); an older page took the one of the plan it
   read, which its session carries (ses.s) — a session kept as a draft may carry an older
   copy: a planned amount that has healing in it and is the plan's total of now was priced with the plan of now. Different: a page that can count again (rc) is told to;
   the first session of a page that cannot is recorded and its price becomes the price of the file (req.hp, keepHealingPrice); a file whose price is fixed
   refuses it, nothing is recorded. An older page without a tariff in its copy (blank) counted with a price that cannot be known (the surgery login is not given
   the settings price, so it counted 0): refused when healing is charged and the file has a price (a correction finds it in the plan after the refresh). A correction (old = the recorded session) moves the amount by
   its own healings only, and is counted with the plan as it is now: unknown only when that has no tariff. Returns an error to send back, or null */
async function healingPriceGuard(db, o, req, old) { if (!o || req[SERVER_AMOUNTS_MARK] || req[CORRECTED_SESSION_MARK]) return null; const d = parseJsonOr(o.data, {}) || {}, im = (d.s || {}).imp, sg = parseJsonOr(o.surg, null) || {}, ses = req.session, sent = Number(req.hp);
  const known = req.hp != null && req.hp !== '' && sent >= 0 && sent <= 1e10; delete req.hp; if (!im || typeof im !== 'object' || ![ses].concat(sg.sessions || []).some(x => chargedHealings(d, x) > 0)) return null;
  const own = ownHealingPrice(d), fixed = healingPriceFixed(d, sg), p = await chargedHealingPrice(db, o, d), planned = planHealingForType(d, (d.h || {}).iOnly, 1) > 0 && Math.round(Number(req.planned)) === Number(o.total);
  const carries = Object.keys((((ses || {}).s || {}).imp || {}).ip || {}).length > 0, blank = !known && (own === null || (!old && !planned && carries && ownHealingPrice(ses) === null));
  const unsure = blank && !req.rc && p > 0 && (old ? [ses, old] : [ses].concat(sg.sessions || [])).some(x => chargedHealings(d, x) > 0);
  const q = unsure ? null : known ? sent : blank && !p ? 0 : await getHealingTariff(db, !fixed && !planned && carries ? ses : d); if (q === p && (known || !req.rc)) { req.hp = p; return null; }
  if (!fixed && !req.rc && !unsure) { req.hp = q; return null; }
  if (own === null && (fixed || old || req.rc)) await db.batch([healingPriceIntoPlan(db, o.id, p), bumpQueueVersion(db)]);
  return { ok: false, error: req.rc ? EARLIER_SESSION_CHANGED_ERROR : unsure ? REFRESH_AND_RETRY_ERROR : 'تعرفه‌ی هیلینگ بعد از جراحی این بیمار عوض شده است؛ ' + REFRESH_AND_RETRY_ERROR }; }
/* a corrected / removed session cannot leave fewer healings, or healings worth less (re-implanted teeth at half), than the patient has already returned
   (their money went back). p: the healing price of the file; f: the part of the healing forgiven (healingForgiven), which was never charged; with fewer healings
   it falls with them (fitForgivenToCost), a toman for its rounding */
function healingBelowReturned(d, all, oldSes, ses, p, f) { const c = ses ? { hl: ses.hl, hlk: ses.hlk, hlr: ses.hlr, hla: ses.hla, hlm: ses.hlm, imp: ses.imp, s: ses.s, rh: ses.rh, rhb: ses.rhb, at: oldSes.at, gdp: oldSes.gdp } : {}; cleanSessionHealing(c); const S0 = (all && all.sessions) || [], sg = healingDepositsOf(d, all), after = healingDepositsOf(d, { sessions: ses ? S0.map(x => x === oldSes ? c : x) : S0.filter(x => x !== oldSes) }), I = summarizeHealingDeposit(sg), n = summarizeHealingDeposit(after).n;
  const worth = X => healingUnitPrices(X, p).reduce((t, x) => t + x, 0), back = returnedWorth(sg, p), w = back ? worth(after) : 0, w0 = back ? worth(sg) : 0, g = (sg.hlLog || []).reduce((t, x) => t + (x && !x.fg ? Number(x.a) || 0 : 0), 0), fn = w0 > g ? (Number(f) || 0) * Math.max(0, w - g) / (w0 - g) : 0;
  if (back && !(n < I.n && n < I.ret) && w < w0 && w - fn < back - (f ? 1 : 0)) return { ok: false, error: 'برای این بیمار عودت ' + I.ret + ' هیلینگ (' + I.back + ' تومان) ثبت شده است؛ هزینه‌ی هیلینگ جراحی کمتر از مبلغ برگشتی ثبت نمی‌شود.' };
  return n < I.n && n < I.ret ? { ok: false, error: 'برای این بیمار عودت ' + I.ret + ' هیلینگ ثبت شده است؛ تعداد هیلینگ جراحی کمتر از آن ثبت نمی‌شود.' } : null; }
/* the sessions of a file with the healings charged in them (hl, and hlk of a session ticked by bases). An implant recorded in two sessions of one day is one work («یک دندان، یک ردیف»), so it has
   one healing: the later session's comes off its automatic number (hla: hl is all its implants) or off its ticked bases, when the earlier one ticked the base too. Worked out from all the sessions
   each time, never stored: a session corrected later is right for the others of its day. A number typed by a person (hlr without hla) is charged as typed; a file on the earlier count
   (fileCountsDiscountByPart) as recorded; a session without a number (a cost beside the deposits: depositOfSession) stays without one. Asked with every session of the file, never with a part of
   them: the earlier session of the day may be in the other part. A base placed before that a session has again beside a re-implanted one of its jaw (listBasesPlacedBefore) has none either, in any file.
   The page: withoutRepeatedWorks */
function sessionsWithChargedHealings(sg) { const S = (sg && Array.isArray(sg.sessions)) ? sg.sessions : [], byPart = fileCountsDiscountByPart(sg); if (!byPart && !hasReimplantedJaws(sg)) return S;
  const had = new Set(), repeated = (day, f, K, L) => K.filter(k => { const q = day + '|' + f + '|' + k, a = byPart && had.has(q); had.add(q); return a || L.includes(k); });
  return S.map(x => { if (!x || x.arc || !x.at) return x; const day = tehranDay(x.at), imp = x.imp && typeof x.imp === 'object' ? x.imp : {}, K = Object.keys(imp).filter(k => imp[k] && imp[k].rs !== 'redo' && imp[k].rs !== 'fail'), ticked = Array.isArray(x.hlk) ? x.hlk : [];
    const placed = listBasesPlacedBefore(sg, x), n = repeated(day, 'imp', K, placed).length, H = repeated(day, 'hlk', K.filter(k => ticked.includes(k)), listHealingsClosedBefore(sg, x)); if (x.hl == null) return x;
    if (Number(x.hlr)) return Number(x.hla) && n ? Object.assign({}, x, { hl: Math.max(0, parseHealingCount(x.hl) - n) }) : x;
    if (!H.length) return x; const hlk = ticked.filter(k => !H.includes(k)); return Object.assign({}, x, { hlk, hl: hlk.length }); }); }
/* the automatic healing number of a session (ses.hla): its implants without a fixture that failed in it and was not placed again (ses.ucf, as for the uncovery). A session recorded before
   that (no ses.hla, which is 0 for a typed number, and no ses.gdp) keeps the number of its day: all its implants */
const healingOfEveryFixture = ses => !!ses && ses.hla === undefined && !countsDiscountByPart(ses);
const automaticHealingCount = ses => { const S = (ses && ses.s) || {}, on = v => Array.isArray(v) ? v.map(String) : v && typeof v === 'object' ? Object.keys(v).filter(k => v[k]) : [], imp = (ses && ses.imp) || {};
  const failed = Number(ses && ses.ucf) && !healingOfEveryFixture(ses) ? ['imp', 'aox', 'ovd'].flatMap(id => on((S[id] || {}).sel)).filter(k => /^[UL][RL]\d$/.test(k) && imp[k] && imp[k].rs === 'fail' && !Number(imp[k].rep)).length : 0; return Math.max(0, uncoveryUnits(S) - failed); };
/* the healing of the sessions after the last finish (a surgery not finished) that the plan's total does not have: owed now; the finish puts it in the surgery difference, which
   has the plan's own healing in it from the first one on. A plan agreed again since that finish (surg.fx6z) is owed whole: what its own healing has left after the sessions before the finish is
   for the ones since */
function sumPendingHealing(d, sg) { const p = ownHealingPrice(d), f = String((sg && sg.finishedAt) || ''), at = x => String(x.savedAt || x.at || ''); if (!(p > 0)) return 0;
  const S = sessionsWithChargedHealings(sg).filter(x => x && !x.arc), L = S.filter(x => at(x) > f); if (!L.length) return 0;
  const worth = X => pricesOfHealings(X, p).reduce((t, x) => t + x, 0), before = S.filter(x => !L.includes(x)), again = String((sg.fx6z || {}).at || '') > f, own = before.length && !again ? 0 : planHealingForType(d, (d.h || {}).iOnly, p);
  return Math.max(0, worth(L) - Math.max(0, own - worth(before))); }
function summarizeHealingDeposit(sg) { const S = sessionsWithChargedHealings(sg); let n = 0; for (const x of S) if (x && !x.arc && x.hl != null) n += parseHealingCount(x.hl);
  const ret = Math.max(0, Number(sg && sg.hlRet) || 0); return { n, ret, out: Math.max(0, n - ret), back: Math.max(0, Number(sg && sg.hlBack) || 0) }; }
/* the surgery session keeps a clean count. td3 (owner, 2026-12-20): the surgery day ticks, base by base, the ones closed with a healing (ses.hlk = their
   teeth; each one an implant of the session whose cover is a healing, ht heal / chl); the rest are cover screws and get the uncovery booking. ses.hl is
   the number ticked. A session sent without the ticks (an older page or a session queued offline before) keeps its typed count. */
const isHealingCover = ht => ht === 'heal' || ht === 'chl';
/* td4 (owner, 2026-12-21): the base's cover / healing as the surgery day names it (cover / heal / chl / none) — one label table for the Excel reports */
const BASE_COVER_LBL = { cover: 'کاور', heal: 'هیلینگ', chl: 'کاستومایز هیلینگ', none: 'بدون کاور و هیلینگ' };
const baseCoverLabel = ht => BASE_COVER_LBL[ht] || 'کاور';
function cleanSessionHealing(ses) { if (!ses || typeof ses !== 'object') return;
  delete ses.ucnAt; if (ses.ucn == null || ses.ucn === '') delete ses.ucn; else ses.ucn = parseHealingCount(ses.ucn);
  if (Number(ses.hlr)) { ses.hlr = 1; ses.hl = parseHealingCount(ses.hl); if (ses.hla !== undefined) ses.hla = Number(ses.hla) ? 1 : 0; if (ses.hlm !== 'c' && ses.hlm !== 'd') delete ses.hlm; delete ses.hlk; return; } delete ses.hlr; delete ses.hla; delete ses.hlm;
  if (Array.isArray(ses.hlk)) { const imp = ses.imp && typeof ses.imp === 'object' ? ses.imp : {};
    ses.hlk = [...new Set(ses.hlk.map(String))].filter(k => /^[UL][RL]\d$/.test(k) && imp[k] && isHealingCover(imp[k].ht)).slice(0, 40); ses.hl = ses.hlk.length; return; }
  if (ses.hl == null || ses.hl === '') delete ses.hl; else ses.hl = parseHealingCount(ses.hl); }
/* td4 #4 (owner, 2026-12-21): a plan with «هزینه هیلینگ» not ticked (imp.ip.hlc '0') charged no healing: the correction of a session recorded under that rule (no hlr),
   sent with healings anyway by an older page, is recorded with none, and n × the plan's healing tariff (n = the bases the server itself finds ticked with a healing
   cover) comes off the amount the page added them to. When that page also took the cash discount off them, its rounding cannot be undone exactly here:
   the save is refused (nothing recorded; the page keeps its draft) and a refreshed page sends the session without healing. '1' and no mark keep the
   rules above. Returns an error to send back, or null. */
const REFRESH_AND_RETRY_ERROR = 'صفحه را تازه کنید و دوباره ثبت کنید.';
/* the two counts of a surgery session: hl (healing, hlr sessions) and ucn (the number typed for uncovery, absent = the cover bases). Whole numbers 0..99.
   A page that does not know the counts prices the sessions without them: its save is refused, nothing is recorded (req.cnt: the page counts them) — but not
   for an uncovery number typed after that page read the sessions (a session waiting offline): surgSave adds what the change moved (surgMovedSince). old: the
   recorded session of a correction; one recorded before the clinic-income shape keeps its uncovery count (the surgeon's share follows it) */
const COUNT_RANGE_ERROR = 'تعداد آنکاوری و هیلینگ باید عددی از ۰ تا ۹۹ باشد.';
const parseSessionCount = v => { const s = toEnglishDigits(String(v == null ? '' : v)).trim(); return /^\d{1,2}$/.test(s) ? Number(s) : null; };
const isTypedCount = v => v != null && v !== '';
/* ses.ucnAt: when an uncovery number was first typed for the session (its save, or a later correction); kept when the number goes back to automatic */
function keepCountTime(old, neu, at) { const t = old.ucnAt || (isTypedCount(old.ucn) ? old.savedAt : isTypedCount(neu.ucn) ? at : ''); if (t) neu.ucnAt = t; else delete neu.ucnAt; }
/* did a page that does not know the counts price this recorded session right? Not one counted by units (hlr) or by the re-implant rule of now (rh 2): its formula is another. mark: the session as that page read it (sessionMarks) */
function pricedWithoutCounts(x, mark) { if (!x || x.arc) return true; if (Number(x.hlr) || Number(x.rh) > 1) return false; const now = !isTypedCount(x.ucn); if (now && !x.ucnAt) return true;
  const m = String(mark || '').split(/[|,]/); if (!m[0] || m[0] !== x.savedAt) return now;
  return (x.ucnAt && !m.some(t => t >= x.ucnAt)) || (now && m[1] === String((x.edited && x.edited.at) || '')); }
/* a page that charges a re-implanted base half an uncovery (cnt below 2) prices a session with the free one (rh 3) wrong */
const pricesFreeUncoveryWrong = (sg, req) => !(Number(req.cnt) > 1) && ((sg && sg.sessions) || []).some(hasFreeReimplantUncovery);
/* the session such a page sends has a re-implant and not the rule of now (rh 3): a new session, or a correction that adds the re-implant (one recorded with it keeps its rule) */
const hasReimplantedBase = ses => Object.values((ses && ses.imp) || {}).some(m => m && m.rs === 'redo');
const sendsHalfReimplantUncovery = (req, old) => !(Number(req.cnt) > 1) && !(Number(req.session.rh) > 2) && hasReimplantedBase(req.session) && !hasReimplantedBase(old);
/* a session an older page left waiting (no cnt), sent by a page that can count it again (rc): told to do so (EARLIER_SESSION_CHANGED_ERROR), a refusal would keep it waiting for ever */
const canPageRecount = req => !!(req.rc && !req.cnt);
function sessionCountsGuard(d, sg, req, old) { const ses = req && req.session; if (!ses || typeof ses !== 'object' || req[SERVER_AMOUNTS_MARK]) return null;
  const typed = isTypedCount, L = req.seen && Array.isArray(req.seen.s) ? req.seen.s : [], refused = { ok: false, error: canPageRecount(req) ? EARLIER_SESSION_CHANGED_ERROR : REFRESH_AND_RETRY_ERROR };
  if ((typed(ses.ucn) && parseSessionCount(ses.ucn) === null) || (Number(ses.hlr) && parseSessionCount(ses.hl) === null)) return { ok: false, error: COUNT_RANGE_ERROR };
  if (!req.cnt && !((sg && sg.sessions) || []).every((x, i) => pricedWithoutCounts(x, L[i]))) return refused;
  /* a new session of a page from before the discounts were counted by plan part, for a file recorded on that count: its amount is on the earlier one, and the file would stay on it for good
     (keepDiscountByPartMark). Counted again by a page that can (surgery-offline-session-queue.js sessionOnCountOfFile), which sends the mark; else refused */
  if (!old && fileCountsDiscountByPart(sg) && !countsDiscountByPart(ses)) return { ok: false, error: req.rc ? EARLIER_SESSION_CHANGED_ERROR : REFRESH_AND_RETRY_ERROR };
  if (pricesFreeUncoveryWrong(sg, req) || sendsHalfReimplantUncovery(req, old)) return { ok: false, error: req.rc ? EARLIER_SESSION_CHANGED_ERROR : REFRESH_AND_RETRY_ERROR };
  /* the same for a new session of an older page beside a recorded one with a re-implanted All on X or overdenture base, which that page charges in full */
  if (!old && hasReimplantedJaws(sg) && countedByOlderPage(req.seen, d, sg)) return { ok: false, error: req.rc ? EARLIER_SESSION_CHANGED_ERROR : REFRESH_AND_RETRY_ERROR };
  /* and for the session with the re-implanted base itself: counted again with the rule by a page that can (sessionWithReimplantedBaseRule), else refused */
  if (sentWithoutReimplantedBaseRule(ses, old)) return { ok: false, error: req.rc && !old ? EARLIER_SESSION_CHANGED_ERROR : REFRESH_AND_RETRY_ERROR };
  /* a page that rounds the cash discount, for a file counted to the toman: refused, or counted again by a page that can (rc) */
  if (sentRounded(d, Number(sg && sg.planned) || 0, req)) return { ok: false, error: req.rc ? EARLIER_SESSION_CHANGED_ERROR : REFRESH_AND_RETRY_ERROR };
  if (typed(ses.ucn) && !(Number(ses.ucv) && (!old || (usesClinicIncomeRules(old) && Number(old.ucv))))) return refused;
  /* healing: a session with implants says itself what it charges (hlr); one that does not comes from an older page, which hid the tick or left it to the plan — refused, or
     turned into the shape of now by a page that can (rc). The correction of a session recorded without it may stay without it. A page from before the counts, for a plan
     agreed before them, still records by the plan */
  if (!Number(ses.hlr) && uncoveryUnits(ses.s) > 0 && (!old || Number(old.hlr)) && (req.cnt || req.rc || healingByCount(d) || isExactPlan(d.pay))) return { ok: false, error: req.rc ? EARLIER_SESSION_CHANGED_ERROR : REFRESH_AND_RETRY_ERROR };
  return null; }
async function dropUnchargedHealing(db, o, req) { const ses = req && req.session; if (!o || !ses || typeof ses !== 'object' || Number(ses.hlr)) return null;
  const d = parseJsonOr(o.data, {}) || {}; if (String(((((d.s || {}).imp) || {}).ip || {}).hlc) !== '0') return null;
  const c = { hl: ses.hl, hlk: ses.hlk, hlr: ses.hlr, imp: ses.imp }; cleanSessionHealing(c); const n = c.hl == null || c.hl === '' ? 0 : parseHealingCount(c.hl);
  if (!n) { ses.hl = 0; ses.hlk = []; return null; }
  if (Number(req.cq) > 0 || isCashDiscountActive(d, Number(o.total) || 0)) return { ok: false, error: canPageRecount(req) ? EARLIER_SESSION_CHANGED_ERROR : REFRESH_AND_RETRY_ERROR };
  const a = healingUnitPrices({ sessions: [Object.assign({}, c, { rh: ses.rh })] }, req.hp != null ? req.hp : await getHealingTariff(db, d)).reduce((t, x) => t + x, 0), v = /* re-implant: a healing charged at half, as on the invoice and the return */ Math.round(Number(toEnglishDigits(String(req.actual == null ? '' : req.actual))));
  ses.hl = 0; ses.hlk = []; if (a > 0 && req.actual !== '' && req.actual != null && Number.isFinite(v)) req.actual = Math.max(0, v - a); return null; }
/* a plan whose healing goes by its implant units (imp.ip.hlm), sent by a page that does not know the rule (no record.healUnits): its total, its sheet and the
   patient's signature are without that healing — refused, nothing is recorded. save / confirm / toConsult / undecided. The page looks for this exact text */
const HEALING_NOT_IN_TOTAL_ERROR = 'این صفحه قدیمی است و هزینه‌ی هیلینگ را در جمع طرح حساب نکرده است؛ صفحه را تازه کنید و طرح را دوباره باز و ثبت کنید.';
const plansMarkedHealing = d => [d.s, d.s2].concat(Array.isArray(d.sx) ? d.sx : []).filter(s => s && healingMarkOf({ s }) === '1'), plansWithHealing = d => plansMarkedHealing(d).filter(s => uncoveryUnits(s) > 0);
/* owner, 2026-12-26: healing is charged on the surgery day only. A plan with healing in its total is taken only for a file that was agreed with it; any other one comes
   from a page opened before that rule and is refused, nothing is recorded. The mark of the stored plan is enough (as on the page, isPlanHealingKept): its implants may have been taken out for now. A plan waiting in the send queue of a page (toConsult, confirm) is answered as a
   stale file: the page of 2.6.0 knows only that text, keeps the draft and stops sending; any other refusal it would send again for ever. healingLeft tells the page of now the reason */
const HEALING_LEFT_PLAN_ERROR = 'این صفحه قدیمی است و هزینه‌ی هیلینگ را در طرح آورده است؛ هیلینگ حالا فقط روز جراحی گرفته می‌شود. صفحه را تازه کنید و طرح را دوباره باز و ثبت کنید.';
async function healingInTotalGuard(db, req) { const rec = req && req.record, d = rec && rec.data; if (!d || typeof d !== 'object') return null; const L = plansWithHealing(d); if (!L.length) return null;
  const o = rec.id ? await getRow(db, String(rec.id)) : null, d0 = o ? parseJsonOr(o.data, {}) || {} : {};
  const kept = o && (isPlanAgreed(o.status, d0) || ((parseJsonOr(o.surg, {}) || {}).sessions || []).some(x => x && !x.arc));
  if (!kept || !plansMarkedHealing(d0).length) return { ok: false, healingLeft: 1, error: !req._referral && ['toConsult', 'confirm'].includes(req.action) ? STALE_PLAN_ERROR : HEALING_LEFT_PLAN_ERROR };
  return !rec.healUnits && L.some(s => healingByCount({ s })) ? { ok: false, error: HEALING_NOT_IN_TOTAL_ERROR } : null; }
/* td4: once a surgery session has recorded healing for the plan, its «هزینه هیلینگ» mark (imp.ip.hlc, and «هزینه» / «امانی», imp.ip.hlm) stays: changing it would move the healing between
   the plan total and the surgery day again (and a return already given back would be credited twice). save / confirm / toConsult / undecided */
const HEALING_MARK_LOCKED_ERROR = 'برای این بیمار در روز جراحی هیلینگ ثبت شده است؛ تیک «هزینه هیلینگ» و نوع آن (هزینه یا امانی) در طرح دیگر عوض نمی‌شود.';
const HEALING_PRICE_LOCKED_ERROR = 'تعرفه‌ی هیلینگ این بیمار با ثبت جلسه‌ی جراحی ثابت شده است و در طرح دیگر عوض نمی‌شود؛ طرح را دوباره باز کنید.';
const healingMarkOf = d => { const v = String(((((d || {}).s || {}).imp || {}).ip || {}).hlc == null ? '' : d.s.imp.ip.hlc); return v === '1' || v === '0' ? v : ''; };
async function healingMarkGuard(db, req) { const rec = req && req.record; if (!rec || !rec.id || !rec.data || typeof rec.data !== 'object') return null;
  const o = await getRow(db, String(rec.id)); if (!o) return null; const sg = parseJsonOr(o.surg, null), d = parseJsonOr(o.data, {}) || {}; if (!sg) return null;
  if ((sg.sessions || []).some(x => x && isTypedCount(x.hl) && parseHealingCount(x.hl) > 0) && !(healingMarkOf(d) === healingMarkOf(rec.data) && healingModeOf(d) === healingModeOf(rec.data))) return { ok: false, error: HEALING_MARK_LOCKED_ERROR };
  const im = (rec.data.s || {}).imp; if (!im || typeof im !== 'object' || !healingPriceFixed(d, sg)) return null;
  const p = await chargedHealingPrice(db, o, d), q = ownHealingPrice(rec.data); if (q === p) return null;
  /* healing in the total: the total of the page is at its own price; without it the stored price simply stays */
  if (q !== null && healingMarkOf(rec.data) === '1') { if (ownHealingPrice(d) === null) await db.batch([healingPriceIntoPlan(db, o.id, p), bumpQueueVersion(db)]); return { ok: false, error: HEALING_PRICE_LOCKED_ERROR }; }
  im.ip = Object.assign({}, im.ip, { ioh: String(p) }); return null; }
/* td3 (owner, 2026-12-20): a return is recorded once the surgery cost is in the file (the surgery finished or stopped; not during a surgery course) —
   before that the healings are not owed yet, so taking them off would leave the file in credit */
const healingOwedInFile = (o, sg) => sg && sg.diff !== undefined && sg.diff !== null && Number.isFinite(Number(sg.diff)) && !['surgery', 'surgpart'].includes(o.queue);

/* the balance: returned healings are not owed */
/* when the surgery cost of the file last changed: its end, a recount at the settlement, a netting, a correction of a session, a re-implant price */
function surgeryCostChangedAt(sg) {
  const T = [sg.finishedAt, (sg.fx4ac || {}).at, ...(Array.isArray(sg.fx7net) ? sg.fx7net : []).map(y => y && y.at)]; (sg.sessions || []).forEach(s => { if (s) T.push((s.edited || {}).at, ...Object.values(s.imp || {}).flatMap(m => m && Array.isArray(m.rpLog) ? m.rpLog.map(y => y && y.at) : [])); });
  return T.map(t => String(t || '')).sort().pop(); }
/* an open surgery cost difference falls by the healings returned since it was last settled, each return once (hlLog.off); also asked before a settlement
   or a netting, for returns recorded before this rule. When the cost changed after such an earlier return (last), the difference open now may be other
   work: a return whose money went back, or one after a settlement, is not taken off it. Returns the difference still open */
async function healingOffDiff(db, id, sg) { let open = (Number(sg.diff) || 0) - (Number(sg.settledDiff) || 0);
  const L = (Array.isArray(sg.hlLog) ? sg.hlLog : []).filter(x => x && x.off === undefined); if (!L.length) return open;
  const back = new Set((await db.prepare("SELECT at FROM refunds WHERE plan=? AND id LIKE 'rfhl-%'").bind(id).all()).results.map(r => r.at));
  const last = surgeryCostChangedAt(sg);
  for (const x of L) { const at = String(x.at || ''); x.off = open > 0 && at > String(sg.settledAt || '') && !(last > at && (sg.settledAt || back.has(x.at))) ? Math.min(open, Math.max(0, Number(x.a) || 0)) : 0;
    if (x.off) { sg.settledDiff = (Number(sg.settledDiff) || 0) + x.off; open -= x.off; } }
  return open; }

/* once per database: an open settlement whose healings were returned before returns came off the difference (hlLog without off): its open difference falls
   by them now, as at a return today, so the settlement list and sheet ask for what is really left */
async function healingOffOnce(db) { if (await kvGet(db, 'hlOffOnce')) return;
  for (const o of (await db.prepare("SELECT * FROM plans WHERE settle='pending' AND surg LIKE '%\"hlLog\"%'").all()).results) { const sg = parseJsonOr(o.surg, null) || {}, n = sg.settledDiff, open = await healingOffDiff(db, o.id, sg); if (sg.settledDiff === n) continue;
    const L = sg.hlLog[sg.hlLog.length - 1] || {}, done = open === 0; if (done) { sg.settledAt = L.at || nowIso(); sg.settleNote = 'عودت هیلینگ'; sg.settleBy = L.by || ''; }
    await db.batch([db.prepare("UPDATE plans SET surg=?, settle=? WHERE id=? AND settle='pending' AND surg=?").bind(JSON.stringify(sg), done ? 'done' : 'pending', o.id, o.surg), bumpQueueVersion(db)]); }
  await db.batch([kvSet(db, 'hlOffOnce', JSON.stringify({ at: nowIso() }))]); }
/* the money of the returns recorded, at the price of the file now (p): a return made before the price was fixed (hlLog.p) counts for the healings it took, not
   for its amount, so the tariff changed after it neither gives them back twice nor takes from the ones left */
const returnedWorth = (sg, p) => ((sg && Array.isArray(sg.hlLog) && sg.hlLog) || []).reduce((t, x) => { const a = Number((x || {}).a) || 0, q = Number((x || {}).p) || 0; return q > 0 ? t - a + Math.round(a * p / q) : t; }, summarizeHealingDeposit(sg).back);
/* what n more returned healings give back: the worth of all healings returned by then, each at the price it was charged at (highest first), less the money already
   given back (back: returnedWorth), never above the n dearest nor above what is still charged; the last ones give back all that is left. Counted by worth and not by place in the
   list: healings added after a return move the places */
function healingReturnAmount(L, I, back, n) { const sum = X => X.reduce((t, x) => t + x, 0), left = Math.max(0, sum(L) - back);
  return n >= I.out ? left : Math.max(0, Math.min(sum(L.slice(0, I.ret + n)) - back, sum(L.slice(0, n)), left)); }
/* owner, 2026-12-24: a healing whose cost was forgiven gives no money back when it is returned; forgiven in part: only what was really charged.
   sum: the healings charged; f: the part of it forgiven (the parts named in sg.wvLog); left: still charged and neither forgiven nor returned; due: the part of
   left that is in the surgery cost difference (the rest is in the plan's total). What was forgiven before the log carries no part: the whole of a balance
   forgiven at a stop counts for the healing first, a settlement only as far as the other work of the difference does not explain it */
/* the part of the plan's healing used by the deposits (a file may have sessions of both kinds): the sessions take it in the order they were recorded, whatever kind
   the plan has, so what a later session adds is what the plan's total does not have */
function planHealingForDeposits(d, sg, p) { let rest = planHealingForType(d, (d.h || {}).iOnly, p), taken = 0;
  for (const x of sessionsWithChargedHealings(sg)) { const own = Math.min(rest, pricesOfHealings([x], p).reduce((t, v) => t + v, 0)); rest -= own; if (healingTypeOf(d, x) !== 'c') taken += own; }
  return taken; }
async function healingForgiven(db, o, sg, p0) { const d = parseJsonOr(o.data, {}) || {}, S = healingDepositsOf(d, sg);
  if (!summarizeHealingDeposit(S).n) return { sum: 0, f: 0, left: 0, due: 0 };
  const p = p0 != null ? p0 : await chargedHealingPrice(db, o, d), sum = healingUnitPrices(S, p).reduce((t, x) => t + x, 0), back = returnedWorth(S, p), L = listForgiven(S);
  const inDiff = Math.max(0, sum - planHealingForDeposits(d, sg, p)), old = Math.max(0, (Number(S.waived) || 0) - (Number((S.m52d || {}).amt) || 0) - L.reduce((t, x) => t + Number(x.a), 0));
  const other = Math.max(0, (Number(S.diff) || Number((S.fx6z || {}).settled) || 0) - inDiff), was = !old ? 0 : /بخشش مانده هنگام/.test(String(S.waiveNote || '')) ? old : Math.min(inDiff, Math.max(0, old - other));
  const f = Math.min(Math.max(0, sum - back), was + L.reduce((t, x) => t + (Number(x.hl) || 0), 0)), left = Math.max(0, sum - back - f);
  return { sum, f, left, due: Math.min(left, Math.max(0, inDiff - back - f)) }; }
/* how much of an amount being forgiven in a settlement (wv, of the open difference) is the healing deposit: sent by the page (hl) when the difference holds other
   work too, else the part that can only be healing */
async function healingPartOfForgiven(db, o, sg, open, wv, sent) { const h = Math.min(open, (await healingForgiven(db, o, sg)).due), lo = Math.max(0, wv - (open - h)), hi = Math.min(h, wv);
  if (sent === undefined || sent === null || sent === '') return { hl: lo };
  const n = Math.round(Number(toEnglishDigits(String(sent)).replace(/[^\d.-]/g, ''))); if (Number.isFinite(n) && n >= lo && n <= hi) return { hl: n };
  return { error: 'سهم هیلینگ از مبلغ رایگان باید بین ' + formatPersianNumber(lo) + ' و ' + formatPersianNumber(hi) + ' تومان باشد.' }; }
/* what n more returned healings give back when a part was forgiven (left: still charged and neither forgiven nor returned): the forgiven part is spread over the
   healings still with the patient, by their full price; a healing returned before the forgiveness was given back in full and takes no share. The last one gives back all that is left */
const fullPriceReturned = (sg, p) => ((sg && Array.isArray(sg.hlLog) && sg.hlLog) || []).reduce((t, x) => { const q = Number((x || {}).p) || 0, g = Number(x && x.g !== undefined ? x.g : (x || {}).a) || 0; return t + (q > 0 ? Math.round(g * p / q) : g); }, 0);
function chargedReturnAmount(L, I, sg, p, left, n) { const g0 = fullPriceReturned(sg, p), all = L.reduce((t, x) => t + x, 0) - g0; if (n >= I.out || all <= 0) return left;
  return Math.min(left, Math.round(left * healingReturnAmount(L, I, g0, n) / all)); }
async function returnHealingDeposit(db, req, role) {
  if (!['staff', 'consultant', 'accountant', 'manager'].includes(role)) return { ok: false, error: 'عودت هیلینگ با پذیرش، مشاور یا حسابدار است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const sg = parseJsonOr(o.surg, {}) || {}, d = parseJsonOr(o.data, {}) || {}, D = healingDepositsOf(d, sg), I = summarizeHealingDeposit(D);
  if (!I.n && !I.ret && summarizeHealingDeposit(sg).n) return req.op === 'info' ? { ok: true, n: 0, ret: 0, out: 0, back: 0, p: 0 } : { ok: false, error: 'هیلینگ این بیمار «هزینه» است، نه امانی؛ عودت ندارد.' };
  /* p: the price of one; amts: what 1, 2, … more returned healings give back; rest: every healing is back, but a correction left money charged for them */
  const p = await chargedHealingPrice(db, o, d), L = healingUnitPrices(D, p), F = await healingForgiven(db, o, sg, p), back = returnedWorth(sg, p), give = k => F.f ? chargedReturnAmount(L, I, sg, p, F.left, k) : healingReturnAmount(L, I, back, k), rest = I.out ? 0 : give(0);
  if (req.op === 'info') return { ok: true, ...I, p, rest, fg: F.f, due: o.settle === 'pending' ? Math.min(F.due, Math.max(0, await healingOffDiff(db, o.id, sg))) : 0, amts: Array.from({ length: I.out }, (_, i) => give(i + 1)) };
  const n = parseHealingCount(req.n); if (!n && !(rest && parseSessionCount(req.n) === 0)) return { ok: false, error: 'تعداد هیلینگ برگشتی را وارد کنید.' };
  if (n > I.out) return { ok: false, error: I.out ? 'فقط ' + I.out + ' هیلینگ برگشت‌نشده دارد.' : 'هیلینگ برگشت‌نشده‌ای ثبت نشده است.' };
  if (!p && ownHealingPrice(d) === null) return { ok: false, error: 'تعرفه‌ی هیلینگ در تنظیمات خالی است.' };
  if (!healingOwedInFile(o, sg)) return { ok: false, error: 'هزینه‌ی جراحی این بیمار هنوز بسته نشده؛ عودت هیلینگ بعد از پایان جراحی ثبت می‌شود.' };
  const by = trimToLength(req.by, 60), now = nowIso(), a = give(n), what = n ? 'عودت ' + n + ' هیلینگ امانی' : 'باقی‌مانده‌ی عودت هیلینگ امانی'; /* re-implant: a healing charged at half gives back half */
  /* td3 (owner, 2026-12-20): «بیمار بعد از عودت بدهکار نشود» — the healings were billed on the surgery day's invoice (receivable of the patient), so the
     return takes the same amount back off the patient's account (clinic income back); the refund then pays out what he had paid, and his account ends at 0 */
  const fv = !a ? { ops: [] } : buildVoucherStatements(db, { day: tehranDay(), desc: what + ' — ' + (o.name || ''), src: 'hlr', ref: o.id + ':' + (I.ret + n) + (n ? '' : 'r' + (sg.hlLog || []).length), by: by || 'پذیرش',
    lines: [{ acc: '4101', dr: a, note: 'عودت هیلینگ امانی' }, { acc: '1106', cr: a, party: partyOfPlan(o.id), pname: o.name || '' }] }, await readAccountingSettings(db));
  if (fv.error) return { ok: false, error: fv.error };
  sg.hlRet = I.ret + n; sg.hlBack = I.back + a; sg.hlLog = (Array.isArray(sg.hlLog) ? sg.hlLog : []).concat([Object.assign({ at: now, n, p, a, by }, F.f ? { fg: F.f, g: healingReturnAmount(L, I, fullPriceReturned(sg, p), n) } : {}) /* g: at full price */]).slice(-50);
  let settle = o.settle || ''; if (await healingOffDiff(db, o.id, sg) === 0 && settle === 'pending') { settle = 'done'; sg.settledAt = now; sg.settleNote = 'عودت هیلینگ'; sg.settleBy = by; } /* nothing left of the difference = settled */
  const o1 = Object.assign({}, o, { surg: JSON.stringify(sg) }), b = await loadPatientBalance(db, o1), rf = Math.min(a, Math.max(0, b.credit || 0));
  const q = [db.prepare('UPDATE plans SET surg=?, settle=? WHERE id=?').bind(JSON.stringify(sg), settle, o.id), ...await keepHealingPrice(db, o, sg), ...fv.ops, bumpQueueVersion(db)]; let rid = '';
  if (rf > 0) { rid = 'rfhl-' + o.id.slice(0, 40) + '-' + Date.now().toString(36);
    q.unshift(db.prepare('INSERT INTO refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd,pc) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(rid, o.id, o.name || '', rf, what, 'open', by, now, '', '', '', now, partCostsForRefund(o1, b))); }
  await db.batch(q);
  return { ok: true, n, p, amount: a, refund: rf, rid, fg: F.f, ...summarizeHealingDeposit(healingDepositsOf(d, sg)) };
}

/* the services «هیلینگ امانی» (deposit) and «هیلینگ» (cost) exist in every database: clinic income, price = settings «هیلینگ · هر واحد» (the line itself carries the plan tariff) */
let HEALING_SERVICE_READY = false;
async function ensureHealingDepositService(db) { if (HEALING_SERVICE_READY) return; try {
  const sv = (await db.prepare('SELECT id, name, ord FROM fin_svc').all()).results;
  const last = Math.max(0, ...sv.map(x => Number(x.ord) || 0));
  for (const [i, [id, name]] of [['svtd1hl', HEALING_DEPOSIT_SERVICE], ['svhealcost', HEALING_COST_SERVICE]].entries()) { if (sv.some(x => normalizeName(x.name) === normalizeName(name))) continue;
    await db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind(id, name, 's', await getHealingTariff(db, {}), 'clinic', last + 1 + i).run(); }
  HEALING_SERVICE_READY = true; } catch (e) { console.error('td1 hl', e && e.message); } }
