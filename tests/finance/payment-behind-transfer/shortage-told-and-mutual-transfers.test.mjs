// shortage-told-and-mutual-transfers.test.mjs (server + the page's undo in node): what the user was told when a cheque behind a credit transfer bounced.
// 1 the cheque is cashed again: the shortage is over, later payments carry the transfer (void, correction, bounce)
// 1b the shortage ends (or becomes less) by another cheque that was there before, and that one bounces later: the same
// 2 the answer covers the amount it named, not every earlier transfer; also when a second cheque bounces, and after a part of the transfers is undone
// 3 a file made whole again after a bounce: the wrong payment is voided, but neither lowered nor taken away with its invoice before the transfer is undone
// 4 two files (and three in a ring) that gave credit to each other: their transfers go back together, after a question; a chain is still undone from its end
// Run: WORKER=<bundle> node shortage-told-and-mutual-transfers.test.mjs
import vm from 'node:vm';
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
  // ---- 1b: another cheque from before the bounce ends the shortage, a later payment hides its bounce
  for (const [how, c0, left] of [['void', T + 9 * M, 9], ['bounce', T + 9 * M, 9], ['part', 5 * M, 5]]) { const a = await file('دهنده چک دیگر ' + how), b = await file('گیرنده چک دیگر ' + how), q = await cashed(a, T + 9 * M); await move(a, b, 9 * M, 'toldother' + how);
    const c = await pay(a, c0, { kind: 'chq', due: h.today(), no: '1000000000000' + (how.length + 100), bank: 'ملی', ctype: 'sayad', payee: 'نگارین' });
    let r = await state(q, 'bounce'); const a1 = asked(r, 9 * M); await state(q, 'bounce', { rfAck: 1 }); await state(c, 'ok'); const mid = await paid(a, b);
    const p = how === 'bounce' ? await cashed(a, T + 9 * M) : await pay(a, T + 9 * M), x = await state(c, 'bounce'), at = await paid(a, b); r = how === 'bounce' ? await state(p, 'bounce') : await del(p);
    const word = left === 9 ? '۹٬۰۰۰٬۰۰۰' : '۵٬۰۰۰٬۰۰۰';
    ok(a1 && mid === (c0 / M - 9) + ' / 9' && x.ok && at === t + ' / 9' && (how === 'bounce' ? asked(r, left * M) : refused(r) && r.error.includes(word)) && await paid(a, b) === at, how + ': what another cheque had made good (' + left + ',000,000) is not answered any more: the later payment carries it', { a1, mid, x, at, r, now: await paid(a, b) }); }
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
  // ---- 4a: two files
  const page = (await (await fetch(h.url)).text()).replace(/\r/g, '');
  { const a = await file('حلقه الف'), c = await file('حلقه پ'), pa = await pay(a, T), p1 = await pay(c, T + 4 * M), p2 = await pay(c, 5 * M); await move(c, a, 9 * M, 'ringmove0001'); await move(a, c, 5 * M, 'ringmove0002'); await del(pa); await del(p1);
    const at = await paid(a, c); let r = await del(p2); ok(at === '4 / 1' && refused(r), 'the last payment carries the 4,000,000 the other file holds', { at, r });
    r = await undo('ringmove0001'); const q = await undo('ringmove0002'), T0 = h.sql("select st from pays where grp like 'cm-ringmove000%'");
    ok([r, q].every(x => x.ok === false && x.error.startsWith('TRRING|2|') && x.error.includes('۹٬۰۰۰٬۰۰۰') && x.error.includes('۵٬۰۰۰٬۰۰۰')) && T0.length === 4 && T0.every(x => x.st === 'ok'), 'neither transfer goes back alone: the answer names both and asks; nothing changes', { r, q });
    // the page: the question, «no», «yes»
    const i = page.indexOf('async function undoCreditTransfer('), end = page.indexOf('send({ ring: 1 }) : null } }', i), asks = []; let yes = false;
    if (i < 0 || end < 0) ok(false, 'the page asks before the transfers go back together');
    else { const ctx = vm.createContext({ uuid, getCurrentUserLabel: () => 'م', confirmDialog: async m => { asks.push(m); return yes }, api: async (act, p) => { const x = await h.call('staff', act, JSON.parse(JSON.stringify(p))); if (!x.ok) throw new Error(x.error); return x } });
      vm.runInContext(page.slice(i, end + 'send({ ring: 1 }) : null } }'.length), ctx); const go = () => vm.runInContext("undoCreditTransfer('cm-ringmove0001', 'برگشت آزمون')", ctx);
      const no = await go(), still = await paid(a, c); yes = true; r = await go();
      ok(no === null && still === '4 / 1' && asks.length === 2 && !/TRRING|\|/.test(asks[0]) && r.ok && r.together === 2 && await paid(a, c) === '0 / 5', 'the page asks first; «no» changes nothing, «yes» undoes both', { no, still, asks, r, now: await paid(a, c) }); }
    const H = h.sql("select h.pid from pay_hist h join pays p on p.id=h.pid where h.act='del' and p.grp like 'cm-ringmove000%'"); r = await del(p2); ok(H.length === 4 && r.ok && await paid(a, c) === '0 / 0', 'all four rows have their history, and the payment is voided: both files at zero', { H, r }); }
  // ---- 4b: three files; 4c: a chain
  { const F = [await file('سه الف'), await file('سه ب'), await file('سه پ')], P = []; for (const f of F) P.push(await pay(f, T + 6 * M)); for (const k of [0, 1, 2]) await move(F[k], F[(k + 1) % 3], 6 * M, 'ringthree00' + k); for (const p of P) await del(p); const at = await paid(...F);
    let r = await undo('ringthree001'); ok(at === '0 / 0 / 0' && r.ok === false && r.error.startsWith('TRRING|3|'), 'three files in a ring: asked with all three', { at, r }); r = await undo('ringthree001', { ring: 1 }); ok(r.ok && r.together === 3 && await paid(...F) === '0 / 0 / 0' && h.sql("select st from pays where grp like 'cm-ringthree%' and st='ok'").length === 0, 'and they go back together', r); }
  { const F = [await file('زنجیر الف'), await file('زنجیر ب'), await file('زنجیر پ')]; await pay(F[0], T + 9 * M); const p = await pay(F[1], T); await move(F[0], F[1], 9 * M, 'chainmove001'); await move(F[1], F[2], 9 * M, 'chainmove002'); await del(p);
    let r = await undo('chainmove001', { ring: 1 }); ok(refused(r) && !/TRRING/.test(r.error) && await paid(...F) === t + ' / 0 / 9', 'a chain: the end first, never together', r); r = await undo('chainmove002'); const r2 = await undo('chainmove001'); ok(r.ok && r2.ok && await paid(...F) === (t + 9) + ' / 0 / 0', 'from its end both are undone one by one', { r, r2 }); }
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
