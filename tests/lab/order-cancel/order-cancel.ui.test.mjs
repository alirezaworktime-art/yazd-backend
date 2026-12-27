// order-cancel.ui.test.mjs: the two cancel buttons of the order page, the dialog with the amount, and taking the cancel back. Fake orders only.
import { createRequire } from 'node:module'; import * as A from '../../harness/audit/A.mjs';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const M5 = (op, b = {}) => h.must('lab', 'lab5', Object.assign({ op }, b)), P = { S: 'sup-cancel-9', R: 'rec-cancel-9' };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  for (const [name, pw, lab] of [['سرپرست آزمون', P.S, { depts: [], sup: 1 }], ['پذیرش آزمون', P.R, { depts: [], recep: 1 }]]) await h.must('manager', 'userSave', { u: { name, role: 'lab', pw, lab } });
  const D = await h.must('lab', 'labDefs', {}), dep = D.depts.filter(d => !/طراح|اسکن|ارسال|خروج|scan|design/i.test(d.name) && !((d.flags || {}).upload || (d.flags || {}).test || (d.flags || {}).single)).slice(0, 2).map(d => ({ d: d.id }));
  const proc = (await h.must('lab', 'labDefs', { op: 'proc', x: { name: 'پروسه آزمون', steps: dep } })).id, w1 = (await h.must('lab', 'labDefs', { op: 'wt', x: { name: 'کار یک', proc } })).id;
  const pl = (await M5('plistSave', { x: { name: 'لیست آزمون', items: [{ n: 'یک', u: 'tooth', p: 1000001, w: [w1] }] } })).id, acct = (await M5('acctSave', { x: { name: 'مرکز آزمون', kind: 'clinic', plist: pl } })).id;
  const mk = async start => { const r = await h.must('lab', 'lab4New', { name: 'سفارش آزمون', clinic: 'مرکز آزمون', acct, lid: A.uuid(), order: { for: 'tryin', teeth: ['UR5', 'UR4'], note: '' } }); if (start) await h.must('lab', 'labStart', { lid: r.id, wt: w1, proc }); return r.id };
  const st = id => h.sql(`select st from labs where id='${id}'`)[0].st, sum = id => h.sql(`select coalesce(sum(total),0) s from lab_inv where lab='${id}' and st<>'void'`)[0].s;
  const login = async (vw, pw) => { const c = await b.newContext({ viewport: { width: vw, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message)); await p.goto(h.url); await p.click('[data-lrole="lab"]'); await p.fill('#lg_pw', pw); await p.click('#lgGo'); await W(3500); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return [c, p] };
  const open = async (p, id) => { await p.evaluate(i => openLabOrderSheet(i), id); await W(1800); return p.evaluate(() => { const L = [...document.querySelectorAll('#l2In [data-lcancel]')].map(x => x.getBoundingClientRect()), box = document.getElementById('l2In').getBoundingClientRect(); return { n: L.length, out: L.some(r => !r.width || r.left < box.left - 1 || r.right > box.right + 1), same: L.length === 2 && Math.abs(L[0].height - L[1].height) < 1 } }) };
  for (const vw of [1366, 390]) {
    const [c, p] = await login(vw, P.S), a = await mk(1); let s = await open(p, a); ok(s.n === 2 && !s.out && s.same, vw + ': the two buttons on the order page', s);
    await p.locator('#l2In [data-lcancel="1"]').scrollIntoViewIfNeeded(); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + vw + '-buttons.png' });
    await p.click('#l2In [data-lcancel="1"]'); await W(900); const v = await p.evaluate(() => [...document.querySelectorAll('#uxAskSh [data-ak]')].map(x => x.value)); ok(v.length === 2 && v[0] === '' && /۲٬۰۰۰٬۰۰۲/.test(v[1]), vw + ': the dialog has the list price to the last unit', v);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + vw + '-dialog.png' });
    await p.click('#uxAskOk'); await W(300); ok(st(a) === 'making' && await p.evaluate(() => /دلیل/.test(document.getElementById('uxAskM').textContent)), vw + ': no reason: the dialog stays'); 
    await p.fill('#uxAskSh [data-ak="0"]', 'انصراف مشتری'); await p.fill('#uxAskSh [data-ak="1"]', '۱٬۵۰۰٬۰۰۷'); await p.click('#uxAskOk'); await W(2200); ok(st(a) === 'cancel' && sum(a) === 1500007, vw + ': cancelled with the typed amount', [st(a), sum(a)]);
    s = await p.evaluate(() => ({ n: document.querySelectorAll('#l2In [data-lcancel]').length, note: (document.querySelector('#l2In .qwarn') || {}).textContent, back: !!document.querySelector('#l2In [data-luncancel]') })); ok(s.n === 0 && s.back && /با صدور فاکتور.*انصراف مشتری/.test(s.note), vw + ': the page says it is cancelled, and why', s);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + vw + '-cancelled.png' });
    await p.click('#l2In [data-luncancel]'); await W(500); await p.click('#uxAskOk'); await W(2200); ok(st(a) === 'making' && sum(a) === 0 && await p.evaluate(() => document.querySelectorAll('#l2In [data-lcancel]').length === 2), vw + ': taken back', [st(a), sum(a)]);
    const n = await mk(0); s = await open(p, n); ok(s.n === 2 && !s.out, vw + ': also on an order not started', s); await p.click('#l2In [data-lcancel="0"]'); await W(500); await p.fill('#uxAskSh [data-ak="0"]', 'اشتباه ثبت شد'); await p.click('#uxAskOk'); await W(1800); ok(st(n) === 'cancel' && sum(n) === 0, vw + ': cancelled without an amount', [st(n), sum(n)]);
    await c.close();
  }
  const [c, p] = await login(1366, P.R), s = await open(p, await mk(1)); ok(s.n === 0, 'reception does not see the buttons', s); await c.close();
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('ERR', e && e.stack || e); bad++ }
await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
