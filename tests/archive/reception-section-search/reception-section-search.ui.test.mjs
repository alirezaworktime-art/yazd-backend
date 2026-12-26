// reception-section-search.ui.test.mjs: reception quick search inside a section shows that section's own full cards (with ترخیص and every other button), beyond the row cap;
// a patient who is not in the section comes from the archive under the box, with the normal buttons; clearing the search brings the section back unchanged. Fake data only.
// Run: WORKER=<bundle> node reception-section-search.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start();
const pre = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); return id };
const operated = async nm => { const id = await pre(nm); await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 90000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); await h.surg(id, nm, true); return id };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vw = 1400) => { const c = await br.newContext({ viewport: { width: vw, height: 950 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage();
  p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss()); p.ACTS = [];
  p.on('request', r => { if (r.method() === 'POST') { try { p.ACTS.push(JSON.parse(r.postData() || '{}').action) } catch (e) {} } });
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3200); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const search = async (p, q) => { await p.fill('#rS', q); await W(700) };
// what the open section shows: visible cards (name + buttons), hidden sections, the list under the box
const view = p => p.evaluate(() => { const vis = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const cards = [...document.querySelectorAll('#rAll .item, #rAll .mqi')].filter(vis).map(c => ({ nm: ((c.querySelector('.nm') || c).textContent || '').trim(), list: (c.closest('.list,#myq') || {}).id || '', btn: [...c.querySelectorAll('button,a.btn')].filter(vis).map(b => b.textContent.trim()) }));
  const res = $('rSRes'); return { tile: activeTile, on: document.body.classList.contains('rsqon'), cards, more: [...document.querySelectorAll('#rAll .capmore,#rAll [data-tall]')].filter(vis).length,
    res: vis(res) ? res.innerText.replace(/\s+/g, ' ').trim() : '', resRows: [...res.querySelectorAll('.qrow')].map(r => r.querySelector('button').childNodes[0].textContent.trim()), rsqx: document.querySelectorAll('.rsqx').length } });
try {
  // ---------- data: 33 patients operated today (the discharge list draws 30 at first), one waiting for an appointment, one at reception today
  const SD = []; for (let i = 1; i <= 33; i++) SD.push(await operated('بیمار ترخیص ' + String(i).padStart(2, '0')));
  const bk = await pre('مریم نوبتی');
  const rc = await h.add('کاوه پذیرشی');
  const p = await login('staff');
  ok(await p.evaluate(() => typeof hideNonMatchingCards === 'function'), 'hideNonMatchingCards in the page');
  await p.evaluate(() => openRoleTile('sdone')); await W(1500);
  let v = await view(p); const sdCards = v.cards.filter(c => c.list === 'sdList');
  ok(v.tile === 'sdone' && sdCards.length === 30 && v.more === 1 && !v.on, 'without search: the discharge list shows 30 cards and «نمایش … مورد دیگر»', { n: sdCards.length, more: v.more });
  const shown = new Set(sdCards.map(c => c.nm)); const far = (await p.evaluate(() => listUndischargedPatients().map(x => x.name))).find(n => !shown.has(n));
  ok(!!far, 'one operated patient is beyond the first 30 cards', far);
  // ---------- search the patient beyond the cap: its own discharge card with every button
  const before = p.ACTS.length;
  await search(p, far); v = await view(p);
  const c1 = v.cards.filter(c => c.list === 'sdList');
  ok(v.on && c1.length === 1 && c1[0].nm === far, 'searching that name in «جراحی‌شده‌ی امروز» shows its own discharge card only', v.cards);
  ok(c1[0] && c1[0].btn.some(b => /ترخیص/.test(b)) && c1[0].btn.some(b => /ثبت تحویل نسخه/.test(b)) && c1[0].btn.includes('پرونده') && c1[0].btn.includes('تماس'), 'the card has «ثبت تحویل نسخه و ترخیص» (rcp1: no printing), «ثبت تحویل نسخه», «تماس» and «پرونده»', c1[0]);
  ok(v.more === 0 && v.cards.length === 1 && v.res === '' && !v.resRows.length, 'no «more» button and no list under the box while the section has the patient', v);
  ok(p.ACTS.slice(before).every(a => a === 'queue' || a === 'ping' || a === 'nt3'), 'searching sends nothing to the server but the usual poll (and the read-only nt3 note counts)', p.ACTS.slice(before));
  // the card works as usual and stays filtered after its redraw
  const fid = await p.evaluate(nm => listUndischargedPatients().find(x => x.name === nm).id, far);
  await p.check(`[data-sdcare="${fid}"]`); await W(700); v = await view(p);
  ok(v.cards.length === 1 && v.cards[0].nm === far && await p.evaluate(id => document.querySelector(`[data-sdcare="${id}"]`).checked, fid), 'ticking «توضیح دادم» redraws the list; still only that card, ticked', v.cards);
  // by mobile and by national id
  const P = await p.evaluate(id => { const x = queueItems.find(v => v.id === id) || {}; return { phone: x.phone, nid: x.nid } }, fid);
  for (const [q, what] of [[P.phone, 'mobile'], [P.nid, 'national id']]) { if (!q) { ok(false, 'fake ' + what + ' exists'); continue }
    const want = await p.evaluate(([q, k]) => listUndischargedPatients().filter(x => toEnglishDigits(x[k] || '').includes(q)).map(x => x.name).sort(), [q, what === 'mobile' ? 'phone' : 'nid']);
    await search(p, q); v = await view(p); const got = v.cards.map(c => c.nm).sort();
    ok(want.includes(far) && J(got) === J(want) && v.more === 0, 'search by ' + what + ' shows exactly the discharge cards with that ' + what + ' (fake data share it: ' + want.length + ')', { want: want.length, got: got.length }) }
  // a name shared by many: all of them, beyond the cap
  await search(p, 'بیمار ترخیص'); v = await view(p); ok(v.cards.filter(c => c.list === 'sdList').length === 33 && v.more === 0, 'a common part of the name shows all 33 cards (cap lifted)', v.cards.length);
  // ---------- a patient of another section
  await search(p, 'مریم نوبتی'); v = await view(p);
  ok(v.cards.length === 0 && /^در این بخش نیست؛ در پرونده‌ها پیدا شد:/.test(v.res) && J(v.resRows) === J(['مریم نوبتی']) && ['ارجاع به پزشک…', 'نوبت', 'تماس', 'PDF'].every(b => v.res.includes(b)), 'a patient of another section: the line and her row with the normal buttons under the box (owner, 2026-12-26)', v);
  
  // keep the text and open «نوبت‌دهی»: her booking card with its buttons
  await p.evaluate(() => openRoleTile('surg')); await W(1500); v = await view(p);
  const bc = v.cards.filter(c => c.nm === 'مریم نوبتی');
  ok(v.tile === 'surg' && bc.length >= 1 && bc.every(c => c.btn.length > 0) && v.cards.every(c => c.nm === 'مریم نوبتی') && v.res === '', 'in «نوبت‌دهی» the same text shows her own cards with their buttons, nothing else', v);
  // reception tile: the patient at the front desk
  await p.evaluate(() => openRoleTile('plan')); await search(p, 'کاوه'); await W(800); v = await view(p);
  ok(v.cards.length === 1 && v.cards[0].nm === 'کاوه پذیرشی' && v.cards[0].list === 'rList' && v.cards[0].btn.length > 0, '«طرح درمان امروز»: the reception card with its buttons', v.cards);
  // nobody anywhere
  await search(p, 'ناموجود زز'); v = await view(p); ok(v.cards.length === 0 && v.res === 'بیماری پیدا نشد.' && !v.resRows.length, 'nobody anywhere: «بیماری پیدا نشد»', v.res);
  // ---------- clearing brings the section back exactly
  await p.evaluate(() => openRoleTile('sdone')); await search(p, ''); await W(800); v = await view(p);
  ok(!v.on && v.rsqx === 0 && v.cards.filter(c => c.list === 'sdList').length === 30 && v.more === 1 && v.res === '', 'clearing the box: 30 cards and «more» again, nothing hidden', { on: v.on, x: v.rsqx, n: v.cards.length, more: v.more });
  // clicking a row under the box clears the search too
  await p.evaluate(() => openRoleTile('q')); await W(1200); await search(p, 'مریم نوبتی'); v = await view(p);
  ok(v.tile === 'q' && !v.on && v.rsqx === 0 && v.resRows.includes('مریم نوبتی') && /ارجاع به پزشک/.test(v.res), '«صف من»: the patient-wide list as before, nothing filtered', v);
  await p.click('#rSRes .qrow button'); await W(1200); await p.evaluate(() => document.querySelectorAll('.sheet').forEach(s => { s.hidden = true }));
  v = await view(p); ok(!v.on && v.rsqx === 0 && await p.evaluate(() => $('rS').value) === '', 'choosing a row under the box clears the search and the filter', v);
  // archive tile: the old quick search is untouched
  await p.evaluate(() => openRoleTile('arch')); await W(800); ok(await p.evaluate(() => !document.body.classList.contains('rsqon')), 'outside reception sections the filter is off');
  // ---------- money and data untouched
  const pays = h.sql(`select count(*) n, sum(amount) s from pays`)[0]; ok(Number(pays.n) === 33 && Number(pays.s) === 33 * 90000000, 'payments unchanged (33 × 90,000,000)', pays);
  ok(h.sql(`select count(*) n from plans where json_valid(surg) and json_extract(surg,'$.dis') is not null`)[0].n === 0, 'nobody was discharged by searching');
  // ---------- phone
  const ph = await login('staff', 390); await ph.evaluate(() => openRoleTile('sdone')); await W(1200); await search(ph, far); v = await view(ph);
  ok(v.cards.length === 1 && await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'phone: the card alone, no sideways scroll', [v.cards.length, await ph.evaluate(() => [document.documentElement.scrollWidth, innerWidth])]);
  await search(ph, 'مریم نوبتی'); ok(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'phone: other-section list, no sideways scroll');
  if (process.env.SHOT) { await ph.screenshot({ path: process.env.SHOT + '-phone.png' }); await p.evaluate(() => openRoleTile('sdone')); await W(900); await search(p, far); await p.screenshot({ path: process.env.SHOT + '-desk.png' }) }
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', e.stack.slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
