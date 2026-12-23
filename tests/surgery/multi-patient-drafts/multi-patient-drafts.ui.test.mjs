// multi-patient-drafts.ui.test.mjs: surgery cartable — several patients open in the bar (like the consultant, m57a), and nothing typed on the surgery sheet is ever lost
// (switching patient in the bar, a reload, another day); leaving by a tile or closing a tab asks «آیا تغییرات ذخیره شوند؟» (td4: انصراف stays, خیر deletes the draft);
// saving clears the draft and the tab; the amounts are those of a normal save.
// Run: WORKER=<bundle> node multi-patient-drafts.ui.test.mjs
import { h, A, W, chromium } from '../../harness/browser/page-probe.mjs'; import { uuid } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const mkS = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const NM = ['بیمار یکم', 'بیمار دوم', 'بیمار سوم'], ids = []; for (const n of NM) ids.push(await mkS(n));
const [idA, idB] = ids;
const SG = i => JSON.parse(h.sql(`select surg from plans where id='${i}'`)[0].surg || '{}');
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = async vw => { const c = await b.newContext({ viewport: { width: vw, height: vw < 600 ? 800 : 1000 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); return c };
const login = async (p, role) => { await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3200); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())) };
const page = async (vw = 1300) => { const c = await ctx(vw); const p = await c.newPage(); p.PE = []; p.on('pageerror', e => p.PE.push(e.message.slice(0, 200))); await login(p, 'surgery'); return p };
const toQueue = async p => { await p.evaluate(() => openRoleTile('surg')); await W(900) };
/* open from the cartable exactly like a tap on the patient's card */
const qopen = async (p, name) => { await p.evaluate(n => { const x = queueItems.find(q => q.name === n); return openQueuePatient({ disabled: false, dataset: { qopen: x.id }, classList: { add() { }, remove() { } } }) }, name); await W(1500) };
const bar = p => p.evaluate(() => { const b = document.getElementById('m57Bar'); return b && !b.hidden ? { tabs: [...b.querySelectorAll('.m57t')].map(t => ({ n: t.querySelector('[data-m57o]').textContent.replace('●', '').trim(), on: t.classList.contains('on'), dot: !!t.querySelector('.m57d') })), q: (b.querySelector('[data-m57q]') || {}).textContent } : null });
const state = p => p.evaluate(() => ({ id: surgeryDay && surgeryDay.id, vis: !document.getElementById('viewSurg').hidden, by: document.getElementById('sg_by').value, tmp: document.getElementById('sg_tmp').checked, fin: document.getElementById('sg_fin').checked,
  ll4: !!(surgeryDay && surgeryDay.s.imp.sel.LL4), imp: surgeryDay && surgeryDay.imp.LL4, os: surgeryDay ? [...(surgeryDay.openSecs || [])] : [], asst: surgeryDay && surgeryDay.asst, oth: surgeryDay && surgeryDay.oth, sut: surgeryDay && surgeryDay.sut, week: document.querySelector('#viewSurg [data-fu="week"]').checked }));
/* what a nurse does: open «پایه ایمپلنت», tap a tooth and give its fixture, the surgeon, the assistant, «سایر خدمات» with an amount, suture, ticks */
const fill = async p => {
  await p.evaluate(() => { const c = document.querySelector('[data-sgsec="imp"]'); if (c && c.getAttribute('aria-pressed') !== 'true') c.click() }); await W(400);
  await p.evaluate(() => { const t = document.querySelector('#surgSecs .t[data-sid="imp"][data-k="LL4"]'); t.click() }); await W(500);
  await p.evaluate(() => { if (!document.getElementById('impSheet').hidden) document.getElementById('impSheet').hidden = true; surgeryDay.imp.LL4 = { b: 'JD', sys: '', g: 'ko', d: '4.3', l: '10', ht: 'cover', hs: '', rs: 'new' }; surgeryDay.s.imp.sel.LL4 = true; renderImps() });
  await p.fill('#sg_by', 'دکتر نمونه'); await p.evaluate(() => { const a = document.querySelector('#sgAsst [data-sgas]'); if (a) a.click() }); await W(200);
  await p.click('[data-m31oth]'); await W(400); await p.fill('[data-m31on="0"]', 'پانسمان ویژه'); await p.fill('[data-m31oa="0"]', '300000');
  await p.evaluate(() => { const s = document.querySelector('[data-m45sut="abs"]'); if (s) s.click() });
  await p.click('#sg_tmp'); await p.click('#sg_fin'); await p.click('#viewSurg [data-fu="week"]'); await W(300) };
const same = (s, tag) => { ok(s.ll4 && s.imp && s.imp.d === '4.3' && s.by === 'دکتر نمونه' && s.tmp === true && s.fin === false && s.week === false && s.os.includes('imp') && !!s.asst && s.sut === 'abs' && (s.oth || []).some(o => o.t === 'پانسمان ویژه' && String(o.amt) === '300000'), tag, s) };
try {
  const p = await page();
  ok(await p.evaluate(() => /sgo1/.test(document.documentElement.innerHTML)), 'sgo1 in the page');
  await toQueue(p); ok(!(await bar(p)), 'no bar before any patient is opened', await bar(p));
  // ---- open A, nothing changed: tab, no dot, no draft
  await qopen(p, NM[0]); let B = await bar(p);
  ok(B && B.tabs.length === 1 && B.tabs[0].n === NM[0] && B.tabs[0].on && B.q === '+ بیمار دیگر', 'opening a patient from the cartable puts them in the bar', B);
  await p.click('#sgBack'); await W(800); B = await bar(p);
  ok(await p.evaluate(i => !localStorage.getItem(getSurgeryDraftKey(i)), idA) && B && !B.tabs[0].dot && B.q === 'کارتابل', 'opened and left untouched: no draft, no dot; the bar stays over the cartable', B);
  // ---- A: fill everything, then «+ بیمار دیگر» (bar) → the cartable
  await qopen(p, NM[0]); await fill(p); const sA = await state(p); same(sA, 'the sheet of A is filled');
  await p.click('[data-m57q]'); await W(900);
  ok(await p.evaluate(() => !document.getElementById('viewQueue').hidden && document.getElementById('m4Sh') === null || document.getElementById('m4Sh').hidden), 'leaving goes to the cartable without any question');
  B = await bar(p); ok(B && B.tabs[0].dot, 'A keeps a dot: unsaved work on this device', B);
  // ---- B from the cartable; then back to A from the bar
  await qopen(p, NM[1]); B = await bar(p);
  ok(B && B.tabs.map(t => t.n).join() === NM.slice(0, 2).join() && B.tabs[1].on && B.tabs[0].dot, 'two patients open: A and B (B on screen)', B);
  await p.screenshot({ path: (process.env.SHOT_DIR || '.') + '/sgo1-desktop.png' }).catch(() => { });
  await p.evaluate(() => { surgeryDay.s.imp.sel.LL5 = true; surgeryDay.imp.LL5 = { b: 'JD', sys: '', g: 'ko', d: '3.7', l: '8', ht: 'heal', hs: '', rs: 'new' }; surgeryDay.dirty = true; renderImps() }); await W(100);
  await p.click('.m57t [data-m57o="' + idA + '"]'); await W(1600); let s = await state(p); B = await bar(p);
  ok(s.id === idA && s.vis && B.tabs[0].on && B.tabs[1].dot, 'a tap on A in the bar opens A; B (changed seconds ago) keeps its dot', [s.id, B]);
  same(s, 'A comes back exactly as left: tooth, fixture, open table, surgeon, assistant, «سایر خدمات» and amount, suture, ticks');
  await p.click('.m57t [data-m57o="' + idB + '"]'); await W(1600); s = await p.evaluate(() => ({ id: surgeryDay.id, ll5: !!surgeryDay.s.imp.sel.LL5, d: (surgeryDay.imp.LL5 || {}).d }));
  ok(s.id === idB && s.ll5 && s.d === '3.7', 'switching straight from A to B keeps what was done on B a moment before', s);
  // ---- the top tiles: td4 (owner, 2026-12-21) — leaving asks «آیا تغییرات ذخیره شوند؟» بله / خیر / انصراف; «انصراف» stays and keeps everything
  await p.click('.m57t [data-m57o="' + idA + '"]'); await W(1500); await p.evaluate(() => { surgeryDay.dirty = true; document.getElementById('sg_by').value = 'دکتر نمونه' });
  const tile = await p.evaluate(() => { const t = [...document.querySelectorAll('#tiles .htile[data-tile]')].find(x => x.offsetParent !== null && !x.matches('[data-tile="m1more"]')); if (t) t.click(); return t ? t.dataset.tile : '' }); await W(900);
  const ask0 = await p.evaluate(() => { const m = document.getElementById('m4Sh'); return m && !m.hidden ? m.innerText : '' });
  ok(/آیا تغییرات ذخیره شوند؟/.test(ask0) && /بله/.test(ask0) && /خیر/.test(ask0) && /انصراف/.test(ask0), 'a top tile asks «آیا تغییرات ذخیره شوند؟» بله / خیر / انصراف', [tile, ask0]);
  await p.click('#m4Sh [data-m4a="back"]'); await W(500); await p.evaluate(() => saveSurgeryDraft());
  ok(await p.evaluate(() => !document.getElementById('viewSurg').hidden && surgeryDay.dirty) && await p.evaluate(i => !!localStorage.getItem(getSurgeryDraftKey(i)), idA), '«انصراف»: the sheet stays open with its work, the draft stays', '');
  // ---- reload: the bar and the work survive
  await p.reload(); await W(3500); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); await toQueue(p);
  if (await p.evaluate(() => !document.getElementById('viewLogin').hidden)) { await login(p, 'surgery'); await toQueue(p) }
  B = await bar(p); ok(B && B.tabs.length === 2 && B.tabs.every(t => t.dot), 'after a reload the bar still has A and B, both with unsaved work', B);
  await p.click('.m57t [data-m57o="' + idA + '"]'); await W(1600); same(await state(p), 'after a reload A comes back whole');
  // ---- another day: the draft is not dropped (it used to be)
  await p.click('[data-m57q]'); await W(700);
  await p.evaluate(i => { const k = getSurgeryDraftKey(i), d = JSON.parse(localStorage.getItem(k)); d.d = '1400/01/01'; localStorage.setItem(k, JSON.stringify(d)); for (const kk of ['implantSurgOth:', 'implantSurgSut:']) { const v = JSON.parse(localStorage.getItem(kk + i) || 'null'); if (v) { v.d = '1400/01/01'; localStorage.setItem(kk + i, JSON.stringify(v)) } } }, idA);
  await p.click('.m57t [data-m57o="' + idA + '"]'); await W(1600); same(await state(p), 'a draft from an earlier day comes back too');
  ok(/۱۴۰۰\/۰۱\/۰۱|1400\/01\/01/.test(await p.evaluate(() => document.getElementById('toast').textContent)), 'the message says which day the work is from', await p.evaluate(() => document.getElementById('toast').textContent));
  // ---- closing a tab with work asks the same question; «انصراف» keeps the tab, «خیر» deletes the device draft (td4: the file stays as last saved)
  await p.click('.m57t [data-m57c="' + idB + '"]'); await W(500); const ask = await p.evaluate(() => [...document.querySelectorAll('.sheet:not([hidden])')].map(x => x.innerText).join(' ').slice(0, 200));
  ok(/آیا تغییرات ذخیره شوند؟/.test(ask) && /بیمار دوم/.test(ask), 'closing a tab with work asks «آیا تغییرات ذخیره شوند؟» (the patient named)', ask);
  await p.click('#m4Sh [data-m4a="back"]'); await W(400); B = await bar(p);
  ok(B && B.tabs.length === 2 && await p.evaluate(i => !!localStorage.getItem(getSurgeryDraftKey(i)), idB), '«انصراف»: B stays in the bar with its draft', B);
  await p.click('.m57t [data-m57c="' + idB + '"]'); await W(500); await p.click('#m4Sh [data-m4a="drop"]'); await W(500);
  B = await bar(p); ok(B && B.tabs.length === 1 && await p.evaluate(i => !localStorage.getItem(getSurgeryDraftKey(i)), idB), '«خیر»: B left the bar and its device draft is deleted', B);
  /* A (on screen, with work) is left by the bar's «+ بیمار دیگر»: switching patient keeps A's draft without a question */
  await p.click('[data-m57q]'); await W(700); await qopen(p, NM[1]); s = await p.evaluate(() => ({ id: surgeryDay.id, ll5: !!surgeryDay.s.imp.sel.LL5 })); ok(s.id === idB && !s.ll5, 'opening B again: the sheet as last saved (the dropped work does not come back)', s);
  await p.evaluate(() => { surgeryDay.s.imp.sel.LL5 = true; surgeryDay.imp.LL5 = { b: 'JD', sys: '', g: 'ko', d: '3.7', l: '8', ht: 'heal', hs: '', rs: 'new' }; surgeryDay.dirty = true; renderImps() }); await W(100);
  // ---- a session recorded elsewhere in between: the old draft (and its side drafts) are dropped, not mixed into the next session
  await p.click('[data-m57q]'); await W(700); await p.evaluate(i => { const k = getSurgeryDraftKey(i), d = JSON.parse(localStorage.getItem(k)); d.n = 5; localStorage.setItem(k, JSON.stringify(d)); localStorage.setItem('implantSurgOth:' + i, JSON.stringify({ d: '1400/01/01', oth: [{ t: 'کهنه', amt: '1' }] })) }, idB);
  await p.click('.m57t [data-m57o="' + idB + '"]'); await W(1500); s = await p.evaluate(i => ({ ll5: !!surgeryDay.s.imp.sel.LL5, oth: surgeryDay.oth, side: localStorage.getItem('implantSurgOth:' + i) }), idB);
  ok(!s.ll5 && !(s.oth || []).some(o => o.t === 'کهنه') && !s.side, 'a draft of another session number is dropped with its side drafts', s);
  // ---- save A: the normal save, the same money; the draft and the tab go
  await p.click('.m57t [data-m57o="' + idA + '"]'); await W(1600); same(await state(p), 'A before saving');
  await p.evaluate(() => { for (const k of ['UR6', 'LR6']) { surgeryDay.s.imp.sel[k] = true; surgeryDay.imp[k] = { b: 'JD', sys: '', g: 'ko', d: '4.3', l: '10', ht: 'cover', hs: '', rs: 'new' } } renderSurg() });
  await p.evaluate(() => surgSave(document.createElement('button'))); await W(600);
  const rv = await p.evaluate(() => document.getElementById('sgRev').hidden ? 'hidden: ' + document.getElementById('sgMsg').textContent : '');
  ok(rv === '', 'the review opens', rv);
  const exp = await p.evaluate(() => { const a0 = surgActual(surgeryDay.rec, pendingSessionReview.all); return { actual: (typeof discOn === 'function' && discOn(surgeryDay.rec)) ? a0 - discAmt(surgeryDay.rec, a0) : a0, planned: planTotal(surgeryDay.rec), a0, noOth: surgActual(surgeryDay.rec, pendingSessionReview.all.map(x => Object.assign({}, x, { oth: undefined }))) } });
  await p.click('#srOk'); await W(3500);
  const G = SG(idA), ss = (G.sessions || [])[0] || {};
  ok(ss.by === 'دکتر نمونه' && ss.tmp === 1 && !G.finished && ss.imp && ss.imp.LL4 && ss.imp.LL4.d === '4.3' && (ss.s.imp.sel.LL4 || (Array.isArray(ss.s.imp.sel) && ss.s.imp.sel.includes('LL4'))) && JSON.stringify(ss.oth) === JSON.stringify([{ t: 'پانسمان ویژه', amt: 300000, u: 1 }]) /* td4 #5 */ && !(ss.fu || []).includes('week') && ss.sut === 'abs', 'stored session = what was typed before all the leaving and coming back', ss);
  const tot = Number(h.sql(`select total from plans where id='${idA}'`)[0].total);
  ok(G.actual === exp.actual && G.planned === (tot > 0 ? tot : exp.planned) && exp.a0 - exp.noOth === 300000, 'money: actual exactly as the page computes for a normal save, planned = the plan total (server rule); «سایر خدمات» adds exactly its amount', [G.actual, G.planned, tot, exp]);
  B = await bar(p); s = await p.evaluate(i => ['implantSurgDraft:', 'implantSurgOth:', 'implantSurgSut:', 'implantSurgOthX:'].filter(k => localStorage.getItem(k + i)), idA);
  ok(!s.length && (!B || !B.tabs.some(t => t.n === NM[0])), 'after saving: no draft of A on the device and A left the bar', [s, B]);
  ok(p.PE.length === 0, 'desktop: no page errors', p.PE);
  // ---- phone: the bar fits, nothing spills sideways
  const q = await page(375); await toQueue(q); await qopen(q, NM[2]); await q.click('[data-m57q]'); await W(600); await qopen(q, NM[1]); await W(300);
  const lay = await q.evaluate(() => { const b = document.getElementById('m57Bar'), r = b.getBoundingClientRect(); return { w: r.width, sw: document.documentElement.scrollWidth, vw: innerWidth, over: r.left < -1 || r.right > innerWidth + 1, h: r.height, title: (() => { const t = document.querySelector('.appbar .brand h1').getBoundingClientRect(); return t.width > 60 && t.bottom <= r.top + 1 })(), cur: (() => { const o = b.querySelector('.m57t.on').getBoundingClientRect(); return o.left >= r.left - 1 && o.right <= r.right + 1 })() } });
  ok(lay.sw <= lay.vw + 1 && !lay.over && lay.h < 70 && lay.title && lay.cur, 'phone: the bar is its own row under the header title, one line inside the screen, the open patient visible', lay);
  await q.screenshot({ path: (process.env.SHOT_DIR || '.') + '/sgo1-phone.png' }).catch(() => { });
  ok(q.PE.length === 0, 'phone: no page errors', q.PE);
  // ---- the consultant's bar is untouched by the surgery bar
  const c = await (await ctx(1300)).newPage(); c.PE = []; c.on('pageerror', e => c.PE.push(e.message.slice(0, 200))); await login(c, 'consultant');
  ok(await c.evaluate(() => { const b = document.getElementById('m57Bar'); return !b || b.hidden }) && c.PE.length === 0, 'consultant: no surgery tabs show up there', c.PE);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
