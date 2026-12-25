// earlier-cheque-bounced.test.mjs (server): a paper file that says «حساب تسویه است» or gives a remaining debt, with a cheque of an earlier date still in
// hand. The statement counted that cheque; when it bounces the patient owes it again (it is not silently forgiven), and when it is cashed after all the debt
// is gone again. Voiding such a cheque asks first, because the debt goes with it; the same cheque recorded again is owed once. A cheque that bounced before
// this rule's first day keeps the balance the file was given then. Run: node scripts/run-test.mjs <this file>
import { open, M } from './setup.mjs';
const { h, ok, day, paper, bal, payAdd, cheque, end, fail } = await open();
/* a statement as the earlier version stored it: without the day of the statement */
const asStoredBefore = f => h.sql(`update plans set data=json_remove(data,'$.arc.sd','$.arc.sb','$.arc.sx') where id='${f.id}'`);
try {
  // ---- before the rule's first day (the day after the first run): a bounced earlier cheque of a settled file stays out, as it always was
  const O = await paper('نمونه پیش از قاعده', 10 * M, [[5 * M, -30]], { settled: true }); asStoredBefore(O);
  let r = await payAdd(O.id, 3 * M, cheque(3 * M, -10, 1)); const co = r; ok(r.ok, 'first day: an earlier cheque of 3,000,000 recorded on a settled file', r);
  await h.must('accountant', 'paySet', { pid: r.id, st: 'bounce' }); let b = await bal(O.id); ok(b.rest === 0 && b.listDebt === 0, 'bounced on the first day (before the rule): the balance stays as it was given then', b);
  const S = await paper('نمونه تسویه', 10 * M, [[5 * M, -30]], { settled: true }), R = await paper('نمونه مانده‌دار', 10 * M, [[5 * M, -30]], { rem: '1000000' }), P = await paper('نمونه بی‌علامت', 10 * M, [[5 * M, -30]]), L = await paper('نمونه چک بعدی', 10 * M, [[5 * M, -30]], { settled: true });
  const N = await paper('نمونه تسویه‌ی تازه', 10 * M, [[5 * M, -30]], { settled: true }); asStoredBefore(S); asStoredBefore(R); /* S, R: stated by the earlier version; N: stated now */
  await h.travel(3);
  await payAdd(O.id, 1 * M); b = await bal(O.id); ok(b.listDebt === 0 && b.credit === 1 * M, 'and a later payment on that file does not bring the old bounced cheque back as a debt (credit 1,000,000 as before)', b);
  // ---- the cheque of an earlier date, recorded in the payments tab, then bounced
  const cs = await payAdd(S.id, 3 * M, cheque(3 * M, -10, 2)), cr = await payAdd(R.id, 3 * M, cheque(3 * M, -10, 3)), cp = await payAdd(P.id, 3 * M, cheque(3 * M, -10, 4));
  ok(cs.ok && cr.ok && cp.ok, 'an earlier cheque of 3,000,000 recorded on each file', [cs, cr, cp]);
  b = await bal(S.id); ok(b.rest === 0 && b.credit === 0 && b.wait === 3 * M, 'settled file, cheque in hand: owes nothing', b);
  b = await bal(R.id); ok(b.rest === 1 * M, 'remaining-debt file, cheque in hand: owes the stated 1,000,000', b);
  await h.must('accountant', 'paySet', { pid: cs.id, st: 'bounce' }); await h.must('accountant', 'paySet', { pid: cr.id, st: 'bounce' }); await h.must('accountant', 'paySet', { pid: cp.id, st: 'bounce' });
  b = await bal(S.id); ok(b.rest === 3 * M && b.listDebt === 3 * M, 'settled file: the bounced cheque of 3,000,000 is owed', b);
  b = await bal(R.id); ok(b.rest === 4 * M && b.listDebt === 4 * M, 'remaining-debt file: 1,000,000 stated + 3,000,000 bounced = 4,000,000 owed', b);
  b = await bal(P.id); ok(b.rest === 5 * M, 'file that states nothing: 5,000,000 as before', b);
  ok(h.sql(`select amount, st from pays where id='${cs.id}'`)[0].amount === 3 * M, 'the cheque row itself is not changed');
  const cn = await payAdd(N.id, 3 * M, cheque(3 * M, -10, 6)); await h.must('accountant', 'paySet', { pid: cn.id, st: 'bounce' });
  b = await bal(N.id); ok(b.rest === 3 * M && b.listDebt === 3 * M, 'a file stated now: the same, 3,000,000 owed', b);
  // ---- presented again and cashed: the debt is gone again; a payment for the bounced cheque pays it
  await h.must('accountant', 'paySet', { pid: cs.id, st: 'wait' }); b = await bal(S.id); ok(b.rest === 0 && b.credit === 0, 'settled file: the cheque is in hand again, nothing owed', b);
  await h.must('accountant', 'paySet', { pid: cs.id, st: 'ok' }); b = await bal(S.id); ok(b.rest === 0 && b.credit === 0 && b.paid === 8 * M, 'cashed: settled, no credit', b);
  r = await payAdd(R.id, 3 * M); b = await bal(R.id); ok(r.ok && b.rest === 1 * M && b.credit === 0, 'remaining-debt file: 3,000,000 cash for the bounced cheque leaves the stated 1,000,000', b);
  // ---- a bounced cheque recorded by mistake is voided: the person is asked first (the debt of the bounce goes with it), then the row counts as never recorded
  const VOID = { st: 'del', note: 'ثبت اشتباه', by: 'حسابدار' }, SURE = { ...VOID, owedAck: 1 }, asked = r => r.ok === false && /^CHQOWED\|3000000\|/.test(r.error || '');
  r = await h.call('accountant', 'paySet', { pid: cn.id, ...VOID }); b = await bal(N.id); ok(asked(r) && b.rest === 3 * M && b.listDebt === 3 * M, 'voiding the bounced cheque asks first and names the 3,000,000; nothing changes yet', [r, b]);
  r = await h.call('accountant', 'paySet', { pid: cn.id, ...SURE }); b = await bal(N.id); ok(r.ok && b.rest === 0 && b.credit === 0 && b.listDebt === 0, 'voided after the question: as if it had never been recorded, the settled file owes nothing', [r, b]);
  const cn2 = await payAdd(N.id, 3 * M, cheque(3 * M, -10, 8)); b = await bal(N.id); ok(cn2.ok && b.rest === 0 && b.credit === 0 && b.total === 8 * M, 'the same cheque recorded again, in hand: counted once, owes nothing, total not above the cost', [cn2, b]);
  await h.must('accountant', 'paySet', { pid: cn2.id, st: 'bounce' }); b = await bal(N.id); ok(b.rest === 3 * M && b.listDebt === 3 * M, 'and bounced: the one cheque of 3,000,000 is owed once', b);
  /* the page's own question (confirmPaymentBackingRefund of the page this bundle serves): «no» changes nothing, «yes» voids */
  const html = await (await fetch(h.url)).text(), a = html.indexOf('async function confirmPaymentBackingRefund('), z = html.indexOf('return await next(action,Object.assign(', a), src = html.slice(a, html.indexOf('\n', z)), said = [];
  const press = async (pid, yes) => { try { return await new Function('confirmDialog', src + '; return confirmPaymentBackingRefund')(async (t, go, danger, title) => { said.push([title, t]); return yes })('paySet', { pid, ...VOID }, {}, async (x, q) => { const j = await h.call('accountant', x, q); if (!j.ok) throw new Error(j.error); return j }) } catch (e) { return { ok: false, error: e.message } } };
  r = await press(cn2.id, false); b = await bal(N.id); ok(!r.ok && !/CHQOWED/.test(r.error) && b.rest === 3 * M && said.length === 1 && /بدهی بیمار/.test(said[0][0]) && said[0][1].includes('از بدهی بیمار کم می‌شود') && !said[0][1].includes('|'), 'page: the question is asked in words; «no» leaves the debt', [r, said, b]);
  r = await press(cn2.id, true); b = await bal(N.id); ok(r.ok && b.rest === 0, 'page: «yes» voids the cheque', [r, b]);
  const W = await paper('نمونه مانده‌دار دوم', 10 * M, [[5 * M, -30]], { rem: '1000000' }), cw = await payAdd(W.id, 3 * M, cheque(3 * M, -10, 9)); await h.must('accountant', 'paySet', { pid: cw.id, st: 'bounce' });
  await h.must('accountant', 'paySet', { pid: cw.id, ...SURE }); const cw2 = await payAdd(W.id, 3 * M, cheque(3 * M, -10, 9)); b = await bal(W.id); ok(cw2.ok && b.rest === 1 * M, 'remaining-debt file, voided and recorded again: the stated 1,000,000', [cw2, b]);
  await h.must('accountant', 'paySet', { pid: cw2.id, st: 'bounce' }); b = await bal(W.id); ok(b.rest === 4 * M, 'and bounced: 4,000,000, not 7,000,000', b);
  r = await h.call('accountant', 'paySet', { pid: cp.id, ...VOID }); b = await bal(P.id); ok(r.ok && b.rest === 5 * M, 'a file that states nothing: no question, the balance stays', [r, b]);
  r = await h.call('accountant', 'paySet', { pid: co.id, ...VOID }); b = await bal(O.id); ok(r.ok && b.listDebt === 0 && b.credit === 1 * M, 'the cheque that bounced before the rule is owed by nobody: no question, the balance stays as it was given then', [r, b]);
  const V = await paper('نمونه ثبت اشتباه', 10 * M, [[5 * M, -30]], { settled: true }), cv = await payAdd(V.id, 3 * M, cheque(3 * M, -10, 7));
  r = await h.call('accountant', 'paySet', { pid: cv.id, ...VOID }); b = await bal(V.id); ok(r.ok && b.rest === 0 && b.credit === 0, 'a cheque voided while still in hand (a record made by mistake): the settled file owes nothing, as before', [r, b]);
  // ---- a cheque dated after the day the file was entered is a payment on the site: a credit while in hand, nothing after the bounce (as before)
  const cl = await payAdd(L.id, 3 * M, cheque(3 * M, -1, 5)); await h.must('accountant', 'paySet', { pid: cl.id, st: 'bounce' });
  b = await bal(L.id); ok(b.rest === 0 && b.credit === 0, 'a later cheque of a settled file that bounced: nothing owed, no credit', b);
} catch (e) { fail(e) }
end();
