// store-actions-in-change-log.test.mjs (server): the manager's change log names what the storekeeper did with consigned goods, loans and assets.
// A consigned receipt and a settlement are listed with their operation, count, price and supplier, an asset with its number, price and status;
// reading a list writes no row.
// Run: node scripts/run-test.mjs tests/history/store-actions-in-change-log/store-actions-in-change-log.test.mjs
import { start, uuid } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), inv = (a, b) => h.must('inventory', a, { by: 'انبار', ...b }), i3 = (op, b = {}) => inv('inv3', { op, sendId: uuid(), ...b });
const last = () => { const r = h.sql(`select action, info from audit where action='inv3' order by n desc limit 1`)[0]; return r ? JSON.parse(r.info || '{}') : null }, rows = () => h.sql(`select count(*) n from audit where action='inv3'`)[0].n;
try {
  const A = (await inv('invSup', { s: { name: 'شرکت الف' } })).id;
  const id = (await inv('invMove', { type: 'in', spec: { kind: 'fix', b: 'IZL', sys: 'S', d: '4', l: '10' }, n: 1, sendId: uuid() })).id; await inv('invMove', { type: 'adj', item: id, n: 0, sendId: uuid() });
  await i3('cin', { item: id, sup: A, n: 5, price: 9000000 }); let x = last();
  ok(x && x.op === 'cin' && Number(x.n) === 5 && Number(x.price) === 9000000 && x.sup === A, '1.1 a consigned receipt: operation, five units, 9,000,000 and the supplier', x);
  await inv('invMove', { type: 'out', item: id, n: 2, sendId: uuid() }); await i3('cset', { item: id, n: 2, price: 9000000 }); x = last();
  ok(x && x.op === 'cset' && Number(x.n) === 2 && Number(x.price) === 9000000, '1.2 a settlement: operation, two units, 9,000,000', x);
  const n0 = rows(); await i3('consign'); await i3('assets'); ok(rows() === n0, '1.3 reading the lists writes no row', [n0, rows()]);
  const a = await i3('assetSave', { a: { name: 'یونیت', cls: 's', price: 900000000 } }); x = last();
  ok(x && x.op === 'assetSave' && x.asset && x.asset.no === a.no && x.asset.price === 900000000, '2.1 a new asset: its number and 900,000,000', x);
  await i3('assetSave', { a: { id: a.id, no: a.no, name: 'یونیت', cls: 's', price: 90000000, st: 'sold' } }); x = last();
  ok(x && x.op === 'assetSave' && x.asset && x.asset.no === a.no && x.asset.price === 90000000 && x.asset.st === 'sold', '2.2 the asset saved at 90,000,000 as sold: number, 90,000,000 and the status', x);
} catch (e) { console.log('FAIL exception', e.stack); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
