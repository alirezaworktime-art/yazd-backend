// long-all-on-x-invoice.ui.test.mjs: the kinds, brands, counts and amounts of an All on X «لانگ» in the invoice form, the Excel form and the print. Run: WORKER=<bundle> node long-all-on-x-invoice.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { REC, uuid } = A, h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  const nm = 'نمونه لانگ نمایش', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); Object.assign(d.s.aox, { sel: ['0:4'], isel: ['t:long'], icnt: { 'mx:U:z': '1' } }); d.s.aox.ip.lt = '300,000,000'; h.sql(`update plans set queue='surgery', data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`);
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(REC.queueAdd[0].req.id).join(id).split('رضا آزمایشی').join(nm)); delete q.action; const s = q.session; s.at = new Date().toISOString(); s.st = {}; s.s.ext.sel = []; s.s.imp.sel = []; s.imp = {};
  for (const [k, g, n] of [['UR6', 'it', 'Megagen'], ['UR3', 'it', 'Megagen'], ['UL3', 'ko', 'Osstem'], ['UL5', 'it', 'Megagen']]) s.imp[k] = { b: n, sys: '', d: '4', l: '10', g };
  Object.assign(s.s.aox, { sel: Object.keys(s.imp), isel: ['t:long'], icnt: { 'mx:U:z': '1' } }); q.finish = true; q.sendId = uuid(); await h.must('surgery', 'surgSave', q);
  const c = await b.newContext({ viewport: { width: 1280, height: 860 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="accountant"]'); await p.fill('#lg_pw', A.PW.accountant); await p.click('#lgGo'); await W(3000);
  const v = await p.evaluate(async ([id, day]) => { const T = r => { const t = [...r.querySelectorAll('table')].find(t => /نوع پایه/.test(t.textContent)); return t ? [...t.querySelectorAll('tbody tr')].map(r => [...r.children].map(x => toEnglishDigits(x.textContent.trim()).replace(/[,٬]/g, '')).join('|')) : null };
    await loadFinanceCatalog(); const L = (await api('finInvList', { from: day, to: day })).items, iv = L.find(x => x.plan === id), o = {}; o.print = T(new DOMParser().parseFromString(buildInvoicePrintHtml(iv), 'text/html'));
    await openExcelEntryForm(id, day); o.excel = T(document.getElementById('fiB')); o.rows = document.querySelectorAll('#fiB [data-fil="amt"]').length; o.kind = /لانگ · زایگوما/.test(document.getElementById('fiB').textContent);
    await openInvoiceForm({ plan: id, pname: iv.pname, day }); await new Promise(r => setTimeout(r, 1500)); financeState.inv.lines = financeState.inv.works.map(l => Object.assign({}, l)); renderInvoiceForm(); o.form = T(document.getElementById('fiB')); return o }, [id, h.today()]);
  const want = ['زایگوما|Megagen|1|75000000', 'پلاس|Megagen|2|150000000', 'پلاس|Osstem|1|75000000', 'جمع|4|300000000'];
  for (const k of ['print', 'excel', 'form']) ok(JSON.stringify(v[k]) === JSON.stringify(want), k + ': each kind with its brand, count and amount, together the Long price', v[k]);
  ok(v.kind, 'the Excel form names the kind on the base\'s own row', v);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 700)); bad++ }
await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
