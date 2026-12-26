// non-clinical-doctor-lists.ui.test.mjs (UI): names in the manager's «نه جراحی، نه پروتز» list (default آقای آسایش, آقای کارگر) are left out of the GBR doctors, the surgery section assistants, «سایر خدمات», the surgeon list and the prosthesis / lab doctor lists; a name already saved on a record stays; other lists (inventory) keep them; the settings field round-trips; screenshots desktop + phone.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const OUT = process.env.OUT || ''; let s; const NC = ['آقای آسایش', 'آقای کارگر'];
try {
  /* the clinic's lists hold both names, as on the live site */
  const cur = JSON.parse((h.sql(`select v from kv where k='settings'`)[0] || {}).v || '{}');
  const sv = await h.call('manager', 'settings', { settings: Object.assign({}, cur, { docs: ['دکتر اکبرپور', 'دکتر صادقی', 'پزشک کلینیک', ...NC], assts: ['دکتر صادقی', 'دکتر اکبرپور', ...NC] }) });
  ok(sv.ok !== false, 'clinic lists saved with both names', sv);
  const kv = JSON.parse(h.sql(`select v from kv where k='settings'`)[0].v); ok(JSON.stringify(kv.nonClin) === JSON.stringify(NC), 'server: the default «نه جراحی، نه پروتز» list is kept on save (آسایش، کارگر)', kv.nonClin);
  const id = await h.add('بیمار فهرست پزشک'); await h.plan(id, 'بیمار فهرست پزشک'); await h.confirm(id, 'بیمار فهرست پزشک', 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, 'بیمار فهرست پزشک', 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(h.sql(`select total from plans where id='${id}'`)[0].total), by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id });
  for (const [tag, vp] of [['desk', null], ['phone', { width: 390, height: 812 }]]) {
    const ps = await login('surgery', vp); await ps.evaluate(() => pollQueue(true)); await W(2000);
    await ps.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), id); await W(3000);
    s = await ps.evaluate(NC => { const has = L => NC.filter(n => (L || []).includes(n)); const x = PLAN_SECTIONS.find(v => v.id === 'ext');
      const sec = asstSel(x), opts = [...new DOMParser().parseFromString(sec, 'text/html').querySelectorAll('option')].map(o => o.value);
      return { gbr: has(listGbrDoctors(getGbrRows(), getGbrSurgeon())), pl9: has(listSurgeryDoctors()), sec: has(opts), dl: has([...document.querySelectorAll('#dlSgDoc option')].map(o => o.value)), pros: has(listDecisionDoctors()), inv: has(listAssistantDoctors()), secN: opts.length } }, NC).catch(e => ({ err: String(e) }));
    ok(s.gbr && !s.gbr.length && !s.pl9.length, tag + ': GBR / section doctors leave out آسایش and کارگر', s);
    const all = s;
    /* the drawn card: the menu of the surgeon's row and of a new, empty row */
    const menus = () => ps.evaluate(() => [...document.querySelectorAll('#gbrDoctors [data-gbr-doctor]')].map(x => ({ v: x.value, o: [...x.options].map(o => o.value).filter(Boolean) })));
    await ps.evaluate(() => { if (!document.querySelector('#gbrDoctors')) document.querySelector('[data-sgsec="gbr"]').click() }); await W(300); await ps.evaluate(() => document.querySelector('#gbrDoctors [data-gbr-add]').click()); s = await menus(); const sur = await ps.evaluate(() => getGbrSurgeon());
    ok(s.length === 2 && s[0].v === sur && s[0].o.includes(sur) && s[1].v === '' && s.every(m => m.o.length >= 2 && !m.o.some(n => NC.includes(n))), tag + ': the GBR menus of the surgeon and of an empty row leave them out', [sur, s]);
    s = all;
    ok(s.sec && !s.sec.length && s.secN >= 3, tag + ': the section assistant menu leaves them out (others stay)', s);
    ok(s.dl && !s.dl.length, tag + ': the surgeon suggestions leave them out', s);
    ok(s.pros && !s.pros.length, tag + ': the prosthesis doctor list leaves them out', s);
    ok(s.inv && s.inv.length === 2, tag + ': the settings list itself (inventory handoff) still has them', s);
    /* a record that already names one of them keeps the name */
    s = await ps.evaluate(() => { const x = PLAN_SECTIONS.find(v => v.id === 'ext'); surgeryDay.sa = Object.assign({}, surgeryDay.sa, { ext: 'آقای کارگر' }); const h = asstSel(x); return { kept: /value="آقای کارگر" selected/.test(h) } });
    ok(s.kept, tag + ': a section already saved with آقای کارگر still shows him (old records keep their names)', s);
    /* GBR split: an old count already given to one of them stays listed */
    await ps.evaluate(() => { const g = surgeryDay.s.gbr; applyGbrTotals(g, { n: 2, s: 0, by: { 'آقای آسایش': 1, [getGbrSurgeon()]: 1 }, sby: {} }); rerenderPlanSection('gbr') }); s = await menus();
    ok(s.length === 2 && s[1].v === 'آقای آسایش' && !s.some(m => m.o.includes('آقای کارگر')), tag + ': GBR units already given to آقای آسایش keep his row', s);
    if (OUT) { await ps.evaluate(() => { const g = document.querySelector('[data-sec="gbr"]') || document.querySelector('[data-sec="ext"]'); if (g) g.scrollIntoView({ block: 'start' }) }); await W(300); await ps.screenshot({ path: OUT + `/nonclin-surg-${tag}.png` }); }
    await ps.context().close();
    /* manager settings: the field shows the two names and fits the sheet */
    const pm = await login('manager', vp); await pm.evaluate(() => document.getElementById('tabSet').click()); await W(1500);
    s = await pm.evaluate(() => { const t = document.getElementById('set_nonclin'); if (!t) return { none: 1 }; t.scrollIntoView({ block: 'center' }); const r = t.getBoundingClientRect(), L = t.closest('label').getBoundingClientRect(); return { v: t.value, vis: r.width > 150 && r.height > 20, fit: r.right <= L.right + 1 && r.left >= L.left - 1 && document.documentElement.scrollWidth <= innerWidth + 2, lbl: t.closest('label').textContent.slice(0, 40) } });
    ok(s.v === NC.join('\n') && s.vis && s.fit, tag + ': settings field «نه جراحی، نه پروتز» shows آسایش and کارگر, inside the sheet', s);
    if (OUT) { await W(300); await pm.screenshot({ path: OUT + `/nonclin-settings-${tag}.png` }); }
    await pm.context().close(); }
  /* the manager clears the list → both names come back on the surgery lists */
  const cur2 = JSON.parse(h.sql(`select v from kv where k='settings'`)[0].v); await h.must('manager', 'settings', { settings: Object.assign({}, cur2, { nonClin: [] }) });
  ok(JSON.stringify(JSON.parse(h.sql(`select v from kv where k='settings'`)[0].v).nonClin) === '[]', 'server: an emptied list stays empty (no default comes back)');
  const p2 = await login('surgery'); s = await p2.evaluate(() => listSurgeryDoctors()); ok(s.includes('آقای آسایش') && s.includes('آقای کارگر'), 'after the manager empties the list, both names are offered again', s); await p2.context().close();
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
