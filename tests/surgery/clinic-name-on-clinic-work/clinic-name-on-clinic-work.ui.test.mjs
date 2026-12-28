// clinic-name-on-clinic-work.ui.test.mjs (page + server): a work the invoice books to the clinic alone (pontic) names the clinic, not «جراح: …», on the surgery sheet, in its review, the report made
// at its end, the patient file and the PDF (owner, 2026-12-27); the implants still name the surgeon and the invoice line is the clinic's without a share. A session recorded before the
// clinic-only rule (no ses.cio) keeps its surgeon, in its correction too, as its invoice does. A long clinic name wraps. 1366 and 390 px (OUT=<dir>: pictures).
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const { markPlanWorks } = await import(new URL('../../harness/mark-plan-works.mjs', import.meta.url).href);
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const col = (id, c) => JSON.parse(h.sql(`select ${c} from plans where id='${id}'`)[0][c]), put = (id, c, v) => h.sql(`update plans set ${c}='${JSON.stringify(v).replace(/'/g, "''")}' where id='${id}'`);
const CL = 'کلینیک دندانپزشکی آزمون', LONG = 'کلینیک تخصصی دندانپزشکی و جراحی فک و صورت شهید آزمون شعبه‌ی مرکزی'; let s;
try {
  await h.must('manager', 'settings', { settings: { clinic: CL } }); await h.call('accountant', 'finCat', {}); await h.call('accountant', 'finSync', {});
  const nm = 'بیمار پونتیک', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); { const d = col(id, 'data'); d.s.imp.sel = ['UR3', 'UR6']; d.s.imp.jc = {}; d.s.ext.sel = []; d.s.pon = Object.assign({}, d.s.pon, { sel: ['UR4', 'UR5'] }); put(id, 'data', d) }
  await h.appt(id, nm, 'surg', h.today(), h.tasks(id).find(t => t.kind === 'book').id); await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 90000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id });
  const c = await br.newContext({ viewport: { width: 1366, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click('[data-lrole="surgery"]'); await p.fill('#lg_pw', A.PW.surgery); await p.click('#lgGo'); await W(3000); await p.evaluate(() => { document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()); pollQueue(true) }); await W(1500); await p.click(`[data-qopen="${id}"]`); await W(2300); await markPlanWorks(p);
  const cards = () => p.evaluate(() => { surgeryDay.openSecs = new Set(['imp', 'pon']); renderSurg(); const T = id => (document.querySelector(`#surgSecs [data-sec="${id}"] h2 .sgdoc`) || {}).textContent; return { pon: T('pon'), imp: T('imp') } });
  s = await cards(); ok(s.pon === CL && /^جراح: /.test(s.imp), 'the pontic card names the clinic, the implant card the surgeon', s);
  for (const [w, name] of [[1366, CL], [390, CL], [390, LONG]]) { await p.setViewportSize({ width: w, height: 850 }); await p.evaluate(n => { settings.clinic = n }, name); await cards(); await W(200); s = await p.evaluate(() => { const e = document.querySelector('#surgSecs [data-sec="pon"] .sgdoc'), C = e.closest('.card'), h2 = C.querySelector('h2'), t = h2.querySelector('.h2t').getBoundingClientRect(), r = e.getBoundingClientRect(), R = C.getBoundingClientRect(); C.scrollIntoView({ block: 'center' });
      return { r: [r.left, r.right, r.top, r.bottom], R: [R.left, R.right], cut: e.scrollWidth > e.clientWidth + 1 || r.left < R.left - 1 || r.right > R.right + 1, over: r.right > t.left + 1 && r.left < t.right - 1 && r.top < t.bottom - 1 && r.bottom > t.top + 1, sw: document.documentElement.scrollWidth, vw: innerWidth } });
    ok(!s.cut && !s.over && s.sw <= s.vw + 1, `${w} px, «${name.slice(0, 20)}…»: nothing cut or over the title`, s); if (process.env.OUT) await (await p.$('#surgSecs [data-sec="pon"]')).screenshot({ path: `${process.env.OUT}/clinic-card-${w}-${name.length}.png` }) }
  await p.setViewportSize({ width: 1366, height: 850 }); await p.evaluate(n => { settings.clinic = n }, CL); ok((await p.evaluate(() => { const x = settings.clinic; settings.clinic = ''; const r = clinicDisplayName(); settings.clinic = x; return r })).length > 3, 'without a name in the settings: the default clinic name');
  /* the review, then the report made at the end of the session */
  await p.evaluate(() => { ['UR3', 'UR6'].forEach(k => { surgeryDay.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'cover', hs: '', rs: 'new' } }); renderImps(); document.getElementById('sg_fin').checked = true; surgSave(document.getElementById('sgSave')) }); await W(500);
  s = await p.evaluate(() => [...document.querySelectorAll('#srBody .rvl li')].map(x => x.textContent)); const li = (L, t) => L.find(x => x.startsWith(t)) || ''; ok(li(s, 'پایه پونتیک').includes(`(${CL})`) && !/جراح/.test(li(s, 'پایه پونتیک')) && /جراح: /.test(li(s, 'پایه ایمپلنت')), 'the review', s);
  await p.click('#srOk'); await W(3500);
  const PDF = sg => { const rows = [], f = buildPdfTable; buildPdfTable = function (R, C) { if (C) rows.push(...R); return f.apply(this, arguments) }; try { surgBlocks(sg) } finally { buildPdfTable = f } const w = t => (rows.find(r => r[0] === t) || [])[2]; return { pon: w('پایه پونتیک'), imp: w('پایه ایمپلنت') } };
  const pdf = src => p.evaluate(new Function('src', `const PDF = ${PDF.toString()}; return PDF(src || finishedSurgery.sg)`), src); s = await pdf(null); ok(s.pon === CL && /علوی/.test(s.imp), 'the report right after the session', s);
  /* the file and its PDF, and the invoice they agree with */
  const x = col(id, 'surg').sessions[0]; ok(x.ci === 1 && x.cio === 1, 'the server marked the session', [x.ci, x.cio]); const lines = ses => p.evaluate(ses => listSurgerySessionTimelineLines(ses), ses);
  s = await lines(x); ok(li(s, 'پایه پونتیک').endsWith(CL) && /علوی/.test(li(s, 'پایه ایمپلنت')), 'the patient file', s); s = await pdf(col(id, 'surg')); ok(s.pon === CL && /علوی/.test(s.imp), 'the PDF', s);
  await p.evaluate(id => { document.getElementById('sgDone').hidden = true; openFile(id) }, id); await W(2500); s = await p.evaluate(() => [...document.querySelectorAll('#pfBody .tl-w li')].map(x => x.textContent)); ok(li(s, 'پایه پونتیک').includes(CL), 'on the file on screen', s);
  const inv = () => { const PN = Object.fromEntries(h.sql('select id, kind from fin_payee').map(r => [r.id, r.kind])); return h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines)).filter(l => /پوینتیک/.test(l.name || '')).map(l => ({ k: PN[l.payee], sp: l.sp || '', fee: Number(l.fee) || 0 })) };
  s = inv(); ok(s.length === 1 && s[0].k === 'clinic' && !s[0].sp && !s[0].fee, 'the invoice: the clinic’s, no share', s);
  /* a session from before the rule */
  { const g = col(id, 'surg'); delete g.sessions[0].cio; put(id, 'surg', g) } const old = col(id, 'surg').sessions[0]; s = await lines(old); ok(/علوی/.test(li(s, 'پایه پونتیک')), 'a session without the mark: its surgeon', s); s = await pdf(col(id, 'surg')); ok(/علوی/.test(s.pon), 'its PDF too', s);
  await p.evaluate(id => openSessionCorrection(id), id); await W(3000); s = await cards(); ok(/^جراح: /.test(s.pon), 'and its correction sheet', s);
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
