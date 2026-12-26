// lab ledger: when an order is moved to another account, its open manual rows (extra work, return cost) go with it, so the first account owes nothing more
// for an order that is no longer its own; the amounts of those rows do not change. A manual row that is already in an issued invoice stays there (with a
// warning), and a manual row that was written to a third account is not touched. The rows go whatever account they are on:
// also when the order had no account of its own and was billed to the account found by its name, when its account was first taken away, and when its own row is still
// in (or came back from) an invoice of an earlier account. A row that stays on another account is named with that account. Invented names only.
import { h, uuid, ok, finish, as, L5, M5, account, order, send, rows, owed, workType, proc } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک');
  const A = await account('مرکز الف', [{ w: w1, p: 1000000, b: 200000 }]), B = await account('مرکز ب', [{ w: w1, p: 2000000 }]), C = await account('مرکز ج');
  const T3 = ['UR5', 'UR4', 'UR3'], where = lid => rows(lid).map(x => [x.kind || 'order', x.acct === A ? 'A' : x.acct === B ? 'B' : x.acct === C ? 'C' : '?', x.total]);
  const withExtras = async () => { const lid = await order(A, 'مرکز الف', T3, w1); await M5('inv', { lid }); await M5('madd', { lid, p: 400000, q: 1, note: 'اضافه کار', sendId: uuid() });
    const s = await send(lid); if (s.ok === false) throw new Error('send ' + s.error); const r = await L5('ret', { lid, cost: 500000, payer: 'acct', note: 'شکست', sendId: uuid() }); if (r.ok === false) throw new Error('ret ' + r.error); return lid; };

  // moved by the supervisor: every open row of the order is on the new account
  let lid = await withExtras(); ok(owed(A) === 3200000 + 400000 + 500000 && owed(B) === 0, 'setup: account A owes 4,100,000 for the order', [owed(A), where(lid)]);
  let r = await as('sup', 'lab5', { op: 'edit', lid, x: { acct: B } }), W = where(lid);
  ok(r.ok === true && W.length === 3 && W.every(x => x[1] === 'B'), 'after the move every money row of the order is on account B', W);
  ok(owed(A) === 0, 'account A owes nothing more for the moved order', owed(A));
  ok(W.filter(x => x[0] === 'manual').map(x => x[2]).sort().join() === '400000,500000', 'the manual row and the return cost keep their amounts (400,000 and 500,000)', W);
  ok(/۲ ردیف دستی/.test(r.warn || '') && (r.warn || '').includes('۹۰۰٬۰۰۰') && /طرف حساب تازه/.test(r.warn || ''), 'the answer says that 2 manual rows (900,000) moved', r.warn);
  const mrj = JSON.parse(h.sql(`select data from labs where id='${lid}'`)[0].data).mrj; r = await as('sup', 'lab5', { op: 'retUndo', lid });
  ok(r.ok === true && rows(lid).filter(x => x.id === mrj.inv).length === 0 && owed(B) === W.reduce((s, x) => s + x[2], 0) - 500000, 'undoing the return still removes its cost row, now on account B', [r, where(lid)]);
  // moved by lab reception: the same
  lid = await withExtras(); r = await as('recep', 'lab5', { op: 'edit', lid, x: { acct: B } }); W = where(lid);
  ok(r.ok === true && W.every(x => x[1] === 'B') && owed(A) === 0, 'moved by lab reception: the manual rows go with the order too', W);
  // a manual row in an issued invoice stays; a manual row of a third account is not touched
  lid = await withExtras(); await M5('madd', { lid, acct: C, p: 150000, q: 1, note: 'سهم مرکز دیگر', sendId: uuid() });
  const extra = rows(lid).find(x => x.kind === 'manual' && x.total === 400000); await M5('facMake', { acct: A, ids: [extra.id], disc: 0, title: 'فاکتور آزمون', sendId: uuid() });
  r = await as('sup', 'lab5', { op: 'edit', lid, x: { acct: B } }); W = where(lid);
  ok(W.some(x => x[0] === 'manual' && x[1] === 'A' && x[2] === 400000) && !!rows(lid).find(x => x.id === extra.id).fac, 'the manual row in the issued invoice of account A stays there', W);
  ok(W.some(x => x[0] === 'manual' && x[1] === 'B' && x[2] === 500000) && W.some(x => x[0] === 'order' && x[1] === 'B'), 'the open return cost and the order row are on account B', W);
  ok(W.some(x => x[0] === 'manual' && x[1] === 'C' && x[2] === 150000), 'the manual row written to a third account is not touched', W);
  ok(/فاکتور صادرشده‌ی طرف حساب قبلی/.test(r.warn || '') && (r.warn || '').includes('۴۰۰٬۰۰۰') && (r.warn || '').includes('۵۰۰٬۰۰۰'), 'the answer names what stayed (400,000) and what moved (500,000)', r.warn);
  // the account of the order is taken away: the order is then billed to the account found by its doctor's name, and the manual rows go there with the order's row
  const D = (await M5('acctSave', { x: { name: 'مرکز د', kind: 'clinic', plist: h.sql(`select plist from lab_acct where id='${B}'`)[0].plist } })).id;
  lid = await order(A, 'مرکز الف', T3, w1); await M5('inv', { lid }); await M5('madd', { lid, p: 400000, q: 1, note: 'اضافه کار', sendId: uuid() }); await as('sup', 'lab5', { op: 'edit', lid, x: { doc: 'مرکز د' } });
  r = await as('sup', 'lab5', { op: 'edit', lid, x: { acct: '' } }); W = rows(lid).map(x => [x.kind || 'order', x.acct === D ? 'D' : x.acct === A ? 'A' : '?', x.total]);
  ok(r.ok === true && W.length === 2 && W.every(x => x[1] === 'D') && /۱ ردیف دستی/.test(r.warn || ''), 'account taken away: the order row and its manual row are both on the account found for the order', [r.warn, W]);
  // an edit that does not change the account moves nothing
  lid = await withExtras(); r = await as('sup', 'lab5', { op: 'edit', lid, x: { note: 'یادداشت آزمون' } }); ok(r.ok === true && !r.warn && where(lid).every(x => x[1] === 'A'), 'an edit without an account change moves nothing', [r, where(lid)]);
  // an order without an account of its own, billed to the account found by the name of its centre; then the supervisor gives it an account
  const name = { [A]: 'A', [B]: 'B', [C]: 'C', [D]: 'D' }, at = lid => rows(lid).map(x => [x.kind || 'order', name[x.acct] || '?', x.total]);
  lid = await order(undefined, 'مرکز نو', T3, w1); await M5('list', {});
  const N = await account('مرکز نو', [{ w: w1, p: 1000000, b: 200000 }]); name[N] = 'N'; await M5('inv', { lid }); await M5('madd', { lid, acct: N, p: 400000, q: 1, note: 'اضافه کار', sendId: uuid() });
  ok(!JSON.parse(h.sql(`select data from labs where id='${lid}'`)[0].data).acct && owed(N) === 3600000 && at(lid).every(x => x[1] === 'N'), 'setup: no account stored in the order; its row (3,200,000) and manual row (400,000) are on the account found by name', at(lid));
  let b0 = owed(B); r = await as('sup', 'lab5', { op: 'edit', lid, x: { acct: B } }); W = at(lid);
  ok(r.ok === true && W.length === 2 && W.every(x => x[1] === 'B') && owed(N) === 0 && owed(B) - b0 === 6400000, 'order billed to the account found by name, then given account B: both rows are on B and the first account owes nothing', [W, owed(N), owed(B) - b0]);
  ok(/۱ ردیف دستی/.test(r.warn || '') && (r.warn || '').includes('۴۰۰٬۰۰۰') && r.priced === 1, 'the answer says that the manual row (400,000) moved, and that the order row was priced', r);
  // the account is taken away and nothing is found for the order (its doctor's name is the name of no account): the rows stay; when an account is set afterwards, both go there
  const unnamed = lid => as('sup', 'lab5', { op: 'edit', lid, x: { doc: 'پزشک آزمون' } }), stored = lid => JSON.parse(h.sql(`select data from labs where id='${lid}'`)[0].data);
  const a0 = owed(A); lid = await order(A, 'جای دیگر', T3, w1); await unnamed(lid); await M5('inv', { lid }); await M5('madd', { lid, p: 400000, q: 1, note: 'اضافه کار', sendId: uuid() });
  r = await as('sup', 'lab5', { op: 'edit', lid, x: { acct: '' } }); ok(r.ok === true && !stored(lid).acct && stored(lid).doc === 'پزشک آزمون' && at(lid).every(x => x[1] === 'A') && owed(A) - a0 === 3600000, 'account taken away and none found: both rows stay on account A', [r, at(lid)]);
  b0 = owed(B); r = await as('sup', 'lab5', { op: 'edit', lid, x: { acct: B } }); W = at(lid);
  ok(r.ok === true && W.every(x => x[1] === 'B') && owed(A) === a0 && owed(B) - b0 === 6400000 && /۱ ردیف دستی/.test(r.warn || ''), 'then set to account B: both rows are on B and account A owes nothing more for the order', [r.warn, W, owed(A) - a0]);
  // the account is taken away and the doctor's account is found, then account B is set: nothing stays on the doctor's account
  lid = await order(A, 'جای دیگر', T3, w1); await M5('inv', { lid }); await M5('madd', { lid, p: 400000, q: 1, note: 'اضافه کار', sendId: uuid() }); await as('sup', 'lab5', { op: 'edit', lid, x: { doc: 'مرکز د' } });
  const d0 = owed(D); await as('sup', 'lab5', { op: 'edit', lid, x: { acct: '' } }); ok(at(lid).every(x => x[1] === 'D'), 'setup: after the account is taken away both rows are on the doctor\'s account', at(lid));
  r = await as('sup', 'lab5', { op: 'edit', lid, x: { acct: B } }); W = at(lid);
  ok(r.ok === true && W.every(x => x[1] === 'B') && owed(D) === d0 && owed(A) === a0 && /۱ ردیف دستی/.test(r.warn || ''), 'then set to account B: both rows are on B, nothing stays on the doctor\'s account', [r.warn, W, owed(D) - d0]);
  // no account stored and the name the account is found by changes: the next edit that prices the order row moves it, and the manual row goes with it
  const plistA = h.sql(`select plist from lab_acct where id='${A}'`)[0].plist; let N2 = '';
  const order2 = async centre => { const o = await order(undefined, centre, T3, w1); await M5('list', {}); N2 = (await M5('acctSave', { x: { name: centre, kind: 'clinic', plist: plistA } })).id; name[N2] = 'N';
    await M5('inv', { lid: o }); await M5('madd', { lid: o, acct: N2, p: 400000, q: 1, note: 'اضافه کار', sendId: uuid() });
    await M5('madd', { lid: o, acct: C, p: 150000, q: 1, note: 'سهم مرکز دیگر', sendId: uuid() }); await as('sup', 'lab5', { op: 'edit', lid: o, x: { doc: 'مرکز د' } }); return o; };
  lid = await order2('مرکز سه'); ok(at(lid).filter(x => x[1] === 'N').length === 2 && owed(N2) === 3600000, 'setup: a change of the doctor\'s name alone prices nothing, the rows are still on the first account', at(lid));
  r = await as('recep', 'lab5', { op: 'edit', lid, x: { teeth: T3.concat(['UR2']), pon: [] } }); W = at(lid);
  ok(r.ok === true && W.some(x => x[0] === 'order' && x[1] === 'D' && x[2] === 4200000) && W.some(x => x[0] === 'manual' && x[1] === 'D' && x[2] === 400000) && owed(N2) === 0, 'a tooth added after the name changed: the order row (4,200,000) and the manual row (400,000) are on the account now found', [W, owed(N2)]);
  ok(/۱ ردیف دستی/.test(r.warn || '') && r.priced === 1 && W.some(x => x[1] === 'C' && x[2] === 150000), 'the answer says the manual row moved; the row of a third account is not touched', [r, W]);
  // the same through «محاسبه‌ی دوباره از لیست قیمت»
  lid = await order2('مرکز چهار'); r = await as('sup', 'lab5', { op: 'inv', lid, force: 1 }); W = at(lid);
  ok(r.ok === true && W.filter(x => x[1] === 'D').length === 2 && W.some(x => x[1] === 'C') && owed(N2) === 0 && /۱ ردیف دستی/.test(r.warn || ''), 'priced again from the list after the name changed: the order row and the manual row are on the account now found, and the answer says so', [r, W]);
  // the same for an order without an open row of its own: only a manual row, a return cost at an account without a price list, a row in an issued invoice
  const extraRow = lid => M5('madd', { lid, p: 400000, q: 1, note: 'اضافه کار', sendId: uuid() }), setAcct = (lid, acct, who = 'sup') => as(who, 'lab5', { op: 'edit', lid, x: { acct } }), manual = lid => at(lid).filter(x => x[0] === 'manual').map(x => x[1] + ' ' + x[2]).join();
  lid = await order(A, 'جای دیگر', T3, w1); await unnamed(lid); await extraRow(lid); await setAcct(lid, ''); r = await setAcct(lid, B);
  ok(r.ok === true && manual(lid) === 'B 400000' && owed(A) === a0 && /۱ ردیف دستی/.test(r.warn || ''), 'only a manual row, account taken away, then B: the manual row is on B', [r.warn, at(lid)]);
  lid = await order(C, 'جای دیگر', T3, w1); await unnamed(lid); await send(lid); r = await L5('ret', { lid, cost: 500000, payer: 'acct', note: 'شکست', sendId: uuid() }); for (const x of rows(lid)) if (!x.kind) await M5('invSet', { id: x.id, void: 1 });
  ok(r.ok === true && manual(lid) === 'C 500000', 'setup: a return cost on account C', at(lid)); await setAcct(lid, ''); r = await setAcct(lid, B);
  ok(r.ok === true && manual(lid) === 'B 500000' && /۱ ردیف دستی/.test(r.warn || ''), 'only a return cost, account taken away, then B: the return cost is on B', [r.warn, at(lid)]);
  // the order's row is in an issued invoice of the first account: the manual rows follow the order from account to account, also after the row is returned or the invoice is cancelled
  const invoiced = async () => { const o = await order(A, 'جای دیگر', T3, w1); await unnamed(o); await M5('inv', { lid: o }); await extraRow(o); const own = rows(o).find(x => !x.kind); return { o, own, f: await M5('facMake', { acct: A, ids: [own.id], disc: 0, title: 'فاکتور آزمون', sendId: uuid() }) }; };
  let I = await invoiced(); await setAcct(I.o, B); ok(manual(I.o) === 'B 400000', 'the row of the order stays in the invoice of A, the manual row goes to B', at(I.o)); await setAcct(I.o, ''); const E = await account('مرکز ه', [{ w: w1, p: 1500000 }]); name[E] = 'E'; r = await setAcct(I.o, E);
  ok(r.ok === true && manual(I.o) === 'E 400000' && /۱ ردیف دستی/.test(r.warn || ''), 'then the account taken away and another one set: the manual row is on the last account', [r.warn, at(I.o)]);
  I = await invoiced(); await setAcct(I.o, B); await M5('facUnrow', { id: I.f.id, row: I.own.id }); r = await setAcct(I.o, E);
  ok(r.ok === true && at(I.o).length === 2 && at(I.o).every(x => x[1] === 'E') && /۱ ردیف دستی/.test(r.warn || ''), 'the row is returned from the invoice and the account changes again: both rows are on the last account', [r.warn, at(I.o)]);
  I = await invoiced(); await setAcct(I.o, B); await M5('facDel', { id: I.f.id }); r = await setAcct(I.o, E, 'recep');
  ok(r.ok === true && at(I.o).length === 2 && at(I.o).every(x => x[1] === 'E') && at(I.o).some(x => x[0] === 'order' && x[2] === 3200000), 'the invoice is cancelled and lab reception changes the account: both rows are on the last account, the order row with its amount (3,200,000)', [r.warn, at(I.o)]);
  // an order in two parts, the row of one part returned from an invoice of A
  lid = (await h.must('lab', 'lab4New', { name: 'سفارش آزمون', clinic: 'جای دیگر', acct: A, lid: uuid(), order: { for: 'tryin', teeth: ['UR5', 'UR4', 'LR4', 'LR5'], note: '' } })).id;
  await h.must('lab', 'labStart', { lid, parts: [{ p: 'U', label: 'بالا', teeth: ['UR5', 'UR4'], wt: w1, proc }, { p: 'L', label: 'پایین', teeth: ['LR4', 'LR5'], wt: w1, proc }] }); await M5('inv', { lid }); await extraRow(lid);
  const one = rows(lid).find(x => x.part), fp = await M5('facMake', { acct: A, ids: [one.id], disc: 0, title: 'فاکتور آزمون', sendId: uuid() }); await setAcct(lid, B); await M5('facUnrow', { id: fp.id, row: one.id }); r = await setAcct(lid, E);
  ok(r.ok === true && at(lid).length === 3 && at(lid).every(x => x[1] === 'E'), 'an order in two parts: both part rows and the manual row are on the last account', [r.warn, at(lid)]);
  // whatever stays on another account is named with its account
  lid = await order(A, 'جای دیگر', T3, w1); await M5('inv', { lid }); await M5('madd', { lid, acct: C, p: 150000, q: 1, note: 'سهم مرکز دیگر', sendId: uuid() }); r = await setAcct(lid, B);
  ok(r.ok === true && manual(lid) === 'C 150000' && (r.warn || '').includes('«مرکز ج»') && (r.warn || '').includes('۱۵۰٬۰۰۰') && r.priced === 1, 'a manual row of a third account stays, and the answer names it with its account', [r.warn, at(lid)]);
  // a manual row written to account B while the order is on A does not follow the order, not even when the order was on B for a while; the order's own manual row does
  lid = await order(A, 'جای دیگر', T3, w1); await M5('inv', { lid }); await extraRow(lid); await M5('madd', { lid, acct: B, p: 150000, q: 1, note: 'سهم مرکز دیگر', sendId: uuid() }); await setAcct(lid, B); ok(manual(lid) === 'B 400000,B 150000', 'the order goes to B: both manual rows are on B', at(lid));
  r = await setAcct(lid, A); ok(r.ok === true && manual(lid) === 'A 400000,B 150000' && (r.warn || '').includes('۴۰۰٬۰۰۰) هم به طرف حساب تازه رفت') && (r.warn || '').includes('۱۵۰٬۰۰۰) روی حساب «مرکز ب» است و همان‌جا ماند'), 'and back to A: only the order\'s own manual row comes back, the other one stays on B and is named', [r.warn, at(lid)]);
  // rows written before this rule (nothing is known of the account they were meant for): one on the account the order leaves goes along, one on a third account stays
  lid = await order(A, 'جای دیگر', T3, w1); await M5('inv', { lid }); await extraRow(lid); await M5('madd', { lid, acct: C, p: 150000, q: 1, note: 'سهم مرکز دیگر', sendId: uuid() });
  if (h.sql("select name from pragma_table_info('lab_inv') where name='apart'").length) h.sql(`update lab_inv set apart=null where lab='${lid}'`); await setAcct(lid, B);
  ok(manual(lid) === 'B 400000,C 150000', 'earlier rows: the one on account A goes to B, the one on the third account stays', at(lid));
  // moved to an account without a price: the row keeps its amount (owner, 2026-12-24) and the manual row goes along
  lid = await order(A, 'جای دیگر', T3, w1); await M5('inv', { lid }); await extraRow(lid); r = await setAcct(lid, C);
  ok(r.ok === true && JSON.stringify(at(lid)) === JSON.stringify([['order', 'C', 3200000], ['manual', 'C', 400000]]) && /قیمت ندارد/.test(r.warn || '') && /۱ ردیف دستی/.test(r.warn || '') && !r.priced, 'moved to an account without a price: 3,200,000 and 400,000 are on it, with both messages', [r, at(lid)]);
  // an order row that is made for the first time, or left as it is, moves nothing
  lid = await order(A, 'جای دیگر', T3, w1); await M5('madd', { lid, acct: C, p: 150000, q: 1, note: 'سهم مرکز دیگر', sendId: uuid() }); r = await M5('inv', { lid }); const r2 = await M5('inv', { lid });
  ok(!r.warn && !r2.warn && at(lid).some(x => x[0] === 'manual' && x[1] === 'C') && at(lid).some(x => x[0] === 'order' && x[1] === 'A'), 'the first pricing of an order, and a second request for it, move no manual row', [r, r2, at(lid)]);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
