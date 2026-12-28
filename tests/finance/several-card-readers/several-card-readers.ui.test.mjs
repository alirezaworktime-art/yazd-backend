// several-card-readers.ui.test.mjs (page, 390 and 1366), owner 2026-12-28: a patient pays with several cards on several card readers: «+ کارتخوان دیگر» in the settlement sheet, its deposit,
// the joint payment and the surgery difference; every amount is a payment of its own with its own reader. SHOTS=<folder> keeps the pictures.
// Run: node scripts/run-test.mjs tests/finance/several-card-readers/several-card-readers.ui.test.mjs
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
const opt3 = async (name, S = 361000000, P = 184000000) => { const id = await plan(name), d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.pay = Object.assign({}, d.pay, { opt: '3', c3: '70', n1: '', n3: '', cash: '', cs: '', cp: '', disc: '', rcv: '' }); d.parts = { S, P }; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${S + P} where id='${id}'`); return id; };
const rows = id => pays(id).map(x => [x.kind, x.pos || x.acct || '', Number(x.amount), x.part, x.note]);
try {
  for (const w of [390, 1366]) {
    const p = await login('staff', w), a = await opt3('چند کارت ' + w); await sheet(p, a); await W(2500);
    await p.fill('#pc_cash', '45000000'); await p.click(`#pcPos [data-pcpos="${P1}"]`); await add(p, '#pcMore', 20000000, P2); await add(p, '#pcMore', 5000000);
    let s = await text(p, '#pcMore [data-xcsum]'); ok(/جمع ۳ پرداخت امروز: ۷۰٬۰۰۰٬۰۰۰ تومان/.test(s), w + ' settlement: the sum of the three amounts', s);
    s = await text(p, '#m12Sum'); ok(/دریافتی امروز.*۷۰٬۰۰۰٬۰۰۰/.test(s) && /۲۹۱٬۰۰۰٬۰۰۰/.test(s), w + ' settlement: the account below counts all of them', s);
    let c = await cut(p, '#pcSheet'); ok(!c.length, w + ' settlement: nothing is cut', c);
    await p.click('#pcSave'); await W(500); s = await text(p, '#pcMsg'); ok(/پرداخت ۳ با کدام کارتخوان/.test(s) && !pays(a).length, w + ' an amount without a reader is asked for, nothing is recorded', s);
    await p.locator('#pcMore [data-xcpos="xfer"]').last().click(); await p.click('#pcSave'); await W(400); s = await text(p, '#pcMsg'); ok(/حساب مقصد کارت‌به‌کارت پرداخت ۳/.test(s) && !pays(a).length, w + ' a card-to-card amount asks for its account', s);
    await p.locator('#pcMore [data-xcacct="K700"]').last().click(); await p.evaluate(() => document.getElementById('pcMore').scrollIntoView({ block: 'center' })); await shot(p, 'readers-settlement-' + w);
    await p.click('#pcSave'); await W(2500); let R = rows(a);
    ok(R.length === 3 && R[0][1] === P1 && R[0][2] === 45000000 && R[1][1] === P2 && R[1][2] === 20000000 && R[2][2] === 5000000 && /K700/.test(JSON.stringify(R[2])) && R.every(x => x[0] === 'card' && x[3] === 's'), w + ' three payments, each with its own reader', R);
    // an added amount taken away again is not recorded; the part money goes first to the surgery
    const b = await opt3('حذف کارت ' + w); await sheet(p, b); await W(2500); await p.fill('#pc_cash', '10000000'); await p.click('#pcPos [data-pcpos="cash"]'); await add(p, '#pcMore', 3000000, P2); await add(p, '#pcMore', 4000000, P1); await p.click('#pcMore [data-xcdel]'); await W(200);
    ok(await p.inputValue('#pcMore [data-xcam]') === '4,000,000' || /۴٬۰۰۰٬۰۰۰|4,000,000/.test(await p.inputValue('#pcMore [data-xcam]')), w + ' the other row stays after one is removed'); await p.click('#pcSave'); await W(2200); R = rows(b); ok(R.length === 2 && R[0][0] === 'cash' && R[1][2] === 4000000 && R[1][1] === P1, w + ' the removed amount is not recorded', R);
    // above the surgery part: said as credit / prosthesis money, all counted
    // ---------- the deposit
    const d = await opt3('بیعانه چند کارت ' + w); await sheet(p, d); await W(2500); await p.evaluate(() => setDepositOnlyMode(true)); await W(200); await p.fill('#pc_cash', '6000000'); await p.click(`#pcPos [data-pcpos="${P1}"]`); await add(p, '#pcMore', 6000000, P2);
    await p.click('#pcSave'); await W(2500); R = rows(d); ok(R.length === 2 && R.every(x => x[2] === 6000000 && x[4] === 'بیعانه') && new Set(R.map(x => x[1])).size === 2, w + ' a deposit of two cards, also of the same amount', [R, await text(p, '#pcMsg')]);
    // ---------- two files together
    const j1 = await opt3('مشترک الف ' + w, 30000000, 0), j2 = await opt3('مشترک ب ' + w, 40000000, 0); await sheet(p, j1); await W(2200); await p.evaluate(() => document.getElementById('rcmJoin').click()); await W(400); await p.fill('#rjQ', 'مشترک ب ' + w); await W(1500); await p.evaluate(id => document.querySelector(`[data-rjpick="${id}"]`).click(), j2); await W(1500);
    await p.fill('[data-rjam="0"]', '20000000'); await p.click(`[data-rji="0"] [data-rjpos="${P1}"]`); await p.click('[data-rjcash]'); await p.fill('[data-rjam="1"]', '25000000'); await p.click('#rjSave'); await W(300); s = await text(p, '#rjMsg'); ok(/پرداخت ۲ با کدام کارتخوان/.test(s), w + ' two files: the second amount asks for its reader', s);
    await p.click(`[data-rji="1"] [data-rjpos="${P2}"]`); ok(await p.getAttribute(`[data-rji="0"] [data-rjpos="${P1}"]`, 'aria-pressed') === 'true', w + ' two files: the first reader stays chosen'); c = await cut(p, '#rcmJSheet'); ok(!c.length, w + ' two files: nothing is cut', c); await p.evaluate(() => document.querySelector('[data-rji="1"]').scrollIntoView({ block: 'center' })); await shot(p, 'readers-joint-' + w);
    await p.click('#rjSave'); await W(2500); const J1 = rows(j1), J2 = rows(j2); ok(J1.length === 2 && J1[0][2] === 20000000 && J1[0][1] === P1 && J1[1][2] === 10000000 && J1[1][1] === P2 && J2.length === 1 && J2[0][2] === 15000000 && J2[0][1] === P2, w + ' two files: the shares follow the readers', [J1, J2]);
    // ---------- the difference after the surgery
    const e = await plan('اختلاف چند کارت ' + w), tot = Number(h.sql(`select total from plans where id='${e}'`)[0].total); await h.must('staff', 'payAdd', { id: e, pay: { kind: 'cash', part: 's', amount: tot, by: 'م' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id: e });
    { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(e)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.session.oth = [{ t: 'درمان آزمون', amt: 9000000 }]; q.actual = tot + 9000000; q.planned = tot; await h.must('surgery', 'surgSave', q); }
    await p.evaluate(() => document.querySelectorAll('.sheet').forEach(x => { x.hidden = true; })); await sheet(p, e); await W(2200); await p.evaluate(id => document.querySelector(`#rcmTop [data-settle="${id}"]`).click(), e); await W(2500);
    await p.fill('#m50Cash', '5000000'); await p.click(`#m50Pos [data-m50pos="${P1}"]`); await add(p, '#m50More', 4000000, P2); s = await text(p, '#m50Sum'); ok(/نقد ۹٬۰۰۰٬۰۰۰ .*کامل/.test(s), w + ' surgery difference: both amounts are counted', s); c = await cut(p, '#m50F'); ok(!c.length, w + ' surgery difference: nothing is cut', c); await p.evaluate(() => document.getElementById('m50More').scrollIntoView({ block: 'center' })); await shot(p, 'readers-difference-' + w);
    await p.click('#sdSettle'); await W(2500); R = rows(e).filter(x => x[2] < 9000001); ok(R.length === 2 && R[0][1] === P1 && R[1][1] === P2 && R[0][2] + R[1][2] === 9000000 && h.sql(`select settle from plans where id='${e}'`)[0].settle === 'done', w + ' surgery difference: two payments, settled', R);
    await p.context().close();
  }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
