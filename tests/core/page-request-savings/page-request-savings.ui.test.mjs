// page-request-savings.ui.test.mjs (page + server, a made-up clinic of some 300 files): the page does not ask, send or draw the same thing twice,
// and what it shows stays as fresh as before while somebody else writes.
// live poll: a change that is not on this screen costs a short answer; the booked-visits list still gets it; a slow answer is used, not thrown away, but does not hold up background work
// surgery sheet: one «get» per opening, the stock list only when it changed · accountant: one list of files after a reload · archive: one «get» per file
// reception tiles: «صف من» is counted once per draw · section search draws only the open section without a limit · surgery day: today's sessions once at login
import { createRequire } from 'node:module'; import { DatabaseSync } from 'node:sqlite';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const day = n => new Date(Date.now() + n * 864e5 + 3.5 * 36e5).toISOString().slice(0, 10);
/* RQ: every request of the page: action, body, bytes of the answer */
const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss());
  const RQ = []; p.on('requestfinished', async r => { const b = r.postData() || '', m = b.match(/"action":"(\w+)"/); if (!m) return; const o = { a: m[1], b, n: 0 }; RQ.push(o); try { o.n = (await (await r.response()).body()).length } catch (e) { } });
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await p.waitForFunction(() => !!currentRole, null, { timeout: 20000 }); await W(2500); return { c, p, RQ } };
const cnt = (RQ, a, k = 0) => RQ.slice(k).filter(r => r.a === a).length, bytes = (RQ, a, k = 0) => RQ.slice(k).filter(r => r.a === a).reduce((s, r) => s + r.n, 0);
const until = async (f, ms = 12000) => { for (let t = Date.now(); Date.now() - t < ms; await W(150)) if (await f()) return true; return false };
const poke = (p, f, a) => p.evaluate(f, a);
const visit = (id, name, n, time = '09:00') => h.must('staff', 'apptSave', { appt: { plan: id, name, phone: '09131234567', day: day(n), time, dur: '30', kind: 'visit', doc: '', note: '', by: 'منشی', onl: '0' }, aid: '', task: '', sendId: A.uuid() });
try {
  /* ---- the clinic: one patient of every kind through the real flow, then copies of them ---- */
  const w = await h.add('الگوی صف'), b = await h.add('الگوی نوبت'), s = await h.add('الگوی جراحی'), f = await h.add('بیمار برگه'), f2 = await h.add('بیمار دوم برگه');
  for (const [id, n] of [[b, 'الگوی نوبت'], [s, 'الگوی جراحی'], [f, 'بیمار برگه'], [f2, 'بیمار دوم برگه']]) { await h.plan(id, n); await h.confirm(id, n); if (id !== b) { await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 90000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }) } }
  await h.surg(s, 'الگوی جراحی');
  { const d = new DatabaseSync(h.sql('pragma database_list')[0].file), F = 'مریم علی زهرا حسین فاطمه محمد نرگس رضا سارا امیر'.split(' '), L = 'کاظمی رضایی محمدی احمدی حسینی کریمی موسوی جعفری صادقی رحیمی'.split(' ');
    const put = (t, r) => d.prepare(`insert into ${t} (${Object.keys(r).join(',')}) values (${Object.keys(r).map(() => '?').join(',')})`).run(...Object.values(r)), rows = (t, q) => d.prepare(`select * from ${t} where ${q}`).all();
    d.exec('begin'); let k = 0;
    for (const [id, n] of [[w, 25], [b, 120], [s, 170]]) { const P = rows('plans', `id='${id}'`)[0], T = rows('tasks', `plan='${id}'`), Y = rows('pays', `plan='${id}'`);
      for (let i = 0; i < n; i++) { const nid = A.uuid(), nm = F[k % 10] + ' ' + L[(k * 7 >> 2) % 10] + ' ' + k, cp = r => { const o = Object.assign({}, r, { id: A.uuid(), plan: nid }); if ('name' in o) o.name = nm; if ('phone' in o) o.phone = '0913' + String(2000000 + k); return o }; k++;
        const D = JSON.parse(P.data); if (D.h) Object.assign(D.h, { name: nm, phone: '0913' + String(2000000 + k), nid: String(1200000000 + k), file: String(7000 + k) });
        const o = Object.assign({}, P, { id: nid, name: nm, nid: String(1200000000 + k), data: JSON.stringify(D) }); if (id === s && i > 25) { o.surg = JSON.stringify(Object.assign(JSON.parse(P.surg), { dis: { at: '2026-01-01T08:00:00Z' } })) } put('plans', o);
        for (const t of T) { const q = cp(t); if (!q.done) q.due = day(-(i % 9)); put('tasks', q) }
        for (const y of Y) put('pays', cp(y));
        if (i % 4 === 0) for (const [kind, n2] of [['uncover', 0], ['suture', 1], ['impr', 0]]) put('appts', Object.assign({}, { id: A.uuid(), plan: nid, name: nm, phone: '09132000000', day: day(n2), time: String(8 + i % 11).padStart(2, '0') + ':15', dur: '30', kind, st: 'set', created: new Date().toISOString() })) } }
    d.exec(`commit; update kv set v='${Date.now()}' where k='qver'`); d.close() }
  await h.call('staff', 'queue', { ver: '' }); await W(300);

  /* ---- reception ---- */
  { const { c, p, RQ } = await login('staff'); await until(() => poke(p, () => queueItems.length > 20 && listLoaded)); await W(1500);
    const n0 = await poke(p, () => queueItems.length), b0 = JSON.stringify(await h.must('staff', 'queue', { ver: '' })).length; ok(n0 > 100 && b0 > 200000, 'reception has a cartable worth saving', { n0, b0 });
    /* three changes of other people that are not on this screen */
    let k = RQ.length; await poke(p, () => { window.__n = 0; const r = renderTasks; window.renderTasks = function () { window.__n++; return r.apply(this, arguments) } });
    for (let i = 0; i < 3; i++) { await visit(w, 'الگوی صف', 40 + i); await W(3400) }
    ok(cnt(RQ, 'queue', k) >= 2 && bytes(RQ, 'queue', k) < 3000 && !(await poke(p, () => __n)), 'three bookings far away: short answers, nothing drawn again', { polls: cnt(RQ, 'queue', k), bytes: bytes(RQ, 'queue', k), drawn: await poke(p, () => __n) });
    { const v = h.sql("select v from kv where k='qver'")[0].v; ok(await until(() => poke(p, v => queueVersion.startsWith(v), v)), 'the page takes the new version over', { v, q: await poke(p, () => queueVersion) }) }
    /* a change that is on this screen */
    const nw = await h.add('تازه از ایستگاه دیگر'); ok(await until(() => poke(p, id => queueItems.some(x => x.id === id) && $('viewRecep').textContent.includes('تازه از ایستگاه دیگر'), nw), 9000), 'a patient added by somebody else is on the screen with the next poll');
    /* «نوبت‌های داده‌شده» lists 90 days: a far booking is not in the live answer, but must appear there as before */
    await poke(p, () => openRoleTile('bkd')); await W(2500); await visit(w, 'نوبت دور همکار', 50);
    ok(await until(() => poke(p, () => $('bkdList').textContent.includes('نوبت دور همکار') || bookedAppointments.items.some(a => a.name === 'نوبت دور همکار')), 9000), 'the booked-visits list gets a far booking of somebody else with the next poll', await poke(p, () => ({ v: bookedAppointments.ver, q: queueVersion })));
    { const n = await poke(p, () => { const d = x => Number(toEnglishDigits(String(x || '')).replace(/\D/g, '')); return { list: bookedAppointments.items.length, tile: d((document.querySelector('.htile[data-tile="bkd"] .hn') || {}).textContent), head: d((document.querySelector('.tilehd .tnow') || {}).textContent), chip: d((document.querySelector('[data-bkdf="all"] b') || {}).textContent) } });
      ok(n.list > 0 && n.tile === n.list && n.head === n.list && n.chip === n.list, 'the tile, its heading and the chip count the same booked visits as the loaded list', n) }
    /* waiting times and late visits are drawn again at least every minute while others work */
    await poke(p, () => { openRoleTile('q'); window.__q = 0; const r = renderMyQueue; window.renderMyQueue = function () { window.__q++; return r.apply(this, arguments) }; const N = Date.now; window.__N = N; Date.now = () => N() + 61000 }); await visit(w, 'الگوی صف', 51);
    ok(await until(() => poke(p, () => __q > 0), 9000), '«صف من» (minutes late, waiting times) is drawn again when a minute passed'); await poke(p, () => { Date.now = __N });
    /* a forced poll that met a running one still gets the full answer */
    k = RQ.length; await poke(p, () => { queuePollBusy = true; pollQueue(true); queuePollBusy = false }); await visit(w, 'الگوی صف', 52); await until(() => cnt(RQ, 'queue', k) >= 2, 9000); await W(300);
    ok(bytes(RQ, 'queue', k) > 60000, 'after a refresh was asked for while a poll ran, the next change brings the full cartable', bytes(RQ, 'queue', k));

    /* tiles: the rows of «صف من» are built once per draw only */
    const R = await poke(p, () => { const o = {}, g = listMyQueueItems, t = renderTiles; let n = 0, d = 0; window.listMyQueueItems = function () { n++; return g.apply(this, arguments) }; window.renderTiles = function () { d++; return t.apply(this, arguments) };
      const f = (k, fn) => { n = d = 0; fn(); o[k] = n - d }; f('unc', () => openRoleTile('unc')); f('chk', () => openRoleTile('chk')); f('title', () => updateAppBarTitle()); f('tiles', () => renderTiles()); window.listMyQueueItems = g; window.renderTiles = t;
      o.badge = document.querySelector('.htile[data-tile="q"] .hn').textContent; o.real = formatNumber(listMyQueueItems().length); o.head = document.querySelector('.tilehd h2').textContent; o.t = document.querySelector('.appbar .brand h1').textContent; return o });
    ok(R.unc <= 0 && R.chk <= 0 && R.tiles === 0 && R.title === 0, 'a tile click builds the rows of «صف من» only once for each draw of the tiles, the title timer never', R);
    ok(R.badge === R.real && /چکاپ و بخیه/.test(R.head) && R.t === 'چکاپ و بخیه', 'the count on the tile, the heading and the title are right', R);

    /* badges: every task card of a patient with a balance carries it, no other card does */
    { const v = await poke(p, async () => { openRoleTile('fol'); await new Promise(r => setTimeout(r, 900)); const T = {}; receptionTasks.forEach(t => T[t.id] = t.plan); let on = 0, wrong = 0; document.querySelectorAll('#rAll .item.task').forEach(e => { const b = [...e.querySelectorAll('[data-tdone],[data-tbook],[data-tid]')].map(x => T[x.dataset.tdone || x.dataset.tbook || x.dataset.tid]).find(Boolean); if (!b) return; const has = !!e.querySelector('.rcmb'), want = !!patientBalanceState.bal[b]; if (has !== want) wrong++; else if (has) on++ }); return { on, wrong } });
      ok(v.on > 20 && !v.wrong, 'the balance badges are on the right cards', v) }

    /* section search */
    const S = await poke(p, async () => { const w = ms => new Promise(r => setTimeout(r, ms)), type = async (t, q) => { rS.value = ''; rS.dispatchEvent(new Event('input', { bubbles: true })); openRoleTile(t); await w(400); rS.focus(); rS.value = q; rS.dispatchEvent(new Event('input', { bubbles: true })); await w(700) };
      const seen = () => listSearchedSections().flatMap(s => [...s.querySelectorAll('.list .item')].filter(e => e.offsetParent).map(e => (e.querySelector('.nm') || e).textContent.trim()));
      const rows = id => $(id).querySelectorAll('.item').length, o = {};
      openRoleTile('fol'); await w(400); o.bk0 = rows('bkList');
      await type('unc', 'رضایی'); o.unc = seen(); o.uncAll = receptionTasks.filter(t => !t.done && t.kind === 'uncover' && t.name.includes('رضایی') && countDaysBetween(t.due, getTehranDayIso()) <= 3650).map(t => t.name); o.bk1 = rows('bkList');
      await type('surg', 'محمدی'); o.surg = seen(); o.surgAll = receptionTasks.filter(t => !t.done && t.kind === 'book' && t.name.includes('محمدی')).map(t => t.name);
      openRoleTile('chk'); await w(700); o.chk = seen(); o.chkBad = o.chk.filter(x => !x.includes('محمدی')); o.chkAll = receptionTasks.filter(t => !t.done && t.kind === 'suture' && t.name.includes('محمدی')).map(t => t.name);
      await type('chk', '۰۹۱۳۲۰۰'); o.ph = seen().length;
      rS.value = ''; rS.dispatchEvent(new Event('input', { bubbles: true })); await w(500); o.bk2 = rows('bkList'); return o });
    ok(S.uncAll.every(n => S.unc.some(x => x.includes(n))) && S.unc.length && S.unc.every(x => x.includes('رضایی')), 'search in «انکاوری»: every patient of the section with that name and only those', { a: S.unc.length, b: S.uncAll.length, x: S.unc.slice(0, 3) });
    ok(S.surgAll.length > 3 && S.surgAll.every(n => S.surg.some(x => x.includes(n))) && S.surg.every(x => x.includes('محمدی')), 'search in «نوبت جراحی»: beyond the 30-row limit too', { a: S.surg.length, b: S.surgAll.length });
    ok(S.chkAll.length > 3 && S.chkAll.every(n => S.chk.some(x => x.includes(n))) && !S.chkBad.length, 'another tile with the text still in the box: that section is searched in full', { a: S.chk.length, b: S.chkAll.length, x: S.chkBad.slice(0, 3) });
    ok(S.bk0 === 30 && S.bk1 === 30 && S.bk2 === 30, 'the sections that are not open keep their 30-row limit', { a: S.bk0, b: S.bk1, c: S.bk2 });

    /* a file read for the archive buttons (open, PDF, e-mail) */
    k = RQ.length; const F = await poke(p, async id => { const r = await fetchRecord(id), j = await api('get', { id }); return { a: JSON.stringify(r.pays), b: JSON.stringify(j.pays), n: (r.pays || []).length } }, s); await W(300);
    ok(cnt(RQ, 'get', k) === 2 && F.a === F.b && Array.isArray(JSON.parse(F.a)), 'fetchRecord: one «get» with the same payments (+ the test\'s own)', { n: cnt(RQ, 'get', k), F: F.n });
    await c.close() }

  /* ---- a slow answer ---- */
  { const { c, p, RQ } = await login('staff'); await until(() => poke(p, () => queueItems.length > 20)); let slow = 0;
    await p.route(h.url, async r => { if (/"action":"queue"/.test(r.request().postData() || '')) { slow++; await W(5500) } await r.continue().catch(() => { }) });
    const id = await h.add('بیمار روی خط کند'); ok(await until(() => poke(p, id => queueItems.some(x => x.id === id), id), 14000), 'an answer that takes 5.5 s is used: the new patient is on the screen', { slow, live: await poke(p, () => $('rLive').textContent) });
    /* background work (a plan on its way, the images of an open sheet) does not wait for the whole slow poll */
    await p.unroute(h.url); await p.route(h.url, async r => { if (/"action":"queue"/.test(r.request().postData() || '')) await W(10000); await r.continue().catch(() => { }) }); await visit(id, 'بیمار روی خط کند', 60);
    await until(() => poke(p, () => !!requestQueue.cur && requestQueue.cur.prio === 'poll' && Date.now() - requestQueue.cur.at < 1000)); const t = await poke(p, async id => { const t0 = Date.now(); await api('get', { id }, { prio: 'bg' }); return Date.now() - t0 }, id);
    ok(t < 6500, 'a background read behind a poll that hangs starts after 4 s at the latest', t);
    await c.close() }

  /* ---- surgery ---- */
  { const { c, p, RQ } = await login('surgery'); await until(() => poke(p, () => queueItems.length > 0)); ok(cnt(RQ, 'surgEditList') === 1, 'login: today\'s sessions are asked for once', cnt(RQ, 'surgEditList'));
    ok(await poke(p, () => $('m42dBox') && !$('m42dBox').hidden && $('m42dBox').textContent.includes('الگوی جراحی')), 'and shown');
    const open = id => poke(p, id => openSurg(queueItems.find(x => x.id === id)), id), leave = () => poke(p, () => { surgeryDay.dirty = false; showView('queue') });
    const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const file = (id, name) => { const d = new DatabaseSync(h.sql('pragma database_list')[0].file); d.prepare("insert into files (id,plan,kind,name,mime,size,thumb,note,at,by,del) values (?,?,'opg',?,'image/png',70,?,'',?,'منشی',0)").run(A.uuid(), id, name, px, new Date().toISOString()); d.close() };
    file(f, 'یک.png'); h.sql(`update plans set photo='${px}' where id='${f}'`);
    const seen = () => poke(p, () => ({ strip: document.querySelectorAll('#viewSurg .q6strip .q6it').length, btn: (document.querySelector('#viewSurg [data-a9pick]') || {}).textContent || '', photo: !$('sgPhoto').hidden && !!$('sgPhoto').src }));
    let k = RQ.length; await open(f); await W(1500); let v = await seen();
    ok(cnt(RQ, 'get', k) === 1, 'opening the surgery sheet: one «get»', RQ.slice(k).map(r => r.a)); ok(v.strip === 1 && /\(۱\)/.test(v.btn) && v.photo, 'with the photo, the x-ray button and the strip', v);
    await leave(); await W(700); file(f, 'دو.png'); k = RQ.length; await open(f); await W(1500); v = await seen();
    ok(cnt(RQ, 'get', k) === 1 && v.strip === 2 && /\(۲\)/.test(v.btn), 'opened again: one «get», with the image added meanwhile', { r: RQ.slice(k).map(r => r.a), v });
    ok(bytes(RQ, 'invGet', k) < 300, 'the stock list is not sent again while the stock did not change', bytes(RQ, 'invGet', k));
    await leave(); await W(500); { const it = h.sql("select id, qty from inv_items where kind='fix' limit 1")[0]; await h.must('inventory', 'invMove', { type: 'in', item: it.id, n: 7, note: 'خرید', sendId: A.uuid() }); k = RQ.length; await open(f2); await W(2500);
      ok(await poke(p, x => Number((inventoryState.items.find(i => i.id === x.id) || {}).qty) === Number(x.qty) + 7, it), 'stock received by the store meanwhile is in the sheet', bytes(RQ, 'invGet', k)); v = await seen(); ok(v.strip === 0 && !v.btn && !v.photo, 'another patient: nothing of the first one', v) }
    /* quick switch between two patients: each gets its own images */
    k = RQ.length; await poke(p, a => { surgeryDay.dirty = false; openSurg(queueItems.find(x => x.id === a[0])); surgeryDay.dirty = false; openSurg(queueItems.find(x => x.id === a[1])) }, [f, f2]); await W(1500); v = await seen(); ok(v.strip === 0 && !v.btn && !v.photo, 'two patients opened one after the other: the second keeps its own', v);
    await leave(); await W(600);
    /* a session recorded on this page is in the list at once */
    await poke(p, id => { window.__s = api('ping') }, 0); k = RQ.length; await poke(p, async ([id, q]) => { await loadSameDaySessions(true); await api('surgSave', JSON.parse(q)); showView('surg'); showView('queue') }, [f, (() => { const q = JSON.parse(JSON.stringify(A.REC.surgSave[0].req).split(A.REC.queueAdd[0].req.id).join(f)); delete q.action; delete q.password; q.sendId = A.uuid(); q.session.at = new Date().toISOString(); return JSON.stringify(q) })()]);
    ok(await until(() => poke(p, () => $('m42dBox').textContent.includes('بیمار برگه')), 5000), 'a session recorded a moment after the list was read is in «جلسه‌های امروز» at once', await poke(p, () => $('m42dBox').textContent.slice(0, 200)));
    /* a list that cannot be read: a forced read asks again at once, the live polls do not ask every 3 s */
    { let n = 0; await W(1000); /* the read 400 ms after show('queue') */ await p.route(h.url, async r => { if (/"action":"surgEditList"/.test(r.request().postData() || '')) { n++; return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":false,"error":"x"}' }) } await r.continue().catch(() => { }) });
      await poke(p, async () => { sameDaySessions.t = 0; await loadSameDaySessions(true); await loadSameDaySessions(true) }); const n1 = n; await W(8000); ok(n1 === 2 && n === 2, 'after a failed read: asked again when forced, not with every poll', { n1, n }); await p.unroute(h.url) }
    await c.close() }

  /* ---- accountant ---- */
  { const { c, p, RQ } = await login('accountant'); await W(1500); const k = RQ.length; await p.reload(); await W(5000);
    ok(cnt(RQ, 'list', k) === 1, 'accountant, page reloaded: the list of files is asked for once', { l: cnt(RQ, 'list', k), b: bytes(RQ, 'list', k), all: RQ.slice(k).map(r => r.a) });
    const o = await poke(p, async () => { financeState.pl = null; const a = api; let n = 0; window.api = function (x) { if (x === 'list' && !n++) return Promise.reject(new Error('x')); return a.apply(this, arguments) }; const r1 = await loadFinancePatients().then(() => 1, () => 0), r2 = await loadFinancePatients().then(L => L.length, () => 0); window.api = a; return { r1, r2 } });
    ok(o.r1 === 0 && o.r2 > 250, 'after a failed list the next call asks again', o); await c.close() }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('FAIL exception', e.stack, h.log().slice(-600)) } finally { await br.close(); h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
