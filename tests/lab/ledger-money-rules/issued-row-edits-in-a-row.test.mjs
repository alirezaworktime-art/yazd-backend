// lab ledger: several edits one after the other on an order whose row is in an issued invoice. The amount every warning names is what the same edits by the same persons
// make of an identical order whose row is open, against the invoice: after a change of the work type or the account the later teeth count with the new price, not
// with the invoice's. A part that lost all its teeth costs nothing. A manual row already written for the difference is named, so nothing is billed twice. Invented names only.
import { DatabaseSync } from 'node:sqlite';
import { h, uuid, ok, finish, as, M5, account, order, rows, workType, orderInParts, invoiceOf, inFigures, namedGap } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), w2 = await workType('کار دو');
  const A = await account('مرکز الف', [{ w: w1, p: 1000000 }, { w: w2, p: 1500000 }]), B = await account('مرکز ب', [{ w: w1, p: 2000000 }, { w: w2, p: 2500000 }]);
  const T3 = ['UR5', 'UR4', 'UR3'], T4 = T3.concat('UR2'), T5 = T4.concat('UR1'), T2 = T3.slice(0, 2), sum = lid => rows(lid).reduce((s, x) => s + x.total, 0);
  const edit = (who, lid, x) => as(who, 'lab5', { op: 'edit', lid, x }), pair = async () => { const make = async () => { const l = await order(A, 'جای دیگر', T3, w1); await M5('inv', { lid: l }); return l; }, o = await make(), t = await make(); await invoiceOf(o); return [o, t]; };
  const both = async ([o, t], who, x) => { const r = await edit(who, o, x); await edit(who, t, x); return [r.warn || '', namedGap(r.warn), sum(t) - 3000000]; };
  // work type, then teeth
  let P = await pair(), q = await both(P, 'sup', { wtid: w2 }); ok(q[1] === 1500000 && q[2] === 1500000, 'work type changed: 1,500,000 not billed', q);
  q = await both(P, 'sup', { teeth: T4 }); ok(q[1] === 3000000 && q[2] === 3000000, 'then a 4th tooth: 4 x 1,500,000 - 3,000,000 = 3,000,000 not billed', q);
  q = await both(P, 'sup', { teeth: T2 }); ok(q[2] === 0 && q[1] === 0 && !/حساب شده است|حساب نشده/.test(q[0]), 'then 2 teeth: 2 x 1,500,000 is the invoice, no difference is named', q);
  ok(rows(P[0]).length === 1 && rows(P[0])[0].total === 3000000 && !!rows(P[0])[0].fac, 'the invoiced row is untouched', rows(P[0]).map(x => x.total));
  P = await pair(); await both(P, 'recep', { wtid: w2 }); q = await both(P, 'sup', { teeth: T4 }); ok(q[1] === 1000000 && q[2] === 1000000, 'work type changed by reception (unit price kept), then a 4th tooth: 1,000,000', q);
  // account, then teeth; then back
  P = await pair(); await both(P, 'sup', { acct: B }); q = await both(P, 'sup', { teeth: T4 });
  ok(sum(P[1]) === 8000000 && inFigures(q[0]).includes('لیست قیمت طرف حساب تازه 8000000 می‌شود') && !/ردیف دستی|هنوز حساب نشده/.test(q[0]) && /دیگر طرف حساب این فاکتور نیست/.test(q[0]), 'account changed, then a 4th tooth: 8,000,000 on the new account, no manual row is proposed', q);
  q = await both(P, 'recep', { acct: A }); ok(sum(P[1]) === 8000000 && q[1] === 5000000, 'set back to the account of the invoice by reception (unit price kept): 5,000,000 not billed', q);
  q = await both(P, 'sup', { acct: B }); q = await both(P, 'sup', { acct: A }); ok(q[1] === 1000000 && q[2] === 1000000, 'there and back by the supervisor (list price): only the 4th tooth, 1,000,000', q);
  // an edit made before the row «as if open» was kept beside the invoiced one: the list of edits tells it, and the list price counts
  P = await pair(); await both(P, 'sup', { wtid: w2 }); if (h.sql('pragma table_info(lab_inv)').some(c => c.name === 'asopen')) { const s = new DatabaseSync(h.sql('pragma database_list')[0].file); s.exec('PRAGMA busy_timeout=5000'); s.prepare(`UPDATE lab_inv SET asopen=NULL WHERE lab=?`).run(P[0]); s.close(); }
  q = await both(P, 'sup', { teeth: T4 }); ok(q[1] === 3000000 && q[2] === 3000000, 'work type changed earlier, nothing kept beside the row: 3,000,000 not billed all the same', q);
  // the manual row the warning proposes
  let lid = (await pair())[0], hand = () => M5('madd', { lid, p: 1000000, q: 1, note: 'دندان چهارم', sendId: uuid() }), r = await edit('sup', lid, { teeth: T4 }); ok(namedGap(r.warn) === 1000000 && !/بعد از این فاکتور/.test(r.warn), '4th tooth: 1,000,000 not billed', r.warn); await hand();
  r = await edit('sup', lid, { teeth: T5 }); ok(namedGap(r.warn) === 2000000 && inFigures(r.warn).includes('1 ردیف دستی (جمع 1000000)') && inFigures(r.warn).includes('فقط 1000000 هنوز حساب نشده'), '5th tooth after the 4th was billed by hand: only 1,000,000 is left', r.warn);
  r = await edit('sup', lid, { teeth: T4 }); ok(/چیزی کم نیست/.test(r.warn || ''), 'back to 4 teeth: nothing is missing', r.warn);
  r = await edit('sup', lid, { teeth: T3 }); ok(/برابر است/.test(r.warn || '') && inFigures(r.warn).includes('1000000 بیشتر حساب شده'), 'the 4th tooth taken off again: the manual row is named, 1,000,000 too much', r);
  r = await edit('sup', lid, { pon: ['UR3'] }); ok(r.ok === true && !r.warn, 'a pontic set, same units: no warning', r);
  // every tooth of one part removed
  const parts = async inv => { const l = await orderInParts(A, 'جای دیگر', w1, [['UR5', 'UR4'], ['UR3']]); await M5('inv', { lid: l }); if (inv) await invoiceOf(l); return l; }, amounts = l => rows(l).map(x => x.total).join();
  lid = await parts(true); r = await edit('sup', lid, { teeth: T2, pon: [] }); ok(namedGap(r.warn) === -1000000 && inFigures(r.warn).includes('کار الان 0 واحد') && amounts(lid) === '2000000,1000000', 'parts 2+1 invoiced, the only tooth of part 2 removed: 1,000,000 billed too much', [r, amounts(lid)]);
  lid = await parts(false); r = await edit('sup', lid, { teeth: T2, pon: [] }); ok(amounts(lid) === '2000000,0' && r.priced === 1, 'the same with open rows: 2,000,000 + 0', [r, amounts(lid)]);
  await edit('sup', lid, { wtid: w2 }); ok(amounts(lid) === '3000000,0', 'then another work type: the part without teeth still costs nothing', amounts(lid));
  await edit('sup', lid, { teeth: T2.concat('LL3') }); ok(rows(lid).reduce((s, x) => s + x.total, 0) === 4500000, 'then a tooth again: 3 x 1,500,000', amounts(lid));
  lid = await parts(true); r = await edit('sup', lid, { teeth: ['UR3'], pon: [] }); ok(namedGap(r.warn) === -2000000, 'the part of 2 teeth emptied: 2,000,000 too much, not 1,000,000', r.warn);
  lid = await orderInParts(A, 'جای دیگر', w1, [['UR5', 'UR4'], ['UR3']]); await edit('sup', lid, { teeth: T2, pon: [] }); await M5('inv', { lid }); ok(sum(lid) === 2000000, 'the part was emptied before the first pricing: 2,000,000 in all', amounts(lid));
  // one part changes, another still differs from an earlier edit: both are named, so the amounts add up
  lid = await orderInParts(A, 'جای دیگر', w1, [['UR5'], ['LL4', 'LL5']]); await M5('inv', { lid }); await invoiceOf(lid); await edit('sup', lid, { teeth: ['UR5', 'LL4'] }); r = await edit('sup', lid, { teeth: ['UR5', 'LL4', 'UR4'] });
  ok(namedGap(r.warn) === 0 && /هنوز حساب نشده/.test(r.warn || '') && /بیشتر حساب شده/.test(r.warn || ''), 'one tooth less in a part, then one more in the other: 1,000,000 too much and 1,000,000 not billed, together 0', r.warn);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
