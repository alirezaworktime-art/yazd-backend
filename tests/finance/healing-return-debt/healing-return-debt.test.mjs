// healing-return-debt.test.mjs (server): «عودت هیلینگ» — a returned healing is no longer owed anywhere (badge, open surgery difference, settlement), whether
// the healing was on top of the plan or inside its surgery part, and it gives back the price charged on the surgery day, whatever the settings say later.
// Run: WORKER=<bundle> node healing-return-debt.test.mjs
import { freePort } from '../../harness/free-port.mjs';
import { start, uuid, REC } from '../../harness/audit/A.mjs'; import { spawn } from 'node:child_process'; import path from 'node:path';
let bad = 0; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id;
const row = id => h.sql(`select total, settle, surg, data from plans where id='${id}'`)[0], sg = id => JSON.parse(row(id).surg);
const setIp = (id, ip) => { const d = JSON.parse(row(id).data); d.h.iOnly = 1; d.s.imp.ip = Object.assign({}, ip); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`) };
const heal = async v => { const s = JSON.parse((h.sql("select v from kv where k='settings'")[0] || {}).v || '{}'); await h.must('manager', 'settings', { settings: { prices: Object.assign({}, s.prices, { io_heal: { price: String(v) } }) } }) };
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
/* a patient operated with hl healings: extra = the surgery cost above the plan, paid = what he paid before the surgery (from the plan's surgery part S) */
const operated = async (name, ip, hl, extra, paid) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id); setIp(id, ip);
  const d = JSON.parse(row(id).data), T = Number(row(id).total), S = Math.round(d.parts.S * T / (d.parts.S + d.parts.P)); const p = paid(S, T); if (p) await pay(id, p); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.session.hl = hl; q.planned = T; q.actual = T + extra; if (!ip.ioh) q.hp = extra / hl; /* no tariff in the plan: the page says the price it counted with */
  await h.must('surgery', 'surgSave', q); return { id, S, T } };
const owe = async id => (await h.must('staff', 'get', { id })).owe || {};
const paidSum = id => Number(h.sql(`select coalesce(sum(amount),0) s from pays where plan='${id}' and st='ok'`)[0].s);
const refunds = id => h.sql(`select amount, st from refunds where plan='${id}'`);
const ret = (id, n) => h.call('staff', 'hlReturn', { id, n, by: 'پذیرش', sendId: uuid() });
/* a second process on the same database = the next start of the server; gives back its stop */
const second = async h => { const db = h.sql('pragma database_list')[0].file, dir = path.dirname(db), port = await freePort(); let log = ''; const p = spawn(process.execPath, ['--no-warnings', new URL('../../harness/audit/server-clock.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], { env: { ...process.env, APP_DIR: path.join(dir, 'app'), DB_FILE: db, RUN_DIR: dir, PORT: String(port), HOST: '127.0.0.1', IMPORT_KEY: '', BACKUP_HASH: '', CLOCK: path.join(dir, 'clock') }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d); for (let i = 0; i < 150 && !/listening/.test(log); i++) await new Promise(r => setTimeout(r, 100)); await fetch('http://127.0.0.1:' + port + '/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ping' }) }); return () => p.kill('SIGTERM') };
const cash = amount => [{ kind: 'cash', amount }];
try {
  // ---------- the healing on top of the plan (no «هزینه هیلینگ» mark), not paid
  const a = await operated('نمونه عودت الف', { ioh: '3,000,000' }, 1, 3000000, S => S);
  let w = await owe(a.id); ok(w.d === 3000000 && row(a.id).settle === 'pending', 'before the return: the healing is owed', { w, settle: row(a.id).settle });
  let r = await ret(a.id, 1); ok(r.ok && r.amount === 3000000 && r.refund === 0, 'the return takes 3,000,000 off, nothing to refund', r);
  w = await owe(a.id); ok(w.d === 0 && (w.later || []).reduce((s, x) => s + x.a, 0) === a.T - a.S, 'nothing is owed now; the prosthesis part waits', { w, P: a.T - a.S });
  ok(row(a.id).settle === 'done', 'the surgery difference is closed', row(a.id).settle);
  r = await h.call('staff', 'settleDone', { id: a.id, pays: cash(3000000), by: 'م', sendId: uuid() }); ok(!r.ok && paidSum(a.id) === a.S, 'reception cannot collect the returned healing', { r, paid: paidSum(a.id) });
  r = await h.must('staff', 'rcmJoint', { op: 'bal', ids: [a.id, (await operated('نمونه عودت همراه', { ioh: '1,000,000' }, 0, 0, S => S)).id] }); ok(r.files[0].sOwe === 0, 'a joint payment asks nothing for its surgery part', r.files[0]);
  // ---------- one of two healings returned, other extra work still owed
  const b = await operated('نمونه عودت ب', { ioh: '1,000,000' }, 2, 5000000, S => S);
  r = await ret(b.id, 1); w = await owe(b.id); ok(r.ok && w.d === 4000000 && row(b.id).settle === 'pending', 'one returned: 4,000,000 of 5,000,000 is still owed', { r, w, settle: row(b.id).settle });
  r = await h.call('staff', 'settleDone', { id: b.id, pays: cash(5000000), by: 'م', sendId: uuid() }); ok(!r.ok && paidSum(b.id) === b.S, 'the old difference is refused', r);
  r = await h.call('staff', 'settleDone', { id: b.id, pays: cash(4000000), by: 'م', sendId: uuid() }); w = await owe(b.id); ok(r.ok && w.d === 0 && row(b.id).settle === 'done', 'the rest is collected and closes the difference', { r, w });
  r = await ret(b.id, 1); w = await owe(b.id); ok(r.refund === 1000000 && (w.later || []).reduce((s, x) => s + x.a, 0) === b.T - b.S, 'the second healing was paid with the difference: it is given back, the prosthesis part stays in full', { r, w });
  ok(r.ok && row(b.id).settle === 'done' && (await h.must('consultant', 'get', { id: b.id })).bal.total === b.T + 3000000, 'the second return: the file falls by 1,000,000 more, the closed difference stays closed', r);
  // ---------- the healing inside the plan's surgery part («هزینه هیلینگ» ticked), other extra work owed: taken off once
  const c = await operated('نمونه عودت پ', { ioh: '1,000,000', hlc: '1' }, 2, 5000000, S => S);
  r = await ret(c.id, 2); w = await owe(c.id); ok(r.ok && w.d === 3000000 && (w.later || []).reduce((s, x) => s + x.a, 0) === c.T - c.S, 'healing inside the plan: taken off once', { r, w });
  // ---------- paid in full: the money comes back, nothing is owed
  const e = await operated('نمونه عودت ت', { ioh: '1,000,000' }, 2, 2000000, (S, T) => T + 2000000);
  r = await ret(e.id, 2); w = await owe(e.id); ok(r.ok && r.refund === 2000000 && w.d === 0 && refunds(e.id).length === 1 && refunds(e.id)[0].st === 'open' && row(e.id).settle === 'done', 'paid healings: one open refund, the difference closed', { r, w, f: refunds(e.id) });
  // ---------- a return recorded before this rule: the difference is still open in the file, but nothing is collected and no refund is lost
  const old = id => { const s = sg(id); s.settledDiff = 0; delete s.settledAt; s.hlLog.forEach(x => delete x.off); h.sql(`update plans set settle='pending', surg='${JSON.stringify(s).replace(/'/g, "''")}' where id='${id}'`) };
  const k = await operated('نمونه عودت قدیمی', { ioh: '3,000,000' }, 1, 3000000, S => S); await ret(k.id, 1); old(k.id);
  r = await h.call('staff', 'settleDone', { id: k.id, pays: cash(3000000), by: 'م', sendId: uuid() }); ok(!r.ok && paidSum(k.id) === k.S && (await owe(k.id)).d === 0, 'an earlier return: nothing is collected for it', r);
  r = await h.call('staff', 'settleDone', { id: k.id, by: 'م', sendId: uuid() }); ok(r.ok && row(k.id).settle === 'done', '… and the difference can be closed without money', r);
  old(e.id); r = await h.call('staff', 'settleDone', { id: e.id, by: 'م', sendId: uuid() }); ok(r.ok && refunds(e.id).length === 1 && refunds(e.id)[0].st === 'open' && refunds(e.id)[0].amount === 2000000, 'an earlier paid return: its refund stays open', { r, f: refunds(e.id) });
  // ---------- the first start of this version: an open settlement with such an earlier return asks for the rest only
  { const n = await operated('نمونه عودت پیش از نسخه', { ioh: '3,000,000' }, 2, 6000000, S => S), z = await operated('نمونه عودت کامل پیش از نسخه', { ioh: '3,000,000' }, 1, 3000000, S => S); for (const y of [n, z]) { await ret(y.id, 1); old(y.id) }
    h.sql("delete from kv where k='hlOffOnce'"); const u = await second(h), s = JSON.parse(h.sql(`select surg from plans where id='${n.id}'`)[0].surg);
    ok(s.diff - s.settledDiff === 3000000 && row(n.id).settle === 'pending', 'the open difference is the healing he kept', [s.diff, s.settledDiff]); ok(row(z.id).settle === 'done', 'nothing left: closed'); u(); 
    r = await h.call('staff', 'settleDone', { id: n.id, pays: cash(6000000), by: 'م', sendId: uuid() }); ok(!r.ok && /3000000/.test(r.error), 'a page opened before is told what is left', r);
    r = await h.call('staff', 'settleDone', { id: n.id, pays: cash(3000000), by: 'م', sendId: uuid() }); ok(r.ok && row(n.id).settle === 'done' && (await owe(n.id)).d === 0, 'the rest is collected', r); }
  // ---------- the price of the surgery day
  await heal(1000000);
  const f = await operated('نمونه عودت ث', {}, 2, 2000000, (S, T) => T + 2000000);
  const line = () => h.sql(`select lines from fin_inv where plan='${f.id}' and st='ok'`).flatMap(v => JSON.parse(v.lines)).filter(l => l.name === 'هیلینگ امانی');
  ok(line().length === 1 && line()[0].price === 1000000, 'surgery day: 2 × 1,000,000 on the invoice', line());
  await heal(1500000);
  r = await h.must('staff', 'hlReturn', { id: f.id, op: 'info' }); ok(r.p === 1000000, 'the file shows the price that was charged', r);
  r = await ret(f.id, 1); ok(r.ok && r.amount === 1000000 && r.refund === 1000000 && sg(f.id).hlBack === 1000000, 'the return gives back what was charged, not the new tariff', r);
  setIp(f.id, {}); /* a session recorded before the price was kept in the plan */
  r = await ret(f.id, 1); ok(r.ok && r.amount === 1000000 && r.refund === 1000000, 'an older session: the price is read from that day’s invoice', r);
  const g = await operated('نمونه عودت ج', { ioh: '700,000' }, 1, 700000, (S, T) => T + 700000);
  r = await ret(g.id, 1); ok(r.ok && r.amount === 700000 && JSON.parse(row(g.id).data).s.imp.ip.ioh === '700,000', 'a plan with its own price keeps it', r);
  // ---------- another extra cost after an earlier paid return: all of it is asked, less the open refund only
  const fix = (id, delta, f) => { const s = sg(id), ses = JSON.parse(JSON.stringify(s.sessions[0])); if (f) f(ses); return h.call('manager', 'surgFix', { id, n: 1, session: ses, actual: s.actual + delta, by: 'مدیر', sendId: uuid() }) };
  const unmark = id => { const s = sg(id); s.hlLog.forEach(x => delete x.off); h.sql(`update plans set surg='${JSON.stringify(s).replace(/'/g, "''")}' where id='${id}'`) };
  const m = await operated('نمونه عودت چ', { ioh: '1,000,000', hlc: '1' }, 1, 0, (S, T) => T); await ret(m.id, 1); unmark(m.id);
  r = await fix(m.id, 5000000); ok(r.ok && r.fx7net === 1000000 && sg(m.id).diff - sg(m.id).settledDiff === 4000000, 'an earlier paid return, then 5,000,000 more work: 1,000,000 netted once, 4,000,000 left', { r, sd: sg(m.id).settledDiff });
  r = await h.call('staff', 'settleDone', { id: m.id, pays: cash(4000000), by: 'م', sendId: uuid() }); w = (await h.must('consultant', 'get', { id: m.id })).bal; ok(r.ok && w.rest === 0 && w.credit === 0 && row(m.id).settle === 'done', '… collected, and the file ends at 0', { r, w });
  // ---------- a session cannot lose healings that were already returned
  const p = await operated('نمونه عودت ح', { ioh: '3,000,000' }, 1, 3000000, S => S); await ret(p.id, 1); const none = x => { x.hl = 0; delete x.hlk };
  r = await fix(p.id, -3000000, none); ok(!r.ok && row(p.id).settle === 'done' && sg(p.id).sessions[0].hl === 1, 'manager correction: fewer healings than returned is refused, nothing changes', r);
  { const s = sg(p.id), x = JSON.parse(JSON.stringify(s.sessions[0])); none(x); r = await h.call('surgery', 'surgEdit', { id: p.id, n: 1, session: x, actual: s.actual - 3000000, planned: s.planned, finish: true, by: 'م', sendId: uuid() }); ok(!r.ok && J(sg(p.id), 1e6) === J(s, 1e6), 'same-day correction: refused too, nothing changes', r); }
  r = await fix(p.id, 0); ok(r.ok && row(p.id).settle === 'done', 'a correction that keeps the healings is saved', r);
  // ---------- an older session (no price in the plan) corrected after the settings changed: the price charged stays
  await heal(1000000); const q = await operated('نمونه عودت خ', {}, 2, 2000000, (S, T) => T + 2000000); setIp(q.id, {}); await heal(1500000);
  const s0 = J(sg(q.id), 1e6); r = await fix(q.id, 1000000); ok(!r.ok && J(sg(q.id), 1e6) === s0 && JSON.parse(row(q.id).data).s.imp.ip.ioh === '1000000', 'the page priced it at the new tariff: asked to refresh, the price charged is kept in the plan', r);
  r = await fix(q.id, 0); ok(r.ok, 'sent again after the refresh: saved', r); r = await ret(q.id, 2); ok(r.ok && r.amount === 2000000 && r.refund === 2000000, 'the return gives back the 2,000,000 charged', r);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
