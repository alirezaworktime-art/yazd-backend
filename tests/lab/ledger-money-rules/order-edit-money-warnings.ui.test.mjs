// the page: after «پایه و پونتیک» of an order is changed, the page says «مبلغ از نو حساب شد» only when the server counted the open ledger row again. For an
// order whose row is in an issued invoice the row stays, and the page shows the server's warning (which invoice, what is not billed) in a dialog that
// stays until it is read. The invoice sheet of such a row and the order editor show the server's warning the same way: «محاسبه‌ی دوباره از لیست قیمت» on a row
// in an issued invoice, and a change of the account of an order (the dialog says which manual rows went with it). Invented names only.
import { createRequire } from 'node:module';
import { h, ok, finish, M5, account, order, rows, uuid, workType, PASS } from '../../harness/lab-ledger-setup.mjs';
const { chromium } = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))('playwright-core');
const W = ms => new Promise(r => setTimeout(r, ms)), PE = [];
const w1 = await workType('کار یک'), A = await account('مرکز الف', [{ w: w1, p: 1000000 }]), B = await account('مرکز ب', [{ w: w1, p: 1000000 }]), T3 = ['UR5', 'UR4', 'UR3'];
const owed = acct => Number(h.sql(`select coalesce(sum(total),0) t from lab_inv where acct='${acct}' and st<>'void'`)[0].t);
const open = await order(A, 'مرکز الف', T3, w1); await M5('inv', { lid: open });
const issued = await order(A, 'مرکز الف', T3, w1); await M5('inv', { lid: issued }); await M5('facMake', { acct: A, ids: [rows(issued)[0].id], disc: 0, title: 'فاکتور آزمون', sendId: uuid() });
const moved = await order(A, 'مرکز الف', T3, w1); await M5('inv', { lid: moved }); await M5('madd', { lid: moved, p: 400000, q: 1, note: 'اضافه کار', sendId: uuid() });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  const c = await b.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="lab"]'); await p.fill('#lg_pw', PASS.sup); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  // every message the page shows in its toast, in order (a later message of the work list may replace the first one)
  await p.evaluate(() => { window.shownToasts = []; new MutationObserver(() => { const t = document.getElementById('toast'), x = t && !t.hidden ? t.textContent : ''; if (x && window.shownToasts[window.shownToasts.length - 1] !== x) window.shownToasts.push(x); }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true }); });
  const addTooth = async lid => { await p.evaluate(id => openLabOrderSheet(id), lid); await W(1500); await p.evaluate(id => openLabPonticsSheet(id), lid); await W(400);
    await p.evaluate(() => { window.shownToasts.length = 0; }); await p.click('#l15PonSh [data-l15t="UR6"]'); await p.click('#l15PonOk'); await W(2500);
    return p.evaluate(() => { const d = document.getElementById('uxAskSh'), shown = d && !d.hidden, r = shown ? d.getBoundingClientRect() : null, top = shown ? document.elementFromPoint(r.left + r.width / 2, r.top + 20) : null;
      return { toast: window.shownToasts.join(' | '), dialog: shown ? d.querySelector('.uxmsg').textContent : '', title: shown ? d.querySelector('#uxAskT').textContent : '', onTop: !!(top && d.contains(top)) }; }); };

  let v = await addTooth(open);
  ok(/پایه و پونتیک تغییر کرد/.test(v.toast) && /مبلغ از نو حساب شد/.test(v.toast) && !v.dialog, 'open row: the page says the amount was counted again, no warning', v);
  ok(rows(open)[0].total === 4000000, 'open row: the ledger row is 4,000,000 for 4 teeth', rows(open)[0].total);
  v = await addTooth(issued);
  ok(/پایه و پونتیک تغییر کرد/.test(v.toast) && !/مبلغ از نو حساب شد/.test(v.toast), 'row in an issued invoice: the page does not say the amount was counted again', v.toast);
  ok(v.title === 'مبلغ سفارش را بررسی کنید' && /فاکتور صادرشده/.test(v.dialog) && /۱٬۰۰۰٬۰۰۰ هنوز حساب نشده/.test(v.dialog), 'the warning dialog says the invoice was not changed and 1,000,000 is not billed', v);
  ok(v.onTop, 'the dialog is in front of the order sheet', v.onTop);
  ok(rows(issued)[0].total === 3000000, 'the row in the issued invoice is still 3,000,000', rows(issued)[0].total);
  await p.click('#uxAskOk'); await W(300); ok(await p.evaluate(() => { const d = document.getElementById('uxAskSh'); return !d || d.hidden; }), '«متوجه شدم» closes the dialog', 0);
  // the invoice sheet of that row: «محاسبه‌ی دوباره از لیست قیمت» does not say that the row was counted again; the server's warning is shown
  await p.evaluate(() => { window.shownToasts.length = 0; }); await p.evaluate(id => { openLabInvoice(id); }, rows(issued)[0].id); await p.waitForSelector('#l5iRe', { timeout: 15000 }); await p.click('#l5iRe'); await W(2000);
  v = await p.evaluate(() => { const d = document.getElementById('uxAskSh'), shown = d && !d.hidden, r = shown ? d.getBoundingClientRect() : null, top = shown ? document.elementFromPoint(r.left + r.width / 2, r.top + 20) : null;
    return { toast: window.shownToasts.join(' | '), dialog: shown ? d.querySelector('.uxmsg').textContent : '', onTop: !!(top && d.contains(top)) }; });
  ok(!/دوباره محاسبه شد/.test(v.toast) && /فاکتور صادرشده/.test(v.dialog) && /اول ردیف را از فاکتور برگردانید/.test(v.dialog) && v.onTop, 'invoice sheet of an invoiced row: «محاسبه‌ی دوباره» shows the warning in front of the sheet, not a success message', v);
  ok(rows(issued)[0].total === 3000000, 'the row in the issued invoice is still 3,000,000 after it', rows(issued)[0].total);
  await p.click('#uxAskOk'); await W(300); await p.evaluate(() => { const s = document.getElementById('l5InvSh'); if (s) s.hidden = true; });
  // the order editor: the account of an order with a manual row is changed
  const owedA = owed(A); await p.evaluate(() => { window.shownToasts.length = 0; }); await p.evaluate(id => { openLabOrderEditor(id); }, moved); await p.waitForSelector('#uxAskSh [data-ak="1"]', { timeout: 15000 }); await p.selectOption('#uxAskSh [data-ak="1"]', B); await p.click('#uxAskOk'); await W(2500);
  v = await p.evaluate(() => { const d = document.getElementById('uxAskSh'), shown = d && !d.hidden; return { toast: window.shownToasts.join(' | '), title: shown ? d.querySelector('#uxAskT').textContent : '', dialog: shown && d.querySelector('.uxmsg') ? d.querySelector('.uxmsg').textContent : '' }; });
  ok(/سفارش ویرایش شد/.test(v.toast) && v.title === 'مبلغ سفارش را بررسی کنید' && /۱ ردیف دستی/.test(v.dialog) && /۴۰۰٬۰۰۰/.test(v.dialog) && /طرف حساب تازه/.test(v.dialog), 'order editor: the dialog says that 1 manual row (400,000) went to the new account', v);
  ok(owed(A) === owedA - 3400000 && rows(moved).every(x => x.acct === B), 'the first account owes 3,400,000 less; every row of the order is on the new account', [owedA, owed(A), rows(moved).map(x => x.total)]);
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
await b.close(); finish();
