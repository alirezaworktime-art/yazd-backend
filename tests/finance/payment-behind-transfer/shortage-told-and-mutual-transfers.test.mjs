// shortage-told-and-mutual-transfers.test.mjs (server): what the user was told when a cheque behind a credit transfer bounced.
// 1 the cheque is cashed again: the shortage is over, later payments carry the transfer (void, correction, bounce)
// 2 the answer covers the amount it named, not every earlier transfer; also when a second cheque bounces, and after a part of the transfers is undone
// 3 a file made whole again after a bounce: the wrong payment is voided, but neither lowered nor taken away with its invoice before the transfer is undone
// Run: WORKER=<bundle> node shortage-told-and-mutual-transfers.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
const h = await A.start(); const M = 1e6; let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const file = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const pay = async (id, amount, x = {}) => (await h.must('staff', 'payAdd', { id, pid: 'p-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '', ...x }, sendId: uuid() })).id;
const state = (pid, st, x = {}) => h.call('accountant', 'paySet', { pid, st, ...x });
const cashed = async (id, amount) => { const q = await pay(id, amount, { kind: 'chq', due: h.today(), no: String(1000000000000000 + Math.floor(Math.random() * 8e15)), bank: 'ملی', ctype: 'sayad', payee: 'نگارین' }); await h.must('accountant', 'paySet', { pid: q, st: 'ok' }); return q };
const paid = async (...L) => { const r = []; for (const id of L) r.push((await h.must('consultant', 'get', { id })).bal.paid / M); return r.join(' / ') };
const total = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const move = (from, to, amount, mid) => h.must('staff', 'creditMove', { from, to, amount, mid, note: 'آزمون' });
const undo = (mid, x = {}) => h.call('staff', 'creditMove', { op: 'undo', grp: 'cm-' + mid, reason: 'برگشت آزمون', by: 'م', ...x });
const del = pid => h.call('staff', 'paySet', { pid, st: 'del', note: 'باطل: اشتباه ثبت شد', by: 'م' });
const edit = (pid, amount) => h.call('staff', 'payEdit', { pid, reason: 'مبلغ اشتباه', pay: { kind: 'cash', part: 's', amount } });
const svc = h.sql('select id from fin_svc limit 1')[0].id;
const invoice = async (plan, amount) => (await h.must('accountant', 'finInvSave', { inv: { id: '', sendId: uuid(), day: h.today(), plan, lines: [{ svc, payee: 'py0', qty: 1, price: amount }], discC: 0, discD: 0, parts: 0, note: '', pays: [{ kind: 'cash', amount }] } })).id;
const voidInvoice = iid => h.call('accountant', 'finInvVoid', { iid, note: 'اشتباه' });
const refused = r => r.ok === false && !r.rfAck && /منتقل/.test(r.error), asked = (r, a) => r.ok === false && r.rfAck === 1 && r.error.startsWith('FX7RF|' + a + '|');
try {
  const T = total(await file('اندازه')), t = T / M; ok(T > 20 * M, 'the plan of the test costs more than 20,000,000', T);
  // ---- 1: waiting (answered), cashed again, replaced by a later payment
  for (const how of ['void', 'edit', 'bounce', 'invoice']) { const a = await file('دهنده ' + how), b = await file('گیرنده ' + how), q = await cashed(a, T + 9 * M); await move(a, b, 9 * M, 'toldagain' + how);
    let r = await state(q, 'wait'); const a1 = asked(r, 9 * M); await state(q, 'wait', { rfAck: 1 }); const low = await paid(a, b); await state(q, 'ok');
    const p = how === 'bounce' ? await cashed(a, T + 9 * M) : how === 'invoice' ? await invoice(a, T + 9 * M) : await pay(a, T + 9 * M), x = await del(q);
    r = how === 'void' ? await del(p) : how === 'edit' ? await edit(p, 5 * M) : how === 'invoice' ? await voidInvoice(p) : await state(p, 'bounce');
    ok(a1 && low === '-9 / 9' && x.ok && (how === 'bounce' ? asked(r, 9 * M) : refused(r)) && await paid(a, b) === t + ' / 9', how + ': the cheque was cashed again, so the later payment carries the 9,000,000 again', { a1, low, x, r, now: await paid(a, b) }); }
  // ---- 2a: told of 1,000,000 only
  { const a = await file('دهنده کم'), b = await file('گیرنده کم'), c = await pay(a, 8 * M), q = await cashed(a, T + M); await move(a, b, 9 * M, 'toldamount01');
    let r = await state(q, 'bounce'); const a1 = asked(r, 1 * M); await state(q, 'bounce', { rfAck: 1 }); const p = await pay(a, T + M); r = await del(c); const at = await paid(a, b);
    r = Object.assign({ first: r }, await del(p)); ok(a1 && r.first.ok && at === (t - 8) + ' / 9' && refused(r) && r.error.includes('۸٬۰۰۰٬۰۰۰') && await paid(a, b) === at, 'told of 1,000,000: the later payment is not voided, the message names the other 8,000,000', { a1, at, r, now: await paid(a, b) });
    r = await edit(p, 8 * M); ok(refused(r) && await paid(a, b) === at, 'nor lowered below the moved money', r);
    r = await edit(p, 9 * M); ok(r.ok && await paid(a, b) === '0 / 9', 'lowered to exactly the moved money it is accepted', r); }
  // ---- 2b: two cheques bounce one after the other
  { const a = await file('دهنده دوچک'), b = await file('گیرنده دوچک'), q8 = await cashed(a, 8 * M), q = await cashed(a, T + M); await move(a, b, 9 * M, 'toldamount02'); await state(q, 'bounce', { rfAck: 1 });
    const small = await pay(a, 2 * M); let r = await del(small); ok(r.ok && await paid(a) === '-1', 'a wrong entry on the short file goes', r);
    const p = await pay(a, 8 * M); r = await state(q8, 'bounce'); const a1 = asked(r, 1 * M); await state(q8, 'bounce', { rfAck: 1 }); const at = await paid(a); r = await del(p);
    ok(a1 && at === '-1' && refused(r) && r.error.includes('۸٬۰۰۰٬۰۰۰') && await paid(a) === '-1', 'the file is below zero again, but the payment from before that bounce still carries 8,000,000', { a1, at, r });
    const w = await pay(a, 3 * M); r = await del(w); ok(r.ok && await paid(a) === '-1', 'an entry after it goes', r); }
  // ---- 2c: a part of the transfers undone after the answer
  { const a = await file('دهنده نیمه'), b = await file('گیرنده نیمه'), c = await pay(a, 8 * M), q = await cashed(a, T + M); await move(a, b, 5 * M, 'toldamount03'); await move(a, b, 4 * M, 'toldamount04'); await state(q, 'bounce', { rfAck: 1 }); await undo('toldamount04');
    const at = await paid(a, b), p = await pay(a, 4 * M); let r = await del(c); r = Object.assign({ first: r }, await del(p)); ok(at === '3 / 5' && !r.first.ok && r.ok && await paid(a, b) === at, 'the shortage ended with the undo: the first payment carries the rest, a later entry goes', { at, r, now: await paid(a, b) }); }
  // ---- 3: made whole again after a bounce
  { const a = await file('دهنده کامل'), b = await file('گیرنده کامل'), q = await cashed(a, T + 9 * M); await move(a, b, 9 * M, 'toldwhole01'); await state(q, 'bounce', { rfAck: 1 }); const p = await pay(a, T + 9 * M);
    let r = await edit(p, 5 * M); ok(refused(r) && await paid(a, b) === t + ' / 9', 'the payment that made the file whole is not lowered below the moved money', r);
    r = await del(p); ok(r.ok && await paid(a, b) === '-9 / 9', 'as a wrong entry it is voided: the file is where the user was told it is', r);
    const i = await invoice(a, T + 9 * M); r = await voidInvoice(i); ok(refused(r) && await paid(a, b) === t + ' / 9' && h.sql(`select st from fin_inv where id='${i}'`)[0].st === 'ok', 'an invoice that made it whole is not voided with its receipt', r);
    await h.must('staff', 'creditMove', { op: 'undo', grp: 'cm-toldwhole01', reason: 'برگشت آزمون', by: 'م' }); r = await voidInvoice(i); ok(r.ok && await paid(a, b) === '0 / 0', 'after the transfer is undone it is', r); }
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
