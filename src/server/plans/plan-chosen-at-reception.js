/* reception records which of the consultant's plans the patient chose */
/* ---- plan chosen by reception on the surgery day (owner, 2026-11-10) («ارجاع به پذیرش جهت نوبت‌دهی»); the other plans are archived in data.alts, never deleted ---- */
/* plan n becomes the plan of the file; all the proposed plans stay in data.alts */
function keepProposedPlans(d, n, who, now) { const all = [d.s].concat((Array.isArray(d.sx) && d.sx.length) ? d.sx : (d.s2 ? [d.s2] : []));
  d.alts = { at: now, pick: n, by: trimToLength(who, 60), mode: d.alt.mode, text: d.alt.text || '', plans: all.map((s, i) => ({ no: i + 1, s })) };
  d.s = all[n - 1]; d.sx = []; d.s2 = null; d.alt = { mode: 'none', text: '' }; }
async function recordChosenPlan(db, req, role) {
  if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با منشی یا مشاور است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (!['confirmed', 'modified'].includes(o.status)) return { ok: false, error: 'طرح این بیمار تأیید نشده است.' };
  const d = parseJsonOr(o.data, {}) || {}; if (!(d.pay && d.pay.plater && d.alt && d.alt.mode !== 'none')) return { ok: false, error: 'طرح این بیمار قبلاً انتخاب شده است.' };
  const all = [d.s].concat((Array.isArray(d.sx) && d.sx.length) ? d.sx : (d.s2 ? [d.s2] : [])); const n = Math.round(Number(req.pick));
  if (!(n >= 1 && n <= all.length) || !all[n - 1] || typeof all[n - 1] !== 'object') return { ok: false, error: 'طرح را انتخاب کنید.' };
  if (n >= 2 && d.alt.mode !== 'full') return { ok: false, error: 'طرح دوم فقط توضیحی است؛ پزشک باید آن را به‌صورت طرح کامل بنویسد.' };
  /* fa1 J: plan 1 keeps the confirmed total; another plan takes the amount the consultant's confirmation stored for it (data.q7t). A file that reception
     put on «نقدی کامل» before the plan was chosen (pay.m50o): the stored amount less the same cash discount unless the consultant's terms gave it to
     this plan already (getPlanTotalAfterCashDiscount, decided for the chosen plan), and pay.m50o.t keeps
     the consultant's amount of the chosen plan for «طبق طرح مشاور» */
  const N = v => Math.round(Number(v)), old = Number(o.total) || 0, hasB = !!(d.brand && d.brand !== 'ref'); let total = old, pt = null;
  const cashOn = !!(d.pay.m50o && typeof d.pay.m50o === 'object');
  /* L-old-plan-choice (owner, 2026-12-01: «the amount must follow the final treatment plan»): a plan confirmed before fa1 J has no data.q7t. For
     plan 2+ reception's page sends the amounts of every plan (req.q7t), computed from the stored plans by the consultant's calculation (calcProposedPlanTotals) under
     the consultant's terms; taken only for such a row, only when plan 1 gives back the stored total, then the path of data.q7t below */
  let q7o = 0;
  if (n >= 2 && !Array.isArray(d.q7t) && req.q7t != null) { const q = cleanPlanAmountSheet(req.q7t, d); if (!q || (healingByCount({ s: all[n - 1] }) && !req.healUnits) /* an older page: without the healing by units */ || !pageCountsExact(d.pay, req) /* an older page: rounded */ || !matchesStoredPlanTotal(d, q, n, old, hasB, cashOn, await getHealingTariff(db, null))) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR }; d.q7t = q; q7o = 1; }
  const sh = hasB ? getStoredPlanAmount(d, n - 1, d.brand) : 0;
  const ev = await loadTotalHistoryIfNeeded(db, o.id, d);
  if (n >= 2 && !(hasB ? sh : (Array.isArray(d.q7t) && d.q7t[n - 1]))) return { ok: false, error: PLAN_AMOUNT_MISSING_ERROR };
  if (hasB) { const want = sh ? (cashOn ? getPlanTotalAfterCashDiscount(d, sh, n - 1, req.parts, await getHealingTariff(db, null)) : sh) : old;
    if (req.total != null) { const t = N(req.total), S0 = N(req.parts && req.parts.S), P0 = N(req.parts && req.parts.P);
      if (![t, S0, P0].every(v => Number.isFinite(v) && v >= 0 && v < 1e13) || t !== want) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR };
      total = t; pt = splitTotalByPart(d, S0, P0, t, all[n - 1], await getHealingTariff(db, null)); }
    else if (want !== old) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR };
    if (await wouldIncreaseCredit(db, o, total, d, ev)) return { ok: false, error: PAID_ABOVE_TOTAL_ERROR }; }
  const now = nowIso(), who = (req._user && req._user.name) || ({ staff: 'منشی', consultant: 'مشاور' })[role];
  recordNewPlanTotal(d, old, total, now, ev); if (cashOn && sh) d.pay.m50o.t = sh; if (Array.isArray(d.q7t)) { if (d.q7t[n - 1]) d.q7t = [d.q7t[n - 1]]; else delete d.q7t; } /* the stored amounts follow the chosen plan */
  keepProposedPlans(d, n, who, now); d.pay.plater = 0; d.pay.plBy = trimToLength(who, 60); d.pay.plAt = now;
  if (pt) d.parts = pt;
  /* the general discount of the chosen plan (its percent of another amount, its toman amount split by other parts): the invoices read it */
  if (hasB && req.total != null) storeGeneralDiscountAmounts(d.pay, readSentGeneralDiscount(d.pay, req.gd, req.parts && req.parts.S, req.parts && req.parts.P, getPlanHealingAmount(d, null, await getHealingTariff(db, null))));
  await db.batch([db.prepare('UPDATE plans SET data=?, total=?, updatedAt=? WHERE id=?').bind(JSON.stringify(d), total, now, o.id),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, trimToLength(who, 60), role, 'q7Plan', 'plan', 'طرح درمان بیمار انتخاب شد', trimToLength('طرح ' + n + ' از ' + all.length + ' (توسط ' + who + ') · ' + (total === old ? 'جمع طرح ' + total + ' (بدون تغییر)' : 'جمع طرح از ' + old + ' به ' + total) + (q7o ? ' · مبلغ طرح‌ها از صفحه‌ی پذیرش (طرح تأییدشده پیش از fa1)' : ''), 300)), bumpQueueVersion(db)]);
  return { ok: true, pick: n, total, was: old, q7old: q7o || undefined };
}
/* L-old-plan-choice: the amounts the page sent fit the stored plan — plan n has an amount for the brand(s) it may still get, and plan 1 is the stored
   total (with the brand; «برند بعداً»: the cheapest brand, as planTotal; «نقدی کامل»: after the same cash rule getPlanTotalAfterCashDiscount) */
function matchesStoredPlanTotal(d, q, n, old, hasB, cashOn, hd) {
  const ks = hasB ? [d.brand] : IMPLANT_BRAND_CODES, has = x => ks.every(k => Number(x && x.t && x.t[k]) > 0);
  if (!has(q[0]) || !has(q[n - 1])) return false;
  const x = hasB ? Number(q[0].t[d.brand]) : Math.min(...IMPLANT_BRAND_CODES.map(k => Number(q[0].t[k])));
  return x === old || (cashOn && getPlanTotalAfterCashDiscount(Object.assign({}, d, { q7t: q }), x, 0, null, hd) === old);
}
