// session-drafts-and-corrections.ui.test.mjs (UI + server): a late answer of one patient's session never touches the sheet or draft of another patient;
// a correction of a recorded session leaves the unsaved draft of the new session alone and keeps the session's suture kind and uncovery month.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const mk = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const S = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}').sessions || [];
const due = id => h.sql(`select due from tasks where plan='${id}' and kind='uncover' and done=0`).map(x => x.due).join();
const openS = async (p, id) => { await p.evaluate(() => { showView('queue'); pollQueue(true) }); await W(1500); await p.evaluate(i => document.querySelector(`[data-qopen="${i}"]`).click(), id); await W(2000) };
/* only these implants on the sheet */
const put = (p, teeth, ht = 'cover') => p.evaluate(([teeth, ht]) => { PLAN_SECTIONS.forEach(x => { const s = surgeryDay.s[x.id]; if (s.sel) s.sel = {}; if (s.jc) s.jc = {}; if (s.isel) s.isel = {} }); surgeryDay.imp = {}; surgeryDay.need = {};
  teeth.forEach(k => { surgeryDay.s.imp.sel[k] = true; surgeryDay.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht, hs: '', rs: 'new' } }); $('sg_by').value = 'دکتر نمونه'; $('sg_fin').checked = false; surgeryDay.dirty = true; renderSurg() }, [teeth, ht]);
const click = (p, sel) => p.evaluate(s => document.querySelector(s).click(), sel);
/* the bar's «کارتابل»: leaves the sheet without a question, the draft stays */
const leave = p => p.evaluate(() => { const b = document.querySelector('[data-m57q]'); if (b && b.offsetParent) b.click(); else showView('queue') });
const review = async p => { await click(p, '#sgSave'); await W(700); return p.evaluate(() => ({ open: !$('sgRev').hidden, msg: $('sgMsg').textContent, txt: $('srBody').innerText })) };
const save = async p => { const v = await review(p); if (!v.open) ok(false, 'the review opens', v); await click(p, '#srOk'); await W(2800); return v };
const st = p => p.evaluate(() => ({ id: surgeryDay && surgeryDay.id, vis: !$('viewSurg').hidden, teeth: surgeryDay ? Object.keys(surgeryDay.imp).sort().join() : '', sut: surgeryDay && surgeryDay.sut, unc: surgeryDay && surgeryDay.unc, press: (document.querySelector('[data-unc][aria-pressed="true"]') || { dataset: {} }).dataset.unc, oth: surgeryDay ? (surgeryDay.oth || []).map(o => o.t + ':' + o.amt + ':' + ((o.x || {}).n || '')).join() : '', dirty: surgeryDay && surgeryDay.dirty, edit: !!(surgerySessionCorrection.edit || sameDaySessions.edit) }));
const keys = (p, id) => p.evaluate(i => Object.keys(localStorage).filter(k => /^implantSurg/.test(k) && k.includes(i)), id);
const pick = async (p, id, n) => { await p.evaluate(i => openFile(i, 'x'), id); await W(1800); await p.click('#pfActs [data-m43bfix]'); await W(1500);
  if (n) { await p.evaluate(n => { const s = [...document.querySelectorAll('.sheet:not([hidden]) select')].pop(); s.value = String(n); s.dispatchEvent(new Event('change', { bubbles: true })) }, n); await p.evaluate(() => [...document.querySelectorAll('.sheet:not([hidden]) button')].find(b => /باز کردن برگه/.test(b.textContent)).click()); await W(1800) } };
/* the next answers of this patient's action are held back, then sent / refused / lost */
const hold = async (p, id, act, ms, end) => { let n = 0; const f = async route => { const b = route.request().postData() || ''; if (route.request().method() === 'POST' && b.includes('"' + act + '"') && b.includes(id)) { n++; await W(ms); try { if (end === 'lost') return await route.abort(); if (end) return await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: end }) }); return await route.continue() } catch (e) { return } } return route.continue() };
  await p.route('**/*', f); return async () => { await p.unroute('**/*', f); return n } };
try {
  const p = await login('surgery');
  // ---- 8.3: a slow save of A while B is being filled
  const a1 = await mk('بیمار کند یک'), a2 = await mk('بیمار کند دو'), a3 = await mk('بیمار کند سه'), b = await mk('بیمار بعدی');
  const slow = async (id, ms, end) => { await openS(p, id); await put(p, ['LL4']); await review(p); const off = await hold(p, id, 'surgSave', ms, end); await click(p, '#srOk'); await W(300); await click(p, '#srBack'); await leave(p); await W(500); await openS(p, b); await put(p, ['UL4', 'UL5']); await p.evaluate(() => saveSurgeryDraft()); return off };
  let off = await slow(a1, 7000), v; await W(6500); await off(); v = await st(p);
  ok(S(a1).length === 1, 'the slow session of A is recorded', S(a1).length);
  ok(v.id === b && v.vis && v.teeth === 'UL4,UL5' && v.dirty, 'late answer: the sheet of B stays open with its work', v);
  ok((await keys(p, b)).includes('implantSurgDraft:' + b), 'late answer: the draft of B stays on the device', await keys(p, b));
  ok(!(await keys(p, a1)).length, 'late answer: the draft of A is gone', await keys(p, a1));
  off = await slow(a2, 6000, 'این جلسه پذیرفته نشد'); await W(5500); await off(); v = await st(p); const t = await p.evaluate(() => $('toast').textContent);
  ok(v.id === b && v.vis && v.teeth === 'UL4,UL5' && (await keys(p, a2)).length > 0 && S(a2).length === 0, 'late refusal: B stays, the draft of A is kept', [v, await keys(p, a2)]);
  ok(/بیمار کند دو/.test(t) && /پذیرفته نشد/.test(t), 'late refusal: said with the name of A', t);
  /* the same refusal with no other patient open: still on the sheet with the review closed, then from the cartable */
  for (const go of ['sheet', 'cartable']) { await openS(p, a2); await review(p); off = await hold(p, a2, 'surgSave', 2000, 'این جلسه پذیرفته نشد'); await click(p, '#srOk'); await W(300); await click(p, '#srBack'); if (go === 'cartable') await leave(p); await p.evaluate(() => { $('toast').textContent = '' }); await W(2600); await off();
    const x = await p.evaluate(() => ({ t: $('toast').textContent, hid: $('toast').hidden, vis: !$('viewSurg').hidden })); ok(/بیمار کند دو/.test(x.t) && /پذیرفته نشد/.test(x.t) && !x.hid && x.vis === (go === 'sheet') && (await keys(p, a2)).length > 0, 'late refusal is said on the ' + go + ' too, the draft stays', x) }
  off = await slow(a3, 1800, 'lost'); await W(12000); await off(); v = await st(p);
  ok(await p.evaluate(i => offlineSurgerySessions.some(o => o.id === i && o.name), a3) && !(await keys(p, a3)).length, 'no connection: the session of A waits on the device, its draft is gone', await keys(p, a3));
  ok(v.id === b && v.vis && v.teeth === 'UL4,UL5' && v.dirty && (await keys(p, b)).includes('implantSurgDraft:' + b), 'no connection: B stays with its work', v);
  await W(1000); await p.evaluate(() => sendOfflineSurgerySessions(true)); await W(2500); ok(S(a3).length === 1, 'the waiting session is sent afterwards', S(a3).length);
  // ---- 8.6 + 8.5: month and suture kind — draft, then the same-day edit
  const c = await mk('بیمار ماه آنکاوری'); await openS(p, c); await put(p, ['LL4', 'LL5']); v = await st(p); ok(v.unc === 4, 'Korean with cover starts at 4', v);
  await click(p, '[data-unc="7"]'); await leave(p); await W(600); await openS(p, c); v = await st(p); ok(v.unc === 7 && v.press === '7' && v.teeth === 'LL4,LL5', 'the restored draft keeps the chosen month 7', v);
  await click(p, '[data-unc="6"]'); await click(p, '[data-m45sut="non"]'); v = await save(p); ok(/شش ماه بعد: آنکاوری/.test(v.txt), 'the review names the chosen month', v.txt);
  let s0 = S(c)[0], d0 = due(c); ok(s0.unc === 6 && s0.sut === 'non' && !!d0, 'recorded: month 6, suture «غیرجذبی»', [s0.unc, s0.sut, d0]);
  const edit = async (id, n) => { await p.evaluate(() => showView('queue')); await W(300); await p.evaluate(([i, n]) => editSameDaySession(i, n), [id, n]); await W(2000) };
  await edit(c, 1); v = await st(p); ok(v.edit && v.unc === 6 && v.press === '6' && v.sut === 'non', 'same-day edit opens with month 6 and its suture kind', v); await save(p);
  ok(S(c)[0].unc === 6 && due(c) === d0 && S(c)[0].sut === 'non', 'saved unchanged: month, uncovery date and suture kind stay', [S(c)[0].unc, due(c), d0, S(c)[0].sut]);
  await pick(p, c); v = await st(p); ok(v.edit && v.unc === 6 && v.sut === 'non', 'correction from the file opens with both', v); await save(p); ok(S(c)[0].sut === 'non' && S(c)[0].unc === 6 && S(c)[0].edited.role === 'surgery', 'corrected without a change: both stay', S(c)[0].sut);
  await edit(c, 1); await click(p, '[data-m45sut="abs"]'); await save(p); ok(S(c)[0].sut === 'abs', 'the edit can still change the suture kind', S(c)[0].sut);
  await edit(c, 1); await click(p, '[data-m45sut="abs"]'); await save(p); ok(S(c)[0].sut === undefined, 'and take it off', S(c)[0].sut);
  // ---- 8.4: the unsaved second session survives a correction of the first
  await h.must('staff', 'toSurgery', { id: c }); await openS(p, c); await put(p, ['UL4', 'UL5']); await click(p, '[data-m45sut="non"]'); await click(p, '[data-m31oth]'); await W(300); await p.fill('[data-m31on="0"]', 'پانسمان'); await p.fill('[data-m31oa="0"]', '300000'); await p.fill('[data-m46n="0"]', '2'); await W(300); const full = await st(p);
  ok(full.oth === 'پانسمان:300000:2' && full.sut === 'non', 'the second session is being filled', full); await leave(p); await W(600);
  const back = async tag => { await openS(p, c); v = await st(p); ok(!v.edit && v.teeth === 'UL4,UL5' && v.sut === 'non' && v.oth === full.oth, tag, v); await leave(p); await W(600) };
  await pick(p, c); v = await st(p); ok(v.edit && v.teeth === 'LL4,LL5' && !v.sut && !v.oth, 'the correction shows session 1 only', v); await save(p); ok(S(c).length === 1, 'session 1 corrected', S(c).length); await p.evaluate(() => { $('pfSheet').hidden = true }); await back('after a correction the unsaved second session is still there');
  await pick(p, c); await leave(p); await W(600); await back('after a correction left unsaved too');
  await edit(c, 1); v = await st(p); ok(v.edit && v.teeth === 'LL4,LL5' && !v.oth, 'the same-day edit shows session 1 only', v); await save(p); /* refused: the patient was sent to surgery again */ ok(await p.evaluate(() => !$('sgRev').hidden && $('srMsg').classList.contains('err')) && !S(c)[0].oth, 'a refused edit stays on screen with its message'); await click(p, '#srBack'); await leave(p); await W(600); await back('after the same-day edit too');
  /* another patient opened from the bar in the middle of a correction: the correction is over, the next sheet is a normal one */
  await pick(p, c); await p.evaluate(i => openConsultantPatientTab(i), b); await W(1800); v = await st(p); ok(v.id === b && !v.edit && v.teeth === 'UL4,UL5' && await p.evaluate(() => !$('m43bBan') && !$('sg_fin').disabled), 'opening another patient ends the correction', v);
  await back('and the second session is still there'); ok(!(await keys(p, c)).some(k => /:fix/.test(k)), 'nothing of the corrections is left on the device', await keys(p, c));
  /* a slow correction: the answer comes while B is on screen */
  await pick(p, c); await review(p); off = await hold(p, c, 'surgFix', 6000); await click(p, '#srOk'); await W(300); await click(p, '#srBack'); await leave(p); await W(400); await openS(p, b); await W(4500); await off(); v = await st(p);
  ok(v.id === b && v.vis && v.teeth === 'UL4,UL5' && await p.evaluate(() => $('pfSheet').hidden), 'late answer of a correction: the sheet of B stays', v); await back('and the draft of the second session too');
  await openS(p, c); await save(p); ok(S(c).length === 2 && S(c)[1].sut === 'non' && Object.keys(S(c)[1].imp).sort().join() === 'UL4,UL5' && S(c)[1].oth[0].t === 'پانسمان', 'the second session is recorded with all of it', S(c)[1]); ok(!(await keys(p, c)).length, 'no draft left', await keys(p, c));
  /* the late answer of a correction does not take the user off another page */
  const d = await mk('بیمار اصلاح کند'); await openS(p, d); await put(p, ['LL4']); await save(p); await pick(p, d); await review(p); off = await hold(p, d, 'surgFix', 4000); await click(p, '#srOk'); await W(300); await click(p, '#srBack'); await leave(p); await p.evaluate(i => openFile(i, 'x'), c); await W(5500); await off(); ok(await p.evaluate(i => !$('pfSheet').hidden && currentPatientFile.id === i, c), 'late answer of a correction: the open file of another patient stays'); await p.evaluate(() => { $('pfSheet').hidden = true });
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
