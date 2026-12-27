// open-surgery-healing-sheet.ui.test.mjs (UI): the healing of a surgery not finished yet in the file header and in «تعیین تکلیف مالی»: what today's amount is for, and its own row, so the
// rows add up to the surgery part (the prosthesis part is not there before the impression); with and without a cash discount, 390 and 1366 px.
import { createRequire } from 'node:module';
import { start, uuid, REC, PW } from '../../harness/audit/A.mjs';
let bad = 0; const J = x => String(JSON.stringify(x)).slice(0, 700), ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id, M = 1e6, K4 = ['UR3', 'UR1', 'UL1', 'UL3'], CASH = { opt: '2', cs: '100', cp: '100' }, P70 = { opt: '3', cs: '70', cp: '100', pct: '70' };
const setData = (id, f, total) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${total} where id='${id}'`) };
const pay = (id, amount) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const refer = async id => { if (!(await h.call('staff', 'toSurgery', { id })).ok) { await h.must('manager', 'fx4Allow', { id, step: 'surg', reason: 'آزمون جلسه‌ی جراحی' }); await h.must('staff', 'toSurgery', { id }) } };
const mk = async (nm, terms, ip, S, P, paid) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  setData(id, d => { d.pay = Object.assign({}, d.pay, { disc: '0', n1: '', n3: '', cash: '', unc: '' }, terms); d.parts = { S, P }; d.fx6b = 1; d.s.imp.sel = K4.slice(); d.s.imp.jc = {}; const x = d.s.imp.ip = Object.assign({}, d.s.imp.ip); ['hlc', 'hlm', 'ioh', 'iohn'].forEach(k => delete x[k]); Object.assign(x, ip) }, S + P);
  if (paid) await pay(id, paid); await refer(id); return id };
const session = async (id, nm, n, K, hl, actual, o = {}) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)), T = Number(h.sql(`select total from plans where id='${id}'`)[0].total); delete q.action; delete q.session.hl; delete q.session.hlk;
  Object.assign(q.session, { n, at: new Date(Date.now() + h.off() * 864e5 + n * 6e4).toISOString(), st: {}, fu: [], ucv: 1, hlr: 1, hlm: 'c', hl }); q.session.s.ext.sel = []; q.session.s.imp = Object.assign({}, q.session.s.imp, { sel: K, jc: {} }); q.session.imp = {}; K.forEach(k => { q.session.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'cover', hs: '', rs: 'new' } });
  const r = await h.call('surgery', 'surgSave', Object.assign(q, { pm: 1, cnt: 1, exact: 2, cq: 0, dupOk: 1, planned: T, actual, prs: o.prs || 0, hp: M, finish: !!o.fin, sendId: uuid() })); if (!r.ok) throw Error(nm + ': ' + r.error) };
let br;
let id, nm, v;
try {
  { const s = JSON.parse((h.sql("select v from kv where k='settings'")[0] || {}).v || '{}'); await h.must('manager', 'settings', { settings: { prices: Object.assign({}, s.prices, { io_heal: { price: String(M) } }) } }) }
  const { chromium } = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))('playwright-core'); br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  nm = 'بیمار نما'; id = await mk(nm, P70, {}, 30 * M, 20 * M, 21 * M); await session(id, nm, 1, ['UR3', 'UR1', 'UL1'], 3, 25.5 * M);
  for (const w of [390, 1366]) { const c = await br.newContext({ viewport: { width: w, height: 850 }, locale: 'fa-IR' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => ok(false, 'page error ' + e.message));
    await p.goto(h.url); await p.click('[data-lrole="staff"]'); await p.fill('#lg_pw', PW.staff); await p.click('#lgGo'); await p.waitForTimeout(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); await p.evaluate(id => openFile(id), id); await p.waitForSelector('#pfBody .pfsettle');
    v = await p.evaluate(() => [...document.querySelectorAll('#pfBody .pf-head .td2ow.d, #pfBody .pf-head .owew')].map(x => x.textContent).join(' ')); ok(/۳٬۰۰۰٬۰۰۰/.test(v) && /هزینه‌ی هیلینگ/.test(v), w + ' px, the header: 3,000,000 for healing', v);
    await p.click('#pfBody .pfsettle'); await p.waitForSelector('#rcmTop .rcmsum'); await p.waitForTimeout(1500);
    const rows = () => p.evaluate(() => { const num = t => Number(t.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[^\d−]/g, '').replace('−', '-')); const E = [...document.querySelectorAll('#rcmTop .rcmsum>div')]; return { r: E.map(e => [e.querySelector('span').textContent, num(e.querySelector('b').textContent)]), cut: E.filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1).length } });
    const get = (v, re) => (v.r.find(x => re.test(x[0])) || [])[1]; v = await rows(); ok(get(v, /هیلینگ/) === 3 * M && get(v, /هزینه‌ی پارت جراحی/) + get(v, /هیلینگ/) === get(v, /^جمع پارت جراحی/) && get(v, /^جمع/) - get(v, /^دریافتی/) === get(v, /^مانده/) && !v.r.some(x => /پروتز/.test(x[0])) && !v.cut, w + ' px, the sheet: healing has its row, the rows add up', v);
    /* the same sheet for a plan with a cash discount: its other changes no longer hold the healing */
    await p.evaluate(M => { const f = window.fileCashDiscountParts; window.fileCashDiscountParts = () => ({ gross: 30 * M, disc: 1.5 * M, pct: 5, net: 28.5 * M, pros: 20 * M, done: false, other: 4.5 * M }); renderPaymentSheetSummary(); window.fileCashDiscountParts = f }, M); v = await rows();
    ok(get(v, /هیلینگ/) === 3 * M && get(v, /سایر تغییرات/) === 1.5 * M && get(v, /قابل پرداخت/) + 4.5 * M === get(v, /^جمع پارت جراحی/), w + ' px, with a cash discount: healing once, the rest as other changes', v); await c.close() }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
if (br) await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
