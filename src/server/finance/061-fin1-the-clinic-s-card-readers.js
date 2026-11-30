/* ---- fin1: the clinic's card readers / accounts, card-to-card destination, cheque kind and payee ---- */
const FIN1_ACC = ['پاد', 'K70', 'K797', 'نگارین', 'ربی طب', 'مائده سادات', 'حسین علویکیا'];
const FIN1_OLD = ['مریم بیرجندی', 'سادات الحسینی'];
const FIN1_PAYEE = ['مجتبی سادات‌الحسینی', 'مریم بیرجندی', 'ربابه کاظمی', 'سید مجتبی علویکیا'];
const FIN1_CT = { sayad: 'چک صیادی', digi: 'چک دیجیتال' };
/* layers: fin1 (seed once) + q10 (account rename migration q10Mig — runs also when the seed was already done; its error is only logged) */
async function fin1Seed(db) {
  if (!(await kvGet(db, 'fin1Seed'))) {
    for (const n of FIN1_ACC) { const ex = await db.prepare(`SELECT id FROM fin_bank WHERE kind='pos' AND name=?`).bind(n).first(); if (!ex) await finCatSave(db, { t: 'bank', x: { name: n, kind: 'pos' } }); }
    for (const n of FIN1_OLD) await db.prepare(`UPDATE fin_bank SET active=0 WHERE kind='pos' AND name=?`).bind(n).run();
    await kvSet(db, 'fin1Seed', nowIso()).run();
  }
  try { await q10Mig(db); } catch (e) { console.error('q10 mig', e && e.message); }
}
function fin1Pay(p, r) {
  p = p || {}; const parts = [];
  if (r.kind === 'card' && !r.pos) { const a = FIN1_ACC.includes(p.acct) ? p.acct : ''; if (a) { r.bank = a; parts.push('کارت‌به‌کارت به حساب ' + a); } }
  if (r.kind === 'chq') { if (FIN1_CT[p.ctype]) parts.push(FIN1_CT[p.ctype]); if (FIN1_PAYEE.includes(p.payee)) parts.push('در وجه ' + p.payee); }
  if (parts.length) r.note = tcut(parts.concat(r.note ? [r.note] : []).join(' · '), 300);
  return r;
}
STAFF_ACTIONS.payAdd = 1; STAFF_ACTIONS.paySet = 1; /* fin1: reception receives the patient's money */

