// corrections-keep-file-money.test.mjs (server): what a later change of a surgery file may not break — a session is not corrected below the healings already
// returned; a guide the plan charges is not charged again; the treatment type changed while a file goes back to the doctor is priced; a full delete takes the
// healing-return voucher along; a paper file with a site surgery keeps its end / discharge and its site session can be corrected; lab dates are Tehran days.
// Run: WORKER=<bundle> node corrections-keep-file-money.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const row = id => h.sql(`select total, data, surg, queue, status from plans where id='${id}'`)[0], data = id => JSON.parse(row(id).data), sg = id => JSON.parse(row(id).surg || '{}');
const setData = (id, f) => { const d = data(id); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const bal = async id => (await h.must('consultant', 'get', { id })).bal || {};
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const ready = async (name, f) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); if (f) setData(id, f); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id); return id };
const marks = x => x.sessions.map(s => (s.savedAt || '') + '|' + ((s.edited && s.edited.at) || ''));
const body = (id, name, f) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.planned = Number(row(id).total); q.actual = q.planned; f(q); return q };
const section = async (t, f) => { try { await f() } catch (e) { bad++; console.log('ERR  ' + t + ' ' + String(e && e.stack || e).slice(0, 500)) } };
const healing = async (name, hl, ret) => { const id = await ready(name, d => { d.h.iOnly = 1; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1000000' }) }), T = Number(row(id).total);
  await pay(id, T + hl * 1e6); await h.must('staff', 'toSurgery', { id }); await h.must('surgery', 'surgSave', body(id, name, q => { q.session.hl = hl; q.actual = T + hl * 1e6 }));
  await h.must('staff', 'hlReturn', { id, n: ret, by: 'پذیرش', sendId: uuid() }); return { id, T, again: n => body(id, name, q => { q.n = 1; q.session.hl = n; q.actual = T + n * 1e6; q.planned = T }) } };

await section('healing', async () => {
  const { id, T, again } = await healing('بیمار عودت و اصلاح', 3, 2), b0 = await bal(id), s0 = row(id).surg; ok(b0.total === T + 1e6, 'three healings, two returned: the file owes one', b0);
  let r = await h.call('surgery', 'surgEdit', again(1)); ok(!r.ok && /عودت/.test(r.error), 'same-day edit to one healing is refused (two were returned)', r);
  ok(row(id).surg === s0, 'nothing of the session changed', { a: sg(id).actual });
  r = await h.call('manager', 'surgFix', again(1)); ok(!r.ok && /عودت/.test(r.error), 'correction to one healing is refused', r);
  ok((await bal(id)).total === T + 1e6 && row(id).surg === s0, 'the file total stays');
  r = await h.call('surgery', 'surgEdit', again(2)); ok(r.ok && (await bal(id)).total === T, 'edit to two healings (all returned) is accepted: the file is the treatment alone', { r, b: await bal(id) });
  r = await h.call('manager', 'surgFix', again(3)); ok(r.ok && (await bal(id)).total === T + 1e6, 'correction back to three is accepted', { r, b: await bal(id) });
  { const g = sg(id); g.hlRet = 5; h.sql(`update plans set surg='${JSON.stringify(g).replace(/'/g, "''")}' where id='${id}'`); }
  r = await h.call('manager', 'surgFix', again(3)); const r2 = await h.call('manager', 'surgFix', again(2)); ok(r.ok && !r2.ok && /عودت/.test(r2.error), 'a file already below its returned count: corrected with the same healings, not with fewer', { r, r2 });
});
await section('duplicate session', async () => {
  const nm = 'بیمار حذف جلسه', { id, T } = await healing(nm, 1, 1); /* one healing, returned; a second session with one more, returned too */
  await h.must('staff', 'toSurgery', { id }); await h.must('surgery', 'surgSave', body(id, nm, q => { q.session.n = 2; q.session.hl = 1; q.actual = T + 2e6; q.dupOk = 1 })); await h.must('staff', 'hlReturn', { id, n: 1, by: 'پذیرش', sendId: uuid() });
  const s0 = row(id).surg, r = await h.call('manager', 'surgDrop', { id, n: 2, why: 'تکراری', by: 'مدیر', sendId: uuid() }); ok(!r.ok && /عودت/.test(r.error) && row(id).surg === s0, 'a session whose healing was returned is not removed as a duplicate', r);
});
await section('voucher', async () => {
  const { id } = await healing('بیمار حذف کامل', 3, 2), docs = () => h.sql(`select id from fin_doc where src='hlr' and substr(ref,1,${id.length + 1})='${id}:'`), lines = L => h.sql(`select count(*) n from fin_line where doc in (${L.map(x => `'${x.id}'`).join(',')})`)[0].n;
  const D = docs(); ok(D.length === 1 && lines(D) === 2, 'the return has one voucher of two lines', D);
  const r = await h.must('manager', 'm1Rep', { op: 'ptDel', id, by: 'مدیر' }); ok(docs().length === 0 && lines(D) === 0, 'full delete takes the voucher of the return along', docs());
  await h.must('manager', 'm1Rep', { op: 'ptRest', tid: r.trash, by: 'مدیر' }); ok(J(docs()) === J(D) && lines(D) === 2, 'restore brings it back', docs());
});
await section('guide', async () => {
  await h.must('manager', 'settings', { settings: { prices: { arc_sgd: { price: '3000000' } } } });
  const run = async (nm, j, t, amt = '') => { const id = await ready(nm, d => { d.pay = Object.assign({}, d.pay, { sgdj: j, sgda: j ? '3000000' : '' }) }); await pay(id, 6e7); await h.must('staff', 'toSurgery', { id });
    const r = await h.call('surgery', 'surgSave', body(id, nm, q => { q.session.oth = [{ t: 'سرجیکال گاید — ' + t, amt }] })), S = sg(id); await h.call('accountant', 'finList', {});
    const sv = Object.fromEntries(h.sql('select id, name from fin_svc').map(x => [x.id, x.name])), G = h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines || '[]')).filter(l => (sv[l.svc] || l.name) === 'سرجیکال گاید').reduce((a, l) => a + Number(l.qty) * Number(l.price), 0);
    return { ok: r.ok, add: S.actual - Number(row(id).total), oth: S.sessions[0].oth, inv: G } };
  let x = await run('گاید همان فک', 'U', 'فک بالا'); ok(x.ok && x.add === 0 && !x.oth[0].amt && x.inv === 3e6, 'the jaw the plan has: nothing added, one guide on the invoice', x);
  x = await run('گاید هر دو', 'B', 'هر دو فک'); ok(x.ok && x.add === 0 && x.inv === 6e6, 'both jaws in the plan: nothing added', x);
  x = await run('گاید نیمه', 'U', 'هر دو فک'); ok(x.ok && x.add === 3e6 && x.oth[0].amt === 3e6 && /فک پایین/.test(x.oth[0].t) && x.inv === 6e6, 'both jaws marked, one in the plan: only the other jaw is added, both on the invoice', x);
  x = await run('گاید فک دیگر', 'U', 'فک پایین'); ok(x.ok && x.add === 3e6 && x.inv === 6e6, 'another jaw than the plan: added, both on the invoice', x);
  x = await run('گاید بدون طرح', '', 'هر دو فک'); ok(x.ok && x.add === 6e6 && x.inv === 6e6, 'no guide in the plan: both jaws added as before', x);
});
await section('type', async () => {
  const nm = 'بیمار بازنگری', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const T = Number(row(id).total), P = 12e6; setData(id, d => { d.parts = { S: T - P, P }; d.h.nid = '5123456789' });
  const pat = x => { const p = data(id).h; return Object.assign({ name: p.name, nid: p.nid, date: p.date, phone: p.phone, age: p.age, asst: p.asst, city: p.city, ref: p.ref, note: '', med: data(id).med, pOnly: 0, iOnly: 0, oOnly: 0 }, x) }, ev = () => h.sql(`select detail from events where plan='${id}' and kind='planType'`);
  let r = await h.call('staff', 'queueReopen', { id, patient: pat({ iOnly: 1, pOnly: 1 }) }); ok(!r.ok && row(id).queue !== 'waiting', 'two types at once are refused', r);
  r = await h.call('staff', 'queueReopen', { id, patient: pat({ iOnly: 1 }) }); let d = data(id);
  ok(r.ok && row(id).queue === 'waiting' && d.h.iOnly === 1 && Number(row(id).total) === T - P && d.parts.S === T - P && d.parts.P === 0, 'back to the doctor with «فقط پایه»: the prosthesis part leaves the plan', { r, t: row(id).total, T, parts: d.parts });
  ok(ev().length === 1 && ev()[0].detail.includes(String(T - P)), 'the change is in the history', ev());
  await h.must('staff', 'fx7aLeft', { id, note: 'رفت', by: 'منشی' });
  r = await h.call('staff', 'queueReopen', { id, patient: pat({ iOnly: 1 }) }); ok(r.ok && Number(row(id).total) === T - P && ev().length === 1, 'the same type again: no money, no history line', { r, t: row(id).total });
  await h.must('staff', 'fx7aLeft', { id, note: 'رفت', by: 'منشی' });
  r = await h.call('staff', 'queueReopen', { id, patient: pat({}), type: { parts: { S: 0, P } } }); ok(r.ok && Number(row(id).total) === T && !data(id).h.iOnly, 'back to «کامل»: the prosthesis part returns', { r, t: row(id).total });
  // the confirmed file waits for the doctor: a change of its type from the queue is priced too
  r = await h.call('staff', 'queueUpdate', { id, patient: pat({ iOnly: 1 }) }); ok(row(id).queue === 'waiting' && r.ok && data(id).h.iOnly === 1 && Number(row(id).total) === T - P, 'waiting, «فقط پایه» ticked in the queue: the prosthesis part leaves the plan', { r, t: row(id).total });
  r = await h.call('staff', 'queueUpdate', { id, patient: pat({}) }); ok(!r.ok && data(id).h.iOnly === 1 && Number(row(id).total) === T - P, 'waiting, back to «کامل» without the amounts (an older page): refused, nothing changes', { r, t: row(id).total });
  r = await h.call('staff', 'queueUpdate', { id, patient: pat({}), type: { parts: { S: 0, P } } }); ok(r.ok && !data(id).h.iOnly && Number(row(id).total) === T, 'with the amounts: the prosthesis part returns', { r, t: row(id).total });
  const n2 = 'بیمار تازه در صف', i2 = await h.add(n2), p2 = data(i2).h; r = await h.call('staff', 'queueUpdate', { id: i2, patient: Object.assign({}, p2, { note: '', med: null, iOnly: 1 }) }); ok(r.ok && r.total === undefined && data(i2).h.iOnly === 1, 'a new patient in the queue: the type only, no amounts needed', r);
});
await section('paper file', async () => {
  const D0 = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10), DOC = 'د. اکبر پور', nm = 'بیمار کاغذی جراحی';
  const arc = x => Object.assign({ v6: 1, name: nm, phone: '09131112233', nid: '', age: '40', city: 'یزد', doc: DOC, pfile: '7788', pays: [], disc: {}, settled: false, rem: '', open: true, stage: 'impw', type: 'fix', lines: [{ id: 'l-ext-1', k: 'ext', day: D0, doc: DOC, teeth: ['UR8'], n: 1, price: 800000 }] }, x);
  const id = (await h.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, arc: arc() })).id; h.sql(`update plans set sign='x' where id='${id}'`);
  await h.must('staff', 'toSurgery', { id }); await h.must('surgery', 'surgSave', body(id, nm, q => { q.session.n = 2; q.actual = 3e7; q.planned = 0 }));
  const a = sg(id); ok(a.finished === true && !a.dis && a.sessions.length === 2 && row(id).queue === 'surgdone', 'the surgery is finished on the site, not discharged', { f: a.finished, dis: a.dis, q: row(id).queue });
  let r = await h.call('staff', 'fxArc', { id, by: 'منشی', ackDup: 1, ackFile: 1, arc: arc({ note: 'یادداشت' }) }); const b = sg(id);
  ok(r.ok && b.finished === true && !b.dis && b.finishedAt === a.finishedAt && b.sessions.length === 2, 'an edit of the paper form keeps the end of the surgery and does not discharge', { r, f: b.finished, dis: b.dis });
  r = await h.call('manager', 'surgFix', body(id, nm, q => { q.n = 1; q.actual = 3e7 })); ok(!r.ok && /کاغذی/.test(r.error), 'the paper session is corrected in the paper form only', r);
  await h.travel(1); const k = Object.keys(b.sessions[1].imp)[0];
  r = await h.call('surgery', 'surgFix', body(id, nm, q => { q.n = 2; q.actual = 31e6; q.session.imp = JSON.parse(JSON.stringify(b.sessions[1].imp)); q.session.imp[k].d = '5' })); const c = sg(id);
  ok(r.ok && c.sessions[1].imp[k].d === '5' && c.actual === 31e6 && J(c.sessions[0]) === J(b.sessions[0]), 'the site session of a paper file is corrected on a later day', { r, d: c.sessions[1].imp[k] });
  r = await h.call('surgery', 'surgFix', body(id, nm, q => { q.n = 2; q.actual = 32e6; q.was = 3e7; q.session.imp = JSON.parse(JSON.stringify(b.sessions[1].imp)) }));
  ok(r.ok && sg(id).actual === 33e6, 'the surgery login: the recorded amount moves by the difference of the two prices', { r, a: sg(id).actual });
  r = await h.call('surgery', 'surgFix', body(id, nm, q => { q.n = 2; q.actual = 32e6; q.was = 3e7; q.seen = { s: marks(c) }; q.session.imp = JSON.parse(JSON.stringify(b.sessions[1].imp)) })); ok(!r.ok && /دوباره/.test(r.error) && sg(id).actual === 33e6, 'a page opened before another correction of the session is refused: the difference is not added twice', { r, a: sg(id).actual });
  { const q = body(id, nm, q => { q.n = 2; q.actual = 31e6; q.was = 3e7; q.seen = { s: marks(sg(id)) }; q.session.imp = JSON.parse(JSON.stringify(b.sessions[1].imp)) }); await h.must('surgery', 'surgFix', q); r = await h.call('surgery', 'surgFix', q); ok(r.ok && sg(id).actual === 34e6, 'the same request sent again changes the amount once', { r, a: sg(id).actual }); }
  await h.travel(-1);
  // the stage itself changed in the paper form: the queue moves, and the end of the surgery with it
  for (const [s, f, q] of [['impw', true, 'surgdone'], ['unc', true, 'surgdone'], ['impw', false, 'surgpart'], ['unc', true, 'surgdone']]) { r = await h.call('staff', 'fxArc', { id, by: 'منشی', ackDup: 1, ackFile: 1, arc: arc({ stage: s }) }); const g = sg(id); ok(r.ok && g.finished === f && row(id).queue === q && !g.dis && g.diff === 332e5, 'paper form, stage ' + s + ': end of the surgery and queue agree, amount and discharge untouched', { r, f: g.finished, q: row(id).queue, d: g.diff }); }
  // the current page (pm: 1): its amounts do not know the work of the paper file
  const n2 = 'بیمار کاغذی دوم', i2 = (await h.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, arc: arc({ name: n2, phone: '09131112244', pfile: '7789' }) })).id; h.sql(`update plans set sign='x' where id='${i2}'`);
  const N = Number(row(i2).total), sv = (n, x) => body(i2, n2, q => { q.session.n = 2; q.pm = 1; q.planned = 0; q.actual = x; if (n) q.n = n });
  await h.must('staff', 'toSurgery', { id: i2 }); await h.must('surgery', 'surgSave', sv(0, 3e7)); ok(N === 8e5 && (await bal(i2)).total === N + 3e7, 'a surgery on the site is added to the work of the paper file', await bal(i2));
  r = await h.call('surgery', 'surgEdit', sv(2, 29e6)); ok(r.ok && (await bal(i2)).total === N + 29e6, 'and after its same-day edit', { r, b: await bal(i2) });
});
await section('lab days', async () => {
  const lid = uuid(); await h.must('lab', 'lab4New', { id: '', name: 'سفارش نیمه‌شب', clinic: 'کلینیک نمونه', lid, sendId: uuid(), order: { teeth: ['UR6'] } }); const t = h.today(), day = n => new Date(Date.parse(t + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10), oid = h.sql(`select id from labs where name='سفارش نیمه‌شب'`)[0].id;
  h.sql(`update labs set created='${new Date(t + 'T01:00:00+03:30').toISOString()}' where id='${oid}'`);
  const L = async d => ((await h.must('lab', 'lab5', { op: 'list', from: d, to: d })).items || []).some(x => x.id === oid), R = async d => (await h.must('lab', 'lab5', { op: 'report', from: d, to: d })).n;
  ok(await L(t) && !(await L(day(-1))), 'list: an order made at 01:00 Tehran is of that day, not of the day before'); { const a = await R(t), b = await R(day(-1)); ok(a === 1 && b === 0, 'report: the same', { a, b }) }
  ok((await h.must('lab', 'lab5', { op: 'bstats' })).today === 1, 'the «امروز» counter has it');
});
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
