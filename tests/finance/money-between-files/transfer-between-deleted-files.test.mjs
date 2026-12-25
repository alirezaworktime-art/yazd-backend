// transfer-between-deleted-files.test.mjs (server): a credit transfer («انتقال بستانکاری») whose files are deleted and restored (owner, 2026-12-24).
// 1 only the giver restored: the money is his credit again; the receiver restored later: the transfer applies again
// 2 the giver gave that money back in cash meanwhile: the receiver comes back without it
// 3 the deleted receiver had given the money back in cash: it is not the giver's a second time
// 4 a chain of three files, restored in every order: the money is always in exactly one file; an undone transfer stays undone
// 6 the receiver out of the trash after its 30 days: a later restore of the giver does not make the money a second time
// 7 the deleted receiver had only an open refund, never paid: the money is the giver's again, and once with both back
// Run: WORKER=<bundle> node transfer-between-deleted-files.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
const h = await A.start(); const M = 1e6; let bad = 0, seq = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const total = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const file = async (nm, more) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); await h.must('staff', 'payAdd', { id, pid: 'p-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: total(id) + more, by: 'م', note: '' }, sendId: uuid() }); return id };
const move = async (from, to, amount) => { const mid = 'transfer' + String(++seq).padStart(4, '0'); await h.must('staff', 'creditMove', { from, to, amount, mid, note: 'آزمون' }); return 'cm-' + mid };
const op = (o, x) => h.call('manager', 'm1Rep', { op: o, by: 'مدیر', ...x });
const del = async id => { const r = await op('ptDel', { id }); if (!r.ok) throw new Error('delete ' + JSON.stringify(r)); return r.trash };
const rest = async tid => { const r = await op('ptRest', { tid }); if (!r.ok) throw new Error('restore ' + JSON.stringify(r)); return r };
/* credit of a file over its plan */
const cr = async id => { const b = (await h.must('consultant', 'get', { id })).bal; return b.paid - b.total };
const acc = async id => { await h.must('accountant', 'finSync', {}); return -Number(h.sql(`select coalesce(sum(dr)-sum(cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b) };
const bounded = () => h.sql("select coalesce(sum(dr),0) d, coalesce(sum(cr),0) c from fin_line where live=1")[0];
const refund = async (id, amount) => { await h.must('consultant', 'fx4Refund', { id, amount, note: 'استرداد آزمون', by: 'م' }); const rid = h.sql(`select id from refunds where plan='${id}' and st='open'`)[0].id; return h.must('accountant', 'refundPay', { rid, method: 'cash', by: 'ح' }) };
try {
  { const a = await file('دهنده یک', 10 * M), b = await file('گیرنده یک', 0), g = await move(a, b, 10 * M); ok(await cr(a) === 0 && await cr(b) === 10 * M, 'start: the receiver has the 10M'); const ta = await del(a), tb = await del(b);
    let r = await rest(ta); ok(await cr(a) === 10 * M, '1 only the giver restored: the 10M is his credit again', await cr(a)); ok((r.trf || []).length === 1 && /۱۰٬۰۰۰٬۰۰۰/.test(r.trf[0]) && /بستانکاری این پرونده/.test(r.trf[0]), '  and the manager is told', r.trf);
    ok(await acc(a) === total(a) + 10 * M, '  the ledger says the same', [await acc(a), total(a)]); ok(h.sql(`select count(*) n from pay_hist where plan='${a}'`)[0].n === 1 && h.sql(`select count(*) n from events where plan='${a}' and title like '%کنار گذاشته شد%'`)[0].n === 1, '  with a line in the history');
    r = await rest(tb); ok(await cr(a) === 0 && await cr(b) === 10 * M && (r.trf || []).length === 1, '  the receiver restored later: the transfer applies again', [await cr(a), await cr(b), r.trf]); ok(await acc(a) === total(a) && await acc(b) === total(b) + 10 * M, '  in the ledger too', [await acc(a), await acc(b)]);
    r = await h.call('staff', 'creditMove', { op: 'undo', grp: g, reason: 'آزمون' }); ok(r.ok && await cr(a) === 10 * M && await cr(b) === 0, '  and it can still be undone', r);
    const t2 = await del(a), t3 = await del(b); await rest(t2); ok(await cr(a) === 10 * M, '  an undone transfer stays undone (giver)'); r = await rest(t3); ok(await cr(b) === 0 && !(r.trf || []).length, '  (receiver)', r.trf); }
  { const a = await file('دهنده دو', 10 * M), b = await file('گیرنده دو', 0); await move(a, b, 10 * M); const ta = await del(a), tb = await del(b); await rest(ta); await refund(a, 10 * M); ok(await cr(a) === 0, '2 the giver takes the 10M in cash');
    const r = await rest(tb); ok(await cr(a) === 0 && await cr(b) === 0 && (r.trf || []).length === 1, '  the receiver comes back without it', [await cr(a), await cr(b), r.trf]); }
  { const a = await file('دهنده سه', 10 * M), b = await file('گیرنده سه', 0); await move(a, b, 10 * M); await refund(b, 10 * M); const ta = await del(a), tb = await del(b); let r = await rest(ta); ok(await cr(a) === 0 && !(r.trf || []).length, '3 the receiver took the 10M in cash before the deletes: it is not given a second time', [await cr(a), r.trf]);
    await rest(tb); ok(await cr(a) === 0 && await cr(b) === 0, '  nor after the receiver is back', [await cr(a), await cr(b)]); }
  /* 4: A -> B -> C, all deleted; after every restore the files that are back hold 10M together, never more, and all of it at the end */
  for (const order of ['abc', 'acb', 'bac', 'bca', 'cab', 'cba']) { const F = { a: await file('الف ' + order, 10 * M), b: await file('ب ' + order, 0), c: await file('ج ' + order, 0) }, T = {}; await move(F.a, F.b, 10 * M); await move(F.b, F.c, 10 * M);
    for (const k of 'abc') T[k] = await del(F[k]); const S = []; const back = []; let good = true; for (const k of order) { await rest(T[k]); back.push(k); const v = []; for (const x of back) v.push(await cr(F[x])); S.push(v); if (v.reduce((p, x) => p + x, 0) !== 10 * M || v.some(x => x < 0)) good = false }
    ok(good, '4 order ' + order + ': the 10M is in exactly one file after each restore', S); }
  { const a = await file('دهنده چهار', 10 * M), b = await file('گیرنده چهار', 0); await move(a, b, 10 * M); let ta = await del(a); const tb = await del(b); await rest(ta); ta = await del(a); await rest(tb); ok(await cr(b) === 10 * M, '5 the giver deleted again: the receiver has it', await cr(b)); await rest(ta); ok(await cr(a) === 0 && await cr(b) === 10 * M, '  and still only once with both back', [await cr(a), await cr(b)]); }
  { const a = await file('دهنده پنج', 10 * M), b = await file('گیرنده پنج', 0); await move(a, b, 10 * M); await h.must('consultant', 'fx4Refund', { id: b, amount: 10 * M, note: 'استرداد آزمون', by: 'م' }); const ta = await del(a), tb = await del(b); await rest(ta); ok(await cr(a) === 10 * M, '7 only an open refund at the receiver: the 10M is the giver\'s again', await cr(a));
    await rest(tb); ok(await cr(a) === 0 && await cr(b) === 10 * M, '  the receiver back: once, with him', [await cr(a), await cr(b)]); }
  { const a = await file('دهنده شش', 10 * M), b = await file('گیرنده شش', 0), c = await file('سوم شش', 0); await move(a, b, 10 * M); await move(b, c, 10 * M); const x = await file('دهنده هفت', 10 * M), y = await file('گیرنده هفت', 0); await move(x, y, 10 * M); await refund(y, 10 * M);
    let ta = await del(a), tx = await del(x); await del(b); await del(y); await rest(ta); await rest(tx); ok(await cr(a) === 0 && await cr(c) === 10 * M && await cr(x) === 0, '6 passed on / paid out in cash: not the giver\'s', [await cr(a), await cr(c), await cr(x)]);
    await h.travel(31); await op('ptTrash', {}); ok(h.sql(`select count(*) n from m33_trash where plan in ('${b}','${y}')`)[0].n === 0, '  the receivers left the trash after 30 days'); const L = await op('ptTrash', {}); ok(!JSON.stringify(L).includes('"cm"'), '  what is kept of them is not sent to the page');
    ta = await del(a); tx = await del(x); await rest(ta); await rest(tx); ok(await cr(a) === 0 && await cr(c) === 10 * M && await cr(x) === 0, '  the givers deleted and restored again: still nothing a second time', [await cr(a), await cr(c), await cr(x)]); }
  { const s = (await h.must('accountant', 'finSync', {}), bounded()); ok(s.d === s.c, 'the ledger is balanced', s); }
} catch (e) { ok(false, 'run', e.stack) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
