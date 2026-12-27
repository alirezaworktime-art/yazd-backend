// typed-amount-boxes.ui.test.mjs (page): the amount boxes of «اصلاح پرداخت», «انتقال بستانکاری», the joint payment of two files, the re-implant tariff and the
// cheque amounts of «تعیین تکلیف مالی» take digits only: "1.5" is marked, its button does nothing, and nothing is recorded as 15 toman (also after the rows are drawn again).
// Run: WORKER=<bundle> node typed-amount-boxes.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
let bad = 0; const PE = []; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); const OLD = REC.surgSave[0].req.id, M = 1e6;
const pre = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const tot = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: 'نقد' }, sendId: uuid() });
const rows = (id, w = '') => h.sql(`select id, kind, amount, st from pays where plan='${id}' ${w} order by id`);
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); return p };
const payTab = async (p, id) => { await p.evaluate(id => openFile(id, 'x', 'pay'), id); await W(2500); await p.evaluate(() => { const b = document.querySelector('#pfSheet [data-pft="pay"]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click() }); await W(800) };
const openPC = async (p, id) => { await p.evaluate(() => { document.querySelectorAll('.sheet').forEach(x => x.hidden = true); try { paymentSheet = null } catch (e) { } }); await p.evaluate(id => { const b = document.createElement('button'); b.dataset.p4rest = id; document.body.appendChild(b); b.click(); b.remove() }, id); await W(2200) };
const marked = (p, sel) => p.evaluate(s => { const i = document.querySelector(s); return !!i && i.classList.contains('fx7bad') && i.getAttribute('aria-invalid') === 'true' }, sel);
try {
  const d = await pre('نمونه رقم اصلاح'), p1 = await pay(d, 5 * M);
  const cA = await pre('نمونه رقم بستانکار'), cB = await pre('نمونه رقم گیرنده'); await pay(cA, tot(cA) + 3 * M);
  const ja = await pre('نمونه رقم مشترک الف'), jb = await pre('نمونه رقم مشترک ب');
  const re = await pre('نمونه رقم کاشت مجدد'); await pay(re, 90 * M); { const tk = h.tasks(re).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(re, 'x', 'surg', h.today(), tk.id); await h.must('staff', 'toSurgery', { id: re });
    const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(re)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = true; q.actual = tot(re); q.session.imp.LR6.rs = 'redo'; q.session.imp.LR6.ri = 1; q.session.imp.LR6.rp = '0'; q.session.rh = 3; q.cnt = 2; await h.must('surgery', 'surgSave', q) }
  const p = await login('staff'); let s;
  // ---- «اصلاح پرداخت»
  await payTab(p, d); await p.evaluate(id => document.querySelector(`[data-pcxed="${id}"]`).click(), p1.id); await W(800);
  await p.fill('#pcx_amount', '1.5'); await p.fill('#pcx_reason', 'مبلغ اشتباه تایپ شده بود'); await p.click('#pcxSave'); await W(2500);
  ok(await marked(p, '#pcx_amount') && Number(rows(d)[0].amount) === 5 * M, 'correction: "1.5" is marked and the payment stays 5,000,000', { m: await marked(p, '#pcx_amount'), r: rows(d) });
  if (await p.evaluate(() => !!($('pcxSheet') && !$('pcxSheet').hidden))) { await p.evaluate(() => document.querySelector('#pcxSheet [data-pcxk="card"]').click()); await W(400); s = await p.evaluate(() => $('pcx_amount').value);
    ok(s === '', 'correction: after the sheet is drawn again the box is empty, not 15', s);
    await p.evaluate(() => document.querySelector('#pcxSheet [data-pcxk="cash"]').click()); await W(300); await p.fill('#pcx_amount', '4,500,000'); await p.click('#pcxSave'); await W(3000);
    ok(Number(rows(d)[0].amount) === 4.5 * M, 'correction: "4,500,000" is saved as 4500000', rows(d)); } else ok(false, 'correction: the sheet stays open after the refused save');
  // ---- «انتقال بستانکاری»
  await payTab(p, cA); await p.evaluate(() => document.querySelector('#pfSheet [data-pcxmv]').click()); await W(600);
  await p.fill('#pmvQ', 'نمونه رقم گیرنده'); await W(1500); await p.evaluate(id => document.querySelector(`[data-pmvpick="${id}"]`).click(), cB); await W(300);
  await p.fill('#pmvAmt', '1.5'); await p.fill('#pmvNote', 'آزمون'); await p.click('#pmvSave'); await W(2500);
  ok(await marked(p, '#pmvAmt') && !rows(cB).length && !rows(cA, "and kind='tr'").length, 'credit transfer: "1.5" is marked and nothing is moved', { a: rows(cA), b: rows(cB) });
  await p.evaluate(() => document.querySelectorAll('.sheet').forEach(x => x.hidden = true));
  // ---- the joint payment of two files
  await openPC(p, ja); await p.evaluate(() => document.getElementById('rcmJoin').click()); await W(500); await p.fill('#rjQ', 'نمونه رقم مشترک ب'); await W(1500);
  await p.evaluate(id => document.querySelector(`[data-rjpick="${id}"]`).click(), jb); await W(1500);
  await p.fill('#rcmJSheet [data-rjam="0"]', '1.5'); await W(300);
  s = await p.evaluate(() => ({ sa: document.querySelector('[data-rjsa="0"]').textContent, sb: document.querySelector('[data-rjsb="0"]').textContent }));
  ok(await marked(p, '#rcmJSheet [data-rjam="0"]') && /^[0۰]$/.test(s.sa.trim()) && /^[0۰]$/.test(s.sb.trim()), 'joint payment: "1.5" is marked and gives no share', s);
  await p.evaluate(() => { const b = document.querySelector('#rcmJSheet [data-rjpos="cash"]'); b && b.click() }); await p.click('#rjSave'); await W(2500);
  ok(!rows(ja).length && !rows(jb).length, 'joint payment: its button records nothing', { a: rows(ja), b: rows(jb) });
  await p.evaluate(() => document.querySelector('#rcmJSheet [data-rjadd]').click()); await W(500); s = await p.evaluate(() => document.querySelector('#rcmJSheet [data-rjam="0"]').value);
  ok(s === '', 'joint payment: after a cheque row is added the cash box is empty, not 15', s);
  await p.evaluate(() => document.querySelectorAll('.sheet').forEach(x => x.hidden = true));
  // ---- the cheque amounts of «تعیین تکلیف مالی»
  await openPC(p, ja); s = await p.evaluate(() => document.querySelectorAll('#pcSheet [data-m12a]').length);
  if (s) { const n0 = rows(ja).length; await p.fill('#pcSheet [data-m12a="0"]', '1.5'); await W(300); const sum = await p.evaluate(() => calcChequeEditorTotals().s), L = await p.evaluate(() => listSheetCheques().map(x => Number(x.amount) || 0));
    ok(await marked(p, '#pcSheet [data-m12a="0"]') && L[0] === 0 && sum === L.slice(1).reduce((a, b) => a + b, 0), 'cheque amounts: "1.5" is marked and is not counted as 15', { L, sum });
    await p.evaluate(() => document.querySelector('#pcSheet [data-m12a="0"]').blur()); await W(300); s = await p.evaluate(() => document.querySelector('#pcSheet [data-m12a="0"]').value); ok(s === '1.5', 'cheque amounts: leaving the box keeps the typed text in sight', s);
    await p.click('#pcSave'); await W(2500); ok(rows(ja).length === n0, 'cheque amounts: «ثبت» records nothing', rows(ja)); }
  else ok(false, 'cheque amounts: the plan of the test has no cheque rows to edit');
  await p.evaluate(() => document.querySelectorAll('.sheet').forEach(x => x.hidden = true));
  // ---- the re-implant tariff
  await openPC(p, re); const sg = () => JSON.parse(h.sql(`select surg from plans where id='${re}'`)[0].surg), act = Number(sg().actual);
  await p.evaluate(() => document.querySelector('#rcmTop [data-rcmrf="1"]').click()); await p.fill('#rcmTop [data-rcmrp]', '1.5'); await p.click('#rcmTop [data-rcmrs]'); await W(2500);
  ok(await marked(p, '#rcmTop [data-rcmrp]') && (Number(sg().sessions[0].imp.LR6.rp) || 0) === 0 && Number(sg().actual) === act, 're-implant tariff: "1.5" is marked, the tooth stays free and the cost stays', { rp: sg().sessions[0].imp.LR6.rp, actual: sg().actual, act });
  await p.evaluate(() => document.querySelector('#rcmTop [data-rcmrf="0"]').click()); await W(200); s = await p.evaluate(() => { const i = document.querySelector('#rcmTop [data-rcmrp]'); return { v: i.value, bad: i.classList.contains('fx7bad'), note: !!i.parentNode.querySelector('.fx7am') } });
  ok(s.v === '0' && !s.bad && !s.note, 're-implant tariff: «رایگان» clears the box and its mark', s);
  ok(PE.length === 0, 'no page error', PE);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
await br.close(); h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
