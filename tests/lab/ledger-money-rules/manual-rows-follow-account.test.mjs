// lab ledger: when an order is moved to another account, its open manual rows (extra work, return cost) go with it, so the first account owes nothing more
// for an order that is no longer its own; the amounts of those rows do not change. A manual row that is already in an issued invoice stays there (with a
// warning), and a manual row that was written to a third account is not touched. Invented names only.
import { h, uuid, ok, finish, as, L5, M5, account, order, send, rows, owed, workType } from '../../harness/lab-ledger-setup.mjs';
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
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
