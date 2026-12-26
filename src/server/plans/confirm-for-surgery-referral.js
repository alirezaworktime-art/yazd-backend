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
/* why this patient cannot be confirmed for a referral now, or what the page still has to ask: { need: { sign, plan, brand, pay, why } } */
async function findReferralConfirmNeeds(db, id, role) {
  const no = error => ({ error }); if (!REFERRAL_CONFIRM_ROLES[role]) return no('ارجاع به جراح با پذیرش یا مشاور است.');
  const o = await getRow(db, String(id || '')); if (!o) return no('این بیمار پیدا نشد.');
  const d = parseJsonOr(o.data, {}) || {}, q = o.queue || '', lost = parseJsonOr(o.lost, {}) || {}, agreed = isPlanAgreed(o.status, d), changed = o.status === 'modified' && !!d.fx4chg;
  if (isProsthesisOnly(o)) return no('این بیمار «فقط پروتز» است؛ ارجاع به جراحی ندارد.');
  if (q === 'surgery') return no('این بیمار همین حالا در کارتابل جراحی است.');
  if (q === 'waiting' || q === 'reviewing') return no('طرح درمان این بیمار هنوز نزد پزشک است.');
  if ((q === 'consult' || q === 'consulting') && role !== 'consultant') return no('این بیمار هنوز در کارتابل مشاور است؛ مشاور نتیجه را ثبت کند.');
  if (!agreed && ['waiting', 'reviewing'].includes(lost.left)) return no('پزشک طرح درمان این بیمار را تمام نکرده است؛ اول «طرح درمان دوباره» را بزنید.');
  if (!agreed && d.h && d.h.arc) return no('این پرونده‌ی جا مانده هنوز طرح تأییدشده ندارد؛ مشاور اول طرح را بنویسد و تأیید کند.');
  if (!listStoredPlans(d).some(hasStoredSelection)) return no('برای این بیمار هنوز طرح درمانی نوشته نشده است.');
  const operated = isTreatmentStarted(o) || Number(o.surgN) > 0;
  if (operated && (changed || !agreed)) return no('طرح این بیمار بعد از شروع درمان تغییر کرده است؛ مشاور طرح را باز و دوباره تأیید کند.');
  const alt = d.alt && d.alt.mode && d.alt.mode !== 'none' ? d.alt : null, aox = getAllOnXBrands(d), units = Math.max(...listStoredPlans(d).map(s => summarizeImplantUnits(s).n), 0);
  /* a plan the patient agreed to keeps its terms: a brand or plan left to reception is asked by the referral itself, with the amounts stored for it */
  const need = { sign: !(o.sign && agreed && !changed), plan: !agreed && !!alt, brand: !agreed && (!d.brand || d.brand === 'ref') && (aox ? aox.length > 1 : units > 0), pay: !agreed && lacksPaymentTerms(d.pay), why: !agreed && lacksDiscountReason(d.pay) };
  return { o, d, q, lost, agreed, operated, alt, need };
}
async function listReferralNeeds(db, req, role) { const c = await findReferralConfirmNeeds(db, req.id, role); return c.error ? { ok: false, error: c.error } : { ok: true, id: c.o.id, need: c.need, lost: c.q === 'lost' ? 1 : 0, agreed: c.agreed ? 1 : 0 }; }
/* turns the request into the confirm of the stored plan. Returns an answer to send back, or null when the request goes on */
async function prepareReferralConfirm(db, req, role) {
  const rec = req.record, sent = rec && rec.data; if (!rec || !rec.id || !sent || typeof sent !== 'object') return { ok: false, error: 'اطلاعات فرم نرسید.' };
  if (req.sendId) { const done = parseJsonOr(await kvGet(db, 'sid:confirm:' + trimToLength(req.sendId, 80)), null); if (done && done.ok) return Object.assign({}, done, { same: 1 }); } /* the same signature sent again on a slow line */
  const c = await findReferralConfirmNeeds(db, rec.id, role); if (c.error) return { ok: false, error: c.error };
  const { o, need, alt } = c, d = JSON.parse(JSON.stringify(c.d)), no = error => ({ ok: false, error });
  if (need.sign && !(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(String(req.sign || '')) && String(req.sign).length < 300000)) return no('امضای بیمار نرسید؛ بیمار دوباره امضا کند.');
  let total = Number(o.total) || 0;
  if (!c.agreed) {
    const pay = d.pay = Object.assign({}, d.pay || {}), sp = sent.pay && typeof sent.pay === 'object' ? sent.pay : {}, now = nowIso(), who = trimToLength((req._user && req._user.name) || ({ staff: 'منشی', consultant: 'مشاور' })[role], 60);
    if (need.plan) { const all = listStoredPlans(d), n = Math.round(Number(req.pick));
      if (!(n >= 1) || (n >= 2 && alt.mode === 'full' && n > all.length)) return no('طرح را انتخاب کنید.');
      if (n >= 2 && alt.mode !== 'full') return no('طرح دوم فقط توضیحی است؛ پزشک باید آن را به‌صورت طرح کامل بنویسد.');
      keepProposedPlans(d, n, who, now); }
    if (!isSameStoredPlan(d.s, sent.s)) return no(REFERRAL_PLAN_CHANGED_ERROR);
    d.s = sent.s;
    if (need.brand) { const b = String(sent.brand || ''), aox = getAllOnXBrands(d), units = summarizeImplantUnits(d.s).n;
      if (!aox && !units) { if (IMPLANT_BRAND_CODES.includes(b)) d.brand = b; } /* the chosen plan has no implant */
      else { if (!(aox || IMPLANT_BRAND_CODES).includes(b)) return no('برند ایمپلنت بیمار را انتخاب کنید.'); d.brand = b; } }
    pay.plater = 0; pay.blater = 0;
    if (need.pay) { const t = {}; REFERRAL_PAY_TERMS.forEach(k => { t[k] = trimToLength(sp[k], 5); });
      if (!['cash', 'inst'].includes(t.mode) || !/^[123]$/.test(t.opt || '1') || REFERRAL_PAY_TERMS.slice(2).some(k => !/^\d{0,3}$/.test(t[k]))) return no('روش پرداخت بیمار را انتخاب کنید.');
      if (t.mode === 'cash') Object.assign(t, { cs: '100', cp: '100', n1: '', m2: '', n3: '', c3: '' }); t.opt = t.opt || '1'; Object.assign(pay, t); }
    if (need.why) { const w = trimToLength(sp.gdwhy, 200).trim(); if (!w) return no('برای تخفیف کلی، «دلیل تخفیف» را بنویسید.'); pay.gdwhy = w; }
    pay.exact = 1; const N = v => Math.round(Number(v)), t = N(rec.total), S = N(sent.parts && sent.parts.S), P = N(sent.parts && sent.parts.P);
    if (![t, S, P].every(v => Number.isFinite(v) && v >= 0 && v < 1e13)) return no('مبلغ طرح درست نیست.');
    /* reception gives no discount: under the stored total only the cash discount of the terms chosen here (and the rounding of an older draft) */
    if (role === 'staff' && !(need.plan && Number(req.pick) >= 2) && t < total - 1e6 - (need.pay && pay.mode === 'cash' ? total * getCashDiscountPercent(pay) / 100 : 0)) return no(PLAN_TOTAL_MISMATCH_ERROR);
    total = t; d.parts = { S, P }; delete d.q7t;
  }
  const g = sent.h && sent.h.guard; d.h = Object.assign({}, d.h || {}); if (g && typeof g === 'object' && String(g.name || '').trim()) d.h.guard = { name: trimToLength(g.name, 80), rel: trimToLength(g.rel, 40) }; else delete d.h.guard;
  { const v = String(d.updatedAt || ''), now = nowIso(); d._v = typeof sent._v === 'string' ? sent._v : v; d.updatedAt = now > v ? now : new Date(Date.parse(v) + 1).toISOString(); }
  d.jalali = trimToLength(rec.jalali, 20); d.pdfName = trimToLength(req.fileName, 180);
  /* a coming surgery appointment is the booking of this patient: no booking task beside it */
  const booked = c.operated || await db.prepare(`SELECT id FROM appts WHERE plan=? AND kind IN ('surg','tooth','soft') AND st='set' AND day>=?`).bind(o.id, tehranDay()).first();
  const L = c.lost, why = c.q === 'lost' ? L.cr || L.r : L.r, note = c.q === 'lost' ? L.cnote || L.note : L.note;
  req._referral = { outcome: c.q === 'lost' ? 'انصراف' : c.q === 'undecided' ? (L.o === 'other' ? 'سایر' : 'مردد') : '', why: [why === 'سایر' ? '' : why, note].filter(Boolean).join('، ') };
  req.action = 'confirm'; req.next = booked ? '' : 'book';
  req.record = { id: o.id, data: d, name: o.name, nid: o.nid, status: 'confirmed', total, jalali: rec.jalali, healUnits: 1, exact: 2 };
  return null;
}
