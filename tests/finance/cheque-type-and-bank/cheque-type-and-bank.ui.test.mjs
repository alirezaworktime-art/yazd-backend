// cheque-type-and-bank.ui.test.mjs (page, 390 and 1366): every cheque has its own kind (صیادی first, دیجیتال, سنتی; no choice for all of them), the bank can be typed under «سایر»,
// and amounts of 12 digits are fully visible, in every form that takes a cheque. SHOTS=<folder> keeps the pictures.
// Run: node scripts/run-test.mjs tests/finance/cheque-type-and-bank/cheque-type-and-bank.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
let bad = 0; const PE = [], W = ms => new Promise(r => setTimeout(r, ms)), ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const h = await A.start(), OLD = REC.queueAdd[0].req.id, BIG = 156400000, BANK = 'بانک نمونه‌ی دستی';
const plan = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id; };
const pays = id => h.sql(`select * from pays where plan='${id}' and st<>'del' order by due, id`), chqs = id => pays(id).filter(p => p.kind === 'chq');
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, width) => { const c = await br.newContext({ viewport: { width, height: 860 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p; };
/* what is cut inside a sheet: a field whose text is wider than its box, or anything outside the sheet */
const cut = (p, sel) => p.evaluate(sel => { const s = document.querySelector(sel), box = s.getBoundingClientRect(), L = [];
  const cv = document.createElement('canvas').getContext('2d');
  s.querySelectorAll('input:not([type=checkbox]),select').forEach(i => { if (!i.offsetParent) return; const r = i.getBoundingClientRect(), cs = getComputedStyle(i); cv.font = cs.font; const tx = i.tagName === 'SELECT' ? (i.selectedOptions[0] || {}).text || '' : i.value, need = cv.measureText(tx).width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 2 + (i.tagName === 'SELECT' ? 14 : 0); if (need > r.width + 1) L.push([i.id || JSON.stringify({ ...i.dataset }), tx, Math.round(need), Math.round(r.width)]); if (r.left < box.left - 1 || r.right > box.right + 1) L.push(['outside', i.id || JSON.stringify({ ...i.dataset })]); });
  const n = s.querySelector('.in') || s; if (n.scrollWidth > n.clientWidth + 1) L.push(['sheet scrolls sideways', n.scrollWidth, n.clientWidth]); return L; }, sel);
const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const kinds = (p, sel) => p.evaluate(sel => [...document.querySelectorAll(sel)].map(s => ({ v: s.value, o: [...s.options].map(o => o.text).join() })), sel), KINDS = 'صیادی,دیجیتال,سنتی';
const typeBank = async (p, sel) => { await p.selectOption(sel, { label: 'سایر' }); await p.fill(`${sel} + .bankown`, BANK); };
const sheet = (p, id) => p.evaluate(id => { document.querySelectorAll('.sheet').forEach(x => { x.hidden = true; }); paymentSheet = null; const b = document.createElement('button'); b.dataset.p4rest = id; document.body.appendChild(b); b.click(); b.remove(); }, id);
try {
  for (const w of [390, 1366]) {
    // ---------- «تعیین تکلیف مالی»
    const a = await plan('بیمار چک ' + w), p = await login('staff', w); await sheet(p, a); await W(2200);
    if (!await p.$('#pc_bank')) { await p.click('#pcSheet [data-m12add]'); await W(200); }
    while (await p.evaluate(() => listSheetCheques().length) < 3) { await p.click('#pcSheet [data-m12add]'); await W(150); }
    let k = await kinds(p, '#pcList [data-rcmct]'); const n = k.length;
    ok(n >= 3 && k.every(x => x.v === 'sayad' && x.o === KINDS) && !await p.$('#pcSheet [data-pcct]') && !/نوع همه‌ی چک‌ها/.test(await p.innerText('#pcSheet')), w + ' settlement: a kind for every cheque, صیادی first, none for all', k);
    await p.selectOption('#pcList [data-rcmct="1"]', 'digi'); await p.selectOption('#pcList [data-rcmct="2"]', 'sonnati');
    for (let i = 0; i < n; i++) { await p.fill(`#pcList [data-m12a="${i}"]`, String(i ? BIG + i : 999999999999)); await p.fill(`#pcList [data-pcno="${i}"]`, '880' + w + i); } await p.keyboard.press('Tab');
    await p.selectOption('#pc_bank', { label: 'سایر' }); await p.evaluate(() => { document.querySelector('#pcSheet [data-pcpe]').click(); }); await p.fill('#pc_cash', '0');
    let c = await cut(p, '#pcSheet'); ok(!c.length, w + ' settlement: no amount or text is cut', c);
    await p.click('#pcSave'); await W(400); ok(/بانک/.test(await p.innerText('#pcMsg')) && !chqs(a).length, w + ' settlement: «سایر» without a name is asked for', await p.innerText('#pcMsg'));
    await p.fill('#pc_bank + .bankown', BANK); await p.evaluate(() => document.querySelector('#pcList').scrollIntoView({ block: 'center' })); await shot(p, 'settlement-' + w);
    await p.fill('#pcList [data-m12a="0"]', String(BIG)); await p.click('#pcSave'); await W(3000); let C = chqs(a);
    const by = i => C.find(x => x.no === '880' + w + i) || {};
    ok(C.length === n && by(0).ctype === 'sayad' && by(1).ctype === 'digi' && by(2).ctype === 'sonnati' && by(0).amount === BIG && C.every(x => x.bank === BANK), w + ' settlement: kinds, bank and amounts are stored', C.map(x => [x.no, x.ctype, x.bank, x.amount]));
    // ---------- the correction
    await p.evaluate(id => openFile(id, 'x', 'pay'), a); await W(2200); ok(/چک سنتی/.test(await p.innerText('#pfSheet')), w + ' the payments list says «چک سنتی»');
    await p.evaluate(pid => openPaymentCorrection(pid), by(2).id); await W(900);
    let s = await p.evaluate(() => ({ b: document.getElementById('pcx_bank').value, own: document.querySelector('#pcx_bank + .bankown').value, vis: !document.querySelector('#pcx_bank + .bankown').hidden, ct: [...document.querySelectorAll('[data-pcxct]')].map(x => x.textContent + x.getAttribute('aria-pressed')).join(), note: document.getElementById('pcx_note').value }));
    ok(s.b === BANK && s.own === BANK && s.vis && s.ct === 'صیادیfalse,دیجیتالfalse,سنتیtrue' && !/سنتی/.test(s.note), w + ' correction: the typed bank and the kind are offered again', s);
    c = await cut(p, '#pcxSheet'); ok(!c.length, w + ' correction: nothing is cut', c); await shot(p, 'correction-' + w);
    await p.fill('#pcx_bank + .bankown', BANK + ' دو'); await p.fill('#pcx_reason', 'نام بانک کامل شد'); await p.click('#pcxSave'); await W(1500); C = chqs(a); ok(by(2).bank === BANK + ' دو' && by(2).ctype === 'sonnati', w + ' correction: the new name is stored', by(2));
    const cash = (await h.must('staff', 'payAdd', { id: a, pay: { kind: 'cash', part: 's', amount: 1000, by: 'م' }, sendId: uuid() })).id; await p.evaluate(() => refreshFile()); await W(1200); await p.evaluate(pid => openPaymentCorrection(pid), cash); await W(500); await p.click('[data-pcxk="chq"]');
    s = await p.evaluate(() => ({ ct: (document.querySelector('[data-pcxct][aria-pressed="true"]') || {}).dataset, b: document.getElementById('pcx_bank').value })); ok(s.ct && s.ct.pcxct === 'sayad' && s.b === '', w + ' correction to a cheque: صیادی, and the bank is asked for', s);
    // ---------- one payment and the instalments of the file
    await p.evaluate(() => { document.getElementById('pcxSheet').hidden = true; }); await p.evaluate(() => document.querySelector('[data-pyk="chq"]').click()); await W(300);
    s = await p.evaluate(() => [...document.querySelectorAll('[data-pyct]')].map(x => x.textContent + x.getAttribute('aria-pressed')).join()); ok(s === 'صیادیtrue,دیجیتالfalse,سنتیfalse', w + ' one payment: صیادی is chosen', s);
    await p.click('[data-ux6pm="multi"]'); await W(300); await p.evaluate(() => { document.querySelector('.instc').open = true; const i = document.getElementById('ic_total'); i.value = '469200000'; i.dispatchEvent(new Event('input', { bubbles: true })); const j = document.getElementById('ic_n'); j.value = '3'; j.dispatchEvent(new Event('input', { bubbles: true })); }); await W(300);
    k = await kinds(p, '[data-icct]'); ok(k.length === 3 && k.every(x => x.v === 'sayad' && x.o === KINDS), w + ' instalments: a kind for every cheque', k);
    c = await cut(p, '.instc'); ok(!c.length, w + ' instalments: nothing is cut', c); await p.evaluate(() => document.getElementById('icPrev').scrollIntoView({ block: 'center' })); await shot(p, 'instalments-' + w);
    await p.evaluate(() => { const s = document.querySelector('[data-icct="1"]'); s.value = 'sonnati'; s.dispatchEvent(new Event('change', { bubbles: true })); document.querySelectorAll('[data-icno]').forEach((x, i) => { x.value = '9900' + i; x.dispatchEvent(new Event('input', { bubbles: true })); }); const b = document.getElementById('ic_bank'); b.value = 'دستی'; b.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('icGo').click(); }); await W(3500);
    C = chqs(a).filter(x => /^9900/.test(x.no)).sort((x, y) => x.no - y.no); ok(C.map(x => x.ctype).join() === 'sayad,sonnati,sayad' && C.every(x => x.amount === BIG && x.bank === 'دستی'), w + ' instalments: stored with their kinds', C.map(x => [x.no, x.ctype, x.amount]));
    // ---------- two files together
    const j1 = await plan('مشترک اول ' + w), j2 = await plan('مشترک دوم ' + w); await sheet(p, j1); await W(2200); await p.evaluate(() => document.getElementById('rcmJoin').click()); await W(400); await p.fill('#rjQ', 'مشترک دوم ' + w); await W(1500); await p.evaluate(id => document.querySelector(`[data-rjpick="${id}"]`).click(), j2); await W(1500);
    for (let i = 0; i < 2; i++) { await p.evaluate(() => document.querySelector('[data-rjadd]').click()); await W(300); }
    k = await kinds(p, '[data-rjct]'); ok(k.length === 2 && k.every(x => x.v === 'sayad' && x.o === KINDS), w + ' two files: a kind for every cheque', k);
    await p.selectOption('[data-rjct="2"]', 'sonnati'); await typeBank(p, '[data-rjbk="2"]'); for (const i of [1, 2]) { await p.fill(`[data-rjam="${i}"]`, String(BIG)); await p.fill(`[data-rjno="${i}"]`, '66' + w + i); await p.fill(`[data-rjdue="${i}"]`, '1405/12/0' + i); } await p.evaluate(() => { document.querySelectorAll('.fx2dp,.m6dp').forEach(x => x.remove()); document.querySelector('[data-rjpe]').click(); });
    c = await cut(p, '#rcmJSheet'); ok(!c.length, w + ' two files: nothing is cut', c); await p.evaluate(() => document.querySelector('[data-rjct="2"]').scrollIntoView({ block: 'center' })); await shot(p, 'joint-' + w);
    await p.evaluate(() => document.getElementById('rjSave').click()); await W(2500); C = [...chqs(j1), ...chqs(j2)]; const J2 = C.filter(x => x.no === '66' + w + 2); ok(J2.length && J2.every(x => x.ctype === 'sonnati' && x.bank === BANK) && C.filter(x => x.no === '66' + w + 1).every(x => x.ctype === 'sayad'), w + ' two files: stored', C.map(x => [x.no, x.ctype, x.bank]));
    // ---------- the difference after the surgery
    const d = await plan('بیمار اختلاف ' + w), tot = Number(h.sql(`select total from plans where id='${d}'`)[0].total); await h.must('staff', 'payAdd', { id: d, pay: { kind: 'cash', part: 's', amount: tot, by: 'م' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id: d });
    { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(d)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.session.oth = [{ t: 'درمان آزمون', amt: 2 * BIG }]; q.actual = tot + 2 * BIG; q.planned = tot; await h.must('surgery', 'surgSave', q); }
    await p.evaluate(() => document.querySelectorAll('.sheet').forEach(x => { x.hidden = true; })); await sheet(p, d); await W(2200); await p.evaluate(id => document.querySelector(`#rcmTop [data-settle="${id}"]`).click(), d); await W(2500);
    await p.fill('#m50Cash', '0'); await p.click('#m50AddC'); await p.fill('[data-m50ca="0"]', String(BIG)); await p.click('#m50AddC'); await W(200);
    k = await kinds(p, '[data-m50ck]'); ok(k.length === 2 && k.every(x => x.v === 'sayad' && x.o === KINDS) && !await p.$('[data-m50ct]'), w + ' surgery difference: a kind for every cheque', k);
    await p.selectOption('[data-m50ck="1"]', 'sonnati'); await typeBank(p, '#m50Bank'); for (const i of [0, 1]) { await p.fill(`[data-m50cn="${i}"]`, '55' + w + i); await p.fill(`[data-m50cd="${i}"]`, '1405/12/0' + (i + 1)); } await p.evaluate(() => { document.querySelectorAll('.fx2dp,.m6dp').forEach(x => x.remove()); document.querySelector('[data-m50pe]').click(); });
    c = await cut(p, '#m50F'); ok(!c.length, w + ' surgery difference: nothing is cut', c); await p.evaluate(() => document.getElementById('m50Chq').scrollIntoView({ block: 'center' })); await shot(p, 'difference-' + w);
    await p.evaluate(() => document.getElementById('sdSettle').click()); await W(2500); C = chqs(d).sort((x, y) => x.no - y.no); ok(C.map(x => x.ctype).join() === 'sayad,sonnati' && C.every(x => x.bank === BANK && x.amount === BIG), w + ' surgery difference: stored', C.map(x => [x.no, x.ctype, x.bank, x.amount]));
    await p.context().close();
    // ---------- the cheques of the file (consultant)
    const q = await plan('بیمار چک پرونده ' + w), pc = await login('consultant', w); await pc.evaluate(id => openFile(id, 'x', 'pay'), q); await W(2200); await pc.evaluate(() => openChqPlan()); await W(400);
    const gen = await pc.evaluate(() => { const g = chequePlanState.gen; [...g.s, ...g.p].forEach((x, i) => { x.amount = 156400000 + i; }); renderChequePlan(); return g.s.length + g.p.length; });
    k = await kinds(pc, '[data-cqkt]'); ok(gen > 0 && k.length === gen && k.every(x => x.v === 'sayad' && x.o === KINDS) && !await pc.$('[data-cqct]'), w + ' cheques of the file: a kind for every cheque', { gen, k });
    await pc.selectOption('[data-cqkt]', 'sonnati'); await typeBank(pc, '#cqBank'); for (const f of await pc.$$('[data-cqf]')) await f.fill('1405/12/01').catch(() => { }); await pc.evaluate(() => { document.querySelectorAll('[data-cqf]').forEach(x => { if (!x.value) { x.value = '1405/12/01'; x.dispatchEvent(new Event('input', { bubbles: true })); } }); document.querySelectorAll('.fx2dp,.m6dp').forEach(x => x.remove()); document.querySelectorAll('[data-cqno]').forEach((x, i) => { x.value = '4400' + i; x.dispatchEvent(new Event('input', { bubbles: true })); }); document.querySelector('[data-cqpe]').click(); });
    c = await cut(pc, '#cqSheet'); ok(!c.length, w + ' cheques of the file: nothing is cut', c); await shot(pc, 'file-cheques-' + w);
    await pc.evaluate(() => document.getElementById('cqReg').click()); await W(2500); C = chqs(q); ok(C.length === gen && C.find(x => x.no === '44000').ctype === 'sonnati' && C.filter(x => x.no !== '44000').every(x => x.ctype === 'sayad') && C.every(x => x.bank === BANK), w + ' cheques of the file: stored', C.map(x => [x.no, x.ctype, x.bank]));
    await pc.context().close();
  }
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 1200)); bad++; }
ok(!PE.length, 'no page errors', PE); await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
