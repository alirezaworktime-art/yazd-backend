// deposit-edit-chain.test.mjs (audit payments/0): depEdit works only on the consultation-deposit chain ('dep-<id>-f' + its own -x / -c rows);
// reception's «فقط بیعانه» rows are never voided or counted, and a deposit recorded another way is refused, not doubled.
// Run: node scripts/run-test.mjs tests/finance/deposit-edit-chain/deposit-edit-chain.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
A.typeDeposit(); const h = await A.start(); let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ };
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id };
const pre = id => 'dep-' + id.slice(0, 36) + '-';
// pays.at is UTC (nowIso); the server's day is tehranDay(at) (cash day, reports), so the test reads the day the same way:
// between 00:00 and 03:30 Tehran the UTC date is still the day before
const TEH = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' });
const live = id => h.sql(`select id, amount, at, note from pays where plan='${id}' and st<>'del' order by at, id`).map(r => ({ id: r.id, amount: r.amount, day: TEH.format(new Date(r.at)), note: r.note }));
const sum = id => live(id).reduce((s, r) => s + Number(r.amount), 0);
const all = id => JSON.stringify(h.sql(`select id, amount, at, st, note from pays where plan='${id}' order by id`));
const paid = async id => (await h.call('consultant', 'get', { id })).bal.paid;
const add = (role, id, pid, amount, by) => h.must(role, 'payAdd', { id, pid, pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by, note: 'بیعانه' }, sendId: uuid() });
const dep = (role, id, amount, prev, extra = {}) => h.call(role, 'depEdit', Object.assign({ id, amount, pay: { kind: 'cash', pos: '', acct: '', by: 'مشاور' }, sendId: uuid() }, prev == null ? {} : { prev }, extra));

// A) the finding: consultation deposit 5M + reception «فقط بیعانه» 20M (pay4 id = dep-<id>-<Date.now base36>), then the plan's deposit 5M → 8M
const a = await mk('بیمار بیعانه یک'), k4 = pre(a) + Date.now().toString(36);
await add('consultant', a, pre(a) + 'f', 5000000, 'مشاور'); await add('staff', a, k4, 20000000, 'پذیرش');
const d0 = h.today(), row4 = () => JSON.stringify(h.sql(`select amount, at, st, note from pays where id='${k4}'`));
const r4 = row4(); await h.travel(2);
let q = await dep('consultant', a, 8000000, 5000000);
ok(q.ok && q.from === 5000000 && q.to === 8000000 && q.added === 3000000, '5M → 8M: only the difference (3M) is added, counted from the consultation deposit', q);
ok(sum(a) === 28000000 && await paid(a) === 28000000, 'all received money is still there: 5M + 20M + 3M = 28M', [live(a), await paid(a)]);
ok(row4() === r4, 'the reception «فقط بیعانه» row (20M) is untouched', [r4, row4()]);
ok(live(a).filter(r => r.day === d0).reduce((s, r) => s + r.amount, 0) === 25000000 && live(a).some(r => r.day === h.today() && r.amount === 3000000 && /تکمیلی/.test(r.note)), 'the earlier day keeps 25M; the extra 3M row is today', live(a));
q = await dep('consultant', a, 8000000, 5000000);
ok(q.ok && q.same === 1 && sum(a) === 28000000, 'pressed again before the plan was saved (previous still 5M, already 8M): nothing twice', q);
q = await dep('consultant', a, 2000000, 8000000);
ok(q.ok && q.from === 8000000 && sum(a) === 22000000 && row4() === r4, '8M → 2M: only consultation-deposit rows are voided; 20M stays; total 22M', [q, live(a)]);
ok(h.sql(`select count(*) n from pays where plan='${a}' and st='del'`)[0].n === 2 && live(a).some(r => r.amount === 2000000 && r.day === d0 && r.note === 'بیعانه'), 'the voided rows are kept; the corrected 2M row has the original day', h.sql(`select id, amount, st from pays where plan='${a}'`));
q = await dep('manager', a, 4000000, 2000000);
ok(q.ok && q.added === 2000000 && sum(a) === 24000000 && row4() === r4, '2M → 4M: a new deposit row for 2M', [q, live(a)]);
q = await dep('consultant', a, 1000000, 4000000);
ok(q.ok && sum(a) === 21000000 && row4() === r4, '4M → 1M: the row depEdit added itself is corrected, 20M stays', [q, live(a)]);
q = await dep('staff', a, 0, 1000000);
ok(q.ok && sum(a) === 20000000 && row4() === r4 && await paid(a) === 20000000, '1M → 0: the consultation deposit is removed, the 20M of reception remains', [q, live(a)]);
let before = all(a); q = await dep('manager', a, 4000000, 0);
ok(!q.ok && /جدا از مشاوره/.test(q.error || '') && /۲۰٬۰۰۰٬۰۰۰ تومان/.test(q.error || '') && all(a) === before, 'no live consultation deposit but reception has 20M: a deposit typed in the plan is refused, not added again', q);
q = await dep('manager', a, 4000000);
ok(!q.ok && /جدا از مشاوره/.test(q.error || '') && all(a) === before && await paid(a) === 20000000, 'the same from a page without the previous value', q);

// A2) a page that does not send the previous value yet (old tab): still only the consultation chain
const a2 = await mk('بیمار بیعانه دو'), k42 = pre(a2) + (Date.now() + 5).toString(36);
await add('consultant', a2, pre(a2) + 'f', 5000000, 'مشاور'); await add('staff', a2, k42, 20000000, 'پذیرش');
q = await dep('consultant', a2, 8000000);
ok(q.ok && q.from === 5000000 && q.added === 3000000 && sum(a2) === 28000000, 'without the previous value: 5M → 8M adds 3M, the 20M row is not counted', [q, live(a2)]);
q = await dep('consultant', a2, 1000000);
ok(q.ok && sum(a2) === 21000000 && h.sql(`select st from pays where id='${k42}'`)[0].st !== 'del', 'without the previous value: 8M → 1M voids only chain rows', [q, live(a2)]);

// B) the deposit was typed as a normal payment (no consultation-deposit row): refused, never added a second time
const b = await mk('بیمار بیعانه سه');
await add('staff', b, uuid(), 5000000, 'پذیرش');
before = all(b); q = await dep('consultant', b, 6000000, 5000000);
ok(!q.ok && /یکی نیست/.test(q.error || '') && all(b) === before && await paid(b) === 5000000, 'no consultation-deposit row, plan says 5M → 6M: refused with a clear message, nothing changes', q);
ok(/«پرداخت‌ها»/.test(q.error || '') && /۵٬۰۰۰٬۰۰۰ تومان/.test(q.error || '') && /\(۰ تومان\)/.test(q.error || ''), 'the message names both amounts and where to correct', q);
q = await dep('consultant', b, 6000000);
ok(!q.ok && /یکی نیست/.test(q.error || '') && /۵٬۰۰۰٬۰۰۰ تومان/.test(q.error || '') && all(b) === before && await paid(b) === 5000000, 'the same from a page without the previous value: the server takes it from the stored plan (5M) and refuses', q);
ok(h.sql(`select count(*) n from events where plan='${b}' and kind='dep1'`)[0].n === 0, 'a refused correction leaves no history line');

// B2) plan confirmed with deposit 0, reception records «فقط بیعانه» 20M later, then the same 20M is typed in the plan: refused, one row stays
const b2 = await mk('بیمار بیعانه پنج'), kb = pre(b2) + (Date.now() + 9).toString(36);
h.sql(`update plans set data=json_set(data,'$.pay.rcv','') where id='${b2}'`);
await add('staff', b2, kb, 20000000, 'پذیرش'); before = all(b2);
q = await dep('consultant', b2, 20000000, 0);
ok(!q.ok && /جدا از مشاوره/.test(q.error || '') && /«پرداخت‌ها»/.test(q.error || '') && /به ۰ تومان برگردانید/.test(q.error || '') && all(b2) === before && await paid(b2) === 20000000, 'deposit 0 in the plan, 20M at reception, 0 → 20M: refused, still one 20M row', [q, live(b2)]);
q = await dep('consultant', b2, 20000000);
ok(!q.ok && /جدا از مشاوره/.test(q.error || '') && all(b2) === before, 'the same without the previous value (stored plan says 0)', q);
q = await dep('consultant', b2, 0, 0);
ok(q.ok && q.same === 1 && all(b2) === before, 'deposit left at 0: nothing to do', q);
ok(h.sql(`select count(*) n from events where plan='${b2}' and kind='dep1'`)[0].n === 0, 'no history line for these refusals');

// B3) the '-f' row was deleted in «پرداخت‌ها» and the deposit posted again: payAdd names it '…-f-r1'; it is still the chain
for (const withPrev of [1, 0]) {
  const e = await mk('بیمار بیعانه شش' + withPrev);
  await add('consultant', e, pre(e) + 'f', 5000000, 'مشاور'); await h.must('accountant', 'paySet', { pid: pre(e) + 'f', st: 'del', note: 'اشتباه', sendId: uuid() });
  const r = await add('consultant', e, pre(e) + 'f', 5000000, 'مشاور');
  ok(r.id === pre(e) + 'f-r1', 're-posted deposit gets the id …-f-r1', r);
  q = await dep('consultant', e, 8000000, withPrev ? 5000000 : null);
  ok(q.ok && q.from === 5000000 && q.added === 3000000 && sum(e) === 8000000 && await paid(e) === 8000000, '…-f-r1 counts as the consultation deposit (' + (withPrev ? 'with' : 'without') + ' previous value): 5M → 8M adds 3M, total 8M', [q, live(e)]);
  q = await dep('consultant', e, 2000000, withPrev ? 8000000 : null);
  ok(q.ok && sum(e) === 2000000 && await paid(e) === 2000000, '…-f-r1 is lowered like the first row: 8M → 2M', [q, live(e)]);
}

// C) the chain is not the previous value: refused both ways, rows untouched
const c = await mk('بیمار بیعانه چهار');
await add('consultant', c, pre(c) + 'f', 5000000, 'مشاور');
before = all(c);
q = await dep('consultant', c, 9000000, 4000000); ok(!q.ok && all(c) === before, 'previous 4M but recorded 5M, raise to 9M: refused', q);
q = await dep('consultant', c, 1000000, 7000000); ok(!q.ok && all(c) === before, 'previous 7M but recorded 5M, lower to 1M: refused, nothing voided', q);
q = await dep('consultant', c, 9000000, -1); ok(!q.ok && all(c) === before, 'a negative previous value is refused', q);
q = await dep('consultant', c, 9000000, 'x'); ok(!q.ok && all(c) === before, 'a non-number previous value is refused', q);
q = await dep('doctor', c, 9000000, 5000000); ok(!q.ok && all(c) === before, 'the treatment-plan doctor still may not', q);
q = await dep('consultant', c, 5000000, 4000000); ok(q.ok && q.same === 1 && all(c) === before, 'new amount = recorded deposit: nothing to do', q);

// D) the normal single-deposit chain is as before (same results as dep1)
q = await dep('consultant', c, 7000000, 5000000); ok(q.ok && q.added === 2000000 && sum(c) === 7000000, 'normal case 5M → 7M: +2M «بیعانه (تکمیلی)»', [q, live(c)]);
q = await dep('consultant', c, 6000000, 7000000); ok(q.ok && q.voided === 1 && sum(c) === 6000000 && live(c).length === 2, 'normal case 7M → 6M: the 2M row voided, a 1M row instead', [q, live(c)]);
h.sql(`insert into cash (day) values ('${h.today()}')`); before = JSON.stringify(live(c));
q = await dep('consultant', c, 0, 6000000); ok(!q.ok && /صندوق/.test(q.error || '') && JSON.stringify(live(c)) === before, 'closed cash day: lowering refused and every row put back', [q, live(c)]);
h.sql(`delete from cash where day='${h.today()}'`);
ok(h.sql(`select count(*) n from events where plan='${c}' and kind='dep1'`)[0].n === 2, 'each real correction is in the patient history, refusals are not');

// page: finalize sends the previous value with depEdit
const html = await (await fetch(h.url)).text();
ok(/api\('depEdit',\{id:planForm\.id,amount:now,prev,pay:/.test(html), 'page: finalize sends prev with depEdit');
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
