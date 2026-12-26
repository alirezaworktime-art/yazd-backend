// asset-price-history.test.mjs (server): a changed purchase price of a fixed asset stays in the asset's history.
// The history row names the old and the new figure and who changed it; an edit that leaves the price as it was writes no such row.
// Run: node scripts/run-test.mjs tests/inventory/asset-price-history/asset-price-history.test.mjs
import { start, uuid } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), i3 = (op, b = {}) => h.must('inventory', 'inv3', { op, by: 'انباردار', sendId: uuid(), ...b });
const log = async id => (await i3('assetLog', { id })).rows.map(r => [r.kind, r.note, r.cost || 0, r.by]);
try {
  const a = await i3('assetSave', { a: { name: 'یونیت', cls: 's', price: 900000000 } });
  ok((await log(a.id)).length === 0, '1.0 a new asset at 900,000,000: no history yet', await log(a.id));
  await i3('assetSave', { a: { id: a.id, name: 'یونیت', cls: 's', price: 900000000, loc: 'اتاق دو' } });
  ok((await log(a.id)).length === 0, '1.1 an edit that leaves the price: no price row', await log(a.id));
  await i3('assetSave', { a: { id: a.id, name: 'یونیت', cls: 's', price: 90000000, st: 'sold' } }); const L = await log(a.id), p = L.find(r => /قیمت خرید/.test(r[1] || ''));
  ok(p && /900,000,000/.test(p[1]) && /(^|[^0-9,])90,000,000/.test(p[1]) && p[2] === 0 && p[3] === 'انباردار', '1.2 the price changed to 90,000,000: the history names 900,000,000 and 90,000,000 and who changed it', L);
  ok(L.some(r => r[0] === 'status') && L.length === 2, '1.3 the change of status is in the history as before', L);
  const row = (await i3('assets')).rows.find(r => r.id === a.id); ok(row.price === 90000000 && (row.repairCost || 0) === 0, '1.4 the asset holds the new price, repair cost untouched', row);
} catch (e) { console.log('FAIL exception', e.stack); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
