// pages-by-role-details.ui.test.mjs (server + page, 390 and 1366 px): reading a report is not in the change log but every change is, with a Persian name; the change log
// fits the phone; the question about a user names a user; a finished rebuild is not shown as an error; the lab title, active tab, files list and the bar of its two
// buttons; empty tables; the accounting menu; no request the server refuses for the role. Run: node scripts/run-test.mjs tests/core/pages-by-role-details/pages-by-role-details.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(), td = h.today(); let br = null; const n = a => h.sql(`select count(*) c from audit where action='${a}'`)[0].c;
try {
  // ---- the change log: reading is not work, a change is
  const id = await h.add('بیمار آزمایشی یکم'), id2 = await h.add('بیمار آزمایشی دوم'); const T = () => h.sql("select count(*) c from audit where role<>'system'")[0].c, t0 = T();
  await h.must('manager', 'm1Rep', { from: td, to: td }); for (const op of ['drRep', 'drMap', 'ptInfo', 'ptTrash']) await h.call('manager', 'm1Rep', { op, id, from: td, to: td });
  for (const op of ['', 'list', 'consign', 'assets', 'kits', 'loans']) await h.call('inventory', 'inv3', { op }); await h.call('inventory', 'invCat', {}); await h.call('staff', 'arc6Meta', {}); await h.call('accountant', 'm14Cat', {}); await h.call('manager', 'td1Reshare', { op: 'dry' });
  await h.call('staff', 'hlReturn', { op: 'info', id }); await h.call('staff', 'rcmJoint', { op: 'find', q: 'بیمار' }); await h.call('accountant', 'finXlSheet', { kind: 's2', from: td, to: td }); await h.call('accountant', 'finXlWork', { plan: id }); await h.call('accountant', 'finBudget', { months: [] }); await h.call('lab', 'lab4Find', { q: 'بیمار' });
  for (const [role, act, body] of [['staff', 'events', { id }], ['doctor', 'events', { id }], ['staff', 'pdfFull', { id }], ['staff', 'posList', {}], ['accountant', 'refundList', {}], ['accountant', 'finXl', { from: td, to: td }], ['accountant', 'finXlForm', { id, day: td }]]) await h.must(role, act, body); /* opening a file and the accountant's pages */
  ok(T() === t0, '.7 only looking at a report adds nothing to the change log', h.sql(`select action, info from audit order by n desc limit ${T() - t0}`));
  const del = await h.call('manager', 'm1Rep', { op: 'ptDel', id: id2, name: 'بیمار آزمایشی دوم', reason: 'آزمون', by: 'مدیر' }), r1 = h.sql(`select info from audit where action='m1Rep' order by n desc limit 1`)[0];
  ok(del.ok && n('m1Rep') === 1 && JSON.parse(r1.info).op === 'ptDel', '.7 deleting a file stays in the log', { del, r1 });
  const n1 = n('m1Rep'); await h.call('manager', 'm1Rep', { op: 'ptRest', tid: h.sql('select id from m33_trash')[0].id, by: 'مدیر' }); await h.call('manager', 'm1Rep', { op: 'drMapSave', map: {} }); ok(n('m1Rep') === n1 + 2, '.7 restoring it and saving the mapping too', n('m1Rep'));
  await h.must('accountant', 'finBudget', { op: 'save', rows: [] }); ok(n('finBudget') === 1, '.7 saving a budget too');
  h.sql(`insert into audit (at,user,role,action,target,info) values ('${new Date().toISOString()}','','system','sec6','','{}')`); h.sql(`insert into audit (at,user,role,action,target,info) values ('${new Date().toISOString()}','${'نام کاربر خیلی بلند آزمایشی '.repeat(2)}','staff','payEdit','','{}')`);
  // ---- lab: one order with small files
  const lid = (await h.must('lab', 'lab4New', { id: '', name: 'کار آزمایشی', clinic: 'کلینیک نمونه', lid: uuid(), sendId: uuid(), order: { teeth: ['UR6'] } })).id;
  for (const [kind, name] of [['ophoto', 'order photo.jpg'], ['scan', 'upper.stl']]) { const f = await h.must('lab', 'labFile', { op: 'begin', lid, kind, name, size: 3, gz: 0, n: 1 }); await h.must('lab', 'labFile', { op: 'chunk', fid: f.id || f.fid, i: 0, d: 'QUJD' }) }
  h.sql(`update lab_file set size=194560 where name='upper.stl'`);
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const login = async (role, vw) => { const c = await br.newContext({ viewport: { width: vw, height: vw < 700 ? 844 : 768 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', reducedMotion: 'reduce' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ' ' + e.message.slice(0, 200)));
    p.NO = []; p.on('response', async r => { try { if (r.request().method() !== 'POST') return; const a = JSON.parse(r.request().postData()).action; if (/^(m51Dup|cl15ChqGet)$/.test(a)) p.NO.push([a, (await r.json()).ok]) } catch (e) { } });
    await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
  for (const vw of [390, 1366]) {
    const at = ' (' + vw + ')'; let p = await login('manager', vw), v;
    await p.evaluate(() => show('users')); await W(1200);
    v = await p.evaluate(() => { const L = [...document.querySelectorAll('#uaList .item')].map(x => ({ t: x.querySelector('.nm').textContent, s: x.innerText })); return { sw: document.documentElement.scrollWidth, raw: L.filter(x => /[A-Za-z]/.test(x.t)).map(x => x.t), names: L.map(x => x.t), sys: L.some(x => /system/.test(x.s)) } });
    ok(v.sw <= vw, '.8 the users page is not wider than the screen' + at, v.sw); ok(!v.raw.length && !v.sys && v.names.includes('حذف کامل پرونده') && v.names.includes('اصلاح سندهای پرداخت'), '.7 every row has a Persian name' + at, v);
    await p.evaluate(() => { const u = UA.users.find(x => x.active); document.querySelector(`[data-uact="${u.id}"]`).click() }); await W(500);
    v = await p.evaluate(() => [...document.querySelectorAll('.sheet:not([hidden])')].map(x => x.innerText).join(' ')); ok(/کاربر: حسابدار تست/.test(v) && !/بیمار:/.test(v), '.9 the question names the user, not a patient' + at, v.slice(0, 200));
    await p.context().close(); p = await login('manager', vw); await p.evaluate(() => { api = async a => a === 'td1Reshare' ? { ok: true, change: 0, days: 4, human: 0 } : { ok: true }; const b = document.createElement('button'); b.id = 'td1Rs'; b.type = 'button'; document.body.appendChild(b); b.click() }); await W(300);
    v = await p.evaluate(() => { const t = [...document.querySelectorAll('.toast,[role=alert],[role=status]')].filter(x => /تغییری لازم نیست/.test(x.textContent) && x.offsetParent !== undefined); return t.map(x => x.id + '.' + x.className) }); ok(v.length && !v.some(x => /err/.test(x)), '.10 «nothing to change» is not shown as an error' + at, v);
    await p.evaluate(() => { api = async a => { throw new Error('off') } }); await p.context().close();
    // ---- the lab
    p = await login('lab', vw);
    for (const [s, t] of [['o/all', 'همه‌ی سفارش‌ها'], ['o/done', 'سفارش‌های تمام‌شده'], ['d/plist', 'تعرفه‌ها'], ['set', 'تنظیمات لابراتوار'], ['files', 'فایل‌ها']]) { await p.evaluate(s => goToLabSection(s), s); await W(1000); ok(await p.evaluate(() => { const b = document.querySelector('#l5Nav .l5navb'), f = document.getElementById('l4Fab'); scrollTo(0, 0); return !b.offsetParent || innerWidth < 1000 || b.getBoundingClientRect().bottom <= f.getBoundingClientRect().top + 1 }), '.31 the side menu ends above the buttons ' + s + at); await p.evaluate(() => scrollTo(0, 1e6)); await W(150);
      v = await p.evaluate(() => { const c = document.querySelector('#m39tabs [aria-current="true"]'), r = c && c.offsetParent && c.getBoundingClientRect(), f = document.getElementById('l4Fab').getBoundingClientRect(), hit = [...document.querySelectorAll('#lbList input,#lbList button,#lbList select,#lbList td,#lbList .item,#l5Nav button')].filter(e => { let b = e.getBoundingClientRect(); const s = e.closest('.l5navb'); if (s) { const q = s.getBoundingClientRect(); b = { top: Math.max(b.top, q.top), bottom: Math.min(b.bottom, q.bottom), width: b.width } } return e.checkVisibility() && b.width && b.bottom > b.top && b.bottom > f.top + 1 && b.top < f.bottom });
        return { t: document.querySelector('.appbar .brand h1').textContent, tab: r && [Math.round(r.left), Math.round(r.right)], fab: [f.left, f.right, f.bottom], hit: hit.map(e => e.tagName + ' ' + (e.textContent || '').slice(0, 20)).slice(0, 4), sw: document.documentElement.scrollWidth } });
      ok(v.t === t, '.11 the title names the section ' + s + at, v.t); if (v.tab) ok(v.tab[0] >= 0 && v.tab[1] <= vw, '.12 the active tab is on the screen ' + s + at, v.tab);
      ok(v.fab[0] <= 0 && v.fab[1] >= vw && !v.hit.length && v.sw <= vw, '.31 at the end of the page nothing is under the buttons ' + s + at, v) }
    v = await p.evaluate(async () => { let k = 0; const o = new MutationObserver(m => { k += m.length }); goToLabSection('o/all'); await new Promise(r => setTimeout(r, 1500)); o.observe(document.getElementById('viewLab'), { childList: true, subtree: true }); await new Promise(r => setTimeout(r, 1000)); o.disconnect(); return k }); ok(v < 10, '.12 the tabs row is not put back again and again' + at, v);
    await p.evaluate(() => goToLabSection('files')); await W(1200); v = await p.evaluate(() => { const L = [...document.querySelectorAll('#lbList .l5t tbody tr')].map(r => ({ s: r.innerText, name: getComputedStyle(r.querySelector('bdi') || r).direction })); return { L, sel: [...document.querySelectorAll('#lbList select option')].map(o => o.textContent), all: document.getElementById('lbList').innerText } });
    ok(v.L.length === 2 && v.L.some(x => /عکس دستورکار/.test(x.s)) && v.L.some(x => /۱۹۰ KB/.test(x.s)) && !/ophoto|۰٫۰|0\.0/.test(v.all) && v.L.every(x => x.name === 'ltr') && v.sel.includes('عکس بیمار'), '.13 the files list: kinds in Persian, small sizes in KB, names left to right' + at, v); await p.context().close();
    // ---- the accountant
    p = await login('accountant', vw); await p.evaluate(() => { try { goTile('m1more') } catch (e) { } show('fin') }); await W(1200);
    for (const k of ['chq', 'xinfo']) { await p.evaluate(async k => { FIN.sec = k; await finRender(); if (k === 'xinfo') { const t = document.querySelector('.ftsc'); if (t && !document.querySelector('td.empty')) t.outerHTML = FT('e', 'خالی', Array.from({ length: 12 }, (_, i) => ({ k: 'c' + i, l: 'ستون شماره ' + i })), []) } }, k); await W(500);
      v = await p.evaluate(() => { const c = [...document.querySelectorAll('td.empty')].find(x => x.offsetParent), s = c.querySelector('span'); if (!s) { const g = document.createRange(); g.selectNodeContents(c); const r = g.getBoundingClientRect(), b = c.closest('.ftsc').getBoundingClientRect(); return { off: (r.left + r.right - b.left - b.right) / 2, border: getComputedStyle(c).borderRightWidth } }
        const g = document.createRange(); g.selectNodeContents(s); const r = g.getBoundingClientRect(), b = c.closest('.ftsc').getBoundingClientRect(); return { off: (r.left + r.right - b.left - b.right) / 2, border: getComputedStyle(c).borderRightWidth, in: r.left >= b.left && r.right <= b.right } });
      ok(Math.abs(v.off) < 8 && v.border === '0px' && v.in, '.25 the message of an empty table is in the middle, no border ' + k + at, v) }
    await p.evaluate(() => { document.querySelector('.fnadv').open = true }); await W(200); v = await p.evaluate(() => [...document.querySelectorAll('.fnadv .fnb')].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width)] }));
    if (vw > 900) ok(v.length > 5 && new Set(v.map(x => x[0])).size === v.length && new Set(v.map(x => x[1])).size === 1, '.26 one menu entry on each line, all of one width' + at, v); else ok(v.length > 5 && new Set(v.map(x => x[0])).size < v.length, '.26 on the phone they still share lines' + at, v);
    await p.context().close();
  }
  // ---- .33: no request the server refuses for the role
  for (const role of ['doctor', 'surgery', 'accountant', 'manager', 'staff', 'consultant']) { const p = await login(role, 1366); await p.evaluate(id => openFile(id), id).catch(() => { }); await W(1500);
    await p.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<div class="fields"><input id="fxa_file" value="80901"></div>'); return checkDuplicateFileNumber().catch(() => { }) }); await W(500);
    ok(!p.NO.some(x => x[1] === false), '.33 no refused request: ' + role, p.NO); if (role === 'manager' || role === 'accountant') ok(p.NO.some(x => x[0] === 'cl15ChqGet'), '.33 the cheque alarm is still read: ' + role, p.NO); if (role === 'staff') ok(p.NO.some(x => x[0] === 'm51Dup'), '.33 the file number is still checked: ' + role, p.NO); await p.context().close() }
  ok(PE.length === 0, 'no page error', PE);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
if (br) await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
