// prosthesis-shared-account-share.test.mjs (server): td4 owner rule — a prosthesis step (impression, try-in, delivery) recorded with the shared doctor
// account goes to the file's prosthesis doctor (the doctor the file was handed to, else settings prosDoc, else «د. مرتضی پور»), never the plan's
// surgeon: invoice line (clinic income, share sp), «گزارش پزشکان», payee statement; a personal doctor keeps his own share; and the one-time rebuild moves
// an old automatic invoice that paid the surgeon. Run: WORKER=<bundle> node prosthesis-shared-account-share.test.mjs
import { start, uuid, REC, PW } from '../../harness/audit/A.mjs';
import { spawn } from 'node:child_process'; import path from 'node:path';
const W = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const dbf = h.sql('pragma database_list')[0].file, dir = path.dirname(dbf); let p = null, log = '';
const boot = async () => { if (p) { p.kill(); await W(1500); } const port = 22900 + Math.floor(Math.random() * 400); log = '';
  p = spawn(process.execPath, ['--no-warnings', new URL('../../harness/audit/server-clock.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], { env: { ...process.env, APP_DIR: path.join(dir, 'app'), DB_FILE: dbf, RUN_DIR: dir, PORT: String(port), HOST: '127.0.0.1', IMPORT_KEY: '' } });
  p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d); for (let i = 0; i < 150 && !/listening/.test(log); i++) await W(100);
  const url = `http://127.0.0.1:${port}/`; return async (role, action, body = {}) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: role ? PW[role] : undefined, ...body }) })).json(); };
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const PID = w => h.sql(`select id from fin_payee where name like '%${w}%'`)[0].id;
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const lines = (id, day) => { const pn = PN(), L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok' and day='${day}'`)) for (const l of JSON.parse(v.lines || '[]'))
  L.push({ n: l.name || '', q: Number(l.qty), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '', sp: pn[l.sp] || '' }); return L };
const journey = async (name, by, hand) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'w-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(h.sql(`select total from plans where id='${id}'`)[0].total), by: 'م', note: '' }, sendId: uuid() });
  await h.must('staff', 'toSurgery', { id, by: 'منشی' });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  await h.call('staff', 'discharge', { id, by: 'منشی' }); await h.must('surgery', 'prosMap', { id, map: { LR6: 'a', UR6: 'a' }, note: '', by: 'پزشک' });
  if (hand) await h.must('surgery', 'prosAct', { op: 'doc', id, doc: hand, note: 'واگذاری آزمایشی', by: 'مدیر' });
  return id };
const impr = async (id, by) => { await h.appt(id, 'x', 'impr', h.today(), '', '11:' + (10 + Math.floor(Math.random() * 49))); const aid = h.appts(id).slice(-1)[0].id;
  return h.must('surgery', 'prosSess', { id, aid, work: 'impr', result: '', note: '', by, ty: 'impr', pt: { LR6: 'a', UR6: 'a' }, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' }, sendId: uuid() }); };
try {
  const mp = PID('مرتضی'), sad = PID('صادقی'), alv = PID('علوی'), I = SV('قالبگیری پایه');
  h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${I.id}','${mp}',300000),('${I.id}','${sad}',350000),('${I.id}','${alv}',999000)`);
  const A = await journey('بیمار پروتز رمز مشترک', 'پزشک'), B = await journey('بیمار پروتز واگذارشده', 'پزشک', 'دکتر صادقی'), C = await journey('بیمار پروتز پزشک شخصی', '');
  await h.travel(1); const d = h.today();
  await impr(A, 'پزشک'); await impr(B, 'پزشک'); await impr(C, 'دکتر صادقی');
  const LA = lines(A, d).filter(l => l.n === 'قالبگیری پایه'), LB = lines(B, d).filter(l => l.n === 'قالبگیری پایه'), LC = lines(C, d).filter(l => l.n === 'قالبگیری پایه');
  console.log('A', J(LA), 'B', J(LB), 'C', J(LC));
  ok(LA.length === 1 && LA[0].q === 2 && /مرتضی/.test(LA[0].sp) && LA[0].fee === 600000 && LA[0].p === 'کلینیک', 'A: shared account → the default prosthesis doctor (مرتضی پور) 2 × 300,000, never the surgeon', LA);
  ok(LB.length === 1 && /صادقی/.test(LB[0].sp) && LB[0].fee === 700000, 'B: the file handed to صادقی → his share 2 × 350,000', LB);
  ok(LC.length === 1 && /صادقی/.test(LC[0].sp) && LC[0].fee === 700000, 'C: a personal doctor keeps his own share', LC);
  const dr = await h.must('manager', 'm1Rep', { op: 'drRep', from: d, to: d }), DA = (dr.rows || []).filter(x => x.plan === A && x.fee);
  ok(DA.length && DA.every(x => /مرتضی/.test(x.doc)) && DA.reduce((a, x) => a + x.fee, 0) === 600000, '«گزارش پزشکان»: A\'s share under مرتضی پور', DA);
  const st = await h.must('accountant', 'finPayee', { pid: mp, from: d, to: d }); ok((st.rows || []).some(r => r.svc === 'قالبگیری پایه' && Number(r.fee) === 600000), 'payee statement of مرتضی پور lists it', st.rows);
  /* the one-time rebuild: A's invoice recorded the old way (share on the surgeon) */
  const iv = h.sql(`select id, lines, total from fin_inv where plan='${A}' and st='ok' and day='${d}' and by='خودکار'`)[0], L0 = JSON.parse(iv.lines);
  L0.forEach(l => { if (l.name === 'قالبگیری پایه') { l.payee = alv; l.pname = 'د.علوی کیا'; delete l.sp; delete l.spn; delete l.ci; l.fee = l.feeNet = 2 * 999000; } });
  h.sql(`update fin_inv set lines='${JSON.stringify(L0).replace(/'/g, "''")}' where id='${iv.id}'`); h.sql(`update wk_unit set payee='${alv}', fee=999000, fee0=0 where plan='${A}' and svc='${I.id}'`); h.sql(`delete from kv where k='td4ci'`);
  ok(lines(A, d).some(l => l.n === 'قالبگیری پایه' && /علوی/.test(l.p)), 'A: old-shape invoice (the surgeon paid)');
  h.stop(); await W(1500); const call = await boot(); await call(null, 'ping');
  for (let i = 0; i < 60; i++) { const v = JSON.parse((h.sql(`select v from kv where k='td4ci'`)[0] || {}).v || 'null'); if (v && v.st === 'done') break; await W(1000); if (i % 5 === 4) await call(null, 'ping'); }
  const RA = lines(A, d).filter(l => l.n === 'قالبگیری پایه'), iv2 = h.sql(`select total from fin_inv where id='${iv.id}'`)[0] || h.sql(`select total from fin_inv where plan='${A}' and st='ok' and day='${d}' and by='خودکار'`)[0];
  ok(RA.length === 1 && /مرتضی/.test(RA[0].sp) && RA[0].fee === 600000 && RA[0].p === 'کلینیک', 'rebuild: the share moves from the surgeon to مرتضی پور', RA);
  ok(iv2 && Number(iv2.total) === Number(iv.total), 'rebuild: the invoice total unchanged', { before: iv.total, after: iv2 && iv2.total });
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
try { p && p.kill(); } catch (e) { } try { h.stop(); } catch (e) { }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
