// no-plan-mismatch-warnings.ui.test.mjs (UI): td4 #7 — saving a surgery with more work than the plan, and finishing with a cost far above the plan, asks no question («کار بیشتر از طرح» / «هزینه‌ی جراحی با طرح فرق زیادی دارد» are gone); the difference still goes to the reception's «تسویه اختلاف» queue. Run: WORKER=<bundle> node no-plan-mismatch-warnings.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const pre = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(h.sql(`select total from plans where id='${id}'`)[0].total), by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const asked = p => p.evaluate(() => { const q = document.getElementById('uxAskSh'); return q && !q.hidden ? q.innerText.replace(/\s+/g, ' ').slice(0, 200) : '' });
let s;
try {
  const nm = 'بیمار بیشتر از طرح', id = await pre(nm); const planned = Number(h.sql(`select total from plans where id='${id}'`)[0].total);
  const p = await login('surgery'); await p.evaluate(nm => { openRoleTile('surg'); openSurg(queueItems.find(q => q.name === nm)) }, nm); await W(1800);
  /* three implants more than the plan and four extractions not in it, finished today */
  s = await p.evaluate(() => { const st = surgeryDay.s.imp, add = k => { if (Array.isArray(st.sel)) { if (!st.sel.includes(k)) st.sel.push(k) } else { st.sel = st.sel || {}; st.sel[k] = 1 } };
    ['UR5', 'UL5', 'LL5'].forEach(add); listSessionFixtures().forEach(({ k }) => { surgeryDay.imp[k] = Object.assign({ b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'heal', hs: '', rs: 'new' }, surgeryDay.imp[k] || {}) });
    surgeryDay.openSecs.add('ext'); const e = surgeryDay.s.ext; ['UR8', 'UL8', 'LR8', 'LL8'].forEach(k => { if (Array.isArray(e.sel)) e.sel.push(k); else { e.sel = e.sel || {}; e.sel[k] = true } }); renderSurg(); $('sg_fin').checked = true;
    return { n: listSessionFixtures().length } });
  await p.evaluate(() => { const b = document.getElementById('sgSave'); b.scrollIntoView(); b.click() }); await W(1200);
  s = { ask: await asked(p), rev: await p.evaluate(() => !document.getElementById('sgRev').hidden), msg: await p.evaluate(() => $('sgMsg').textContent) };
  ok(!s.ask && s.rev && !/کار بیشتر از طرح/.test(s.ask), 'more work than the plan: no question, straight to the review', s);
  await p.click('#srOk'); await W(1500); const ask2 = await asked(p); await W(3500);
  ok(!/فرق زیادی/.test(ask2) && !ask2, 'finishing far above the plan: no «هزینه‌ی جراحی با طرح فرق زیادی دارد» question', ask2);
  const row = h.sql(`select surg, settle from plans where id='${id}'`)[0], sg = JSON.parse(row.surg || '{}');
  ok(sg.finished && (sg.sessions || []).length === 1 && Number(sg.actual) > planned + 0.3 * planned, 'saved and finished; the recorded cost is far above the plan', { actual: sg.actual, planned, fin: sg.finished });
  ok(row.settle === 'pending' && Number(sg.diff) === Number(sg.actual) - Number(sg.planned), 'the difference waits for «تسویه اختلاف» (unchanged)', { settle: row.settle, diff: sg.diff });
  const qs = await h.must('staff', 'queue', { ver: '', qh: '' }); ok((qs.settle || []).some(x => x.id === id), 'reception has the patient in «تسویه‌ی اختلاف جراحی»', (qs.settle || []).length);
  /* the draft of the session (and its side drafts, e.g. the suture kind) is gone after saving */
  s = await p.evaluate(id => Object.keys(localStorage).filter(k => k.endsWith(':' + id) && /^implantSurg/.test(k)), id); ok(!s.length, 'the device drafts of the saved session are dropped', s);
  await p.context().close();
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
