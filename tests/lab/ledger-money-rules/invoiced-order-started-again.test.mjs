// lab ledger: the rows of an order in parts are in an issued invoice, the order comes back and is started again (whole, divided anew, with another work type). The invoiced teeth
// keep the price of their own row and only the later teeth are on an open row, so nothing is counted twice: the amount a warning names is what the same edits by the same persons make
// of an identical order that was never invoiced. The teeth of an invoiced part are known however often the order is started again. Invented names only.
import { h, ok, finish, as, L5, M5, account, order, send, rows, proc, workType, orderInParts, restart, invoiceOf, inFigures, namedGap } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), w2 = await workType('کار دو'), w3 = await workType('کار سه');
  const A = await account('مرکز الف', [{ w: w1, p: 1000000 }, { w: w2, p: 1500000 }, { w: w3, p: 700000, b: 50000, u: 'jaw' }]), B = await account('مرکز ب', [{ w: w1, p: 2000000 }, { w: w2, p: 2500000 }]);
  const T3 = ['UR5', 'UR4', 'UR3'], T4 = T3.concat('UR2'), T2 = T3.slice(0, 2), S = [['UR5', 'UR4'], ['UR3']], S2 = [['UR5'], ['UR4', 'UR3']], sum = l => rows(l).reduce((s, x) => s + x.total, 0), open = l => rows(l).filter(x => !x.fac).reduce((s, x) => s + x.total, 0);
  const edit = (who, lid, x) => as(who, 'lab5', { op: 'edit', lid, x }), make = async (inv, wt = w1, again) => { const l = await orderInParts(A, 'جای دیگر', wt, S); await send(l); if (inv) await invoiceOf(l); await restart(l, wt, again); await send(l); return l; };
  // the same edits on an invoiced order and on an open one: [the amount named, the amount that is really not billed]
  const both = async (o, t, base, who, x) => { const r = await edit(who, o, x); await edit(who, t, x); return [namedGap(r.warn), sum(t) - base - open(o), r.warn]; };
  for (const who of ['recep', 'sup']) { const o = await make(1), t = await make(0); let r = await edit(who, o, { acct: B }); await edit(who, t, { acct: B }); ok(/در فاکتور طرف حساب قبلی ماند/.test(r.warn || ''), who + ', whole again, moved to B by mistake: the invoiced rows are named', r);
    let q = await both(o, t, 3000000, who, { acct: A }); ok(q[0] === 0 && q[1] === 0, who + ': back to A: nothing is left to bill', q);
    q = await both(o, t, 3000000, who, { teeth: T4 }); ok(q[0] === 0 && q[1] === 0 && open(o) === 1000000, who + ': then a 4th tooth: billed by its own row of 1,000,000, nothing else', q); }
  { const o = await make(1), t = await make(0); let q = await both(o, t, 3000000, 'recep', { wtid: w2 }); ok(q[0] === 0 && q[1] === 0 && /نوع کار عوض شد/.test(q[2] || ''), 'another work type by reception (the unit price stays): named, without an amount', q);
    q = await both(o, t, 3000000, 'recep', { teeth: T4 }); ok(q[0] === q[1] && q[0] === -500000, 'then a 4th tooth, billed at the list price of 1,500,000 while the rest kept 1,000,000: 500,000 more than the open order', q); }
  { const o = await make(1), t = await make(0), q = await both(o, t, 3000000, 'sup', { wtid: w2 }); ok(q[0] === 1500000 && q[1] === 1500000, 'another work type by the supervisor: 1,500,000 not billed', q); }
  // units by jaw and the base fee are billed once for each row: with fewer rows they are billed too often
  { const o = await make(1, w3), t = await make(0, w3), q = await both(o, t, 1500000, 'sup', { teeth: T2 }); ok(sum(t) === 750000 && q[0] === -750000 && q[1] === -750000, 'price by jaw, two parts of one jaw started again whole: the second 750,000 is too much', q); }
  // the price list is raised after the invoice, or the unit price was agreed: the invoiced teeth keep their price
  const P = (await M5('plistSave', { x: { name: 'لیست پ', items: [{ n: 'قلم', u: 'tooth', p: 1000000, b: 0, w: [w1] }] } })).id, C = (await M5('acctSave', { x: { name: 'مرکز پ', kind: 'clinic', plist: P } })).id;
  const l1 = await orderInParts(C, 'جای دیگر', w1, S), l2 = await orderInParts(C, 'جای دیگر', w1, S); for (const l of [l1, l2]) { await send(l); await invoiceOf(l); }
  await M5('plistSave', { x: { id: P, name: 'لیست پ', items: [{ n: 'قلم', u: 'tooth', p: 1200000, b: 0, w: [w1] }] } }); for (const l of [l1, l2]) await restart(l, w1);
  let r = await edit('sup', l1, { teeth: T4 }); ok(namedGap(r.warn) === 0 && open(l1) === 1200000 && sum(l1) === 4200000, 'list raised to 1,200,000, a 4th tooth: its own row, nothing else is named', [r.warn, sum(l1)]);
  r = await edit('sup', l2, { teeth: T2 }); ok(namedGap(r.warn) === -1000000 && sum(l2) === 3000000, 'list raised, a tooth removed: what was invoiced for it, 1,000,000, is too much', r.warn);
  let lid = await orderInParts(A, 'جای دیگر', w1, S); await send(lid); for (const x of rows(lid)) await M5('mset', { id: x.id, p: 800000 }); await invoiceOf(lid); await restart(lid, w1); r = await edit('sup', lid, { teeth: T4 });
  ok(namedGap(r.warn) === 0 && sum(lid) === 3400000, 'unit price of 800,000 agreed before the invoice, a 4th tooth: 2,400,000 + 1,000,000, the agreed reduction is not claimed', [r.warn, sum(lid)]);
  // started again in another shape with another work type: priced from the list, as an open order is
  { const go = async inv => { const l = await orderInParts(A, 'جای دیگر', w1, S); await send(l); if (inv) await invoiceOf(l); await restart(l, w2); await send(l); return l; }, o = await go(1), t = await go(0), q = await both(o, t, 3000000, 'sup', { teeth: T4 });
    ok(sum(t) === 6000000 && q[0] === 1500000 && q[1] === 1500000 && /نوع کار در شروع دوباره عوض شده است/.test(q[2] || ''), 'whole again with the 1,500,000 type, a 4th tooth: 1,500,000 of the invoiced teeth is not billed', q); }
  // one invoiced row, its teeth now in parts of two works: only the price of the list is named
  lid = await order(A, 'جای دیگر', T3, w1); await send(lid); await invoiceOf(lid); await h.must('doctor', 'labSet', { lid, st: 'redo', by: 'پزشک', note: 'اصلاح شود' }); r = await as('recep', 'labStart', { lid, parts: [{ wt: w1, proc, teeth: S[0] }, { wt: w2, proc, teeth: S[1] }] }); if (r.ok === false) throw new Error(r.error);
  r = await edit('sup', lid, { teeth: T4 }); ok(namedGap(r.warn) === 0 && /نوع کار متفاوت/.test(r.warn || '') && inFigures(r.warn).includes('با لیست قیمت الان 4500000') && sum(lid) === 3000000, 'whole, then two parts of different works: the list price of the teeth, 3 x 1,000,000 + 1,500,000, no difference is claimed', r.warn);
  // started again many times: the teeth of the invoiced parts are never billed a second time
  lid = await orderInParts(A, 'جای دیگر', w1, T4.map(t => [t])); await send(lid); await invoiceOf(lid); const D1 = [['UR5', 'UR4'], ['UR3'], ['UR2']], D2 = [['UR5'], ['UR4', 'UR3'], ['UR2']]; let worst = 0;
  for (let i = 0; i < 9; i++) { await restart(lid, w1, i % 2 ? D2 : D1); await send(lid); worst = Math.max(worst, sum(lid)); } ok(worst === 4000000, 'four invoiced parts, divided anew nine times: 4,000,000 all the time', worst);
  r = await edit('sup', lid, { teeth: T3 }); ok(namedGap(r.warn) === -1000000, 'then a tooth removed: 1,000,000 too much', r.warn);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
