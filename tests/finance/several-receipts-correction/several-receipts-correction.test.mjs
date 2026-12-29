// several-receipts-correction.test.mjs (server; owner, 2026-12-29): «ثبت همه» of the receipts sheet = payEdit op 'many': several receipts of one file with one reason, all of them or none.
// 1 a card, a card and a cheque together: rows, history, patient history, balances, ledger; 2 one refused → nothing written, every refused one named; 3 the same request again (same
// sendId, or a new one after a lost answer) never corrects twice; 4 refunds are judged by the sum; 5 joint shares, two receipts of one joint payment; 6 closed cash day and closed period; 7 roles
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/several-receipts-correction/several-receipts-correction.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
const h = await A.start(), M = 1e6; let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const file = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const bal = async id => (await h.must('staff', 'get', { id })).bal, row = id => h.sql(`select * from pays where id='${id}'`)[0];
const dump = () => JSON.stringify([h.sql('select * from pays order by id'), h.sql('select * from joint_pay order by jid'), h.sql('select * from pay_hist order by id'), h.sql('select * from cash order by day'), h.sql("select id from events where kind='payEdit' order by id")]);
const pay = async (id, amount, x = {}) => (await h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '', ...x }, sendId: uuid() })).id;
const ver = p => [p.st || '', p.upd || '', Number(p.ed) || 0].join(':');
/* a changed row as the page sends it */
const R = (pid, x = {}, day) => { const p = row(pid); return { pid, v: ver(p), day, pay: { kind: p.kind, part: p.part, amount: p.amount, pos: p.pos, acct: p.acct, due: p.due, no: p.no, bank: p.bank, ctype: p.ctype, payee: p.payee, note: p.note, ...x } } };
const J = async (pid, f) => { const r = await h.must('staff', 'payEdit', { op: 'joint', pid }), p = { ...r.pay }, sh = r.shares.map(s => ({ plan: s.plan, amount: s.amount })); f(p, sh); return { pid, v: '', pay: p, joint: { v: r.v, shares: sh } } };
const many = (id, rows, x = {}, role = 'staff') => h.call(role, 'payEdit', { op: 'many', id, rows, reason: 'مبلغ‌ها اشتباه تایپ شده بود', by: 'منشی نمونه', sendId: uuid(), ...x });
const one = q => Number(h.sql(q)[0].s) || 0;
const agree = async (m, ...ids) => { await h.must('accountant', 'finSync', {}); await new Promise(r => setTimeout(r, 5100)); await h.must('accountant', 'finSync', {}); const x = [], net = w => one(`select coalesce(sum(l.dr)-sum(l.cr),0) s from fin_line l join fin_doc t on t.id=l.doc where l.live=1 and t.src in ('pay','pchq','pchr') and l.${w}`);
  for (const id of ids) { const p = one(`select coalesce(sum(amount),0) s from pays where plan='${id}' and st in ('ok','wait')`), b = await bal(id); if (-net(`acc='1106' and l.party='p:${id}'`) !== p || b.paid + b.wait !== p) x.push([id, net(`acc='1106' and l.party='p:${id}'`), p, b.paid, b.wait]) }
  const cash = one("select coalesce(sum(amount),0) s from pays where kind='cash' and st='ok'"); if (net("acc='1101'") !== cash) x.push(['1101', net("acc='1101'"), cash]); ok(!x.length, m + ': ledger, cash box and balances agree', x) };
try {
  await h.must('staff', 'posList'); const pos = h.sql("select id from fin_bank where kind='pos' and id<>'pos-main' limit 2").map(x => x.id);
  const id = await file('بیمار سه دریافتی'), c1 = await pay(id, 5 * M, { kind: 'card', pos: pos[0] }), c2 = await pay(id, 43 * M, { kind: 'card', pos: pos[0] }), q = await pay(id, 111600000, { kind: 'chq', due: h.today(), no: '445566', bank: 'ملت', ctype: 'sayad', payee: 'نگارین' });
  // ---- 1
  const rows = [R(c1, { amount: 6 * M, pos: pos[1] }), R(c2, { amount: 40 * M, kind: 'cash', pos: '' }), R(q, { amount: 113600000, no: '445577' })], sendId = uuid();
  let r = await many(id, rows, { sendId }), b = await bal(id);
  ok(r.ok && r.n === 3 && row(c1).amount === 6 * M && row(c1).pos === pos[1] && row(c2).kind === 'cash' && row(c2).amount === 40 * M && row(q).amount === 113600000 && row(q).no === '445577' && row(q).st === 'wait', 'three receipts are corrected with one request', r);
  ok(b.paid === 46 * M && b.wait === 113600000, 'the balance follows', b);
  let H = h.sql(`select * from pay_hist where plan='${id}' order by at`); ok(H.length === 3 && H.every(x => x.act === 'edit' && x.reason === 'مبلغ‌ها اشتباه تایپ شده بود' && x.by === 'منشی نمونه' && x.role === 'staff') && JSON.parse(H.find(x => x.pid === q).old).amount === 111600000 && h.sql(`select id from events where plan='${id}' and kind='payEdit'`).length === 3 && [c1, c2, q].every(x => row(x).ed === 1), 'each one has its own history with who, why and the version before', H);
  await agree('after three corrections', id);
  // ---- 3 again
  let before = dump(); r = await many(id, rows, { sendId }); ok(r.ok && r.n === 3 && dump() === before, 'the same request again answers the same and writes nothing', r);
  r = await many(id, rows); ok(r.ok && r.same && dump() === before, 'sent again under a new id after a lost answer: already so, nothing written', r);
  r = await many(id, [{ ...rows[0], pay: { ...rows[0].pay, amount: 9 * M } }]); ok(!r.ok && r.refused.length === 1 && /هم‌زمان تغییر/.test(r.refused[0].error) && dump() === before, 'a form read before another correction is refused', r);
  // ---- 2 one refused, nothing written
  r = await many(id, [R(c1, { amount: 7 * M }), R(q, { due: '' }), R(c2, { amount: 0 })]); ok(!r.ok && /هیچ اصلاحی ثبت نشد/.test(r.error) && r.refused.length === 2 && r.refused.map(x => x.pid).sort().join() === [q, c2].sort().join() && r.refused.every(x => x.error) && dump() === before, 'two of three refused: both are named, the good one is not written either', r);
  r = await many(id, [R(c1, { amount: 7 * M })], { reason: '' }); ok(!r.ok && /دلیل/.test(r.error) && dump() === before, 'no reason: refused', r);
  r = await many(id, [R(c1, { amount: 7 * M }), R(c1, { amount: 8 * M })]); ok(!r.ok && dump() === before, 'one receipt twice in a request: refused', r); r = await many(id, []); ok(!r.ok && dump() === before, 'an empty request: refused', r);
  const other = await file('بیمار دیگر'), o1 = await pay(other, 3 * M); before = dump(); r = await many(id, [R(c1, { amount: 7 * M }), R(o1, { amount: 4 * M })]); ok(!r.ok && /از این پرونده نیست/.test(r.refused[0].error) && dump() === before, 'a receipt of another file: refused', r);
  r = await many(id, [R(c1, {}), R(c2, { amount: 41 * M })]); ok(r.ok && r.n === 1 && row(c1).ed === 1 && row(c2).amount === 41 * M, 'an unchanged one beside a changed one is left alone', r);
  // ---- 4 refunds: judged by both corrections together
  const paid = (await bal(id)).paid, now = new Date().toISOString(); h.sql(`insert into refunds (id, plan, name, amount, st, at) values ('rf-t','${id}','x',${paid - M},'open','${now}')`);
  before = dump(); r = await many(id, [R(c2, { amount: 31 * M }), R(c1, { amount: 7 * M })]); ok(!r.ok && /استرداد/.test(r.error) && dump() === before, 'the money left is less than the refund: refused, nothing written', r);
  r = await many(id, [R(c2, { amount: 31 * M }), R(c1, { amount: 16 * M })]); ok(r.ok && r.n === 2 && (await bal(id)).paid === paid, 'one lower and one higher by the same amount: accepted', r); h.sql("delete from refunds where id='rf-t'");
  r = await h.call('staff', 'payEdit', { pid: c1, pay: R(c1, { amount: 6 * M }).pay, reason: 'یکی مثل قبل', by: 'م', sendId: uuid() }); ok(r.ok && r.pay.amount === 6 * M && row(c1).ed === 3, 'the correction of one receipt works as before', r);
  await agree('after the refund', id);
  // ---- 5 joint payment with two receipts, together with a receipt of the file alone
  const a = await file('مشترک یک'), z = await file('مشترک دو'), jid = 'severalrows001', own = await pay(a, 10 * M); await h.must('staff', 'rcmJoint', { op: 'pay', ids: [a, z], jid, by: 'م', sendId: uuid(), rows: [{ kind: 'cash', amount: 60 * M }, { kind: 'chq', amount: 80 * M, due: h.today(), no: '99', bank: 'ملت', ctype: 'sayad' }] });
  const live = (n, plan) => h.sql(`select * from pays where id like 'jt-${jid}-${n}%' and plan='${plan}' and st<>'del'`)[0], rec = () => h.sql(`select * from joint_pay where jid='${jid}'`)[0];
  const S = [0, 1].map(k => [a, z].map(p => Number((live(k + 1, p) || {}).amount) || 0)), f = [1, 2].map(n => (live(n, a) || live(n, z)).id);
  r = await many(a, [await J(f[0], (p, s) => { p.amount += 2 * M; s[1].amount += 2 * M }), await J(f[1], (p, s) => { p.amount += 3 * M; s[1].amount += 3 * M; p.no = '100' }), R(own, { amount: 11 * M })]);
  /* a share that is only in the other file is not a receipt of this one */
  if (!live(2, a)) { ok(!r.ok && r.refused.some(x => /از این پرونده نیست/.test(x.error)), 'a joint cheque without a share here is not corrected from here', r); r = await many(z, [await J(live(1, z).id, (p, s) => { p.amount += 2 * M; s[1].amount += 2 * M }), await J(live(2, z).id, (p, s) => { p.amount += 3 * M; s[1].amount += 3 * M; p.no = '100' })]); await h.must('staff', 'payEdit', { pid: own, pay: R(own, { amount: 11 * M }).pay, reason: 'آزمون', by: 'م' }) }
  ok(r.ok && live(1, z).amount === S[0][1] + 2 * M && live(2, z).amount === S[1][1] + 3 * M && row(own).amount === 11 * M && rec().total === 145 * M && rec().sh === JSON.stringify([[S[0][0], S[0][1] + 2 * M], [S[1][0], S[1][1] + 3 * M]]) && rec().sa === S[0][0] + S[1][0], 'two receipts of one joint payment at once: both files and the record of the split are right', [r, rec(), S]);
  await agree('after the joint payment', a, z);
  { const x = await J(live(1, z).id, (p, s) => { p.amount += M; s[1].amount += M }), y = await J(live(2, z).id, p => { p.no = '101' }); h.sql(`insert into pays (id, plan, name, kind, part, amount, st, at, grp, fol) values ('mv1','${a}','x','tr','s',${M},'ok','${now}','js-${jid}-1',''),('mv2','${z}','x','tr','s',${-M},'ok','${now}','js-${jid}-1','')`); before = dump();
    r = await many(z, [x, y]); ok(!r.ok && r.refused.length === 2 && /یکی‌یکی/.test(r.refused[0].error) && dump() === before, 'after a re-split its receipts are corrected one after the other', r); r = await many(z, [y]); ok(r.ok && r.n === 1, 'one of them goes', r); h.sql("delete from pays where id in ('mv1','mv2')") }
  // ---- 6 a closed cash day, then a closed period
  const cid = await file('بیمار روز بسته'), k1 = await pay(cid, 5 * M), k2 = await pay(cid, 7 * M), day = h.today(), sum = one("select sum(amount) s from pays where kind='cash' and st='ok'"); await h.must('accountant', 'cashClose', { day, counted: sum, opening: 0, note: '' });
  const C0 = h.sql(`select * from cash where day='${day}'`)[0]; before = dump(); r = await many(cid, [R(k1, { amount: 6 * M }), R(k2, { amount: 9 * M })]); ok(!r.ok && r.refused.length === 2 && r.refused.every(x => /بسته شده/.test(x.error)) && dump() === before, 'a closed cash day: reception is refused, nothing written', r);
  r = await many(cid, [R(k1, { amount: 6 * M }), R(k2, { amount: 9 * M })], {}, 'manager'); const C1 = h.sql(`select * from cash where day='${day}'`)[0]; ok(r.ok && C0 && C1.expected === C0.expected + 3 * M && C1.counted === C0.counted && C1.diff === C1.counted - C1.expected, 'the manager may: the expected cash of the day moves by both', [r, C0, C1]);
  h.sql('delete from cash'); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: day } }); before = dump(); r = await many(cid, [R(k1, { amount: 5 * M })]); ok(!r.ok && /دوره‌ی بسته/.test(r.refused[0].error) && dump() === before, 'a closed period: refused', r); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: '' } });
  // ---- 7
  before = dump(); for (const role of ['consultant', 'surgery', 'doctor']) { r = await many(cid, [R(k1, { amount: 5 * M })], {}, role); ok(!r.ok && dump() === before, role + ' cannot', r) } r = await many(cid, [R(k1, { amount: 5 * M })], {}, 'accountant'); ok(r.ok, 'the accountant can', r);
  const L = h.sql("select info from audit where action='payEdit' order by n").map(x => JSON.parse(x.info)).filter(x => x.pays); ok(L[0] && L[0].pays.n === 3 && L[0].pays.sum === 159600000, 'the change log of the manager says how many and how much', L[0]);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
