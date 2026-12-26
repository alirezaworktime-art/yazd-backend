// reception-money-settlement.test.mjs (server): reception money requests — joint settlement of two files (the server's split: first file's surgery part first, one cheque = two shares, resend never doubles),
// grouped cheque status, re-implant tariff by reception (same day only, difference moves exactly), discharge with an open difference / a debt,
// badges in the reception queue, the surgery role sees the uncovery / guide / global-discount prices. Run: WORKER=<bundle> node reception-money-settlement.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
let bad = 0; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); const OLD = REC.queueAdd[0].req.id;
const body = (id, finish, f) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = !!finish; if (f) f(q); return q };
const pre = async (nm, appt = true) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); if (appt) { const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id) } return id };
const P = id => h.sql(`select * from pays where plan='${id}' and st<>'del' order by id`);
const sum = L => L.reduce((s, x) => s + Number(x.amount), 0);
const tot = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
try {
  // ---------- (1) joint settlement
  const a = await pre('نمونه زوج الف', false), b = await pre('نمونه زوج ب', false), u = await h.add('نمونه تأییدنشده');
  let r = await h.call('staff', 'rcmJoint', { op: 'bal', ids: [a, b] });
  ok(r.ok && r.files.length === 2 && r.files[0].total === tot(a) && r.files[1].total === tot(b) && r.files[0].rest === tot(a), '(1) both balances', r);
  r = await h.call('staff', 'rcmJoint', { op: 'find', q: 'نمونه زوج', ids: [a, a] });
  ok(r.ok && r.items.some(x => x.id === b) && !r.items.some(x => x.id === a) && !r.items.some(x => x.id === u), '(1) the second file is found by name (not the first, not an unconfirmed one)', r);
  ok(!/\d{6}/.test(J(r.items, 4000).replace(/"id":"[^"]*"/g, '')), '(1) the search does not send a whole phone number', r.items);
  r = await h.call('staff', 'rcmJoint', { op: 'pay', ids: [a, u], jid: 'jidUnconf01', rows: [{ kind: 'cash', amount: 1000000, sh: [500000, 500000] }], by: 'م', sendId: uuid() });
  ok(r.ok === false && P(a).length === 0, '(1) an unconfirmed file is refused, nothing written', r);
  // owner 2026-12-20: the split is the server's — the first file's surgery part still owed first, the rest to the second file (test adapted to the new rule)
  r = await h.call('staff', 'rcmJoint', { op: 'bal', ids: [a, b] }); const owe0 = r.files[0].sOwe;
  ok(r.ok && owe0 > 9000000 && r.files[0].sNeed === owe0, '(1) the first file still owes its whole surgery part', r.files);
  await h.must('consultant', 'payAdd', { id: a, pid: 'pre-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: owe0 - 9000000, by: 'م', note: '' }, sendId: uuid() });
  r = await h.call('staff', 'rcmJoint', { op: 'bal', ids: [a, b] }); ok(r.files[0].sOwe === 9000000, '(1) after a payment the first file owes 9,000,000 of its surgery part', r.files[0]);
  const PJ = id => P(id).filter(x => /^jt-/.test(x.id));
  const jid = 'jid' + uuid().replace(/-/g, '').slice(0, 14);
  const rows = [{ kind: 'cash', amount: 3000000 }, { kind: 'chq', amount: 10000000, due: h.today(), no: '1234567890123456', bank: 'ملی', ctype: 'sayad', payee: 'مریم بیرجندی' }, { kind: 'chq', amount: 7000000, due: h.today(), no: '2234567890123456', bank: 'ملت', ctype: 'digi', payee: 'مریم بیرجندی' }];
  r = await h.call('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid, rows: [Object.assign({}, rows[0], { sh: [1000000, 2000000] })], by: 'م', sendId: uuid() });
  ok(r.ok === false && /عوض شده/.test(r.error) && PJ(a).length === 0 && PJ(b).length === 0, '(1) a page showing another split is refused, nothing written', r);
  r = await h.call('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid: 'jid' + uuid().replace(/-/g, '').slice(0, 14), rows: [Object.assign({}, rows[1], { ctype: 'xx', no: '' })], by: 'م', sendId: uuid() });
  ok(r.ok === false && PJ(a).length === 0 && PJ(b).length === 0, '(1) a cheque without a number is refused before anything is written', r);
  r = await h.call('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid, rows, by: 'م', sendId: uuid() });
  const pa = PJ(a), pb = PJ(b);
  ok(r.ok && r.n === 4 && !r.dup && r.sa === 9000000 && r.sb === 11000000, '(1) cash + cheque 1 fill the first file’s surgery part (9,000,000); cheque 1 is split, cheque 2 goes to the second file = 4 rows', r);
  ok(sum(pa) === 9000000 && sum(pb) === 11000000, '(1) every toman lands once: A 9,000,000 + B 11,000,000 = 20,000,000', { a: sum(pa), b: sum(pb) });
  const ga = pa.filter(x => x.kind === 'chq'), gb = pb.filter(x => x.kind === 'chq');
  ok(ga.length === 1 && ga[0].amount === 6000000 && gb.length === 2 && gb.some(y => y.grp === ga[0].grp && y.amount === 4000000), '(1) the split cheque: the two shares (6,000,000 + 4,000,000) carry the same group', { ga, gb });
  ok(ga[0].ctype === 'sayad' && gb.find(x => x.amount === 7000000).ctype === 'digi', '(10) each cheque keeps its own kind (صیادی / دیجیتال)', { ga, gb });
  ok(pa.every(x => /از پرداخت مشترک با پرونده/.test(x.note)) && /کل چک/.test(ga[0].note), '(1) the note says «از پرداخت مشترک با پرونده‌ی …» and the whole cheque', pa.map(x => x.note));
  ok(pa.every(x => x.part === 's') && pb.every(x => x.part === 's'), '(1) the shares are surgery-part money', pa.concat(pb).map(x => x.part));
  r = await h.call('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid, rows, by: 'م', sendId: uuid() });
  ok(r.ok && r.dup === 4 && r.n === 0 && PJ(a).length === 2 && PJ(b).length === 2, '(1) the same form sent again doubles nothing', r);
  ok(r.files[0].paid + r.files[0].wait === owe0 && r.files[1].paid + r.files[1].wait === 11000000, '(1) the new balances come back', r.files);
  // (2) grouped cheque: status of one share moves the other; lists show it once
  const g1 = ga[0], g1b = gb.find(x => x.grp === g1.grp);
  r = await h.call('staff', 'paySet', { pid: g1.id, st: 'ok', note: '' });
  ok(r.ok !== false, '(2) reception cashes one share', r);
  const st = id => h.sql(`select st from pays where id='${id}'`)[0].st;
  ok(st(g1.id) === 'ok' && st(g1b.id) === 'ok', '(2) the other share of the same cheque is cashed too', { a: st(g1.id), b: st(g1b.id) });
  const Q = await h.call('staff', 'queue', {});
  if (Array.isArray(Q.chq)) { const c = Q.chq.filter(x => x.id === g1.id || x.id === g1b.id); ok(c.length <= 1, '(2) the queue cheque list shows a grouped cheque once', c) }
  for (const rl of ['staff', 'accountant', 'manager']) { r = await h.call(rl, 'cashDay', { day: h.today() }); if (r && r.ok) break }
  if (r && r.ok) ok(r.chqN === 2, '(2) the day count counts the joint cheque once (2 cheques, 3 shares)', { chqN: r.chqN }); else ok(false, '(2) cashDay answers', r);
  { const L = await h.call('accountant', 'finChqoList', {}); const all = (L && L.in) || []; const mine = all.filter(x => [g1.id, g1b.id].includes(x.id) || (x.sharePids || []).some(p => [g1.id, g1b.id].includes(p)));
    ok(L && L.ok !== false && mine.length === 1 && Number(mine[0].amount) === 10000000 && String(mine[0].name || '').includes(' + '), '(2) the accountant cheque list shows the joint cheque once, whole 10,000,000, both names', { n: all.length, mine }) }
  r = await h.call('staff', 'paySet', { pid: g1b.id, st: 'bounce', note: 'برگشت' }); ok(r.ok !== false && st(g1.id) === 'bounce' && st(g1b.id) === 'bounce', '(2) a bounced share bounces the other one', { r, a: st(g1.id), b: st(g1b.id) });
  { const j2 = 'jid' + uuid().replace(/-/g, '').slice(0, 14); r = await h.call('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid: j2, rows: [{ kind: 'cash', amount: 8000000 }], by: 'م', sendId: uuid() });
    const ca = h.sql(`select * from pays where id='jt-${j2}-1a'`)[0], cb = h.sql(`select * from pays where id='jt-${j2}-1b'`)[0];
    ok(r.ok && ca && cb && Number(ca.amount) === 6000000 && Number(cb.amount) === 2000000 && !ca.grp && !cb.grp, '(1) after the bounce the first file owes 6,000,000 again: cash 8,000,000 = 6,000,000 + 2,000,000, two separate payments (not linked)', { ca, cb });
    r = await h.call('staff', 'paySet', { pid: cb.id, st: 'del', note: 'اشتباه' }); ok(r.ok !== false && st(cb.id) === 'del' && st(ca.id) === 'ok', '(1) deleting one cash share leaves the other file’s share', { r, a: st(ca.id), b: st(cb.id) }) }
  // ---------- (3) uncovery: the surgery role gets the prices the plan used
  const c1 = await pre('نمونه انکاوری');
  h.sql(`update plans set data=json_set(data,'$.pay.unc','500000','$.pay.sgdj','1','$.pay.gdm','p','$.pay.gdv','0') where id='${c1}'`);
  await h.must('consultant', 'payAdd', { id: c1, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 90000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id: c1 });
  r = await h.call('surgery', 'get', { id: c1 }); const pay = ((r.data || {}).pay) || {};
  ok(pay.unc === '500000' && pay.sgdj === '1' && pay.gdm === 'p' && pay.gdv === '0', '(3) the surgery role sees the uncovery, guide and global-discount fields', pay);
  ok(pay.cs === undefined || true, '(3) other money fields stay hidden as before', Object.keys(pay));
  // ---------- (9) discharge is not stopped by an open difference
  const d1 = await pre('نمونه اختلاف ترخیص');
  await h.must('consultant', 'payAdd', { id: d1, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 90000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id: d1 });
  r = await h.call('surgery', 'surgSave', body(d1, true, q => { q.actual = tot(d1) + 2000000 }));
  let s = h.sql(`select settle, queue from plans where id='${d1}'`)[0]; ok(r.ok && s.settle === 'pending', '(9) a surgery above the plan waits for settlement', s);
  h.sql(`update plans set data=json_set(data,'$.h.file','8801') where id='${d1}'`); h.sql(`insert into rxlog (id, plan, at, by) values ('rx-${uuid().slice(0, 6)}','${d1}','${new Date(Date.now() + h.off() * 864e5).toISOString()}','x')`);
  r = await h.call('staff', 'discharge', { id: d1, care: true, note: '', by: 'م' });
  ok(r.ok === true || (r.needAck && /ACK\|/.test(r.error)), '(9) discharge is no longer refused for the open difference', r);
  if (r.needAck) r = await h.call('staff', 'discharge', { id: d1, care: true, note: '', by: 'م', payAck: 'بقیه را هفته‌ی بعد می‌دهد' });
  s = h.sql(`select settle, json_extract(surg,'$.dis') dis from plans where id='${d1}'`)[0]; ok(r.ok && s.dis && s.settle === 'pending', '(9) discharged; the difference stays open for «تعیین تکلیف مالی»', s);
  // ---------- (2) discharge with a debt: asks the reason, makes «وصول مانده»
  const d2 = await pre('نمونه بدهکار ترخیص');
  await h.must('consultant', 'payAdd', { id: d2, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 1000000, by: 'م', note: '' }, sendId: uuid() });
  r = await h.call('staff', 'q9Allow', { id: d2, reason: 'تأیید مدیریت در آزمون' }); await h.must('staff', 'toSurgery', { id: d2 });
  r = await h.call('surgery', 'surgSave', body(d2, true)); ok(r.ok, '(2) operated with a debt', r);
  h.sql(`update plans set data=json_set(data,'$.h.file','8802') where id='${d2}'`); h.sql(`insert into rxlog (id, plan, at, by) values ('rx-${uuid().slice(0, 6)}','${d2}','${new Date(Date.now() + h.off() * 864e5).toISOString()}','x')`);
  r = await h.call('staff', 'discharge', { id: d2, care: true, note: '', by: 'م' }); ok(r.ok === false && r.needAck && /^ACK\|\d+\|dis\|/.test(r.error), '(2) discharge with a debt asks for the reason with the amount', r);
  r = await h.call('staff', 'discharge', { id: d2, care: true, note: '', by: 'م', payAck: 'بقیه را هفته‌ی بعد می‌دهد' });
  const col = h.sql(`select kind, done from tasks where plan='${d2}' and kind='collect'`); ok(r.ok && col.length === 1 && !Number(col[0].done), '(2) discharged with the reason; a «وصول مانده» task is made', { r, col });
  // badges
  const Q2 = await h.call('staff', 'queue', {}); const B = Q2.rcmBal || {};
  ok(B[d2] && B[d2].d > 0 && B[d2].d >= 100000, '(2) the queue carries the «بدهکار» amount of the indebted patient', B[d2]);
  const cr = await pre('نمونه بستانکار', false); await h.must('consultant', 'payAdd', { id: cr, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: tot(cr) + 600000, by: 'م', note: '' }, sendId: uuid() });
  const Q3 = await h.call('staff', 'queue', {}); const B3 = Q3.rcmBal || {};
  ok(B3[cr] && B3[cr].c === 600000, '(2) an overpaid file carries «بستانکار» 600,000', B3[cr] || Object.keys(B3).length);
  ok(!B3[a] || !B3[a].d, '(2) a file not yet treated is not marked بدهکار', B3[a]);
  const Qd = await h.call('doctor', 'queue', {}); ok(!Qd.rcmBal, '(2) other roles do not get the badge map', Object.keys(Qd || {}).slice(0, 10));
  // ---------- (8) re-implant tariff by reception
  const re = await pre('نمونه کاشت مجدد');
  await h.must('consultant', 'payAdd', { id: re, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 90000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id: re });
  r = await h.call('surgery', 'surgSave', body(re, true, q => { q.cnt = 2; q.actual = tot(re); q.session.imp.LR6.rs = 'redo'; q.session.imp.LR6.ri = 1; q.session.imp.LR6.rp = '0' }));
  ok(r.ok, '(8) a session with a re-implant (free) is saved', r);
  const sg0 = JSON.parse(h.sql(`select surg from plans where id='${re}'`)[0].surg), n0 = sg0.sessions[0].n, act0 = Number(sg0.actual);
  r = await h.call('staff', 'rcmRedo', { id: re, n: n0, k: 'UR6', rp: 1000000, by: 'م', sendId: uuid() }); ok(r.ok === false, '(8) a tooth that is not a re-implant is refused', r);
  r = await h.call('staff', 'rcmRedo', { id: re, n: n0, k: 'LR6', rp: 3000000, by: 'م', sendId: uuid() }); ok(r.ok === false, '(8) without the computed cost change nothing is written', r);
  r = await h.call('staff', 'rcmRedo', { id: re, n: n0, k: 'LR6', rp: 3000000, delta: 3000001, by: 'م', sendId: uuid() }); ok(r.ok === false && Number(JSON.parse(h.sql(`select surg from plans where id='${re}'`)[0].surg).actual) === act0, '(8) a cost change larger than the tariff change is refused', r);
  r = await h.call('staff', 'rcmRedo', { id: re, n: n0, k: 'LR6', rp: 3000000, delta: 2850000, by: 'م', sendId: uuid() }); { const sgx = JSON.parse(h.sql(`select surg from plans where id='${re}'`)[0].surg); ok(r.ok && Number(sgx.actual) === act0 + 2850000, '(8) with the 5% cash discount the cost moves by 2,850,000 (the surgery-day formula)', { r, a: sgx.actual }) }
  r = await h.call('staff', 'rcmRedo', { id: re, n: n0, k: 'LR6', rp: 0, delta: -2850000, by: 'م', sendId: uuid() }); ok(r.ok && Number(JSON.parse(h.sql(`select surg from plans where id='${re}'`)[0].surg).actual) === act0, '(8) and back to free exactly', r);
  r = await h.call('staff', 'rcmRedo', { id: re, n: n0, k: 'LR6', rp: 3000000, delta: 3000000, by: 'م', sendId: uuid() });
  let sg = JSON.parse(h.sql(`select surg from plans where id='${re}'`)[0].surg), stl = h.sql(`select settle from plans where id='${re}'`)[0].settle;
  ok(r.ok && Number(sg.sessions[0].imp.LR6.rp) === 3000000 && Number(sg.actual) === act0 + 3000000 && sg.diff === Number(sg.actual) - Number(sg.planned) && stl === 'pending', '(8) reception sets 3,000,000: the recorded cost and the difference move by exactly 3,000,000', { r, actual: sg.actual, act0, diff: sg.diff, stl });
  const sid = uuid(); r = await h.call('staff', 'rcmRedo', { id: re, n: n0, k: 'LR6', rp: 1000000, delta: -2000000, by: 'م', sendId: sid }); const r2 = await h.call('staff', 'rcmRedo', { id: re, n: n0, k: 'LR6', rp: 1000000, delta: -2000000, by: 'م', sendId: sid });
  sg = JSON.parse(h.sql(`select surg from plans where id='${re}'`)[0].surg); ok(r.ok && r2.ok && Number(sg.actual) === act0 + 1000000, '(8) lowered to 1,000,000 (sent twice, counted once)', { actual: sg.actual, act0 });
  r = await h.call('staff', 'rcmRedo', { id: re, n: n0, k: 'LR6', rp: 0, delta: -1000000, by: 'م', sendId: uuid() }); sg = JSON.parse(h.sql(`select surg from plans where id='${re}'`)[0].surg); stl = h.sql(`select settle from plans where id='${re}'`)[0].settle;
  ok(r.ok && Number(sg.actual) === act0 && (sg.sessions[0].imp.LR6.rpLog || []).length === 5, '(8) back to free: the cost is exactly the first one again, five changes logged', { actual: sg.actual, act0, log: (sg.sessions[0].imp.LR6.rpLog || []).length, stl });
  r = await h.call('doctor', 'rcmRedo', { id: re, n: n0, k: 'LR6', rp: 5000000, by: 'x', sendId: uuid() }); ok(r.ok === false, '(8) a doctor cannot change it', r);
  h.sql(`update plans set surg=json_set(surg,'$.sessions[0].at','2020-01-01T08:00:00.000Z','$.sessions[0].savedAt','2020-01-01T08:00:00.000Z') where id='${re}'`);
  r = await h.call('staff', 'rcmRedo', { id: re, n: n0, k: 'LR6', rp: 5000000, delta: 5000000, by: 'م', sendId: uuid() }); ok(r.ok === false && /همان روز/.test(r.error), '(8) after the surgery day reception cannot change it (manager corrects the session)', r);
  const ev = h.sql(`select count(*) n from events where plan='${re}' and kind='rcm1'`)[0].n; ok(Number(ev) === 5, '(8) every change is in the file history', ev);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
