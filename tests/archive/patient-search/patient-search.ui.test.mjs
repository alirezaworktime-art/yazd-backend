// patient-search.ui.test.mjs: every patient box of the page finds a patient by file number, name, national id and mobile, in every way they are typed;
// the manager finds by a whole national id or mobile without seeing them. Fake data only. SHOT=<folder> keeps screenshots. Run: WORKER=<bundle> node patient-search.ui.test.mjs
import { createRequire } from 'node:module'; import { DatabaseSync } from 'node:sqlite';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vw = 1366) => { const c = await br.newContext({ viewport: { width: vw, height: vw < 500 ? 844 : 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage();
  p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3200);
  await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const shot = async (p, n) => { if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/' + n + '.png' }) };
const rows = (p, sel) => p.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length).map(e => e.textContent.replace(/\s+/g, ' ').trim()), sel);
const type = async (p, sel, q, ms = 350) => { await p.fill(sel, q); await W(ms) };
/* the text of what can be typed fits in its box */
const fits = (p, sel) => p.evaluate(s => { const e = document.querySelector(s), g = getComputedStyle(e), f = getComputedStyle(e, '::placeholder'), x = document.createElement('span'); x.textContent = e.placeholder; x.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${f.fontWeight} ${f.fontSize} ${f.fontFamily}`; document.body.append(x); const w = x.offsetWidth; x.remove(); return w <= e.offsetWidth - parseFloat(g.paddingLeft) - parseFloat(g.paddingRight) - 2 }, sel);
const wide = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const NID = '0012345679', PH = '09130004417', N1 = 'علي يوسفي‌نژاد نمونه', N2 = 'مریم کریمی نمونه', N3 = 'سارا کاظمی کاغذی', N4 = 'پرویز سلیمی نمونه';
const FORMS = [['70123', 'file number'], ['۷۰۱۲۳', 'Persian digits'], ['٧٠١٢٣', 'Arabic digits'], ['علی یوسفی نژاد', 'space for the half-space'], ['نمونه یوسفی', 'last name first'], [NID, 'national id'], ['345679', 'part of the national id'],
  [PH, 'mobile'], ['9130004417', 'mobile without 0'], ['+989130004417', '+98'], ['00989130004417', '0098'], ['۰۹۱۳ ۰۰۰ ۴۴۱۷', 'mobile with spaces'], ['4417', 'last four digits']];
try {
  const p1 = await h.add(N1), p2 = await h.add(N2), p4 = await h.add(N4);
  for (const [id, n] of [[p1, N1], [p2, N2], [p4, N4]]) { await h.plan(id, n); await h.confirm(id, n, 'book') }
  { const tk = h.tasks(p2).find(t => t.kind === 'book'); await h.appt(p2, N2, 'surg', h.today(), tk.id) }
  await h.must('consultant', 'payAdd', { id: p4, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 90000000, by: 'م', note: '' }, sendId: uuid() });
  { const tk = h.tasks(p4).find(t => t.kind === 'book'); await h.appt(p4, N4, 'surg', h.today(), tk.id) } await h.must('staff', 'toSurgery', { id: p4 });
  await h.must('staff', 'fxFile', { id: p1, file: '70123' }); await h.must('staff', 'fxFile', { id: p2, file: '170123' }); await h.must('staff', 'fxFile', { id: p4, file: '555' });
  /* a paper file (its number is the paper one), a prosthesis case; the harness writes one national id and mobile for all: give each its own */
  { const d = new DatabaseSync(h.sql('pragma database_list')[0].file); d.exec('PRAGMA busy_timeout=5000'); const c = d.prepare('pragma table_info(plans)').all().map(x => x.name), o = d.prepare('select * from plans where id=?').get(p1);
    const x = { ...o, id: 'paper-1', name: N3, nid: '5544332211', queue: 'done', data: JSON.stringify({ h: { name: N3, nid: '5544332211', phone: '09155556677', pfile: '3300', arc: 1 } }), pros: JSON.stringify({ stage: 'heal', at: new Date().toISOString() }) };
    d.prepare(`INSERT INTO plans (${c.join(',')}) VALUES (${c.map(() => '?').join(',')})`).run(...c.map(k => x[k]));
    for (const [id, nid, ph] of [[p1, NID, PH], [p2, '4433221100', '09121112233'], [p4, '6677889900', '09123334455']]) d.prepare("UPDATE plans SET nid=?, data=json_set(data,'$.h.nid',?,'$.h.phone',?) WHERE id=?").run(nid, nid, ph, id);
    d.prepare("UPDATE plans SET pros=? WHERE id=?").run(JSON.stringify({ stage: 'heal', at: new Date().toISOString() }), p1); d.prepare("UPDATE appts SET phone='09121112233' WHERE plan=?").run(p2); d.prepare("UPDATE appts SET phone='09123334455' WHERE plan=?").run(p4); d.close() }

  // ---------- reception: archive, quick search, section, booking
  let p = await login('staff');
  await p.evaluate(() => openRoleTile('arch')); await W(1500);
  ok(await p.evaluate(() => $('q').placeholder) === 'شماره پرونده، نام، کد ملی یا موبایل', 'the archive box says what can be typed');
  for (const [q, what] of FORMS) { await type(p, '#q', q); const L = await rows(p, '#list .item .nm'); ok(L.length && L[0].startsWith(N1) && !L.includes(N4), 'archive: found by ' + what, L) }
  await type(p, '#q', '70123'); { const L = await rows(p, '#list .item .nm'); ok(L.length === 2 && L[0].startsWith(N1) && L[1].startsWith(N2), 'archive: the exact file number first', L) } await shot(p, 'archive-1366');
  for (const q of ['3300', '5544332211', '09155556677', 'کاظمی سارا']) { await type(p, '#q', q); const L = await rows(p, '#list .item .nm'); ok(L.length === 1 && L[0].startsWith(N3), 'archive: a paper file by ' + q, L) }
  await type(p, '#q', 'کسی نیست'); ok(/نتیجه‌ای پیدا نشد\./.test((await rows(p, '#list'))[0]), 'archive: nobody'); await type(p, '#q', '');
  await p.evaluate(() => openRoleTile('q')); await W(900);
  for (const [q, what] of FORMS) { await type(p, '#rS', q); const L = await rows(p, '#rSRes .qrow button:first-child'); ok(L.length && L[0].startsWith(N1), 'quick search: found by ' + what, L) }
  await p.evaluate(() => openRoleTile('surg')); await W(1200);
  for (const q of ['170123', '4433221100', '+989121112233', '2233', 'کریمی مریم']) { await type(p, '#rS', q, 600); const c = await rows(p, '#rAll .item .nm'), r = await rows(p, '#rSRes'); ok(c.length && c.every(x => x.startsWith(N2)) && !(r[0] || ''), 'inside a section: her own cards by ' + q, [c, r]) }
  for (const q of ['3300', '۰۹۱۵۵۵۵۶۶۷۷', '5544332211']) { await type(p, '#rS', q, 600); const c = await rows(p, '#rAll .item .nm'), r = (await rows(p, '#rSRes'))[0] || ''; ok(!c.length && r.startsWith('در این بخش نیست؛ در پرونده‌ها پیدا شد:') && r.includes(N3) && r.includes('ادامه‌ی درمان') && r.includes('نوبت'), 'inside a section: a patient of the archive with the buttons, by ' + q, [c, r]) }
  await shot(p, 'section-1366');
  /* 1112 is the file number of a patient outside the section and a part of the mobile of one inside it */
  await p.evaluate(id => { archiveFiles.find(x => x.id === id).fno = '1112'; queueItems.forEach(x => { if (x.id === id) x.fno = '1112' }) }, 'paper-1');
  for (const w of [1366, 390]) { await p.setViewportSize({ width: w, height: 900 }); await type(p, '#rS', '1112', 700); const c = await rows(p, '#rAll .item .nm'), r = (await rows(p, '#rSRes'))[0] || '', n = (await rows(p, '#rSRes .qrow')).length; ok(c.length && c.every(x => x.startsWith(N2)) && n === 1 && r.startsWith('در این بخش نیست؛ در پرونده‌ها پیدا شد:') && r.includes(N3) && await wide(p), 'inside a section: exactly this file number is shown though a card has it in its mobile (' + w + ')', [c, r]); await shot(p, 'section-exact-' + w) }
  /* 2233 is her own file number and a part of her own mobile: only her card, not «not in this section» */
  { const old = await p.evaluate(id => { const x = archiveFiles.find(x => x.id === id), v = x.fno; x.fno = '2233'; return v }, p2); await type(p, '#rS', '2233', 700); const c = await rows(p, '#rAll .item .nm'), r = (await rows(p, '#rSRes'))[0] || ''; ok(c.length && c.every(x => x.startsWith(N2)) && !r, 'inside a section: a file number that is also a part of her own mobile shows her card only', [c, r]); await p.evaluate(([id, v]) => { archiveFiles.find(x => x.id === id).fno = v }, [p2, old]) }
  await p.setViewportSize({ width: 1366, height: 900 }); await type(p, '#rS', '99999999', 600); ok((await rows(p, '#rSRes'))[0] === 'بیماری پیدا نشد.', 'inside a section: nobody anywhere'); await type(p, '#rS', '');
  await p.evaluate(() => openAppt({})); await W(700);
  for (const [q, what] of FORMS) { await type(p, '#ap_q', q); const L = await rows(p, '#apRes [data-appick]'); ok(L.length && L[0].startsWith(N1) && L[0].includes('پرونده ۷۰۱۲۳') && L[0].includes('۰۹۱۳۰۰۰۴۴۱۷'), 'booking: found by ' + what, L) }
  await shot(p, 'booking-1366'); await p.click('#apRes [data-appick]'); ok(await p.evaluate(() => appointmentDraft.phone) === PH, 'booking: the mobile of the file comes into the appointment'); await p.evaluate(() => { $('apSheet').hidden = true });
  /* win-back: the patient whose plan was accepted long ago */
  await p.evaluate(() => showView('wb')); await W(1200); await p.evaluate(a => { winBack.items = a; renderWinBackList() }, [{ kind: 'nosurg', id: p1, name: N1, phone: PH, nid: NID, fno: '70123', since: '2026-01-01' }, { kind: 'lost', id: p2, name: N2, phone: '09121112233', nid: '4433221100', fno: '888', since: '2026-01-01' }]);
  for (const [q, what] of FORMS) { await type(p, '#wbQ', q, 150); const L = await rows(p, '#wbList .nm'); ok(L.length === 1 && L[0] === N1, 'win-back: found by ' + what, L) } await shot(p, 'winback-1366');
  /* typing over an archive of thousands of files */
  { const ms = await p.evaluate(n => { const A0 = archiveFiles, o = A0[0]; archiveFiles = Array.from({ length: 6000 }, (_, i) => ({ ...o, id: 'm' + i, name: 'بیمار شماره ' + i, nid: String(6000000000 + i), phone: '0935' + (1000000 + i), fno: String(200000 + i) })); showView('list'); renderArchiveRows(archiveFiles);
      const T = []; for (const q of ['بیمار 59', '0935100', '2059', '6000005', 'نیست']) { $('q').value = q; const t = performance.now(); searchPatients(archiveFiles, q); T.push(performance.now() - t) } archiveFiles = A0; $('q').value = ''; renderList(); return Math.max(...T) }); ok(ms < 150, '6000 files: a search takes under 0.15 s', ms); console.log('page search ms', Math.round(ms)) }

  // ---------- surgery and prosthesis
  p = await login('surgery');
  await p.evaluate(() => openRoleTile('surg')); await W(1200); { await p.evaluate(id => { queueItems = queueItems.map(x => x.id === id ? { ...x, queue: 'done', wait: 1, fno: '555' } : x); renderSurgeryQueue() }, p4); const ph = await p.evaluate(() => $('qS').placeholder); ok(ph === 'شماره پرونده، نام، کد ملی یا موبایل', 'surgery box: what can be typed', ph) }
  if (await p.evaluate(() => !!$('qS').getClientRects().length)) for (const q of ['555', 'سلیمی پرویز', '6677889900', '+989123334455', '4455']) { await p.fill('#qS', q); const L = await p.evaluate(() => $('qWait').innerText); ok(L.includes(N4), 'surgery: found by ' + q, L) } else ok(false, 'the surgery box is on the page');
  await shot(p, 'surgery-1366'); await p.evaluate(() => showView('pday')); await W(1800);
  for (const [q, what] of FORMS) { await type(p, '#pdQ', q, 150); const t = await p.evaluate(() => $('viewPday').innerText); ok(t.includes(N1) && !t.includes(N3), 'prosthesis of the day: found by ' + what, t.slice(0, 300)) }
  await type(p, '#pdQ', '3300', 150); ok((await p.evaluate(() => $('viewPday').innerText)).includes(N3), 'prosthesis of the day: a paper file by its number'); await shot(p, 'pday-1366');

  // ---------- manager: whole numbers only, never shown
  p = await login('manager'); const sent = []; p.on('response', async r => { if (r.request().method() === 'POST') { try { sent.push(await r.text()) } catch (e) {} } });
  await p.evaluate(() => openRoleTile('arch')); await W(1500);
  ok(/کد ملی یا موبایل کامل/.test(await p.evaluate(() => $('q').placeholder)), 'manager: the box asks for the whole number');
  for (const q of ['70123', 'یوسفی علی', NID, PH, '+989130004417', '9130004417', '۰۰۱۲۳۴۵۶۷۹']) { await type(p, '#q', q, 1100); const L = await rows(p, '#list .item .nm'); ok(L.length >= 1 && L[0].startsWith(N1), 'manager, archive: found by ' + q, L) }
  /* the connection is lost for one search: the same number typed again is looked up again; a patient found before stays while the number is asked again */
  { let cut = true, slow = 0; const asks = []; const net = async r => { let q = {}; try { q = JSON.parse(r.request().postData() || '{}') } catch (e) {} if (q.action !== 'nt3' || q.op !== 'find') return r.fallback(); asks.push(q.q); if (cut) return r.abort(); if (slow) await W(slow); return r.fallback() };
    await p.route(h.url + '**', net); await type(p, '#q', ''); await type(p, '#q', '4433221100', 3000); const t1 = (await rows(p, '#list'))[0], n1 = asks.length; ok(t1.includes('اتصال به سرور برقرار نشد'), 'manager: a lost connection is said', t1); ok(n1 < 8, 'manager: a failed lookup is not repeated by itself', n1);
    cut = false; await type(p, '#q', ''); await type(p, '#q', '4433221100', 1300); { const L = await rows(p, '#list .item .nm'); ok(L.length === 1 && L[0].startsWith(N2), 'manager: the same number typed again finds the patient', L) }
    slow = 1200; const n2 = asks.length, now = await p.evaluate(() => { wholeNumberSearch.at -= 61000; renderList(); return [...document.querySelectorAll('#list .item .nm')].map(e => e.textContent.trim()) }); await W(300); ok(now.length === 1 && now[0].startsWith(N2) && asks.length === n2 + 1, 'manager: the found patient stays while the number is asked again', [now, asks.length - n2]);
    await W(1500); ok((await rows(p, '#list .item .nm'))[0].startsWith(N2), 'manager: and after the answer'); await p.unroute(h.url + '**', net); await type(p, '#q', PH, 1100) }
  { const t = await p.evaluate(() => $('viewList').innerText + $('list').innerHTML); ok(![NID, PH, '۰۰۱۲۳۴۵۶۷۹', '۰۹۱۳۰۰۰۴۴۱۷'].some(n => t.includes(n)), 'manager: the numbers are not on the page') }
  for (const q of ['4417', '0913000', '001234567']) { await type(p, '#q', q, 700); const L = await rows(p, '#list .item .nm'), t = (await rows(p, '#list'))[0]; ok(!L.length && t.includes('کد ملی یا موبایل را کامل بنویسید.'), 'manager: a part of a number finds nobody and says why (' + q + ')', t) } await shot(p, 'manager-1366');
  await p.evaluate(() => showView('pros')); await W(1500); for (const q of ['70123', PH, NID, 'یوسفی علی']) { await type(p, '#prQ', q, 1100); const t = await p.evaluate(() => $('prBoard').innerText + $('viewPros').innerText); ok(t.includes(N1) && !t.includes(N3), 'manager, prosthesis board: found by ' + q, t.slice(0, 300)) }
  await type(p, '#prQ', '4417', 500); ok((await p.evaluate(() => $('viewPros').innerText)).includes('کد ملی یا موبایل را کامل بنویسید.'), 'manager, prosthesis board: a part of a number'); await shot(p, 'manager-pros-1366');
  await p.evaluate(() => { showView('fin'); financeState.sec = 'xform'; renderFinancePanel() }); await W(2500);
  for (const q of ['70123', PH, NID]) { await p.evaluate(() => { if ($('fiSheet')) $('fiSheet').hidden = true }); await p.fill('#xf_q', q); await p.click('#xfOpen'); await W(1800); const t = await p.evaluate(() => !$('fiSheet') || $('fiSheet').hidden ? '' : $('fiSheet').innerHTML + [...document.querySelectorAll('#fiSheet input')].map(i => i.value).join('|')); ok(t.includes(N1) && ![NID, PH, '۰۰۱۲۳۴۵۶۷۹', '۰۹۱۳۰۰۰۴۴۱۷'].some(n => t.includes(n)), 'manager, entry form: opened by ' + q + ' without the numbers', t.length) } await shot(p, 'manager-form-1366');
  ok(sent.length > 5 && !sent.some(t => /"(nid|phone)":"[^"]*(0012345679|0913000|4417)/.test(t)), 'manager: no answer of the server had the two numbers', sent.filter(t => /"(nid|phone)":"[^"]*(0012345679|0913000|4417)/.test(t)).map(t => t.slice(0, 200)));

  // ---------- accounting: the entry form opens for the right patient only
  p = await login('accountant'); await p.evaluate(() => { showView('fin'); financeState.sec = 'xform'; renderFinancePanel() }); await W(2500);
  ok(await fits(p, '#xf_q'), 'accounting: the text of the box fits'); const open = async q => { await p.evaluate(() => { if ($('fiSheet')) $('fiSheet').hidden = true; const m = $('finMsg'); if (m) m.textContent = '' }); await p.fill('#xf_q', q); await p.click('#xfOpen'); await W(1500); return p.evaluate(() => ({ open: !!$('fiSheet') && !$('fiSheet').hidden, t: !$('fiSheet') || $('fiSheet').hidden ? '' : ($('fiSheet').innerText + [...document.querySelectorAll('#fiSheet input')].map(i => i.value).join('|')), m: ($('finMsg') || {}).textContent || '', e: ($('toast') || document.querySelector('.toast') || {}).textContent || '' })) };
  for (const q of ['70123', '۷۰۱۲۳', NID, PH, '+989130004417', 'یوسفی علی']) { const r = await open(q); ok(r.open && r.t.includes(N1) && !/Cannot read/.test(r.e + r.m), 'accounting: the form of the right patient by ' + q, r) }
  for (const q of ['4417', '0123', '99999']) { const r = await open(q); ok(!r.open && r.m.includes('بیمار پیدا نشد'), 'accounting: a part of a number opens nobody (' + q + ')', r) }
  { const r = await open('نمونه'); ok(!r.open && r.m.includes('از لیست انتخاب کنید'), 'accounting: a name of several patients asks to choose', r) } await p.evaluate(() => window.scrollTo(0, 0)); await shot(p, 'accounting-1366');
  { const o = await p.evaluate(() => [...document.querySelectorAll('#xfPl option')].map(x => x.value).find(v => v.includes('پرونده 70123'))); ok(!!o && o.includes(NID) && o.includes(PH), 'accounting: a line of the list has the name and the numbers', o); const r = await open(o); ok(r.open && r.t.includes(N1), 'accounting: choosing a line opens its form', r) }
  await p.evaluate(() => { $('fiSheet').hidden = true; financeState.inv = null }); await p.click('#fiNew'); await W(1200); ok(await fits(p, '#fi_pn'), 'invoice: the text of the box fits'); await shot(p, 'invoice-empty-1366');
  for (const q of ['70123', NID, '+989130004417']) { await p.fill('#fi_pn', q); await p.evaluate(() => readInvoiceForm()); await W(500); const v = await p.evaluate(() => [financeState.inv.plan, financeState.inv.pname]); ok(v[0] === p1 && v[1] === N1, 'invoice: the patient by ' + q, v); await p.evaluate(() => { const v = financeState.inv; v.plan = ''; v.pname = ''; v.nid = ''; v.lines = []; renderInvoiceForm() }) }
  await p.fill('#fi_pn', 'مهمان بیرونی'); { const v = await p.evaluate(() => { readInvoiceForm(); return [financeState.inv.plan, financeState.inv.pname] }); ok(!v[0] && v[1] === 'مهمان بیرونی', 'invoice: a new name stays a new name', v) } await shot(p, 'invoice-1366');

  // ---------- phone
  p = await login('staff', 390); await p.evaluate(() => openRoleTile('arch')); await W(1500); await type(p, '#q', '70123'); ok(await wide(p), 'phone: archive without sideways scroll'); await shot(p, 'archive-390'); await type(p, '#q', ''); await shot(p, 'archive-empty-390');
  await p.evaluate(() => openRoleTile('surg')); await W(1200); await type(p, '#rS', '3300', 700); ok(await wide(p) && (await rows(p, '#rSRes'))[0].includes(N3), 'phone: section search without sideways scroll'); await shot(p, 'section-390');
  await p.evaluate(() => { $('rS').value = ''; openAppt({}) }); await W(600); await shot(p, 'booking-empty-390'); await type(p, '#ap_q', '4417'); ok(await wide(p), 'phone: booking without sideways scroll'); await shot(p, 'booking-390');
  p = await login('manager', 390); await p.evaluate(() => openRoleTile('arch')); await W(1500); ok(await fits(p, '#q'), 'phone, manager: the text of the box fits'); await shot(p, 'manager-empty-390'); await type(p, '#q', '4417', 600); ok(await wide(p), 'phone: manager without sideways scroll'); await shot(p, 'manager-390');
  p = await login('accountant', 390); await p.evaluate(() => { showView('fin'); financeState.sec = 'xform'; renderFinancePanel() }); await W(2500); ok(await wide(p) && await fits(p, '#xf_q'), 'phone: accounting without sideways scroll'); await shot(p, 'accounting-390');
  for (const role of ['accountant', 'manager']) { p = await login(role, 390); await p.evaluate(() => { showView('fin'); financeState.sec = 'inv'; renderFinancePanel() }); await W(2500); ok(await wide(p) && await fits(p, '#fiQ'), 'phone, invoice list, ' + role + ': the text of the box fits', await p.evaluate(() => $('fiQ') && $('fiQ').placeholder)); await shot(p, 'invoices-' + role + '-390') }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', e.stack.slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
