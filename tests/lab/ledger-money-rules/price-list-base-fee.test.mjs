// lab ledger: the base fee «پایه» of a price list (amount = units × unit price + base) stays when the supervisor changes the units or the unit price in the
// ledger, and when the invoice sheet of the row is saved. A save of the sheet that changes no line's money writes no amount: a debit typed in the ledger
// stays. A row without a base fee, a changed line, an added line and a changed discount count as before. Invented names only.
import { ok, finish, as, M5, account, order, rows, workType } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), w2 = await workType('کار دو');
  const A = await account('مرکز الف', [{ w: w1, p: 1000000, b: 200000 }, { w: w2, p: 1000000 }]);
  const T3 = ['UR5', 'UR4', 'UR3'], row = async wt => { const lid = await order(A, 'مرکز الف', T3, wt); await M5('inv', { lid }); return lid; }, one = lid => rows(lid)[0];
  const sheet = async id => (await as('sup', 'lab5', { op: 'invGet', id })).inv, save = (i, lines, extra = {}) => as('sup', 'lab5', Object.assign({ op: 'invSet', id: i.id, lines: lines || i.lines, disc: i.disc || 0, note: i.note || '' }, extra));

  // the ledger: units and unit price
  let lid = await row(w1), i = one(lid); ok(i.total === 3200000 && i.L[0].b === 200000, 'setup: 3 teeth = 3 x 1,000,000 + base 200,000 = 3,200,000', [i.total, i.L]);
  let r = await as('sup', 'lab5', { op: 'mset', id: i.id, q: 2 }); i = one(lid); ok(r.ok && r.total === 2200000 && i.total === 2200000 && i.L[0].amt === 2200000, 'units set to 2 in the ledger: 2 x 1,000,000 + 200,000 = 2,200,000', [r, i.total, i.L]);
  r = await as('sup', 'lab5', { op: 'mset', id: i.id, q: 3 }); i = one(lid); ok(i.total === 3200000, 'back to 3 units: 3,200,000 again', i.total);
  r = await as('sup', 'lab5', { op: 'mset', id: i.id, p: 1500000 }); i = one(lid); ok(i.total === 4700000 && i.L[0].b === 200000, 'unit price set to 1,500,000: 3 x 1,500,000 + 200,000 = 4,700,000', [i.total, i.L]);
  r = await as('sup', 'lab5', { op: 'mset', id: i.id, p: 1500000, q: 3, mat: 100000, dpct: 0 }); i = one(lid); ok(i.total === 4800000 && i.sum === 4800000, 'a material cost of 100,000 on top: 4,800,000', [i.total, i.sum]);
  // the invoice sheet: a save with only a note
  lid = await row(w1); i = await sheet(one(lid).id); r = await save(i, null, { note: 'یادداشت آزمون' }); i = one(lid);
  ok(r.ok && i.total === 3200000 && i.sum === 3200000 && i.L[0].b === 200000 && i.L[0].amt === 3200000 && i.note === 'یادداشت آزمون', 'invoice sheet saved with only a note: 3,200,000 and the base fee stay', [i.total, i.L, i.note]);
  // the invoice sheet: units of the line changed, a line added, the first line removed
  i = await sheet(i.id); r = await save(i, [Object.assign({}, i.lines[0], { q: 2 })]); i = one(lid); ok(i.total === 2200000 && i.L[0].b === 200000, 'sheet: units of the line set to 2 = 2,200,000', [i.total, i.L]);
  i = await sheet(i.id); r = await save(i, i.lines.concat([{ t: 'اضافه', q: 1, u: 'item', p: 300000 }])); i = one(lid); ok(i.total === 2500000 && i.L.length === 2 && i.L[1].b === 0 && i.L[1].amt === 300000, 'sheet: a line of 300,000 added = 2,500,000; the new line has no base', [i.total, i.L]);
  i = await sheet(i.id); r = await save(i, [i.lines[0], Object.assign({}, i.lines[1], { b: 200000 })]); i = one(lid); ok(i.total === 2500000 && i.L[1].b === 0, 'sheet: the base of the row counts once, a second line cannot claim it', [i.total, i.L]);
  i = await sheet(i.id); r = await save(i, [i.lines[1]]); i = one(lid); ok(i.total === 300000 && i.L.length === 1, 'sheet: the priced line removed = 300,000', [i.total, i.L]);
  i = await sheet(i.id); r = await save(i, [Object.assign({}, i.lines[0], { b: 777 })]); i = one(lid); ok(i.total === 300000 && i.L[0].b === 0, 'a base the row does not have is ignored', [i.total, i.L]);
  // a debit typed in the ledger stays when the sheet is saved with only a note; a changed discount is taken from it
  lid = await row(w1); await as('sup', 'lab5', { op: 'mset', id: one(lid).id, sum: 2500000, dpct: 0 }); i = one(lid); ok(i.total === 2500000 && i.L[0].amt === 3200000, 'setup: debit typed to 2,500,000 over lines of 3,200,000', [i.total, i.L]);
  i = await sheet(i.id); r = await save(i, null, { note: 'فقط یادداشت' }); i = one(lid); ok(i.total === 2500000 && i.sum === 2500000 && i.note === 'فقط یادداشت', 'sheet saved with only a note: the typed debit 2,500,000 stays', [i.total, i.sum]);
  i = await sheet(i.id); r = await save(i, null, { disc: 100000 }); i = one(lid); ok(i.sum === 2500000 && i.disc === 100000 && i.total === 2400000, 'sheet: only the discount changed: 2,500,000 - 100,000', [i.sum, i.disc, i.total]);
  i = await sheet(i.id); r = await save(i, [Object.assign({}, i.lines[0], { q: 1 })]); i = one(lid); ok(i.sum === 1200000 && i.total === 1100000, 'sheet: the units changed: counted from the lines again, 1 x 1,000,000 + 200,000 - 100,000', [i.sum, i.total]);
  // a row without a base fee: as before
  lid = await row(w2); i = one(lid); ok(i.total === 3000000, 'setup: no base fee = 3,000,000', i.total);
  await as('sup', 'lab5', { op: 'mset', id: i.id, q: 2 }); ok(one(lid).total === 2000000, 'no base fee: 2 units = 2,000,000', one(lid).total);
  i = await sheet(i.id); r = await save(i, [{ t: 'رزین', q: 2, p: 900000 }]); i = one(lid); ok(r.ok && i.total === 1800000 && i.L[0].amt === 1800000 && i.L[0].b === 0, 'sheet: a plain line typed by the supervisor = 2 x 900,000', [i.total, i.L]);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
