// settlement-note-follows-receipts.ui.test.mjs (page, 390 and 1366), owner 2026-12-28: a plan with «۷۰٪ نقد» whose money is taken in another way at reception: the note of the settlement sheet
// follows what is typed, and the discharge card, the file and the sheet name the amount that is really left with what was received, never the percent of the plan. SHOTS=<folder> keeps the pictures.
// Run: node scripts/run-test.mjs tests/finance/several-card-readers/settlement-note-follows-receipts.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
let bad = 0; const PE = [], W = ms => new Promise(r => setTimeout(r, ms)), ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const h = await A.start(), OLD = REC.queueAdd[0].req.id;
const plan = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id; };
const pays = id => h.sql(`select * from pays where plan='${id}' and st<>'del' order by amount desc, id`);
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, width) => { const c = await br.newContext({ viewport: { width, height: 860 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p; };
/* what is cut inside a sheet: a field whose text is wider than its box, or anything outside the sheet */
const cut = (p, sel) => p.evaluate(sel => { const s = document.querySelector(sel), box = s.getBoundingClientRect(), L = [];
  const cv = document.createElement('canvas').getContext('2d');
  s.querySelectorAll('input:not([type=checkbox]),select').forEach(i => { if (!i.offsetParent) return; const r = i.getBoundingClientRect(), cs = getComputedStyle(i); cv.font = cs.font; const tx = i.tagName === 'SELECT' ? (i.selectedOptions[0] || {}).text || '' : i.value, need = cv.measureText(tx).width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 2 + (i.tagName === 'SELECT' ? 14 : 0); if (need > r.width + 1) L.push([i.id || JSON.stringify({ ...i.dataset }), tx, Math.round(need), Math.round(r.width)]); if (r.left < box.left - 1 || r.right > box.right + 1) L.push(['outside', i.id || JSON.stringify({ ...i.dataset })]); });
  const n = s.querySelector('.in') || s; if (n.scrollWidth > n.clientWidth + 1) L.push(['sheet scrolls sideways', n.scrollWidth, n.clientWidth]); return L; }, sel);
const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const sheet = (p, id) => p.evaluate(id => { document.querySelectorAll('.sheet').forEach(x => { x.hidden = true; }); paymentSheet = null; const b = document.createElement('button'); b.dataset.p4rest = id; document.body.appendChild(b); b.click(); b.remove(); }, id);
await h.must('accountant', 'posSave', { x: { name: 'پوز یک' } }); await h.must('accountant', 'posSave', { x: { name: 'پوز دو' } });
const POS = Object.fromEntries((await h.must('staff', 'posList', {})).items.map(x => [x.name, x.id])), P1 = POS['پوز یک'], P2 = POS['پوز دو'];
const add = async (p, box, amount, pos) => { await p.click(box + ' [data-xcadd]'); const row = box + ' .cashrow:last-of-type'; await p.locator(box + ' [data-xcam]').last().fill(String(amount)); if (pos) await p.locator(box + ` [data-xcpos="${pos}"]`).last().click(); };
const text = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); return e && !e.hidden ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }, sel);
const opt3 = async (name, S = 30000000, P = 21000000) => { const id = await plan(name), d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.pay = Object.assign({}, d.pay, { opt: '3', c3: '70', n1: '', n3: '', cash: '', cs: '', cp: '', disc: '', rcv: '' }); d.parts = { S, P }; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${S + P} where id='${id}'`); return id; };
const pay = (id, x) => h.must('staff', 'payAdd', { id, pay: { part: 's', by: 'م', ...x }, sendId: uuid() });
try {
  const a = await opt3('شرایط عوض شده'), day = n => new Date(Date.now() + h.off() * 864e5 + n * 30 * 864e5).toISOString().slice(0, 10);
  for (const w of [390, 1366]) { // nothing recorded yet: the note follows the typing
    const p = await login('staff', w); await sheet(p, a); await W(2500); const note = () => text(p, '#pl11Note'); let s = await note();
    ok(/مانده‌ی پارت جراحی: ۳۰٬۰۰۰٬۰۰۰/.test(s) && /ثبت امروز: نقد ۲۱٬۰۰۰٬۰۰۰ تومان/.test(s) && /بقیه ۹٬۰۰۰٬۰۰۰ تومان — تا روز آنکاوری\/قالب‌گیری \(امروز گرفته نمی‌شود\)/.test(s) && !/٪/.test(s), w + ' as proposed: today and the rest', s);
    s = await text(p, '#rcmOwe'); ok(!/٪|۹٬۰۰۰٬۰۰۰|۲۱٬۰۰۰٬۰۰۰/.test(s), w + ' the line of the server does not say it a second time', s);
    await p.fill('#pc_cash', '6000000'); await W(200); s = await note(); ok(/نقد ۶٬۰۰۰٬۰۰۰ تومان/.test(s) && /پیش از جراحی هنوز ۱۵٬۰۰۰٬۰۰۰ تومان لازم است/.test(s) && /بقیه ۹٬۰۰۰٬۰۰۰/.test(s), w + ' less cash: what is still needed before the surgery', s);
    await p.click('#pcSheet [data-m12add]'); await W(200); await p.fill('#pcList [data-m12a="0"]', '18000000'); await W(200); s = await note(); ok(/نقد ۶٬۰۰۰٬۰۰۰ و ۱ چک ۱۸٬۰۰۰٬۰۰۰ تومان/.test(s) && !/لازم است/.test(s) && /بقیه ۶٬۰۰۰٬۰۰۰ تومان — تا روز/.test(s), w + ' with a cheque: only 6,000,000 is left', s);
    await p.evaluate(() => document.getElementById('pl11Note').scrollIntoView({ block: 'center' })); await shot(p, 'note-typed-' + w);
    await add(p, '#pcMore', 6000000, P1); await W(200); s = await note(); ok(/نقد ۱۲٬۰۰۰٬۰۰۰ و/.test(s) && /با ثبت این برگه تسویه می‌شود/.test(s) && !/بقیه/.test(s), w + ' a second card pays the rest', s); const c = await cut(p, '#pcSheet'); ok(!c.length, w + ' nothing is cut', c); await p.context().close(); }
  // as at the clinic: some cash and five cheques, one more cheque kept for later
  await pay(a, { kind: 'card', pos: P1, amount: 6000000 }); for (const [i, v] of [2000000, 2000000, 2000000, 6000000, 6000000].entries()) await pay(a, { kind: 'chq', amount: v, due: day(i + 1), no: '10' + i, bank: 'ملی', ctype: 'sayad', payee: 'نگارین' });
  const got = /دریافت‌شده: نقد و کارت ۶٬۰۰۰٬۰۰۰ و ۵ چک ۱۸٬۰۰۰٬۰۰۰ تومان\. مانده‌ی پارت جراحی — تا روز آنکاوری\/قالب‌گیری: ۶٬۰۰۰٬۰۰۰ تومان \(امروز گرفته نمی‌شود\)/;
  await h.must('staff', 'toSurgery', { id: a });
  { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(a)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.session.oth = []; q.actual = q.planned = 51000000; q.prs = 21000000; await h.must('surgery', 'surgSave', q); }
  for (const w of [390, 1366]) { const p = await login('staff', w); await p.evaluate(() => pollQueue(true)); await W(2500); await p.evaluate(() => { try { openRoleTile('sdone') } catch (e) { } }); await W(1500);
    let s = await p.evaluate(id => { const b = document.querySelector(`[data-sdacc="${id}"]`); if (b) b.scrollIntoView({ block: 'center' }); return b ? b.textContent.replace(/\s+/g, ' ') : 'no discharge card'; }, a); ok(/امروز بدهی ندارد/.test(s) && got.test(s) && !/٪/.test(s), w + ' the discharge card', s); if (process.env.SHOTS) { const card = p.locator(`.item:has([data-sdacc="${a}"])`).filter({ visible: true }).first(); if (await card.count()) await card.screenshot({ path: `${process.env.SHOTS}/note-discharge-${w}.png` }); }
    await sheet(p, a); await W(2500); s = await text(p, '#pl11Note'); ok(/مانده‌ی پارت جراحی ۶٬۰۰۰٬۰۰۰ تومان — تا روز/.test(s) && !/٪|لازم است/.test(s), w + ' the sheet after the surgery', s); await shot(p, 'note-after-' + w);
    await p.evaluate(() => { document.getElementById('pcSheet').hidden = true; paymentSheet = null; }); await p.evaluate(id => openFile(id), a); await W(2500); s = await text(p, '#pfBody .pf-head .owel'); ok(got.test(s), w + ' the file header', s); await p.context().close(); }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
