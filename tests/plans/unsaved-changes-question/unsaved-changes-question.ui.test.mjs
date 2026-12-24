// unsaved-changes-question.ui.test.mjs (page + server): leaving or closing a file form with unsaved changes asks one question everywhere —
// «آیا تغییرات ذخیره شوند؟» بله / خیر / انصراف (owner, td4 #12). بله = the form's own save (with its checks; a failed save stays); خیر = leave, the file
// stays as last saved and the device draft is deleted; انصراف = stay. Forms: the consultant's plan form (top tile), the open-patients bar «×», the surgery
// day («بازگشت به کارتابل»: بله opens «ثبت جلسه»'s review and records nothing unseen), the reception window («بستن»). Screens 1280 / 390 in OUT.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const OUT = process.env.OUT || ''; const shot = async (p, n) => { if (OUT) await p.screenshot({ path: OUT + '/' + n + '.png' }).catch(() => { }) };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vw = 1280, vh = 900) => { const c = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200)));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const openPlan = async (p, id) => { await p.evaluate(() => pollQueue(true)); await W(2500); await p.evaluate(() => { showView('queue'); renderQueue() }); await W(400); await p.click(`[data-qopen="${id}"]`); await W(2200) };
const ask = p => p.evaluate(() => { const m = document.getElementById('m4Sh'); return m && !m.hidden ? { t: (m.querySelector('h3') || {}).textContent, b: [...m.querySelectorAll('[data-m4a]')].map(x => x.textContent.trim()), note: (m.querySelector('.note') || {}).textContent || '' } : null });
const three = a => !!a && a.t === 'آیا تغییرات ذخیره شوند؟' && a.b.join() === 'بله,خیر,انصراف';
const answer = async (p, k) => { await p.click(`#m4Sh [data-m4a="${k}"]`); await W(1500) };
const tile = p => p.evaluate(() => { const t = [...document.querySelectorAll('#tiles .htile[data-tile]')].find(x => x.offsetParent !== null && !x.matches('[data-tile="m1more"]')); if (t) t.click(); return !!t });
const data = id => h.sql(`select data from plans where id='${id}'`)[0].data || '';
try {
  // ---- plan form (consultant): a top tile
  { const nm = 'بیمار فرم طرح', id = await h.add(nm); await h.plan(id, nm); const p = await login('consultant'); await openPlan(p, id);
    const change = async t => { await p.evaluate(t => { planForm.h.city = t; markPlanChanged() }, t); await W(200) };
    await change('یادداشت یک'); ok(await tile(p), 'a top tile is there', ''); await W(600); let a = await ask(p);
    ok(three(a) && /فرم طرح درمان/.test(a.note) && a.note.includes(nm), 'plan form: leaving asks «آیا تغییرات ذخیره شوند؟» بله / خیر / انصراف, naming the form and the patient', a); await shot(p, 'unsaved-plan-1280');
    await answer(p, 'back'); ok(await p.evaluate(() => !document.getElementById('viewForm').hidden && planFormDirty && planForm.h.city === 'یادداشت یک'), '«انصراف»: the form stays with the change', '');
    await tile(p); await W(600); await answer(p, 'drop');
    ok(await p.evaluate(i => document.getElementById('viewForm').hidden && !localStorage.getItem('implantDraft:' + i), id) && !data(id).includes('یادداشت یک'), '«خیر»: left, the file stays as last saved, no device draft', '');
    await openPlan(p, id); ok(await p.evaluate(() => (planForm.h.city || '') !== 'یادداشت یک'), 'opening again: the dropped change does not come back', '');
    await change('یادداشت دو'); await tile(p); await W(600); await answer(p, 'save'); await W(1500);
    ok(data(id).includes('یادداشت دو') && await p.evaluate(() => document.getElementById('viewForm').hidden), '«بله»: saved like «ذخیره پیش‌نویس» and then left', [data(id).slice(0, 300), await p.evaluate(() => [document.getElementById('viewForm').hidden, planForm && planForm.h.city, planFormDirty, document.getElementById('toast').textContent])]);
    // ---- the open-patients bar «×» on the patient on screen
    await openPlan(p, id); await change('یادداشت سه'); await p.click(`[data-m57c="${id}"]`); await W(600); a = await ask(p);
    ok(three(a), 'bar «×» with changes asks the same question', a);
    await answer(p, 'drop'); ok(!data(id).includes('یادداشت سه') && await p.evaluate(i => !localStorage.getItem('implantDraft:' + i) && !patientTabsState.tabs.some(x => x.id === i), id), 'bar «×» «خیر»: the tab closes, nothing saved, no device draft', await p.evaluate(i => [!!localStorage.getItem('implantDraft:' + i), patientTabsState.tabs.map(x => x.id === i)], id));
    await openPlan(p, id); await p.click(`[data-m57c="${id}"]`); await W(600); ok(!(await ask(p)), 'bar «×» without changes closes without a question', await ask(p)) }
  // ---- surgery day: «بازگشت به کارتابل»
  { const nm = 'بیمار روز جراحی', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
    await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id });
    const sess = () => (JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}').sessions || []).length;
    for (const vw of [1280, 390]) { const p = await login('surgery', vw, vw < 600 ? 800 : 900); await p.evaluate(() => openRoleTile('surg')); await W(900);
      const open = async () => { await p.evaluate(n => { const x = queueItems.find(q => q.name === n); return openQueuePatient({ disabled: false, dataset: { qopen: x.id }, classList: { add() { }, remove() { } } }) }, nm); await W(1500) };
      await open(); await p.click('#sgBack'); await W(700); ok(!(await ask(p)) && await p.evaluate(() => !document.getElementById('viewQueue').hidden), vw + ': surgery day untouched: «بازگشت» leaves without a question', '');
      await open(); await p.fill('#sg_by', 'دکتر نمونه'); await p.evaluate(() => { surgeryDay.s.imp.sel.LL4 = true; surgeryDay.imp.LL4 = { b: 'JD', sys: '', g: 'ko', d: '4.3', l: '10', ht: 'cover', hs: '', rs: 'new' }; surgeryDay.dirty = true; renderImps() }); await W(200);
      await p.click('#sgBack'); await W(700); const a = await ask(p); ok(three(a) && /روز جراحی/.test(a.note), vw + ': surgery day with changes asks the question', a); await shot(p, 'unsaved-surgery-' + vw);
      await answer(p, 'back'); ok(await p.evaluate(() => !document.getElementById('viewSurg').hidden && surgeryDay.s.imp.sel.LL4), vw + ': «انصراف» stays on the sheet', '');
      if (vw === 1280) { await p.click('#sgBack'); await W(700); await answer(p, 'save');
        ok(await p.evaluate(() => !document.getElementById('viewSurg').hidden && (!document.getElementById('sgRev').hidden || /err/.test(document.getElementById('sgMsg').className) && document.getElementById('sgMsg').textContent.trim() !== '')) && sess() === 0, '«بله»: «ثبت جلسه» runs on the sheet (its checks / its review); no session is recorded without «تأیید» there', [sess(), await p.evaluate(() => [document.getElementById('viewSurg').hidden, document.getElementById('sgRev').hidden, document.getElementById('sgMsg').textContent])]);
        await p.evaluate(() => { if (!document.getElementById('sgRev').hidden) document.getElementById('srBack').click() }); await W(400) }
      await p.click('#sgBack'); await W(700); await answer(p, 'drop');
      ok(await p.evaluate(i => !document.getElementById('viewQueue').hidden && !localStorage.getItem(getSurgeryDraftKey(i)), id) && sess() === 0, vw + ': «خیر»: back to the cartable, no device draft, nothing recorded', '');
      await open(); ok(await p.evaluate(() => !surgeryDay.s.imp.sel.LL4 && document.getElementById('sg_by').value !== 'دکتر نمونه'), vw + ': opening again: the sheet as last saved', '');
      await p.click('#sgBack'); await W(500) } }
  // ---- reception window: «بستن»
  { const p = await login('staff'); const openRc = async () => { await p.evaluate(() => { resetReceptionForm(); $('rcSheet').hidden = false }); await W(400) };
    await openRc(); await p.focus('#rc_name'); await p.keyboard.type('بیمار پنجره'); await W(200); await p.click('#rcClose'); await W(600); let a = await ask(p);
    ok(three(a), 'reception: «بستن» with typed text asks the question', a); await shot(p, 'unsaved-reception-1280');
    await answer(p, 'save'); await W(800);
    ok(await p.evaluate(() => !document.getElementById('rcSheet').hidden && /err/.test(document.getElementById('rcMsg').className) && document.getElementById('rcMsg').textContent.trim() !== ''), '«بله» with a missing field: the form\'s own check stops it; the window stays with its message', await p.evaluate(() => document.getElementById('rcMsg').textContent));
    await p.click('#rcClose'); await W(600); await answer(p, 'drop'); ok(await p.evaluate(() => document.getElementById('rcSheet').hidden), '«خیر»: the window closes', '');
    await openRc(); await W(400); ok(await p.evaluate(() => document.getElementById('rc_name').value === ''), 'opening again: the dropped text does not come back', await p.evaluate(() => document.getElementById('rc_name').value));
    await p.focus('#rc_name'); await p.keyboard.type('بیمار پنجره دو'); await p.fill('#rc_nid', '0012345679'); await p.fill('#rc_phone', '09121112233'); await W(1500);
    await p.click('#rcClose'); await W(600); await answer(p, 'save'); await W(2500);
    ok(h.sql(`select count(*) n from plans where name='بیمار پنجره دو'`)[0].n == 1 && await p.evaluate(() => document.getElementById('rcSheet').hidden), '«بله» with everything filled: sent like «ارسال به کارتابل پزشک» and closed', h.sql(`select count(*) n from plans where name='بیمار پنجره دو'`)) }
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
