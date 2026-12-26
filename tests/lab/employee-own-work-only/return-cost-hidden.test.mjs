// a plain lab employee (no supervisor, no reception) sees his referred orders without money and without the customer account — also after the order was
// returned with a cost and after its account was changed: the cost, who pays, the ledger row and the account do not reach him through the order's return
// field, its edit history or its history lines; he still sees that the order came back and the other changes. Supervisor still sees all. Invented names only.
import { h, ok, finish, as, L5, M5, account, order, send, uuid, workType, makerId } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), A = await account('مرکز الف', [{ w: w1, p: 1000000 }]), B = await account('مرکز ب', [{ w: w1, p: 1000000 }]);
  const assign = async lid => { for (const s of (await h.must('lab', 'labOrder', { lid })).steps.filter(s => s.st === 'pend' || s.st === 'acc')) { const r = await as('recep', 'labStep', { lid, sid: s.id, op: 'assign', uid: makerId }); if (r.ok === false) throw new Error('assign ' + r.error); } };
  /* the name of the first account is also the «پزشک» of the order sheet, which is his to see; the second account can reach him only through the account change */
  const money = x => { const t = JSON.stringify(x); return ['750000', '۷۵۰', 'مرکز ب', A, B, 'پرداخت‌کننده', 'طرف حساب', 'acctName'].filter(w => t.includes(w)); };

  const lid = await order(A, 'کلینیک آزمون', ['UR5', 'UR4'], w1); await assign(lid);
  let r = await as('sup', 'lab5', { op: 'edit', lid, x: { acct: B, note: 'یادداشت آزمون' } }); ok(r.ok === true, 'setup: the account and the note of the order are changed', r);
  r = await as('sup', 'lab5', { op: 'edit', lid, x: { acct: A } }); ok(r.ok === true, 'setup: the account alone is changed back', r);
  await send(lid); r = await as('sup', 'lab5', { op: 'ret', lid, cost: 750000, payer: 'acct', note: 'شکست در دهان', sendId: uuid() }); ok(r.ok === true, 'setup: the order is returned with a cost of 750,000 paid by the account', r);
  // the order itself
  let o = await as('maker', 'labOrder', { lid }); ok(o.ok === true && o.m40 === 1, 'the employee opens his referred order', [o.ok, o.error]);
  ok(money(o).length === 0, 'the order he gets has no cost, no payer, no account', money(o));
  const m = o.order.data.mrj; ok(m && m.at && m.by && m.note === 'شکست در دهان' && Object.keys(m).sort().join() === 'at,by,note', 'he sees that it was returned: when, by whom and the note only', m);
  ok(o.order.log.some(e => e.note === 'مرجوع سفارش'), 'the history has the return line without its cost', o.order.log.map(e => e.note));
  ok(o.order.log.some(e => e.note === 'ویرایش سفارش: توضیح «—» ← «یادداشت آزمون»') && !o.order.log.some(e => /طرف حساب/.test(e.note || '')), 'the edit line keeps the note change, without the account', o.order.log.map(e => e.note));
  const E = o.order.data.editLog || []; ok(E.length === 1 && E[0].ch.length === 1 && E[0].ch[0].k === 'note', 'the edit history keeps the note change only', E);
  // his work list after the order is renewed and referred to him again
  r = await L5('renew', { lid, reason: 'تجدید', sendId: uuid() }); await assign(lid);
  const li = await as('maker', 'labList', {}), it = (li.items || []).find(x => x.id === lid);
  ok(!!it && money(it).length === 0 && it.data.mrj && it.data.mrj.cost === undefined, 'his work list has the order, without the cost and the account', it ? money(it) : li.error);
  // the supervisor still gets everything
  o = await as('sup', 'labOrder', { lid }); ok(o.order.data.mrj.cost === 750000 && o.order.data.mrj.payer === 'acct' && o.order.log.some(e => /هزینه 750000/.test(e.note || '')) && (o.order.data.editLog || []).length === 2, 'the supervisor still sees the cost, the payer and both edits', [o.order.data.mrj, (o.order.data.editLog || []).length]);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
