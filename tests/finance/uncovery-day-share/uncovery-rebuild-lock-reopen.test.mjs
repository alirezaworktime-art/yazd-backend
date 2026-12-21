// uncovery-rebuild-lock-reopen.test.mjs (server): td4 review — old-shape data, the surgery day inside a closed period at the td4ci rebuild, the period
// reopened later and the uncovery day edited: still one share per base (the uncovery-share record, decided once). Fails on the code that re-checked
// the lock live (900,000 after the reopen).
import { start, uuid, REC, PW } from '../../harness/audit/A.mjs';
import { spawn } from 'node:child_process'; import path from 'node:path';
const W = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const J = (x, n = 900) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const dbf = h.sql('pragma database_list')[0].file, dir = path.dirname(dbf); let p = null, log = '';
const boot = async () => { if (p) { p.kill(); await W(1500); } const port = 22900 + Math.floor(Math.random() * 400); log = '';
  p = spawn(process.execPath, ['--no-warnings', new URL('../../harness/audit/server-clock.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], { env: { ...process.env, APP_DIR: path.join(dir, 'app'), DB_FILE: dbf, RUN_DIR: dir, PORT: String(port), HOST: '127.0.0.1', IMPORT_KEY: '' } });
  p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d); for (let i = 0; i < 150 && !/listening/.test(log); i++) await W(100);
  const url = `http://127.0.0.1:${port}/`; return async (role, action, body = {}) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: role ? PW[role] : undefined, ...body }) })).json(); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  q.session.s.ext.sel = []; q.session.st = {}; Object.keys(q.session.imp).forEach(k => { q.session.imp[k] = Object.assign({}, q.session.imp[k], { ht: 'cover' }); }); q.planned = T(id); q.actual = T(id); return q };
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const PID = w => h.sql(`select id from fin_payee where name like '%${w}%'`)[0].id;
const lines = (id, day) => { const pn = PN(), L = []; for (const v of h.sql(`select day, by, lines from fin_inv where plan='${id}' and st='ok'${day ? ` and day='${day}'` : ''}`)) for (const l of JSON.parse(v.lines || '[]'))
  L.push({ d: v.day, n: l.name || '', q: Number(l.qty), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '', sp: pn[l.sp] || '', sh: !!l.shOnly, ci: !!l.ci }); return L };
const esc = s => s.replace(/'/g, "''");
try {
  const alv = PID('علوی'), sad = PID('صادقی'), U = SV('آنکاوری'), I = SV('قالبگیری پایه');
  h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${U.id}','${alv}',200000),('${U.id}','${sad}',250000),('${I.id}','${sad}',350000)`);
  const d0 = h.today(); const P = await mk('بیمار فرم روز جراحی'), Q = await mk('بیمار فرم روز آنکاوری');
  for (const [id, nm] of [[P, 'بیمار فرم روز جراحی'], [Q, 'بیمار فرم روز آنکاوری']]) { const r = await h.call('surgery', 'surgSave', body(id, nm)); ok(r.ok, nm + ': surgery saved', r);
    await h.call('staff', 'discharge', { id, by: 'منشی' }); }
  await h.travel(1); const d1 = h.today();
  for (const id of [P, Q]) { const tk = h.tasks(id).find(t => t.kind === 'uncover' && !t.done);
    await h.must('staff', 'apptSave', { appt: { plan: id, name: 'x', phone: '09131234567', day: d1, time: '12:00', dur: '30', kind: 'uncover', doc: 'دکتر صادقی', note: '', by: 'منشی', onl: '0' }, aid: '', task: tk.id, sendId: uuid() });
    const r = await h.call('staff', 'taskDone', { id: tk.id, how: 'did', note: '', by: 'منشی' }); ok(r.ok, 'uncovered by صادقی', r);
    const pr = JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros); pr.map = { LR6: 'a', UR6: 'a' }; pr.stage = 'impr'; const now = new Date(Date.now() + h.off() * 864e5).toISOString();
    pr.sess = (pr.sess || []).concat([{ at: now, work: 'impr', by: 'دکتر صادقی' }]); pr.log = (pr.log || []).concat([{ k: 'impr', at: now, by: 'دکتر صادقی' }]);
    h.sql(`update plans set pros='${esc(JSON.stringify(pr))}' where id='${id}'`);
    await h.must('accountant', 'finXlWork', { op: 'add', plan: id, day: d1, svc: h.sql(`select id from fin_svc where active=1 and name like '%ویزیت%'`)[0]?.id || h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic')`)[0].id, qty: 1, doc: '', by: 'حسابدار' });
    console.log('new shape', J(lines(id).map(l => [l.d, l.n, l.q, l.fee, l.p, l.sp, l.sh]))); }
  const VS = h.sql(`select id from fin_svc where active=1 and name like '%ویزیت%'`)[0]?.id || h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic')`)[0].id;
  console.log('invoices P', J(h.sql(`select day, by from fin_inv where plan='${P}' and st='ok'`)), 'Q', J(h.sql(`select day, by from fin_inv where plan='${Q}' and st='ok'`)));
  /* make both look like data recorded before this release: d0 pays the surgeon the uncovery share; d1 has the impression on صادقی and no share line */
  for (const id of [P, Q]) {
    const v0 = h.sql(`select id, lines from fin_inv where plan='${id}' and st='ok' and day='${d0}' and by='خودکار'`)[0], L0 = JSON.parse(v0.lines); let n = 0;
    L0.forEach(l => { if (l.name === 'آنکاوری') { n = Number(l.qty); l.payee = alv; l.pname = 'د.علوی کیا'; l.fee = l.feeNet = n * 200000; delete l.ci; delete l.sp; delete l.spn; } });
    h.sql(`update fin_inv set lines='${esc(JSON.stringify(L0))}' where id='${v0.id}'`); h.sql(`update wk_unit set payee='${alv}', fee=200000, fee0=0 where plan='${id}' and day='${d0}' and svc='${U.id}'`);
    const v1 = h.sql(`select id, lines from fin_inv where plan='${id}' and st='ok' and day='${d1}' and by='خودکار'`)[0], L1 = JSON.parse(v1.lines).filter(l => !l.shOnly);
    L1.forEach(l => { if (l.name === 'قالبگیری پایه') { l.payee = sad; l.pname = 'د.صادقی'; delete l.ci; delete l.sp; delete l.spn; } });
    h.sql(`update fin_inv set lines='${esc(JSON.stringify(L1))}' where id='${v1.id}'`); h.sql(`update wk_unit set payee='${sad}', fee0=0 where plan='${id}' and day='${d1}' and svc='${I.id}'`);
    h.sql(`delete from wk_unit where plan='${id}' and day='${d1}' and svc='${U.id}'`); h.sql(`delete from unc_rec where plan='${id}'`); /* data from before this release: no uncovery-share record yet */ }
  console.log('rowid order P', J(h.sql(`select rowid, day from fin_inv where plan='${P}' and st='ok' order by rowid`)), 'Q', J(h.sql(`select rowid, day from fin_inv where plan='${Q}' and st='ok' order by rowid`)));
  { const fs = JSON.parse((h.sql(`select v from kv where k='finSet'`)[0] || {}).v || '{}'); fs.lockDay = d0; h.sql(`insert or replace into kv (k,v) values ('finSet','${esc(JSON.stringify(fs))}')`); console.log('lock', d0); }
  h.sql(`delete from kv where k='td4ci'`);
  h.stop(); await W(1500); const call = await boot(); await call(null, 'ping');
  for (let i = 0; i < 70; i++) { const v = JSON.parse((h.sql(`select v from kv where k='td4ci'`)[0] || {}).v || 'null'); if (v && v.st === 'done') break; await W(1000); if (i % 5 === 4) await call(null, 'ping'); }
  console.log('kv', h.sql(`select v from kv where k='td4ci'`)[0]?.v);
  for (const [id, nm] of [[P, 'P after rebuild (d0 locked)']]) { const L = lines(id).filter(l => /^آنکاوری/.test(l.n)); console.log(nm, J(L.map(l => [l.d, l.n, l.q, l.fee, l.p, l.sp, l.sh])));
    ok(L.reduce((a, l) => a + l.fee, 0) === 400000, nm + ': one share per base (d0 kept: 2 × 200,000)', L); }
  { const r = await call('accountant', 'finCatSave', { t: 'set', x: { lockDay: '' } }); console.log('reopen', J(r), J(h.sql(`select v from kv where k='finSet'`))); }
  { const r = await call('accountant', 'finXlWork', { op: 'add', plan: P, day: d1, svc: VS, qty: 1, doc: '', by: 'حسابدار' }); ok(r.ok, 'd1 edited after the period is reopened', r); }
  for (const [id, nm] of [[P, 'P after reopen + d1 edit']]) {
    const L = lines(id).filter(l => /^آنکاوری/.test(l.n)); console.log(nm, J(L.map(l => [l.d, l.n, l.q, l.fee, l.p, l.sp, l.sh, l.ci])));
    const q = L.filter(l => l.fee > 0).reduce((a, l) => a + l.q, 0), f = L.reduce((a, l) => a + l.fee, 0);
    ok(q === 2 && (f === 400000 || f === 500000), nm + ': one uncovery share per base after the rebuild (2 bases: 2 × 200,000 surgeon or 2 × 250,000 صادقی)', { sharedBases: q, fee: f }); }
  /* reports agree */
  const dr = await call('manager', 'm1Rep', { op: 'drRep', from: d0, to: d1 }), R = (dr.rows || []).filter(x => x.src === 'inv'), by = {}; R.forEach(x => { by[x.doc] = (by[x.doc] || 0) + x.fee; });
  const jl = h.sql(`select pname, coalesce(sum(cr),0) c from fin_line where live=1 and acc='2103' and day>='${d0}' and day<='${d1}' group by pname`), jb = {}; jl.forEach(x => { jb[x.pname] = Number(x.c); });
  console.log('drRep by doc', J(by), 'journal 2103', J(jb));
  /* journal vs report is not compared here: the old shape is made by editing fin_inv in SQL, which posts no journal (a kept day keeps the edit without
     one); uncovery-rebuild-order and clinic-income-shares compare them on invoices the code saved */
  console.log('journal 2103 (not compared)', J({ by, jb }));
  const x = await call('accountant', 'finXl', { from: d0, to: d1 }), mt = (x.matrix || []).reduce((a, m) => a + m.tot, 0), pd = (x.perDoc || []).reduce((a, r) => a + (r.fee || 0), 0), dt = R.reduce((a, r) => a + r.fee, 0);
  console.log('finXl matrix', mt, 'perDoc', pd, 'drRep', dt);
  ok(mt === dt && pd === dt, 'finXl matrix and perDoc totals = drRep', { mt, pd, dt });
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
try { p && p.kill(); } catch (e) { } try { h.stop(); } catch (e) { }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
