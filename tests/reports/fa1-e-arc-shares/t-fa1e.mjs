// t-fa1e (server; audit doctors/1 + doctors/3): the doctor share of paper-file (arc) work is recorded on the line when it is entered or edited, and
// «گزارش پزشکان» (drRep) and «مالی» (m1Rep) read that record: both give one number, and a later change of the fee table, of a patient tariff or of the
// mapping table does not move the past. Rows from before the release are backfilled once with exactly what the report showed, with one audit row.
// Run: node scripts/run-test.mjs tests/reports/fa1-e-arc-shares/t-fa1e.mjs
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import { DatabaseSync } from 'node:sqlite';
import { PW } from '../../harness/h/h.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const uuid = () => crypto.randomUUID(), sha = s => crypto.createHash('sha256').update(s).digest('hex');
/* the same server as tests/harness/h/h.mjs, but it can be started again on the same database (a new process = the release) */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fa1e-')), app = path.join(dir, 'app'), dbf = path.join(dir, 'd.db'); fs.mkdirSync(app); fs.copyFileSync(process.env.WORKER, path.join(app, 'worker.js'));
const sql = q => { const d = new DatabaseSync(dbf); try { d.exec('PRAGMA busy_timeout=5000'); return d.prepare(q).all() } finally { d.close() } };
async function boot() {
  const port = 18000 + Math.floor(Math.random() * 2000);
  const p = spawn(process.execPath, ['--no-warnings', new URL('../../harness/h/server.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], { env: { ...process.env, APP_DIR: app, DB_FILE: dbf, RUN_DIR: dir, PORT: String(port), HOST: '127.0.0.1', IMPORT_KEY: '', BACKUP_HASH: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d);
  for (let i = 0; i < 150 && !/listening/.test(log); i++) await new Promise(r => setTimeout(r, 100));
  const url = `http://127.0.0.1:${port}/`;
  const call = async (role, action, body = {}) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: role ? PW[role] : undefined, ...body }) })).json();
  await call(null, 'ping');
  const stop = () => new Promise(r => { p.on('exit', r); p.kill('SIGTERM'); setTimeout(r, 3000) });
  return { call, stop, log: () => log };
}
let h = await boot();
{ const s = new DatabaseSync(dbf); for (const [r, pw] of Object.entries(PW)) s.prepare('INSERT OR REPLACE INTO kv (k, v, t) VALUES (?, ?, 0)').run('pw:' + r, sha('ipk|' + pw)); s.close(); }
await h.call('manager', 'userSave', { u: { name: 'حسابدار تست', role: 'accountant', pw: PW.accountant } });

const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), D1 = day(-40), D2 = day(-39), D3 = day(-3);
const AK = 'د. اکبر پور', SA = 'د.صادقی';
const L = (id, k, doc, n, price, ds, extra) => Object.assign({ id, k, day: D1, doc, teeth: [], n, price, ds }, extra || {});
const arc = (name, lines, extra) => Object.assign({ v6: 1, name, phone: '', nid: '', age: '40', city: 'یزد', doc: AK, pfile: '', pays: [], disc: {}, settled: false, rem: '', open: false, lines }, extra || {});
/* save a paper file; a changed total is confirmed like the page does */
const save = async (id, a, role = 'staff') => { let r = await h.call(role, 'fxArc', { id, by: 'م', ackDup: 1, ackFile: 1, arc: a, sendId: uuid() });
  if (r && r.ack === 'total') r = await h.call(role, 'fxArc', { id, by: 'م', ackDup: 1, ackFile: 1, ackTotal: Number(String(r.error).split('|')[2]), arc: a, sendId: uuid() }); return r };
const linesOf = id => JSON.parse(sql(`select data from plans where id='${id}'`)[0].data).arc.lines;
const lineOf = (id, lid) => linesOf(id).find(l => l.id === lid);
const svc = n => sql(`select id, price from fin_svc where name='${n}'`)[0], pye = n => sql(`select id from fin_payee where name='${n}'`)[0].id;
const fee = (s, p) => (sql(`select amount from fin_fee where svc='${s}' and payee='${p}'`)[0] || {}).amount || 0;
const dr = async (from, to) => (await h.call('manager', 'm1Rep', { op: 'drRep', from, to }));
const m1 = async (from, to) => (await h.call('manager', 'm1Rep', { from, to }));
const arcRows = d => d.rows.filter(r => r.src === 'arc').map(r => [r.plan, r.day, r.svc, r.qty, r.doc, r.amt, r.dC, r.dD, r.dT, r.net, r.fee, r.ded, r.pay, r.note]).sort((a, b) => J(a) < J(b) ? -1 : 1);
const sum = (R, k) => R.reduce((s, r) => s + (Number(r[k]) || 0), 0);
const m1Arc = m => m.docs.rows.filter(r => /^پرونده‌ی کاغذی/.test(r.note || ''));
const row = (d, plan, s) => d.rows.find(r => r.src === 'arc' && r.plan === plan && r.svc === s);
try {
  await h.call('manager', 'm1Rep', {}); await h.call('manager', 'm43Get', {});
  const G = svc('GBR 1'), H1 = svc('نسج سخت 1'), AL = svc('آلوئولوپلاستی'), ak = pye(AK), sa = pye(SA);
  const fG = fee(G.id, ak), fH = fee(H1.id, sa), fA = fee(AL.id, ak);
  ok(fG > 0 && fH > 0 && fA > 0, 'seed: the three services have a share for their doctor', [fG, fH, fA]);

  // ---- 1) a paper file is entered: the share is recorded on every line
  let r = await save('', arc('بیمار کاغذی الف', [
    L('la-gbr', 'gbr1', AK, 2, 10500000, { t: { m: 'a', v: '2000000' } }),
    L('la-hard', 'hard1', SA, 1, 8000000, { d: { m: 'a', v: '1000000' } }),
    L('la-alv', 'alv1', AK, 1, 4000000, {}),
    L('la-heal', 'heal', AK, 2, 160000, {}),
    L('la-pon', 'pon', AK, 1, 2000000, {}),
    L('la-unk', 'gbr1', 'دکتر ناشناس یزدی', 1, 10500000, {})]));
  ok(r.ok && r.id, 'paper file A saved', r); const A = r.id;
  { const g = lineOf(A, 'la-gbr').sh, hd = lineOf(A, 'la-hard').sh, al = lineOf(A, 'la-alv').sh, he = lineOf(A, 'la-heal').sh, po = lineOf(A, 'la-pon').sh, un = lineOf(A, 'la-unk').sh;
    ok(g && g.v === 1 && g.rows.length === 1 && g.rows[0].f === 2 * fG && g.rows[0].d === 1000000 && g.rows[0].p === 2 * fG - 1000000 && g.rows[0].r === 'fee' && g.rows[0].u === fG && g.doc === AK, 'GBR ×2 with «کل» discount 2,000,000: share, half deduction, payable and rule are on the line', g);
    ok(hd && hd.rows[0].f === fH && hd.rows[0].d === 1000000 && hd.rows[0].p === fH - 1000000, 'hard tissue with doctor-share discount 1,000,000: full deduction recorded', hd);
    ok(al && al.rows[0].f === fA && al.rows[0].d === 0 && al.rows[0].p === fA, 'no discount: payable = share', al);
    ok(he && he.rows[0].f === 320000 && he.rows[0].r === 'fix' && he.rows[0].u === 160000, '«بستن هیلینگ»: the fixed 160,000 per unit is recorded with its rule', he);
    ok(po && po.rows[0].f === 0 && (po.rows[0].r === 'none' || po.rows[0].r === 'clinic'), 'clinic doctor / clinic service: recorded without a share', po);
    ok(!un, 'a line whose doctor is not in the doctors list is not recorded yet (computed as before)', un); }

  // a visit bill of the same service, doctor and day (the neighbouring source that was always stable)
  r = await h.call('accountant', 'finInvSave', { inv: { id: '', day: D1, plan: '', pname: 'بیمار صورتحساب', phone: '09130000001', lines: [{ svc: G.id, payee: ak, qty: 1, price: '' }], discC: 0, discD: 0, parts: 0, pays: [], note: '' } });
  ok(r.ok, 'a visit bill for the same service and doctor', r);

  // ---- 2) one number on both pages (doctors/3)
  const d0 = await dr(D1, D1), m0 = await m1(D1, D1), R0 = arcRows(d0), bill0 = d0.rows.find(x => x.src === 'inv');
  const payArc0 = sum(d0.rows.filter(x => x.src === 'arc'), 'pay'), expPay = (2 * fG - 1000000) + (fH - 1000000) + fA + 320000;
  ok(payArc0 === expPay, '«گزارش پزشکان»: payable of the paper file', [payArc0, expPay]);
  ok(row(d0, A, 'GBR 1') && d0.rows.filter(x => x.src === 'arc' && x.plan === A && x.svc === 'GBR 1' && x.doc === AK)[0].ded === 1000000, '«گزارش پزشکان»: deduction = half of the «کل» discount', row(d0, A, 'GBR 1'));
  ok(sum(m1Arc(m0), 'fee') === payArc0, '«مالی»: the paper-file share equals the payable of «گزارش پزشکان»', [sum(m1Arc(m0), 'fee'), payArc0]);
  ok(m0.docs.total === payArc0 + (bill0 ? bill0.pay : 0) && bill0 && bill0.pay === fG, '«مالی»: doctors total = paper files + bills', [m0.docs.total, payArc0, bill0 && bill0.pay]);
  ok(m0.profit === m0.rcv.total - m0.docs.total - m0.exp.total - m0.mat.total, '«مالی»: profit uses the same doctors total', [m0.profit]);
  { const by = {}; d0.rows.filter(x => !x.clinic).forEach(x => by[x.doc] = (by[x.doc] || 0) + x.pay); const mb = {}; m0.docs.by.forEach(x => mb[x.name] = x.fee);
    ok(Object.keys(by).every(k => !by[k] || mb[k] === by[k]), 'per doctor: «مالی» = «گزارش پزشکان»', [by, mb]); }
  ok(m0.docs.unmatched === 1 && m1Arc(m0).some(x => / — پزشک مشخص نشد$/.test(x.note)) && d0.rows.some(x => x.note === 'پزشک در جدول پزشکان پیدا نشد'), 'the unknown doctor is still flagged on both pages', [m0.docs.unmatched]);

  // ---- 3) the fee table / a patient tariff changes later: the past stays (doctors/1)
  r = await h.call('manager', 'm43Save', { rows: [{ svc: G.id, payee: ak, mode: 'a', val: '3000000' }, { svc: AL.id, payee: '*', mode: 'p', val: '50' }], by: 'مدیر' }); ok(r.ok && fee(G.id, ak) === 3000000, 'manager changes the share of GBR 1 (amount) and of آلوئولوپلاستی (50%)', r.error);
  r = await h.call('manager', 'finCatSave', { t: 'svc', x: { id: AL.id, name: 'آلوئولوپلاستی', cat: 's', price: '30000000', rule: 'doctor', ord: 1 } }); ok(r.ok !== false && fee(AL.id, ak) === 15000000, 'only the patient tariff of a percent service changes → fin_fee moves', [r.error, fee(AL.id, ak)]);
  r = await h.call('manager', 'finCatSave', { t: 'fees', x: { rows: [{ svc: H1.id, payee: sa, amount: '1234567' }] } }); ok(r.ok !== false && fee(H1.id, sa) === 1234567, 'accountant-style fee edit of نسج سخت 1', r.error);
  const d1 = await dr(D1, D1), m1b = await m1(D1, D1);
  ok(J(arcRows(d1), 1e5) === J(R0, 1e5), '«گزارش پزشکان»: every paper-file row of the past period is unchanged', [arcRows(d1), R0]);
  ok(m1b.docs.total === m0.docs.total && m1b.profit === m0.profit && sum(m1Arc(m1b), 'fee') === payArc0, '«مالی»: doctors total and profit of the past period are unchanged', [m1b.docs.total, m0.docs.total]);
  ok(d1.rows.find(x => x.src === 'inv').fee === fG, 'the visit bill keeps its recorded share too (as before)');

  // ---- 4) the mapping table changes later: recorded rows stay, both pages still agree
  r = await h.call('manager', 'm1Rep', { op: 'drMapSave', map: { alv1: 'هزینه هلینگ' } }); ok(r.ok && r.map.alv1 === 'هزینه هلینگ', 'mapping alv1 → another service', r.error);
  const d2 = await dr(D1, D1), m2 = await m1(D1, D1);
  ok(J(arcRows(d2), 1e5) === J(R0, 1e5) && sum(m1Arc(m2), 'fee') === payArc0 && m2.docs.total === m0.docs.total, 'after the mapping change the recorded rows and both totals are the same', [arcRows(d2).length, m2.docs.total]);
  r = await h.call('manager', 'm1Rep', { op: 'drMapSave', map: {} }); ok(r.ok, 'mapping back to default');

  // ---- 5) new work takes today's table
  r = await save('', arc('بیمار کاغذی ب', [L('lb-gbr', 'gbr1', AK, 1, 10500000, {}, { day: D2 }), L('lb-alv', 'alv1', AK, 1, 4000000, {}, { day: D2 })])); ok(r.ok, 'paper file B entered after the change', r); const B = r.id;
  { const d = await dr(D2, D2), m = await m1(D2, D2); ok(row(d, B, 'GBR 1').fee === 3000000 && row(d, B, 'آلوئولوپلاستی').fee === 15000000, 'new paper-file work uses the new shares', arcRows(d));
    ok(sum(m1Arc(m), 'fee') === 18000000 && m.docs.total === 18000000, '«مالی» agrees for the new work', m.docs.total); }

  // ---- 6) editing a file: an unchanged line keeps its recorded share; a changed line takes today's table
  const A0 = linesOf(A), cp = id => { const l = JSON.parse(JSON.stringify(A0.find(x => x.id === id))); delete l.sh; return l };
  { const g = cp('la-gbr'), hd = cp('la-hard'), al = cp('la-alv'), he = cp('la-heal'), po = cp('la-pon'), un = cp('la-unk');
    g.note = 'یادداشت تازه'; g.ds = { t: { m: 'a', v: '4000000' } }; /* same work, other discount */ al.n = 2; /* the count changes */ un.doc = AK; /* the doctor is corrected */
    r = await save(A, arc('بیمار کاغذی الف', [g, hd, al, he, po, un])); ok(r.ok && r.edit === 1, 'file A edited', r);
    const g2 = lineOf(A, 'la-gbr').sh, h2 = lineOf(A, 'la-hard').sh, a2 = lineOf(A, 'la-alv').sh, u2 = lineOf(A, 'la-unk').sh;
    ok(g2.rows[0].f === 2 * fG && g2.rows[0].u === fG && g2.rows[0].d === 2000000 && g2.rows[0].p === 2 * fG - 2000000, 'unchanged work, changed discount: the recorded share stays, deduction and payable follow the new discount', g2);
    ok(h2.rows[0].f === fH && h2.rows[0].p === fH - 1000000 && J(h2) === J(A0.find(x => x.id === 'la-hard').sh), 'untouched line: the whole record is the same', h2);
    ok(a2.rows[0].f === 2 * 15000000 && a2.rows[0].u === 15000000, 'changed count: today\'s share × the new count', a2);
    ok(u2 && u2.rows[0].f === 3000000 && u2.doc === AK, 'corrected doctor: recorded now with today\'s share', u2);
    const d = await dr(D1, D1), m = await m1(D1, D1), pa = sum(d.rows.filter(x => x.src === 'arc'), 'pay');
    ok(pa === (2 * fG - 2000000) + (fH - 1000000) + 30000000 + 320000 + 3000000 && sum(m1Arc(m), 'fee') === pa, 'both pages after the edit', [pa, sum(m1Arc(m), 'fee')]); }
  // saving again without a change keeps every record byte for byte
  { const before = J(linesOf(A).map(l => l.sh), 1e5); r = await save(A, arc('بیمار کاغذی الف', linesOf(A).map(l => { const x = JSON.parse(JSON.stringify(l)); delete x.sh; return x })));
    ok(r.ok && J(linesOf(A).map(l => l.sh), 1e5) === before, 'saving the file again without a change leaves the records as they are', r); }

  // ---- 7) who sees the record
  { const gs = await h.call('staff', 'get', { id: A }), gm = await h.call('manager', 'get', { id: A }), gd = await h.call('doctor', 'get', { id: A });
    const has = g => !!(g && g.data && g.data.arc && (g.data.arc.lines || []).some(l => l && l.sh));
    ok(gs && gs.data && gs.data.arc && gs.data.arc.lines.length === 6 && !has(gs) && !has(gd), 'reception and the doctor do not get the recorded doctor share', [has(gs), has(gd)]);
    ok(has(gm), 'the manager does'); }

  // ---- 8) an old file-wide doctor-share discount is still spread by doctor share, on top of the records
  r = await save('', arc('بیمار کاغذی ج', [L('lc-1', 'gbr1', AK, 1, 10500000, {}, { day: D3 }), L('lc-2', 'gbr1', AK, 3, 10500000, {}, { day: D3 })], { disc: { c: { m: 'a', v: '0' }, d: { m: 'a', v: '4000000' } } })); ok(r.ok, 'paper file C with a file-wide doctor-share discount', r); const C = r.id;
  { const d = await dr(D3, D3), m = await m1(D3, D3), X = d.rows.filter(x => x.plan === C);
    ok(X.length === 2 && sum(X, 'fee') === 12000000 && sum(X, 'ded') === 4000000 && sum(X, 'pay') === 8000000 && X.find(x => x.qty === 1).ded === 1000000, 'spread 1,000,000 / 3,000,000 by share; payable 8,000,000', X.map(x => [x.qty, x.fee, x.ded, x.pay]));
    ok(sum(m1Arc(m), 'fee') === 8000000, '«مالی» shows the same 8,000,000', sum(m1Arc(m), 'fee')); }

  // ---- 9) the release: rows that have no record are backfilled once with what the report shows at that moment
  const marker = sql(`select v from kv where k='fa1e:back'`); ok(marker.length === 1, 'the backfill marker exists after the first use', marker);
  ok(sql(`select n from audit where action='fa1eBack'`).length === 1, 'one audit row (nothing to record on an empty clinic)');
  /* make the database look like before the release: no record on any line, no marker, no audit row */
  for (const o of sql(`select id, data from plans where id like 'arc-%'`)) { const d = JSON.parse(o.data); d.arc.lines.forEach(l => { delete l.sh }); const s = new DatabaseSync(dbf); s.prepare('UPDATE plans SET data=? WHERE id=?').run(JSON.stringify(d), o.id); s.close(); }
  sql(`delete from kv where k='fa1e:back'`); sql(`delete from audit where action='fa1eBack'`);
  /* this process already ran its backfill, so it now reads every line from today's tables — the report «right now» */
  const FROM = day(-60), TO = day(0), live = await dr(FROM, TO), liveM = await m1(FROM, TO), RL = arcRows(live);
  ok(row(live, A, 'GBR 1') && live.rows.filter(x => x.plan === A && x.svc === 'GBR 1').every(x => x.fee === x.qty * 3000000), 'without records the report follows today\'s table (the old behaviour)', RL.slice(0, 3));
  await h.stop(); h = await boot();
  ok(linesOf(A).every(l => !l.sh), 'new process started; nothing recorded yet');
  r = await h.call('staff', 'list', {}); ok(r && r.ok !== false, 'first use after the release (reception opens the list)');
  const nRec = id => linesOf(id).filter(l => l.sh && l.sh.bf === 1).length;
  ok(nRec(A) === 6 && nRec(B) === 2 && nRec(C) === 2, 'every line of every paper file has a record now', [nRec(A), nRec(B), nRec(C)]);
  const au = sql(`select * from audit where action='fa1eBack'`), info = au.length ? JSON.parse(au[0].info) : {};
  const shAll = [A, B, C].flatMap(id => linesOf(id)).flatMap(l => l.sh.rows);
  ok(au.length === 1 && info.lines === 10 && info.files === 3 && info.share === sum(shAll, 'f') && info.payable === sum(shAll, 'p') && info.deduction === sum(shAll, 'd') && /10 ردیف از 3 پرونده/.test(info.note || '') && info.note.includes(Math.round(info.payable).toLocaleString('en-US')), 'one audit row with the count and the totals (also in the note the change log shows)', info);
  const after = await dr(FROM, TO), afterM = await m1(FROM, TO);
  ok(J(arcRows(after), 1e5) === J(RL, 1e5), 'the release moves no number of «گزارش پزشکان»', [arcRows(after).length, RL.length]);
  ok(afterM.docs.total === liveM.docs.total && afterM.profit === liveM.profit, '… and none of «مالی»', [afterM.docs.total, liveM.docs.total]);
  ok(info.share === sum(after.rows.filter(x => x.src === 'arc'), 'fee') && info.payable === sum(after.rows.filter(x => x.src === 'arc'), 'pay') + 4000000, 'the audit totals are the shares the report shows (file C: its file-wide 4,000,000 is taken off in the report)', [info, sum(after.rows.filter(x => x.src === 'arc'), 'fee'), sum(after.rows.filter(x => x.src === 'arc'), 'pay')]);
  // the table changes after the backfill: the past stays
  r = await h.call('manager', 'm43Save', { rows: [{ svc: G.id, payee: ak, mode: 'a', val: '7777777' }], by: 'مدیر' }); ok(r.ok && fee(G.id, ak) === 7777777, 'the share of GBR 1 changes again');
  const after2 = await dr(FROM, TO), after2M = await m1(FROM, TO);
  ok(J(arcRows(after2), 1e5) === J(RL, 1e5) && after2M.docs.total === liveM.docs.total, 'backfilled rows do not follow the table any more', [after2M.docs.total, liveM.docs.total]);
  // never twice: more use, a new process, and even a lost marker write nothing and add no audit row
  const snap = () => J(sql(`select id, data from plans where id like 'arc-%' order by id`), 1e6), s0 = snap();
  await h.call('staff', 'list', {}); await h.call('manager', 'm43Get', {}); await dr(FROM, TO);
  await h.stop(); h = await boot(); await h.call('staff', 'list', {}); await m1(FROM, TO);
  ok(snap() === s0 && sql(`select n from audit where action='fa1eBack'`).length === 1, 'a second run changes nothing and logs nothing');
  sql(`delete from kv where k='fa1e:back'`); await h.stop(); h = await boot(); await h.call('staff', 'list', {});
  ok(snap() === s0 && sql(`select n from audit where action='fa1eBack'`).length === 1 && sql(`select v from kv where k='fa1e:back'`).length === 1, 'even with the marker lost: no row rewritten, still one audit row, marker back');
  ok(!/fa1e (back|ctx|sh)/.test(h.log()), 'no backfill error in the server log', h.log().slice(-300));
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
await h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
