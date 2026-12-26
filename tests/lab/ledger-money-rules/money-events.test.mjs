// lab supervision «نظارت»: every money operation of the lab office leaves an event with the person, the account and the amount before and after — the ledger
// row of an order made or priced again from the list, an edit of the order that changed its amount, a ledger row changed, a manual row added or deleted, the invoice sheet of a row saved or voided, an invoice issued, changed, a row returned from it, the invoice
// cancelled, a payment recorded or deleted, an order returned with a cost and the return undone. An operation that changes nothing leaves none. Invented names only.
import { h, ok, finish, as, M5, account, order, send, rows, uuid, workType } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), A = await account('مرکز الف', [{ w: w1, p: 1000000, b: 200000 }]);
  const evs = () => h.sql(`select act, detail, uname, acctName, lab, no from lab_ev order by at, rowid`), money = ['mrowNew', 'mrow', 'mrowAdd', 'mrowDel', 'fac', 'facDel', 'facRow', 'facSet', 'pay', 'payDel', 'ret', 'retUndo'];
  let seen = 0; const next = () => { const E = evs().filter(e => money.includes(e.act)), out = E.slice(seen); seen = E.length; return out; };
  const S = (op, b = {}) => as('sup', 'lab5', Object.assign({ op }, b)), has = (e, ...words) => !!e && words.every(w => e.detail.includes(w));
  const lid = await order(A, 'مرکز الف', ['UR5', 'UR4', 'UR3'], w1); await M5('inv', { lid }); const row = () => rows(lid).find(x => !x.kind); next();

  // the ledger: units, unit price, note, nothing
  await S('mset', { id: row().id, q: 2 }); let e = next();
  ok(e.length === 1 && e[0].act === 'mrow' && has(e[0], 'مبلغ ۳٬۲۰۰٬۰۰۰ ← ۲٬۲۰۰٬۰۰۰', 'تعداد ۳ ← ۲') && e[0].uname === 'سرپرست آزمایشی' && e[0].acctName === 'مرکز الف' && e[0].lab === lid, 'units changed in the ledger: one event with 3,200,000 → 2,200,000, the person, the account and the order', e);
  await S('mset', { id: row().id, q: 2 }); await S('mset', { id: row().id, note: row().note || '' }); e = next(); ok(e.length === 0, 'a ledger save that changes nothing leaves no event', e);
  await S('mset', { id: row().id, note: 'یادداشت آزمون' }); e = next(); ok(e.length === 1 && e[0].act === 'mrow' && has(e[0], 'توضیح عوض شد') && !e[0].detail.includes('مبلغ'), 'a note change leaves an event without an amount change', e);
  // a manual row added and deleted
  await S('madd', { lid, p: 400000, q: 1, note: 'اضافه کار', sendId: uuid() }); e = next(); ok(e.length === 1 && e[0].act === 'mrowAdd' && has(e[0], '۴۰۰٬۰۰۰', 'اضافه کار'), 'a manual row added: event with 400,000', e);
  const man = rows(lid).find(x => x.kind === 'manual'); await S('mdel', { id: man.id }); e = next(); ok(e.length === 1 && e[0].act === 'mrowDel' && has(e[0], 'باطل شد', '۴۰۰٬۰۰۰'), 'the manual row deleted: event with its amount', e);
  // the invoice sheet of the row
  const sh = (await S('invGet', { id: row().id })).inv; await S('invSet', { id: sh.id, lines: [Object.assign({}, sh.lines[0], { q: 3 })], disc: 100000, note: sh.note }); e = next();
  ok(e.length === 1 && e[0].act === 'mrow' && has(e[0], 'مبلغ ۲٬۲۰۰٬۰۰۰ ← ۳٬۱۰۰٬۰۰۰', 'تخفیف ۰ ← ۱۰۰٬۰۰۰'), 'the invoice sheet saved: event with 2,200,000 → 3,100,000 and the discount', e);
  // an invoice issued, its discount changed, a row returned, the invoice cancelled
  await S('madd', { lid, p: 500000, q: 1, note: 'اضافه', sendId: uuid() }); next(); const m2 = rows(lid).find(x => x.kind === 'manual');
  const f = await S('facMake', { acct: A, ids: [row().id, m2.id], disc: 0, title: 'فاکتور آزمون', sendId: uuid() }); e = next();
  ok(f.ok && e.length === 1 && e[0].act === 'fac' && has(e[0], 'صادر شد', '۲ ردیف', '۳٬۶۰۰٬۰۰۰') && e[0].acctName === 'مرکز الف', 'an invoice issued: event with the number of rows and 3,600,000', e);
  await S('facSt', { id: f.id, st: 'open', disc: 600000 }); e = next(); ok(e.length === 1 && e[0].act === 'facSet' && has(e[0], 'تخفیف ۰ ← ۶۰۰٬۰۰۰', 'قابل پرداخت ۳٬۶۰۰٬۰۰۰ ← ۳٬۰۰۰٬۰۰۰'), 'the discount of the invoice changed: 3,600,000 → 3,000,000', e);
  await S('facSt', { id: f.id, st: 'paid' }); e = next(); ok(e.length === 1 && has(e[0], 'وضعیت «باز» ← «تسویه‌شده»'), 'the invoice marked settled: event', e);
  await S('facSt', { id: f.id, st: 'paid' }); e = next(); ok(e.length === 0, 'the same state again leaves no event', e);
  await S('facUnrow', { id: f.id, row: m2.id }); e = next(); ok(e.length === 1 && e[0].act === 'facRow' && has(e[0], '۵۰۰٬۰۰۰', 'برگشت', 'قابل پرداخت فاکتور ۳٬۰۰۰٬۰۰۰ ← ۲٬۵۰۰٬۰۰۰') && e[0].lab === lid, 'a row returned from the invoice: event with its amount and the new payable', e);
  await S('facDel', { id: f.id }); e = next(); ok(e.length === 1 && e[0].act === 'facDel' && has(e[0], 'باطل شد', '۲٬۵۰۰٬۰۰۰'), 'the invoice cancelled: event with its payable', e);
  // payments
  await S('pay6', { acct: A, amount: 1500000, type: 'card', note: 'قسط اول', sendId: uuid() }); e = next(); ok(e.length === 1 && e[0].act === 'pay' && has(e[0], '۱٬۵۰۰٬۰۰۰', 'کارت به کارت', 'قسط اول') && e[0].acctName === 'مرکز الف', 'a payment recorded: event with 1,500,000 and the way', e);
  await S('pay', { acct: A, amount: 250000, method: 'نقد', sendId: uuid() }); e = next(); ok(e.length === 1 && e[0].act === 'pay' && has(e[0], '۲۵۰٬۰۰۰'), 'a payment from the account ledger: event with 250,000', e);
  const p = h.sql(`select id from lab_pay where acct='${A}' and amount=1500000`)[0]; await S('payDel', { id: p.id }); e = next(); ok(e.length === 1 && e[0].act === 'payDel' && has(e[0], '۱٬۵۰۰٬۰۰۰', 'حذف شد'), 'the payment deleted: event with its amount', e);
  await S('payDel', { id: p.id }); e = next(); ok(e.length === 0, 'deleting it again leaves no event', e);
  // the sheet of a row voided; a return with a cost and its undo
  await S('invSet', { id: m2.id, void: 1 }); e = next(); ok(e.length === 1 && e[0].act === 'mrowDel' && has(e[0], '۵۰۰٬۰۰۰'), 'a row voided from its sheet: event with its amount', e);
  await send(lid); next(); await S('ret', { lid, cost: 750000, payer: 'acct', note: 'شکست', sendId: uuid() }); e = next(); ok(e.length === 1 && e[0].act === 'ret' && has(e[0], 'هزینه ۷۵۰٬۰۰۰', 'مرکز الف', 'شکست') && e[0].lab === lid, 'an order returned with a cost: event with 750,000 and who pays', e);
  await S('retUndo', { lid }); e = next(); ok(e.length === 1 && e[0].act === 'retUndo' && has(e[0], 'باطل شد', '۷۵۰٬۰۰۰'), 'the return undone: event with the voided cost', e);
  // the ledger row of an order: made, priced again from the list after a typed debit, and changed by an edit of the order's teeth
  const lid2 = await order(A, 'مرکز الف', ['UR5', 'UR4', 'UR3'], w1); next(); await S('inv', { lid: lid2 }); e = next();
  ok(e.length === 1 && e[0].act === 'mrowNew' && has(e[0], 'ساخته شد', '۳٬۲۰۰٬۰۰۰') && e[0].uname === 'سرپرست آزمایشی' && e[0].acctName === 'مرکز الف' && e[0].lab === lid2, 'the ledger row of an order made: event with 3,200,000, the person and the account', e);
  await S('inv', { lid: lid2 }); e = next(); ok(e.length === 0, 'asking for the row again when it is there leaves no event', e);
  await S('mset', { id: rows(lid2)[0].id, sum: 2500000 }); next(); await S('inv', { lid: lid2, force: 1 }); e = next();
  ok(e.length === 1 && e[0].act === 'mrow' && has(e[0], 'از لیست قیمت دوباره حساب شد', 'مبلغ ۲٬۵۰۰٬۰۰۰ ← ۳٬۲۰۰٬۰۰۰'), 'priced again from the list over a typed debit: event with 2,500,000 → 3,200,000', e);
  await S('inv', { lid: lid2, force: 1 }); e = next(); ok(e.length === 0, 'priced again with the same result leaves no event', e);
  const edits = () => evs().filter(x => x.act === 'edit' && x.lab === lid2); await S('edit', { lid: lid2, x: { teeth: ['UR5', 'UR4', 'UR3', 'UR2'], pon: [] } });
  ok(edits().length === 1 && edits()[0].detail.includes('مبلغ ردیف سفارش در «دفتر معین»: ۳٬۲۰۰٬۰۰۰ ← ۴٬۲۰۰٬۰۰۰'), 'an edit that adds a tooth: its event carries the amount 3,200,000 → 4,200,000', edits());
  await S('edit', { lid: lid2, x: { note: 'یادداشت آزمون' } }); ok(edits().length === 2 && !edits()[1].detail.includes('مبلغ'), 'an edit that changes no amount names none', edits().map(x => x.detail));
  // rows that go to another account leave an event also when no amount changes: with an edit of the account, and with «محاسبه‌ی دوباره از لیست قیمت» after the doctor's name changed
  const plist = h.sql(`select plist from lab_acct where id='${A}'`)[0].plist, D = (await M5('acctSave', { x: { name: 'مرکز د', kind: 'clinic', plist } })).id, lid3 = await order(A, 'مرکز الف', ['UR5', 'UR4', 'UR3'], w1); await M5('inv', { lid: lid3 }); await M5('madd', { lid: lid3, p: 400000, q: 1, note: 'اضافه کار', sendId: uuid() });
  await S('edit', { lid: lid3, x: { acct: D } }); const ed = evs().filter(x => x.act === 'edit' && x.lab === lid3).pop();
  ok(rows(lid3).every(x => x.acct === D) && has(ed, '«مرکز الف» ← «مرکز د»', '۱ ردیف دستی', '۴۰۰٬۰۰۰'), 'the account of an order changed at the same price: the event names both accounts and the manual row that went along', ed);
  await S('edit', { lid: lid3, x: { doc: 'مرکز الف' } }); await S('edit', { lid: lid3, x: { acct: '' } }); ok(rows(lid3).every(x => x.acct === A), 'setup: without an account of its own the order is billed to the account of its doctor', rows(lid3).map(x => x.acct === A));
  await S('edit', { lid: lid3, x: { doc: 'مرکز د' } }); next(); const r3 = await S('inv', { lid: lid3, force: 1 }); e = next();
  ok(r3.ok && rows(lid3).every(x => x.acct === D) && e.length === 1 && e[0].act === 'mrow' && e[0].acctName === 'مرکز د' && has(e[0], '«مرکز الف» ← «مرکز د»', '۴۰۰٬۰۰۰'), 'priced again from the list at the same amount but on another account: an event with both accounts and the manual row', e);
  // the supervisor reads them in «نظارت», by kind too
  const L = await S('ev', { act: 'pay' }); ok(L.ok && L.items.length === 2 && L.items.every(x => x.act === 'pay' && x.uname === 'سرپرست آزمایشی'), '«نظارت» lists the two payments with the person', L.items && L.items.length);
  const R = await as('recep', 'lab5', { op: 'ev' }); ok(R.ok === false, 'lab reception still does not read «نظارت»', R.ok);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
