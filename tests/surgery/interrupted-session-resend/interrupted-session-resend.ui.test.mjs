// interrupted-session-resend.ui.test.mjs — a surgery session kept on the device whose first attempt was cut off on the server («هنوز در حال انجام است») is
// sent again by itself; and the «ادامه درمان» sheet: «بدون این دندان» books no re-implant, a visit already booked is named in the message.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A; const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 400))); if (!c) bad++; };
const OLD = REC.queueAdd[0].req.id, n1 = 'قطع سرور', n2 = 'ادامه‌ی بدون دندان';
const ready = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await h.appt(id, name, 'surg', h.today(), h.tasks(id).find(t => t.kind === 'book').id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = true; return q };
const id1 = await ready(n1), id2 = await ready(n2), day = n => new Date(Date.now() + n * 864e5 + 3.5 * 36e5).toISOString().slice(0, 10);
const nses = id => h.sql(`select coalesce(json_array_length(surg,'$.sessions'),0) n from plans where id='${id}'`)[0].n;
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await b.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => { console.log('PAGEERR', e.message.slice(0, 200)); bad++; });
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); return p };
try {
  const p = await login('surgery'), q = body(id1, n1);
  h.sql(`insert or replace into kv (k,v,t) values ('sid:surgSave:${q.sendId}','{"pending":1}',${Date.now()})`); // the attempt a server stop cut off
  await p.evaluate(({ q, id, name }) => { offlineSurgerySessions.push({ id, name, n: 1, at: Date.now(), role: 'surgery', p: q }); return sendOfflineSurgerySessions(false) }, { q, id: id1, name: n1 });
  const s = await p.evaluate(() => ({ q: offlineSurgerySessions.length, err: (offlineSurgerySessions[0] || {}).err || '', bar: document.getElementById('m38Bar').innerText })); ok(s.q === 1 && !s.err && !/ثبت نشد/.test(s.bar) && nses(id1) === 0, 'still running on the server: the session waits, it is not called «ثبت نشد»', s);
  h.sql(`update kv set t=0 where k='sid:surgSave:${q.sendId}'`); await p.evaluate(() => sendOfflineSurgerySessions(false)); await W(500); ok(nses(id1) === 1 && (await p.evaluate(() => offlineSurgerySessions.length)) === 0, 'the automatic retry records it');
  // recorded, but the answer was lost in the stop; kept on the device by an older page with that message
  h.sql(`update kv set v='{"pending":1}', t=0 where k='sid:surgSave:${q.sendId}'`);
  await p.evaluate(({ q, id, name }) => localStorage.setItem('implantSgQ', JSON.stringify([{ id, name, n: 1, at: Date.now(), role: 'surgery', p: q, err: 'هنوز در حال انجام است؛ کمی بعد دوباره تلاش می‌شود.' }])), { q, id: id1, name: n1 });
  await p.reload(); await W(7000); const t = await p.evaluate(() => ({ q: offlineSurgerySessions.length, err: (offlineSurgerySessions[0] || {}).err || '' })); ok(t.q === 0 && nses(id1) === 1, 'an older kept session is sent by itself and answered as recorded, once', t);
  await p.context().close();
} catch (e) { console.log('ERR', e.message.slice(0, 300)); bad++; }
try {
  await h.must('surgery', 'surgSave', body(id2, n2)); await h.must('doctor', 'prosSet', { id: id2, stage: 'impr', by: 'پ', note: '' }); await h.appt(id2, n2, 'impr', day(5)); const p = await login('doctor');
  const T = Object.keys(JSON.parse(h.sql(`select surg from plans where id='${id2}'`)[0].surg).sessions[0].imp); if (T.length < 2) throw new Error('one implant only');
  const m = await p.evaluate(async ({ id, name, t }) => { await openProsthesisActionSheet(id, name); const seen = []; const _t = toast; toast = x => { seen.push(x); return _t.apply(null, arguments) }; continueTreatmentState.ft = [t]; continueTreatmentState.fo = 'wo'; continueTreatmentState.rem = 'y'; continueTreatmentState.wt = []; continueTreatmentState.nx = 'impr'; continueTreatmentState.days = 3; continueTreatmentState.day = ''; await saveContinueTreatment(document.getElementById('m61Save')); toast = _t; return { seen, msg: document.getElementById('m61Msg').textContent } }, { id: id2, name: n2, t: T[0] });
  const f = JSON.parse(h.sql(`select pros from plans where id='${id2}'`)[0].pros).fails; ok(f && f[0].wo === 1 && f[0].removed && !h.tasks(id2).some(x => x.kind === 'book' && !x.done), '«بدون این دندان» from the sheet: no re-implant booking', [m, f, h.tasks(id2)]);
  ok(m.seen.some(x => /از قبل ثبت است/.test(x)) && !h.tasks(id2).some(x => x.kind === 'reno' && !x.done), 'the visit already booked is named and no task is added', m);
  const bn = await p.evaluate(pr => implantFailureBannerHtml(pr, true), JSON.parse(h.sql(`select pros from plans where id='${id2}'`)[0].pros)); ok(/بدون این دندان/.test(bn) && !/کاشت دوباره/.test(bn), 'the card does not promise a re-implant', bn);
} catch (e) { console.log('ERR', e.message.slice(0, 300)); bad++; }
await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
