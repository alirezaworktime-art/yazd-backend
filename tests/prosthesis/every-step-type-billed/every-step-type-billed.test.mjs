// every-step-type-billed.test.mjs (server): the typed amount of every step type of the «کار امروز» sheet reaches the day's automatic invoice and the
// books, whichever step type was used first. The night guard, the surgical guide, the immediate-load PMMA and the tooth-crown impression have no service in
// the catalog at the start: each gets a service of its own the first time it is recorded.
// Fails on the code where the id of such a service came from the first letters of its name: «قالبگیری …» is the same for all four, so only the first one
// used got a service; the typed amount of the other three was in no invoice and not in the books.
// A session recorded by that code and left in no invoice stays so: its amount is not added to the patient's account when something else of its day is
// counted again (another session that day, the manager's rebuild), also after the step got a service of its own.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const lines = (id, day) => h.sql(`select lines from fin_inv where plan='${id}' and st='ok' and day='${day}'`).flatMap(v => JSON.parse(v.lines || '[]')).map(l => [l.name, Number(l.qty), Number(l.amt)]);
const books = id => Number(h.sql(`select coalesce(sum(l.dr),0)-coalesce(sum(l.cr),0) v from fin_line l where l.live=1 and l.acc='1106' and l.party like '%${id}%'`)[0].v);
const pt = { LR6: 'a', UR6: 'a' };
const sess = (id, work, amt) => h.call('surgery', 'prosSess', { id, work, ty: work, pt, redo: false, cem: work === 'cem' ? 'gc' : '', amt, result: '', note: '', by: 'پزشک', sendId: uuid() });
const NAMES = { ng: 'قالبگیری نایت‌گارد', sgd: 'قالبگیری سرجیکال گاید', pmmail: 'قالبگیری PMMA ایمدیت لود', crimpr: 'قالبگیری روکش دندانی' };
try {
  const A = await h.add('بیمار همه‌ی مرحله‌ها'); await h.plan(A, 'بیمار همه‌ی مرحله‌ها'); await h.confirm(A, 'بیمار همه‌ی مرحله‌ها', 'book'); const tk = h.tasks(A).find(t => t.kind === 'book'); await h.appt(A, 'بیمار همه‌ی مرحله‌ها', 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id: A, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(A), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id: A });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(A)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  const rx0 = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id: A, ids: [rx0.items[0].id], by: 'منشی' });
  await h.call('staff', 'fxFile', { op: 'set', id: A, file: String(2000 + Math.floor(Math.random() * 7000)), by: 'منشی' }); await h.call('staff', 'discharge', { id: A, by: 'منشی', payAck: 'آزمون ترخیص' });
  await h.must('surgery', 'prosMap', { id: A, map: pt, note: '', by: 'پزشک' });
  // ---- each step type on a day of its own
  let amt = 800000;
  for (const w of ['ng', 'sgd', 'pmmail', 'crimpr', 'cem', 'fix', 'essix', 'pmma']) { await h.travel(1); amt += 10000; const d = h.today(), k = books(A), r = await sess(A, w, amt), L = lines(A, d);
    ok(r.ok === true && L.length === 1 && L[0][2] === amt && (!NAMES[w] || L[0][0] === NAMES[w]) && books(A) - k === amt, `${w}: ${amt} on one line of the day's invoice and in the books`, [r, L, books(A) - k]) }
  // ---- two of them on one day: two lines of their own
  await h.travel(1); { const d = h.today(), k = books(A); await sess(A, 'sgd', 500000); await sess(A, 'ng', 300000); const L = lines(A, d);
    ok(L.length === 2 && L.some(l => l[0] === NAMES.sgd && l[2] === 500000) && L.some(l => l[0] === NAMES.ng && l[2] === 300000) && books(A) - k === 800000, 'a guide of 500,000 and a night guard of 300,000 the same day: two lines, 800,000 in the books', [L, books(A) - k]) }
  // ---- the services are rows of their own, one per name
  { const S = Object.values(NAMES).map(n => h.sql(`select id from fin_svc where name='${n}'`)); ok(S.every(x => x.length === 1) && new Set(S.map(x => x[0].id)).size === 4, 'four services, each once', S) }
  // ---- an older session (no mark) whose step had no service of its own then: the row of the shared id is another step's
  { await h.travel(1); const d = h.today(), at = new Date(Date.now() + h.off() * 864e5).toISOString(), k = books(A), id0 = 'svpk4' + Buffer.from(NAMES.pmmail).toString('hex').slice(0, 24);
    h.sql(`insert or ignore into fin_svc (id,name,cat,price,rule,ord,active) values ('${id0}','خدمت مرحله‌ی دیگر','p',0,'doctor',995,1)`);
    const pr = JSON.parse(h.sql(`select pros from plans where id='${A}'`)[0].pros); pr.sess.push({ at, day: d, by: 'پزشک', work: 'pmmail', ty: 'pmmail', res: '', note: '', pt, redo: 0, cem: '', amt: 5000000 });
    h.sql(`update plans set pros='${JSON.stringify(pr).replace(/'/g, "''")}' where id='${A}'`);
    const r = await sess(A, 'cem', 300000); let L = lines(A, d); ok(r.ok && L.length === 1 && L[0][2] === 300000 && books(A) - k === 300000, 'an older session left in no invoice is not billed by another session of its day', [r, L, books(A) - k]);
    await h.travel(1); const m = await h.call('manager', 'td1Reshare', { op: 'run' }); L = lines(A, d); ok(m.ok && L.length === 1 && books(A) - k === 300000, 'nor by the rebuild of the manager', [m, L, books(A) - k]) }
} catch (e) { console.log('ERR', e.stack); bad++; }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); h.stop(); setTimeout(() => process.exit(bad ? 1 : 0), 300);
