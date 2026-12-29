/* the consent and signature taken at the moment of the referral to the surgeon, for a plan that is not confirmed or signed yet */
/* owner, 2026-12-25: after every consultation outcome («می‌خواهد فکر کند», «سایر», «پشیمان شد» too) the consultant and reception can refer the patient to the
   surgeon. The page takes the consent and the signature there (confirmForReferral); the request then goes on as an ordinary confirm, so the version, the healing and
   amount rules, the history and the reports treat it as one. The patient is out of the follow-ups by it («done») and the referral itself (toSurgery) asks for the
   payment as always. Reception can confirm only here: the plan is the stored one, and only what a confirm still needs is taken from the page. */
const REFERRAL_CONFIRM_ROLES = { staff: 1, consultant: 1 };
const REFERRAL_PAY_TERMS = ['mode', 'opt', 'cs', 'cp', 'n1', 'm2', 'n3', 'c3'];
const REFERRAL_PLAN_CHANGED_ERROR = 'طرح این بیمار با طرح ثبت‌شده یکی نیست؛ مشاور طرح را باز و ذخیره کند، بعد ارجاع بدهید.';
/* no payment terms chosen yet: the plan carries only the empty form */
const lacksPaymentTerms = pay => { const p = pay || {}; return !p.mode && ['', '1'].includes(String(p.opt == null ? '' : p.opt)) && ['cs', 'cp', 'n1', 'n3', 'm2', 'c3', 'cash'].every(k => isBlankValue(p[k])); };
const lacksDiscountReason = pay => { const p = pay || {}; return Number(toEnglishDigits(String(p.gdv == null ? '' : p.gdv)).replace(/[^\d.]/g, '')) > 0 && !String(p.gdwhy || '').trim(); };
const listStoredPlans = d => [d.s].concat((Array.isArray(d.sx) && d.sx.length) ? d.sx : (d.s2 ? [d.s2] : [])).filter(s => s && typeof s === 'object');
const hasStoredSelection = s => Object.keys(s || {}).some(k => { const x = s[k]; return !!x && typeof x === 'object' && !!(listSelectedKeys(x.sel).length || listSelectedKeys(x.isel).length || parseWholeNumber(x.cnt) || Object.values(x.jc || {}).concat(Object.values(x.icnt || {})).some(v => parseWholeNumber(v)) || (x.gt && typeof x.gt === 'object') || String(x.text || '').trim()); });
/* the non-empty values of a stored plan, by place; pr = a price or a pricing mark */
function listPlanValues(s) {
  const out = {}, put = (p, v, pr) => { if (v !== undefined && v !== null && v !== false && String(v).trim() !== '') out[p] = { v: toTrimmedEnglishDigits(String(v)).replace(/,/g, ''), pr }; };
  const walk = (v, p, pr) => { if (Array.isArray(v)) v.forEach((x, i) => walk(x, p + '.' + i, pr)); else if (v && typeof v === 'object') Object.keys(v).forEach(k => walk(v[k], p + '.' + k, pr)); else put(p, v, pr); };
  Object.keys(s || {}).forEach(k => { const x = s[k]; if (!x || typeof x !== 'object') return;
    Object.keys(x).forEach(f => { if (f === 'lock' || f === 'lock2') return; if (f === 'sel' || f === 'isel') { listSelectedKeys(x[f]).forEach(z => put(k + '.' + f + '.' + z, 1, false)); return; } walk(x[f], k + '.' + f, ['ip', 'bp', 'price'].includes(f)); }); });
  return out;
}
/* the page's plan is the stored one: nothing taken out or changed, and nothing added but prices and pricing marks the stored one does not have yet */
function isSameStoredPlan(stored, sent) { const a = listPlanValues(stored), b = listPlanValues(sent);
  return Object.keys(a).every(k => b[k] && b[k].v === a[k].v) && Object.keys(b).every(k => a[k] || b[k].pr); }
/* the brand has to be chosen: the plan has implants (or an All on X of two brands) and no brand it can get */
function isReferralBrandOpen(d) { const aox = getAllOnXBrands(d); return aox ? aox.length > 1 && !aox.includes(d.brand) : summarizeImplantUnits(d.s).n > 0 && !isImplantGroupKey(d.brand); }
/* the least the surgery part of the plan can be: its implants at the tariff stored in the plan (those of «موارد خاص» have their own), less every discount of its terms.
   The server does not price a plan; this keeps the payment gate from being passed with a surgery part that is not the plan's */
function getLeastSurgeryPart(d) { const I = summarizeImplantUnits(d.s), pay = d.pay || {}, aox = getAllOnXBrands(d), tariff = parseWholeNumber(I.bp[aox && !aox.includes(d.brand) ? 'it' : d.brand]);
  const gv = Number(toEnglishDigits(String(pay.gdv == null ? '' : pay.gdv)).replace(/[^\d.]/g, '')) || 0, g = Math.max(0, I.n - I.sp) * tariff;
  return Math.max(0, pay.gdm === 'p' ? g * (100 - Math.min(100, gv)) / 100 : g - gv) * (100 - getCashDiscountPercent(pay)) / 100 - (isExactCashDiscount(pay) ? 2 : 1e6); }
const SURGERY_SECTIONS = ['ext', 'exi', 'imp', 'gbr', 'sin', 'alv', 'surg', 'aox', 'vip', 'ram', 'sub', 'ovd', 'fgg'];
const hasStoredSurgery = s => hasStoredSelection(Object.fromEntries(SURGERY_SECTIONS.map(k => [k, (s || {})[k]])));
/* nothing but the deposit question can stop the referral of this patient: agreed, signed, unchanged and free for the surgeon */
const isReadyForReferral = o => !isProsthesisOnly(o) && !isSurgeryReferralBlocked(o) && !(o.status === 'modified' && (parseJsonOr(o.data, {}) || {}).fx4chg);
/* the referral itself asks: a typed deposit that is not recorded and not answered stops it, before the payment gate, however the plan was confirmed */
async function askDepositBeforeReferral(db, req) {
  if (req.action !== 'toSurgery' && !(req.action === 'sendDoc' && req.kind === 'surg')) return null;
  const o = await getRow(db, String(req.id || '')); if (!o || !isReadyForReferral(o)) return null;
  const s = await getDepositState(db, o); if (!s.open) return null;
  return { ok: false, consent: 1, error: 'بیعانه‌ی ' + formatPersianToman(s.typed) + ' در طرح نوشته شده ولی ' + (s.recorded ? formatPersianToman(s.missing) + ' آن ' : '') + 'در «پرداخت‌ها» ثبت نیست؛ اول بگویید گرفته شده است یا نه.' };
}
/* why this patient cannot be confirmed for a referral now, or what the page still has to ask: { need: { sign, plan, brand, pay, why } } */
async function findReferralConfirmNeeds(db, id, role) {
  const no = error => ({ error }); if (!REFERRAL_CONFIRM_ROLES[role]) return no('ارجاع به جراح با پذیرش یا مشاور است.');
  const o = await getRow(db, String(id || '')); if (!o) return no('این بیمار پیدا نشد.');
  const d = parseJsonOr(o.data, {}) || {}, q = o.queue || '', lost = parseJsonOr(o.lost, {}) || {}, agreed = isPlanAgreed(o.status, d), changed = o.status === 'modified' && !!d.fx4chg, settled = agreed && !changed;
  if (isProsthesisOnly(o)) return no('این بیمار «فقط پروتز» است؛ ارجاع به جراحی ندارد.');
  if (q === 'surgery') return no('این بیمار همین حالا در کارتابل جراحی است.');
  if (q === 'waiting' || q === 'reviewing') return no('طرح درمان این بیمار هنوز نزد پزشک است.');
  if ((q === 'consult' || q === 'consulting') && role !== 'consultant') return no('این بیمار هنوز در کارتابل مشاور است؛ مشاور نتیجه را ثبت کند.');
  if (!agreed && ['waiting', 'reviewing'].includes(lost.left)) return no('پزشک طرح درمان این بیمار را تمام نکرده است؛ اول «طرح درمان دوباره» را بزنید.');
  if (!agreed && d.h && d.h.arc) return no('این پرونده‌ی جا مانده هنوز طرح تأییدشده ندارد؛ مشاور اول طرح را بنویسد و تأیید کند.');
  if (!listStoredPlans(d).some(hasStoredSelection)) return no('برای این بیمار هنوز طرح درمانی نوشته نشده است.');
  const operated = isTreatmentStarted(o) || Number(o.surgN) > 0;
  if (operated && !settled) return no('طرح این بیمار بعد از شروع درمان تغییر کرده است؛ مشاور طرح را باز و دوباره تأیید کند.');
  const alt = d.alt && d.alt.mode && d.alt.mode !== 'none' ? d.alt : null, aox = getAllOnXBrands(d), units = Math.max(...listStoredPlans(d).map(s => summarizeImplantUnits(s).n), 0);
  /* settled: a plan the patient agreed to and nobody changed since keeps its terms and amount: a brand or plan left to reception is asked by the referral itself, with the
     amounts stored for it. A plan changed after that is priced and chosen again, like one never agreed */
  const need = { sign: !(o.sign && settled), plan: !settled && !!alt, brand: !settled && (!d.brand || d.brand === 'ref') && (aox ? aox.length > 1 : units > 0), pay: !settled && lacksPaymentTerms(d.pay), why: !settled && lacksDiscountReason(d.pay) };
  return { o, d, q, lost, agreed, changed, settled, operated, alt, need };
}
async function listReferralNeeds(db, req, role) {
  { const o = REFERRAL_CONFIRM_ROLES[role] ? await getRow(db, String(req.id || '')) : null, s = o && isReadyForReferral(o) ? await getDepositState(db, o) : null;
    if (s && s.open) return { ok: true, id: o.id, need: {}, depositOnly: 1, lost: 0, settled: 1, total: Number(o.total) || 0, deposit: s }; } /* no new signature, only the deposit question */
  const c = await findReferralConfirmNeeds(db, req.id, role); return c.error ? { ok: false, error: c.error } : { ok: true, id: c.o.id, need: c.need, lost: c.q === 'lost' ? 1 : 0, settled: c.settled ? 1 : 0, total: Number(c.o.total) || 0, deposit: await getDepositState(db, c.o) }; }
/* owner, 2026-12-26: healing is charged on the surgery day only. A plan never agreed to, stored while the plan still had it, loses its marks, as on the page
   (takeHealingOutOfPlans); returns what of the stored total was healing */
async function dropHealingOfOpenPlan(db, d) { const amount = getPlanHealingAmount(d, null, await getHealingTariff(db, d));
  for (const s of listStoredPlans(d)) { const im = s.imp; if (!im || !im.ip || typeof im.ip !== 'object') continue; im.ip = Object.assign({}, im.ip); for (const k of ['hlc', 'hlm', 'hlmh', 'iohn', 'ioh']) delete im.ip[k]; } return amount; }
/* turns the request into the confirm of the stored plan. Returns an answer to send back, or null when the request goes on */
async function prepareReferralConfirm(db, req, role) {
  const rec = req.record, sent = rec && rec.data; if (!rec || !rec.id || !sent || typeof sent !== 'object') return { ok: false, error: 'اطلاعات فرم نرسید.' };
  if (req.sendId) { const done = parseJsonOr(await kvGet(db, 'sid:confirm:' + trimToLength(req.sendId, 80)), null); if (done && done.ok) return Object.assign({}, done, { same: 1 }, await changeDepositAnswer(db, req, done.deposit, role)); } /* the same signature sent again on a slow line */
  const c = await findReferralConfirmNeeds(db, rec.id, role); if (c.error) return { ok: false, error: c.error };
  const { o, need, alt } = c, d = JSON.parse(JSON.stringify(c.d)), no = error => ({ ok: false, error });
  if (need.sign && !(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(String(req.sign || '')) && String(req.sign).length < 300000)) return no('امضای بیمار نرسید؛ بیمار دوباره امضا کند.');
  let total = Number(o.total) || 0; if (!c.agreed) total -= await dropHealingOfOpenPlan(db, d);
  if (!c.settled) {
    const pay = d.pay = Object.assign({}, d.pay || {}), sp = sent.pay && typeof sent.pay === 'object' ? sent.pay : {}, now = nowIso(), who = trimToLength((req._user && req._user.name) || ({ staff: 'منشی', consultant: 'مشاور' })[role], 60);
    if (need.plan) { const all = listStoredPlans(d), n = Math.round(Number(req.pick));
      if (!(n >= 1) || (n >= 2 && alt.mode === 'full' && n > all.length)) return no('طرح را انتخاب کنید.');
      if (n >= 2 && alt.mode !== 'full') return no('طرح دوم فقط توضیحی است؛ پزشک باید آن را به‌صورت طرح کامل بنویسد.');
      keepProposedPlans(d, n, who, now); }
    if (!isSameStoredPlan(d.s, sent.s)) return no(REFERRAL_PLAN_CHANGED_ERROR);
    d.s = sent.s;
    /* the stored brand stays, unless there is none or the chosen plan cannot get it */
    if ((need.brand || isReferralBrandOpen(d)) && isImplantGroupKey(sent.brand)) d.brand = sent.brand;
    if (isAddedGroupKey(d.brand)) { const settings = await readSettings(db); if (!isImplantGroup(settings, d.brand)) return no('برند ایمپلنت بیمار را انتخاب کنید.'); if (!setPlanGroupTariff(d, d.brand, settings)) return no(GROUP_TARIFF_MISSING_ERROR); }
    if (isReferralBrandOpen(d)) return no('برند ایمپلنت بیمار را انتخاب کنید.');
    pay.plater = 0; pay.blater = 0;
    if (need.pay) { const t = {}; REFERRAL_PAY_TERMS.forEach(k => { t[k] = trimToLength(sp[k], 5); });
      if (!['cash', 'inst'].includes(t.mode) || !/^[123]$/.test(t.opt || '1') || REFERRAL_PAY_TERMS.slice(2).some(k => !/^\d{0,3}$/.test(t[k]))) return no('روش پرداخت بیمار را انتخاب کنید.');
      if (t.mode === 'cash') Object.assign(t, { cs: '100', cp: '100', n1: '', m2: '', n3: '', c3: '' }); t.opt = t.opt || '1'; Object.assign(pay, t); }
    if (need.why) { const w = trimToLength(sp.gdwhy, 200).trim(); if (!w) return no('برای تخفیف کلی، «دلیل تخفیف» را بنویسید.'); pay.gdwhy = w; }
    /* the marks of the exact amounts: an agreed plan keeps its own (exactAmountsGuard) */
    if (!c.agreed) pay.exact = 1; else if (!isExactPlan(pay) && Number(sp.discExact) === 1) pay.discExact = 1;
    const N = v => Math.round(Number(v)), t = N(rec.total), S = N(sent.parts && sent.parts.S), P = N(sent.parts && sent.parts.P);
    if (![t, S, P].every(v => Number.isFinite(v) && v >= 0 && v < 1e13)) return no('مبلغ طرح درست نیست.');
    /* reception gives no discount: under the stored total only the cash discount of the terms chosen here (and the rounding of an older draft). The total of a plan the
       doctor changed is still the agreed one (the doctor does not see the terms): not compared */
    const counted = !c.changed || (d.ctot != null && total !== Number(d.ctot));
    if (role === 'staff' && (Math.abs(t - S - P) > 1 || S < getLeastSurgeryPart(d) || (S === 0 && hasStoredSurgery(d.s)))) return no(PLAN_TOTAL_MISMATCH_ERROR);
    if (role === 'staff' && counted && !(need.plan && Number(req.pick) >= 2) && t < total - 1e6 - (need.pay && pay.mode === 'cash' ? total * getCashDiscountPercent(pay) / 100 : 0)) return no(PLAN_TOTAL_MISMATCH_ERROR);
    total = t; d.parts = { S, P }; delete d.q7t;
  }
  const g = sent.h && sent.h.guard; d.h = Object.assign({}, d.h || {}); if (g && typeof g === 'object' && String(g.name || '').trim()) d.h.guard = { name: trimToLength(g.name, 80), rel: trimToLength(g.rel, 40) }; else delete d.h.guard;
  { const v = String(d.updatedAt || ''), now = nowIso(); d._v = typeof sent._v === 'string' ? sent._v : v; d.updatedAt = now > v ? now : new Date(Date.parse(v) + 1).toISOString(); }
  d.jalali = trimToLength(rec.jalali, 20); d.pdfName = trimToLength(req.fileName, 180);
  /* the deposit: every check before anything is written; it is recorded with the confirm (confirmWithDeposit) */
  const dep = await checkDepositAnswer(db, o, req.deposit, role); if (dep.error) return { ok: false, error: dep.error, deposit: dep.state };
  req._deposit = dep.write || null;
  /* a coming surgery appointment is the booking of this patient: no booking task beside it */
  const booked = c.operated || await db.prepare(`SELECT id FROM appts WHERE plan=? AND kind IN ('surg','tooth','soft') AND st='set' AND day>=?`).bind(o.id, tehranDay()).first();
  const L = c.lost, why = c.q === 'lost' ? L.cr || L.r : L.r, note = c.q === 'lost' ? L.cnote || L.note : L.note;
  req._referral = { signOnly: c.settled, outcome: c.q === 'lost' ? 'انصراف' : c.q === 'undecided' ? (L.o === 'other' ? 'سایر' : 'مردد') : '', why: [why === 'سایر' ? '' : why, note].filter(Boolean).join('، ') };
  req.action = 'confirm'; req.next = booked ? '' : 'book';
  req.record = { id: o.id, data: d, name: o.name, nid: o.nid, status: 'confirmed', total, jalali: rec.jalali, healUnits: 1, exact: 2 };
  return null;
}

/* the confirm and the answer about the deposit are one action, run once per sendId. A deposit that still fails is told (deposit.error): the question stays open */
async function confirmWithDeposit(db, req) {
  const r = await confirmPlan(db, req), w = req._deposit; if (!r || !r.ok || !w) return r;
  let q; try { q = await writeDepositAnswer(db, r.id, w, req._role || '', (req._user || {}).name); } catch (e) { console.error('deposit of a referral', e && e.message); q = { ok: false, error: 'خطای سرور' }; }
  r.deposit = q.ok ? { taken: w.taken } : { taken: '', error: q.error || 'ثبت بیعانه ناموفق بود.' };
  return r;
}
/* the same signature sent again (its first answer was lost) with another answer about the deposit: the answer the person sees now counts */
async function changeDepositAnswer(db, req, first, role) {
  const a = req.deposit;
  if (!first || !a || String(a.taken || '') === first.taken) return {};
  if (first.taken === '1') return { deposit: { taken: '1', error: 'بیعانه همان بار اول ثبت شده است؛ اگر گرفته نشده، حسابدار آن را در «پرداخت‌ها» باطل کند.' } };
  const r = await answerDepositQuestion(db, Object.assign({}, a, { id: req.record.id, forReferral: 1, _user: req._user }), role); return { deposit: r.ok ? { taken: String(a.taken) } : { taken: '', error: r.error } };
}
