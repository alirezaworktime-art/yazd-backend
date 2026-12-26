// invoice-file-number.ui.test.mjs (browser): the file number given after the automatic invoice is on the invoice list, today's forms, the printed invoice, the Excel sheets, the
// doctors' shares, the implants and the manager's doctors report; a file without a number shows «—». The invoice form shows the number and saving it untouched changes nothing.
// 390 and 1366 px. Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/invoice-file-number/invoice-file-number.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), OUT = process.env.OUT;
const login = async (role, w) => { const c = await br.newContext({ viewport: { width: w, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const surgery = async (name, nid) => { const a = await h.add(name, { nid, phone: '0913' + nid.slice(0, 7) }); await h.plan(a, name); await h.confirm(a, name, 'book'); await h.appt(a, name, 'surg', h.today(), h.tasks(a).find(t => t.kind === 'book').id); await h.must('staff', 'q9Allow', { id: a, reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id: a }); await h.surg(a, name, false); return a };
const N1 = 'بیمار شماره‌دار', N2 = 'بیمار بی‌شماره', NUM = '۷۰۰۱۵';
/* the number cells of the two patients on a drawn table; its Excel gets the bare number */
const cells = (p, id) => p.evaluate(([id, N1, N2]) => { const t = document.querySelector(`[data-ft="${id}"]`); if (!t) return null; const i = [...t.querySelectorAll('thead th')].findIndex(x => x.textContent === 'شماره پرونده'), of = n => [...new Set([...t.querySelectorAll('tbody tr')].filter(r => r.textContent.includes(n)).map(r => (r.children[i] || {}).textContent))].join('|');
  const x = buildFinanceTableExcelSheet(id), j = x.head.indexOf('شماره پرونده'), r = x.rows.find(r => r.some(c => String(c).includes(N1))); return { a: of(N1), b: of(N2), xl: r && r[j], print: buildFinanceTablesPrintHtml([id]).includes('۷۰۰۱۵'), v: document.documentElement.scrollWidth - document.documentElement.clientWidth } }, [id, N1, N2]);
const good = s => s && s.a === NUM && s.b === '—' && s.xl === '70015' && s.print && s.v <= 1;
try {
  const a = await surgery(N1, '4430000000'); await surgery(N2, '4430000018'); await h.must('staff', 'fxFile', { op: 'set', id: a, file: '70015', by: 'منشی' });
  const stored = () => JSON.stringify(h.sql(`select id, no, day, plan, party, pname, nid, phone, pfile, total, discC, discD, parts, net, fees, note, st from fin_inv order by id`));
  for (const w of [390, 1366]) { const p = await login('accountant', w); await p.evaluate(() => showView('fin')).catch(() => { }); await W(1200);
    for (const [sec, id, name] of [['xform', 'xfT', "today's forms"], ['xs2', 'xs2T', 'the sheet of files'], ['xdocs', 'xdT', "the doctors' sheet"], ['xpats', 'xpT', "the patients' sheet"], ['xbank', 'xbT', 'the patients bank'], ['inv', 'fInv', 'the invoice list']]) {
      await p.evaluate(async s => { financeState.sec = s; await renderFinancePanel() }, sec); await W(400); const s = await cells(p, id); ok(good(s), `${w}: ${name}`, s); if (OUT) await p.screenshot({ path: `${OUT}/${id}-${w}.png` }) }
    /* the print and the form, opened from the list (the last section drawn) */
    let s = await p.evaluate(([N1, N2]) => [N1, N2].map(n => { const t = document.createElement('div'); t.innerHTML = buildInvoicePrintHtml(financeState.invItems.find(x => x.pname === n)); return (t.textContent.match(/پرونده: (\S+)/) || [])[1] }), [N1, N2]); ok(s[0].startsWith(NUM) && s[1].startsWith('—'), w + ': the printed invoice', s);
    const id = h.sql(`select id from fin_inv where plan='${a}'`)[0].id, before = stored(); await p.click(`[data-fied="${id}"]`); await W(1500); s = await p.evaluate(() => $('fi_pf').value); ok(s === '70015', w + ': the invoice form shows the number', s); if (OUT) await p.screenshot({ path: `${OUT}/form-${w}.png` });
    await p.evaluate(() => { window.printHTML = () => { } }); await p.click('#fiSave'); await W(2500); ok(await p.evaluate(() => $('fiSheet').hidden) && stored() === before, w + ': saved untouched: the invoice is as it was, without a number of its own', [before, stored()]);
    await p.context().close();
    const m = await login('manager', w); await m.evaluate(() => openRoleTile('dr')); await W(2200); await m.click('[data-drtab="det"]'); await W(500); s = await cells(m, 'drDetT'); ok(good(s), w + ": the manager's doctors report", s); if (OUT) await m.screenshot({ path: `${OUT}/drDetT-${w}.png` });
    await m.evaluate(() => openFinanceOverviewTile({})); await W(2500); await m.click('[data-m1sec="imp"]'); await W(500); s = await cells(m, 'm5imp'); ok(good(s), w + ': the implants used', s);
    await m.click('[data-m1sec="docs"]'); await W(500); await m.evaluate(n => { financeOverview.doc = financeOverview.d.docs.rows.find(r => r.pat === n).doc; renderFinanceOverview() }, N1); await W(400); s = await cells(m, 'm5det'); ok(good(s), w + ": the detail of a doctor's share", s); if (OUT) await m.screenshot({ path: `${OUT}/m5det-${w}.png` }); await m.context().close() }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
