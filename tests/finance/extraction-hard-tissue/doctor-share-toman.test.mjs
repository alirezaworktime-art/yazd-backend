// doctor-share-toman.test.mjs (server): td2 #13/#5 — a database with the rial seeds: after a restart every doctor share ÷10 once (manager share-table rows untouched), pontic fees removed (share table only), rial seed prices ÷10, the automatic invoices rebuilt with the new shares (amounts kept); a second restart changes nothing. Run: WORKER=<bundle> node doctor-share-toman.test.mjs
import { freePort } from '../../harness/free-port.mjs';
import { start, uuid, REC, PW } from '../../harness/audit/A.mjs';
import { spawn } from 'node:child_process'; import path from 'node:path';
const W = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const dbf = h.sql('pragma database_list')[0].file, dir = path.dirname(dbf);
const one = q => h.sql(q)[0] || {};
const fee = (svc, who) => { const r = h.sql(`select f.amount a from fin_fee f join fin_payee p on p.id=f.payee where f.svc='${svc}' and p.name like '%${who}%'`)[0]; return r ? Number(r.a) : null };
const SV = n => one(`select * from fin_svc where name='${n}'`);
let p = null, log = '';
const boot = async () => { if (p) { p.kill(); await W(1500); } const port = await freePort(); log = '';
  p = spawn(process.execPath, ['--no-warnings', new URL('../../harness/audit/server-clock.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], { env: { ...process.env, APP_DIR: path.join(dir, 'app'), DB_FILE: dbf, RUN_DIR: dir, PORT: String(port), HOST: '127.0.0.1', IMPORT_KEY: '' } });
  p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d); for (let i = 0; i < 150 && !/listening/.test(log); i++) await W(100);
  const url = `http://127.0.0.1:${port}/`; return async (role, action, body = {}) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: role ? PDF_PAGE_WIDTH[role] : undefined, ...body }) })).json(); };
try {
  /* the database as production has it: the Excel's rial seeds */
  await h.must('manager', 'm43Get', {});
  const G = SV('GBR 1'), PO = SV('پوینتیک'), APF = SV('APF'), MO = SV('معاینه'), sad = one("select id from fin_payee where name like '%صادقی%'").id, alv = one("select id from fin_payee where name like '%علوی%'").id;
  h.sql('update fin_fee set amount=amount*10');
  h.sql(`update fin_svc set price=price*10 where name in ('APF','معاینه','GBR 2')`);
  h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${PO.id}','${alv}',105000000)`); h.sql(`update fin_svc set rule='clinic' where id='${PO.id}'`);
  h.sql(`insert or replace into fin_share (svc,payee,mode,val,upd,by) values ('${G.id}','${sad}','a',700000,'x','مدیر')`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${G.id}','${sad}',700000)`);
  const before = Object.fromEntries(h.sql('select svc, payee, amount from fin_fee').map(r => [r.svc + '|' + r.payee, Number(r.amount)]));
  ok(fee(G.id, 'علوی') === 10500000, 'setup: GBR 1 share of دکتر علوی‌کیا at the rial seed 10,500,000', fee(G.id, 'علوی'));
  /* a surgery day recorded with those shares */
  const nm = 'بیمار ریال', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(one(`select total from plans where id='${id}'`).total), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  q.session.s.gbr = Object.assign({}, q.session.s.gbr, { sel: ['UR6', 'UL6'], icnt: {}, isel: [], jc: {} }); q.session.st = {}; q.session.s.ext.sel = []; q.planned = q.actual = Number(one(`select total from plans where id='${id}'`).total);
  let r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'surgery with 2 GBR saved', r);
  const inv = () => { const v = one(`select lines, total, fees from fin_inv where plan='${id}' and st='ok' and by='خودکار'`); return { L: JSON.parse(v.lines || '[]').filter(l => l.name === 'GBR 1'), total: Number(v.total), fees: Number(v.fees) }; };
  const i0 = inv(); ok(i0.L.reduce((a, l) => a + l.fee, 0) === 21000000, 'setup: the automatic invoice took the rial share (2 × 10,500,000)', i0);
  h.sql(`delete from kv where k in ('td2fee','td2feeApply','td2rs')`); h.stop(); await W(1500);
  /* restart: the one-time change */
  let call = await boot(); await call(null, 'ping'); const m = await call('manager', 'm43Get', {}); ok(m.ok, 'manager share table opens after the restart', m);
  const k = JSON.parse(one(`select v from kv where k='td2fee'`).v || '{}'); console.log('td2fee', J(k, 700));
  ok(k.st === 'done' && k.fee > 0 && k.keep === 1 && k.pon === 1, 'kv td2fee: shares divided, the manager row kept, the pontic fee removed (counts logged)', k);
  ok(fee(G.id, 'علوی') === 1050000, '#13 GBR 1 share ÷10 → 1,050,000', fee(G.id, 'علوی'));
  ok(fee(G.id, 'صادقی') === 700000, '#13 the share the manager typed in the share table is untouched', fee(G.id, 'صادقی'));
  const after = Object.fromEntries(h.sql('select svc, payee, amount from fin_fee').map(r => [r.svc + '|' + r.payee, Number(r.amount)]));
  ok(Object.entries(before).every(([kk, a]) => kk === G.id + '|' + sad ? after[kk] === a : kk.startsWith(PO.id + '|') ? after[kk] === undefined : after[kk] === Math.round(a / 10)), '#13 every other share exactly ÷10', Object.entries(before).filter(([kk, a]) => after[kk] !== Math.round(a / 10)).slice(0, 5));
  ok(fee(PO.id, 'علوی') === null && SV('پوینتیک').rule === 'doctor', '#5 pontic: the old share is gone (only the share table gives one), billed to the doctor who did it', SV('پوینتیک'));
  ok(Number(SV('APF').price) === Number(APF.price) && Number(SV('معاینه').price) === Number(MO.price), '#13 rial seed prices ÷10 (APF, معاینه)', [SV('APF'), SV('معاینه')]);
  /* the automatic invoices are rebuilt with today's shares, amounts kept */
  for (let i = 0; i < 60 && !/td2 rebuild:/.test(log); i++) await W(1000);
  const i1 = inv(); console.log('apply', (log.match(/td2 fee[^\n]*/g) || []).join(' | '));
  ok(i1.L.reduce((a, l) => a + l.fee, 0) === 2100000 && i1.total === i0.total, '#13 the automatic invoice now gives 2 × 1,050,000; the amounts are the same', { i0, i1 });
  ok(JSON.parse(one(`select v from kv where k='td2feeApply'`).v || '{}').st === 'done', 'kv td2feeApply: done');
  { const v = JSON.parse(one(`select v from kv where k='td2rs'`).v || '{}'); ok(v.st === 'done' && v.days >= 1 && v.failed === 0 && /td2 rebuild: days/.test(log), 'td2: after the fee change every automatic invoice was rebuilt once (kv td2rs done, logged)', { v }); }
  /* a second restart changes nothing */
  const snap = J(h.sql('select svc, payee, amount from fin_fee order by svc, payee'), 1e6), sp = J(h.sql('select id, price from fin_svc order by id'), 1e6);
  call = await boot(); await call(null, 'ping'); await call('manager', 'm43Get', {}); await W(3000);
  ok(J(h.sql('select svc, payee, amount from fin_fee order by svc, payee'), 1e6) === snap && J(h.sql('select id, price from fin_svc order by id'), 1e6) === sp, 'a second start does nothing (never ÷10 twice)');
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
try { p && p.kill(); } catch (e) { } try { h.stop(); } catch (e) { }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
