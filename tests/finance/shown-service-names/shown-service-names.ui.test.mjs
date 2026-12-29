// shown-service-names.ui.test.mjs (UI), owner 2026-12-29: on a re-implant file the accounting screens show «EXPLANT», «GBR … مجدد» and «X (نصف تعرفه)»; the invoice form does not offer the other
// half rows on a new invoice; rows, saved lines, totals and doctor shares are the same before and after a save; every service saved untouched in its editor keeps its stored name; Excel keeps stored names.
// Run: WORKER=<bundle> node <this file> (SHOT=<folder>: screenshots)
import { createRequire } from 'node:module';
import { start, uuid, REC, PW } from '../../harness/audit/A.mjs';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
let bad = 0; const J = (x, n = 900) => String(JSON.stringify(x)).slice(0, n), W = ms => new Promise(r => setTimeout(r, ms)), ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const nidOf = b => { const s = String(b).padStart(9, '0').slice(-9); let t = 0; for (let i = 0; i < 9; i++) t += Number(s[i]) * (10 - i); const r = t % 11; return s + (r < 2 ? r : 11 - r); };
const plan = d => { d.s.gbr.price = '2,000,000'; d.s.ext.price = '1,000,000'; d.s.ext.sel = ['UR6', 'UL5']; d.s.alv.price = '3,000,000'; d.s.alv.sel = ['q1', 'q3']; d.s.sin.ip = Object.assign({}, d.s.sin.ip, { o: '8,000,000' }); d.s.sin.isel = ['o:راست']; d.s.gbr.cnt = '4'; d.s.exi = { sel: ['UR6', 'UL5'] }; };
const mk = async (name, nid) => { const id = await h.add(name); if (nid) h.sql(`update plans set nid='${nid}' where id='${id}'`); await h.plan(id, name); setData(id, d => { plan(d); if (nid) d.h.nid = nid; }); await h.confirm(id, name, 'book'); setData(id, d => { d.pay = Object.assign({}, d.pay, { unc: '1,000,000' }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '600,000' }); d.s.exi = { sel: ['UR6', 'UL5'], price: '6000000' }; }); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(h.sql(`select total from plans where id='${id}'`)[0].total), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, rh) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; const S = q.session; S.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.cnt = 2; /* a session by an earlier rule: refused from a page that does not know the free uncovery */
  S.imp.UR6 = Object.assign({}, S.imp.UR6, { rs: 'redo', ri: 1, rp: 0 }); if (rh) S.rh = 1;
  S.s.exi = { sel: ['UR6', 'UL5'], price: '6000000' }; S.s.ext.sel = ['UR6', 'UL5']; S.s.alv.sel = ['q1', 'q3']; S.s.sin.isel = ['o:راست']; S.s.gbr = Object.assign({}, S.s.gbr, { sel: [], cnt: '4', gt: { n: 3, s: 2, r: 2, rs: 1, by: {}, sby: {} } }); S.s.gbr.cnt = '5'; S.hlk = ['UR6', 'LR6']; S.hl = 2; S.imp.UR6.ht = 'heal'; S.imp.LR6 = Object.assign({}, S.imp.LR6, { ht: 'heal' });
  const T = Number(h.sql(`select total from plans where id='${id}'`)[0].total); q.planned = T; q.actual = T; return q };
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const RAW = /EXT IMPLANT|· کاشت مجدد \(|(GBR 1|GBR ستاره‌دار|سینوس باز 1|آلوئولوپلاستی|نسج سخت 1|آنکاوری|هیلینگ امانی|EXPLANT) · کاشت مجدد/;
const money = id => h.sql(`select total, fees, discC, discD, net, lines from fin_inv where plan='${id}' and st='ok' order by id`).map(v => ({ t: [v.total, v.fees, v.discC, v.discD, v.net], l: JSON.parse(v.lines).map(l => [l.name, l.svc, l.payee, l.qty, l.price, l.amt, l.fee, l.wk || '', l.why || '']).sort() }));
const svcRows = () => h.sql('select id, name, cat, price, rule, ord, active from fin_svc order by id');
const login = async (role, w, scheme) => { const c = await br.newContext({ viewport: { width: w, height: w < 500 ? 844 : 860 }, colorScheme: scheme || 'light', locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, x => x.abort()); const p = await c.newPage(); p.PE = []; p.on('pageerror', z => p.PE.push(z.message.slice(0, 200)));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', PW[role]); await p.click('#lgGo'); await W(2500); await p.evaluate(() => { document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()); window.printHTML = () => { } }); return p };
const shot = async (p, n) => { if (process.env.SHOT) { await W(300); await p.screenshot({ path: process.env.SHOT + '/' + n + '.png' }) } };
/* what a sheet shows: its text and the chosen words of its lists, not the values */
const seen = (p, sel) => p.evaluate(sel => { const r = document.querySelector(sel); return r ? r.innerText + '\n' + [...r.querySelectorAll('select')].map(s => (s.options[s.selectedIndex] || {}).text || '').join('\n') + '\n' + [...r.querySelectorAll('input')].map(i => i.value).join('\n') : '' }, sel);
try {
  await h.must('accountant', 'finSync', {});
  const fee = (n, a) => h.sql(`insert or replace into fin_fee (svc,payee,amount) select '${SV(n).id}', id, ${a} from fin_payee where name like '%علوی%'`);
  if (!SV('GBR ستاره‌دار')) h.sql(`insert or ignore into fin_svc (id,name,cat,price,rule,ord,active) select 'svtd1gs','GBR ستاره‌دار',cat,price,rule,ord,1 from fin_svc where name='GBR 1'`);
  fee('GBR 1', 1000000); fee('GBR ستاره‌دار', 800000); fee('نسج سخت 1', 400000); fee('آلوئولوپلاستی', 1200000); fee('سینوس باز 1', 3000000); fee('EXT IMPLANT', 2000000);
  const NM = 'بیمار کاشت مجدد', id = await mk(NM); let r = await h.surgEarlier(body(id, NM, 1)); ok(r.ok, 'surgery session with a re-implant saved', r);
  const before = money(id), names = svcRows(); const stored = before.flatMap(v => v.l.map(l => l[0]));
  ok(['EXT IMPLANT', 'EXT IMPLANT · کاشت مجدد', 'GBR 1 · کاشت مجدد', 'نسج سخت 1 · کاشت مجدد', 'کاشت مجدد'].every(n => stored.includes(n)), 'the invoice stores its lines under the stored names', stored);
  for (const [w, scheme] of [[1366, 'light'], [390, 'light'], [1366, 'dark'], [390, 'dark']]) { const tag = w + '-' + scheme, p = await login('accountant', w, scheme);
    /* the saved invoice of the day, opened as «ویرایش» opens it */
    await p.evaluate(async id => { showView('fin'); await new Promise(r => setTimeout(r, 700)); const j = await api('finInvList', { party: 'p:' + id, from: getTehranDayIso(), to: getTehranDayIso() }); financeState.invItems = j.items; const b = document.createElement('button'); b.dataset.fied = j.items[0].id; b.id = 'tstEd'; document.querySelector('#viewFin').appendChild(b); b.click() }, id); await W(2500);
    let t = await seen(p, '#fiSheet');
    ok(/EXPLANT/.test(t) && /EXPLANT \(نصف تعرفه\)/.test(t) && /GBR 1 مجدد/.test(t) && /نسج سخت 1 \(نصف تعرفه\)/.test(t) && /کاشت مجدد/.test(t) && !RAW.test(t), tag + ': the saved invoice shows the new names', t.match(RAW) || t.slice(0, 600));
    const f = await p.evaluate(() => { const s = [...document.querySelectorAll('#fiB select[data-fil="svc"]')]; return { n: financeState.inv.lines.length, rows: s.length, same: s.every((x, i) => x.value === financeState.inv.lines[i].svc), fit: document.querySelector('#fiSheet').scrollWidth <= innerWidth + 1 } });
    ok(f.n === before[0].l.length && f.rows === f.n && f.same && f.fit, tag + ': every row is there with its own service, inside the screen', f);
    await p.evaluate(() => [...document.querySelectorAll('#fiB select[data-fil="svc"]')].find(s => s.options[s.selectedIndex].text === 'EXPLANT (نصف تعرفه)').closest('tr').scrollIntoView({ block: 'center' })); await shot(p, 'names-invoice-' + tag);
    if (w === 1366 && scheme === 'light') { await p.click('#fiSave'); await W(1200); if (await p.isVisible('#uxAskOk')) await p.click('#uxAskOk'); await W(2500);
      const by = h.sql(`select by from fin_inv where plan='${id}' and st='ok'`)[0].by, closed = await p.evaluate(() => document.querySelector('#fiSheet').hidden); ok(closed && by !== 'خودکار', 'the form was really saved', { closed, by });
      const after = money(id); ok(JSON.stringify(after) === JSON.stringify(before), 'saved from the form: lines, names, amounts, totals and doctor shares are the same', { before, after }); }
    /* a new invoice with no patient: what the list of services offers */
    await p.evaluate(async () => { document.querySelectorAll('#uxAskSh,#fiSheet').forEach(x => x.hidden = true); await openInvoiceForm({ lines: [{ svc: '', qty: 1 }] }) }); await W(800);
    const o = await p.evaluate(() => [...document.querySelector('#fiB select[data-fil="svc"]').options].map(o => o.text));
    ok(['EXPLANT', 'GBR 1 مجدد', 'GBR ستاره‌دار مجدد', 'کاشت مجدد'].every(n => o.includes(n)) && !o.some(n => /نصف تعرفه|EXT IMPLANT|· کاشت/.test(n)), tag + ': a new invoice offers GBR redo and «کاشت مجدد», no other half row', o);
    await p.evaluate(() => document.querySelector('#fiSheet').hidden = true);
    /* the Excel-layout form of the file */
    await p.evaluate(async id => { await openExcelEntryForm(id, getTehranDayIso()) }, id); await W(2500); t = await seen(p, '#fiSheet');
    ok(/EXPLANT/.test(t) && /GBR 1 مجدد/.test(t) && !RAW.test(t), tag + ': the «۱» form shows the new names', t.match(RAW) || t.slice(0, 600)); await shot(p, 'names-xlform-' + tag);
    ok(!p.PE.length, tag + ': no page errors', p.PE); await p.context().close(); }
  for (const w of [1366, 390]) { const p = await login('manager', w);
    await p.evaluate(async () => { showView('fin'); financeState.sec = 'set'; await renderFinancePanel() }); await W(1800);
    let t = await p.evaluate(() => document.querySelector('#viewFin').innerText); ok(/EXPLANT/.test(t) && !RAW.test(t), w + ': finance settings show the new names', t.match(RAW) || t.slice(0, 500)); await shot(p, 'names-settings-' + w);
    if (w === 1366) { const ids = names.map(x => x.id);
      const box = await p.evaluate(async id => { openFinanceSettingEditor('svc', id); return document.querySelector('#se_name').value }, names.find(x => x.name === 'EXT IMPLANT').id); ok(box === 'EXPLANT', 'the service editor shows EXPLANT', box);
      for (const id of ids) { await p.evaluate(async id => { openFinanceSettingEditor('svc', id); await saveFinanceSetting('svc', id) }, id); }
      await W(1000); const after = svcRows(); ok(JSON.stringify(after.map(x => [x.id, x.name, x.price])) === JSON.stringify(names.map(x => [x.id, x.name, x.price])), 'all ' + ids.length + ' services saved untouched: no name or price changed', after.filter((x, i) => J(x) !== J(names[i])));
      await p.evaluate(async id => { openFinanceSettingEditor('svc', id); document.querySelector('#se_name').value = 'EXPLANT'; await saveFinanceSetting('svc', id) }, names.find(x => x.name === 'سدیشن 1').id); await W(600);
      const other = await p.evaluate(async id => { openFinanceSettingEditor('svc', id); document.querySelector('#se_name').value = 'خدمت آزمایشی'; await saveFinanceSetting('svc', id); return 1 }, names.find(x => x.name === 'سدیشن 1').id); await W(1000);
      const now = svcRows().map(x => x.name); ok(other && now.includes('خدمت آزمایشی') && now.filter(n => n === 'EXPLANT').length === 0 && now.includes('EXT IMPLANT'), 'control: the editor does save a typed name, and refuses a name another service is shown with', now.filter(n => /EX|آزمایشی|سدیشن/.test(n)));
      const x = await p.evaluate(() => { const c = { k: 'name', t: 's' }, row = { name: 'EXT IMPLANT · کاشت مجدد' }; return [formatFinanceCellText(c, row), getFinanceCellExportValue(c, row)] }); ok(x[0] === 'EXPLANT (نصف تعرفه)' && x[1] === 'EXT IMPLANT · کاشت مجدد', 'a table shows the new name and its Excel file keeps the stored one', x); }
    ok(!p.PE.length, w + ': no page errors (manager)', p.PE); await p.context().close(); }
} catch (z) { ok(false, 'exception ' + (z && z.stack || z)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
