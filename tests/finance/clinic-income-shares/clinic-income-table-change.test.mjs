// clinic-income-table-change.test.mjs (server): td4 review — a clinic-income line's recorded share does not move when the share table changes and the
// day is rebuilt later. F: a day billed by the td4 code (units with sp). R: a day in the old shape rebuilt by td4ci, whose units keep their doctor (sp)
// and recorded share. Fails on the rebuild that set fee0=1 without sp (800,000 became 1,000,000).
import { start, uuid, REC, PW } from '../../harness/audit/A.mjs';
import { spawn } from 'node:child_process'; import path from 'node:path';
const W = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const J = (x, n = 900) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const dbf = h.sql('pragma database_list')[0].file, dir = path.dirname(dbf); let p = null, log = '';
const boot = async () => { const port = 23300 + Math.floor(Math.random() * 400); log = '';
  p = spawn(process.execPath, ['--no-warnings', new URL('../../harness/audit/server-clock.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], { env: { ...process.env, APP_DIR: path.join(dir, 'app'), DB_FILE: dbf, RUN_DIR: dir, PORT: String(port), HOST: '127.0.0.1', IMPORT_KEY: '' } });
  p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d); for (let i = 0; i < 150 && !/listening/.test(log); i++) await W(100);
  const url = `http://127.0.0.1:${port}/`; return async (role, action, body = {}) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: role ? PW[role] : undefined, ...body }) })).json(); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  q.session.s.ext.sel = []; q.session.st = {}; q.session.s.pon = Object.assign({}, q.session.s.pon, { sel: ['UR4', 'UR5'] }); q.planned = T(id); q.actual = T(id); return q };
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const PID = w => h.sql(`select id from fin_payee where name like '%${w}%'`)[0].id;
const pon = id => { const pn = PN(), L = []; for (const v of h.sql(`select day, by, lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) if (l.name === 'پوینتیک')
  L.push({ d: v.day, q: Number(l.qty), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '', sp: pn[l.sp] || '', ci: !!l.ci }); return L };
const esc = s => s.replace(/'/g, "''"); const fsum = L => L.reduce((a, l) => a + l.fee, 0);
try {
  const alv = PID('علوی'), PON = SV('پوینتیک'); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${PON.id}','${alv}',400000)`);
  const F = await mk('بیمار پونتیک تازه'), R = await mk('بیمار پونتیک قدیمی'), d0 = h.today();
  for (const [id, nm] of [[F, 'بیمار پونتیک تازه'], [R, 'بیمار پونتیک قدیمی']]) { const r = await h.call('surgery', 'surgSave', body(id, nm)); ok(r.ok, nm + ': surgery with 2 pontics', r); }
  console.log('F', J(pon(F)), 'units', J(h.sql(`select n, payee, fee, fee0, sp from wk_unit where plan='${F}' and svc='${PON.id}'`)));
  /* R: make it the old shape — pontic billed to the surgeon with his share */
  { const v = h.sql(`select id, lines from fin_inv where plan='${R}' and st='ok' and by='خودکار'`)[0], L = JSON.parse(v.lines);
    L.forEach(l => { if (l.name === 'پوینتیک') { l.payee = alv; l.fee = l.feeNet = 800000; delete l.ci; delete l.sp; delete l.spn; } }); h.sql(`update fin_inv set lines='${esc(JSON.stringify(L))}' where id='${v.id}'`);
    h.sql(`update wk_unit set payee='${alv}', fee=400000, fee0=0, sp=null where plan='${R}' and svc='${PON.id}'`); }
  h.sql(`delete from kv where k='td4ci'`); h.stop(); await W(1500); const call = await boot(); await call(null, 'ping');
  for (let i = 0; i < 70; i++) { const v = JSON.parse((h.sql(`select v from kv where k='td4ci'`)[0] || {}).v || 'null'); if (v && v.st === 'done') break; await W(1000); if (i % 5 === 4) await call(null, 'ping'); }
  console.log('kv', h.sql(`select v from kv where k='td4ci'`)[0]?.v);
  console.log('R rebuilt', J(pon(R)), 'units', J(h.sql(`select n, payee, fee, fee0, sp from wk_unit where plan='${R}' and svc='${PON.id}'`)));
  ok(fsum(pon(F)) === 800000 && fsum(pon(R)) === 800000, 'both: 2 × 400,000 to علوی as clinic income', { F: pon(F), R: pon(R) });
  /* the manager changes the share table; later the accountant adds a day work to d0 (the day is rebuilt) */
  h.sql(`update fin_fee set amount=500000 where svc='${PON.id}' and payee='${alv}'`);
  const ws = h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic') and name like '%ویزیت%'`)[0]?.id || h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic')`)[0].id;
  for (const id of [F, R]) { const r = await call('accountant', 'finXlWork', { op: 'add', plan: id, day: d0, svc: ws, qty: 1, doc: '', by: 'حسابدار' }); ok(r.ok, 'a day work added to d0', r); }
  console.log('F after', J(pon(F)), 'R after', J(pon(R)));
  ok(fsum(pon(F)) === 800000, 'F: the recorded share stays 800,000 (the table on the day of the work)', pon(F));
  ok(fsum(pon(R)) === 800000, 'R: the rebuilt day\'s recorded share stays 800,000', pon(R));
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
try { p && p.kill(); } catch (e) { } try { h.stop(); } catch (e) { }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
