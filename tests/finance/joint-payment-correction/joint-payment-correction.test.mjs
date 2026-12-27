// joint-payment-correction.test.mjs (server; owner, 2026-12-27): «اصلاح» of a payment or cheque of two files corrects the whole of it in both files.
// 1 cheque fields, date and note on both shares, history with reason and name; no reason / shares that do not add up / a stale form / a 2.7.0 request are refused and write nothing
// 2 total and shares: balances, cheque list, cash box, ledger of both files; a zero share is voided and comes back; the re-split question starts from the typed split
// 3 cleared and bounced cheques stay one paper; method cheque ↔ cash ↔ card; void of the corrected cheque voids both
// 4 a refund resting on a share, a part moved by an earlier re-split, a closed cash day (manager only), a closed period, a deleted file, two corrections at once
// Run: WORKER=<bundle> node joint-payment-correction.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(), M = 1e6; let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const OLD = REC.surgSave[0].req.id, CH = { kind: 'chq', no: '100001', bank: 'ملی', ctype: 'sayad', payee: 'نگارین' };
const file = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const bal = async id => (await h.must('staff', 'get', { id })).bal;
const files = async (a, b) => (await h.must('staff', 'rcmJoint', { op: 'bal', ids: [a, b] })).files;
let N = 0; const newJid = () => 'jointedit' + String(++N).padStart(3, '0');
const joint = async (a, b, rows, jid = newJid()) => { await h.must('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid, rows, by: 'م' }); return jid };
const S = (jid, n = 1) => h.sql(`select * from pays where id like 'jt-${jid}-${n}%' order by id`), rec = jid => h.sql(`select * from joint_pay where jid='${jid}'`)[0];
const J = async (id, jid) => ((await h.must('staff', 'get', { id })).joint || []).find(x => x.jid === jid) || {};
const read = (pid, role = 'staff') => h.call(role, 'payEdit', { op: 'joint', pid });
/* the form: read, change, save. f(pay, shares) changes it like a person would */
const edit = async (pid, f, x = {}, role = 'staff') => { const r = await read(pid, role); if (!r.ok) return r; const pay = { ...r.pay }, sh = r.shares.map(s => ({ plan: s.plan, amount: s.amount })); const day = f(pay, sh) || undefined;
  return h.call(role, 'payEdit', { pid, pay, day, joint: { v: r.v, shares: sh }, reason: 'اشتباه ثبت شده بود', by: 'منشی نمونه', sendId: uuid(), ...x }) };
const surg = async (id, more) => { await h.must('consultant', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, 'x', 'surg', h.today(), tk.id);
  await h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون', by: 'م' }); const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = true;
  q.actual = Number(h.sql(`select total from plans where id='${id}'`)[0].total) + more; q.session.oth = [{ t: 'آزمون', amt: String(more) }]; return h.must('surgery', 'surgSave', q) };
const one = q => Number(h.sql(q)[0].s) || 0, dump = () => JSON.stringify([h.sql('select * from pays order by id'), h.sql('select * from joint_pay order by jid'), h.sql('select * from pay_hist order by id'), h.sql('select * from cash order by day'), h.sql("select id from events where kind='payEdit' order by id")]);
/* the ledger (the vouchers of the payments; invoices and cash differences apart), the cash box and the cheque list say the same as the payments of every file */
const agree = async (m, ...ids) => { await h.must('accountant', 'finSync', {}); await new Promise(r => setTimeout(r, 5100)); await h.must('accountant', 'finSync', {}); const x = [], net = w => one(`select coalesce(sum(l.dr)-sum(l.cr),0) s from fin_line l join fin_doc t on t.id=l.doc where l.live=1 and t.src in ('pay','pchq','pchr') and l.${w}`);
  for (const id of ids) { const p = one(`select coalesce(sum(amount),0) s from pays where plan='${id}' and st in ('ok','wait')`), b = await bal(id); if (-net(`acc='1106' and l.party='p:${id}'`) !== p || b.paid + b.wait !== p) x.push([id, net(`acc='1106' and l.party='p:${id}'`), p, b.paid, b.wait]) }
  const w = one("select coalesce(sum(amount),0) s from pays where kind='chq' and st='wait'"), cash = one("select coalesce(sum(amount),0) s from pays where kind='cash' and st='ok'"); if (net("acc='1105'") !== w) x.push(['1105', net("acc='1105'"), w]); if (net("acc='1101'") !== cash) x.push(['1101', net("acc='1101'"), cash]);
  const L = (await h.must('accountant', 'finChqoList', {})).in || [], g = h.sql("select count(distinct case when coalesce(grp,'')<>'' then grp else id end) n, sum(amount) s from pays where kind='chq' and st='wait'")[0]; if (L.filter(c => c.st === 'wait').length !== g.n || L.filter(c => c.st === 'wait').reduce((s, c) => s + Number(c.amount), 0) !== (Number(g.s) || 0)) x.push(['cheques', L.length, g]);
  ok(!x.length, m + ': ledger, cash box, cheque list and balances agree', x) };
try {
  const a = await file('مشترک الف'), b = await file('مشترک ب'), need = (await files(a, b))[0].sNeed;
  await h.must('staff', 'payAdd', { id: a, pid: 'p-' + uuid(), pay: { kind: 'cash', part: 's', amount: need - 20 * M, by: 'م' }, sendId: uuid() });
  const jid = await joint(a, b, [{ ...CH, amount: 153 * M, due: h.today() }]); let [x, y] = S(jid);
  ok(x.amount === 20 * M && y.amount === 133 * M && x.grp === y.grp, 'a cheque of two files: 20M and 133M');
  // ---- 1 the fields
  let before = dump(), r = await h.call('staff', 'payEdit', { pid: x.id, day: h.today(), pay: { kind: 'chq', part: 's', amount: 20 * M, due: h.today(), no: '100002', bank: 'ملی' }, reason: 'شماره اشتباه', by: 'م' });
  ok(!r.ok && /صفحه را تازه کنید/.test(r.error) && dump() === before, 'the request of a 2.7.0 page (one share) is refused with what to do', r);
  r = await read(y.id); ok(r.ok && r.pay.amount === 153 * M && r.shares.length === 2 && r.shares[0].plan === a && r.shares[1].amount === 133 * M && r.pay.no === '100001' && r.pay.note === '', 'either share opens the whole cheque', r);
  r = await edit(x.id, p => { p.no = '100002' }, { reason: '' }); ok(!r.ok && /دلیل/.test(r.error), 'no reason: refused', r);
  r = await edit(x.id, p => { p.amount = 160 * M }); ok(!r.ok && /جمع سهم/.test(r.error), 'shares that do not add up: refused', r);
  r = await edit(x.id, (p, s) => { s.pop(); p.amount = s[0].amount }); ok(!r.ok, 'a missing share: refused', r);
  r = await edit(x.id, (p, s) => { s[0].amount = '-5'; }); ok(!r.ok, 'a negative share: refused', r);
  r = await edit(x.id, p => { p.no = '100002' }, {}, 'consultant'); ok(!r.ok, 'the consultant cannot, as with one payment', r);
  r = await edit(x.id, p => { p.due = '' }); ok(!r.ok, 'a cheque without a due date: refused', r);
  r = await edit(x.id, () => { }); ok(r.ok && r.same && dump() === before, 'nothing changed: nothing written', r);
  const due2 = h.sql("select date('now','+90 day') d")[0].d;
  const old = await read(x.id); r = await edit(y.id, p => { p.no = '۱۰۰۰۰۲'; p.bank = 'بانک نمونه'; p.due = due2; p.ctype = 'sonnati'; p.payee = 'گیرنده نمونه'; p.note = 'چک دوم' }); [x, y] = S(jid);
  ok(r.ok && [x, y].every(z => z.no === '100002' && z.bank === 'بانک نمونه' && z.due === due2 && z.ctype === 'sonnati' && z.payee === 'گیرنده نمونه' && z.st === 'wait' && z.ed === 1 && /چک سنتی · در وجه گیرنده نمونه · از پرداخت مشترک با پرونده.*کل چک.*· چک دوم$/.test(z.note)) && x.amount === 20 * M && y.amount === 133 * M && x.grp === y.grp, 'number, bank, due, kind, payee and note change in both files, the amounts stay', [r, x, y]);
  for (const [id, n] of [[a, 'الف'], [b, 'ب']]) { const g = await h.must('staff', 'get', { id }), q = g.payHist.filter(z => z.act === 'edit'); ok(q.length === 1 && q[0].reason === 'اشتباه ثبت شده بود' && q[0].by === 'منشی نمونه' && q[0].old.no === '100001' && q[0].nw.no === '100002' && h.sql(`select count(*) n from events where plan='${id}' and kind='payEdit' and detail like '%دلیل%'`)[0].n === 1, 'history with reason and name in file ' + n, q) }
  before = dump(); r = await h.call('staff', 'payEdit', { pid: x.id, pay: { ...old.pay, no: '777' }, joint: { v: old.v, shares: old.shares }, reason: 'فرم کهنه', by: 'م' }); ok(!r.ok && /هم‌زمان تغییر/.test(r.error) && dump() === before, 'a stale form is refused, nothing written', r);
  await agree('after the fields', a, b);
  // ---- 2 the amounts
  r = await edit(x.id, (p, s) => { p.amount = 160 * M; s[0].amount = 45 * M; s[1].amount = 115 * M }); [x, y] = S(jid); let k = rec(jid), j = await J(a, jid);
  ok(r.ok && x.amount === 45 * M && y.amount === 115 * M && k.total === 160 * M && k.sa === 45 * M && k.sh === JSON.stringify([[45 * M, 115 * M]]) && j.live === 160 * M && j.sb === 115 * M && !j.ask && /۱۶۰/.test(x.note), 'total and shares change together, the record follows, no question asked', [r, x, y, k, j]);
  await agree('after the amounts', a, b);
  r = await h.call('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid, rows: [{ ...CH, amount: 153 * M, due: h.today() }], by: 'م' }); ok(!r.ok && S(jid).length === 2 && S(jid)[0].amount === 45 * M, 'the first form sent again doubles nothing', r);
  r = await edit(x.id, (p, s) => { s[0].amount = 0; s[1].amount = 160 * M }); [x, y] = S(jid); ok(r.ok && x.st === 'del' && y.amount === 160 * M && y.st === 'wait' && rec(jid).sa === 0, 'a zero share is voided', [r, x, y]); await agree('after a zero share', a, b);
  r = await edit(y.id, (p, s) => { s[0].amount = 20 * M; s[1].amount = 140 * M }); [x, y] = S(jid); ok(r.ok && x.st === 'wait' && x.amount === 20 * M && x.grp === y.grp && y.amount === 140 * M && rec(jid).sa === 20 * M, 'and comes back with a share', [r, x, y]); await agree('after it came back', a, b);
  await surg(a, 6 * M); j = await J(a, jid); ok(j.ask && j.ask.move === 7 * M && j.ask.sa === 27 * M, 'a later change of the first file’s cost is asked from the typed split', j);
  r = await h.must('staff', 'rcmJoint', { op: 'resplit', jid, yes: 1, move: 7 * M, by: 'م' }); await agree('after a re-split', a, b);
  // ---- 4 a moved part: it stays, follows, and holds the share up
  r = await read(y.id); ok(r.shares[1].moved === -7 * M && r.shares[0].moved === 7 * M, 'the form knows what was moved', r.shares);
  before = dump(); r = await edit(x.id, (p, s) => { s[0].amount = 156 * M; s[1].amount = 4 * M }); ok(!r.ok && /تقسیم دوباره/.test(r.error) && /۷/.test(r.error) && dump() === before, 'a share cannot be less than what left it', r);
  r = await edit(x.id, p => { p.kind = 'cash' }); let T = h.sql(`select st, fol from pays where kind='tr' and grp like 'js-${jid}-%'`); [x, y] = S(jid); ok(r.ok && x.kind === 'cash' && y.st === 'ok' && !x.grp && !x.due && !x.payee && T.length === 2 && T.every(t => t.st === 'ok') && (await bal(a)).paid >= 37 * M && (await J(a, jid)).sa === 27 * M, 'cheque → cash: both received today, the moved part too', [r, x, T]); await agree('after cheque → cash', a, b);
  r = await edit(y.id, p => { Object.assign(p, CH, { due: due2, no: '100003' }) }); [x, y] = S(jid); T = h.sql(`select st, fol from pays where kind='tr' and grp like 'js-${jid}-%'`); ok(r.ok && y.st === 'wait' && x.grp && x.grp === y.grp && T.every(t => t.st === 'wait' && t.fol === x.grp), 'cash → cheque: both wait, linked again, the moved part follows', [r, x, T]); await agree('after cash → cheque', a, b);
  // ---- 3 cleared, bounced
  await h.travel(2); await h.must('accountant', 'paySet', { pid: x.id, st: 'ok', note: 'وصول' }); [x, y] = S(jid); const cd = x.cday; ok(y.st === 'ok' && y.cday === cd, 'the cheque clears in both files'); await agree('cleared', a, b); await h.travel(1);
  r = await edit(x.id, (p, s) => { p.amount = 170 * M; s[1].amount = 150 * M; p.payee = 'مریم بیرجندی' }, {}, 'accountant'); [x, y] = S(jid); ok(r.ok && x.st === 'ok' && y.st === 'ok' && y.amount === 150 * M && x.cday === cd && y.cday === cd && /مشترک/.test(y.note), 'a cleared cheque is corrected and stays cleared on its day', [r, x, y]); await agree('cleared and corrected', a, b);
  r = await edit(x.id, (p, s) => { s[0].amount = 0; s[1].amount = 170 * M }); ok(r.ok, 'a cleared cheque all to one file', r); r = await edit(y.id, (p, s) => { s[0].amount = 30 * M; s[1].amount = 140 * M }); [x, y] = S(jid); ok(r.ok && x.st === 'ok' && x.cday === cd, 'and divided again, with the same state and day', [r, x]); await agree('cleared and divided again', a, b);
  await h.must('accountant', 'paySet', { pid: y.id, st: 'bounce', note: 'برگشت' }); r = await edit(x.id, p => { p.no = '100004' }); [x, y] = S(jid); ok(r.ok && x.st === 'bounce' && y.st === 'bounce' && x.no === '100004' && y.no === '100004', 'a bounced cheque is corrected and stays bounced', [r, x, y]); await agree('bounced', a, b);
  r = await edit(x.id, p => { Object.assign(p, { kind: 'card', acct: 'K10' }) }); [x, y] = S(jid); ok(r.ok && x.st === 'ok' && y.st === 'ok' && !x.cday, 'a bounced cheque paid by card instead', [r, x]); await agree('bounced → card', a, b);
  r = await edit(x.id, p => { Object.assign(p, CH, { due: due2, no: '100005' }) }); ok(r.ok, 'card → a new cheque', r); await agree('card → cheque', a, b); await h.must('accountant', 'paySet', { pid: x.id, st: 'ok', note: 'وصول' }); await agree('it clears', a, b);
  r = await edit(y.id, p => { p.kind = 'cash' }); [x, y] = S(jid); ok(r.ok && x.st === 'ok' && y.st === 'ok' && !x.cday, 'a cleared cheque → cash', [r, x]); await agree('cleared → cash', a, b);
  r = await edit(y.id, p => { Object.assign(p, CH, { due: due2, no: '100006' }) }); ok(r.ok, 'cash → cheque again', r); await agree('cash → cheque again', a, b); [x, y] = S(jid);
  await h.must('accountant', 'paySet', { pid: x.id, st: 'del', note: 'اشتباه' }); [x, y] = S(jid); ok(x.st === 'del' && y.st === 'del', '«باطل» still voids both'); r = await read(x.id); ok(!r.ok && /باطل/.test(r.error), 'a voided payment is not corrected', r); await agree('voided', a, b);
  // ---- cash of a new pair: a file that had no share, method, date, refund, closed day
  { const c = await file('مشترک ج'), d = await file('مشترک د'), q = await joint(c, d, [{ kind: 'cash', amount: 10 * M }, { kind: 'cash', amount: 3 * M }]); ok(S(q).length === 1, 'the whole amount went to the first file');
    const g = await h.must('accountant', 'cashDay', { day: h.today() });
    r = await edit(S(q)[0].id, (p, s) => { p.amount = 12 * M; s[0].amount = 7 * M; s[1].amount = 5 * M }); let [u, v] = S(q); ok(r.ok && u.amount === 7 * M && v && v.plan === d && v.amount === 5 * M && v.st === 'ok' && v.at === u.at && v.name === 'مشترک د' && rec(q).total === 15 * M && rec(q).sa === 10 * M && (await bal(d)).paid === 5 * M, 'the other file gets its share', [r, u, v, rec(q)]);
    ok((await h.must('accountant', 'cashDay', { day: h.today() })).cashIn === g.cashIn + 2 * M, 'the cash box moves by the change of the total'); await agree('a new share', c, d);
    const yd = h.sql(`select date('${h.today()}','-1 day') d`)[0].d; r = await edit(v.id, p => { p.kind = 'card'; p.acct = 'K10'; p.pos = ''; return yd }); [u, v] = S(q); ok(r.ok && [u, v].every(z => z.kind === 'card' && z.meth === 'xfer' && z.acct === 'K10' && z.pos && new Date(Date.parse(z.at) + 3.5 * 36e5).toISOString().slice(0, 10) === yd), 'cash → card-to-card, a day earlier, in both files', [r, u, v]); await agree('card', c, d);
    r = await edit(v.id, () => h.sql(`select date('${h.today()}','+1 day') d`)[0].d); ok(!r.ok, 'a day in the future: refused', r); r = await edit(v.id, p => { p.kind = 'cash'; return h.today() }); ok(r.ok, 'back to cash today', r);
    // two at once
    const f0 = await read(u.id), one1 = no => h.call('staff', 'payEdit', { pid: u.id, pay: { ...f0.pay, amount: 12 * M + no }, joint: { v: f0.v, shares: [{ plan: c, amount: 7 * M + no }, { plan: d, amount: 5 * M }] }, reason: 'هم‌زمان', by: 'م' }), two = await Promise.all([one1(1), one1(2)]);
    ok(two.filter(z => z.ok).length === 1 && S(q)[0].ed === f0.v.split('|')[0].split(':').pop() * 1 + 1 && rec(q).total === S(q)[0].amount + 8 * M, 'two corrections at once: one is written, the other refused', [two, S(q)[0], rec(q)]);
    r = await edit(u.id, (p, s) => { p.amount = 12 * M; s[0].amount = 7 * M }); await agree('two at once', c, d);
    // a refund resting on the share of the second file
    await h.must('accountant', 'paySet', { pid: S(q, 2)[0].id, st: 'del', note: 'آزمون' }); await h.must('consultant', 'fx4Lost', { id: d, reason: 'انصراف' }).catch(() => { }); const rf = await h.call('consultant', 'fx4Refund', { id: d, amount: 4 * M, note: 'استرداد آزمون', by: 'م' });
    if (!rf.ok) { const { DatabaseSync } = await import('node:sqlite'), D = new DatabaseSync(h.sql('pragma database_list')[0].file); D.exec("insert into refunds (id,plan,name,amount,st,at) values ('rf-t','" + d + "','مشترک د'," + 4 * M + ",'open','" + new Date().toISOString() + "')"); D.close() }
    before = dump(); r = await edit(u.id, (p, s) => { s[0].amount = 9 * M; s[1].amount = 3 * M }); ok(!r.ok && /استرداد/.test(r.error) && /مشترک د/.test(r.error) && dump() === before, 'a refund of the other file holds its share up', r); r = await edit(u.id, p => { Object.assign(p, CH, { due: due2 }) }); ok(!r.ok && /استرداد/.test(r.error) && dump() === before, 'and it cannot turn into a waiting cheque', r);
    // closed cash day
    const cl = await h.must('accountant', 'cashClose', { day: h.today(), counted: String((await h.must('accountant', 'cashDay', { day: h.today() })).expected), opening: '0' }), e0 = h.sql(`select expected from cash where day='${h.today()}'`)[0].expected;
    before = dump(); for (const role of ['staff', 'accountant']) { r = await edit(u.id, (p, s) => { p.amount = 14 * M; s[1].amount = 7 * M }, {}, role); ok(!r.ok && /مدیر/.test(r.error) && dump() === before, 'a closed cash day: not ' + role, r) }
    r = await edit(u.id, (p, s) => { p.amount = 14 * M; s[1].amount = 7 * M }, {}, 'manager'); ok(r.ok && h.sql(`select expected from cash where day='${h.today()}'`)[0].expected === e0 + 2 * M && (await bal(d)).paid === 7 * M, 'the manager corrects it; the expected cash moves by the change', [r, cl]);
    // closed period
    await h.travel(1); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: h.sql(`select date('${h.today()}','-1 day') d`)[0].d } }); r = await edit(u.id, p => { p.note = 'یادداشت' }); ok(!r.ok && /دوره‌ی بسته/.test(r.error), 'a closed period: only the manager', r); r = await edit(u.id, p => { p.note = 'یادداشت' }, {}, 'manager'); ok(r.ok && S(q).every(z => /یادداشت$/.test(z.note)), 'the manager can', r); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: '' } });
    // the other file deleted
    r = await h.call('manager', 'm1Rep', { op: 'ptDel', id: c, by: 'مدیر' }); ok(r.ok, 'the first file is deleted', r); before = dump(); r = await read(v.id); ok(!r.ok && /حذف شده/.test(r.error), 'while it can still be restored the payment is not corrected on one side', r); }
  // a joint cheque in a closed period: the closed vouchers stay, the change is booked today
  { const c = await file('مشترک ه'), d = await file('مشترک و'), q = await joint(c, d, [{ ...CH, amount: 90 * M, due: h.today(), no: '200001' }]); await h.must('accountant', 'finSync', {}); await agree('a new cheque', c, d); const D0 = h.today(); await h.travel(2); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: D0 } });
    const book = () => JSON.stringify(h.sql(`select d.id, d.st, l.acc, l.party, l.dr, l.cr, l.live from fin_doc d join fin_line l on l.doc=d.id where d.day<='${D0}' order by d.id, l.id`)), B = book(); const u = S(q)[0];
    r = await edit(u.id, (p, s) => { s[0].amount -= 5 * M; s[1].amount += 5 * M }, {}, 'manager'); ok(r.ok, 'the manager divides it again', r); await agree('a cheque of a closed period', c, d); ok(book() === B, 'the closed period is exactly as it was'); }
} catch (e) { ok(false, 'exception', e.stack) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
