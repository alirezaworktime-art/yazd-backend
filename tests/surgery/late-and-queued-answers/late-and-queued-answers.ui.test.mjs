// late-and-queued-answers.ui.test.mjs: an identical second session of the day saved offline asks the duplicate question and is recorded once on «yes»;
// «ثبت انجام» shows only the implants and pictures of the patient in its title when an earlier patient's answer arrives late
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A; const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ };
const OLD = REC.queueAdd[0].req.id, PE = [];
const ready = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await h.appt(id, name, 'surg', h.today(), h.tasks(id).find(t => t.kind === 'book').id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const ses = id => JSON.parse(JSON.stringify(REC.surgSave[0].req.session).split(OLD).join(id));
const first = async (id, finish) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = finish; await h.must('surgery', 'surgSave', q) };
const nses = id => h.sql(`select coalesce(json_array_length(surg,'$.sessions'),0) n from plans where id='${id}'`)[0].n;
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await b.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return { c, p } };
try {
  // ---- the queued second session
  const D = await ready('جلسه‌ی دوم'); await first(D, false); await h.must('staff', 'toSurgery', { id: D }); ok(nses(D) === 1, 'setup: one session today, referred to surgery again', nses(D));
  // ---- two uncovery appointments today, on different teeth
  const B = await ready('آنکاوری اول'), C = await ready('آنکاوری دوم'); await first(B, true); await first(C, true);
  const tB = Object.keys(JSON.parse(h.sql(`select surg from plans where id='${B}'`)[0].surg).sessions[0].imp); h.sql(`update plans set surg=replace(replace(surg,'"${tB[0]}"','"LL4"'),'"${tB[1] || 'none'}"','"UL4"') where id='${C}'`);
  await h.appt(B, 'آنکاوری اول', 'uncover', h.today(), '', '10:00'); await h.appt(C, 'آنکاوری دوم', 'uncover', h.today(), '', '10:30');
  for (const id of [B, C]) await h.must('staff', 'apptRef', { aid: h.appts(id).find(a => a.kind === 'uncover').id, op: 'set', id, by: 'منشی' });
  const { c, p } = await login('surgery');
  await c.setOffline(true);
  const q1 = await p.evaluate(async ({ s, name }) => { openRoleTile('surg'); openSurg(queueItems.find(q => q.name === name)); await new Promise(r => setTimeout(r, 600)); pendingSessionReview = { ses: s, fin: false, all: surgeryDay.prev.concat([s]) }; await surgCommit(document.createElement('button')); return offlineSurgerySessions.length }, { s: ses(D), name: 'جلسه‌ی دوم' }); ok(q1 === 1, 'offline: the second session is kept on the device', q1);
  await c.setOffline(false); await p.evaluate(() => sendOfflineSurgerySessions(true)); await W(2500);
  const e1 = await p.evaluate(() => (offlineSurgerySessions[0] || {}).err || ''); ok(/احتمالاً دوباره/.test(e1) && nses(D) === 1, 'online: the server asks for a yes; nothing recorded yet', e1);
  await p.click('[data-m38="retry"]'); await W(800);
  ok(await p.evaluate(() => !!activeDialog && /جلسه‌ی تکراری/.test(document.getElementById('uxAskT').textContent)), 'retry asks the duplicate question');
  if (await p.evaluate(() => !!activeDialog)) { await p.click('#uxAskNo'); await W(1500) } ok(nses(D) === 1 && await p.evaluate(() => offlineSurgerySessions.length) === 1 && await p.evaluate(() => /ثبت نشد/.test(document.getElementById('m38Bar').innerText)), '«no»: not recorded, the session stays on the device with its message');
  await p.click('[data-m38="retry"]'); await W(800); if (await p.evaluate(() => !!activeDialog)) await p.click('#uxAskOk'); await W(2500);
  ok(nses(D) === 2 && await p.evaluate(() => offlineSurgerySessions.length) === 0, '«yes»: recorded once and gone from the device', { n: nses(D) });
  // ---- the late answer of the patient opened before
  await p.evaluate(() => pollQueue(true)); await W(2000); await p.evaluate(() => { try { openRoleTile('unc') } catch (e) { } }); await W(500);
  await c.route('**/*', async r => { const d = r.request().postData() || ''; if (r.request().method() === 'POST' && /"action":"get"/.test(d) && d.includes(B)) await W(2500); return r.continue() });
  const press = id => p.evaluate(id => { const t = document.querySelector(`[data-adoc][data-adp="${id}"]`); if (t) t.click(); return !!t }, id);
  ok(await press(B), 'setup: «ثبت انجام» of the first patient'); await W(200); await p.evaluate(() => document.getElementById('dpkClose').click()); ok(await press(C), 'setup: «ثبت انجام» of the second patient'); await W(9000);
  const s = await p.evaluate(() => ({ boxes: document.querySelectorAll('#dpkSheet .p5fail').length, un: [...document.querySelectorAll('#dpkSheet [data-clht]:not([disabled])')].map(x => x.dataset.clht), imp: Object.keys(implantFailure.imp), strip: [...document.querySelectorAll('#dpkSheet .q6strip')].map(x => x.dataset.q6plan) }));
  ok(s.boxes === 1 && s.un.includes('LL4') && !s.un.includes(tB[0]) && s.imp.includes('LL4') && !s.imp.includes(tB[0]), 'the sheet lists only the implants of its own patient', { b: s.boxes, un: s.un, imp: s.imp });
  ok(s.strip.length === 1 && s.strip[0] === C, 'the sheet shows only the pictures of its own patient', s.strip);
} catch (e) { console.log('ERR', e.stack.slice(0, 600)); bad++ }
ok(!PE.length, 'no page errors', PE.slice(0, 3)); await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
