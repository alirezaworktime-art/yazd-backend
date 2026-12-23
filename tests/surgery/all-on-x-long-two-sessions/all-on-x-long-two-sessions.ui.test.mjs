// all-on-x-long-two-sessions.ui.test.mjs (UI + server): the two prices of All on X «لانگ» are typed for the whole treatment — two jaws done in two
// sessions cost the plan's price once, not twice, and the second session opens as «لانگ» too.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}'), LT = 100000000, LQ = 60000000, ALL = LT + LQ;
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${ALL} where id='${id}'`) };
try {
  const nm = 'بیمار آل آن ایکس لانگ', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  setData(id, d => { Object.keys(d.s).forEach(k => { const x = d.s[k]; if (x && x.sel) x.sel = []; if (x && x.isel) x.isel = []; if (x && x.jc) x.jc = {}; if (x && x.text) x.text = '' }); d.s.aox = Object.assign({}, d.s.aox, { sel: ['0:4', '1:4'], isel: ['t:long'], ip: Object.assign({}, d.s.aox.ip, { lt: String(LT), lq: String(LQ), cb: '18000000' }), price: '19000000' }); d.pay = Object.assign({}, d.pay, { unc: '', gd: '', disc: '', sgda: '', sgdj: '' }) });
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: ALL, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id });
  const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="surgery"]'); await p.fill('#lg_pw', A.PW.surgery); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  const openS = async () => { await p.evaluate(() => { show('queue'); pollQ(true) }); await W(1500); await p.evaluate(i => document.querySelector(`[data-qopen="${i}"]`).click(), id); await W(2000) };
  const jaw = (g, teeth) => p.evaluate(([g, teeth]) => { const s = SURG.s.aox; ['0:4', '1:4'].forEach(k => { if (k !== g) delete s.sel[k] }); s.sel[g] = true; teeth.forEach(z => { s.sel[z] = true; SURG.imp[z] = { b: 'JD', sys: '', g: 'it', d: '4.3', l: '10', ht: 'heal', hs: '', rs: 'new' } }); SURG.need = {}; SURG.dirty = true; renderSurg() }, [g, teeth]);
  const save = async fin => { await p.evaluate(f => { $('sg_by').value = 'دکتر نمونه'; $('sg_fin').checked = f }, fin); await p.evaluate(() => $('sgSave').click()); await W(700);
    const v = await p.evaluate(() => ({ open: !$('sgRev').hidden, msg: $('sgMsg').textContent, act: SGP && surgActual(SURG.rec, SGP.all), pr: surgActual.pr, plan: planTotal(SURG.rec), diff: SGP && rcmSessCost(SURG.rec, SGP.all).aox, two: SGP && SGP.all.map(x => Object.keys(secFrom(x.s).aox.isel).join()) })); await p.evaluate(() => $('srOk').click()); await W(2800); return v };
  await openS(); let long = await p.evaluate(() => !!SURG.s.aox.isel['t:long']); ok(long, 'session 1 opens as «لانگ»', long); await jaw('0:4', ['UR4', 'UR2', 'UL2', 'UL4']); let v = await save(false);
  ok(v.open && v.plan === ALL && v.act === ALL && v.pr === LQ, 'session 1 (upper jaw): the typed total', v); ok(sg(id).actual === ALL, 'recorded', sg(id).actual);
  await h.must('staff', 'toSurgery', { id }); await openS(); v = await p.evaluate(() => ({ long: !!SURG.s.aox.isel['t:long'], sel: Object.keys(SURG.s.aox.sel).filter(k => SURG.s.aox.sel[k]) })); ok(v.long && v.sel.join() === '1:4', 'session 2 opens with the lower jaw, still «لانگ»', v);
  await jaw('1:4', ['LR4', 'LR2', 'LL2', 'LL4']); v = await save(true); ok(v.open && v.act === ALL && v.pr === LQ && v.two.join('|') === 't:long|t:long', 'both sessions together: the typed total once', v); ok(!v.diff, 'reception sees no difference for All on X', v.diff);
  const g = sg(id); ok(g.sessions.length === 2 && g.finished && g.actual === ALL && !g.diff, 'recorded: the patient owes no difference', { a: g.actual, d: g.diff, p: g.planned }); 
  /* a correction of either session does not move the amount */
  for (const n of [1, 2]) { v = await p.evaluate(n => { const r = SD ? SD.rec : null, L = SD.sg.sessions; return surgActual(r, L.map((x, i) => i === n - 1 ? Object.assign({}, x, { by: 'د' }) : x)) }, n); ok(v === ALL, 'priced again with session ' + n + ' replaced: the same', v) }
  await p.evaluate(() => document.querySelectorAll('.sheet').forEach(x => { x.hidden = true })); await p.evaluate(i => { show('queue'); return editSameDaySession(i, 2) }, id); await W(2000); long = await p.evaluate(() => !!SURG.s.aox.isel['t:long']); v = await save(true); const e = sg(id);
  ok(long && v.act === ALL && e.sessions.length === 2 && e.actual === ALL && !e.diff, 'same-day edit of session 2 saved: the same amount', { long, a: e.actual, d: e.diff, act: v.act });
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
