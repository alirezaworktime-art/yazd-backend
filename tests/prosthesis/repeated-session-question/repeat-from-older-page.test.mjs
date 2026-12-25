// repeat-from-older-page.test.mjs (server): the «کار امروز» sheet of a page opened before the sheet learned to ask sends its session without the session
// key. The server keys every session itself, so the same work, result and teeth saved again that day from such a page are not recorded a second time
// (no second invoice line, no second doctor's share, a typed amount owed once): the answer is a refusal that asks for the page to be refreshed — not
// «already recorded», which that page would show as a saved session. A page that can ask is asked (dup1) whichever page saved the first session, also
// when the first one was saved by the earlier version (a session without a key). Other teeth and another day are new sessions.
// Fails on the code where a request without the key was never checked and its session kept no key: both were recorded, billed and owed twice.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const P = id => JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}');
const tehranDayOf = at => new Date(Date.parse(at) + 3.5 * 36e5).toISOString().slice(0, 10); // a second delivery keeps its time only
const today = id => P(id).sess.filter(s => (s.day || tehranDayOf(s.at)) === h.today()).length;
const file = async id => { const g = await h.call('staff', 'get', { id }); return { rest: g.bal.rest, d: g.owe.d } };
const lines = (id, day) => h.sql(`select lines from fin_inv where plan='${id}' and st='ok' and day='${day}'`).flatMap(v => JSON.parse(v.lines || '[]')).map(l => [l.name, Number(l.qty), Number(l.amt)]);
const books = id => Number(h.sql(`select coalesce(sum(l.dr),0) dr from fin_line l where l.live=1 and l.acc='1106' and l.party like '%${id}%'`)[0].dr);
const sess = (id, x) => h.call('surgery', 'prosSess', Object.assign({ id, result: '', note: '', by: 'پزشک', sendId: uuid() }, x));
const key = () => 'm61|' + h.today() + '|sheet' + uuid().slice(0, 8); // the page's marker: the server builds its own key from the request
const refused = r => !!r && r.ok === false && !r.dup1 && /صفحه را تازه کنید/.test(r.error || '');
const pt = { LR6: 'a', UR6: 'a' }, both = ['LR6', 'UR6'];
// the request of the sheet as a page opened earlier sends it (no key, no list of worked teeth), and as today's page sends it
const older = x => Object.assign({ ty: x.work, pt, redo: false, cem: '', amt: '' }, x);
const newer = x => Object.assign(older(x), { dkt: ['impr', 'deliv', 'deliv2'].includes(x.work) ? Object.keys(x.pt || pt).filter(k => (x.pt || pt)[k] === 'a') : [], dk: key() });
try {
  // a patient with the whole plan paid, surgery finished, discharged
  const A = await h.add('بیمار صفحه‌ی باز'); await h.plan(A, 'بیمار صفحه‌ی باز'); await h.confirm(A, 'بیمار صفحه‌ی باز', 'book'); const tk = h.tasks(A).find(t => t.kind === 'book'); await h.appt(A, 'بیمار صفحه‌ی باز', 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id: A, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(A), by: 'م', note: '' }, sendId: uuid() });
  await h.must('staff', 'toSurgery', { id: A });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(A)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  const rx0 = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id: A, ids: [rx0.items[0].id], by: 'منشی' });
  await h.call('staff', 'fxFile', { op: 'set', id: A, file: String(2000 + Math.floor(Math.random() * 7000)), by: 'منشی' }); await h.call('staff', 'discharge', { id: A, by: 'منشی', payAck: 'آزمون ترخیص' });
  await h.must('surgery', 'prosMap', { id: A, map: pt, note: '', by: 'پزشک' });
  // ---- an impression saved twice from the older sheet: one session, one invoice line
  await h.travel(1); let d = h.today(); const imp = { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' };
  let r = await sess(A, older({ work: 'impr', imp })); ok(r.ok === true && today(A) === 1, 'the impression from the older sheet is recorded', r);
  r = await sess(A, older({ work: 'impr', imp })); ok(refused(r), 'the same impression again from that sheet is refused; the page is asked to be refreshed', r);
  ok(today(A) === 1, 'no second session is stored', today(A));
  { const L = lines(A, d).filter(l => l[0] === 'قالبگیری پایه'); ok(L.length === 1 && L[0][1] === 2, 'one invoice line «قالبگیری پایه» of 2 units that day', lines(A, d)) }
  await h.travel(1); await h.must('surgery', 'prosSet', { id: A, stage: 'deliv', by: 'پزشک', note: 'آزمون' });
  r = await sess(A, older({ work: 'deliv', noLabAck: 1 })); if (!r.ok || P(A).stage !== 'done') throw new Error('delivery ' + J(r));
  // ---- a second delivery with a typed amount, the older page twice
  await h.travel(1); d = h.today(); const k0 = books(A), f0 = await file(A);
  r = await sess(A, older({ work: 'deliv2', amt: 2000000 })); ok(r.ok === true && today(A) === 1, 'the second delivery of 2,000,000 from the older sheet is recorded', r);
  r = await sess(A, older({ work: 'deliv2', amt: 2000000 })); ok(refused(r) && today(A) === 1, 'the same second delivery again from that sheet is refused and not recorded', r);
  { const L = lines(A, d), f = await file(A); ok(L.length === 1 && L[0][2] === 2000000 && books(A) - k0 === 2000000, 'billed once: one line of 2,000,000', [L, books(A) - k0]);
    ok(f.rest - f0.rest === 2000000 && f.d === 2000000, 'the file owes the typed amount once', f) }
  // ---- the older page first, then a page that can ask
  r = await sess(A, newer({ work: 'deliv2', amt: 2000000 })); ok(r.ok === true && r.dup1 === 1 && today(A) === 1, 'the same work from today\'s page is asked about (the session of the older page kept its key)', r);
  r = await sess(A, Object.assign(newer({ work: 'deliv2', amt: 2000000 }), { force: true })); ok(r.ok === true && !r.dup1 && today(A) === 2, 'after the doctor\'s yes the second session is recorded', r);
  { const f = await file(A); ok(f.rest - f0.rest === 4000000 && lines(A, d).reduce((a, l) => a + l[2], 0) === 4000000, 'then both are billed and owed', [f, lines(A, d)]) }
  // ---- today's page first, then the older page
  await h.travel(1); d = h.today();
  r = await sess(A, newer({ work: 'deliv2', amt: 1000000 })); ok(r.ok === true && !r.dup1 && today(A) === 1, 'the next day the second delivery from today\'s page is a new session', r);
  r = await sess(A, older({ work: 'deliv2', amt: 1000000 })); ok(refused(r) && today(A) === 1, 'the same work from the older page afterwards is refused', r);
  ok(lines(A, d).length === 1 && (await file(A)).rest - f0.rest === 5000000, 'billed and owed once that day', [lines(A, d), await file(A)]);
  r = await sess(A, older({ work: 'deliv2', pt: { LR6: 'a' }, amt: 0 })); ok(r.ok === true && today(A) === 2, 'a second delivery of other teeth from the older page is its own session', r);
  // ---- a step without teeth: the older sheet sends the whole tooth map of the case with it, today's sheet an empty list of worked teeth
  r = await sess(A, older({ work: 'cem', cem: 'gc' })); ok(r.ok === true, 're-cement from the older sheet is recorded', r);
  r = await sess(A, older({ work: 'cem', cem: 'gc' })); ok(refused(r) && lines(A, d).filter(l => l[0] === 'چسب مجدد').length === 1, 'the same re-cement again is refused and billed once', [r, lines(A, d)]);
  r = await sess(A, newer({ work: 'cem', cem: 'gc' })); ok(r.ok === true && r.dup1 === 1 && lines(A, d).filter(l => l[0] === 'چسب مجدد').length === 1, 'today\'s page is asked about the re-cement of the older page', r);
  for (const [w, amt] of [['cem', 700000], ['fix', 600000], ['ng', 3000000], ['essix', 900000], ['pmma', 900000], ['sgd', 800000], ['pmmail', 800000]]) { const x = { work: w, amt, cem: w === 'cem' ? 'gc' : '' };
    for (const [first, second, name] of [[older, newer, 'older page, then today\'s page'], [newer, older, 'today\'s page, then the older page']]) { await h.travel(1); d = h.today(); const k = books(A); r = await sess(A, first(x)); const r2 = await sess(A, second(x));
      ok(r.ok === true && !r.dup1 && (second === newer ? r2.dup1 === 1 : refused(r2)) && today(A) === 1 && books(A) - k === amt, w + ', ' + name + ': one session, ' + amt + ' billed once', [r, r2, today(A), books(A) - k]) } }
  // ---- the first session saved by the earlier version (it kept no key), the same day
  await h.travel(1); d = h.today();
  r = await sess(A, older({ work: 'deliv2', amt: 700000 })); if (!r.ok) throw new Error('second delivery ' + J(r));
  { const pr = P(A), s = pr.sess[pr.sess.length - 1]; delete s.dk; delete s.ar; pr.lastSess = s; h.sql(`update plans set pros='${JSON.stringify(pr).replace(/'/g, "''")}' where id='${A}'`) }
  r = await sess(A, newer({ work: 'deliv2', amt: 700000 })); ok(r.ok === true && r.dup1 === 1 && today(A) === 1, 'today\'s page is asked about a session the earlier version saved today', r);
  r = await sess(A, older({ work: 'deliv2', amt: 700000 })); ok(refused(r) && today(A) === 1, 'the older page is refused for it', r);
  await h.travel(1); r = await sess(A, older({ work: 'deliv2', amt: 0 })); ok(r.ok === true && today(A) === 1, 'the next day the same work is a new session', r);
} catch (e) { console.log('ERR', e.stack); bad++; }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); h.stop(); setTimeout(() => process.exit(bad ? 1 : 0), 300);
