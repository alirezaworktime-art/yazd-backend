/* reception changes how the surgery part of a confirmed plan is paid: all in cash, or back to the consultant's terms */
/* ---------- owner, 2026-11-18: reception (or the consultant) changes the way of payment of a confirmed plan at «تعیین تکلیف مالی»:
   mode «cash» = the surgery part in cash with the cash discount (5% unless the plan has its own), mode «plan» = back to the consultant's terms.
   Owner, 2026-12-27: the prosthesis part is settled at the impression: its terms (cp, n3) stay the consultant's, and its cheques do not stop «cash»; a file switched
   before that has cp 100 and no n3 — the page reads its prosthesis terms from pay.m50o (prosthesisTerms), so nothing is changed in it.
   The consultant's terms are kept in pay.m50o. The page sends the new total and the two parts (same formulas as the plan form); the
   server accepts only the total that the cash discount explains (helpers in plans/brand-chosen-later.js): «cash» = total - the discount, «plan» = the total that gives
   today's total after the discount — exactly the consultant's amount when it is known (pay.m50o.t: the total before «cash», or the
   amount of the plan reception chose meanwhile, recordChosenPlan; else the one plan left in data.q7t). One cash rule for both
   actions: applyCashDiscount. «cash» is refused when the plan is 100% cash with discount already, and after the surgery day (then runSurgeryCashDiscountOp;
   on a paper file with a new confirmed plan, data.fx4c, only sessions done on the site count, not the paper course's, x.arc). ---------- */
const PAYMENT_TERM_FIELDS = ['cs', 'cp', 'cash', 'n1', 'n3', 'disc', 'opt', 'mode'];
/* waiting: only those not cashed yet (a cashed cheque is money received) */
const countSurgeryCheques = async (db, id, waiting) => Number(((await db.prepare("SELECT COUNT(*) c FROM pays WHERE plan=? AND kind='chq' AND st IN ('wait'" + (waiting ? '' : ",'ok'") + ") AND COALESCE(part,'s')<>'p'").bind(id).first()) || {}).c) || 0;
/* ---------- owner, 2026-12-28: the consultant gave the cash discount in the plan itself and the patient changes their mind at reception: mode «nodisc» = the surgery part without the
   cash discount, with the cash and the number of cheques reception types; sent again it changes only those two; mode «disc» = back to the consultant's terms, until the surgery day.
   The consultant's terms are kept in pay.noDisc {k: terms, c: the cash typed, q: data.q7t}: the prosthesis part stays on them (the page's prosthesisTerms). After the surgery day the
   discount comes off the recorded cost of the surgery too, and the automatic invoices and the ledger follow (cashDiscountInvoices); given back then: «نقد جراحی با تخفیف».
   Owner, 2026-12-28: mode «part» = «۷۰٪ نقد، بقیه روز قالب‌گیری» (isSeventyCashChoice) the same way, for every plan and before or after the surgery: a cash discount (the consultant's or
   reception's «نقدی کامل», «نقد جراحی با تخفیف» of the surgery done) is taken off; when the consultant's terms give no cash discount (keptDiscountCounts) no amount changes, and «disc» goes back to them after the surgery too.
   Owner, 2026-12-29: mode «inst» = «اقساط (نقد + چک)» of reception, the same way for every plan, before or after the surgery: {cash: the amount in cash, opt: '1' monthly cheques (n) |
   '2' one cheque, m2 months after the surgery}. noDisc.m: 'inst'; m2 of the consultant is kept in noDisc.k too. ---------- */
/* the cash and cheques reception typed are the terms in use; isInstalmentChoice: as «اقساط» (mode «inst») */
const areTypedTermsInUse = p => { const n = p && p.noDisc; return !!(n && typeof n === 'object' && n.k && n.m !== 'part' && String(p.disc) === '0' && String(p.cash) === String(n.c)); };
const isInstalmentChoice = p => areTypedTermsInUse(p) && p.noDisc.m === 'inst';
/* the surgery part S changed after «اقساط» (a discount of reception): its cash keeps the percent, always counted from the amounts reception recorded (noDisc.b), so it comes back to the toman */
function recountInstalmentCash(d, S) { const b = isInstalmentChoice(d.pay) && d.pay.noDisc.b; if (!Array.isArray(b) || !(b[1] > 0)) return; d.pay.cash = d.pay.noDisc.c = String(Math.min(S, Math.round(b[0] / b[1] * S))); }
/* the terms were agreed again by the consultant: nothing to go back to */
function dropNoDiscountTermsNotInUse(d) { const p = d && d.pay; if (p && p.noDisc && !isSeventyCashChoice(p) && !areTypedTermsInUse(p)) delete p.noDisc; }
/* back to the consultant's terms k (c3, the percent of option 3, is kept only by «part»; m2, the month of the one cheque, only by «inst») */
function restoreConsultantTerms(pay, k) { PAYMENT_TERM_FIELDS.forEach(f => { if (k[f] !== undefined) pay[f] = k[f]; else delete pay[f]; }); ['c3', 'm2'].forEach(f => { if (k[f] !== undefined) pay[f] = k[f]; }); delete pay.noDisc; return pay; }
/* the surgery part is paid all in cash after all («نقد جراحی با تخفیف»): the terms without «70%» */
function leaveSeventyCash(d, total) { const pay = d.pay || {}; if (!isSeventyCashChoice(pay)) return pay; const n = pay.noDisc, p = Object.assign({}, pay); if (!keptDiscountCounts(d, total)) return restoreConsultantTerms(p, n.k);
  const c = String(Math.round(Number((d.parts || {}).S) || 0)), kept = Object.assign({}, n, { c }); delete kept.m; return Object.assign(p, { noDisc: kept, opt: '1', cs: '', cash: c, n1: '', disc: '0' }); }
/* the cash discount inside the recorded cost of the surgery: what gives the recorded amount when it is taken off. sent: as the page works it out, taken when it does so too (a discount
   rounded to the million can have two answers). The server cannot tell the prosthesis share exactly in a file saved without prs, nor under a general discount: there the page's
   amount counts, up to the discount of the whole amount; without one, at most the plan's surgery part */
async function cashDiscountInSurgeryCost(db, d, sg, sent) {
  const a = Number(sg.actual), heal = healingUnitPrices(sg, await getHealingTariff(db, d)).reduce((t, x) => t + x, 0), pct = getCashDiscountPercent(d.pay), noShare = sg.prs == null;
  let net = Math.max(0, a - heal - Math.max(0, Number(sg.prs) || 0)); if (noShare) net = Math.min(net, Math.max(0, (Number((d.parts || {}).S) || 0) - getPlanHealingAmount(d, null, await getHealingTariff(db, null))));
  const of = x => roundCashDiscount(d.pay, (net + x) * pct / 100), s = Math.round(Number(sent)); if (sent != null && s >= 0 && (Math.abs(of(s) - s) <= 1 || ((noShare || generalDiscountLimit(d, Number((d.parts || {}).S) + Number((d.parts || {}).P)) > 0) && s <= Math.max(0, a - heal) * pct / 100 + 1))) return s;
  let x = pct < 100 ? Math.round(net * pct / (100 - pct)) : 0; for (let i = 0; i < 20 && of(x) !== x; i++) x = of(x); return x; }
/* the consultant's own terms, kept by «nodisc», still give the cash discount for the plan as it is now (not when a typed cash amount no longer covers a surgery part that grew) */
const keptDiscountCounts = (d, total) => { const k = (d.pay.noDisc || {}).k, p = d.parts || {}; if (!k) return false; const pay = restoreConsultantTerms(Object.assign({}, d.pay), k), S = Number(p.S) || 0; return isCashDiscountActive(Object.assign({}, d, { pay, parts: Object.assign({}, p, { S: applyCashDiscount(pay, S, S, getPlanHealingAmount(d, null)) }) }), total); };
/* the cash discount of the plan is taken off after a surgery session: it goes out of the recorded cost of the surgery too. off: the discount inside that cost (cashDiscountInSurgeryCost), dT: what
   the plan total goes up, pct: its percent; settle: the state of the difference. The caller writes sg and then settles the invoices and the ledger (cashDiscountInvoices) */
function takePlanDiscountOutOfCost(sg, off, dT, pct, now, settle) { sg.actual = Number(sg.actual) + off; sg.planned = (Number(sg.planned) || 0) + dT; sg.nd = { at: now, dT, disc: pct }; /* for a session removed later, whose picture still has the discount */
  if (sg.finished) { const open = (Number(sg.diff) || 0) - (Number(sg.settledDiff) || 0), d0 = Number(sg.diff) || 0; sg.diff = d0 + off - dT;
    /* a settled difference stays settled: what the patient owes now is the discount, not a new difference */ if (!open && settle !== 'pending') sg.settledDiff = (Number(sg.settledDiff) || 0) + off - dT; } }
const hasUsableSurgeryCost = (d, sg) => !(sg.arc && !d.fx4c) && sg.actual != null && Number.isFinite(Number(sg.actual));
const SURGERY_COST_UNUSABLE_ERROR = 'هزینه‌ی ثبت‌شده‌ی جراحی این بیمار نامعتبر است؛ با مدیر هماهنگ کنید.', SURGERY_CHANGED_MEANWHILE_ERROR = 'پرونده‌ی جراحی این بیمار هم‌زمان تغییر کرد؛ برگه را ببندید و دوباره باز کنید.';
async function changeOwnCashDiscount(db, req, role, o, d, mode, hlD) {
  const kept = d.pay.noDisc && d.pay.noDisc.k ? d.pay.noDisc : null, old = Number(o.total) || 0, sg = parseJsonOr(o.surg, null), operated = hasSiteSurgerySession(d, sg);
  if (mode === 'disc' && !kept) return { ok: true, same: 1, total: old };
  const part = mode === 'part', inst = mode === 'inst', cashOn = d.pay.m50o && typeof d.pay.m50o === 'object' ? d.pay.m50o : null; if (cashOn && !part && !inst) return { ok: false, error: 'اول «طبق طرح مشاور» را بزنید.' };
  /* plain: the consultant's plan has no cash discount, or its typed cash no longer covers the surgery part of a plan agreed again (as the page counts it); off0: this change takes a cash discount off */
  const plain = kept ? (mode !== 'nodisc' || kept.m === 'part') && !keptDiscountCounts(d, old) : !isCashDiscountActive(d, old), off0 = !kept && !plain && mode !== 'disc';
  if (mode === 'nodisc' && plain) return { ok: false, error: 'طرح این بیمار تخفیف پرداخت نقدی ندارد؛ صفحه را تازه کنید.' };
  if (part || inst) { if (part && isSeventyCashChoice(d.pay)) return { ok: true, same: 1, total: old };
    if (d.pay.plater && d.alt && d.alt.mode !== 'none') return { ok: false, error: 'اول طرح بیمار را انتخاب کنید.' };
    if (sg && sg.m52d && off0) return { ok: false, error: 'اول تخفیف نقدی پارت جراحی را بردارید؛ صفحه را تازه کنید.' };
    if (d.parts && !(Number(d.parts.S) > 0)) return { ok: false, error: 'این طرح پارت جراحی ندارد.' };
    if (await countSurgeryCheques(db, o.id, 1)) return { ok: false, error: 'برای پارت جراحی این بیمار چک ثبت شده است؛ اول چک‌های جراحی را در «پرداخت‌ها» حذف کنید.' }; }
  if (d.fx4chg && !plain) return { ok: false, error: 'طرح این بیمار بعد از تأیید تغییر کرده است؛ اول مشاور آن را دوباره تأیید کند.' };
  if (Array.isArray(d.q7t) && d.q7t.length > 1) return { ok: false, error: 'اول طرح بیمار را انتخاب کنید.' };
  /* no discount comes or goes: the stored amounts stay, whatever the page sent */
  const same = plain || ((part || inst) && !!kept), total = same ? old : Math.round(Number(req.total)), sent = (part || inst) && plain && !d.parts && req.parts ? { S: Math.round(Number(req.parts.S)), P: Math.round(Number(req.parts.P)) } : null, /* an earlier plan without the parts: the split of the page, when it adds up */
    pt = sent && sent.S > 0 && sent.P >= 0 && sent.S + sent.P === old ? sent : d.parts || {}, S0 = same ? Number(pt.S) || old : Math.round(Number(req.parts && req.parts.S)), P0 = same ? Number(pt.P) || 0 : Math.round(Number(req.parts && req.parts.P));
  if (!same && (![total, S0, P0].every(v => Number.isFinite(v) && v >= 0 && v < 1e13) || !total || Math.abs(S0 + P0 - (mode === 'disc' ? old : total)) > 1)) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR };
  const now = nowIso(), who = trimToLength((req._user && req._user.name) || req.by || ({ staff: 'منشی', consultant: 'مشاور' })[role], 60), money = v => formatPersianNumber(v) + ' تومان';
  const ev = await loadTotalHistoryIfNeeded(db, o.id, d), H = getPlanHealingAmount(d, null, hlD), terms = kept ? restoreConsultantTerms(Object.assign({}, d.pay), kept.k) : d.pay; let title, detail, surg = o.surg, settle = o.settle || '', off = 0, m52 = 0;
  if (mode !== 'disc') {
    const one = inst && String(req.opt) === '2' /* one cheque */, cash = part ? 0 : parseWholeNumber(req.cash), n = part || one ? 1 : parseWholeNumber(req.n), m2 = one ? parseWholeNumber(req.m2) : 0;
    if (inst && !['1', '2'].includes(String(req.opt))) return { ok: false, error: 'روش اقساط را انتخاب کنید.' };
    if (inst && isBlankValue(req.cash)) return { ok: false, error: 'مبلغ نقد را بنویسید.' };
    if (m2 > 36) return { ok: false, error: 'موعد چک حداکثر ۳۶ ماه بعد از جراحی است.' };
    if (cash > S0) return { ok: false, error: 'مبلغ نقد از هزینه‌ی پارت جراحی بیشتر است.' };
    if (cash < S0 && !(n >= 1 && n <= 36)) return { ok: false, error: 'تعداد چک را بنویسید (۱ تا ۳۶).' };
    if (off0 ? applyCashDiscount(d.pay, total, S0, H) !== old : total !== old) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR };
    /* «نقدی کامل» of reception: back to exactly the consultant's amount when it is known */
    if (off0 && cashOn) { const t = parseWholeNumber(cashOn.t); if (t > old && total !== t && applyCashDiscount(d.pay, t, getSurgeryPartAmount(d, t, null), H) === old) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR }; }
    if (sent && pt === sent) d.parts = sent;
    if ((off0 && operated || ((part || inst) && sg && sg.m52d)) && req.seen != null && Number(req.seen) !== (sg.sessions || []).length) return { ok: false, error: SURGERY_CHANGED_MEANWHILE_ERROR };
    if ((part || inst) && sg && sg.m52d) { m52 = takeSurgeryDiscountOff(sg); surg = JSON.stringify(sg); }
    if (off0 && operated) { if (!hasUsableSurgeryCost(d, sg)) return { ok: false, error: SURGERY_COST_UNUSABLE_ERROR };
      off = await cashDiscountInSurgeryCost(db, d, sg, req.surgOff); }
    const k = {}, from = cashOn || d.pay, pct = getCashDiscountPercent(d.pay); PAYMENT_TERM_FIELDS.forEach(f => { if (from[f] !== undefined) k[f] = from[f]; });
    d.pay.noDisc = Object.assign(kept || Object.assign({ k }, d.q7t && !plain ? { q: d.q7t } : {}), { c: part ? '' : String(cash) });
    const N = d.pay.noDisc, keep = f => { if (N.k[f] === undefined) N.k[f] = d.pay[f] === undefined ? '' : d.pay[f]; };
    if (cashOn) { delete d.pay.m50o; ['cp', 'n3'].forEach(f => { if (k[f] !== undefined) d.pay[f] = k[f]; else delete d.pay[f]; }); }
    delete N.b; if (part) { N.m = 'part'; keep('c3'); Object.assign(d.pay, { opt: '3', c3: '70', cs: '', cash: '', n1: '', disc: '0' }); }
    else if (inst) { N.m = 'inst'; N.b = [cash, S0]; keep('m2'); Object.assign(d.pay, { opt: one ? '2' : '1', cs: '', cash: String(cash), n1: !one && cash < S0 ? String(n) : '', m2: one ? (m2 ? String(m2) : '') : N.k.m2, disc: '0' }); }
    else { delete N.m; Object.assign(d.pay, { opt: '1', cs: '', cash: String(cash), n1: cash < S0 ? String(n) : '', disc: '0' }); }
    delete d.pay.mode; if (off0) d.parts = { S: total - P0, P: P0 };
    if (off0 && d.q7t) { const q = d.q7t[0]; if (q && q.t && d.brand && q.t[d.brand] != null) d.q7t = [Object.assign({}, q, { t: { [d.brand]: total } })]; else delete d.q7t; }
    if (off0 && operated) { takePlanDiscountOutOfCost(sg, off, total - old, pct, now, settle); surg = JSON.stringify(sg); }
    if (part) { const S = Number((d.parts || {}).S) || total, c = getSurgeryCashAgreed(d, S, total, null) || 0; title = 'روش پرداخت پارت جراحی: ۷۰٪ نقد، بقیه روز قالب‌گیری'; detail = 'نقد ' + money(c) + '، بقیه ' + money(S - c) + ' بدون چک' + (m52 ? ' · تخفیف نقدی پارت جراحی ' + money(m52) + ' برداشته شد' : '') + (total === old ? '' : ' · تخفیف نقدی برداشته شد · جمع طرح از ' + old + ' به ' + total); }
    else if (inst) { title = 'روش پرداخت پارت جراحی: اقساط (نقد + چک)'; detail = 'نقد ' + money(cash) + (cash < S0 ? (one ? '، یک چک ' + money(S0 - cash) + (m2 ? ' برای ' + formatPersianNumber(m2) + ' ماه بعد از جراحی' : '') : '، ' + formatPersianNumber(n) + ' چک ماهانه جمعاً ' + money(S0 - cash)) : '، بدون چک') + (m52 ? ' · تخفیف نقدی پارت جراحی ' + money(m52) + ' برداشته شد' : '') + (total === old ? '' : ' · تخفیف نقدی برداشته شد · جمع طرح از ' + old + ' به ' + total); }
    else { title = kept ? 'نقد و چک پارت جراحی تغییر کرد' : 'تخفیف نقدی پارت جراحی برداشته شد'; detail = 'نقد ' + money(cash) + (cash < S0 ? '، ' + formatPersianNumber(n) + ' چک' : '، بدون چک') + (kept ? '' : ' · جمع طرح از ' + old + ' به ' + total); }
  } else if (plain) {
    if (kept.m === 'inst' && await countSurgeryCheques(db, o.id, 1)) return { ok: false, error: 'برای پارت جراحی این بیمار چک ثبت شده است؛ اول چک‌های جراحی را در «پرداخت‌ها» حذف کنید.' };
    if (sg && sg.m52d && req.seen != null) { if (Number(req.seen) !== (sg.sessions || []).length) return { ok: false, error: SURGERY_CHANGED_MEANWHILE_ERROR }; m52 = takeSurgeryDiscountOff(sg); surg = JSON.stringify(sg); } /* «نقد جراحی با تخفیف» goes with it */
    restoreConsultantTerms(d.pay, kept.k); title = 'روش پرداخت پارت جراحی: برگشت به شرایط طرح'; detail = 'جمع طرح ' + money(old) + ' (بدون تغییر)' + (m52 ? ' · تخفیف نقدی پارت جراحی ' + money(m52) + ' برداشته شد' : '');
  } else {
    if (operated) return { ok: false, error: 'بعد از روز جراحی «نقد جراحی با تخفیف» را بزنید.' };
    if (await countSurgeryCheques(db, o.id)) return { ok: false, error: 'برای پارت جراحی این بیمار چک ثبت شده است؛ اول چک‌های جراحی را در «پرداخت‌ها» حذف کنید.' };
    if (total !== applyCashDiscount(terms, old, S0, H)) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR };
    restoreConsultantTerms(d.pay, kept.k); if (kept.q) d.q7t = kept.q;
    if (await wouldIncreaseCredit(db, o, total, d, ev)) return { ok: false, error: PAID_ABOVE_TOTAL_ERROR };
    title = 'تخفیف نقدی پارت جراحی برگشت'; detail = 'جمع طرح از ' + old + ' به ' + total; }
  recordNewPlanTotal(d, old, total, now, ev); if (!same) d.parts = { S: total - P0, P: P0 }; d.pay.m50By = who; d.pay.m50At = now;
  await db.batch([db.prepare('UPDATE plans SET data=?, total=?, surg=?, settle=?, updatedAt=? WHERE id=?').bind(JSON.stringify(d), total, surg, settle, now, o.id),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, who, role, 'm50PayMode', 'fin', title, trimToLength(detail, 300)), bumpQueueVersion(db)]);
  const warn = off0 && operated || m52 ? await cashDiscountInvoices(db, o.id, who, role) : '';
  return Object.assign({ ok: true, mode, total, was: old }, warn ? { warn } : {});
}
async function changePaymentTerms(db, req, role) {
  const hlD = await getHealingTariff(db, null); /* td4: the settings healing tariff when the plan has none */
  if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با منشی یا مشاور است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (!['confirmed', 'modified'].includes(o.status)) return { ok: false, error: 'طرح این بیمار تأیید نشده است.' };
  const d = parseJsonOr(o.data, {}) || {}; if (!d.pay || typeof d.pay !== 'object') d.pay = {};
  if (d.pay.blater && d.brand === 'ref') return { ok: false, error: 'اول برند ایمپلنت بیمار را ثبت کنید.' };
  const mode = String(req.mode || ''); if (['nodisc', 'disc', 'part', 'inst'].includes(mode)) return changeOwnCashDiscount(db, req, role, o, d, mode, hlD);
  if (mode === 'cash' && (isSeventyCashChoice(d.pay) || isInstalmentChoice(d.pay)) && !keptDiscountCounts(d, Number(o.total) || 0)) restoreConsultantTerms(d.pay, d.pay.noDisc.k); /* from «70%» or «اقساط» of reception: the terms kept for later are the consultant's */
  if (d.pay.noDisc && mode === 'cash' && !keptDiscountCounts(d, Number(o.total) || 0)) delete d.pay.noDisc;
  if (d.pay.noDisc && mode === 'cash') return { ok: false, error: 'اول تخفیف نقدی طرح مشاور را برگردانید؛ صفحه را تازه کنید.' };
  if (mode !== 'cash' && mode !== 'plan') return { ok: false, error: 'روش پرداخت را انتخاب کنید.' };
  const on = !!(d.pay.m50o && typeof d.pay.m50o === 'object');
  if (mode === 'cash' && on) return { ok: true, same: 1, total: Number(o.total) || 0 };
  if (mode === 'plan' && !on) return { ok: true, same: 1, total: Number(o.total) || 0 };
  const N = v => Math.round(Number(v)), total = N(req.total), S0 = N(req.parts && req.parts.S), P0 = N(req.parts && req.parts.P);
  if (![total, S0, P0].every(v => Number.isFinite(v) && v >= 0 && v < 1e13) || !total) return { ok: false, error: 'مبلغ طرح درست نیست.' };
  const old = Number(o.total) || 0, ev = await loadTotalHistoryIfNeeded(db, o.id, d); let cl15P = null /* cl15 #9: the prosthesis part, untouched by the cash discount */, sg = null;
  if (mode === 'cash') {
    if (total > old) return { ok: false, error: 'مبلغ نقدی نباید از جمع طرح بیشتر باشد؛ صفحه را تازه کنید.' };
    if (isCashDiscountActive(d, old)) return { ok: false, error: 'طرح مشاور خودش ۱۰۰٪ نقد با تخفیف است.' };
    { if (hasSiteSurgerySession(d, parseJsonOr(o.surg, null))) return /* a new plan confirmed on a paper file (fx4c): the paper course's sessions (x.arc) are not its surgery */ { ok: false, error: 'بعد از روز جراحی تخفیف نقدی فقط روی پارت جراحی است؛ «نقد جراحی با تخفیف» را بزنید.' }; }
    if (await countSurgeryCheques(db, o.id)) return { ok: false, error: 'برای پارت جراحی این بیمار چک ثبت شده است؛ اول چک‌های جراحی را در «پرداخت‌ها» حذف کنید، بعد «نقدی کامل» را بزنید.' };
    const keep = {}; PAYMENT_TERM_FIELDS.forEach(k => { if (d.pay[k] !== undefined) keep[k] = d.pay[k]; }); keep.t = old; d.pay.m50o = keep; /* t: the consultant's amount, for «طبق طرح مشاور» */
    d.pay.cs = '100'; d.pay.cash = ''; d.pay.n1 = '';
    if (!isExactPlan(d.pay)) d.pay.discExact = 1; /* a discount given now is to the toman, in an earlier plan too (there is no surgery session yet) */
    if (!(Number(toEnglishDigits(String(d.pay.disc == null ? '' : d.pay.disc)).replace(/[^\d.]/g, '')) > 0)) d.pay.disc = '5';
    if (String(d.pay.opt) === '3') d.pay.opt = '2';
    const Sx = getSurgeryPartAmount(d, old, null) < old || !(S0 + P0 === old) ? getSurgeryPartAmount(d, old, null) : S0; /* cl15 #9: the stored split of the plan first; the page split only without one, and only when it adds up */
    if (Sx > old || total !== applyCashDiscount(d.pay, old, Sx, getPlanHealingAmount(d, null, hlD))) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR }; /* fa1 J: the discount of the page, nothing else; cl15 #9: of the surgery part S0 only */
    cl15P = old - Sx;
    if (await wouldIncreaseCredit(db, o, total, d, ev)) return { ok: false, error: PAID_ABOVE_TOTAL_ERROR };
  } else { /* fa1 J: back = the consultant's amount when it is known, else the total that the discount was taken from */
    const ca = [parseWholeNumber(d.pay.m50o.t), Array.isArray(d.q7t) && d.q7t.length === 1 && d.brand ? getStoredPlanAmount(d, 0, d.brand) : 0].find(x => x > 0 && (x === old || applyCashDiscount(d.pay, x, getSurgeryPartAmount(d, x, req.parts), getPlanHealingAmount(d, null, hlD)) === old));
    if (ca ? total !== ca : applyCashDiscount(d.pay, total, getSurgeryPartAmount(d, total, req.parts), getPlanHealingAmount(d, null, hlD)) !== old) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR };
    /* after the surgery day the discount goes out of its recorded cost, its invoices and the ledger too (owner, 2026-12-28), as when the consultant's own discount is taken off */
    const s0 = parseJsonOr(o.surg, null); if (total > old && hasSiteSurgerySession(d, s0)) { sg = s0; if (req.seen != null && Number(req.seen) !== (sg.sessions || []).length) return { ok: false, error: SURGERY_CHANGED_MEANWHILE_ERROR };
      if (!hasUsableSurgeryCost(d, sg)) return { ok: false, error: SURGERY_COST_UNUSABLE_ERROR };
      takePlanDiscountOutOfCost(sg, await cashDiscountInSurgeryCost(db, d, sg, req.surgOff), total - old, getCashDiscountPercent(d.pay), nowIso(), o.settle || ''); }
    const k0 = d.pay.m50o; PAYMENT_TERM_FIELDS.forEach(k => { if (k0[k] !== undefined) d.pay[k] = k0[k]; else delete d.pay[k]; }); delete d.pay.m50o; }
  const now = nowIso(), who = trimToLength((req._user && req._user.name) || req.by || ({ staff: 'منشی', consultant: 'مشاور' })[role], 60);
  recordNewPlanTotal(d, old, total, now, ev);
  if (cl15P != null) d.parts = { S: total - cl15P, P: cl15P };
  else d.parts = splitTotalByPart(d, S0, P0, total, null, hlD) || d.parts;
  d.pay.m50By = who; d.pay.m50At = now;
  await db.batch([db.prepare('UPDATE plans SET data=?, total=?, surg=?, updatedAt=? WHERE id=?').bind(JSON.stringify(d), total, sg ? JSON.stringify(sg) : o.surg, now, o.id),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, who, role, 'm50PayMode', 'fin', mode === 'cash' ? 'روش پرداخت پارت جراحی: نقدی کامل با تخفیف' : 'روش پرداخت پارت جراحی: برگشت به شرایط طرح', trimToLength('جمع طرح از ' + old + ' به ' + total, 300)), bumpQueueVersion(db)]);
  const warn = sg ? await cashDiscountInvoices(db, o.id, who, role) : '';
  return Object.assign({ ok: true, mode, total, was: old }, warn ? { warn } : {});
}
