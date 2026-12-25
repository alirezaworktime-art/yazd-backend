// lab ledger: a discount typed on the row of a part. The part loses its teeth, so the row costs nothing and the answer says the discount is out; when the teeth are put back the
// discount is there again. A discount written in between counts. Invented names only.
import { ok, finish, as, L5, M5, account, send, rows, workType, orderInParts, inFigures } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), A = await account('مرکز الف', [{ w: w1, p: 1000000 }]), UP = ['UR5', 'UR4'], LOW = ['LL3', 'LL4'], ALL = UP.concat(LOW), sum = l => rows(l).reduce((s, x) => s + x.total, 0), low = l => rows(l).find(x => x.part === 'p2');
  const edit = (who, lid, teeth) => as(who, 'lab5', { op: 'edit', lid, x: { teeth } }), make = async disc => { const l = await orderInParts(A, 'جای دیگر', w1, [UP, LOW]); await send(l); await M5('invSet', { id: low(l).id, lines: low(l).L, disc, note: '' }); return l; };
  for (const who of ['sup', 'recep']) { const l = await make(300000); let r = await edit(who, l, UP); ok(sum(l) === 2000000 && low(l).total === 0 && inFigures(r.warn).includes('300000') && /تخفیف/.test(r.warn), who + ': the lower teeth taken off: 2,000,000, and the discount is named', [r, sum(l)]);
    r = await edit(who, l, ALL); ok(sum(l) === 3700000 && low(l).disc === 300000 && !r.warn, who + ': the teeth put back: 3,700,000, with the discount of 300,000', [r, sum(l)]);
    r = await edit(who, l, ALL.concat('LL5')); ok(sum(l) === 4700000 && low(l).disc === 300000, who + ': one more tooth: 4,700,000', sum(l)); }
  // the row's sheet is saved while the part is empty, as the page does it: the loaded lines and discount, with a note, or with nothing changed
  for (const [name, note, teeth, disc, want] of [['a note', 'یادداشت', UP, 300000, 3700000], ['nothing changed', '', UP, 300000, 3700000], ['a note, one lower tooth left', 'یادداشت', UP.concat('LL3'), 1500000, 2500000]]) {
    const l = await make(disc), id = low(l).id; await edit('sup', l, teeth); const at = sum(l), g = (await M5('invGet', { id })).inv; await M5('invSet', { id, lines: g.lines, disc: g.disc, note }); ok(sum(l) === at, 'sheet saved with ' + name + ': no amount changes', sum(l));
    const r = await edit('sup', l, ALL); ok(sum(l) === want && !r.warn, 'sheet saved with ' + name + ', then the teeth put back: ' + want + ', with the typed discount', [r, sum(l), low(l).L]); }
  { const l = await make(1500000), id = low(l).id; await edit('sup', l, UP.concat('LL3')); await M5('invSet', { id, lines: low(l).L.map(x => Object.assign({}, x, { p: 900000 })), disc: 1000000, note: '' }); await edit('sup', l, ALL); ok(low(l).total === 300000, 'the unit price written in the sheet meanwhile: 2 x 900,000 - 1,500,000', low(l)); }
  let l = await make(1500000), r = await edit('sup', l, UP.concat('LL3')); ok(low(l).total === 0 && low(l).disc === 1000000 && /تخفیف/.test(r.warn || ''), 'a discount of 1,500,000 on a part that has 1,000,000 left: the row is 0, and the answer says so', [r, low(l).total]);
  await edit('sup', l, ALL); ok(low(l).total === 500000, 'the tooth put back: 2,000,000 - 1,500,000', low(l).total);
  l = await make(1500000); await edit('sup', l, UP.concat('LL3')); await M5('invSet', { id: low(l).id, lines: low(l).L, disc: 100000, note: '' }); await edit('sup', l, ALL); ok(low(l).total === 1900000, 'another discount written in between: that one counts', low(l).total);
  l = await make(300000); await edit('sup', l, UP); await edit('sup', l, ALL); await L5('inv', { lid: l, force: 1 }); ok(sum(l) === 4000000, 'priced again from the list: without the discount, as before', sum(l));
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
