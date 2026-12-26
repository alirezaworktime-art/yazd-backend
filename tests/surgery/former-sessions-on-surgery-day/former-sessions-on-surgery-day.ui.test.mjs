// former-sessions-on-surgery-day.ui.test.mjs (browser + server): the surgery form shows the work already done (owner, 2026-12-26). The plan stays at the top with its done
// works marked; under it a card per former session (works, services, counts, note, team; no amounts); the teeth and areas done before carry a tick on the charts and are not
// selected or counted. The work of a linked former file is shown the same way and never enters the session number, the start of the sheet or the amounts. Nothing of one patient
// stays for the next one, also when the answer comes late. A file that cannot be read can be tried again; a file with another national id is not shown. A correction shows
// only the sessions before it; a paper file has no card. 390 and 1366 px, light and dark. Screenshots: OUT=<dir>.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/surgery/former-sessions-on-surgery-day/former-sessions-on-surgery-day.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 1200))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), OUT = process.env.OUT;
const login = async (w = 1366, scheme = 'light') => { const c = await br.newContext({ viewport: { width: w, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: scheme }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click('[data-lrole="surgery"]'); await p.fill('#lg_pw', A.PW.surgery); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const col = (id, c) => JSON.parse(h.sql(`select ${c} from plans where id='${id}'`)[0][c]), put = (id, c, v) => h.sql(`update plans set ${c}='${JSON.stringify(v).replace(/'/g, "''")}' where id='${id}'`);
const toSurgery = async (id, name, nid) => { await h.plan(id, name); await h.confirm(id, name, 'book'); await h.appt(id, name, 'surg', h.today(), (h.tasks(id).find(t => t.kind === 'book') || {}).id); await h.must('staff', 'q9Allow', { id, reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id });
  h.sql(`update plans set nid='${nid}', data=json_set(data,'$.h.nid','${nid}') where id='${id}'`) };
/* the plan of a patient: bases UR6 LR6 UL5, extraction LL7, GBR 3 in the upper jaw, open sinus lift right and left */
const widePlan = id => { const d = col(id, 'data'); d.s.imp.sel = ['UR6', 'LR6', 'UL5']; d.s.gbr.jc = { U: '3', L: '' }; d.s.sin.isel = ['o:راست', 'o:چپ']; put(id, 'data', d) };
/* open the surgery sheet through the cartable and look at it */
const open = async (p, id) => { await p.evaluate(async id => { showView('queue'); await pollQueue(true); const b = document.createElement('button'); b.dataset.qopen = id; await openQueuePatient(b) }, id); await W(1800) };
const look = p => p.evaluate(() => { const c = document.getElementById('sgFormer'), T = s => [...document.querySelectorAll(s)]; return { id: surgeryDay && surgeryDay.id, name: document.getElementById('sgName').textContent, hidden: c.hidden, text: c.textContent, cards: T('#sgFormer .fwork').map(x => x.textContent), plan: T('#sgPlan .pv-card').map(x => x.textContent), was: T('#sgPlan .mc i.was').length, prev: (surgeryDay.prev || []).length,
  order: !!(document.getElementById('sgPlan').compareDocumentPosition(c) & 4) } });
const section = (p, id) => p.evaluate(id => { surgeryDay.openSecs = new Set([id]); renderSurg(); const c = document.querySelector(`#surgSecs [data-sec="${id}"]`), B = [...c.querySelectorAll('[data-sid][data-k],[data-isid][data-ik]')]; return { was: B.filter(b => b.classList.contains('was')).map(b => b.dataset.k || b.dataset.ik).sort(), on: B.filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.k || b.dataset.ik).sort(), title: (B.find(b => b.classList.contains('was')) || {}).title || '', off: B.filter(b => b.classList.contains('was') && b.disabled).length, note: (c.querySelector('.wasnote') || {}).textContent || '' } }, id);
const gbr = p => p.evaluate(() => { const g = getGbrTotals(surgeryDay.s.gbr) || { n: 0, s: 0 }, w = document.getElementById('gbrDoctors'); return { rows: getGbrRows().map(r => [r.d, r.n, r.s]), units: g.n + g.s, plan: (w.querySelector('[data-gbr-plan]') || {}).textContent || '', note: (document.querySelector('#surgSecs [data-sec="gbr"] .wasnote') || {}).textContent || '' } });
let s;
try {
  /* A: one recorded session of a wider plan; B: another patient, first session; C: a file linked to A */
  const NA = 'بیمار نیمه‌کاره', NB = 'بیمار تازه‌وارد', NC = 'بیمار نیمه‌کاره';
  const a = await h.add(NA, { nid: '1111111111' }), b = await h.add(NB, { nid: '2222222222' }); await toSurgery(a, NA, '1111111111'); await toSurgery(b, NB, '2222222222'); widePlan(a);
  await h.surg(a, NA, false);
  { const g = col(a, 'surg'), x = g.sessions[0]; x.note = 'یادداشت جلسه‌ی یک'; x.oth = [{ t: 'خدمت آزمون', amt: 777000 }]; x.othx = [{ teeth: ['UR3'], n: 1, doc: 'دکتر صادقی' }]; x.s.sin.isel = ['o:راست']; x.s.gbr = Object.assign({}, x.s.gbr, { cnt: '2', gt: { n: 1, s: 1, by: {}, sby: {} } }); put(a, 'surg', g) }
  await h.must('staff', 'q9Allow', { id: a, reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id: a });
  const c = A.uuid(); { const q = { name: NC, nid: '1111111111', phone: '09131112233', date: '', age: '40', asst: '', city: '', ref: '', note: '', med: null, prev: a }; await h.must('staff', 'queueAdd', { id: c, patient: q }) }
  ok(col(c, 'data').h.prev === a, 'the new file is linked to the unfinished one', col(c, 'data').h); await h.must('staff', 'toSurgery', { id: a }) /* the link took him off the surgeon's list */; await toSurgery(c, NC, '1111111111'); ok(col(c, 'data').h.prev === a, 'the link stays after the doctor and the consultant saved the plan', col(c, 'data').h);

  for (const [w, scheme] of [[1366, 'light'], [390, 'light'], [390, 'dark']]) { const g = `${w} ${scheme}`, p = await login(w, scheme); await open(p, a); s = await look(p);
    ok(!s.hidden && s.order && s.cards.length === 1 && /✓ جلسه‌ی ۱/.test(s.cards[0]) && /یادداشت جلسه‌ی یک/.test(s.cards[0]) && /جراح: دکتر علویکیا/.test(s.cards[0]) && /دکتر اکبرپور/.test(s.cards[0]), g + ': a card for session 1 under the plan, with its note and doctors', s);
    ok(/سایر خدمات — خدمت آزمون/.test(s.cards[0]) && /سینوس/.test(s.cards[0]) && /GBR/.test(s.cards[0]) && /پایه ایمپلنت — .*Ø/.test(s.cards[0]), g + ': its services, sinus lift, GBR and fixtures', s.cards); ok(!/تومان|777|۷۷۷/.test(s.text), g + ': no amounts', s.text);
    ok(/جلسه‌ی ۲ جراحی/.test(s.name) && s.plan.length >= 5 && s.was === 3 /* UR6, LR6, LL7 */ && s.plan.some(t => /پایه ایمپلنت/.test(t) && /بخشی انجام شد — مانده: .*۵/.test(t)) && s.plan.some(t => /نسج سخت/.test(t) && /✓ انجام‌شده$/.test(t.trim())), g + ': the whole plan is still there and its done works are marked', s);
    s = await section(p, 'imp'); ok(s.was.join() === 'LR6,UR6' && s.on.join() === 'UL5' && !s.off && /انجام‌شده: جلسه‌ی ۱/.test(s.title) && /جلسه‌ی ۱/.test(s.note), g + ': chart: the done teeth are marked, not selected, still open for new work; UL5 of the plan is selected', s);
    if (OUT) { await p.evaluate(() => document.querySelector('#surgSecs .card').scrollIntoView({ block: 'center' })); await p.screenshot({ path: `${OUT}/chart-${w}-${scheme}.png` }); await p.evaluate(() => scrollTo(0, 0)); await p.screenshot({ path: `${OUT}/sheet-${w}-${scheme}.png`, fullPage: true }) }
    s = await section(p, 'sin'); ok(s.was.join() === 'o:راست' && s.on.join() === 'o:چپ', g + ': sinus lift: the right side is done, the left is of today', s); s = await section(p, 'gbr'); ok(/جلسه‌ی ۱/.test(s.note), g + ': GBR has no chart: the former total is written', s);
    s = await gbr(p); ok(s.rows.length === 1 && s.rows[0][1] === 1 && s.rows[0][2] === 0 && /مانده‌ی طرح: ۱ از ۳/.test(s.plan) && s.units === 1, g + ': GBR rows: today starts with the 1 left of the plan, the 2 former units are not counted', s);
    s = await p.evaluate(() => { const v = document.documentElement, out = []; document.querySelectorAll('#sgFormer .fwork,#sgFormer li,#sgPlan .pv-card,#surgSecs .wasnote').forEach(e => { const r = e.getBoundingClientRect(); if (r.left < -1 || r.right > v.clientWidth + 1 || e.scrollWidth > e.clientWidth + 2) out.push(e.className + e.textContent.slice(0, 30)) }); return { out, x: v.scrollWidth - v.clientWidth } }); ok(!s.out.length && s.x <= 1, g + ': nothing wider than the page', s);
    if (w === 1366) {
      /* the former work changes neither the amounts nor what the sheet starts with */
      s = await p.evaluate(() => { const S = surgeryDay, st = sessionStart(S.rec.s, S.prev), sz = x => JSON.stringify(serializePlanSections(x)), a = surgActual(S.rec, S.prev), F = S.former; S.former = null; const b = surgActual(S.rec, S.prev); S.former = F; return { same: sz(st.R).length > 0 && JSON.stringify(Object.keys(S.s.imp.sel).filter(k => S.s.imp.sel[k])) === '["UL5"]', imp: Object.keys(S.imp).length, eq: a === b && a > 0 } }); ok(s.same && !s.imp && s.eq, 'nothing of the former work is in the new session', s);
      /* another patient: no card, no mark */
      await open(p, b); s = await look(p); ok(s.id === b && s.hidden && !s.text && !s.was && /جلسه‌ی ۱ جراحی/.test(s.name), 'another patient, first session: no card and nothing of the patient before', s); s = await section(p, 'imp'); ok(!s.was.length && !s.note, 'no mark on the charts of the other patient', s);
      /* the linked file: the work of the former file is seen, the sheet is that of a first session */
      await open(p, c); s = await look(p); ok(!s.hidden && s.prev === 0 && /جلسه‌ی ۱ جراحی/.test(s.name) && /پرونده‌ی قبلی/.test(s.text) && s.cards.length === 1 && /خدمت آزمون/.test(s.cards[0]) && !/تومان/.test(s.text) && !s.was, 'linked file: the work of the former file in its own group, still session 1, the new plan unmarked', s);
      if (OUT) await p.screenshot({ path: `${OUT}/linked-${w}.png`, fullPage: true });
      s = await section(p, 'imp'); ok(s.was.join() === 'LR6,UR6' && s.on.join() === 'LR6,UR6' && /پرونده‌ی قبلی/.test(s.title), 'linked file: the teeth of the former file are marked, the new plan is selected as before', s);
      await section(p, 'gbr'); s = await gbr(p); { const own = await p.evaluate(() => countPlanGbr([])); ok(/پرونده‌ی قبلی/.test(s.note) && s.units === own && !/مانده/.test(s.plan), 'linked file: the GBR of the former file is written over the rows, which hold only this plan', [s, own]) }
      s = await p.evaluate(() => { const S = surgeryDay, ses = { n: 1, s: serializePlanSections(S.s), imp: {} }, f = () => JSON.stringify(surgerySaveAmounts(S.rec, S.prev.concat([ses]))), a = f(), F = S.former; S.former = null; const b = f(); S.former = F; return { a, eq: a === b, dup: Object.keys(repeatedImplants() || {}).length } }); ok(s.eq && !s.dup, 'linked file: the same amounts as without the link, no duplicate warning from the former file', s);
      /* a slow answer after the sheet was closed */
      await p.route('**/*', async r => { const d = r.request().postData() || ''; if (/"action":"get"/.test(d) && d.includes(a)) await W(2500); await r.continue().catch(() => { }) });
      await p.evaluate(async id => { const x = document.createElement('button'); x.dataset.qopen = id; await openQueuePatient(x) }, c); await W(200); s = await look(p); ok(/در حال خواندن/.test(s.text), 'the reading is announced', s.text);
      await p.evaluate(async id => { const x = document.createElement('button'); x.dataset.qopen = id; await openQueuePatient(x) }, b); await W(3500); s = await look(p); ok(s.id === b && s.hidden && !s.text, 'an answer that comes after another patient was opened is dropped', s); s = await section(p, 'imp'); ok(!s.was.length, 'and marks nothing', s); await p.unroute('**/*');
      /* a failed read, then again */
      await p.route('**/*', r => { const d = r.request().postData() || ''; return /"action":"get"/.test(d) && d.includes(a) ? r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":false,"error":"آزمون"}' }) : r.continue() });
      await open(p, c); await W(500); s = await look(p); ok(/خوانده نشد/.test(s.text), 'a former file that was not read says so', s.text); await p.unroute('**/*'); await p.evaluate(() => { surgeryDay.openSecs = new Set(['imp']); renderSurg() }); await p.click('#sgFormer [data-formerretry]'); await W(1500); s = await look(p);
      const m = await p.evaluate(() => document.querySelectorAll('#surgSecs .t.was').length); ok(/خدمت آزمون/.test(s.text) && !/خوانده نشد/.test(s.text) && m === 2, '«تلاش دوباره» brings it and marks the open chart', { s, m });
      /* a file with another national id */
      h.sql(`update plans set nid='3333333333', data=json_set(data,'$.h.nid','3333333333') where id='${a}'`); await open(p, c); await W(500); s = await look(p); ok(/یکی نیست/.test(s.text) && !s.cards.length && !/خدمت آزمون/.test(s.text), 'the work of a file with another national id is not shown', s.text); h.sql(`update plans set nid='1111111111', data=json_set(data,'$.h.nid','1111111111') where id='${a}'`);
      /* the paper form */
      await open(p, a); s = await p.evaluate(() => { surgeryDay.arc = { meta: {}, secs: {}, m: {} }; renderFormerSurgeryWork(); const el = document.createElement('div'); el.innerHTML = chartHTML(PLAN_SECTION_BY_ID.imp) + formerSectionNote('imp'); return { h: document.getElementById('sgFormer').hidden, n: el.querySelectorAll('.was,.wasnote').length } }); ok(s.h && !s.n, 'paper form: no card, no mark', s);
    } await p.context().close() }

  /* second session recorded; its correction shows session 1 only */
  await h.surg(a, NA, false); { const g = col(a, 'surg'); ok(g.sessions.length === 2, 'session 2 recorded', g.sessions.length); g.sessions[1].note = 'یادداشت جلسه‌ی دو'; put(a, 'surg', g) }
  { const p = await login(); await p.evaluate(id => editSameDaySession(id, 2), a); await W(2000); s = await look(p); ok(s.id === a && s.cards.length === 1 && /یادداشت جلسه‌ی یک/.test(s.text) && !/یادداشت جلسه‌ی دو/.test(s.text), 'correction of session 2: only session 1 is former work', s) }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
