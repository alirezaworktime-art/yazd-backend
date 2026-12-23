/* ---- fix7d: money across the patient journey (rv4 M1–M7, B1–B5; rv2 A2 = owner R2; rv5 W2; owner R11, R12) ----
   wrapped (binding reassigned below): cleanPaymentFields (no), addPayment, savePastPayment, savePaperFile, syncPaperFileBalance, settleDone, refundPay, addRefund, setLinkedPaymentStatus,
   calculateInvoice, saveInvoice, voidInvoice, voidInvoiceWithPayments, calculatePatientBalance, loadPatientBalance, listDebtorsAndCreditors, getStepPaymentShortfall, syncVouchers, surgSave, surgStop, cashClose, addExpense.
   edited by anchor: syncVouchers (pays SELECT gets payee; cheque collect voucher goes to the payee's bank account). */
const INVALID_AMOUNT_ERROR = 'فقط رقم بنویسید — بدون اعشار، منفی یا حرف (جداکننده‌ی هزارگان مجاز است).';
/* fix7d M7: an amount is digits only (Persian/Arabic digits and thousand separators accepted); '' / missing is left to the caller */
function getAmountError(v, label) {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v === 'number') return Number.isInteger(v) && v >= 0 && v <= 1e13 ? '' : 'مبلغ ' + (label || '') + ' درست نیست؛ ' + INVALID_AMOUNT_ERROR;
  const s = toEnglishDigits(String(v)).replace(/[\s,٬،'’‌٬]/g, '');
  if (s === '' || /^\d+$/.test(s)) return '';
  return 'مبلغ «' + trimToLength(String(v), 30) + '»' + (label ? ' (' + label + ')' : '') + ' درست نیست؛ ' + INVALID_AMOUNT_ERROR;
}
const findAmountError = (L, label) => { for (const x of (Array.isArray(L) ? L : [])) { const e = x && typeof x === 'object' ? getAmountError(x.amount, label) : ''; if (e) return e; } return ''; };
const getClosedCashDayMessage = d => 'صندوق ' + (d && d !== tehranDay() ? 'روز ' + formatJalaliDateOrText(d) : 'امروز') + ' بسته شده است؛ ثبت دریافت یا استرداد برای این روز فقط با حسابدار ممکن است (حسابدار بعد از ثبت، صندوق را دوباره می‌بندد).';
async function isCashDayClosed(db, day) { try { return !!(await db.prepare('SELECT day FROM cash WHERE day=?').bind(day).first()); } catch (e) { return false; } }
async function hasCardReader(db, pos) { return !!(await db.prepare(`SELECT id FROM fin_bank WHERE id=? AND kind='pos'`).bind(String(pos)).first()); }

const checkChequeDetails = p => p && p.kind === 'chq' && (!String(p.no || '').trim() || !String(p.bank || '').trim()) ? 'شماره‌ی چک و بانک را بنویسید.' : '';
