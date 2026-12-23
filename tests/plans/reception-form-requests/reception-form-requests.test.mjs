// reception-form-requests.test.mjs (server + page): reception (منشی) non-money requests of the owner, 2026-12-10. Fake data only.
// 1) a saved form shows «ثبت شد» and closes by itself; a failed save keeps it open with the error
// 2) post-op prescription: reception only records that it was given — no printing; discharge works
// 3) «طرح درمان» on the reception cards and in the file: the plan PDF pages, read only (no write request)
// 4) duplicate national id (cl15 #15, 2026-12-12): refused with no override, the page offers only the earlier file; the same mobile is allowed
// Run: WORKER=<bundle> node reception-form-requests.test.mjs   (node scripts/run-test.mjs tests/plans/reception-form-requests/reception-form-requests.test.mjs)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const SHOT = process.env.SHOTS || path.join(os.tmpdir(), 'rcp1-shots'); fs.mkdirSync(SHOT, { recursive: true });
const h = await A.start();
const money = () => h.sql("select count(*) n, coalesce(sum(amount),0) s from pays where st<>'del'")[0];
const pat = (name, nid, phone, extra = {}) => ({ name, nid, date: '1405/09/19', phone, age: '40', asst: '', city: 'یزد', ref: '', note: '', med: {}, pOnly: 0, nophone: 0, ...extra });
const pre = async (nm, extra = {}) => { const id = await h.add(nm, extra); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); return id };
const operated = async nm => { const id = await pre(nm); await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 90000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); await h.surg(id, nm, true); return id };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vw = 1400, vh = 950) => { const c = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage();
  p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss()); p.ACTS = [];
  p.on('request', r => { if (r.method() === 'POST') { try { const b = JSON.parse(r.postData() || '{}'); p.ACTS.push(b.action + (b.op ? ':' + b.op : '')) } catch (e) {} } });
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3200); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const vis = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); return !!e && !e.hidden && e.getClientRects().length > 0 }, sel);
const ask = p => p.evaluate(() => { const s = $('uxAskSh'); if (!s || s.hidden) return null; return { t: $('uxAskT').textContent, txt: s.innerText.replace(/\s+/g, ' '), btn: [...s.querySelectorAll('button')].map(b => b.textContent.trim()) } });
const askW = async p => { for (let i = 0; i < 40; i++) { const q = await ask(p); if (q) return q; await W(250) } return null };
const ovW = async (p, id) => { for (let i = 0; i < 40; i++) { const o = await p.evaluate(s => { const e = document.querySelector('#' + s + '>.rcpok'); return e ? e.innerText.replace(/\s+/g, ' ').trim() : '' }, id); if (o) return o; await W(50) } return '' };
const noSide = p => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const sheetFits = (p, id) => p.evaluate(i => { const s = document.querySelector('#' + i + ' .in'); if (!s) return null; const r = s.getBoundingClientRect(); return { ok: r.left >= -1 && r.right <= window.innerWidth + 1 && s.scrollWidth <= s.clientWidth + 1, l: r.left, r: r.right, w: window.innerWidth } }, id);
// fill the admission form and press «ارسال»; returns nothing (the caller reads what happened)
const admit = async (p, name, nid, phone) => { await p.evaluate(() => { resetReceptionForm(); $('rcSheet').hidden = false; const a = $('rc_asst'); if (a && a.options.length > 1) a.selectedIndex = 1 });
  await p.fill('#rc_name', name); await p.fill('#rc_nid', nid); await p.fill('#rc_phone', phone); await p.click('#rcSend') };
try {
  // ================= server =================
  const A1 = await h.add('آرش سرور', { nid: '1111111111', phone: '09121111111' });
  const s0 = await h.call('staff', 'queueAdd', { id: uuid(), patient: pat('بهرام دوم', '1111111111', '09122222222') });
  ok(s0.ok === false && /این کد ملی تکراری است: برای «آرش سرور» ثبت شده است/.test(s0.error) && s0.dup && s0.dup[0].id === A1 && s0.dup[0].f === 'nid', 'server: the same national id is refused, the answer names the file', s0);
  const s1 = await h.call('staff', 'queueAdd', { id: uuid(), patient: pat('بهرام دوم', '۱۱۱۱۱۱۱۱۱۱', '09122222222') });
  ok(s1.ok === false && s1.dup[0].f === 'nid', 'server: Persian digits are the same national id', s1);
  const s2 = await h.call('staff', 'queueAdd', { id: uuid(), patient: pat('بهرام دوم', '2222222222', '0912 111 1111') });
  ok(s2.ok === true, 'server (cl15 #15): the same mobile with another national id is allowed', s2);
  const s2b = await h.call('staff', 'queueAdd', { id: uuid(), patient: pat('بهرام سوم', '2222222233', '09121111111') });
  ok(s2b.ok === true, 'server (cl15 #15): a mobile already on two files is still allowed', s2b);
  const s3 = await h.call('staff', 'queueAdd', { id: uuid(), patient: pat('بهرام دوم', '1111111111', '09122222222'), dupOk: 1 });
  ok(s3.ok === false && /تکراری/.test(s3.error), 'server (cl15 #15): dupOk no longer lets a repeated national id in', s3);
  const id3 = uuid(); const s3b = await h.call('staff', 'queueAdd', { id: id3, patient: pat('بهرام دوم', '1111111112', '09122222222') });
  ok(s3b.ok === true && h.sql(`select count(*) n from plans where id='${id3}'`)[0].n === 1, 'server: a new national id goes on', s3b);
  const s4 = await h.call('staff', 'queueAdd', { id: id3, patient: pat('بهرام دوم', '1111111112', '09122222222') });
  ok(s4.ok === true && h.sql("select count(*) n from plans where nid='1111111112'")[0].n === 1, 'server: the same admission sent again is not a duplicate and makes no second file', s4);
  const s5 = await h.call('staff', 'queueAdd', { id: uuid(), patient: pat('بیمار بی‌موبایل', '3333333333', '', { nophone: 1 }) });
  ok(s5.ok === true, 'server: «موبایل ندارد» with a new national id goes on', s5);
  const s6 = await h.call('staff', 'queueUpdate', { id: id3, patient: pat('بهرام دوم', '1111111112', '09121111111') });
  ok(s6.ok === true, 'server (cl15 #15): editing a waiting admission to a used mobile is allowed', s6);
  const s7 = await h.call('staff', 'queueUpdate', { id: id3, patient: pat('بهرام دوم', '1111111111', '09121111111'), dupOk: 1 });
  ok(s7.ok === false && /تکراری/.test(s7.error), 'server (cl15 #15): editing it to a used national id is refused, even with dupOk', s7);
  const d1 = await h.call('staff', 'rcp1Dup', { patient: { nid: '1111111111', phone: '' }, id: '' });
  ok(d1.ok === true && d1.dup.length === 1 && d1.dup[0].id === A1 && d1.dup[0].f === 'nid', 'server: rcp1Dup (read only) lists the file with that national id', d1);
  const d2 = await h.call('staff', 'rcp1Dup', { patient: { nid: '1111111111', phone: '' }, id: A1 });
  ok(d2.ok === true && d2.dup.length === 0, 'server: rcp1Dup leaves out the file being edited', d2);
  const d3 = await h.call('doctor', 'rcp1Dup', { patient: { nid: '1111111111' } });
  ok(d3.ok === false, 'server: the doctor cannot call rcp1Dup', d3);
  ok(h.sql("select count(*) n from audit where action='rcp1Dup'")[0].n === 0, 'server: rcp1Dup is not written to the change log');

  // ================= page: data =================
  const OLDNM = 'نرگس قبلی'; const OLD = await pre(OLDNM, { nid: '4444444444', phone: '09124444444' }); // a confirmed plan, booked
  h.sql(`update plans set nid='4444444444', data=json_set(data,'$.h.nid','4444444444','$.h.phone','09124444444') where id='${OLD}'`); // the recorded plan payload brings its own id numbers
  const QNM = 'ژاله در صف'; await h.add(QNM, { nid: '7777777777', phone: '09127777700' }); // waiting in the doctor's cartable
  const BK = await pre('مریم نوبتی');
  const SD = await operated('سعید ترخیصی');
  let M0 = money();
  const p = await login('staff');
  ok(await p.evaluate(() => typeof askReceptionDuplicateChoice === 'function'), 'askReceptionDuplicateChoice in the page');

  // ---------- 4) duplicate national id: انصراف
  let n0 = h.sql('select count(*) n from plans')[0].n;
  await admit(p, 'پویا تازه', '4444444444', '09125555555'); let q = await askW(p);
  ok(q && q.t === 'کد ملی تکراری' && q.txt.includes('این کد ملی تکراری است: برای «' + OLDNM + '» ثبت شده'), 'page (cl15 #15): duplicate national id → «این کد ملی تکراری است»', q);
  ok(q && !q.btn.includes('ادامه') && q.btn.includes('برگشت') && q.btn.some(b => /پرونده‌ی قبلی/.test(b)), 'page (cl15 #15): buttons پرونده‌ی قبلی / برگشت, no «ادامه»', q && q.btn);
  await p.screenshot({ path: path.join(SHOT, 'dup-desktop.png') });
  await p.click('#uxAskNo'); await W(600);
  ok(h.sql('select count(*) n from plans')[0].n === n0 && await vis(p, '#rcSheet') && await p.inputValue('#rc_name') === 'پویا تازه', 'page: برگشت → nothing sent, the form stays open as it was');
  // ---------- ادامه
  await p.click('#rcSend'); q = await askW(p); ok(!!q, 'page: pressing «ارسال» again asks again');
  await p.click('#uxAskNo'); await W(500); ok(h.sql("select count(*) n from plans where name='پویا تازه'")[0].n === 0, 'page (cl15 #15): a repeated national id is never sent');
  await p.fill('#rc_nid', '4444444455'); await W(400); await p.click('#rcSend');
  const ov = await ovW(p, 'rcSheet');
  await W(1400);
  ok(/ثبت شد/.test(ov), 'page: «ثبت شد» shows over the form before it closes', ov);
  ok(!(await vis(p, '#rcSheet')) && h.sql("select count(*) n from plans where name='پویا تازه'")[0].n === 1, 'page: with a new national id the patient is sent and the form closed by itself');
  // ---------- duplicate mobile, then «پرونده‌ی قبلی»
  n0 = h.sql('select count(*) n from plans')[0].n;
  await admit(p, 'کیان موبایلی', '5555555555', '09124444444'); await W(2500); ok(!(await ask(p)) && h.sql("select count(*) n from plans where name='کیان موبایلی'")[0].n === 1, 'page (cl15 #15): a used mobile asks nothing and is sent');
  n0 = h.sql('select count(*) n from plans')[0].n;
  await admit(p, 'کیان دوباره', '4444444444', '09125555566'); q = await askW(p);
  await p.click('#uxAskOk'); await W(1500);
  if (await vis(p, '#uxAskSh')) { await p.click('#uxAskOk'); await W(1500) } // «فرم پذیرش نیمه‌کاره» (ux8) before the old file is loaded
  const rm = await p.evaluate(() => ({ open: !$('rcSheet').hidden, nm: $('rc_name').value, msg: $('rcMsg').textContent }));
  ok(rm.open && rm.nm === OLDNM && /پرونده‌ی قبلی باز شد/.test(rm.msg) && h.sql('select count(*) n from plans')[0].n === n0, 'page: «پرونده‌ی قبلی» opens the earlier file in the form, nothing new is made', rm);
  await p.evaluate(() => { resetReceptionForm(); $('rcSheet').hidden = true });
  // «پرونده‌ی قبلی» of a patient still in the doctor's cartable: nothing to send, the form closes
  n0 = h.sql('select count(*) n from plans')[0].n;
  await admit(p, 'ژاله دوباره', '7777777777', '09127777711'); q = await askW(p);
  ok(q && q.txt.includes('«' + QNM + '»'), 'page: the patient waiting in the cartable is named', q);
  await p.click('#uxAskOk'); await W(1200); if (await vis(p, '#uxAskSh')) { await p.click('#uxAskOk'); await W(1500) }
  const dq = await p.evaluate(() => ({ rc: !$('rcSheet').hidden, nm: $('rc_name').value, ph: $('rc_phone').value, msg: $('rcMsg').textContent, ux: !!$('uxAskSh') && !$('uxAskSh').hidden, toast: ($('toast') || {}).textContent }));
  ok(!dq.rc && h.sql('select count(*) n from plans')[0].n === n0 && /در کارتابل است/.test(dq.toast || ''), 'page: already in a cartable → nothing new, the form closes, the toast says so', dq);
  // ---------- a failed save keeps the form open with the error
  await p.route(/127\.0\.0\.1/, async r => { let b = {}; try { b = JSON.parse(r.request().postData() || '{}') } catch (e) {} if (b.action === 'queueAdd') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'خطای آزمایشی' }) }); return r.continue() });
  await admit(p, 'تینا خطا', '6666666666', '09126666666'); await W(1500);
  const fe = await p.evaluate(() => ({ open: !$('rcSheet').hidden, msg: $('rcMsg').textContent, cls: $('rcMsg').className, ov: !!document.querySelector('#rcSheet>.rcpok') }));
  ok(fe.open && /خطای آزمایشی/.test(fe.msg) && /err/.test(fe.cls) && !fe.ov, 'page: a failed admission stays open with the error and no «ثبت شد»', fe);
  await p.unroute(/127\.0\.0\.1/); await p.evaluate(() => { resetReceptionForm(); $('rcSheet').hidden = true });
  // the server refuses even when the page did not ask (page check skipped)
  await p.evaluate(() => { window._rcp1Hit = checkReceptionDuplicatePatient; checkReceptionDuplicatePatient = async () => null });
  await admit(p, 'رها بی‌سؤال', '4444444444', '09127777777'); await W(1500);
  const sr = await p.evaluate(() => ({ open: !$('rcSheet').hidden, msg: $('rcMsg').textContent }));
  ok(sr.open && /این کد ملی تکراری است/.test(sr.msg) && h.sql("select count(*) n from plans where name='رها بی‌سؤال'")[0].n === 0, 'page: if the page check is skipped the server still refuses, the form stays open with its reason', sr);
  await p.evaluate(() => { checkReceptionDuplicatePatient = window._rcp1Hit; resetReceptionForm(); $('rcSheet').hidden = true });

  // ---------- 1) booking sheet: «ثبت شد» then closed; failure stays open
  await p.evaluate(id => openAppt({ plan: id, name: 'مریم نوبتی', phone: '09131234567', kind: 'suture', day: addDays(getTehranDayIso(), 10), lock: 1 }), BK); await W(900);
  await p.evaluate(() => { const s = $('ap_time'); const o = [...s.options].find(x => x.value); if (o) s.value = o.value });
  await p.route(/127\.0\.0\.1/, async r => { let b = {}; try { b = JSON.parse(r.request().postData() || '{}') } catch (e) {} if (b.action === 'apptSave') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'این ساعت پر است (آزمایشی)' }) }); return r.continue() });
  await p.click('#apSave'); await W(1300);
  const af = await p.evaluate(() => ({ open: !$('apSheet').hidden, msg: $('apMsg').textContent }));
  ok(af.open && /پر است/.test(af.msg), 'page: a failed booking stays open with the error', af);
  await p.unroute(/127\.0\.0\.1/);
  const ap0 = h.appts(BK).length; await p.click('#apSave');
  const aov = !!(await ovW(p, 'apSheet')); await W(1300);
  ok(aov && !(await vis(p, '#apSheet')) && h.appts(BK).length === ap0 + 1, 'page: booking saved → «ثبت شد», then the sheet closed by itself');

  // ---------- 2) discharge: record that the prescription was given, no printing
  await p.evaluate(() => { window.__pr = 0; printHTML = () => { window.__pr++ } });
  await p.evaluate(() => openRoleTile('sdone')); await W(1500);
  const card = await p.evaluate(id => { const c = document.querySelector(`#sdList [data-sd="${id}"]`); return c ? { txt: c.innerText.replace(/\s+/g, ' '), btn: [...c.querySelectorAll('button')].map(b => b.textContent.trim()) } : null }, SD);
  ok(card && !card.btn.some(b => /چاپ/.test(b)) && card.btn.includes('ثبت تحویل نسخه') && card.btn.includes('ثبت تحویل نسخه و ترخیص'), 'page: the discharge card has no «چاپ»; «ثبت تحویل نسخه» and «ثبت تحویل نسخه و ترخیص»', card);
  await p.click(`#sdList [data-sd="${SD}"] [data-sdrx]`); await W(1500);
  const rs = await p.evaluate(() => ({ t: document.querySelector('#rxSheet h3').textContent, go: $('rxGo').textContent, n: document.querySelectorAll('[data-rxpick]:checked').length }));
  ok(/تحویل/.test(rs.t) && rs.go === 'ثبت تحویل در پرونده' && rs.n > 0, 'page: the sheet records the hand-over («ثبت تحویل در پرونده»)', rs);
  const rx0 = h.sql(`select count(*) n from rxlog where plan='${SD}'`)[0].n;
  await p.click('#rxGo'); const rov = !!(await ovW(p, 'rxSheet')); await W(1500);
  ok(rov && !(await vis(p, '#rxSheet')) && await p.evaluate(() => window.__pr) === 0 && h.sql(`select count(*) n from rxlog where plan='${SD}'`)[0].n === rx0 + 1, 'page: recorded in the file, nothing printed, «ثبت شد» and closed');
  await W(1500);
  const card2 = await p.evaluate(id => { const c = document.querySelector(`#sdList [data-sd="${id}"]`); return c ? { ok: !!c.querySelector('.sdr.ok [data-sdrx]'), btn: [...c.querySelectorAll('button')].map(b => b.textContent.trim()) } : null }, SD);
  ok(card2 && card2.ok && card2.btn.includes('ثبت دوباره') && card2.btn.includes('ترخیص'), 'page: the row turns green («ثبت دوباره») and the main button is «ترخیص»', card2);
  // ---------- «ثبت تحویل نسخه و ترخیص» in one tap: recorded, discharged, closed, nothing printed
  const SD2 = await operated('ساره یک‌ضرب'); M0 = money(); /* its own fake surgery payment is part of the setup */ await p.evaluate(() => pollQueue(true)); await W(2500);
  await p.evaluate(id => { const i = document.querySelector(`[data-fxsdin="${id}"]`); if (i) { i.value = '2002'; document.querySelector(`[data-fxsdset="${id}"]`).click() } }, SD2); await W(2000);
  await p.evaluate(id => { const c = document.querySelector(`#sdList [data-sd="${id}"] [data-sdcare]`); if (c && !c.checked) c.click() }, SD2); await W(800);
  await p.evaluate(id => { const b = document.querySelector(`#sdList [data-sd="${id}"] [data-sdall]`); if (b && !b.disabled) b.click() }, SD2); await W(1500);
  const sdx = await p.evaluate(() => ({ rx: !$('rxSheet').hidden, msg: ($('rxMsg') || {}).textContent || '' }));
  if (sdx.rx) await p.click('#rxGo');
  for (let i = 0; i < 40 && !/dis=y/.test(h.state(SD2)); i++) { if (await vis(p, '#uxAskSh')) await p.click('#uxAskOk'); await W(250) }
  await W(1200); const dis2 = h.state(SD2) + ' ' + J(sdx) + ' ' + J(await p.evaluate(() => ({ rx: !$('rxSheet').hidden, msg: ($('rxMsg') || {}).textContent, toast: ($('toast') || {}).textContent })));
  ok(!(await vis(p, '#rxSheet')) && h.sql(`select count(*) n from rxlog where plan='${SD2}'`)[0].n === 1 && /dis=y/.test(dis2) && await p.evaluate(() => window.__pr) === 0, 'page: «ثبت تحویل نسخه و ترخیص» records, discharges and closes; nothing printed', dis2 + ' rx=' + h.sql(`select count(*) n from rxlog where plan='${SD2}'`)[0].n + ' pr=' + await p.evaluate(() => window.__pr));
  // ---------- 3) the plan, read only
  await p.evaluate(() => openRoleTile('surg')); await W(1500);
  const pb = await p.evaluate(() => ({ plan: [...document.querySelectorAll('#viewRecep [data-rcpplan]')].map(b => b.dataset.rcpplan), exam: document.querySelectorAll('#rList [data-rcpplan]').length }));
  ok(pb.plan.length > 0 && pb.exam === 0, 'page: reception cards with a plan have «طرح درمان»; «معاینه‌ی امروز» has none', pb);
  const acts0 = p.ACTS.length;
  await p.evaluate(id => { const b = document.querySelector(`#viewRecep [data-rcpplan="${id}"]`) || document.querySelector('#viewRecep [data-rcpplan]'); b.click() }, BK); await W(4500);
  const pl = await p.evaluate(() => ({ open: !$('rcpPlSheet').hidden, img: document.querySelectorAll('#rcpPlBody img').length, w: (document.querySelector('#rcpPlBody img') || {}).naturalWidth || 0, inputs: document.querySelectorAll('#rcpPlSheet input,#rcpPlSheet textarea,#rcpPlSheet select').length }));
  ok(pl.open && pl.img >= 1 && pl.w > 500 && pl.inputs === 0, 'page: «طرح درمان» shows the plan pages, nothing to edit', pl);
  const wr = p.ACTS.slice(acts0).filter(a => !['get', 'queue', 'list', 'events', 'ping', 'fxNote:list'].includes(a));
  ok(wr.length === 0, 'page: seeing the plan sends no write request', wr);
  await p.screenshot({ path: path.join(SHOT, 'plan-desktop.png') });
  await p.click('#rcpPlClose'); await W(400); ok(!(await vis(p, '#rcpPlSheet')), 'page: «بستن» closes the plan');
  // in the file
  await p.evaluate(id => openFile(id, 'مریم نوبتی'), BK); await W(2500);
  ok(await p.evaluate(() => !!document.querySelector('#pfActs [data-rcpplan]')), 'page: the patient file has «طرح درمان» too');
  await p.evaluate(() => { $('pfSheet').hidden = true });

  // the surgery assistant still prints (only reception changed)
  const sg = await login('surgery');
  const sgl = await sg.evaluate(async id => { await openPrescriptionSheet(id, 'x'); await new Promise(r => setTimeout(r, 1500)); return $('rxGo').textContent }, SD);
  ok(sgl === 'ثبت در پرونده و چاپ', 'surgery role: the prescription sheet still prints', sgl);
  // ---------- phone 375px: the question, a saved form, the plan
  const m = await login('staff', 375, 760);
  await admit(m, 'پویا موبایلی', '4444444444', '09128888888');
  ok(!!(await askW(m)) && await noSide(m), 'phone: the duplicate question, no sideways scroll');
  const fq = await sheetFits(m, 'uxAskSh'); ok(fq && fq.ok, 'phone: the question fits the width', fq);
  await m.screenshot({ path: path.join(SHOT, 'dup-phone.png') });
  await m.click('#uxAskNo'); await W(400); await m.fill('#rc_nid', '4444444466'); await W(400); await m.click('#rcSend'); await ovW(m, 'rcSheet'); await m.screenshot({ path: path.join(SHOT, 'saved-phone.png') });
  const ovr = await m.evaluate(() => { const o = document.querySelector('#rcSheet>.rcpok'); if (!o) return null; const r = o.getBoundingClientRect(); return { l: r.left, r: r.right, w: innerWidth } });
  ok(ovr && ovr.l >= 0 && ovr.r <= ovr.w, 'phone: «ثبت شد» sits inside the screen', ovr); await W(1400);
  await m.evaluate(() => openRoleTile('surg')); await W(1500);
  await m.evaluate(() => { const b = document.querySelector('#viewRecep [data-rcpplan]'); if (b) b.click() }); await W(4500);
  const fp = await sheetFits(m, 'rcpPlSheet'); ok(fp && fp.ok && await noSide(m), 'phone: the plan pages fit the width, no sideways scroll', fp);
  await m.screenshot({ path: path.join(SHOT, 'plan-phone.png') });

  const M1 = money(); ok(M1.n === M0.n && M1.s === M0.s, 'payments unchanged', [M0, M1]);
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { ok(false, 'threw ' + (e && e.stack || e).toString().slice(0, 500)) }
finally { try { await br.close() } catch (e) {} h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
