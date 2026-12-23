/* ---- fix7d: money across the patient journey (rv4 M1–M7, B1–B5; rv2 A2 = owner R2; rv5 W2; owner R11, R12) ----
   wrapped (binding reassigned below): cleanPay0 (no), payAdd, arc6PastPay, arc6Save, arc6Sync, settleDone, refundPay, fx4Refund, fx4PaySet,
   finInvCalc, finInvSave, finInvVoid, fx4InvVoid, fx4BalCalc, fx4Bal, fx4Lists, fx4Short, finSync, surgSave, surgStop, cashClose, expAdd.
   edited by anchor: finSync (pays SELECT gets payee; cheque collect voucher goes to the payee's bank account). */
const FX7_AMT_MSG = 'فقط رقم بنویسید — بدون اعشار، منفی یا حرف (جداکننده‌ی هزارگان مجاز است).';
/* fix7d M7: an amount is digits only (Persian/Arabic digits and thousand separators accepted); '' / missing is left to the caller */
function fx7AmtErr(v, label) {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v === 'number') return Number.isInteger(v) && v >= 0 && v <= 1e13 ? '' : 'مبلغ ' + (label || '') + ' درست نیست؛ ' + FX7_AMT_MSG;
  const s = toEnD(String(v)).replace(/[\s,٬،'’‌٬]/g, '');
  if (s === '' || /^\d+$/.test(s)) return '';
  return 'مبلغ «' + tcut(String(v), 30) + '»' + (label ? ' (' + label + ')' : '') + ' درست نیست؛ ' + FX7_AMT_MSG;
}
const fx7AmtList = (L, label) => { for (const x of (Array.isArray(L) ? L : [])) { const e = x && typeof x === 'object' ? fx7AmtErr(x.amount, label) : ''; if (e) return e; } return ''; };
const FX7_CLOSED = d => 'صندوق ' + (d && d !== tehranDay() ? 'روز ' + ux2J(d) : 'امروز') + ' بسته شده است؛ ثبت دریافت یا استرداد برای این روز فقط با حسابدار ممکن است (حسابدار بعد از ثبت، صندوق را دوباره می‌بندد).';
async function fx7Closed(db, day) { try { return !!(await db.prepare('SELECT day FROM cash WHERE day=?').bind(day).first()); } catch (e) { return false; } }
async function fx7PosOk(db, pos) { return !!(await db.prepare(`SELECT id FROM fin_bank WHERE id=? AND kind='pos'`).bind(String(pos)).first()); }

const id1Chq = p => p && p.kind === 'chq' && (!String(p.no || '').trim() || !String(p.bank || '').trim()) ? 'شماره‌ی چک و بانک را بنویسید.' : '';
