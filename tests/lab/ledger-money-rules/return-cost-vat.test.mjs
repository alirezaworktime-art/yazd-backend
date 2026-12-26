// lab ledger: with the lab's value-added tax on, the cost of a returned order that is billed to the account carries the tax like the order's own row and
// like a manual row; with the tax off nothing is added; a row recorded before the tax was turned on keeps its amount. Invented names only.
import { ok, finish, as, L5, M5, account, order, send, rows, uuid, workType, h } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), A = await account('مرکز الف', [{ w: w1, p: 1000000 }]);
  const returned = async cost => { const lid = await order(A, 'مرکز الف', ['UR5'], w1); await M5('inv', { lid }); const s = await send(lid); if (s.ok === false) throw new Error('send ' + s.error);
    const r = await as('sup', 'lab5', { op: 'ret', lid, cost, payer: 'acct', note: 'شکست', sendId: uuid() }); if (r.ok === false) throw new Error('ret ' + r.error); return { lid, r }; };
  const cost = lid => { const id = JSON.parse(h.sql(`select data from labs where id='${lid}'`)[0].data).mrj.inv; return rows(lid).find(x => x.id === id); };

  // tax off: the cost as typed
  let a = await returned(1000000), c = cost(a.lid); ok(c.sum === 1000000 && c.vat === 0 && c.total === 1000000, 'tax off: the return cost is 1,000,000', [c.sum, c.vat, c.total]);
  const before = a.lid;
  // tax 9%: order row, manual row and return cost all carry it
  await M5('setSave', { x: { vat: 9 } });
  a = await returned(1000000); const R = rows(a.lid), o = R.find(x => !x.kind); c = cost(a.lid);
  ok(o.vat === 90000 && o.total === 1090000, 'tax 9%: the order row is 1,000,000 + 90,000', [o.sum, o.vat, o.total]);
  ok(c.sum === 1000000 && c.vat === 90000 && c.total === 1090000, 'tax 9%: the return cost is 1,000,000 + 90,000 = 1,090,000', [c.sum, c.vat, c.total]);
  ok(a.r.mrj && a.r.mrj.cost === 1000000, 'the return itself still records the cost 1,000,000', a.r.mrj);
  await M5('madd', { lid: a.lid, p: 1000000, q: 1, note: 'اضافه کار', sendId: uuid() }); const m = rows(a.lid).find(x => x.kind === 'manual' && x.id !== c.id);
  ok(m.vat === c.vat && m.total === c.total, 'the same as a manual row of 1,000,000', [m.vat, m.total, c.vat, c.total]);
  a = await returned(333333); c = cost(a.lid); ok(c.vat === 30000 && c.total === 363333, 'tax 9% of 333,333 is rounded to 30,000', [c.sum, c.vat, c.total]);
  c = cost(before); ok(c.vat === 0 && c.total === 1000000, 'a return cost recorded before the tax keeps its amount', [c.vat, c.total]);
  // a return paid by the lab or free makes no row
  let lid = await order(A, 'مرکز الف', ['UR5'], w1); await M5('inv', { lid }); await send(lid); await as('sup', 'lab5', { op: 'ret', lid, cost: 500000, payer: 'lab', sendId: uuid() });
  ok(rows(lid).filter(x => x.kind === 'manual').length === 0, 'a return paid by the lab makes no row', rows(lid).length);
  await M5('setSave', { x: { vat: 0 } });
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
