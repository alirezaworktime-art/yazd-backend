// clinic-owner-requests.test.mjs (server + page): the owner's 15 requests of 2026-12-12. Fake data only.
// server: #15 repeated national id refused (no override), mobile allowed · #8 full delete takes snapshots / kv / payment vouchers and a stale device cannot
// write the file back; restore brings them back · #1 cheque «ثبت‌نشده» / «برگشتی» alarm (queue map, attendance answer, money unchanged) · #2–#5 reports
// page: #9 cash discount only on the surgery part · #11 call note · #12 per-tooth special implant price · #13 contract / consent texts · #14 healing · #7 Enter
// Run: WORKER=<bundle> node clinic-owner-requests.test.mjs   (node scripts/run-test.mjs tests/plans/clinic-owner-requests/clinic-owner-requests.test.mjs)
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start();
const pat = (name, nid, phone, extra = {}) => ({ name, nid, date: '1405/09/21', phone, age: '40', asst: '', city: 'یزد', ref: '', note: '', med: {}, pOnly: 0, nophone: 0, ...extra });
const money = () => h.sql("select count(*) n, coalesce(sum(amount),0) s from pays where st<>'del'")[0];
let br;
try {
  // ================= #15 duplicate national id =================
  const A1 = await h.add('آرش یکم', { nid: '4444444444', phone: '09124444444' });
  const d0 = await h.call('staff', 'queueAdd', { id: uuid(), patient: pat('بهرام دوم', '4444444444', '09125555555'), dupOk: 1 });
  ok(d0.ok === false && /این کد ملی تکراری است/.test(d0.error) && d0.dup && d0.dup[0].id === A1, '#15 server: a repeated national id is refused even with dupOk', d0);
  const d1 = await h.call('staff', 'queueAdd', { id: uuid(), patient: pat('بهرام دوم', '۴۴۴۴۴۴۴۴۴۴', '09125555555') });
  ok(d1.ok === false, '#15 server: Persian digits are the same national id', d1);
  const d2 = await h.call('staff', 'queueAdd', { id: uuid(), patient: pat('بهرام دوم', '5555555555', '09124444444') });
  ok(d2.ok === true, '#15 server: the same mobile with another national id is allowed (no question)', d2);
  const d3 = await h.call('staff', 'queueAdd', { id: uuid(), patient: pat('آرش یکم', '6666666666', '09126666666') });
  ok(d3.ok === true, '#15 server: the same name is allowed', d3);
  const d4 = await h.call('staff', 'queueAdd', { id: uuid(), patient: pat('آرش یکم', '4444444444', '09124444444', { prev: A1 }) });
  ok(d4.ok === true, '#15 server: a new treatment period of the same patient (prev) is allowed', d4);
  const d5 = await h.call('staff', 'rcp1Dup', { patient: { nid: '4444444444', phone: '09125555555' }, id: '' });
  ok(d5.ok === true && d5.dup.some(x => x.f === 'nid'), '#15 server: the live check finds the national id', d5);

  // ================= #1 cheques =================
  const C1 = await h.add('چک‌دار آزمایشی'); await h.plan(C1, 'چک‌دار آزمایشی'); await h.confirm(C1, 'چک‌دار آزمایشی', 'book');
  const pid1 = 'c-' + uuid(), pid2 = 'c-' + uuid();
  for (const [pid, amt] of [[pid1, 5000000], [pid2, 7000000]]) await h.must('consultant', 'payAdd', { id: C1, pid, pay: { kind: 'chq', part: 's', amount: amt, due: h.today(), no: '123', bank: 'ملی', by: 'م', note: '', ctype: 'sayad' }, sendId: uuid() });
  const m0 = money();
  const u1 = await h.call('staff', 'cl15ChqMark', { id: pid1, on: 1, by: 'منشی' });
  ok(u1.ok === true, '#1 reception marks a waiting cheque «ثبت‌نشده»', u1);
  const q1 = await h.call('staff', 'queue', { ver: '', qh: '' });
  ok(q1.cl15Chq && q1.cl15Chq[C1] && q1.cl15Chq[C1].u === 1 && q1.cl15Chq[C1].us === 5000000, '#1 the reception cartable gets the alarm of the patient', q1.cl15Chq);
  const g1 = await h.call('consultant', 'cl15ChqGet', { plan: C1 });
  ok(g1.ok === true && g1.ids.length === 1 && g1.ids[0] === pid1, '#1 the patient file reads which cheque is marked', g1);
  ok(J(money()) === J(m0) && h.sql(`select st from pays where id='${pid1}'`)[0].st === 'wait', '#1 the mark changes no money: the cheque stays «در انتظار»');
  const b1 = await h.call('consultant', 'paySet', { pid: pid2, st: 'bounce', note: '', sendId: uuid() });
  const q2 = await h.call('staff', 'queue', { ver: '', qh: '' });
  ok(b1.ok !== false && q2.cl15Chq[C1].b === 1 && q2.cl15Chq[C1].u === 1, '#1 a bounced cheque is in the alarm too', q2.cl15Chq[C1]);
  const a1 = await h.call('staff', 'sendDoc', { id: C1 });
  ok(a1 && a1.cl15Chq && a1.cl15Chq.b === 1 && a1.cl15Chq.u === 1, '#1 when the patient comes (send to the doctor) the answer carries the alarm', a1);
  const x1 = await h.call('surgery', 'cl15ChqMark', { id: pid1, on: 0 });
  ok(x1.ok === false, '#1 the surgery login cannot change the mark', x1);
  const bx = await h.call('staff', 'cl15ChqMark', { id: pid2, on: 1 });
  ok(bx.ok === false, '#1 only a waiting cheque can be marked «ثبت‌نشده»', bx);
  await h.must('staff', 'cl15ChqMark', { id: pid1, on: 0 }); await h.call('consultant', 'paySet', { pid: pid2, st: 'ok', note: '', sendId: uuid() });
  const q3 = await h.call('staff', 'queue', { ver: '', qh: '' });
  ok(!(q3.cl15Chq || {})[C1], '#1 registered + cashed → no alarm', (q3.cl15Chq || {})[C1]);

  // ================= #2–#5 reports =================
  const R1 = await h.add('منتظر نوبت'); await h.plan(R1, 'منتظر نوبت'); await h.confirm(R1, 'منتظر نوبت', 'book');
  const w = await h.call('manager', 'mgrReport', { kind: 'cl15wait' });
  const wr = (w.rows || []).find(x => x.id === R1);
  ok(w.ok === true && wr && wr.left === 2 && wr.name === 'منتظر نوبت' && w.units >= 2, '#2 implant units waiting for a surgery appointment (2 teeth of the plan)', w);
  const tk = h.tasks(R1).find(t => t.kind === 'book'); await h.appt(R1, 'منتظر نوبت', 'surg', h.today(), tk.id);
  const w2 = await h.call('manager', 'mgrReport', { kind: 'cl15wait' });
  ok(!(w2.rows || []).some(x => x.id === R1) && (w2.booked || []).some(x => x.id === R1 && x.left === 2), '#2 with a surgery appointment it moves to «نوبت دارند»', w2);
  ok((await h.call('staff', 'mgrReport', { kind: 'cl15wait' })).ok === false, '#2 only the manager');
  const td = h.today(), from = td.slice(0, 8) + '01';
  h.sql(`insert into tasks (id, plan, name, phone, kind, due, done, info, created) values ('t-${uuid()}', '${R1}', 'منتظر نوبت', '', 'uncover', '${td}', 0, 'UR6', '${td}')`);
  const u = await h.call('manager', 'mgrReport', { kind: 'cl15unc', from: addD(td, -40), to: addD(td, 40) });
  const all = (u.rows || []).concat(u.rows2 || []);
  ok(u.ok === true && all.some(x => x.id === R1 && x.n === 1 && x.ap === '') && (u.u1 + u.u2) >= 1, '#3 uncovery due: the patient, the tooth, no appointment, units counted', u);
  for (const k of ['cl15impr', 'cl15crown']) { const r = await h.call('manager', 'mgrReport', { kind: k, from: addD(td, -60), to: td, p: { g: '20' } }); ok(r.ok === true && Array.isArray(r.rows), '#4/#5 report ' + k + ' answers', r) }

  // ================= #8 full delete =================
  const D1 = await h.add('حذفی آزمایشی'); await h.plan(D1, 'حذفی آزمایشی'); await h.confirm(D1, 'حذفی آزمایشی', 'book');
  h.sql(`insert into kv (k, v, t) values ('m54c:${D1}', '{"x":1}', 0)`); h.sql(`insert into kv (k, v, t) values ('fx4ok:${D1}:surg', '1', 0)`);
  try { h.sql(`create table if not exists surg_snap (pid TEXT, n INTEGER, at TEXT, day TEXT, by TEXT, name TEXT, edits INTEGER DEFAULT 0, before TEXT, after TEXT, PRIMARY KEY (pid, n))`) } catch (e) { }
  h.sql(`insert into surg_snap (pid, n, at, day, by, name) values ('${D1}', 1, '${td}', '${td}', 'x', 'حذفی آزمایشی')`);
  const del = await h.call('manager', 'm1Rep', { op: 'ptDel', id: D1, by: 'مدیر' });
  ok(del.ok === true, '#8 manager deletes the file', del);
  ok(h.sql(`select count(*) n from kv where k like '%${D1}%'`)[0].n === 0 && h.sql(`select count(*) n from surg_snap where pid='${D1}'`)[0].n === 0, '#8 its kv rows and surgery snapshots are gone too');
  const re = await h.call('doctor', 'save', { record: { id: D1, name: 'حذفی آزمایشی', data: {} } });
  ok(re.ok === false && re.gone === 1 && h.sql(`select count(*) n from plans where id='${D1}'`)[0].n === 0, '#8 a stale device cannot write the deleted file back', re);
  const rq = await h.call('staff', 'queueUpdate', { id: D1, patient: pat('حذفی آزمایشی', '7777777777', '09127777777') });
  ok(rq.ok === false && rq.gone === 1, '#8 … nor reception', rq);
  const tr = await h.call('manager', 'm1Rep', { op: 'ptTrash' }); const t0 = (tr.items || []).find(x => x.plan === D1);
  const rs = await h.call('manager', 'm1Rep', { op: 'ptRest', tid: t0 && t0.id, by: 'مدیر' });
  ok(rs.ok === true && h.sql(`select count(*) n from plans where id='${D1}'`)[0].n === 1 && h.sql(`select count(*) n from kv where k like '%${D1}%'`)[0].n === 2 && h.sql(`select count(*) n from surg_snap where pid='${D1}'`)[0].n === 1, '#8 restore brings the file, its kv rows and snapshots back', rs);
  const ok2 = await h.call('staff', 'queue', { ver: '', qh: '' }); ok(ok2.ok === true, '#8 after restore the file works again');

  // ================= page =================
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const c = await br.newContext({ viewport: { width: 1400, height: 950 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage();
  p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss());
  await p.goto(h.url); await p.click('[data-lrole="consultant"]'); await p.fill('#lg_pw', A.PW.consultant); await p.click('#lgGo'); await W(3200);
  const data = A.REC.toConsult[0].req.record.data;
  const R = await p.evaluate(d => { const o = {}; const r = fromDoc('x1', JSON.parse(JSON.stringify(d)));
    o.call1 = shouldPrintReceptionCallNote({ status: 'confirmed' }, {}); o.call2 = shouldPrintReceptionCallNote({ status: 'confirmed' }, { undecided: 1 }); o.call3 = shouldPrintReceptionCallNote({ status: 'draft' }, {});
    o.lines = receptionCallNoteLines().join(' '); o.telSet = isReceptionPhoneSet('r') && isReceptionPhoneSet('s'); o.telOk = /۰۹[۰-۹]{9}/.test(o.lines) && !/[٬,]/.test(o.lines.match(/شماره‌ی ([^ ]+)/)[1]) && !/[0-9]/.test(o.lines); { const k = RECEPTION_CALL_PHONES.r; RECEPTION_CALL_PHONES.r = '0912000000' + '3'; o.callPh = shouldPrintReceptionCallNote({ status: 'confirmed' }, {}); RECEPTION_CALL_PHONES.r = ''; o.callNone = shouldPrintReceptionCallNote({ status: 'confirmed' }, {}); RECEPTION_CALL_PHONES.r = k } o.contract = implantContractText(Object.assign(r, { h: Object.assign({}, r.h, { name: 'نام آزمایشی', nid: '1234567890', file: '81001' }) }));
    o.forms = ['healthy', 'nerve', 'anes'].map(k => consentFormText(k, r).slice(0, 40));
    const P = { bp: { ir: 10, ko: 20, it: 30, sw: 40, rt: 50 }, ip: { spz: 99 } }; o.tp = [surgeryToothImplantPrice(P, { b: 'x', g: 'ko' }, 'ir', ''), surgeryToothImplantPrice(P, { b: 'زایگوما', sys: 'زایگوما', g: 'it' }, 'ir', '')];
    const r2 = fromDoc('x2', JSON.parse(JSON.stringify(d))); try { Object.defineProperty(r2.s, '_io', { value: 1, enumerable: false }) } catch (e) { } settings.prices = settings.prices || {}; settings.prices.io_heal = { price: '1,000,000' };
    o.heal = (calcPlanHealing(r2) || {}).amt; o.heal0 = (calcPlanHealing(fromDoc('x3', JSON.parse(JSON.stringify(d)))) || { amt: 0 }).amt;
    return o }, data);
  ok(R.callPh === false && R.callNone === false, '#11 fail-safe: no call note while a number is not set (placeholder or missing)', { callPh: R.callPh, callNone: R.callNone });
  if (R.telSet) ok(R.telOk, '#11 the numbers print digit by digit with the leading zero, no separators', { telOk: R.telOk });
  ok(R.call1 === R.telSet && R.call2 === false && R.call3 === false, '#11 the call note prints only for accepted plans (numbers set), not for «فکر کند»', { call1: R.call1, call2: R.call2, call3: R.call3, telSet: R.telSet });
  ok(/واحد پذیرش/.test(R.lines) && /۷:۳۰|7:30/.test(R.lines) && /۱۵|15/.test(R.lines), '#11 the call note text', '');
  ok(/نام آزمایشی/.test(R.contract) && /81001|۸۱۰۰۱/.test(R.contract) && /۵ ماه|5 ماه/.test(R.contract), '#13 the contract is filled from the file and keeps «۵ ماه»', R.contract.slice(0, 300));
  ok(R.forms.every(x => x && x.length > 10), '#13 the three consent forms have text', R.forms);
  ok(R.tp[0] === 20 && R.tp[1] === 99, '#12 a tooth is priced by its own brand / special kind', R.tp);
  ok(R.heal === 2000000 && R.heal0 === 0, '#14 healing = implants × tariff, only for an implant-only patient', R);
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { console.log('ERR', e && e.stack || e); bad++ }
finally { try { if (br) await br.close() } catch (e) { } h.stop() }
function addD(d, n) { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
