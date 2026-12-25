/* the day a payment counts as received: a cleared cheque on the day it was cleared, every other cheque on its due day, cash and card on their own day */
/* owner, 2026-12-24: every receipts and profit report uses this day. The clearing day is the one of the ledger (getChequeStatusDay: pays.cday, and for a cheque cleared
   before that column existed the day of its last change), so the reports and the vouchers agree. */
const setReceiptDays = rows => { rows.forEach(p => { p.rday = p.kind !== 'chq' ? tehranDay(p.at) : p.st === 'ok' ? getChequeStatusDay(p) || p.due : p.due; }); return rows; };
/* the payments (without deleted rows and credit transfers) whose receipt day is in from … to; each row has it in rday */
async function loadPaymentsByReceiptDay(db, from, to) {
  await initPaymentHistory(db);
  const { results } = await db.prepare(`SELECT p.* FROM pays p WHERE p.st<>'del' AND ((p.kind NOT IN ('chq','tr') AND p.at>=? AND p.at<?) OR (p.kind='chq' AND ((p.st<>'ok' AND p.due>=? AND p.due<=?) OR (p.st='ok' AND (COALESCE(p.cday,'')='' OR (p.cday>=? AND p.cday<=?)))))) ORDER BY p.at`)
    .bind(getTehranDayStartIso(from), getTehranDayStartIso(addDays(1, to)), from, to, from, to).all();
  return setReceiptDays(results).filter(p => p.kind !== 'chq' || (p.rday >= from && p.rday <= to));
}
