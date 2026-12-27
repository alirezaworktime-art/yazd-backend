// old-page-healing-refused.ui.test.mjs (UI + server): td4 #4 review — a plan with «هزینه هیلینگ» not ticked ('0') and the 5% cash discount: a session sent by an
// older page with 3 healings (the page took the cash discount off them too, which the server cannot undo exactly) is refused with «صفحه را تازه کنید و دوباره ثبت کنید»:
// nothing is recorded (sessions, amount, invoice, stock unchanged) and the device keeps the session's draft; after a refresh the page counts the healing itself (the surgery day decides, owner 2026-12-26) and it saves.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const getData = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
const setData = (id, f) => { const d = getData(id); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const HP = 1000000, BASES = ['UR3', 'UR1', 'UL1', 'UL3'], HT = { UR3: 'heal', UR1: 'chl', UL1: 'heal', UL3: 'cover' };
const ovd = d => { d.pay.unc = ''; d.s.imp.sel = []; d.s.ovd = Object.assign({}, d.s.ovd, { sel: ['0:4'] }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); };
const sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}');
const lines = id => { const L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) L.push({ n: l.name, q: Number(l.qty), price: Number(l.price), amt: Number(l.amt) }); return L };
const bal = async id => (await h.must('consultant', 'get', { id })).bal || {};
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: A.uuid() });
/* a confirmed overdenture plan; mark: '1' / '0' / null (no mark: saved before td4). The stored total is what the consultant's page computes for that plan (planTotal). */
const mk = async (nm, mark, pc) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); setData(id, d => { ovd(d); if (mark) d.s.imp.ip.hlc = mark; d.pay.cs = '100'; d.pay.cp = '100'; });
  const t = await pc.evaluate(async id => { const j = await api('get', { id }); return planTotal(fromDoc(id, j.data)) }, id); h.sql(`update plans set total=${t} where id='${id}'`);
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); await pay(id, T(id)); await h.must('staff', 'toSurgery', { id }); return id };
const surgState = id => ({ sg: h.sql(`select surg from plans where id='${id}'`)[0].surg || '', inv: Number(h.sql(`select count(*) n from fin_inv where plan='${id}'`)[0].n), mv: Number(h.sql(`select count(*) n from inv_moves where ref='${id}'`)[0].n) });
const openDay = async (ps, id) => { await ps.evaluate(() => pollQueue(true)); await W(1500); await ps.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), id); await W(2500); };
let s;
try {
  const pc = await login('consultant'); const nm = 'بیمار صفحه‌ی قدیمی', id = await mk(nm, '0', pc); await pc.context().close();
  await h.must('accountant', 'finSync', {}); const st0 = surgState(id);
  const ps = await login('surgery'); await openDay(ps, id);
  s = await ps.evaluate(([B, HT]) => { const x = surgeryDay.s.ovd; B.forEach(k => { x.sel[k] = true; surgeryDay.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: HT[k], hs: '', rs: 'new' } }); x.sel['0:4'] = true; if (surgeryDay.hlOn == null && !wasRecordedWithoutHealing()) surgeryDay.hlOn = true; /* the staff put the tick on: it is off from the start (owner, 2026-12-27) */ renderImps(); surgeryDay.dirty = true; saveSurgeryDraft();
    return { disc: discOn(surgeryDay.rec), draft: !!localStorage.getItem(getSurgeryDraftKey(surgeryDay.id)) } }, [BASES, HT]);
  ok(s.disc && s.draft, 'the plan has the cash discount; the device keeps the draft', s);
  /* an older page: the request carries the 3 healings (and their amount) */
  const older = async r => { const b = JSON.parse(r.request().postData() || '{}'); if (b.action !== 'surgSave') return r.fallback(); for (const k of ['rc', 'cnt', 'exact']) delete b[k]; delete b.session.hlr; delete b.session.hlm; Object.assign(b.session, { hl: 3, hlk: ['UR3', 'UR1', 'UL1'] }); b.actual = Number(b.actual) - 1000000; return r.continue({ postData: JSON.stringify(b) }) };
  await ps.route('**/*', older);
  await ps.click('#sgSave'); await W(900); await ps.click('#srOk'); await W(1200); /* the «cost far from the plan» question (the session has no other work): yes */ await ps.evaluate(() => { const b = document.getElementById('uxAskOk'); if (b && b.offsetParent) b.click() }); await ps.waitForFunction(() => !/در حال ثبت/.test(($('srMsg') || {}).textContent || ''), null, { timeout: 60000 }).catch(() => { }); await W(500);
  s = await ps.evaluate(() => ({ msg: (($('sgMsg') || {}).textContent || '') + ' ' + (($('srMsg') || {}).textContent || ''), draft: !!localStorage.getItem(getSurgeryDraftKey(surgeryDay.id)), view: !$('viewSurg').hidden }));
  ok(/صفحه را تازه کنید و دوباره ثبت کنید/.test(s.msg) && s.view, 'refused with «صفحه را تازه کنید و دوباره ثبت کنید»', s);
  ok(s.draft, 'the session is not lost: the device draft is still there', s);
  await h.must('accountant', 'finSync', {}); const st1 = surgState(id);
  ok(st1.sg === st0.sg && st1.inv === st0.inv && st1.mv === st0.mv, 'nothing recorded: surgery, invoices and stock unchanged', { st0: { inv: st0.inv, mv: st0.mv, sg: st0.sg.slice(0, 80) }, st1: { inv: st1.inv, mv: st1.mv, sg: st1.sg.slice(0, 80) } });
  /* refresh: the new page takes the draft back and counts the healing itself */
  await ps.unroute('**/*', older); await ps.reload(); await W(2500); await openDay(ps, id);
  s = await ps.evaluate(() => ({ imp: Object.keys(surgeryDay.imp).length, hl: surgeryHealingSessionFields() }));
  ok(s.imp === 4 && s.hl.hl === 4 && s.hl.hlr === 1, 'after the refresh the draft is back (4 bases) and the page counts its 4 healings', s);
  await ps.click('#sgSave'); await W(900); await ps.click('#srOk'); await W(1200); /* the «cost far from the plan» question (the session has no other work): yes */ await ps.evaluate(() => { const b = document.getElementById('uxAskOk'); if (b && b.offsetParent) b.click() }); await ps.waitForFunction(() => !/در حال ثبت/.test(($('srMsg') || {}).textContent || ''), null, { timeout: 60000 }).catch(() => { }); await W(1500);
  const g = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}'), ses = (g.sessions || [])[0] || {};
  ok(g.sessions && g.sessions.length === 1 && ses.hl === 4 && ses.hlm === 'd' && Number.isInteger(g.actual), 'saved after the refresh: one session, 4 healings, an integer amount', { n: (g.sessions || []).length, hl: ses.hl, actual: g.actual });
  await h.must('accountant', 'finSync', {}); ok(h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).some(v => JSON.parse(v.lines).some(l => l.name === 'هیلینگ امانی' && Number(l.qty) === 4 && Number(l.price) === HP)), 'invoice «هیلینگ امانی» × 4');
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
