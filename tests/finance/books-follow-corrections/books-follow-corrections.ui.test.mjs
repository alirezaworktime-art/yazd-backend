// books-follow-corrections.ui.test.mjs (UI): the invoice form (۱) and the sheet «پرونده‌ها (۲)» show a refund of the day in «استرداد / برگشت / انتقال» and «مانده نسیه» with it;
// the manager's correction of a session of the closed period opens the warning. Run: WORKER=<bundle> node books-follow-corrections.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const OUT = process.env.OUT; let s;
try {
  const nm = 'بیمار استرداد', id = await h.add(nm), day = h.today(); await h.plan(id, nm); await h.confirm(id, nm, 'book'); await h.appt(id, nm, 'surg', day, h.tasks(id).find(t => t.kind === 'book').id);
  await h.must('staff', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 90000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id, payAck: 1 }); await h.surg(id, nm);
  await h.must('accountant', 'fx4Refund', { id, amount: 4000000, note: 'اضافه', sendId: A.uuid() }); await h.must('accountant', 'refundPay', { rid: h.sql(`select id from refunds where plan='${id}'`)[0].id, method: 'cash', sendId: A.uuid() }); await h.must('accountant', 'finSync', {});
  const L = Number(h.sql(`select sum(dr)-sum(cr) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b), fa = n => (n < 0 ? '(' : '') + Math.abs(n).toLocaleString('fa-IR') + (n < 0 ? ')' : '');
  let p = await login('accountant');
  s = await p.evaluate(async d => { show('fin'); await new Promise(r => setTimeout(r, 500)); FIN.per.xs2 = { from: d, to: d }; FIN.sec = 'xs2'; await finRender(); const B = document.querySelector('[data-ft="xs2T"]'); const T = B.matches('table') ? B : B.querySelector('table'), H = [...T.querySelectorAll('thead th')].map(x => x.textContent.trim()), R = [...T.querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent.trim())); return { H, R } }, day);
  { const i = s.H.findIndex(x => /استرداد \/ برگشت/.test(x)), k = s.H.findIndex(x => /مانده نسیه/.test(x)); ok(i > 0 && k === i + 1 && s.R.some(r => /۴٬۰۰۰٬۰۰۰/.test(r[i] || '') && String(r[k]).replace(/[^۰-۹]/g, '') === fa(L).replace(/[^۰-۹]/g, '')), 'sheet (۲): the refund has its column and «مانده نسیه» is the balance of the ledger', { L, H: s.H, R: s.R.slice(0, 3) }); }
  s = await p.evaluate(async a => { await xfOpenId(a.id, a.day); const t = [...document.querySelectorAll('.xffin tr')].map(r => r.textContent.replace(/\s+/g, ' ').trim()); return t }, { id, day });
  ok(s.some(t => /استرداد \/ برگشت \/ انتقال.*۴٬۰۰۰٬۰۰۰/.test(t)) && s.some(t => /مانده نسیه/.test(t) && t.includes(fa(L))), 'form (۱): the same row and balance', { L: fa(L), s }); if (OUT) await p.screenshot({ path: OUT + '/bfc-form.png' });
  await p.context().close(); await h.travel(1); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: day } });
  p = await login('manager'); await p.evaluate(i => m43b.pick(i), id); await W(2500);
  s = await p.evaluate(async () => { SURG.asst = SURG.asst || ''; const x = { ...m43b.state().edit.old, oth: [{ t: 'خدمت آزمون', amt: 3000000 }] }, all = SURG.prev.concat([x]); SGP = { ses: x, fin: false, all }; await surgCommit(document.createElement('button')); await new Promise(r => setTimeout(r, 2500)); const d = document.getElementById('uxAskSh'), r = d && d.getBoundingClientRect(), top = d && document.elementFromPoint(innerWidth / 2, innerHeight / 2); return { msg: document.getElementById('srMsg').textContent, hidden: !d || d.hidden, t: d && d.textContent, top: !!(top && d.contains(top)) } });
  ok(!s.hidden && s.top && /دوره‌ی بسته/.test(s.t) && /3,000,000|۳٬۰۰۰٬۰۰۰/.test(s.t), 'the correction in a closed period: the warning stays open, over the patient file, with the amount', s); if (OUT) await p.screenshot({ path: OUT + '/bfc-warn.png' });
  ok(!PE.length, 'no page error', PE);
} catch (e) { ok(false, String(e.stack).slice(0, 600)); }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
