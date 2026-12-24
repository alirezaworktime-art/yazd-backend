// other-services-same-name.ui.test.mjs: td4 #5 review D1 — two «سایر خدمات» rows with the same name (and an old total row) keep each its own count,
// teeth and doctor when the session is opened again: same-day edit, leaving and coming back (draft), and the manager correction. Cost, invoice qty and
// each doctor's share stay as recorded. Run: WORKER=<bundle> node other-services-same-name.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A; const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const OLD = REC.queueAdd[0].req.id, T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const state = async id => { const pn = PN(), S = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg).sessions[0], L = [];
  for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) if (/سایر خدمات/.test(l.why || '')) L.push([Number(l.qty), Number(l.price), Number(l.amt), Number(l.fee) || 0, pn[l.payee] || '']);
  const b = (await h.must('consultant', 'get', { id })).bal || {}; return { oth: S.oth, othx: S.othx.map(x => [x.n, (x.teeth || []).join(','), x.doc]), total: b.total, L: L.sort((a, c) => a[1] - c[1]) } };
const nm = 'بیمار سایر هم‌نام', id = await mk(nm);
const M = h.sql("select id from fin_svc where name='متفرقه'")[0].id; h.sql(`insert or replace into fin_fee (svc,payee,amount) select '${M}', id, 100000 from fin_payee where name like '%صادقی%' or name like '%اکبر%'`);
{ const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = false; q.session.last = 0; q.last = 0;
  q.planned = T(id); q.session.s.ext.sel = []; q.session.st = {};
  q.session.oth = [{ t: 'کشیدن', amt: '400,000', u: 1 }, { t: 'کشیدن', amt: '250,000', u: 1 }, { t: 'قدیمی', amt: '900,000' }];
  q.session.othx = [{ teeth: ['UR1', 'UR2', 'UR3'], n: 3, doc: 'دکتر صادقی' }, { teeth: [], n: 1, doc: 'دکتر اکبرپور' }, { teeth: [], n: 3, doc: '' }]; q.actual = q.planned + 2350000;
  const r = await h.must('surgery', 'surgSave', q); }
const S0 = await state(id); console.log('S0', JSON.stringify(S0).slice(0, 600));
ok(S0.othx[0][0] === 3 && S0.othx[1][0] === 1 && S0.L.length === 3, 'setup: three rows, the two «کشیدن» with their own count and doctor', S0);
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }); const PE = [];
const login = async (role, vw = 1280, vh = 800) => { const c = await b.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3200); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const rowsX = p => p.evaluate(() => surgeryDay.oth.filter(o => String(o.t || '').trim()).map(o => [String(o.t).trim(), Number(String((o.x || {}).n || '').replace(/[^\d]/g, '')) || 0, ((o.x || {}).teeth || []).join(','), (o.x || {}).doc || '']));
const want = JSON.stringify([['کشیدن', 3, 'UR1,UR2,UR3', 'دکتر صادقی'], ['کشیدن', 1, '', 'دکتر اکبرپور'], ['قدیمی', 3, '', '']]);
const save = async p => { await p.evaluate(() => { const bt = document.getElementById('sgSave'); bt.scrollIntoView(); bt.click() }); await W(1200); const t = await p.evaluate(() => (document.getElementById('srBody') || {}).textContent || ''); await p.click('#srOk'); await W(3500); return t };
try {
  let p = await login('surgery'); await p.evaluate(() => openRoleTile('surg')); await W(1200); await p.click('[data-m42de]'); await W(2500);
  ok(JSON.stringify(await rowsX(p)) === want, 'same-day edit: each row comes back with its own count, teeth and doctor', await rowsX(p));
  await p.evaluate(() => showView('queue')); await W(1000); await p.evaluate(() => openRoleTile('surg')); await W(800); await p.click('[data-m42de]'); await W(2500);
  ok(JSON.stringify(await rowsX(p)) === want, 'leaving and coming back (draft): still each row its own', await rowsX(p));
  const rv = await save(p); ok(/۳ × ۴۰۰٬۰۰۰ = ۱٬۲۰۰٬۰۰۰/.test(rv) && /— ۲۵۰٬۰۰۰ تومان/.test(rv) && !/۳ × ۲۵۰٬۰۰۰/.test(rv), 'the review shows 3 × 400,000 and 250,000 (D2)', rv.slice(0, 400));
  let S1 = await state(id); ok(JSON.stringify(S1) === JSON.stringify(S0), 'same-day edit saved with no change: cost, invoice qty and each doctor\'s share unchanged', { S0, S1 });
  await p.context().close();
  p = await login('manager'); await p.evaluate(({ id }) => openFile(id, 'x'), { id }); await W(1800); await p.click('#pfActs [data-m43bfix]'); await W(2800);
  ok(JSON.stringify(await rowsX(p)) === want, 'manager correction: each row its own', await rowsX(p));
  await save(p); S1 = await state(id); ok(JSON.stringify(S1) === JSON.stringify(S0), 'manager correction saved with no change: everything unchanged', { S0, S1 });
  await p.context().close();
} catch (e) { console.log('ERR', e.message.slice(0, 400)); bad++ }
ok(!PE.length, 'no page errors', PE.slice(0, 3)); await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
