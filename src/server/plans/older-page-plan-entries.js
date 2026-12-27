/* a plan sent by an older page with an entry the present page reads another way is refused: a percent with a decimal part or above 100, two special implant rows on one tooth */
/* An older page left open across a release (or a confirmation kept in its send queue) would record an amount the present page does not get from the same
   plan. A refusal records nothing, and no stored plan is counted again here. The page looks for the exact texts (plan/stale-plan-draft.js).
   The signature of an agreed plan for a referral (signOnly, plans/confirm-for-surgery-referral.js) sends the stored terms and amounts back as they are: nothing to check. */
const sendsStoredPlanBack = req => !!(req && req._referral && req._referral.signOnly);
const MISREAD_PERCENT_ERROR = 'این صفحه قدیمی است و درصد این طرح را اشتباه می‌خواند؛ صفحه را تازه کنید و طرح را دوباره باز و ثبت کنید.';
/* the two percents of the payment terms that may have a decimal part: «تخفیف کلی» in percent (pay.gdv with pay.gdm 'p') and the cash percent of option 3
   (pay.c3 with pay.opt 3, not in «نقد کامل»). Page and server read digits and one dot and drop every other separator, so «۲/۵» is 25; above 100 the
   discount takes the whole plan off, and option 3 counts its default 70 (for 0 too). The present page writes «2.5» itself and refuses any other text at its
   confirm button (isInvalidPercentText of finance/money-amount-checks.js, the same rule); an older page sends what was typed. */
const isMisreadPercentText = (v, k) => { const s = toEnglishDigits(String(v == null ? '' : v)).trim(), n = parseFloat(s); return s !== '' && (!/^\d+(\.\d+)?\s*[%٪]?$/.test(s) || n > 100 || (k === 'c3' && n === 0)); };
const isFullCashMode = p => p.mode === 'cash' || (p.mode !== 'inst' && String(p.cs) === '100' && String(p.cp) === '100'); /* the page's getPaymentMode */
function misreadPercentGuard(req) { if (sendsStoredPlanBack(req)) return null; const d = req && req.record && req.record.data, p = d && typeof d === 'object' && d.pay && typeof d.pay === 'object' ? d.pay : null; if (!p) return null;
  const bad = (p.gdm === 'p' && isMisreadPercentText(p.gdv, 'gdv')) || (String(p.opt) === '3' && !isFullCashMode(p) && isMisreadPercentText(p.c3, 'c3'));
  return bad ? { ok: false, error: MISREAD_PERCENT_ERROR } : null; }

/* «موارد خاص» of the implant row: a tooth has one special price (page plan/special-implant-pricing.js). A page that counts so says it with the total it sends
   (record.spone) and marks the plans it counted so while they are not agreed yet (imp.ip.spone; an agreed plan keeps the mark it has, like pay.exact).
   An older page prices two rows on one selected tooth by two rules and the amount then depends on their order. From such a page:
   - the final confirmation of a plan with a tooth like that is refused, and so is every save of an agreed plan that gives a tooth its second row. A plan
     agreed that way before (stored without the mark, that tooth with two rows already) stays as it is; a draft is only stored;
   - a plan not agreed yet loses the mark it carried along, because that page did not count by it. */
const TWO_SPECIAL_ROWS_ERROR = 'این صفحه قدیمی است و دو مورد خاص روی یک دندان را دو بار حساب می‌کند؛ صفحه را تازه کنید و طرح را دوباره باز و ثبت کنید.';
const hasOneSpecialPriceMark = S => !!(S && S.imp && S.imp.ip && S.imp.ip.spone);
function listTeethWithTwoSpecialRows(S) { const x = (S && S.imp) || {}, sel = Array.isArray(x.sel) ? x.sel : Object.keys(x.sel || {}).filter(k => x.sel[k]), n = {}; if (!(x.ip && x.ip.m43)) return []; /* special rows are priced only with this mark */
  (Array.isArray(x.sp) ? x.sp : []).forEach(r => { const k = r ? String(r.k || '') : ''; if (/^[UL][RL]\d$/.test(k) && sel.includes(k)) n[k] = (n[k] || 0) + 1; });
  return Object.keys(n).filter(k => n[k] > 1); }
const listPlanSectionSets = d => [d && d.s].concat(d && Array.isArray(d.sx) && d.sx.length ? d.sx : d && d.s2 ? [d.s2] : []); /* plan 1, then the alternatives */
async function twoSpecialRowsGuard(db, req) { const rec = req && req.record, d = rec && rec.data; if (!d || typeof d !== 'object' || rec.spone || sendsStoredPlanBack(req)) return null;
  const o = rec.id ? await getRow(db, String(rec.id)) : null, od = o ? parseJsonOr(o.data, {}) || {} : {}, agreed = !!o && isPlanAgreed(o.status, od), was = listPlanSectionSets(od), now = listPlanSectionSets(d);
  for (let i = 0; i < now.length; i++) { const two = listTeethWithTwoSpecialRows(now[i]); if (!two.length || !(agreed || req.action === 'confirm')) continue;
    const before = agreed && !hasOneSpecialPriceMark(was[i]) ? listTeethWithTwoSpecialRows(was[i]) : [];
    if (!two.every(k => before.includes(k))) return { ok: false, error: TWO_SPECIAL_ROWS_ERROR }; }
  if (!agreed) [d.s, d.s2].concat(Array.isArray(d.sx) ? d.sx : []).forEach(S => { if (hasOneSpecialPriceMark(S)) delete S.imp.ip.spone; });
  return null; }
