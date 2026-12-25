// profit-share-after-corrections.test.mjs (server): the two tables of the accountant's «سود» give one figure when an amount changed later. Two files with the same surgery of two
// doctors and a general discount from both shares; one session is corrected while its day is open, the other after its period was closed (its difference is an invoice of today with + and -
// lines). Then a cash discount given after the closing (a voucher of today) and money forgiven in a settlement.
// In every period, the closed day alone, today alone and both: Σ «تخفیف» and Σ «سهم کلینیک» of «عملکرد مالی هر پزشک و همکار» = «سود هر بیمار»; over both days each doctor's row of
// the file corrected later is the same as that of the file corrected in time; the forgiven money and the later discount are the clinic's, no doctor's row changes with them.
// «درآمد به تفکیک خدمت»: the discount from a doctor's share goes back with the line that is taken back. Run: node scripts/run-test.mjs <this file>
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, J = (x, n = 900) => String(JSON.stringify(x)).slice(0, n), ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.surgSave[0].req.id, sum = (A, f) => A.reduce((a, x) => a + (Number(f(x)) || 0), 0), lock = d => h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: d } });
const file = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id };
const refer = async id => { await h.call('consultant', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, 'x', 'surg', h.today(), tk.id); return h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون', by: 'منشی' }) };
/* two implants of the first doctor and a service (o million) of the second */
const T = ['UR6', 'LR6'], sess = (id, o, d1, d2, x = {}) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)), s = q.session; delete q.action; s.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.pm = 1; q.dupOk = 1; q.exact = 1; q.planned = 51 * M; q.actual = 51 * M + o * M; q.prs = 21 * M; q.finish = true;
  s.s.imp.sel = T; s.s.crw.sel = T; s.s.ext.sel = []; s.st = { imp: Object.fromEntries(T.map(t => [t, d1.name])) }; s.imp = Object.fromEntries(T.map(t => [t, { ...REC.surgSave[0].req.session.imp.UR6, ht: 'cover' }])); s.oth = o ? [{ t: 'کار اضافه', amt: o * M }] : []; s.othx = o ? [{ teeth: [], n: 1, doc: d2.name }] : []; return Object.assign(q, x) };
const profit = (from, to) => h.must('accountant', 'finProfit', { from, to }), services = (from, to) => h.must('manager', 'mgrReport', { kind: 'svcrev', from, to });
const oneFigure = async (from, to, t) => { const P = await profit(from, to), a = [sum(P.docs, x => x.disc), sum(P.docs, x => x.share)], b = [sum(P.rows, x => x.disc), sum(P.rows, x => x.rev - x.disc - x.fees)]; ok(J(a) === J(b), t + ': the discounts and «سهم کلینیک» of the doctors = those of the patients', [a, b]);
  const S = await services(from, to); ok(S.rows.concat(S.byDoc).every(x => x.amt === x.dd + x.fee + x.cl), t + ': by service, مبلغ = تخفیف سهم پزشک + سهم پزشک + سهم کلینیک', S.byDoc); return [P, S] };
try {
  await h.must('accountant', 'finSync', {}); const DOC = h.sql("select id, name from fin_payee where kind<>'clinic'"), d1 = DOC.find(d => /علوی/.test(d.name)), d2 = DOC.find(d => /صادقی/.test(d.name));
  h.sql(`insert or replace into fin_fee (svc, payee, amount) select id, '${d1.id}', 1000000 from fin_svc where cat='s' and name not like '%هیلینگ%'`); h.sql(`insert or replace into fin_fee (svc, payee, amount) select id, '${d2.id}', 700000 from fin_svc where name='متفرقه'`);
  const [A, B] = [await file('نمونه اصلاح به‌موقع'), await file('نمونه اصلاح دوره بسته')], days = [];
  /* each file on a day of its own, so that a period holds one of them */
  for (const id of [A, B]) { h.sql(`update plans set data=json_set(data,'$.pay.gdAmt',3000001,'$.pay.gdw','t','$.pay.exact',1) where id='${id}'`); await refer(id); await h.must('surgery', 'surgSave', sess(id, 4, d1, d2)); days.push(h.today()); await h.travel(id === A ? 1 : 2) }
  const [dA, dB] = days, fix = (id, o) => h.must('manager', 'surgFix', { ...sess(id, o, d1, d2), n: 1, at0: 1, by: 'مدیر' }), corr = id => h.sql(`select * from fin_inv where plan='${id}' and st='ok' and day='${h.today()}'`);
  const [P0] = await oneFigure(dB, dB, 'before'); ok(sum(P0.docs, x => x.disc) === 3000001 && P0.docs.length === 3 && P0.docs.every(x => x.disc > 0), 'before: the discount of 3,000,001 is on the rows of both doctors and the clinic (uncoveries)', P0.docs);
  await fix(A, 2); await lock(dB); await fix(B, 2); const C = corr(B); ok(C.length === 1 && C[0].total === -2 * M && C[0].cr, 'the session of the closed day is corrected: one invoice of today, 2,000,000 less', C.map(v => [v.total, v.discC, v.discD, v.fees]));
  await oneFigure(dB, dB, 'the closed day'); await oneFigure(h.today(), h.today(), 'today'); await oneFigure(dB, h.today(), 'both days');
  const by = (R, k) => R.map(x => [x[k], x.rev, x.disc, x.fees, x.share, x.amt, x.dd, x.fee, x.cl]).filter(x => x.slice(1).some(Boolean)).sort((x, y) => x[0] < y[0] ? -1 : 1);
  const [pa, sa] = [await profit(dA, dA), await services(dA, dA)], [pb, sb] = [await profit(dB, h.today()), await services(dB, h.today())];
  ok(J(by(pa.docs, 'name')) === J(by(pb.docs, 'name')), 'each doctor: the same as the file corrected in time', [by(pa.docs, 'name'), by(pb.docs, 'name')]); ok(J(by(sa.byDoc, 'k')) === J(by(sb.byDoc, 'k')) && sum(sa.byDoc, x => x.dd) > 0, 'by service: each doctor the same as the file corrected in time', [by(sa.byDoc, 'k'), by(sb.byDoc, 'k')]);
  /* less income without an invoice */
  await h.travel(1); await lock(h.sql("select max(day) d from fin_inv where st='ok'")[0].d); const d5 = h.today();
  await h.must('staff', 'm52SurgDisc', { id: B, op: 'on', by: 'منشی' }); const cd = Number(JSON.parse(h.sql(`select surg from plans where id='${B}'`)[0].surg).m52d.amt), [P1] = await oneFigure(d5, d5, 'a cash discount given after the closing');
  ok(cd > 0 && P1.docs.length === 1 && P1.docs[0].name === 'کلینیک' && P1.docs[0].disc === cd && P1.docs[0].share === -cd, 'it is the clinic\'s, whole', [cd, P1.docs]);
  await h.must('staff', 'settleDone', { id: B, refund: null, pays: [], waive: { amount: 300000, note: 'آزمون بخشودن' }, by: 'منشی', sendId: uuid() }); await h.must('accountant', 'finSync', {}); const [P2] = await oneFigure(d5, d5, '300,000 forgiven');
  ok(P2.docs.length === 1 && P2.docs[0].disc === cd + 300000, 'the clinic\'s too', P2.docs); await oneFigure(dA, d5, 'all the days');
} catch (e) { console.log('ERR ' + (e && e.stack || e)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
