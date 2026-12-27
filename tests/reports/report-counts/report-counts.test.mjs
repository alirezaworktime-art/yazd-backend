// report-counts.test.mjs (server): the counts of the management and stock reports follow the records themselves.
// 1) «عملکرد افراد»: payments per person = the live payments that person recorded (a resend once, a voided one not, a joint payment too)
// 2) one cheque for two files is one cheque in the cheque and payment-method reports   3) attendance: days, not in / out pairs
// 4) laboratory: work type, then the order's purpose, never the material   5) waiting for surgery and fixture forecast after a removed implant
// 6) stock reconciliation: re-implant, replaced and loan fixtures agree; a real difference is still shown   7) a paper file is on its real day
// 8) planned / used: a brand corrected back is not «used»
// Run: node scripts/run-test.mjs tests/reports/report-counts/report-counts.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
import { DatabaseSync } from 'node:sqlite';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const file = h.sql('PRAGMA database_list')[0].file, put = (q, ...a) => { const d = new DatabaseSync(file); try { d.prepare(q).run(...a) } finally { d.close() } };
const dd = n => new Date(Date.parse(h.today()) + n * 864e5).toISOString().slice(0, 10);
const mr = (kind, from, to, x) => h.must('manager', 'mgrReport', { kind, from, to, ...x }), inv = (kind, from, to, p) => h.must('manager', 'invReport', { kind, from, to, f: {}, p: p || {} });
const pay = (role, id, pid, p, sendId = uuid()) => h.must(role, 'payAdd', { id, pid, pay: { kind: 'cash', pos: '', acct: '', part: 's', by: 'م', note: '', ...p }, sendId });
const conf = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id };
const mk = async name => { const id = await conf(name), tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id); await pay('consultant', id, 'x-' + uuid(), { amount: 60000000 }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, imp) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.cnt = 2; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = false; q.dupOk = 1;
  if (imp) { const m0 = q.session.imp; q.session.imp = {}; for (const k of Object.keys(imp)) q.session.imp[k] = Object.assign({}, m0[k] || m0.LR6, imp[k]); q.session.s.imp.sel = Object.keys(imp); q.session.s.ext.sel = []; q.session.st = {} } return q };
const surg = async (id, name, imp) => { if (h.state(id).queue !== 'surgery') await h.must('staff', 'toSurgery', { id }); const r = await h.call('surgery', 'surgSave', body(id, name, imp)); if (!r.ok) throw new Error('surgSave ' + J(r)) };
try {
  const d0 = h.today();
  /* ---- 1) payments per person ---- */
  const A = await conf('بیمار الف'), B = await conf('بیمار ب'), sid = uuid(), pid = 'x-' + uuid();
  for (const s of [sid, sid, uuid()]) await pay('accountant', A, pid, { amount: 7000000 }, s);
  const who = async () => { const a = (await mr('perf', d0, d0)).rows, b = (await h.must('manager', 'perf', { from: d0, to: d0 })).people; return n => { const x = a.find(r => r.k === n) || {}, y = b.find(r => r.name === n) || { acts: {} }; return [x.pay || 0, x.paysum || 0, y.acts.payAdd || 0, y.pay || 0] } };
  let W = await who(); ok(J(W('حسابدار تست')) === J([1, 7000000, 1, 7000000]), 'a payment sent three times is one payment of 7,000,000 in both performance reports', W('حسابدار تست'));
  const v = 'x-' + uuid(); await pay('accountant', A, v, { amount: 50000000 }); W = await who(); ok(W('حسابدار تست')[1] === 57000000, 'a second payment is added', W('حسابدار تست'));
  await h.must('accountant', 'paySet', { pid: v, st: 'del' }); W = await who(); ok(J(W('حسابدار تست')) === J([1, 7000000, 1, 7000000]), 'a voided payment is not counted', W('حسابدار تست'));
  const S0 = W('رمز مشترک پذیرش');
  await h.must('staff', 'rcmJoint', { op: 'pay', ids: [A, B], jid: 'jid' + uuid().replace(/-/g, '').slice(0, 14), rows: [{ kind: 'chq', amount: 60000000, due: d0, no: '123456', bank: 'ملی', ctype: 'sayad', payee: 'clinic' }], by: 'م', sendId: uuid() });
  const shares = h.sql("select id, amount, grp from pays where kind='chq' and st<>'del'"); ok(shares.length === 2 && shares[0].grp && shares[0].grp === shares[1].grp, 'the joint cheque is two shares', shares);
  W = await who(); { const S1 = W('رمز مشترک پذیرش'); ok(J(S1.map((x, i) => x - S0[i])) === J([1, 60000000, 1, 60000000]), 'a joint payment counts once with its whole amount for the desk', [S0, S1]) }
  /* ---- 2) one cheque ---- */
  let c = (await mr('chq', d0, d0)).rows[0]; ok(c.n === 1 && c.waitn === 1 && c.sum === 60000000 && c.wait === 60000000, 'cheque report: one waiting cheque of 60,000,000', c);
  { const f = await h.must('accountant', 'finDash', { months: [] }); ok(J(f).includes('"n":1,"s":60000000'), 'accountant dashboard: one cheque due', f) }
  await h.must('accountant', 'paySet', { pid: shares[0].id, st: 'ok' });
  c = (await mr('chq', d0, d0)).rows[0]; ok(c.n === 1 && c.okn === 1 && c.ok === 60000000 && !c.waitn, 'cheque report: one cashed cheque', c);
  { const p = await mr('paym', d0, d0), k = p.kinds.find(x => x.k === 'chq'); ok(k.n === 1 && k.sum === 60000000 && p.parts.reduce((a, x) => a + x.n, 0) === p.kinds.reduce((a, x) => a + x.n, 0), 'payment methods: one cheque', p) }
  /* ---- 3) attendance ---- */
  { const at = (u, day, i, o) => put('INSERT INTO att (id,uid,name,role,day,inAt,outAt,inIp,outIp) VALUES (?,?,?,?,?,?,?,?,?)', uuid(), u, u, 'staff', day, day + 'T' + i + ':00.000Z', o ? day + 'T' + o + ':00.000Z' : '', '', '');
    const d1 = dd(-40), d2 = dd(-39); at('ح۱', d1, '04:30', '08:30'); at('ح۱', d1, '12:30', '16:30'); at('ح۱', d2, '04:30', '08:30'); at('ح۲', d1, '04:30', '08:30'); at('ح۲', d1, '12:30', '');
    const R = (await mr('att', d1, d2)).rows, x = R.find(r => r.name === 'ح۱'), y = R.find(r => r.name === 'ح۲');
    ok(x.days === 2 && x.hrs === 12 && x.avg === 6 && x.noout === 0, 'attendance: two days, 12 hours, 6 a day', x); ok(x.inm === 480 && x.outm === 960, 'attendance: first arrival and last departure of each day', x);
    ok(y.days === 1 && y.avg === 4 && y.noout === 1 && y.outm === null, 'attendance: an open last pair is a day without an exit', y) }
  /* ---- 4) laboratory ---- */
  { const lab = data => put('INSERT INTO labs (id,plan,name,st,data,due,created,upd,log) VALUES (?,?,?,?,?,?,?,?,?)', uuid(), '', '', 'new', JSON.stringify(data), '', dd(-60) + 'T08:00:00.000Z', dd(-60) + 'T08:00:00.000Z', '[]');
    lab({ for: 'deliv', type: '', mat: 'زیرکونیا', teeth: ['UR6', 'LR6'] }); lab({ for: 'deliv', type: '', mat: 'زیرکونیا', wt: 'روکش زیرکونیا', teeth: ['UR6'] }); lab({ for: 'tryin', type: 'تک', mat: 'زیرکونیا', wt: 'رزین', teeth: ['UR6'] });
    const K = (await mr('lab', dd(-61), dd(-59))).kinds.map(x => x.k).sort(); ok(J(K) === J(['رزین', 'روکش زیرکونیا', 'کار نهایی'].sort()), 'laboratory: the chosen work type, else the purpose of the order', K) }
  /* ---- 5, 6) surgery: C has UR6 + LR6 in the plan ---- */
  const wait = async id => { const r = await mr('cl15wait'); return r.rows.concat(r.booked).find(x => x.id === id) || null }, fore = async id => { const r = await inv('fore', d0, d0, { n: 60 }); return r.appts.find(x => x.plan === id) || null };
  const rc = async (id, from = d0, to = h.today()) => (await inv('recon', from, to)).rows.filter(x => x.ref === id).map(x => [x.st, x.tooth, x.day].join(' '));
  const NC = 'بیمار پ', C = await mk(NC); await surg(C, NC, { LR6: {} }); let w = await wait(C); ok(w && w.plan === 2 && w.placed === 1 && w.left === 1, 'waiting: one of two placed', w);
  const ND = 'بیمار ت', D = await mk(ND); await surg(D, ND, { UR6: {}, LR6: {} }); ok(await wait(D) === null, 'waiting: both placed = off the list');
  const NE = 'بیمار ث', E = await mk(NE); await surg(E, NE, { UR6: { src: 'loan' }, LR6: { rs: 'fail', rep: 1 } });
  ok((await rc(E)).length === 0, 'reconciliation: a loan fixture and a fixture replaced in the same session agree with the store', await rc(E));
  ok(await wait(E) === null, 'waiting: failed and replaced in the same session = placed');
  await h.travel(1);
  await surg(C, NC, { LR6: { rs: 'fail', rep: 0 } }); w = await wait(C); ok(w && w.placed === 0 && w.left === 2, 'waiting: a removed implant is not a second placed one', w);
  await surg(D, ND, { LR6: { rs: 'redo', ri: 1, rp: 0, d: '5' } }); ok((await rc(D)).length === 0, 'reconciliation: a tooth implanted again on another day agrees with the store', await rc(D)); ok(await wait(D) === null, 'waiting: a re-implant does not bring the file back');
  await surg(D, ND, { LR6: { rs: 'fail', rep: 0 } }); w = await wait(D); ok(w && w.left === 1, 'waiting: the only removed tooth is to be placed again', w);
  await h.appt(D, ND, 'surg', dd(5)); let f = await fore(D); ok(f && f.n === 1, 'forecast: the removed tooth needs one fixture for the booked surgery', f);
  await surg(D, ND, { LR6: { rs: 'redo', ri: 1, rp: 0 } }); ok(await wait(D) === null, 'waiting: placed again = off the list');
  if (!h.appts(D).some(a => a.st === 'set' && a.kind === 'surg')) await h.appt(D, ND, 'surg', dd(6)); f = await fore(D); ok(f === null, 'forecast: placed again needs nothing', f);
  ok((await rc(D)).length === 0, 'reconciliation: three fixtures for one tooth agree', await rc(D));
  { const m = h.sql(`select id from inv_moves where ref='${D}' and note like '%LR6%' and item in (select id from inv_items where kind='fix') order by at desc limit 1`)[0]; put('DELETE FROM inv_moves WHERE id=?', m.id); const r = await rc(D); ok(r.length === 1 && /^miss LR6/.test(r[0]), 'reconciliation: a stock row that is really missing is still shown', r) }
  /* ---- 7) paper file ---- */
  { const day = dd(-44), arc = (id, day) => h.must('staff', 'fxArc', { id, by: 'منشی', ackDup: 1, ackFile: 1, arc: { v6: 1, name: 'کاغذی یک', phone: '09131234599', nid: '', age: '40', city: 'یزد', doc: 'دکتر نمونه', pfile: '', pays: [], disc: {}, settled: false, rem: '', open: false,
      lines: [{ id: 'l1aaaaaaaa', k: 'imp', day, doc: 'دکتر نمونه', teeth: ['UR6'], n: 1, price: 10000000, imp: { UR6: { b: 'Root', d: '4', l: '10' } } }] } }), P = (await arc('', day)).id;
    ok(h.sql(`select day from inv_moves where ref='${P}'`).map(x => x.day).join() === day, 'the stock use of the paper file is on its real day'); const td = h.today();
    ok((await rc(P, day, day)).length === 0 && (await rc(P, td, td)).length === 0 && (await inv('recon', day, day)).checked === 1, 'reconciliation: nothing for the paper file, on its day or today', [await rc(P, day, day), await rc(P, td, td)]);
    const F = await inv('fail', day, day), F2 = await inv('fail', td, td); ok(F.placed === 1 && F.rows[0].ref === P && !F2.rows.some(x => x.ref === P), 'failure report: placed on its real day', [F, F2.placed]);
    const V = (await inv('pva', day, day)).rows; ok(V.length === 1 && V[0].ref === P && V[0].un === 1, 'planned / used: the paper file is on its real day', V);
    const d2 = dd(-20); await arc(P, d2); const R = [await rc(P, day, day), await rc(P, d2, d2), await rc(P, day, td)]; ok(J(R) === '[[],[],[]]', 'reconciliation: the day of the paper surgery corrected = nothing on the old or the new day', R) }
  /* ---- 8) a wrong brand corrected back ---- */
  { const st = JSON.parse((h.sql("select v from kv where k='settings'")[0] || {}).v || '{}'); st.catalog = [{ b: 'IZEN', g: 'ko' }, { b: 'Straumann', g: 'sw' }]; put("INSERT OR REPLACE INTO kv (k,v,t) VALUES ('settings',?,0)", JSON.stringify(st)); }
  { const NF = 'بیمار ج', id = await mk(NF); await surg(id, NF); const ed = async imp => { const q = body(id, NF); Object.assign(q.session.imp.LR6, imp); await h.must('surgery', 'surgEdit', { ...q, n: 1 }) }, pv = async () => (await inv('pva', h.today(), h.today())).rows.find(x => x.ref === id);
    const p0 = await pv(); await ed({ b: 'Straumann', g: 'sw' }); const p1 = await pv(); await ed({}); const p2 = await pv();
    ok(p0.un === 2 && p0.items.length === 2, 'planned / used: two fixtures', p0); ok(p1.un === 2 && p1.items.length === 2 && J(p1.items) !== J(p0.items), 'planned / used: the edited brand is what is used now', p1);
    ok(J(p2.ug) === J(p0.ug) && J(p2.mis) === J(p0.mis) && J([...p2.items].sort()) === J([...p0.items].sort()), 'planned / used: corrected back reads as at first', [p0, p2]);
    ok(J(p1.ug.sort()) === '["ko","sw"]' && p1.mis.includes('brand') && J(p2.ug) === '["ko"]' && !p2.mis.length, 'planned / used: the brand mismatch is shown while it is there and gone when corrected', [p1, p2]);
    /* the manager corrects it days later: the report of the surgery's own day follows the record */
    const NG = 'بیمار چ', g = await mk(NG), sd = h.today(); await surg(g, NG, { UR6: {}, LR6: { b: 'Straumann', g: 'sw' } }); const pg = async () => (await inv('pva', sd, sd)).rows.find(x => x.ref === g), g0 = await pg();
    await h.travel(3); await h.must('manager', 'surgFix', { ...body(g, NG, { UR6: {}, LR6: {} }), n: 1, by: 'مدیر' }); const g1 = await pg();
    ok(g0.mis.includes('brand') && g1.un === 2 && J(g1.ug) === '["ko"]' && !g1.mis.length, 'planned / used: a brand corrected after the period is not a mismatch of the period', [g0, g1]) }
} catch (e) { bad++; console.log('ERR', e.stack.slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
