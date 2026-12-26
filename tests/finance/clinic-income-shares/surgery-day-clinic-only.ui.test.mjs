// surgery-day-clinic-only.ui.test.mjs (page): pontic, healing and uncovery of a surgery day show only «درآمد کلینیک» on both invoice forms and «کلینیک» on the print;
// «گزارش پزشکان» shows the share of the uncovery day («بستن هیلینگ») under the doctor who did it, in the daily sheet, the detail and the payable totals, and from a
// clinic-income work with a share only the share. Run: node scripts/run-test.mjs tests/finance/clinic-income-shares/surgery-day-clinic-only.ui.test.mjs   (SHOTS=<folder> saves pictures)
import { h, A, W, chromium } from '../../harness/browser/page-probe.mjs'; import { uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const q1 = s => h.sql(s)[0], OLD = REC.queueAdd[0].req.id, day = h.today(), esc = x => JSON.stringify(x).replace(/'/g, "''");
const T = id => Number(q1(`select total from plans where id='${id}'`).total), BASES = ['UR3', 'UR1', 'UL1', 'UL3'];
await h.call('accountant', 'finCat', {}); await h.call('accountant', 'finSync', {});
const nm = 'بیمار درآمد کلینیک', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
{ const d = JSON.parse(q1(`select data from plans where id='${id}'`).data); d.pay.unc = 500000; d.s.imp.sel = []; d.s.ovd = Object.assign({}, d.s.ovd, { sel: ['U:4'] }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); h.sql(`update plans set data='${esc(d)}' where id='${id}'`); }
await h.appt(id, nm, 'surg', day, h.tasks(id).find(t => t.kind === 'book').id);
await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
const PID = w => q1(`select id, name from fin_payee where name like '%${w}%'`), sad = PID('صادقی'), alv = PID('علوی'), SV = n => (q1(`select id from fin_svc where name='${n}'`) || {}).id;
for (const [s, p, a] of [['پوینتیک', alv, 400000], ['بستن هیلینگ', sad, 250000], ['قالبگیری پایه', sad, 300000]]) h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${SV(s)}','${p.id}',${a})`);
const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.planned = T(id); q.actual = T(id) + 3000000;
q.session.s.ext.sel = []; q.session.st = {}; q.session.s.imp.sel = []; q.session.s.ovd = Object.assign({}, q.session.s.ovd, { sel: ['U:4'].concat(BASES) }); q.session.imp = {}; q.session.s.pon = Object.assign({}, q.session.s.pon, { sel: ['UR4', 'UR5'] });
BASES.forEach(k => { q.session.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: k === 'UL3' ? 'cover' : 'heal', hs: '', rs: 'new' }; }); q.session.hlk = ['UR3', 'UR1', 'UL1'];
let r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'surgery saved', r);
{ const tk = h.tasks(id).find(t => t.kind === 'uncover' && !t.done); await h.must('staff', 'apptSave', { appt: { plan: id, name: nm, phone: '09120000001', day, time: '12:00', dur: '30', kind: 'uncover', doc: 'دکتر صادقی', note: '', by: 'منشی', onl: '0' }, aid: '', task: tk.id, sendId: uuid() });
  r = await h.call('staff', 'taskDone', { id: tk.id, how: 'did', note: '', by: 'منشی' }); ok(r.ok, 'uncovered by دکتر صادقی', r); }
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vw) => { const c = await b.newContext({ viewport: { width: vw, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.PE = []; p.on('pageerror', e => p.PE.push(e.message));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3200); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const shot = (p, n) => process.env.SHOTS ? p.screenshot({ path: process.env.SHOTS + '/' + n + '.png', fullPage: true }) : null;
const fits = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const THREE = ['پوینتیک', 'آنکاوری', 'هیلینگ امانی'];
try {
  for (const vw of [1366, 390]) {
    const p = await login('accountant', vw); await p.evaluate(() => showView('fin')); await W(1000);
    await p.evaluate(async ([id, day]) => { await openExcelEntryForm(id, day) }, [id, day]); await W(1500);
    const rows = sel => p.evaluate(([sel, T]) => [...document.querySelectorAll(sel)].map(tr => ({ t: tr.innerText, svc: (tr.querySelector('[data-fil="svc"]') ? tr.querySelector('[data-fil="svc"]').selectedOptions[0].textContent : tr.cells[0].firstChild.textContent).trim(), on: !!tr.querySelector('[data-fil="qty"]'), doc: !!tr.querySelector('[data-fil="payee"],[data-fil="init"]'), txt: tr.cells[1].textContent.trim() })).filter(x => x.on && T.includes(x.svc)), [sel, THREE]);
    let R = await rows('#fiB .xfgrid tbody tr'); ok(R.length === 3 && R.every(x => !x.doc && x.txt === 'درآمد کلینیک'), vw + ': the day form shows only «درآمد کلینیک» for the three', R); ok(await fits(p), vw + ': the day form fits the page'); await shot(p, 'xl-' + vw);
    /* the pontic taken off with ✕, a doctor picked on the empty pontic row, then the line linked to the work of the day */
    { const pon = SV('پوینتیک'), at = () => p.evaluate(s => financeState.inv.lines.findIndex(l => l.svc === s), pon); await p.click(`#fiB .xfgrid [data-fidel="${await at()}"]`); await W(400);
      await p.locator('button:visible', { hasText: 'برگشت به صورتحساب خودکار' }).first().click(); await W(400); ok(await at() < 0, vw + ': the pontic line is off the form');
      await p.selectOption(`#fiB [data-xfnew="${pon}"][data-xfk="payee"]`, alv.id); await W(400); const i = await at(), wk = await p.evaluate(() => financeState.inv.works.find(w => w.name === 'پوینتیک').wk);
      ok(await p.evaluate(i => !!document.querySelector(`#fiB [data-fil="payee"][data-i="${i}"]`), i), vw + ': an extra pontic without a work may name a doctor');
      await p.selectOption(`#fiB [data-fil="wk"][data-i="${i}"]`, wk); await W(400); const l = await p.evaluate(i => financeState.inv.lines[i], i);
      ok(l.ci === 1 && !l.sp && l.payee !== alv.id && l.init !== alv.id && !l._fee, vw + ': linked to the work of the surgery day it is the clinic\'s, without a share', l);
      await p.fill(`#fiB [data-fil="qty"][data-i="${i}"]`, '2'); await p.press(`#fiB [data-fil="qty"][data-i="${i}"]`, 'Tab'); await W(400);
      const R2 = await rows('#fiB .xfgrid tbody tr'); ok(R2.length === 3 && R2.every(x => !x.doc && x.txt === 'درآمد کلینیک'), vw + ': the day form shows «درآمد کلینیک» again', R2); }
    await p.evaluate(() => { financeState.inv.xl = null; renderInvoiceForm() }); await W(300); R = await rows('#fiB .fiT tbody tr'); ok(R.length === 3 && R.every(x => !x.doc && x.txt === 'درآمد کلینیک'), vw + ': the invoice form too', R); ok(await fits(p), vw + ': the invoice form fits the page');
    ok(await p.evaluate(() => [...document.querySelectorAll('#fiB .fiT tbody td')].every(td => [...td.children].every(x => { const a = td.getBoundingClientRect(), b = x.getBoundingClientRect(); return !b.width || (b.left >= a.left - 1 && b.right <= a.right + 1); }))), vw + ': no cell of the invoice form runs into the next one'); await shot(p, 'form-' + vw);
    { const i = await p.evaluate(() => financeState.inv.lines.findIndex(l => financeState.cat.svc.find(s => s.id === l.svc).name === 'پوینتیک')); await p.selectOption(`#fiB [data-fil="svc"][data-i="${i}"]`, SV('GBR 1')); await W(300);
      ok(await p.evaluate(i => !!document.querySelector(`#fiB [data-fil="payee"][data-i="${i}"]`) && !financeState.inv.lines[i].ci, i), vw + ': another service chosen on the line: the doctor can be chosen again'); }
    const html = await p.evaluate(async id => { const j = await api('finInvList', { from: getTehranDayIso(), to: getTehranDayIso() }).catch(() => null), iv = j && (j.items || j.rows || []).find(x => x.plan === id); return iv ? buildInvoicePrintHtml(iv) : '' }, id);
    const pr = await p.evaluate(([html, T]) => [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('tbody tr')].map(tr => [...tr.cells].map(c => c.textContent)).filter(c => T.includes(c[0])), [html, THREE]);
    ok(pr.length === 3 && pr.every(c => c[1] === 'کلینیک'), vw + ': the printed invoice names only the clinic', pr.length ? pr : html.length);
    await p.evaluate(async () => { $('fiSheet').hidden = true; financeState.sec = 'set'; financeState.stab = 'fee'; await renderFinancePanel() }); await W(800); ok(await p.evaluate(() => /بستن هیلینگ/.test((document.querySelector('.feeg').closest('div').previousElementSibling || {}).textContent)), vw + ': the share table says where the share is'); ok(await fits(p), vw + ': the share table fits the page'); await shot(p, 'fee-' + vw);
    ok(!p.PE.length, vw + ': no page error (accountant)', p.PE); await p.context().close();
  }
  /* an impression with a share: the amount the clinic's, the share صادقی's */
  h.sql(`update plans set pros='${JSON.stringify({ ...JSON.parse(q1(`select pros from plans where id='${id}'`).pros || '{}'), stage: 'impr', map: { UR3: 'a' }, sess: [{ at: q.session.at, work: 'impr', ty: 'impr', pt: { UR3: 'a' }, by: 'دکتر صادقی' }], log: [{ k: 'impr', at: q.session.at, by: 'دکتر صادقی' }] })}' where id='${id}'`);
  await h.must('accountant', 'finXlWork', { op: 'add', plan: id, day, svc: q1(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic')`).id, qty: 1, doc: '', by: 'حسابدار' });
  for (const vw of [1366, 390]) {
    const p = await login('manager', vw); await p.evaluate(() => openRoleTile('dr')); await W(2200);
    const tbl = k => p.evaluate(k => { const t = document.querySelector(`[data-ft="${k}"]`); return t && { th: [...t.querySelectorAll('thead th')].map(x => x.textContent.trim()), tr: [...t.querySelectorAll('tbody tr')].map(r => [...r.cells].map(x => x.textContent.trim())) } }, k);
    let D = await tbl('drDayT'), at = (s, c) => { const x = D.tr.find(z => z[0] === s); return x ? x[D.th.indexOf(c)] : null };
    ok(at('بستن هیلینگ', sad.name) === '۱' && !at('بستن هیلینگ', 'کلینیک'), vw + ': daily sheet: «بستن هیلینگ» under the doctor who did it', D); ok(at('پوینتیک', 'کلینیک') === '۲' && at('هیلینگ امانی', 'کلینیک') === '۳' && at('آنکاوری', 'کلینیک') === '۴', vw + ': daily sheet: the three of the surgery day under the clinic', D); ok(await fits(p), vw + ': the daily sheet fits the page'); await shot(p, 'day-' + vw);
    await p.click('[data-drtab="sum"]'); await W(400); D = await tbl('drSumD'); let s = D.tr.find(x => x[0] === sad.name) || []; const c = n => s[D.th.indexOf(n)];
    ok(c('سهم پزشک') === '۵۵۰٬۰۰۰' && c('قابل پرداخت به پزشک') === '۵۵۰٬۰۰۰' && !/[۱-۹]/.test(c('مبلغ گرفته‌شده از بیمار')), vw + ': payable: 250,000 uncovery day + 300,000 impression, no patient amount', { th: D.th, s }); ok(await fits(p), vw + ': the payable totals fit the page'); await shot(p, 'sum-' + vw);
    await p.selectOption('#drDoc', sad.name); await W(300); await p.click('[data-drtab="det"]'); await W(400); D = await tbl('drDetT'); ok(D.tr.filter(x => x.includes('بستن هیلینگ') || x.includes('قالبگیری پایه')).length === 2, vw + ': the doctor\'s detail lists both shares', D);
    ok(!p.PE.length, vw + ': no page error (manager)', p.PE); await p.context().close();
  }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await b.close(); await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
