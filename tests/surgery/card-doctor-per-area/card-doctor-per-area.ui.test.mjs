// card-doctor-per-area.ui.test.mjs (UI): td4 #10 — surgery day without the top «قلم پزشک» row: each card's «پزشک انجام‌دهنده» menu picks a doctor, his teeth/areas are tapped on that card (two doctors on one card, unmarked = the surgeon); the chain ses.st → automatic invoice line per doctor → doctor share → doctors' report; GBR counts per doctor (td2) still work; screenshots 1280 and 390. Run: WORKER=<bundle> node card-doctor-per-area.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const pre = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(h.sql(`select total from plans where id='${id}'`)[0].total), by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const P = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const lines = id => { const pn = P(); const L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) L.push({ n: l.name || '', q: Number(l.qty), p: pn[l.payee] || '', fee: Number(l.fee) || 0 }); return L };
const qty = (L, n, p) => L.filter(l => l.n.includes(n) && l.p.includes(p)).reduce((a, l) => a + l.q, 0);
const open = async (p, nm) => { await p.evaluate(nm => { openRoleTile('surg'); openSurg(queueItems.find(q => q.name === nm)) }, nm); await W(1800);
  await p.evaluate(() => { Object.keys(surgeryDay.s.imp.sel).filter(k => surgeryDay.s.imp.sel[k] && isTooth(k)).forEach(k => { if (!surgeryDay.imp[k] || !surgeryDay.imp[k].b) surgeryDay.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'heal', hs: '', rs: 'new' } }); renderSurg() }); await W(300);
  for (const id of ['ext', 'alv', 'gbr']) await p.evaluate(id => { surgeryDay.openSecs.add(id); renderSurg() }, id); await W(600);
  console.log('open', await p.evaluate(() => [...surgeryDay.openSecs].join(',') + ' | chips ' + [...document.querySelectorAll('[data-sgsec]')].map(c => c.dataset.sgsec).join(','))) };
const pick = async (p, sec, doc) => { await p.selectOption(`#surgSecs [data-sgasst="${sec}"]`, doc); await W(300) };
const tap = async (p, sec, k) => { const b0 = await p.evaluate(([sec, k]) => JSON.stringify([!!(surgeryDay.s[sec].sel || {})[k], getUnitDoctor(sec, k), surgerySectionPen(sec)]), [sec, k]); const L0 = p.locator(`#surgSecs [data-sid="${sec}"][data-k="${k}"]`); await L0.scrollIntoViewIfNeeded(); const bb = await L0.boundingBox(); await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2) /* one raw tap (a locator click re-tries when the tapped tooth is redrawn) */; await W(250); if (process.env.DBG) console.log('tap', sec, k, b0, await p.evaluate(([sec, k]) => JSON.stringify([!!(surgeryDay.s[sec].sel || {})[k], getUnitDoctor(sec, k)]), [sec, k])) };
const SA = 'دکتر صادقی', AK = 'دکتر اکبرپور'; let s;
try {
  const n1 = 'بیمار پزشک هر ناحیه', id1 = await pre(n1), n2 = 'بیمار پزشک هر ناحیه دو', id2 = await pre(n2);
  /* ---- desktop: two doctors on the extraction card, one area of the alveoloplasty for the surgeon ---- */
  const p = await login('surgery'); await open(p, n1);
  s = await p.evaluate(() => ({ row: !!document.getElementById('m9Pen') || !!document.querySelector('[data-m9pen]'), txt: document.getElementById('viewSurg').innerText.includes('قلم پزشک'),
    ext: (document.querySelector('[data-sec="ext"] h2') || {}).textContent || '', gbrMenu: !!document.querySelector('[data-sec="gbr"] [data-sgasst]'), gbrOpen: !!document.querySelector('[data-sec="gbr"]'), sur: getSurgerySheetSurgeon() }));
  ok(!s.row && !s.txt, 'no «قلم پزشک» row on top of the treatments', s);
  ok(/پزشک انجام‌دهنده/.test(s.ext) && !/دستیار/.test(s.ext), 'the extraction card has «پزشک انجام‌دهنده» (no «دستیار»)', s);
  ok(s.gbrOpen && !s.gbrMenu, 'GBR card: no doctor menu (its counts are split per doctor inside)', s);
  const SUR = s.sur;
  await pick(p, 'ext', SA);
  s = await p.evaluate(() => (document.querySelector('[data-sec="ext"] .m9hint') || {}).textContent || ''); ok(/دکتر صادقی/.test(s), 'picking a doctor with none of his teeth yet: one line says to tap his teeth', s);
  await tap(p, 'ext', 'LL7'); await tap(p, 'ext', 'LL6');
  await pick(p, 'ext', AK); await tap(p, 'ext', 'UR7');
  await pick(p, 'ext', ''); await tap(p, 'ext', 'UL7');
  s = await p.evaluate(() => ({ st: surgeryDay.pl9st.ext, sel: ['LL7', 'LL6', 'UR7', 'UL7'].filter(k => surgeryDay.s.ext.sel[k]), who: ['LL7', 'LL6', 'UR7', 'UL7'].map(k => getUnitDoctor('ext', k)), leg: (document.querySelector('[data-sec="ext"] .m9who') || {}).textContent || '', bad: document.querySelectorAll('[data-sec="ext"] .m9d').length, hint: !!document.querySelector('[data-sec="ext"] .m9hint') }));
  ok(s.sel.length === 4 && s.who[0] === SA && s.who[1] === SA && s.who[2] === AK && s.who[3] === SUR, 'two doctors on one card; the tooth tapped with the surgeon picked stays the surgeon\'s', s);
  ok(JSON.stringify(s.st) === JSON.stringify({ LL7: SA, LL6: SA, UR7: AK }), 'only the other doctors\' teeth are marked (ses.st shape as before)', s.st);
  ok(s.leg.includes(SA) && s.leg.includes(AK) && s.leg.includes(SUR) && s.bad >= 4 && !s.hint, 'the card legend says who did which tooth; every tooth has its doctor badge', s);
  /* a tooth already marked for one doctor, tapped with another picked → moves to him */
  await pick(p, 'ext', AK); await tap(p, 'ext', 'LL6'); s = await p.evaluate(() => [getUnitDoctor('ext', 'LL6'), !!surgeryDay.s.ext.sel.LL6]); ok(s[0] === AK && s[1], 'tapping a marked tooth with another doctor picked gives it to him', s);
  await pick(p, 'ext', SA); await tap(p, 'ext', 'LL6'); await pick(p, 'ext', '');
  /* alveoloplasty: the surgeon's quadrant, then a doctor picked without tapping → the review warns */
  await p.evaluate(() => document.querySelector('#surgSecs [data-sid="alv"][data-k="q1"]').click()); await W(300); await pick(p, 'alv', AK);
  s = await p.evaluate(() => (document.querySelector('[data-sec="alv"] .m9who') || {}).textContent || ''); ok(/بالا راست/.test(s) && !/q1/.test(s) && /دکتر اکبرپور/.test(s), 'alveoloplasty legend names the quadrant and says to tap the picked doctor\'s areas', s);
  /* GBR (td2): 2 units, one by دکتر صادقی */
  await p.evaluate(() => { document.querySelector('[data-td2="n||1"]').click(); document.querySelector('[data-td2="n||1"]').click() }); await W(200);
  await p.evaluate(sa => { const b = [...document.querySelectorAll('[data-sec="gbr"] [data-td2]')].find(x => (x.getAttribute('aria-label') || '').includes(sa) && /بیشتر/.test(x.getAttribute('aria-label'))); b.click() }, SA); await W(200);
  s = await p.evaluate(() => JSON.stringify(surgeryDay.s.gbr.gt)); ok(/"n":2/.test(s) && s.includes('"دکتر صادقی":1'), 'GBR counts per doctor (td2) unchanged', s);
  await p.evaluate(() => { const sec = document.querySelector('[data-sec="ext"]'); sec.scrollIntoView({ block: 'start' }) }); await W(300);
  s = await p.evaluate(() => { const sec = document.querySelector('[data-sec="ext"]'), hh = sec.querySelector('h2'); return { fit: hh.scrollWidth <= hh.clientWidth + 2, wide: document.documentElement.scrollWidth <= innerWidth + 2 } }); ok(s.fit && s.wide, 'desktop: the card title with its menu fits its row', s);
  const shot = async (pg, sec, f) => { await pg.evaluate(sec => { const e = document.querySelector(`[data-sec="${sec}"]`); e.scrollIntoView({ block: 'start' }); scrollBy(0, -90) }, sec); await W(300); await pg.screenshot({ path: (process.env.OUT || '.') + '/' + f }) };
  await shot(p, 'ext', 'td4c-card-doctors-1280.png'); await shot(p, 'alv', 'td4c-card-alv-1280.png');
  await p.evaluate(() => { const b = document.getElementById('sgSave'); b.scrollIntoView(); b.click() }); await W(900);
  await p.evaluate(() => { const o = document.getElementById('uxAskOk'); if (o && o.offsetParent) o.click() }); await W(900);
  s = await p.evaluate(() => ({ rev: !document.getElementById('sgRev').hidden, w: (document.querySelector('#srBody .td1aw') || {}).textContent || '', txt: document.getElementById('srBody').innerText }));
  ok(s.rev && s.w.includes(AK) && /پزشک انجام‌دهنده/.test(s.w) && !/قلم پزشک/.test(s.w), 'review: a doctor picked on a card with none of his areas marked is named', s.w);
  ok(s.txt.includes(SA) && s.txt.includes(AK), 'review: the extraction line names its doctors', s.txt.slice(0, 600));
  await p.click('#srOk'); await W(4500);
  const S = (JSON.parse(h.sql(`select surg from plans where id='${id1}'`)[0].surg || '{}').sessions || [])[0] || {};
  ok(JSON.stringify(S.st && S.st.ext) === JSON.stringify({ LL7: SA, LL6: SA, UR7: AK }) && !(S.st || {}).alv && !(S.sa || {}).ext && !(S.sa || {}).alv, 'saved: ses.st holds the other doctors\' teeth; no card doctor stored as sa for a card with a chart', { st: S.st, sa: S.sa });
  /* chain: automatic invoice → line per doctor with his share → doctors' report */
  const L = lines(id1); console.log('lines', JSON.stringify(L).slice(0, 900));
  ok(qty(L, 'نسج سخت', 'صادقی') === 2 && qty(L, 'نسج سخت', 'اکبرپور') + qty(L, 'نسج سخت', 'اکبر پور') === 1 && qty(L, 'نسج سخت', 'علوی') === 1, 'invoice: extraction 2 for دکتر صادقی, 1 for دکتر اکبرپور, 1 for the surgeon', L);
  ok(qty(L, 'آلوئولوپلاستی', 'علوی') === 1 && !L.some(l => /آلوئولوپلاستی/.test(l.n) && /اکبر/.test(l.p)), 'invoice: the unmarked quadrant is the surgeon\'s even with another doctor picked', L);
  ok(qty(L, 'GBR 1', 'صادقی') === 1 && qty(L, 'GBR 1', 'علوی') === 1, 'invoice: GBR 1 + 1 split per doctor (td2)', L);
  const rep = await h.must('manager', 'm1Rep', { op: 'drRep', from: h.today(), to: h.today() }); const R = (rep.rows || []).filter(x => x.pat === n1);
  const rq = (svc, who) => R.filter(x => x.svc.includes(svc) && String(x.doc).includes(who)).reduce((a, x) => a + x.qty, 0), rf = (svc, who) => R.filter(x => x.svc.includes(svc) && String(x.doc).includes(who)).reduce((a, x) => a + (Number(x.fee) || 0), 0);
  console.log('report', JSON.stringify(R.map(x => [x.svc, x.doc, x.qty, x.fee])).slice(0, 700));
  ok(rq('نسج سخت', 'صادقی') === 2 && rq('نسج سخت', 'علوی') === 1 && rf('نسج سخت', 'صادقی') > 0, 'doctors\' report: each doctor his own extractions with his share', R);
  ok(rq('GBR', 'صادقی') === 1, 'doctors\' report: GBR of دکتر صادقی', R);
  await p.context().close();
  /* ---- phone 390: the card with two doctors lays out cleanly ---- */
  const q = await login('surgery', { width: 390, height: 780 }); await open(q, n2);
  await pick(q, 'ext', SA); await tap(q, 'ext', 'LL7'); await pick(q, 'ext', AK); await tap(q, 'ext', 'UR7'); await tap(q, 'ext', 'UR6');
  await q.evaluate(() => document.querySelector('[data-sec="ext"]').scrollIntoView({ block: 'start' })); await W(400);
  s = await q.evaluate(() => { const sec = document.querySelector('[data-sec="ext"]'), hh = sec.querySelector('h2'), sel = sec.querySelector('[data-sgasst]').getBoundingClientRect(), r = sec.getBoundingClientRect();
    return { fit: hh.scrollWidth <= hh.clientWidth + 2, inCard: sel.left >= r.left - 1 && sel.right <= r.right + 1, wide: document.documentElement.scrollWidth <= innerWidth + 2, who: [getUnitDoctor('ext', 'LL7'), getUnitDoctor('ext', 'UR7'), getUnitDoctor('ext', 'UR6')] } });
  ok(s.fit && s.inCard && s.wide && s.who[0] === SA && s.who[1] === AK && s.who[2] === AK, 'phone: menu inside the card, no sideways scroll, both doctors marked', s);
  await q.evaluate(() => { const e = document.querySelector('[data-sec="ext"]'); e.scrollIntoView({ block: 'start' }); scrollBy(0, -130) }); await W(300); await q.screenshot({ path: (process.env.OUT || '.') + '/td4c-card-doctors-390.png' });
  await q.context().close();
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
