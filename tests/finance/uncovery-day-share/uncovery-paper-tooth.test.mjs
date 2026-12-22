// uncovery-paper-tooth.test.mjs (server): td4 — a tooth placed only in a paper-course session (ses.arc; it has no uncovery life on the site, its share
// is in the paper file's own lines) and uncovered on the site is still marked uncovered (pr.unc) and logged («آنکاوری — دندان …»), as before td4, and
// gets no uncovery-share record. Fails on the code that dropped every tooth without a life (nothing marked, nothing logged).
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 1500) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, at) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = at || new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  q.session.s.ext.sel = []; q.session.st = {}; q.session.ucv = 1; Object.keys(q.session.imp).forEach(k => { q.session.imp[k] = Object.assign({}, q.session.imp[k], { ht: 'cover' }); }); q.planned = T(id); q.actual = T(id); return q };
try {
  /* P: a tooth placed in a paper-course session (ses.arc), uncovered on the site */
  const nP = 'بیمار پرونده کاغذی', P = await mk(nP); let r = await h.call('surgery', 'surgSave', body(P, nP)); ok(r.ok, 'P: surgery', r);
  const sg = JSON.parse(h.sql(`select surg from plans where id='${P}'`)[0].surg); sg.sessions.forEach(s => { s.arc = 1; }); h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}' where id='${P}'`);
  await h.travel(1); const tk = h.tasks(P).filter(t => t.kind === 'uncover' && !t.done); ok(tk.length, 'P: uncover task', h.tasks(P));
  for (const t of tk) { r = await h.call('staff', 'taskDone', { id: t.id, how: 'did', note: '', by: 'منشی' }); ok(r.ok, 'P: uncovered', r); }
  const pr = JSON.parse(h.sql(`select pros from plans where id='${P}'`)[0].pros || '{}'); console.log('P pr.unc', J(pr.unc), 'log', J((pr.log || []).map(l => l.note)));
  ok(pr.unc && Object.keys(pr.unc).length === Object.keys(sg.sessions[0].imp).length, 'P: the paper-course teeth are marked uncovered (pr.unc), as on origin/main', pr.unc);
  const K = Object.keys(sg.sessions[0].imp); ok(K.length && (pr.log || []).some(l => /^آنکاوری — دندان /.test(l.note || '') && K.every(k => l.note.includes(k))), 'P: the uncovery is logged with its teeth', (pr.log || []).map(l => l.note));
  const UR = (() => { try { return h.sql(`select tooth from unc_rec where plan='${P}'`); } catch (e) { return []; } })(); ok(UR.length === 0, 'P: no uncovery-share record for a paper-course tooth', UR);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
