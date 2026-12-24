// mismatch-mark-all-patients.test.mjs (server): the mark «مغایرت» is there for every patient with such a cheque (not the first 80), also one who is not on a cartable,
// for each role that sees it, with the right amount, and the cartable stays fast with thousands of files.
// Run: WORKER=<bundle> node mismatch-mark-all-patients.test.mjs   (N=<files>, default 3000)
import { DatabaseSync } from 'node:sqlite';
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href);
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 400))); if (!c) bad++ };
const N = Number(process.env.N) || 3000, h = await A.start(); const n = x => Object.keys(x || {}).length;
try {
  const id = await h.add('نمونه مغایرت'); await h.plan(id, 'نمونه مغایرت'); await h.confirm(id, 'نمونه مغایرت', 'book');
  await h.must('staff', 'payAdd', { id, pay: { kind: 'chq', part: 's', amount: 1000000, due: h.today(), no: '4434567890123411', bank: 'ملی', ctype: 'sayad', payee: 'نگارین', note: '(مغایرت)' } });
  const q = role => h.call(role, 'queue', { ver: '', qh: '' }), base = (await q('staff')).m12 || {}; ok(base[id] > 0, 'the first patient has the mark', base);
  const total = Number(h.sql(`select total from plans where id='${id}'`)[0].total);
  // N files copied from the first one: every second one has a marked cheque of its own amount; most are not on any cartable
  const cols = h.sql('select name from pragma_table_info(\'plans\')').map(x => x.name).filter(c => c !== 'id' && c !== 'queue').join(','), pc = h.sql('select name from pragma_table_info(\'pays\')').map(x => x.name).filter(c => !['id', 'plan', 'amount'].includes(c)).join(',');
  const file = h.sql('pragma database_list')[0].file, d = new DatabaseSync(file); d.exec('pragma busy_timeout=9000; begin'); const p0 = d.prepare('select id from pays where plan=?').get(id).id;
  const ip = d.prepare(`insert into plans (id,queue,${cols}) select ?,?,${cols} from plans where id=?`), im = d.prepare(`insert into pays (id,plan,amount,${pc}) select ?,?,?,${pc} from pays where id=?`), WANT = {};
  for (let i = 0; i < N; i++) { const x = 'copy-' + String(i).padStart(5, '0'); ip.run(x, i % 10 ? 'done' : 'surgery', id); if (i % 2) continue; const a = 1000000 + 1000 * (i + 1); im.run('pc-' + i, x, a, p0); WANT[x] = base[id] - (a - 1000000); }
  d.exec('commit'); d.close();
  const roles = ['staff', 'consultant', 'manager'], T = {};
  await h.must('staff', 'payAdd', { id, pay: { kind: 'cash', part: 's', amount: 200000, note: '' } }); // a write moves the version
  for (const role of roles) { const t0 = performance.now(), r = await q(role); T[role] = Math.round(performance.now() - t0); const M = r.m12 || {}, wrong = Object.keys(WANT).filter(k => M[k] !== WANT[k]);
    ok(!wrong.length && n(M) === n(WANT) + 1 && M[id] === base[id] - 200000, `${role}: all ${n(WANT) + 1} patients have the mark with their amount`, [n(M), wrong.length, wrong[0], M[wrong[0]], WANT[wrong[0]]]); }
  console.log(`     ${N} files, first answer after a write, ms: ${JSON.stringify(T)} (plan total ${total})`);
  ok(roles.every(r => T[r] < 6000), 'no cartable waits long', T);
  const x = Object.keys(WANT)[0]; h.sql(`update pays set note='' where plan='${x}'`); await h.must('staff', 'payAdd', { id, pay: { kind: 'cash', part: 's', amount: 100000, note: '' } }); const M2 = (await q('staff')).m12;
  ok(!M2[x] && M2[id] === base[id] - 300000, 'after the next write the marks follow', [M2[x], M2[id]]);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
