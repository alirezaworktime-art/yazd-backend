// notes-all-roles.ui.test.mjs: «توضیحات» in every cartable for every role — each role finds the notes of a patient where it works (card button, patient file,
// storekeeper tile, lab order), sees writer + time + cartable, writes a note with the microphone box, and the list/count follow.
// Personal account: the writer box is locked to the account name. Layout: RTL, no overflow at 375px and on desktop. Fake data only.
// Run: WORKER=<bundle> node notes-all-roles.ui.test.mjs   (SHOTS=<dir> keeps screenshots)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const SHOTS = process.env.SHOTS || ''; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const h = await A.start();
const launch = () => chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-extensions'] });
let br = await launch();
// a loaded test machine sometimes kills a fresh renderer ("Target crashed"): start the browser again, up to 3 times
const login = async (...a) => { for (let i = 0; ; i++) { try { return await login1(...a) } catch (e) { if (i >= 2 || !/crash|closed/i.test(e.message)) throw e; console.log('(browser restarted: ' + e.message.slice(0, 60) + ')'); try { await br.close() } catch (x) { } await W(4000); br = await launch() } } };
const login1 = async (role, vw = 1400, pw) => { const c = await br.newContext({ viewport: { width: vw, height: vw < 500 ? 812 : 950 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', isMobile: vw < 500, hasTouch: vw < 500 }); await c.route(/googleapis|gstatic/, r => r.abort()); await c.route('**/stt/vosk-0.0.8.js', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: '/* stt1 present */' })); const p = await c.newPage();
  p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.dismiss());
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', pw || A.PW[role]); await p.click('#lgGo'); await W(3200); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }) };
// the open notes sheet: rows, the wide-overflow check, RTL
const sheetView = (p, id = 'nt3Sheet') => p.evaluate(id => { const s = $(id); if (!s || s.hidden) return null; const inn = s.firstElementChild, vw = innerWidth;
  const over = [...s.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > vw + 1 || r.left < -1) }).map(e => e.className || e.tagName).slice(0, 5);
  return { rows: [...s.querySelectorAll('.fxn')].map(n => n.innerText.replace(/\s+/g, ' ').trim()), add: !!s.querySelector('[data-pk3add]'), over, sw: inn.scrollWidth > inn.clientWidth + 1, dir: getComputedStyle(inn).direction } }, id);
// write a note from the open sheet; returns the note sheet facts before saving
const write = async (p, text, by) => { await p.click('#nt3Sheet [data-pk3add], .fxnotes [data-ntadd], .pk3n [data-pk3add]'); await W(900);
  await p.focus('#fxNtTx'); await W(500);
  const f = await p.evaluate(() => { const s = $('fxNtSheet'), b = $('nt2By'), ta = $('fxNtTx'), top = s && [...document.querySelectorAll('.sheet')].filter(x => !x.hidden).pop() === s;
    const m = document.querySelector('.stt1b'), mic = !!(m && m.getClientRects().length && getComputedStyle(m).visibility !== 'hidden' && getComputedStyle(m).display !== 'none');
    return { open: !!s && !s.hidden, top, by: b ? b.value : null, ro: b ? b.readOnly : null, mic: !!mic, over: s ? s.firstElementChild.scrollWidth > s.firstElementChild.clientWidth + 1 : null } });
  if (by !== undefined) await p.fill('#nt2By', by); await p.fill('#fxNtTx', text); await p.click('#fxNtGo'); await W(1500); return f };
try {
  // ---------- data: one patient at the doctor/consultant, one booked for surgery today, one operated (prosthesis / lab), one far in the archive
  const nmA = 'آرش توضیحی', nmS = 'سارا جراحی', nmO = 'نگار پروتزی';
  const PA = await h.add(nmA); await h.plan(PA, nmA);
  const PS = await h.add(nmS); await h.plan(PS, nmS); await h.confirm(PS, nmS, 'book'); { const tk = h.tasks(PS).find(t => t.kind === 'book'); await h.appt(PS, nmS, 'surg', h.today(), tk.id) }
  await h.must('consultant', 'payAdd', { id: PS, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 90000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id: PS });
  const PO = await h.add(nmO); await h.plan(PO, nmO); await h.confirm(PO, nmO, 'book'); { const tk = h.tasks(PO).find(t => t.kind === 'book'); await h.appt(PO, nmO, 'surg', h.today(), tk.id) }
  await h.must('consultant', 'payAdd', { id: PO, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 90000000, by: 'م', note: '' }, sendId: uuid() });
  await h.must('staff', 'toSurgery', { id: PO }); await h.surg(PO, nmO, true);
  const lab = await h.must('lab', 'lab4New', { id: PO, lid: uuid(), sendId: uuid(), order: Object.assign(JSON.parse(JSON.stringify(A.REC.prosSess[0].req.order)), { for: 'tryin' }) });
  await h.must('staff', 'fxNote', { op: 'add', id: PA, text: 'توضیح پذیرش برای همه', kind: 'text', stage: 'reg', author: 'منشی نمونه', to: [], sendId: uuid() });
  await h.must('surgery', 'fxNote', { op: 'add', id: PO, text: 'رنگ A2 برای لاب', kind: 'text', stage: 'surg', author: 'دکتر نمونه', to: ['lab'], sendId: uuid() });
  await h.must('staff', 'fxNote', { op: 'add', id: PO, text: 'فقط برای پذیرش', kind: 'text', stage: 'reg', author: 'منشی نمونه', to: ['staff'], sendId: uuid() });
  const money0 = J(h.sql('select count(*) n, sum(amount) s from pays')[0]);
  const count = id => h.sql(`select count(*) n from fx_note where plan='${id}' and del=0`)[0].n;
  // where each role meets the patient: a cartable card (📝 توضیحات), else the patient file / tile / lab order
  const CASES = [['staff', PA, nmA, 'card'], ['doctor', PA, nmA, 'card'], ['consultant', PS, nmS, 'card'], ['surgery', PS, nmS, 'card'],
    ['accountant', PA, nmA, 'file'], ['manager', PO, nmO, 'file'], ['inventory', PA, nmA, 'tile'], ['lab', PO, nmO, 'lab']];
  for (const vw of [1400, 375]) for (const [role, id, nm, how] of CASES) {
    const tag = role + '@' + vw, p = await login(role, vw); const n0 = count(id);
    ok(await p.evaluate(() => typeof openPatientNotesSheet === 'function'), tag + ': openPatientNotesSheet in the page');
    let opened = false;
    if (how === 'card') { // a card with «📝 توضیحات (n)» somewhere in this role's cartable tiles
      const tiles = await p.evaluate(() => tileList().map(t => t.k)); let found = null;
      for (const t of tiles) { await p.evaluate(k => openRoleTile(k), t); await W(900); found = await p.evaluate(id => { const b = [...document.querySelectorAll(`[data-nt3="${id}"]`)].find(x => x.getClientRects().length && !x.closest('.sheet')); return b ? { txt: b.innerText.trim(), card: !!b.closest('.acts,.mqi,.item') } : null }, id); if (found) { found.tile = t; break } }
      ok(!!found && /📝 توضیحات/.test(found.txt), tag + ': a card in its cartable has «📝 توضیحات»', found || tiles);
      if (found) { await W(1200); const t2 = await p.evaluate(id => [...document.querySelectorAll(`[data-nt3="${id}"]`)].find(x => x.getClientRects().length).innerText.trim(), id);
        ok(n0 ? new RegExp('\\(' + String(n0).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]) + '\\)').test(t2) : !/\(/.test(t2), tag + ': the button shows the count (' + n0 + '; none when 0)', t2);
        await shot(p, 'card-' + tag); await p.evaluate(id => [...document.querySelectorAll(`[data-nt3="${id}"]`)].find(x => x.getClientRects().length).click(), id); await W(1500); opened = 'nt3Sheet' }
    } else if (how === 'file') { await p.evaluate(([id, nm]) => openFile(id, nm), [id, nm]); await W(2500); opened = 'pfSheet';
      ok(await p.evaluate(() => !!document.querySelector('#pfSheet .fxnotes [data-ntadd]')), tag + ': the patient file has «توضیحات» with «+ توضیح»') }
    else if (how === 'tile') { const t = await p.evaluate(() => [...document.querySelectorAll('.htile[data-tile="nt3"]')].filter(x => x.getClientRects().length).map(x => x.innerText.replace(/\s+/g, ' ').trim()));
      ok(t.length === 1 && /توضیحات بیمار/.test(t[0]), tag + ': the storekeeper has the «توضیحات بیمار» tile', t);
      await p.click('.htile[data-tile="nt3"]'); await W(700); await p.fill('#nt3Q', 'آرش'); await W(1500);
      const rows = await p.evaluate(() => [...document.querySelectorAll('#nt3Res .nt3row')].map(r => r.innerText.replace(/\s+/g, ' ').trim()));
      ok(rows.length === 1 && rows[0].includes(nmA), tag + ': search by name finds the patient (name and file number only)', rows); const fv = await sheetView(p, 'nt3Find'); ok(fv && !fv.over.length && !fv.sw && fv.dir === 'rtl', tag + ': search sheet: RTL, nothing off-screen', fv);
      await shot(p, 'find-' + tag); await p.click('#nt3Res .nt3row'); await W(1500); opened = 'nt3Sheet' }
    else if (how === 'lab') { await p.evaluate(lid => openLabOrderSheet(lid), lab.id); await W(2500); opened = 'l2Sheet';
      const v = await p.evaluate(() => [...document.querySelectorAll('#l2Sheet .pk3n .fxn')].map(n => n.innerText.replace(/\s+/g, ' ').trim()));
      ok(v.length >= 1 && v.some(x => /رنگ A2/.test(x)) && v.every(x => /لابراتوار/.test(x)) && !v.some(x => /فقط برای پذیرش/.test(x)), tag + ': the lab order shows only lab notes (to the lab or written by the lab)', v) }
    if (opened === 'nt3Sheet') { const v = await sheetView(p);
      ok(v && v.add && v.rows.length === n0, tag + ': the notes sheet lists every note (' + n0 + ') with «+ توضیح»', v);
      ok(v && v.rows.every(r => /نویسنده:/.test(r) && /کارتابل /.test(r) && /\d|[۰-۹]/.test(r)), tag + ': each note shows writer, time and cartable', v && v.rows);
      ok(v && !v.over.length && !v.sw && v.dir === 'rtl', tag + ': notes sheet: RTL, nothing off-screen', v); await shot(p, 'sheet-' + tag) }
    // write one
    const f = await write(p, 'نوشته از ' + tag, role === 'accountant' ? undefined : 'نام ' + role);
    ok(f.open && f.top && f.mic && !f.over, tag + ': the note sheet opens on top, its text box has the microphone, fits the screen', f);
    if (role === 'accountant') ok(f.ro === true && f.by === 'حسابدار تست', tag + ': personal account — the writer box holds the account name, locked', f);
    else ok(f.ro === false, tag + ': shared password — the writer box is typed', f);
    const nn = h.sql(`select role, author, stage from fx_note where text='نوشته از ${tag}' and del=0`)[0];
    ok(nn && nn.role === role && nn.author === (role === 'accountant' ? 'حسابدار تست' : 'نام ' + role) && (role !== 'lab' || nn.stage === 'lab'), tag + ': saved with this cartable and writer', nn);
    const after = opened === 'nt3Sheet' ? (await sheetView(p)).rows : opened === 'l2Sheet' ? await p.evaluate(() => [...document.querySelectorAll('#l2Sheet .pk3n .fxn')].map(n => n.innerText)) : await p.evaluate(() => [...document.querySelectorAll('#pfSheet .fxnotes .fxn')].map(n => n.innerText));
    ok(after.some(r => r.includes('نوشته از ' + tag)), tag + ': the list shows the new note at once', after.length);
    if (how === 'card') { await p.evaluate(() => { $('nt3Sheet').hidden = true }); await W(2200); const t3 = await p.evaluate(id => { const b = [...document.querySelectorAll(`[data-nt3="${id}"]`)].find(x => x.getClientRects().length); return b ? b.innerText.trim() : '' }, id);
      ok(t3.includes('(' + String(count(id)).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]) + ')'), tag + ': the card count follows', t3) }
    await shot(p, 'after-' + tag); await p.context().close();
  }
  // ---------- a page-written writer is ignored for a personal account even if the box is unlocked by hand
  const p = await login('accountant'); await p.evaluate(([id, nm]) => openFile(id, nm), [PA, nmA]); await W(2200); await p.click('.fxnotes [data-ntadd]'); await W(800);
  await p.evaluate(() => { const b = $('nt2By'); b.readOnly = false; b.value = 'نام جعلی' }); await p.fill('#fxNtTx', 'تلاش با نام جعلی'); await p.click('#fxNtGo'); await W(1300);
  ok(h.sql("select author from fx_note where text='تلاش با نام جعلی'")[0].author === 'حسابدار تست', 'a writer typed into the unlocked box is replaced by the account name (server)'); await p.context().close();
  ok(J(h.sql('select count(*) n, sum(amount) s from pays')[0]) === money0, 'payments unchanged', money0);
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('FAIL exception', e && e.stack); bad++ }
finally { await br.close(); h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
