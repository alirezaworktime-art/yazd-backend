// stopped-prosthesis-decision.ui.test.mjs (browser; owner, 2026-12-24): the prosthesis stopped by a failed implant while another tooth was implanted — reception and the manager see
// «منتظر تصمیم پزشک پروتز», the doctor finds the patient in his day list and records the decision with its reason in the file. 1366 and 390 px.
// Run: WORKER=<bundle> node stopped-prosthesis-decision.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [], M = 1e6;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), OLD = A.REC.queueAdd[0].req.id;
const login = async (role, w) => { const c = await br.newContext({ viewport: { width: w, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
/* every visible field and note stays inside the window and the sheet */
const inside = (p, sel) => p.evaluate(sel => { const b = document.querySelector(sel); return !!b && [b, ...b.querySelectorAll('*')].every(e => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= -1 && r.right <= innerWidth + 1) }) && document.documentElement.scrollWidth <= innerWidth + 1 }, sel);
const shot = (p, s, n) => process.env.OUT ? p.locator(s).first().screenshot({ path: process.env.OUT + '/' + n + '.png' }) : null;
const P = id => JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || 'null');
const save = async (id, name, keys, ht) => { const q = JSON.parse(JSON.stringify(A.REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; const m = Object.values(q.session.imp)[0];
  q.session.imp = Object.fromEntries(keys.map(k => [k, Object.assign({}, m, { rs: 'new', ht: ht || 'cover' })])); q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = A.uuid(); q.finish = true; await h.must('surgery', 'surgSave', q) };
const again = async (id, name, keys, ht) => { h.travel(1); await h.must('consultant', 'toSurgery', { id }); await save(id, name, keys, ht) };
const stopped = async (name, removed = 1) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 900000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); await save(id, name, ['UR4', 'UR6']);
  await h.must('surgery', 'prosAct', { id, op: 'fail', teeth: ['UR4'], removed, months: 3, note: 'لق شد', by: 'دکتر آزمون' }); return id };
/* the shared password of the doctors: the sheet asks who decided */
const name = async d => { await d.fill('#f7cDocOther', 'دکتر آزمون'); await d.click('#f7cDocGo'); await W(2500) };
const txt = (p, s) => p.evaluate(s => [...document.querySelectorAll(s)].map(e => e.textContent).join(' | ').replace(/\s+/g, ' '), s);
try {
  for (const w of [1366, 390]) { const N = 'بیمار تصمیم ' + w, id = await stopped(N); await again(id, N, ['LL5']);
    for (const role of ['staff', 'manager']) { const p = await login(role, w); await p.evaluate(() => loadPros()); await W(1500); let s = await p.evaluate(id => (prosthesisBoardState.items.find(x => x.id === id) || {}).fdec ? document.getElementById('prBoard').textContent + document.getElementById('prList').textContent : '', id); ok(/منتظر تصمیم پزشک پروتز/.test(s), w + ' ' + role + ': the prosthesis board says it waits', s.slice(0, 200));
      await p.evaluate(id => openFile(id, '', 'pros'), id); await W(2500); await p.evaluate(() => { const t = [...document.querySelectorAll('#pfSheet button')].find(b => b.textContent.trim().startsWith('پروتز')); if (t) t.click() }); await W(900); s = await txt(p, '#pfSheet .p2side'); ok(/منتظر تصمیم پزشک پروتز.*بعد از توقف کاشته شد/.test(s), w + ' ' + role + ': the file too', s);
      if (role === 'staff') { s = await p.evaluate(() => { const R = []; addOverdueFollowUpItems(R, getTehranDayIso()); return R.map(x => x.name + ': ' + x.why).join(' | ') }); ok(s.includes(N) && /منتظر تصمیم پزشک پروتز/.test(s), w + ' reception: in the work list', s) } else ok(!(await p.locator('[data-p2f="fdec"]').count()), w + ' the manager only sees it');
      await p.context().close(); }
    const d = await login('surgery', w); await d.evaluate(() => { document.getElementById('viewPday').hidden = false; return loadPday() }); await W(1500); let s = await txt(d, '#prosDecL'); ok(s.includes(N) && /شکست دندان/.test(s), w + ' the doctor: in his day list', s); ok(await inside(d, '#prosDecL'), w + ' the list fits'); await shot(d, '#prosDecL', 'declist-' + w);
    await d.click(`#prosDecL [data-file="${id}"]`); await W(2500); ok(await d.locator('[data-p2f="fdec"]').count() === 1, w + ' the button opens the prosthesis part of the file'); await d.click('[data-p2f="fdec"]'); await W(400);
    await d.click('[data-p2go="fdec"]'); await W(200); s = await txt(d, '#p2Msg'); ok(/تصمیم را انتخاب کنید/.test(s), w + ' a choice is needed', s); await d.click('[data-p2rk="stay"]'); await d.click('[data-p2go="fdec"]'); await W(200); s = await txt(d, '#p2Msg'); ok(/دلیل تصمیم/.test(s), w + ' and the reason', s);
    await d.fill('#p2_note', 'لثه آماده نیست'); s = await txt(d, '#p2Msg'); ok(!s.trim(), w + ' the reason typed: the error is gone', s); await shot(d, '.p2form', 'decform-' + w); ok(await inside(d, '.p2form'), w + ' the form fits'); await d.click('[data-p2go="fdec"]'); await W(500); await name(d); ok(P(id).fail.dec.by === 'دکتر آزمون', w + ' recorded with the doctor name', P(id).fail.dec); s = await txt(d, '#pfSheet .p2side'); ok(/تصمیم پزشک: متوقف تا کاشت دوباره.*لثه آماده نیست/.test(s) && P(id).fail.dec.k === 'stay', w + ' stay: shown with its reason', s); await shot(d, '#pfSheet', 'decstay-' + w);
    await d.click('[data-p2f="fdec"]'); await W(400); await d.fill('#p2_note', 'با بقیه کافی است'); await d.click('[data-p2go="fdec"]'); await W(500); await name(d); ok(P(id).stage === 'heal' && !P(id).fail, w + ' go later: the prosthesis goes on', P(id).stage); await d.context().close(); }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
