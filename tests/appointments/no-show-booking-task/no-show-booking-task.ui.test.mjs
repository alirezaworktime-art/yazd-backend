// no-show-booking-task.ui.test.mjs (server + page): the patient did not come — the task of giving the appointment is open again for reception, today and once; it closes
// with the new appointment (from the task or from the calendar) and when «نیامد» is taken back. Also for a patient operated before. The task of a surgery that did take
// place, and of a patient who already has another appointment for the same work, stays closed. Run: WORKER=<bundle> node no-show-booking-task.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
import { start, uuid, PW, REC } from '../../harness/audit/A.mjs';
let bad = 0; const PE = [], W = ms => new Promise(r => setTimeout(r, ms)), ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const h = await start(), day = n => new Date(Date.parse(h.today()) + n * 864e5).toISOString().slice(0, 10), OLD = REC.surgSave[0].req.id;
const open = (id, kinds = ['book', 'reno', 'suture', 'uncover', 'impr']) => h.sql(`select id, kind, due, info, note from tasks where plan='${id}' and done=0`).filter(t => kinds.includes(t.kind));
const mk = async n => { const id = await h.add(n); await h.plan(id, n); await h.confirm(id, n, 'book'); return id };
const last = (id, k) => h.sql(`select id, task, st, day from appts where plan='${id}' and kind='${k}' order by created desc, rowid desc`)[0], set = (aid, st) => h.must('staff', 'apptSet', { aid, st, by: 'منشی' });
const operate = async (id, finish = true) => { await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون' }); const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = finish; q.dupOk = 1; q.pm = 1; q.planned = q.actual = 51e6; Object.values(q.session.imp).forEach(m => m.ht = 'cover'); return h.must('surgery', 'surgSave', q) };
const part = async (t, f) => { try { await f() } catch (e) { ok(false, t + ' stopped ' + String(e.stack).slice(0, 400)) } };

/* the patient of the page below (before the clock moves) */
const pg = await mk('کاربر نیامده'); await h.appt(pg, 'x', 'surg', h.today(), open(pg)[0].id); await set(last(pg, 'surg').id, 'noshow'); const real = open(pg)[0];

await part('book', async () => { const id = await mk('جراحی نیامد'), tk = open(id)[0]; await h.appt(id, 'x', 'surg', h.today(), tk.id); ok(!open(id).length, 'the booking task closes with the appointment');
  const a = last(id, 'surg'); await set(a.id, 'noshow'); let o = open(id); ok(o.length === 1 && o[0].id === tk.id && o[0].due <= h.today() && o[0].note === 'بیمار نیامد', 'no-show: the same task is open again, today', o);
  await set(a.id, 'noshow'); ok(open(id).length === 1, 'marked twice: still one task'); await set(a.id, 'set'); ok(!open(id).length, '«نیامد» taken back: the task is closed again', open(id));
  await set(a.id, 'noshow'); await h.appt(id, 'x', 'surg', day(2)); ok(!open(id).length, 'a new appointment from the calendar closes it', open(id));
  await set(last(id, 'surg').id, 'noshow'); ok(open(id).length === 1, 'missed again: one task again', open(id));
  await h.appt(id, 'x', 'surg', day(3), open(id)[0].id); await h.must('staff', 'apptSave', { appt: { plan: id, name: 'x', phone: '09131234567', day: day(1), time: '15:00', dur: '60', kind: 'tooth', doc: '', note: '', by: 'منشی', onl: '0' }, aid: '', task: '', force: 1, sendId: uuid() });
  await set(last(id, 'tooth').id, 'noshow'); ok(!open(id).length, 'another surgery appointment is set: nothing opens', open(id)) });
await part('visits', async () => { const id = await mk('آنکاوری نیامد'); await h.appt(id, 'x', 'surg', h.today(), open(id)[0].id); await operate(id); const u = open(id, ['uncover'])[0], s = open(id, ['suture'])[0]; ok(u && s && u.due > day(30), 'after the surgery: a suture and an uncovering task', open(id));
  await h.appt(id, 'x', 'uncover', day(20), u.id); await h.travel(20); await set(last(id, 'uncover').id, 'noshow'); let o = open(id, ['uncover', 'reno']); ok(o.length === 1 && o[0].id === u.id && o[0].due === h.today(), 'an uncovering booked earlier and missed: its task is due today, not in months', [u, o]);
  const a = last(id, 'uncover'); await h.must('staff', 'apptSave', { appt: { plan: id, name: 'x', phone: '09131234567', day: day(3), time: '11:00', dur: '30', kind: 'uncover', doc: '', note: '', by: 'منشی', onl: '0' }, aid: a.id, revive: 1, task: '', sendId: uuid() }); ok(!open(id, ['uncover', 'reno']).length, 'the missed appointment moved to a new day closes it', open(id));
  await set(a.id, 'noshow'); ok(open(id, ['uncover', 'reno']).length === 1, 'missed again'); await h.appt(id, 'x', 'uncover', day(4)); ok(!open(id, ['uncover', 'reno']).length, 'a new uncovering from the calendar closes it', open(id));
  for (const st of ['cancel', 'noshow']) { await set(last(id, 'uncover').id, st); o = open(id, ['uncover', 'reno']); ok(o.length === 1 && o[0].id === u.id, 'that visit is ' + st + ' too: the same task is open again', o); await h.appt(id, 'x', 'uncover', day(4)); ok(!open(id, ['uncover', 'reno']).length, 'and closes with the next one', open(id)) }
  await h.appt(id, 'x', 'check', day(1)); await set(last(id, 'check').id, 'noshow'); o = open(id, ['reno']); ok(o.length === 1 && o[0].info === 'check', 'a visit without a task: one task to give it again', o); await h.appt(id, 'x', 'check', day(2)); ok(!open(id, ['reno']).length, 'and it closes with the new visit') });
await part('operated', async () => { const id = await mk('جراحی دوم نیامد'); await h.appt(id, 'x', 'surg', h.today(), open(id)[0].id); const first = last(id, 'surg'); await operate(id); h.sql(`update plans set queue='done' where id='${id}'`);
  h.sql(`insert into tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) values ('t-again','${id}','x','','book','${h.today()}',0,'','','','${new Date(Date.now() + h.off() * 864e5).toISOString()}','reimp')`);
  await h.travel(5); await h.appt(id, 'x', 'surg', h.today(), 't-again'); await set(last(id, 'surg').id, 'noshow'); let o = open(id, ['book']); ok(o.length === 1 && o[0].id === 't-again', 'an operated and discharged patient misses the next surgery: its task is open again', [o, h.state(id)]);
  h.sql(`update tasks set done=1 where id='t-again'`); await set(first.id, 'noshow'); ok(!open(id, ['book']).length, 'the appointment of the surgery that took place opens nothing', open(id)) });
/* the page of reception */
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const vw of [390, 1366]) { const c = await br.newContext({ viewport: { width: vw, height: 860 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="staff"]'); await p.fill('#lg_pw', PW.staff); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  const r = await p.evaluate(id => { const w = listMyQueueItems().filter(x => x.pid === id).map(x => x.why), t = [...document.querySelectorAll('#bkList .item.task')].find(x => x.querySelector(`[data-tbook="${id}"]`) || x.innerHTML.includes(id)); return { w, t: t && t.textContent.replace(/\s+/g, ' ').slice(0, 300), page: document.documentElement.scrollWidth <= innerWidth } }, pg);
  ok(r.w.length === 1 && /نیامد/.test(r.w[0]) && r.t && /سر نوبت قبلی نیامد/.test(r.t) && r.page, vw + ' reception sees one task, with the reason', r);
  if (process.env.SHOT) { await p.evaluate(id => { const x = [...document.querySelectorAll('.item')].find(x => x.offsetParent && x.innerHTML.includes(id)); if (x) x.scrollIntoView({ block: 'center' }) }, pg); await p.screenshot({ path: process.env.SHOT + '/noshow-' + vw + '.png' }) } await c.close() }
ok(!PE.length, 'no page errors', PE); await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
