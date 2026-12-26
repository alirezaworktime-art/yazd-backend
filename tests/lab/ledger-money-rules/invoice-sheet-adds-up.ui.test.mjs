// the page: the invoice sheet of a lab ledger row shows amounts that add up — a line with a base fee «پایه» shows units × unit price + base, «جمع» less the
// discount is «مبلغ قابل پرداخت», and a debit typed in the ledger is shown beside the sum of the lines. «ذخیره» with only a note changes no amount, and a
// change of the units in the sheet keeps the base fee; a unit price of 0 is free work. Invented names only.
import { createRequire } from 'node:module';
import { h, ok, finish, as, M5, account, order, rows, workType } from '../../harness/lab-ledger-setup.mjs';
import { PW } from '../../harness/audit/A.mjs';
const { chromium } = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))('playwright-core');
const W = ms => new Promise(r => setTimeout(r, ms)), PE = [];
const w1 = await workType('کار یک'), A = await account('مرکز الف', [{ w: w1, p: 1000000, b: 200000 }]), T3 = ['UR5', 'UR4', 'UR3'];
const row = async () => { const lid = await order(A, 'مرکز الف', T3, w1); await M5('inv', { lid }); return lid; };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  const c = await b.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="lab"]'); await p.fill('#lg_pw', PW.lab); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  // what the sheet shows: [amounts of the lines], { label: number } of the summary block
  const read = () => p.evaluate(() => { const n = t => Number(toEnglishDigits(t).replace(/[^\d]/g, '')) || 0, S = {}; document.querySelectorAll('#l5InvP .l5sum > div').forEach(d => { const i = d.querySelector('input'), t = d.textContent.split(':')[0].trim(); S[t] = i ? n(i.value) : n(d.textContent.split(':').slice(1).join(':')) });
    return { lines: [...document.querySelectorAll('#l5InvP tbody tr')].map(r => n(r.children[3] ? r.children[3].textContent : '')), S } });
  const open = async id => { await p.evaluate(() => document.querySelectorAll('.sheet').forEach(s => { s.hidden = true })); await p.evaluate(i => openLabInvoice(i), id); await W(1000); return read() };
  const vatOf = S => Object.entries(S).find(([k]) => k.startsWith('ارزش افزوده'))[1];

  let lid = await row(), id = rows(lid)[0].id, v = await open(id);
  ok(v.lines.join() === '3200000', 'the line with a base fee shows 3 x 1,000,000 + 200,000 = 3,200,000', v);
  ok(v.S['جمع'] === 3200000 && v.S['جمع'] - v.S['تخفیف'] + vatOf(v.S) === v.S['مبلغ قابل پرداخت'] && v.S['مبلغ قابل پرداخت'] === 3200000, '«جمع» less the discount is «مبلغ قابل پرداخت» (3,200,000)', v.S);
  await p.fill('#l5inote', 'یادداشت آزمون'); await p.click('#l5iSave'); await W(1300); let i = rows(lid)[0];
  ok(i.total === 3200000 && i.note === 'یادداشت آزمون' && i.L[0].b === 200000, '«ذخیره» with only a note keeps 3,200,000', [i.total, i.note, i.L]);
  v = await read(); ok(v.lines.join() === '3200000' && v.S['جمع'] === 3200000 && v.S['مبلغ قابل پرداخت'] === 3200000, 'the sheet after the save still shows 3,200,000', v);
  await p.fill('[data-l5li="0"][data-f="q"]', '۲'); await p.click('#l5iSave'); await W(1300); i = rows(lid)[0]; v = await read();
  ok(i.total === 2200000 && v.lines.join() === '2200000' && v.S['جمع'] === 2200000 && v.S['مبلغ قابل پرداخت'] === 2200000, 'units set to 2 in the sheet: 2 x 1,000,000 + 200,000 = 2,200,000, on the page and stored', [i.total, v]);
  await p.click('#l5lAdd'); await W(200); await p.fill('[data-l5li="1"][data-f="t"]', 'اضافه'); await p.fill('[data-l5li="1"][data-f="p"]', '۳۰۰۰۰۰'); await p.click('#l5lAdd'); await W(200); await p.click('[data-l5lx="2"]'); await W(200); v = await read();
  ok(v.lines.join() === '2200000,300000' && v.S['جمع'] === 2500000, 'a typed new line is added to «جمع» before the save (2,500,000)', v);
  await p.click('#l5iSave'); await W(1300); i = rows(lid)[0]; ok(i.total === 2500000, 'saved with the new line: 2,500,000', i.total);
  // free work: the base fee is not shown before the save either, as the server stores it
  lid = await row(); id = rows(lid)[0].id; await open(id); await p.fill('[data-l5li="0"][data-f="p"]', '۰'); await p.click('#l5lAdd'); await W(200); v = await read(); ok(v.lines[0] === 0 && v.S['جمع'] === 0, 'unit price 0, before the save: 0', v);
  await p.click('#l5iSave'); await W(1300); i = rows(lid)[0]; ok(i.total === 0, 'saved: 0', i.total);
  // a debit typed in the ledger: shown beside the sum of the lines, and kept by a note-only save
  lid = await row(); id = rows(lid)[0].id; await as('sup', 'lab5', { op: 'mset', id, sum: 2500000, dpct: 0 }); v = await open(id);
  ok(v.S['جمع ردیف‌ها'] === 3200000 && v.S['بدهکاری ثبت‌شده در «دفتر معین»'] === 2500000 && v.S['مبلغ قابل پرداخت'] === 2500000 && v.S['جمع'] === undefined, 'a typed debit: lines 3,200,000, recorded debit 2,500,000 = payable', v.S);
  await p.fill('#l5inote', 'فقط یادداشت'); await p.click('#l5iSave'); await W(1300); i = rows(lid)[0]; ok(i.total === 2500000 && i.note === 'فقط یادداشت', '«ذخیره» with only a note keeps the typed debit 2,500,000', [i.total, i.note]);
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
await b.close(); finish();
