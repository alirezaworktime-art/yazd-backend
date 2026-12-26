// second-file-search.ui.test.mjs (page): «پرداخت مشترک دو پرونده» — the second file by its file number, a patient who cannot be chosen is shown with the
// reason and is no button, a number nobody has, a late answer of an older text; phone and desktop width. Run: WORKER=<bundle> node second-file-search.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href);
let bad = 0; const PE = [], W = ms => new Promise(r => setTimeout(r, ms)); const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const h = await A.start(); const confirmed = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const file = (id, f) => h.sql(`update plans set data=json_set(data,'$.h.file','${f}','$.h.phone','09130000001') where id='${id}'`);
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  const a = await confirmed('نمونه پرداخت اول'), b = await confirmed('نمونه پرداخت دوم'), d = await h.add('نمونه بیمار با نام و نام خانوادگی بلند آزمایشی'); await h.plan(d, 'نمونه بیمار با نام و نام خانوادگی بلند آزمایشی'); file(a, '5001'); file(b, '6935'); file(d, '16935');
  for (const [width, height] of [[1366, 768], [390, 844]]) {
    const c = await br.newContext({ viewport: { width, height }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
    await p.goto(h.url); await p.click('[data-lrole="staff"]'); await p.fill('#lg_pw', A.PW.staff); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
    await p.evaluate(id => { const b = document.createElement('button'); b.dataset.p4rest = id; document.body.appendChild(b); b.click(); b.remove() }, a); await W(2200); await p.evaluate(() => document.getElementById('rcmJoin').click()); await W(500);
    const look = () => p.evaluate(() => { const w = document.querySelector('#rjFound'), r = w.getBoundingClientRect(); return { rows: [...w.children].map(x => ({ tag: x.tagName, id: x.dataset.rjpick || '', t: x.innerText, in: x.getBoundingClientRect().left >= r.left - 1 && x.getBoundingClientRect().right <= r.right + 1 && x.scrollWidth <= x.clientWidth + 1 })), over: document.documentElement.scrollWidth > innerWidth + 1, all: w.innerText } });
    await p.fill('#rjQ', '۶۹۳۵'); await W(1200); let s = await look();
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/joint-${width}.png` });
    ok(s.rows.length === 2 && s.rows[0].tag === 'BUTTON' && s.rows[0].id === b && /پرونده ۶۹۳۵/.test(s.rows[0].t), width + ': the second file is found by its file number', s);
    ok(s.rows[1] && s.rows[1].tag === 'DIV' && !s.rows[1].id && /طرح هنوز تأیید نشده/.test(s.rows[1].t), width + ': an unconfirmed plan is shown with the reason and cannot be chosen', s);
    ok(s.rows.every(x => x.in) && !s.over, width + ': the rows stay inside the sheet', s);
    ok(await p.evaluate(() => { const f = x => { const s = getComputedStyle(x.querySelector('.nm')); return s.fontSize + s.fontFamily }, [a, b] = $('rjFound').children, i = $('rjQ'), v = i.value; i.value = i.placeholder; const fits = i.scrollWidth <= i.clientWidth + 1; i.value = v; return f(a) === f(b) && fits }), width + ': both rows use the same letters and the hint of the search box fits');
    await p.click('#rjFound .rjoff'); await W(500); ok(!(await p.evaluate(() => jointPayment.b)), width + ': a click on it chooses nothing');
    await p.fill('#rjQ', '999999'); await W(1200); s = await look(); ok(/این شماره برای هیچ بیماری ثبت نشده/.test(s.all) && !s.over, width + ': a number nobody has says so', s);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/joint-none-${width}.png` });
    // the answer of an older text comes after the newer one
    s = await p.evaluate(async () => { const real = api, box = $('rjFound'); let go; const held = new Promise(r => { go = r }); api = (x, y) => y && y.q === 'قدیمی' ? held.then(() => ({ items: [] })) : real(x, y); try { $('rjQ').value = 'قدیمی'; const old = findJointPaymentFile('قدیمی'); $('rjQ').value = '6935'; await findJointPaymentFile('6935'); go(); await old; return box.querySelectorAll('[data-rjpick]').length } finally { api = real } });
    ok(s === 1, width + ': a late answer of an older text does not replace the list', s);
    await p.click(`[data-rjpick="${b}"]`); await W(1500); ok(/نمونه پرداخت دوم/.test(await p.evaluate(() => (document.querySelector('#rcmJSheet .rcmjt') || {}).innerText || '')) && await p.evaluate(() => !$('rjFound').children.length), width + ': choosing it opens both balances');
    // another text after the choice: the form of the earlier patient goes, the typed amount stays for the next choice
    const form = () => p.evaluate(() => ({ b: jointPayment.b && jointPayment.b.id, files: !!jointPayment.files, body: $('rjBody').innerHTML.length, save: !!$('rjSave').getClientRects().length, amount: jointPayment.rows.map(r => r.amount).join(), shown: ($('rcmJSheet').querySelector('[data-rjam="0"]') || {}).value || '', off: $('rjFound').querySelectorAll('.rjoff').length }));
    await p.fill('#rcmJSheet [data-rjam="0"]', '1234567'); s = await form(); ok(s.b === b && s.save && s.amount === '1234567', width + ': the payment form of the chosen file is open', s);
    await p.fill('#rjQ', '16935'); await W(1200); s = await form(); ok(!s.b && !s.files && !s.body && !s.save && s.off === 1 && s.amount === '1234567', width + ': a new text drops the chosen file and its payment form', s);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/joint-dropped-${width}.png` });
    await p.fill('#rjQ', '6935'); await W(1200); await p.click(`[data-rjpick="${b}"]`); await W(1500); s = await form(); ok(s.b === b && s.save && s.amount === '1234567' && parseInt(s.shown.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\D/g, ''), 10) === 1234567, width + ': choosing again brings the typed amount back', s);
    // balances that arrive after the text was changed do not bring the form back
    await p.evaluate(() => { const real = api; api = async (x, y) => { const r = await real(x, y); if (y && y.op === 'bal') { await new Promise(z => setTimeout(z, 1500)); api = real } return r } });
    await p.fill('#rjQ', '6935'); await W(1200); await p.click(`[data-rjpick="${b}"]`); await p.fill('#rjQ', ''); await W(2500); s = await form(); ok(!s.b && !s.files && !s.body && !s.save, width + ': late balances of a dropped file are not shown', s);
    // the same list in «انتقال بستانکاری»: another text after a choice leaves no destination
    s = await p.evaluate(async ([id, n]) => { $('rcmJSheet').hidden = true; const k = currentPatientFile; currentPatientFile = { id, j: { bal: { credit: 500000 } } }; openCreditTransferSheet(id); currentPatientFile = k; $('pmvQ').value = '6935'; await findCreditTransferFile('6935'); const L = [$('pmvFound').querySelectorAll('[data-pmvpick]').length, $('pmvFound').querySelectorAll('.rjoff').length]; $('pmvFound').querySelector('[data-pmvpick]').click(); const to = creditTransfer.to && creditTransfer.to.name; $('pmvQ').value = '16935'; await findCreditTransferFile('16935'); return { L, to, after: creditTransfer.to, over: document.documentElement.scrollWidth > innerWidth + 1 } }, [a]);
    ok(s.L.join() === '1,1' && s.to === 'نمونه پرداخت دوم' && s.after === null && !s.over, width + ': the credit transfer lists the same way and drops the earlier choice on a new text', s);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/credit-${width}.png` });
    await c.close();
  }
  ok(!PE.length, 'no page error', PE);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
