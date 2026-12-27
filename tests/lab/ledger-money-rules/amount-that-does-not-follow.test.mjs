// lab ledger: after an edit of an order the open row follows the teeth, the work type and the account as before; when the amount does not simply follow, the answer says what happened and the
// amount from and to, and the page does not say «مبلغ از نو حساب شد» (no `priced`). An account without a price, a row written for the whole work, units typed by hand, a part without teeth,
// an order without an account. A unit price by tooth is not multiplied by jaws, nor the other way round: the row takes the price of the list. Invented names only.
import { ok, finish, as, L5, M5, account, order, send, rows, workType, orderInParts, inFigures } from '../../harness/lab-ledger-setup.mjs';
try {
  const crown = await workType('کار دندانی'), denture = await workType('کار فکی'), other = await workType('کار بی‌قیمت'), veneer = await workType('کار دندانی دوم'), T10 = ['UR5', 'UR4', 'UR3', 'UR2', 'UR1', 'UL1', 'UL2', 'UL3', 'UL4', 'UL5'], T3 = T10.slice(0, 3), T4 = T10.slice(0, 4), T5 = T10.slice(0, 5);
  const A = await account('مرکز الف', [{ w: crown, p: 1000000 }, { w: denture, p: 4000000, u: 'jaw' }]), B = await account('مرکز ب', [{ w: crown, p: 2000000 }, { w: veneer, p: 2500000 }]), C = await account('مرکز ج');
  const edit = (who, lid, x) => as(who, 'lab5', { op: 'edit', lid, x }), sum = l => rows(l).reduce((s, x) => s + x.total, 0), made = async (teeth, wt = crown, acct = A) => { const l = await order(acct, 'جای دیگر', teeth, wt); await M5('inv', { lid: l }); return l; };
  const type = (l, x) => M5('mset', Object.assign({ id: rows(l)[0].id }, x)), told = (r, ...a) => !r.priced && a.every(v => inFigures(r.warn).includes(String(v))), silent = r => r.ok && !r.warn && r.priced === 1, see = (l, r) => [r.warn, r.priced, rows(l).map(x => [x.total, x.L])];

  // plain edits: nothing to say
  let l = await made(T3), r = await edit('recep', l, { teeth: T4 }); ok(sum(l) === 4000000 && silent(r), 'a 4th tooth: 4,000,000, nothing to say', see(l, r));
  r = await edit('recep', l, { pon: ['UR4'] }); ok(sum(l) === 4000000 && silent(r), 'a pontic: the same', see(l, r));
  r = await edit('sup', l, { acct: B }); ok(sum(l) === 8000000 && silent(r), 'another account by the supervisor: 4 x 2,000,000', see(l, r));
  await type(l, { p: 1800000 }); r = await edit('recep', l, { teeth: T3 }); ok(sum(l) === 5400000 && silent(r), 'an agreed unit price: 3 x 1,800,000', see(l, r));

  // an account without a price: the row typed by hand does not follow the teeth, and the answer says so
  for (const x of [{ q: 1, p: 3000000 }, { q: 3, p: 1000000 }]) { l = await made(T3, crown, C); await type(l, x); for (const who of ['recep', 'sup']) { r = await edit(who, l, { teeth: rows(l) && who === 'recep' ? T4 : T5 }); ok(sum(l) === 3000000 && told(r, 'مبلغ ردیف (3000000) عوض نشد'), 'typed ' + x.q + ' x ' + x.p + ' without a list, ' + who + ' adds a tooth: 3,000,000 stays, and it is said', see(l, r)); } }
  l = await made([], crown, C); await type(l, { q: 3, p: 1000000 }); r = await edit('recep', l, { teeth: T3 }); ok(sum(l) === 3000000 && r.ok && !r.warn, 'typed 3 x 1,000,000 without a list and teeth, then the 3 teeth: nothing to say', see(l, r));
  l = await made(T3); r = await edit('recep', l, { wtid: other }); ok(sum(l) === 3000000 && told(r, 'قیمت ندارد', '(3000000) عوض نشد'), 'reception sets a work type without a price: 3,000,000 stays, and it is said', see(l, r));
  l = await made(T3); r = await edit('sup', l, { wtid: other }); ok(told(r, 'قیمت ندارد', 'از 3000000 به ' + sum(l) + ' رسید'), 'the supervisor sets a work type without a price: the answer names the amount before and after', see(l, r));
  // teeth added while there was no price, then an account with a price
  l = await made(T3); await edit('recep', l, { acct: C }); await edit('recep', l, { teeth: T4 }); r = await edit('recep', l, { acct: A }); ok(sum(l) === 3000000 && told(r, 'ردیف 3 واحد دارد و کار الان 4 واحد است'), 'reception puts the account back: 3,000,000 stays, the answer names 3 and 4 units', see(l, r));
  l = await made(T3); await edit('sup', l, { acct: C }); await edit('sup', l, { teeth: T4 }); r = await edit('sup', l, { acct: A }); ok(sum(l) === 4000000 && told(r, 'از 3000000 به 4000000 رسید'), 'the supervisor puts it back: 4 teeth of the list = 4,000,000', see(l, r));

  // units typed by hand: the row is counted from the teeth again, as before, and the answer says it
  l = await made(T3); await type(l, { q: 1, p: 2800000 }); r = await edit('recep', l, { teeth: T4 }); ok(told(r, 'تعداد ردیف از 1 به 4 رسید', 'مبلغ از 2800000 به ' + sum(l) + ' رسید'), 'one amount for 3 teeth, then a 4th tooth: the answer names the units and both amounts', see(l, r));
  l = await made(T3); await type(l, { q: 1, p: 2800000 }); { const g = (await L5('invGet', { lid: l })).inv; await M5('invSet', { id: g.id, lines: g.lines.concat([{ t: 'اتچمنت', q: 2, u: 'item', p: 300000 }]), disc: 0, note: '' }); } r = await edit('recep', l, { teeth: T4 }); ok(told(r, 'تعداد ردیف از 1 به 2 رسید', 'از 3400000 به ' + sum(l)), 'the same with a second line in the sheet', see(l, r));
  l = await made([]); await type(l, { q: 1, p: 2800000 }); r = await edit('recep', l, { teeth: T3 }); ok(told(r, 'تعداد ردیف از 1 به 3 رسید', 'از 2800000 به ' + sum(l)), 'an order without teeth, one amount typed, then its 3 teeth: said', see(l, r));
  // units typed first and the teeth put right afterwards: the amount is already right and stays
  for (const [from, q, to] of [[T3, 4, T4], [T4, 3, T3], [[], 3, T3]]) { l = await made(from); await type(l, { q }); r = await edit('recep', l, { teeth: to }); ok(sum(l) === q * 1000000 && silent(r), from.length + ' teeth, ' + q + ' units typed, then ' + to.length + ' teeth registered: ' + q * 1000000, see(l, r)); }
  l = await made(T3, denture); await type(l, { q: 2 }); r = await edit('recep', l, { teeth: T3.concat('LL3') }); ok(sum(l) === 8000000 && silent(r), 'by jaw: 2 units typed, then a tooth of the other jaw: 8,000,000', see(l, r));

  // another unit: reception changes the work type (the unit price of the row was kept: 4,000,000 a jaw x 10 teeth)
  l = await made(T10, denture); r = await edit('recep', l, { wtid: crown }); ok(sum(l) === 10000000 && told(r, 'از 4000000 به 10000000 رسید'), 'a denture of 10 teeth becomes crowns: 10 x 1,000,000, not 10 x 4,000,000', see(l, r));
  r = await edit('recep', l, { teeth: T10.slice(0, 9) }); ok(sum(l) === 9000000 && silent(r), 'and then it follows the teeth', see(l, r));
  l = await made(T3); r = await edit('recep', l, { wtid: denture }); ok(sum(l) === 4000000 && told(r, 'از 3000000 به 4000000 رسید'), '3 crowns become a denture: 4,000,000, not 1 x 1,000,000', see(l, r));
  l = await made(['UR5']); r = await edit('recep', l, { wtid: denture }); ok(sum(l) === 1000000 && told(r, '(1000000) عوض نشد'), 'one crown becomes a denture: the same number of units, the amount stays as before and it is said', see(l, r));

  // units typed on an account without a list are teeth: an agreed 3 x 1,000,000 keeps its unit price when the work becomes another one by tooth
  l = await made(T3, crown, C); await type(l, { q: 3, p: 1000000 }); r = await edit('recep', l, { acct: B }); ok(sum(l) === 3000000 && silent(r), '3 x 1,000,000 agreed without a list, moved by reception to an account of 2,000,000 a tooth: 3,000,000 stays', see(l, r));
  r = await edit('recep', l, { wtid: veneer }); ok(sum(l) === 3000000 && r.ok && !r.warn, 'then another work by tooth: 3 x 1,000,000, the agreed unit price', see(l, r)); r = await edit('recep', l, { teeth: T4 }); ok(sum(l) === 4000000 && silent(r), 'then a 4th tooth: 4,000,000', see(l, r));
  l = await made(T3, crown, C); await type(l, { q: 1, p: 3000000 }); await edit('recep', l, { acct: B }); r = await edit('recep', l, { teeth: T4 }); ok(sum(l) === 3000000 && told(r, 'از 3 به 4 واحد رسید', '(3000000) عوض نشد'), 'one amount for the whole work, a 4th tooth: it stays, and it is said', see(l, r));
  r = await edit('recep', l, { wtid: veneer }); ok(sum(l) === 10000000 && told(r, 'از 3000000 به 10000000 رسید'), 'then another work by tooth: 4 x 2,500,000 of the list, not 4 x 3,000,000', see(l, r));

  // a part that has no teeth any more, its amount written by hand: the row stays and it is said (a row of the price list goes: teeth-of-order-in-parts.test.mjs)
  l = await orderInParts(A, 'جای دیگر', crown, [['UR5', 'UR4'], ['LL3']]); await send(l); await M5('mset', { id: rows(l)[1].id, p: 900000 }); r = await edit('recep', l, { teeth: ['UR5', 'UR4'] }); ok(sum(l) === 2900000 && told(r, 'دیگر دندانی ندارد', '(900000) عوض نشد'), 'the only tooth of a part is taken off: said', see(l, r));
  await M5('mset', { id: rows(l)[1].id, q: 0 }); ok(sum(l) === 2000000, 'its units set to 0, as the answer advises: 2,000,000', see(l, r)); r = await edit('recep', l, { teeth: ['UR5', 'UR4', 'LL3'] }); ok(sum(l) === 3000000 && told(r, 'دوباره دندان دارد', 'از 0 به 1000000 رسید'), 'the tooth comes back: billed again from the list, and it is said, 3,000,000', see(l, r));

  // no account is found for the order: the row stays on the first account, and the answer says so
  l = await made(T3); r = await edit('sup', l, { acct: '', doc: 'پزشک ناشناس' }); ok(sum(l) === 3000000 && rows(l)[0].acct === A && told(r, 'عوض نشد', 'طرف حساب'), 'the account taken away: said', see(l, r));
  r = await edit('recep', l, { teeth: T4 }); ok(sum(l) === 3000000 && told(r, 'عوض نشد', 'طرف حساب'), 'a tooth added without an account: 3,000,000 stays, and it is said', see(l, r));
  r = await edit('recep', l, { acct: A }); ok(sum(l) === 3000000 && told(r, 'ردیف 3 واحد دارد و کار الان 4 واحد است'), 'the account set again by reception: the answer names 3 and 4 units', see(l, r));
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
