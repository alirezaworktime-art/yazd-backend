/* a plan sent by an older page with an entry the present page reads another way: a percent with a decimal part is refused at the final confirmation */
/* An older page left open across a release (or a confirmation kept in its send queue) would record an amount the present page does not get from the same
   plan. A refusal records nothing, and no stored plan is counted again here. The page looks for the exact text (plan/stale-plan-draft.js). */
const MISREAD_PERCENT_ERROR = 'این صفحه قدیمی است و درصد اعشاری این طرح را اشتباه می‌خواند؛ صفحه را تازه کنید و طرح را دوباره باز و ثبت کنید.';
/* the two percents of the payment terms that may have a decimal part: «تخفیف کلی» in percent (pay.gdv with pay.gdm 'p') and the cash percent of option 3
   (pay.c3 with pay.opt 3, not in «نقد کامل»). Page and server read digits and one dot and drop every other separator, so «۲/۵» is 25. The present page writes
   «2.5» itself and refuses any other text at its confirm button (finance/money-amount-checks.js, the same pattern); an older page sends what was typed. */
const isPlainPercentText = v => { const s = toEnglishDigits(String(v == null ? '' : v)).trim(); return s === '' || /^\d+(\.\d+)?\s*[%٪]?$/.test(s); };
const isFullCashMode = p => p.mode === 'cash' || (p.mode !== 'inst' && String(p.cs) === '100' && String(p.cp) === '100'); /* the page's getPaymentMode */
function misreadPercentGuard(req) { const d = req && req.record && req.record.data, p = d && typeof d === 'object' && d.pay && typeof d.pay === 'object' ? d.pay : null; if (!p) return null;
  const bad = (p.gdm === 'p' && !isPlainPercentText(p.gdv)) || (String(p.opt) === '3' && !isFullCashMode(p) && !isPlainPercentText(p.c3));
  return bad ? { ok: false, error: MISREAD_PERCENT_ERROR } : null; }
