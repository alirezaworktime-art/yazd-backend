// the page: the lab supervision «نظارت» shows a Persian name and the amounts of every money event, and the manager's change log names the money work of the
// lab office that was done (not only «کار لابراتوار»). Invented names only.
import { createRequire } from 'node:module';
import { h, ok, finish, as, M5, account, order, rows, uuid, workType } from '../../harness/lab-ledger-setup.mjs';
import { PW } from '../../harness/audit/A.mjs';
const { chromium } = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))('playwright-core');
const W = ms => new Promise(r => setTimeout(r, ms)), PE = [];
const w1 = await workType('کار یک'), A = await account('مرکز الف', [{ w: w1, p: 1000000 }]);
const lid = await order(A, 'مرکز الف', ['UR5', 'UR4'], w1); await M5('inv', { lid });
await as('sup', 'lab5', { op: 'mset', id: rows(lid)[0].id, q: 3 }); await as('sup', 'lab5', { op: 'madd', lid, p: 400000, q: 1, note: 'اضافه کار', sendId: uuid() }); await as('sup', 'lab5', { op: 'pay6', acct: A, amount: 1500000, type: 'cash', sendId: uuid() });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  const c = await b.newContext({ viewport: { width: 1500, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await W(800);
  // names
  const acts = ['mrowNew', 'mrow', 'mrowAdd', 'mrowDel', 'fac', 'facSet', 'facRow', 'facDel', 'pay', 'payDel', 'ret', 'retUndo'];
  const noName = await p.evaluate(A => A.filter(a => !LAB_EVENT_LABELS[a] || LAB_EVENT_LABELS[a] === a), acts); ok(noName.length === 0, 'every money event has a Persian name in «نظارت»', noName);
  const ops = ['mset', 'madd', 'mdel', 'invSet', 'facMake', 'facSt', 'facUnrow', 'facDel', 'pay', 'pay6', 'payDel', 'ret', 'retUndo'];
  const plain = await p.evaluate(O => O.filter(o => auditActionLabel({ action: 'lab5', info: JSON.stringify({ op: o }) }) === ACTION_LABELS.lab5), ops); ok(plain.length === 0, 'the change log names every money work of the lab office', plain);
  const other = await p.evaluate(() => [auditActionLabel({ action: 'lab5', info: '{"op":"edit"}' }), auditActionLabel({ action: 'lab5', info: '' }), auditActionLabel({ action: 'm1Rep', info: '{"op":"ptDel"}' }), auditActionLabel({ action: 'payAdd', info: '{"op":"pay"}' })]);
  ok(other[0] === 'کار لابراتوار' && other[1] === 'کار لابراتوار' && other[2] === 'حذف کامل پرونده' && other[3] === 'ثبت پرداخت', 'other rows keep their names', other);
  // the supervisor's «نظارت» screen
  await p.click('[data-lrole="lab"]'); await p.fill('#lg_pw', PW.lab); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  await p.evaluate(() => { const d = document.createElement('div'); d.id = 'evProbe'; document.body.appendChild(d); return renderLabEventMonitor(d, true); }); await W(1500);
  const T = await p.evaluate(() => [...document.querySelectorAll('#evProbe tbody tr')].map(r => [...r.children].map(td => td.textContent.trim())));
  const find = name => T.find(r => r[2] === name);
  ok(!!find('تغییر ردیف دفتر معین') && /مبلغ ۲٬۰۰۰٬۰۰۰ ← ۳٬۰۰۰٬۰۰۰/.test(find('تغییر ردیف دفتر معین')[7]) && find('تغییر ردیف دفتر معین')[1] === 'سرپرست آزمایشی', 'the screen shows the ledger change with the person and 2,000,000 → 3,000,000', T.map(r => [r[1], r[2], r[7]]));
  ok(!!find('ردیف دستی دفتر معین') && /۴۰۰٬۰۰۰/.test(find('ردیف دستی دفتر معین')[7]), 'the screen shows the manual row with 400,000', find('ردیف دستی دفتر معین'));
  ok(!!find('ثبت دریافتی') && /۱٬۵۰۰٬۰۰۰/.test(find('ثبت دریافتی')[7]) && find('ثبت دریافتی')[5] === 'مرکز الف', 'the screen shows the payment with 1,500,000 and the account', find('ثبت دریافتی'));
  const opts = await p.evaluate(() => [...document.querySelectorAll('#l8eAct option')].map(o => o.textContent)); ok(opts.includes('ثبت دریافتی') && opts.includes('ابطال فاکتور'), 'the filter «کار» offers the money events', opts.length);
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
await b.close(); finish();
