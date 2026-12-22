// orders-kits-asset-numbers.test.mjs (server): a purchase order with one item on two lines stays open until both are in; «مانده» of the order report is per
// item (an excess of one item does not hide another that is missing); a kit comes back against what was handed out, not against its definition of today;
// the automatic asset number skips numbers typed by hand.
// Run: node scripts/run-test.mjs tests/inventory/orders-kits-asset-numbers/orders-kits-asset-numbers.test.mjs
import { start } from '../../harness/audit/A.mjs';
let bad = 0; const J = x => JSON.stringify(x).slice(0, 600);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start();
try {
  const I = (a, b) => h.must('inventory', a, Object.assign({ by: 'انبار' }, b)), i3 = (op, b) => I('inv3', Object.assign({ op }, b));
  const sup = (await I('invSup', { s: { name: 'تأمین الف' } })).id, A = (await i3('genNew', { name: 'گاز' })).id, B = (await i3('genNew', { name: 'دستکش' })).id;
  const po = async lines => (await I('invPo', { op: 'new', po: { sup, lines } })).id, recv = (id, lines) => h.call('inventory', 'invRecv', { r: { po: id, day: h.today(), lines }, by: 'انبار' });
  const get = async id => { const g = await I('invPo', { op: 'get', id }); return g.po.st + ' ' + g.lines.map(l => l.got).join(',') };
  const rep = async (kind, id) => (await h.must('manager', 'invReport', { kind, from: h.today(), to: h.today() })).rows.filter(r => (kind === 'po' ? r.id : r.po) === id);

  /* the same item on two lines */
  { const p = await po([{ item: A, n: 5, price: 100 }, { item: A, n: 5, price: 100 }]); let r = await recv(p, [{ item: A, n: 5, price: 100 }]);
    ok(r.ok && await get(p) === 'partial 5,0', 'half of the order came: partial, second line still waits', await get(p));
    ok(J((await rep('po3', p)).map(x => [x.qty, x.got, x.st.join()])) === J([[5, 5, 'ok'], [5, 0, 'short']]), 'order check: the second line is short', await rep('po3', p));
    ok((await rep('po', p))[0].left === 5, 'order list: 5 left', await rep('po', p));
    r = await recv(p, [{ item: A, n: 7, price: 100 }]); ok(r.ok && await get(p) === 'received 5,7', 'the second delivery is recorded and closes the order; the excess shows on the last line', [r, await get(p)]);
    ok(J((await rep('po3', p)).map(x => [x.dq, x.st.join()])) === J([[0, 'ok'], [2, 'over']]), 'order check: 2 too many, once', await rep('po3', p)); }
  /* excess of one item, another still missing */
  { const p = await po([{ item: A, n: 10 }, { item: B, n: 10 }]); await recv(p, [{ item: A, n: 15 }, { item: B, n: 5 }]); const x = (await rep('po', p))[0];
    ok(x.st === 'partial' && x.left === 5 && x.ord === 20 && x.got === 20, 'left = the 5 missing units', x); }
  /* a kit changed while it is out */
  { const parts = [{ name: 'دریل', n: 3 }, { name: 'دسته', n: 1 }], id = (await i3('kitSave', { k: { name: 'کیت', parts } })).id;
    let o = await i3('kitOut', { kit: id, asst: 'دستیار' }); await i3('kitSave', { k: { id, name: 'کیت', parts: [{ name: 'دسته', n: 1 }, { name: 'پیچ', n: 2 }] } });
    let r = await i3('kitIn', { id: o.id, chk: { 'دسته': 1 } }); ok(J(r.missing) === J({ 'دریل': 3 }), 'the 3 drills handed out are missing; the screw added later is not', r);
    ok(J((await i3('kits')).miss[0].missing) === J({ 'دریل': 3 }), 'the missing list names them');
    o = await i3('kitOut', { kit: id, asst: 'دستیار', chk: { 'دسته': 1, 'پیچ': 1 } }); r = await i3('kitIn', { id: o.id, chk: { 'دسته': 1, 'پیچ': 1 } }); ok(r.lost === 0, 'a part that was short at hand-out is not charged at return', r);
    o = await i3('kitOut', { kit: id, asst: 'دستیار' }); r = await i3('kitIn', { id: o.id }); ok(r.lost === 0, 'a return without a checklist is a full return', r); }
  /* asset numbers */
  { const n = async a => { const r = await h.call('inventory', 'inv3', { op: 'assetSave', a: Object.assign({ name: 'یونیت' }, a), by: 'انبار' }); return r.no || r.error };
    const L = [await n({}), await n({ no: 'ت-0002' }), await n({ no: 'ت-0003' }), await n({}), await n({}), await n({ no: 'ت-0002' }), await n({ cls: 'g' })];
    ok(J(L) === J(['ت-0001', 'ت-0002', 'ت-0003', 'ت-0004', 'ت-0005', 'این شماره اموال قبلاً ثبت شده.', 'ع-0001']), 'the automatic number is the next free one; a typed duplicate is still refused', L); }
} catch (e) { bad++; console.log('FAIL ' + (e.stack || e)) } finally { h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
