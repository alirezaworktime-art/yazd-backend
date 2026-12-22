// stopped-surgery-discount.test.mjs (server): the 5% cash discount of the surgery part after a finished or stopped surgery is of the work done and charged,
// not of the whole planned surgery part; one given before the stop comes down to it, and the balance asked at the stop counts it.
// Run: node scripts/run-test.mjs tests/surgery/stopped-surgery-discount/stopped-surgery-discount.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.surgSave[0].req.id;
const sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}'), rnd = v => v >= 1e6 ? Math.round(v / 1e6) * 1e6 : Math.round(v);
const bal = async id => (await h.must('consultant', 'get', { id })).bal || {};
/* one session: the surgery cost «actual» with its prosthesis share «prs» */
const operated = async (name, x, finish) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await h.appt(id, name, 'surg', h.today(), h.tasks(id).find(t => t.kind === 'book').id);
  await h.must('staff', 'q9Allow', { id, reason: 'تأیید مدیریت در آزمون' }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = !!finish; q.pm = 1; if (x.hl) q.session.hl = x.hl;
  const o = h.sql(`select total, data from plans where id='${id}'`)[0]; q.planned = Number(o.total); q.actual = x.actual; if (x.prs !== undefined) q.prs = x.prs; await h.must('surgery', 'surgSave', q);
  const pt = JSON.parse(o.data).parts, T = Number(o.total); return { id, T, S: Math.round(pt.S * T / (pt.S + pt.P)) } };
const disc = (id, op) => h.call('staff', 'm52SurgDisc', { id, op, by: 'منشی' });
const stop = async (id, ex1) => { let r = await h.call('staff', 'surgStop', { id, by: 'منشی', note: 'ادامه نداد' }); const m = /^EX1\|(\d+)/.exec(r.error || ''); if (m) { r = await h.call('staff', 'surgStop', { id, by: 'منشی', note: 'ادامه نداد', ex1: ex1 || { mode: 'collect', due: h.today(), note: 'آزمون' } }); r.asked = Number(m[1]) } return r };
try {
  // ---- offered after the stop
  const a = await operated('نمونه توقف یک', { actual: 14500000, prs: 0 }); let r = await disc(a.id, 'info'); ok(r.can === 1 && r.S === a.S && r.amt === rnd(a.S * 0.05) && r.amt >= 1000000, 'while the surgery goes on: 5% of the plan surgery part, as before', { r, a });
  r = await stop(a.id); ok(r.ok, 'stopped after one session', r); r = await disc(a.id, 'info'); ok(r.can === 1 && r.S === 14500000 && r.amt === 725000, 'after the stop: 5% of the work done', r);
  const t0 = (await bal(a.id)).total; r = await disc(a.id, 'on'); ok(r.ok && r.amt === 725000 && (await bal(a.id)).total === t0 - 725000, '«on» takes that amount off', r);
  r = await disc(a.id, 'off'); ok(r.ok && (await bal(a.id)).total === t0 && !sg(a.id).waived, '«off» gives it back whole', r);
  // ---- given before the stop
  const b = await operated('نمونه توقف دو', { actual: 14500000, prs: 0 }); r = await disc(b.id, 'on'); const was = r.amt; ok(was === rnd(b.S * 0.05) && sg(b.id).waived === was, 'given before the stop: of the plan', r);
  r = await stop(b.id); let s = sg(b.id), B = await bal(b.id); ok(r.ok && s.m52d.amt === 725000 && s.waived === 725000 && s.m52d.pct === 5, 'the stop brings it down to the work done', { r, m: s.m52d, w: s.waived });
  ok(B.total === 14500000 - 725000 && r.asked === B.rest, 'the file asks 14,500,000 − 725,000, and the stop asked exactly that', { B, asked: r.asked });
  ok(h.sql(`select count(*) c from events where plan='${b.id}' and kind='m52SurgDisc'`)[0].c === 2, 'the change is in the file history');
  r = await disc(b.id, 'off'); s = sg(b.id); ok(r.ok && !s.waived && !s.m52d && !/تخفیف/.test(s.waiveNote || ''), '«off» afterwards leaves nothing', { w: s.waived, n: s.waiveNote });
  // ---- the patient goes on with the surgery after a stop: the amount given is back with the next session, not by the referral alone
  const u = await operated('نمونه توقف شش', { actual: 14500000, prs: 0 }); await disc(u.id, 'on'); r = await stop(u.id); const w1 = sg(u.id).waived;
  await h.call('staff', 'q9Allow', { id: u.id, reason: 'ادامه‌ی جراحی در آزمون' }); r = await h.call('staff', 'toSurgery', { id: u.id, payAck: 'ادامه‌ی جراحی در آزمون' }); ok(r.ok && w1 === 725000 && sg(u.id).waived === 725000, 'referred again: still the work done', { r, w1, w: sg(u.id).waived });
  { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(u.id)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = false; q.pm = 1; q.dupOk = 1; q.planned = u.T; q.actual = 20000000; q.prs = 0; r = await h.call('surgery', 'surgSave', q); }
  s = sg(u.id); ok(r.ok && s.waived === was && s.m52d.amt === was && s.m52d.was === undefined, 'the next session: as it was given', { r, w: s.waived, m: s.m52d });
  r = await stop(u.id); ok(r.ok && sg(u.id).waived === rnd(20000000 * 0.05), 'stopped again: of the work of both sessions', { r, w: sg(u.id).waived });
  // ---- the prosthesis share and the healing deposit are not discounted
  const HP = 1000000, c = await operated('نمونه توقف سه', { actual: 20000000, prs: 4000000, hl: 2 });
  { const d = JSON.parse(h.sql(`select data from plans where id='${c.id}'`)[0].data); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: String(HP) }); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${c.id}'`); }
  await stop(c.id); r = await disc(c.id, 'info'); ok(r.S === 16000000 && r.amt === 700000, 'the prosthesis part and the healing deposit stay out', r);
  // ---- an amount saved without the prosthesis share (an older page): never more than the plan's surgery part
  const e = await operated('نمونه توقف چهار', { actual: 50000000 }); await stop(e.id); r = await disc(e.id, 'info'); ok(r.amt === rnd(Math.min(e.S, 50000000) * 0.05), 'without prs: at most the plan surgery part', { r, e });
  // ---- a stop whose rest is waived keeps both
  const f = await operated('نمونه توقف پنج', { actual: 14500000, prs: 0 }); await disc(f.id, 'on'); r = await stop(f.id, { mode: 'waive', note: 'آزمون' }); B = await bal(f.id); ok(r.ok && B.rest === 0 && !(B.credit > 0), 'the rest waived at the stop ends at zero', { r, B });
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
