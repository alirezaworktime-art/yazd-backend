// repeated-second-delivery.test.mjs (server): a session marked with the page's session key (dk) is recorded once a day — the second delivery of the
// final crown too. The same second delivery sent again (another device, the sheet saved again) answers dup1 and records nothing: one session, one
// invoice line, the typed amount owed once; only force records a second one. Other teeth and another day are new sessions; a repeat without the key
// (a page that cannot ask) is refused (repeat-from-older-page.test.mjs).
// Fails on the code where the second delivery never kept its key, so a repeat was billed (and its typed amount charged) twice.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const P = id => JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}');
const rest = async id => (await h.call('staff', 'get', { id })).bal.rest;
const lines = (id, day) => h.sql(`select lines from fin_inv where plan='${id}' and st='ok' and day='${day}'`).flatMap(v => JSON.parse(v.lines || '[]')).map(l => [l.name, Number(l.qty), Number(l.amt)]);
const sess = (id, x) => h.call('surgery', 'prosSess', Object.assign({ id, result: '', note: '', by: 'پزشک', sendId: uuid() }, x));
const key = () => 'm61|' + h.today() + '|sheet' + uuid().slice(0, 8); // the page's marker: the server builds its own key from the request
const delivered = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() });
  await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  const rx0 = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx0.items[0].id], by: 'منشی' });
  await h.call('staff', 'fxFile', { op: 'set', id, file: String(2000 + Math.floor(Math.random() * 7000)), by: 'منشی' }); await h.call('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون ترخیص' });
  const pt = { LR6: 'a', UR6: 'a' }; await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); await h.travel(1);
  let r = await sess(id, { work: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' } }); if (!r.ok) throw new Error('impression ' + J(r));
  await h.travel(1); await h.must('surgery', 'prosSet', { id, stage: 'deliv', by: 'پزشک', note: 'آزمون' });
  r = await sess(id, { work: 'deliv', pt, noLabAck: 1 }); if (!r.ok || P(id).stage !== 'done') throw new Error('delivery ' + J(r));
  return id };
try {
  const pt = { LR6: 'a', UR6: 'a' }, both = ['LR6', 'UR6'];
  const A = await delivered('بیمار دو بار تحویل'); await h.travel(1); const d = h.today(), n0 = P(A).sess.length;
  const b = { work: 'deliv2', ty: 'deliv2', pt, amt: 1000000, dkt: both };
  let r = await sess(A, Object.assign({ dk: key() }, b)); ok(r.ok === true && !r.dup1 && P(A).sess.length === n0 + 1, 'the second delivery is recorded', r);
  r = await sess(A, Object.assign({ dk: key() }, b)); ok(r.ok === true && r.dup1 === 1, 'the same second delivery again the same day answers «already recorded»', r);
  ok(P(A).sess.length === n0 + 1, 'no second session is stored', P(A).sess.length - n0);
  { const L = lines(A, d); ok(L.length === 1 && L[0][2] === 1000000, 'one invoice line of 1,000,000 that day', L) }
  ok(await rest(A) === 1000000, 'the file owes the typed amount once', await rest(A));
  r = await sess(A, Object.assign({ dk: key(), force: true }, b)); ok(r.ok === true && !r.dup1 && P(A).sess.length === n0 + 2, 'after the doctor\'s yes (force) the second one is recorded', r);
  ok(await rest(A) === 2000000 && lines(A, d).reduce((a, l) => a + l[2], 0) === 2000000, 'then both are billed and owed', [await rest(A), lines(A, d)]);
  // ---- other teeth, a step without teeth, another day, no key
  r = await sess(A, Object.assign({ dk: key() }, b, { pt: { LR6: 'a' }, dkt: ['LR6'], amt: 0 })); ok(r.ok === true && !r.dup1 && P(A).sess.length === n0 + 3, 'a second delivery of another tooth is its own session', r);
  r = await sess(A, { work: 'cem', ty: 'cem', cem: 'gc', dkt: [], dk: key() }); const n1 = P(A).sess.length; ok(r.ok === true && !r.dup1, 're-cement is recorded', r);
  r = await sess(A, { work: 'cem', ty: 'cem', cem: 'gc', dkt: [], dk: key() }); ok(r.ok === true && r.dup1 === 1 && P(A).sess.length === n1, 'the same re-cement again answers «already recorded»', r);
  ok(lines(A, d).filter(l => l[0] === 'چسب مجدد').length === 1, 're-cement is billed once', lines(A, d));
  await h.travel(1); r = await sess(A, Object.assign({ dk: key() }, b, { amt: 0 })); ok(r.ok === true && !r.dup1 && P(A).sess.length === n1 + 1, 'the next day the same work is a new session', r);
  r = await sess(A, Object.assign({}, b, { amt: 0, dkt: undefined })); ok(r.ok === false && /صفحه را تازه کنید/.test(r.error || '') && P(A).sess.length === n1 + 1, 'the same work from a page that cannot ask (no key) is not recorded; the page is asked to be refreshed', r);
} catch (e) { console.log('ERR', e.stack); bad++; }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); h.stop(); setTimeout(() => process.exit(bad ? 1 : 0), 300);
