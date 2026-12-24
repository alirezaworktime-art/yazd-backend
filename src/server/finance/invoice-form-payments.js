/* the payments typed on an invoice form, and a form sent again with another payment */
/* the payments typed on an invoice form, with their ids; then: the same form sent again with another payment (changed, taken out or voided meanwhile; pre = the start of this form's payment ids): the first one is already recorded, so nothing is saved and the person is told */
function collectInvoiceFormPayments(x, by, payId) {
  const L = []; (Array.isArray(x.pays) ? x.pays : []).slice(0, 20).forEach((p, i) => { const q = cleanPay(Object.assign({ part: 's' }, p, { by })); if (!q.part) q.part = 's'; if (!q.kind || !q.amount || (q.kind === 'chq' && !q.due)) return; L.push(Object.assign(q, { id: payId(i) })); });
  return L;
}
async function findResentInvoicePaymentConflict(db, L, pre, all) {
  const R = ((await db.prepare('SELECT id, kind, part, amount, due, no, bank, pos, st FROM pays WHERE substr(id,1,?)=?').bind(pre.length, pre).all()).results || []).filter(e => /^\d+$/.test(String(e.id).slice(pre.length)));
  for (const p of L) { const e = R.find(z => z.id === p.id);
    if (e && e.st === 'del') return 'دریافت ' + formatPersianNumber(Number(e.amount) || 0) + ' تومان این فرم قبلاً ثبت و بعد باطل شده است؛ دوباره ثبت نشد. صورتحساب را از فهرست باز کنید و دریافت را اضافه کنید.';
    if (e && (Number(e.amount) !== p.amount || ['kind', 'part', 'due', 'no', 'bank', 'pos'].some(k => String(e[k] || '') !== String(p[k] || '')))) return getPaymentAlreadySentMessage(e.amount);
    if (!e && all) return 'این صورتحساب قبلاً ثبت شده و دریافت ' + formatPersianNumber(p.amount) + ' تومان در آن ثبت نشد. صورتحساب را از فهرست باز کنید و دریافت را اضافه کنید.'; }
  { const e = R.find(z => z.st !== 'del' && !L.some(p => p.id === z.id)); if (e) return getPaymentAlreadySentMessage(e.amount); }
  return '';
}
