// reception-money-settlement.ui.test.mjs (page): reception «تعیین تکلیف مالی» — surgery-part total, layout (card readers under the cash, first date / bank beside the cheques),
// all-cash save without cheque kind / «در وجه», one kind per cheque, money history, surgery-cost difference with what it is for, re-implant tariff,
// joint settlement sheet, badges on reception cards, discharge card without the settlement row; surgery page prices uncovery like the plan.
// Run: WORKER=<bundle> node reception-money-settlement.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
let bad = 0; const PE = []; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); const OLD = REC.queueAdd[0].req.id;
const body = (id, finish, f) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = !!finish; if (f) f(q); return q };
const pre = async (nm, appt = true) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); if (appt) { const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id) } return id };
const tot = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const P = id => h.sql(`select * from pays where plan='${id}' and st<>'del' order by id`);
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vw = { width: 1280, height: 900 }) => { const c = await br.newContext({ viewport: vw, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const openPC = async (p, id) => { await p.evaluate(() => { const s = document.getElementById('pcSheet'); if (s) s.hidden = true; try { paymentSheet = null } catch (e) { } }); await p.evaluate(id => { const b = document.createElement('button'); b.dataset.p4rest = id; document.body.appendChild(b); b.click(); b.remove() }, id); await W(2200) };
try {
  // ---------- data
  const a = await pre('نمونه پذیرش الف', false), b = await pre('نمونه پذیرش ب', false), cash = await pre('نمونه تمام نقد', false), kinds = await pre('نمونه نوع چک', false);
  const df = await pre('نمونه اختلاف'); await pay(df, 90000000); await h.must('staff', 'toSurgery', { id: df });
  await h.must('surgery', 'surgSave', body(df, true, q => { q.actual = tot(df) + 2000000; q.session.oth = [{ t: 'سینوس لیفت', amt: '2000000' }] }));
  const re = await pre('نمونه کاشت مجدد'); await pay(re, 90000000); await h.must('staff', 'toSurgery', { id: re });
  await h.must('surgery', 'surgSave', body(re, true, q => { q.cnt = 2; q.actual = tot(re); q.session.imp.LR6.rs = 'redo'; q.session.imp.LR6.ri = 1; q.session.imp.LR6.rp = '0' }));
  const cr = await pre('نمونه بستانکار', false); await pay(cr, tot(cr) + 700000);
  // ---------- (3) surgery page: the surgery-day cost of the recorded plan equals the plan (uncovery / guide / global discount priced)
  const su = await pre('نمونه انکاوری'); await pay(su, 90000000); await h.must('staff', 'toSurgery', { id: su });
  const ps = await login('surgery');
  let s = await ps.evaluate(async ([id, ses]) => { const j = await api('get', { id }); const rec = fromDoc(id, j.data || {}); const a0 = surgActual(rec, [ses]); const a = (typeof discOn === 'function' && discOn(rec)) ? a0 - discAmt(rec, a0) : a0; return { a: Math.round(a), total: j.total, unc: (j.data.pay || {}).unc } }, [su, REC.surgSave[0].req.session]);
  s.total = tot(su); ok(s.a === Math.round(s.total) && s.unc, '(3) surgery page: the cost of the session done as planned equals the plan total (uncovery counted) — no false credit', s);
  await ps.context().close();
  // ---------- reception page
  const p = await login('staff');
  ok(await p.evaluate(() => typeof patientBalanceState !== 'undefined'), 'patientBalanceState in the page');
  await openPC(p, a);
  s = await p.evaluate(() => { const t = document.getElementById('rcmTop'); return t ? t.innerText : null });
  ok(s && /هزینه‌ی پارت جراحی \(تعیین‌شده در مشاوره\)/.test(s) && /مانده‌ی پارت جراحی/.test(s) && !/پروتز/.test(s), '(6) the surgery-part total set at the consultation is at the top', s);
  s = await p.evaluate(() => { const r = (document.querySelector('#rcmTop .rcmsum') || {}).innerText || ''; const pt = paymentSheet && (paymentSheet.paidS !== undefined); const nums = [...document.querySelectorAll('#rcmTop .rcmsum b')].map(b => Number(toEnglishDigits(b.textContent).replace(/[^\d]/g, ''))); return { nums } });
  const ta = tot(a), xa = (await h.must('staff', 'get', { id: a })).bal.split; ok(s.nums.join() === [xa.S, xa.sGot, xa.sRest].join() && xa.S > 0 && xa.P > 0 && xa.S + xa.P === ta, '(6) cost, received and left of the surgery part; with the prosthesis part it is the file total', { nums: s.nums, xa, ta });
  s = await p.evaluate(() => { const cash = document.getElementById('pc_cash').closest('.fields'), pos = document.getElementById('pcPos').closest('.f'); const cq = document.getElementById('rcmCq'), fc = document.getElementById('fin1PcChq'), list = document.getElementById('pcList');
    const first = document.getElementById('pc_first').closest('label'), bank = document.getElementById('pc_bank').closest('label');
    return { posNext: cash.nextElementSibling === pos, cqBefore: !!cq && (cq.compareDocumentPosition(fc || list) & 4) > 0, firstIn: cq && cq.contains(first) && cq.contains(bank), bankTxt: bank.firstChild.textContent.trim(), cqShown: cq && !cq.hidden, sel: document.querySelectorAll('#pcList [data-rcmct]').length, rows: listSheetCheques().length } });
  ok(s.posNext, '(7) the card readers come right under «نقد دریافتی امروز»', s);
  ok(s.cqBefore && s.firstIn && s.bankTxt === 'بانک چک' && s.cqShown, '(7) «تاریخ اولین چک» and «بانک چک» are with the cheques', s);
  ok(s.rows > 0 && s.sel === s.rows, '(10) every cheque row has its own «نوع چک»', s);
  s = await p.evaluate(() => { const d = document.querySelector('#rcmTop details.rcmh'); return d ? d.querySelector('summary').textContent : null }); ok(s && /تاریخچه‌ی مالی/.test(s), '(4) the money history is inside «تعیین تکلیف مالی»', s);
  // (5) all cash: remove every cheque row; kind / payee / first date / bank are not asked
  await openPC(p, cash);
  for (let i = 0; i < 12; i++) { const n = await p.evaluate(() => listSheetCheques().length); if (!n) break; await p.evaluate(() => document.querySelector('#pcList [data-m12x]').click()); await W(250) }
  s = await p.evaluate(() => ({ rows: listSheetCheques().length, cq: document.getElementById('rcmCq').hidden, fc: (document.getElementById('fin1PcChq') || {}).hidden, first: document.getElementById('pc_first').closest('label').hidden, bank: document.getElementById('pc_bank').closest('label').hidden }));
  ok(s.rows === 0 && s.cq && s.fc !== false && s.first && s.bank, '(5) with no cheque left the cheque fields are not shown', s);
  const tc = tot(cash); await p.fill('#pc_cash', String(tc)); await p.dispatchEvent('#pc_cash', 'input'); await p.evaluate(() => { const b = document.querySelector('#pcPos [data-pcpos="cash"]'); if (b) b.click() }); await W(300);
  await p.evaluate(() => document.getElementById('pcSave').click()); await W(2500);
  s = await p.evaluate(() => (document.getElementById('pcMsg') || {}).textContent); const pc = P(cash);
  ok(!/نوع چک|در وجه/.test(s || '') && pc.length >= 1 && pc.reduce((x, y) => x + Number(y.amount), 0) === tc && pc.every(x => x.kind === 'cash'), '(5) all cash is saved without asking the cheque kind or «در وجه»', { s, pc: pc.map(x => [x.kind, x.amount]) });
  // (10) one kind per cheque
  await openPC(p, kinds);
  const nk = await p.evaluate(() => listSheetCheques().length);
  await p.evaluate(() => { const b = document.querySelector('[data-pcct="sayad"]'); b && b.click() }); await W(200);
  await p.evaluate(() => { const t = document.querySelector('#pcList [data-rcmct="1"]') || document.querySelector('#pcList [data-rcmct="0"]'); t.value = 'digi'; t.dispatchEvent(new Event('change', { bubbles: true })) });
  await p.evaluate(() => { const b = document.querySelector('[data-pcpe]:not([data-pcpe="*"])'); b && b.click(); document.querySelectorAll('#pcList [data-pcno]').forEach((x, i) => { x.value = String(5000000000000000 + i); x.dispatchEvent(new Event('input', { bubbles: true })) }) });
  await p.fill('#pc_cash', '0'); await p.dispatchEvent('#pc_cash', 'input');
  await p.evaluate(() => document.getElementById('pcSave').click()); await W(3000);
  const pk = P(kinds).filter(x => x.kind === 'chq').sort((x, y) => String(x.due).localeCompare(String(y.due)));
  const want = Array.from({ length: nk }, (_, i) => i === (nk > 1 ? 1 : 0) ? 'digi' : 'sayad');
  ok(pk.length === nk && pk.map(x => x.ctype).join() === want.join(), '(10) each cheque is saved with its own kind', { got: pk.map(x => x.ctype), want, msg: await p.evaluate(() => document.getElementById('pcMsg').textContent) });
  // (9) the difference inside «تعیین تکلیف مالی», with what it is for
  await openPC(p, df);
  s = await p.evaluate(() => { const d = document.querySelector('#rcmTop .rcmdiff'); return d ? { t: d.innerText, btn: !!d.querySelector('[data-settle]') } : null });
  ok(s && /اختلاف هزینه‌ی جراحی/.test(s.t) && /۲٬۰۰۰٬۰۰۰/.test(s.t) && /سینوس لیفت/.test(s.t) && s.btn, '(9) the difference shows its amount, what it is for («سایر درمان‌ها: سینوس لیفت») and its settle button', s);
  s = await p.evaluate(() => { const d = document.querySelector('#rcmTop details.rcmh'); d.open = true; return d.innerText }); ok(/جلسه‌ی ۱/.test(s) && /سینوس لیفت/.test(s) && /۹۰٬۰۰۰٬۰۰۰/.test(s), '(4) history: the payment and the extra work of the surgery session', s.slice(0, 400));
  await p.evaluate(() => document.querySelector('#rcmTop .rcmdiff [data-settle]').click()); await W(2500);
  s = await p.evaluate(() => ({ pc: document.getElementById('pcSheet').hidden, form: !!document.getElementById('m50F') || !!document.getElementById('stForm') || /قبلاً دریافت شده/.test(document.getElementById('sdBody').textContent) })); /* paid already: nothing to receive */
  ok(s.pc && s.form, '(9) its button opens the settlement form', s);
  await p.evaluate(() => document.querySelectorAll('.sheet').forEach(x => x.hidden = true));
  // discharge card: no settlement row, the section is gone for reception
  await p.evaluate(() => { try { renderDischargeSection() } catch (e) { } });
  s = await p.evaluate(id => { const c = document.querySelector(`#sdList [data-sd="${id}"]`); const sec = document.getElementById('setlList') && document.getElementById('setlList').closest('.rsec'); return { card: !!c, settle: c ? c.querySelectorAll('[data-settle]').length : -1, sec: sec ? getComputedStyle(sec).display : 'none' } }, df);
  ok(s.settle <= 0 && s.sec === 'none', '(9) «تسویه‌ی اختلاف هزینه» is not on the discharge card / section any more', s);
  if (s.card) { await p.evaluate(id => { const c = document.querySelector(`[data-sdcare="${id}"]`); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })) }, df); h.sql(`update plans set data=json_set(data,'$.h.file','9901') where id='${df}'`); await p.evaluate(id => { const x = queueItems.find(v => v.id === id); if (x) x.fno = '9901'; renderDischargeSection() }, df); await W(300); /* the file number set straight in the database does not bump the queue version */
    s = await p.evaluate(id => { const b = document.querySelector(`#sdList [data-sd="${id}"] [data-sdgo],#sdList [data-sd="${id}"] [data-sdall]`); return b ? !b.disabled : null }, df); ok(s === true, '(2) the discharge button is enabled with the difference still open', s) }
  // (8) re-implant tariff
  await openPC(p, re);
  s = await p.evaluate(() => { const r = document.querySelector('#rcmTop [data-rcmr]'); return r ? { t: r.innerText, free: r.querySelector('[data-rcmrf="0"]').getAttribute('aria-pressed') } : null });
  ok(s && /LR6/.test(s.t) && s.free === 'true', '(8) the re-implant shows, free by default', s);
  const act0 = Number(JSON.parse(h.sql(`select surg from plans where id='${re}'`)[0].surg).actual);
  const exp = await p.evaluate(() => { const n = Number(document.querySelector('#rcmTop [data-rcmr]').dataset.rcmr.split('|')[0]); return calcReimplantTariffDelta(n, 'LR6', 2500000) }); await p.evaluate(() => document.querySelector('#rcmTop [data-rcmrf="1"]').click()); await p.fill('#rcmTop [data-rcmrp]', '2500000'); await p.evaluate(() => document.querySelector('#rcmTop [data-rcmrs]').click()); await W(2500);
  const sg = JSON.parse(h.sql(`select surg from plans where id='${re}'`)[0].surg);
  ok(Number(sg.sessions[0].imp.LR6.rp) === 2500000 && exp > 0 && exp <= 2500000 && exp * 2 >= 2500000 && Number(sg.actual) === act0 + exp, '(8) reception charges 2,500,000: saved and the file cost moves by exactly the surgery-day formula (cash discount included)', { rp: sg.sessions[0].imp.LR6.rp, act: sg.actual, act0, exp });
  // (1) joint settlement sheet
  await openPC(p, a); await p.evaluate(() => document.getElementById('rcmJoin').click()); await W(500);
  await p.fill('#rjQ', 'نمونه پذیرش ب'); await W(1500);
  s = await p.evaluate(id => !!document.querySelector(`[data-rjpick="${id}"]`), b); ok(s, '(1) the second file is found', s);
  await p.evaluate(id => document.querySelector(`[data-rjpick="${id}"]`).click(), b); await W(1500);
  s = await p.evaluate(() => (document.querySelector('#rcmJSheet .rcmjt') || {}).innerText || ''); ok(/جمع دو پرونده/.test(s) && /نمونه پذیرش الف/.test(s) && /نمونه پذیرش ب/.test(s), '(1) both files and their sum are shown', s);
  // owner 2026-12-20: the first file's SURGERY part is filled first (prosthesis outside the split), never typed
  const ra = (await h.call('staff', 'rcmJoint', { op: 'bal', ids: [a, b] })).files[0].sOwe;
  await p.fill('#rcmJSheet [data-rjam="0"]', String(ra + 1000000)); await W(300);
  s = await p.evaluate(() => ({ sa: Number(toEnglishDigits(document.querySelector('[data-rjsa="0"]').textContent).replace(/[^\d]/g, '')), sb: Number(toEnglishDigits(document.querySelector('[data-rjsb="0"]').textContent).replace(/[^\d]/g, '')) }));
  ok(s.sa === ra && s.sb === 1000000 && await p.evaluate(() => !document.querySelector('#rcmJSheet input[data-rjsa]')), '(1) the first file’s surgery part is filled first, the rest goes to the second file (shares shown, not typed)', { s, ra });
  await p.evaluate(() => { const b = document.querySelector('#rcmJSheet [data-rjpos="cash"]'); b && b.click() }); await p.evaluate(() => document.getElementById('rjSave').click()); await W(3000);
  const ja = P(a).filter(x => /مشترک/.test(x.note || '')), jb = P(b).filter(x => /مشترک/.test(x.note || ''));
  ok(ja.reduce((x, y) => x + Number(y.amount), 0) === ra && jb.reduce((x, y) => x + Number(y.amount), 0) === 1000000, '(1) saved: each file got exactly its share', { ja: ja.map(x => x.amount), jb: jb.map(x => x.amount) });
  // (2) badges
  await p.evaluate(() => pollQueue(true)); await W(2500); await p.evaluate(() => renderMoneyBadges());
  s = await p.evaluate(() => [...document.querySelectorAll('.rcmb')].map(x => x.className + ' ' + x.textContent)); const hasC = s.some(x => /\bc\b/.test(x) && /بستانکار/.test(x) && /۷۰۰٬۰۰۰/.test(x));
  ok(hasC || (await p.evaluate(id => !!(patientBalanceState.bal[id] && patientBalanceState.bal[id].c === 700000), cr)), '(2) the overpaid file carries «بستانکار ۷۰۰٬۰۰۰» (badge map, and on its card when shown)', { s, bal: await p.evaluate(id => patientBalanceState.bal[id], cr) });
  // phone width: nothing runs out of the sheet
  const ph = await login('staff', { width: 375, height: 812 }); await openPC(ph, kinds);
  s = await ph.evaluate(() => { const s = document.getElementById('pcSheet'), card = s.querySelector('.card') || s.firstElementChild, R = card.getBoundingClientRect(); return [...card.querySelectorAll('#rcmTop *, #pcList *, #rcmCq *, #pcPos *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.left < R.left - 1 || r.right > R.right + 1) }).map(e => e.tagName + '.' + e.className).slice(0, 5) });
  ok(s.length === 0, '(7) 375px: nothing of the sheet runs out of it', s);
  await ph.context().close();
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
