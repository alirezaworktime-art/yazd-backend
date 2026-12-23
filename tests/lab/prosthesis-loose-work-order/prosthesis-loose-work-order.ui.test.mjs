// prosthesis-loose-work-order.ui.test.mjs: «ثبت کار امروز» stores the prosthesis session with its tooth chart; the lab order has its own button on the card (tests/lab/prosthesis-card-lab-order).
// Run: node scripts/run-test.mjs <this file>
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = []; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const rx0 = (await h.call('doctor', 'rxGet', {})).tpl;
const toDis = async (name) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(REC.queueAdd[0].req.id).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  await h.must('staff', 'rxGive', { id, ids: [rx0.items[0].id], by: 'منشی' }); await h.must('staff', 'fxFile', { op: 'set', id, file: String(2000 + Math.floor(Math.random() * 7000)), by: 'منشی' }); await h.call('staff', 'discharge', { id, by: 'منشی' }); return id };
const P = id => JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}');
const labsOf = id => h.sql(`select id, st, due, data from labs where plan='${id}' order by created`).map(l => Object.assign(l, { data: JSON.parse(l.data || '{}') }));
const p1 = await toDis('بیمار دستورکار'); await h.travel(1);
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vw = 1280, vh = 800) => { const c = await b.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const st = p => p.evaluate(() => { const v = e => !!e && e.offsetParent !== null, q = s => document.querySelector(s); return { go: v(q('#m47Go')), form: v(q('#pfBody .h9form')), hd: v(q('#m47Hd')), lab: (q('#pfActs #l5Lab') || {}).textContent || '', save: (q('#pfActs #l5Save') || {}).textContent || '', star: [...document.querySelectorAll('#pfBody .l8req')].some(v), drop: v(q('#h9Drop')), msg: (q('#l5Msg') || {}).textContent || '', sheet: !q('#pfSheet').hidden, chart: v(q('#pfBody .pk4teeth')), base: (typeof labOrderDraft !== 'undefined' && labOrderDraft && labOrderDraft.h9 ? labOrderDraft.h9.base : []).join(','), pon: (typeof labOrderDraft !== 'undefined' && labOrderDraft && labOrderDraft.h9 ? labOrderDraft.h9.pon : []).join(',') } });
try {
  const p = await login('surgery');
  // m58a (owner, 2026-11-20): the card has two separate buttons, today's work and the lab order; the session page holds no work order any more
  await p.evaluate(id => openProsthesisSession(id, 'بیمار دستورکار', ''), p1); await W(1200); let s = await st(p);
  ok(s.sheet && s.chart && !s.go && !s.form && !s.hd && !s.lab && s.save === 'ثبت کار امروز', 'session page: the work and its chart, no work order, one button «ثبت کار امروز»', s);
  await p.click('#pfActs #l5Save'); await W(600); s = await st(p); ok(s.sheet && /پایه \/ پونتیک/.test(s.msg) && !(P(p1).sess || []).length, 'the chart of the session is asked', s);
  await p.click('[data-pk4t="UR6"]'); await p.click('[data-pk4t="UR5"]'); await p.click('[data-pk4t="UR5"]'); await p.fill('#ps_note', 'قالب گرفته شد'); await W(200); await p.click('#pfActs #l5Save'); for (let i = 0; i < 40 && (await st(p)).sheet; i++) await W(250);
  const pr = P(p1); ok(labsOf(p1).length === 0 && pr.sess && pr.sess.length === 1 && pr.sess[0].pt.UR6 === 'a' && pr.sess[0].pt.UR5 && pr.sess[0].pt.UR5 !== 'a' && pr.sess[0].note === 'قالب گرفته شد', 'the session is stored with its chart and note, without a lab order', pr.sess);
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
