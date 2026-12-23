// stale-and-repeated-saves.test.mjs (server): a form opened earlier, or sent again after a lost answer, never undoes or doubles what is recorded —
// paper files, patient details, file number, full delete, appointments, win-back. Fake data only. Run: node scripts/run-test.mjs <this file>
import { start, uuid } from '../../harness/audit/A.mjs';
const h = await start(); let bad = 0; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const day = n => new Date(Date.parse(h.today()) + n * 864e5).toISOString().slice(0, 10);
const DOC = 'دکتر تست', M = 1e6;
const base = o => Object.assign({ v6: 1, phone: '', nid: '', age: '40', city: 'یزد', doc: DOC, pfile: '', pays: [], disc: {}, settled: false, rem: '', open: false }, o);
const save = (id, arc, x = {}) => h.call('staff', 'fxArc', Object.assign({ id, by: 'منشی', sendId: uuid(), arc: base(arc) }, x));
const imp = (t = 'LL6', price = 10 * M) => ({ id: 'l' + uuid().slice(0, 10), k: 'imp', day: day(-200), doc: DOC, teeth: [t], n: 1, price, imp: { [t]: { b: 'JD', d: '4.3', l: '10' } } });
const D = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
const pays = id => h.sql(`select id, amount, st, upd, note from pays where plan='${id}' order by at`);
const T = (id, k) => h.sql(`select id, kind, due, done, info from tasks where plan='${id}' and kind='${k}'`);
const ap = (plan, name, o = {}, x = {}) => h.call('staff', 'apptSave', Object.assign({ appt: Object.assign({ plan, name, phone: '09131234567', day: day(3), time: '10:00', dur: '30', kind: 'chk', doc: DOC, note: '', by: 'منشی', onl: '0' }, o), aid: '', task: '', sendId: uuid() }, x));
const later = () => new Promise(r => setTimeout(r, 15));
try {
  // ---------- 5.3 payments of a paper file
  { const L = [imp()], nm = 'کاغذی پرداخت'; let r = await save('', { name: nm, lines: L }); const id = r.id; ok(r.ok && !pays(id).length, 'paper file without payments', r);
    r = await h.call('accountant', 'payAdd', { id, pay: { kind: 'cash', part: 's', amount: 3 * M, day: day(-100), by: 'ح', note: '' }, sendId: uuid() }); ok(r.ok && pays(id).length === 1, 'the accountant records an earlier payment', r);
    r = await save(id, { name: nm, lines: L, note: 'تغییر', pays: [], pays0: [] }); let P = pays(id);
    ok(r.ok && r.kept === 1 && P[0].st === 'ok' && P[0].amount === 3 * M && D(id).arc.note === 'تغییر', 'the form opened before it is saved and the payment stays', [r, P]);
    r = await save(id, { name: nm, lines: L, pays: [] }); ok(!r.ok && pays(id)[0].st === 'ok', 'a page that does not say what it had loaded removes nothing', r);
    const out = (p, o) => Object.assign({ id: p.id, day: day(-100), amount: p.amount, meth: 'cash', pos: '', acct: '', bank: '', no: '', due: '', note: '' }, o), p0 = Object.assign(out(P[0]), { upd: P[0].upd });
    await later(); r = await save(id, { name: nm, lines: L, pays: [out(P[0], { amount: 4 * M })], pays0: [p0] });
    ok(r.ok && pays(id)[0].amount === 4 * M && pays(id)[0].upd !== p0.upd, 'a colleague corrects the amount in the same form', [r, pays(id)]);
    r = await save(id, { name: nm, lines: L, pays: [out(P[0])], pays0: [p0] }); ok(r.ok && pays(id)[0].amount === 4 * M, 'the older form does not put the old amount back', [r, pays(id)]);
    r = await save(id, { name: nm, lines: L, pays: [out(P[0], { amount: 5 * M })], pays0: [p0] }); ok(!r.ok && /هم‌زمان/.test(r.error) && pays(id)[0].amount === 4 * M, 'changed in both places: refused', r);
    r = await save(id, { name: nm, lines: L, pays: [], pays0: [p0] }); ok(!r.ok && pays(id)[0].st === 'ok', 'removing a payment that was corrected meanwhile: refused', r);
    P = pays(id); r = await save(id, { name: nm, lines: L, pays: [out(P[0], { amount: 6 * M })], pays0: [Object.assign(out(P[0]), { upd: P[0].upd })] }); ok(r.ok && pays(id)[0].amount === 6 * M, 'a fresh form edits the payment', r);
    P = pays(id); r = await save(id, { name: nm, lines: L, pays: [], pays0: [Object.assign(out(P[0]), { upd: P[0].upd })] }); ok(r.ok && pays(id)[0].st === 'del', 'a fresh form removes it', r); }
  // ---------- 5.8 the same new paper file saved again
  { const L = [imp('LR6')], nm = 'کاغذی تکرار', newId = 'arc-' + uuid(), n = () => h.sql(`select count(*) n from plans where name='${nm}'`)[0].n, pid = 'p' + uuid().slice(0, 10), pay = { id: pid, day: day(-90), amount: 2 * M, meth: 'cash', note: '' };
    const a = await save('', { name: nm, lines: L, pays: [pay] }, { newId }), b = await save('', { name: nm, lines: L, note: 'بعد', pays: [pay] }, { newId });
    ok(a.ok && b.ok && a.id === newId && b.id === a.id && n() === 1 && D(a.id).arc.note === 'بعد', 'the second press lands on the first file, with its newer content', [a, b, n()]);
    ok(pays(newId).length === 1 && pays(newId)[0].amount === 2 * M, 'its payment is there once', pays(newId));
    ok(h.sql(`select coalesce(sum(delta),0) s from inv_moves where ref='${newId}'`)[0].s === -1, 'its fixture left the stock once');
    { const id = 'arc-' + uuid(), p = (id, m) => ({ id, day: day(-90), amount: m * M, meth: 'cash', note: '' }), k = 'p' + uuid().slice(0, 10), x = 'p' + uuid().slice(0, 10), a = { name: nm + ' پرداخت', lines: L, pays0: [] };
      await save('', Object.assign({ pays: [p(k, 2), p(x, 3)] }, a), { newId: id }); await later(); await h.must('accountant', 'payAdd', { id, pay: { kind: 'cash', part: 's', amount: 5 * M, day: day(-80), by: 'ح', note: '' }, sendId: uuid() });
      const r = await save('', Object.assign({ pays: [p(k, 1)] }, a), { newId: id }), live = pays(id).filter(v => v.st === 'ok').map(v => v.amount / M).sort(); ok(r.ok && r.kept === 1 && String(live) === '1,5', 'a payment corrected and one taken out before the second press: as the form says; a colleague\'s payment stays', [r, pays(id)]); }
    const c = await save('', { name: nm, lines: [] }, { newId: 'arc-' + uuid() }); ok(c.ok && c.id !== newId && n() === 2, 'another new form is another file', c); }
  // ---------- 5.5 the re-implant follow-up and the stage
  { const F = { id: 'l' + uuid().slice(0, 10), k: 'ifail', day: day(-10), doc: DOC, teeth: ['LL6'], n: 1, price: 0, rm: 3 }, L = [imp(), F], nm = 'کاغذی فیلد', due = day(30);
    let r = await save('', { name: nm, lines: L, open: true, type: 'fix', stage: 'imprw', due }); const id = r.id, re = () => T(id, 'book').filter(t => t.info === 'reimp'); ok(r.ok && re().length === 1 && !re()[0].done, 're-implant task made', [r, re()]);
    r = await save(id, { name: nm, lines: L, open: true, type: 'fix', stage: 'lab' }); ok(r.ok && re().length === 1 && !re()[0].done && T(id, 'impr').every(t => t.done), 'a new stage closes the stage task, not the re-implant task', [r, re(), T(id, 'impr')]);
    r = await save(id, { name: nm, lines: L, open: true, type: 'fix', stage: 'impw', due }); ok(r.ok && T(id, 'book').filter(t => !t.done).length === 2, 'waiting for more surgery: its own booking task beside it', T(id, 'book'));
    r = await save(id, { name: nm, lines: L, open: true, type: 'fix', stage: 'lab' }); const B = T(id, 'book').filter(t => !t.done); ok(r.ok && B.length === 1 && B[0].info === 'reimp', 'that booking task closes with its stage', T(id, 'book'));
    const R = Object.assign(imp('LL6', 5 * M), { k: 'reimp', day: day(-5) }), open = () => re().filter(t => !t.done).length, O = { open: true, type: 'fix', stage: 'deliv' };
    r = await save(id, Object.assign({ name: nm, lines: [...L, Object.assign({}, R, { id: 'l' + uuid().slice(0, 10), teeth: ['LR6'], imp: { LR6: R.imp.LL6 } })] }, O), { ackTotal: 15 * M }); ok(r.ok && open() === 1, 'a re-implant of another tooth leaves it open', [r, re()]);
    r = await save(id, Object.assign({ name: nm, lines: [...L, R] }, O)); ok(r.ok && open() === 0, 'the re-implant of that tooth is recorded: nothing to follow up', [r, re()]);
    r = await save(id, Object.assign({ name: nm, lines: L }, O), { ackTotal: 10 * M }); ok(r.ok && open() === 1 && D(id).arc.lines.find(l => l.k === 'ifail').rmT === re().find(t => !t.done).id, 'that line taken out again: the follow-up is back, once', [r, re()]); }
  // ---------- 5.6 the file number; 5.7 for a paper file
  { const L = [imp()], nm = 'کاغذی شماره'; let r = await save('', { name: nm, pfile: '4100', phone: '09130000001', lines: L }); const id = r.id, h0 = { name: nm, phone: '09130000001', nid: '', age: '40', city: 'یزد', doc: DOC, pfile: '4100' };
    r = await h.call('staff', 'fxFile', { op: 'set', id, file: '4200', by: 'منشی' }); let H = D(id).h; ok(r.ok && H.file === '4200' && H.pfile === '4200', 'a number changed on the site is also the paper number', [r, H]);
    r = await save(id, { name: nm, pfile: '4100', phone: '09130000001', city: 'تفت', lines: L, h0 }); H = D(id).h; ok(r.ok && H.file === '4200' && H.pfile === '4200' && H.city === 'تفت', 'a form opened before keeps the new number and saves its own change', [r, H]);
    r = await save(id, { name: nm, pfile: '4300', phone: '09130000001', lines: L, h0 }); ok(!r.ok && /شماره پرونده/.test(r.error) && D(id).h.file === '4200', 'the number changed in both places: refused', r);
    r = await save(id, { name: nm, pfile: '4300', phone: '09130000001', lines: L, h0: Object.assign({}, h0, { city: 'تفت', pfile: '4200' }) }); ok(r.ok && D(id).h.file === '4300', 'a fresh form changes it', r); }
  { const nA = 'شماره‌ی الف', nB = 'شماره‌ی ب', a = await save('', { name: nA, pfile: '5100', lines: [imp()] }), L = [imp()], b = await save('', { name: nB, pfile: '5300', lines: L }), { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(h.sql('pragma database_list')[0].file); db.prepare("UPDATE plans SET data=json_set(data,'$.h.file','5200') WHERE id=?").run(a.id); db.close(); /* changed on the site before the two numbers were kept together */
    await h.must('staff', 'fxFile', { op: 'set', id: b.id, file: '5100', by: 'منشی' }); let r = await save(b.id, { name: nB, pfile: '5100', lines: L, pays0: [] }); ok(r.ok && D(b.id).h.file === '5100', 'an out-of-date paper number of another file does not block the file that has the number', r);
    r = await save(b.id, { name: nB, pfile: '5200', lines: L, pays0: [] }); ok(!r.ok && /5200/.test(r.error), 'a number in use is still refused', r); }
  // ---------- 5.7 patient details
  { const nm = 'بیمار مشخصات', id = await h.add(nm), d = D(id), nid = d.h.nid, p = o => Object.assign({ name: nm, nid, date: d.h.date, phone: d.h.phone, age: d.h.age, asst: d.h.asst, city: d.h.city || '', ref: d.h.ref || '', note: d.note || '', med: d.med, pOnly: 0, iOnly: 0, oOnly: 0, nophone: 0 }, o), p0 = p();
    let r = await h.call('staff', 'queueUpdate', { id, patient: p({ phone: '09138888877' }), p0 }); ok(r.ok && D(id).h.phone === '09138888877', 'the first user changes the mobile', r);
    r = await h.call('staff', 'queueUpdate', { id, patient: p({ city: 'میبد', note: 'تازه' }), p0 }); ok(r.ok && D(id).h.phone === '09138888877' && D(id).h.city === 'میبد' && D(id).note === 'تازه', 'the older form saves its own change and keeps the new mobile', [r, D(id).h]);
    r = await h.call('staff', 'queueUpdate', { id, patient: p({ phone: '09137777766' }), p0 }); ok(!r.ok && /هم‌زمان/.test(r.error) && /موبایل/.test(r.error) && D(id).h.phone === '09138888877', 'the mobile changed in both places: refused', r);
    r = await h.call('staff', 'queueUpdate', { id, patient: p({ phone: '09137777766', city: 'میبد', note: 'تازه' }), p0: p({ phone: '09138888877', city: 'میبد', note: 'تازه' }) }); ok(r.ok && D(id).h.phone === '09137777766', 'a fresh form changes it', r); }
  { const nm = 'بیمار نوع', id = await h.add(nm), d = D(id), p = o => Object.assign({ name: nm, nid: d.h.nid, date: d.h.date, phone: d.h.phone, age: d.h.age, asst: d.h.asst, city: d.h.city || '', ref: d.h.ref || '', note: d.note || '', med: d.med, pOnly: 0, iOnly: 0, oOnly: 0 }, o), p0 = p(), ty = () => { const x = D(id).h; return [x.pOnly, x.iOnly, x.oOnly].map(v => v ? 1 : 0).join('') };
    let r = await h.call('staff', 'queueUpdate', { id, patient: p({ pOnly: 1 }), p0 }); ok(r.ok && ty() === '100', 'the first user sets the treatment type', r);
    r = await h.call('staff', 'queueUpdate', { id, patient: p({ iOnly: 1 }), p0 }); ok(!r.ok && /نوع درمان/.test(r.error) && ty() === '100', 'another type from an older form: refused, never two types', [r, ty()]);
    r = await h.call('staff', 'queueUpdate', { id, patient: p({ city: 'میبد' }), p0 }); ok(r.ok && ty() === '100' && D(id).h.city === 'میبد', 'an older form that leaves the type alone keeps it', [r, ty()]);
    r = await h.call('staff', 'queueUpdate', { id, patient: p({ city: 'میبد', oOnly: 1 }), p0: p({ city: 'میبد', pOnly: 1 }) }); ok(r.ok && ty() === '001', 'a fresh form changes the type', [r, ty()]);
    r = await h.call('staff', 'queueUpdate', { id, patient: p({ phone: '', nophone: 1, oOnly: 1, city: 'میبد' }) }); ok(r.ok && D(id).h.nophone === 1, 'setup: «موبایل ندارد»', r);
    r = await h.call('staff', 'queueUpdate', { id, patient: p({ oOnly: 1, city: 'میبد', note: 'ن' }), p0: p({ oOnly: 1, city: 'میبد' }) }); ok(r.ok && D(id).h.phone === '' && D(id).h.nophone === 1 && D(id).note === 'ن', '«موبایل ندارد» stays with the mobile that was kept', [r, D(id).h]); }
  // ---------- 5.4 full delete with an uncovery record
  { const nm = 'بیمار حذف', id = await h.add(nm), nm2 = 'بیمار دیگر', id2 = await h.add(nm2); const { DatabaseSync } = await import('node:sqlite');
    await h.plan(id, nm); await h.confirm(id, nm, 'book'); await h.call('manager', 'm1Rep', { op: 'ptInfo', id });
    const f = h.sql('pragma database_list')[0].file, db = new DatabaseSync(f); db.exec('CREATE TABLE IF NOT EXISTS unc_rec (plan TEXT, tooth TEXT, life TEXT, day TEXT, by TEXT, src TEXT, at TEXT, PRIMARY KEY (plan, tooth, life))');
    for (const [a, t] of [[id, 'LL6'], [id, 'LL7'], [id2, 'LL6']]) db.prepare("INSERT INTO unc_rec VALUES (?,?,'1',?,'د','unc','x')").run(a, t, day(-1)); db.close();
    const n = x => h.sql(`select count(*) n from unc_rec where plan='${x}'`)[0].n;
    { const db = new DatabaseSync(f); db.prepare("INSERT INTO intake (tok, name, plan) VALUES ('t1','ف',?)").run(id); db.close(); }
    let r = await h.call('manager', 'm1Rep', { op: 'ptDel', id, by: 'مدیر' }); ok(!h.sql(`select tok from intake where plan='${id}'`).length, 'its online form (no id column either) goes too'); ok(r.ok && n(id) === 0 && n(id2) === 1 && !h.sql(`select id from plans where id='${id}'`).length, 'the patient and its uncovery records are deleted, no one else\'s', [r, n(id), n(id2)]);
    r = await h.call('manager', 'm1Rep', { op: 'ptRest', tid: r.trash, by: 'مدیر' }); ok(r.ok && n(id) === 2 && h.sql(`select tok from intake where plan='${id}'`).length === 1 && h.sql(`select id from plans where id='${id}'`).length === 1, 'all of it comes back on restore', [r, n(id)]); }
  // ---------- 5.9 a note sent again
  { const id = await h.add('بیمار توضیح'), b = { op: 'add', id, text: 'یک بار', kind: 'text', stage: 'reg', author: 'منشی', to: [], sendId: uuid() }; await h.must('staff', 'fxNote', b); await h.must('staff', 'fxNote', b);
    ok(h.sql(`select count(*) n from fx_note where plan='${id}'`)[0].n === 1, 'the same note sent twice is one note'); }
  // ---------- 5.1 / 5.12 the appointment form
  { const nA = 'نوبت الف', nB = 'نوبت ب', A = await h.add(nA), B = await h.add(nB), newId = uuid();
    let r = await ap(A, nA, {}, { newId }), s = await ap(A, nA, { time: '11:30' }, { newId }); ok(r.ok && s.ok && h.appts(A).length === 1 && h.appts(A)[0].time === '11:30', 'pressing again with another hour changes the one appointment', h.appts(A));
    r = await ap(B, nB, {}, { newId }); ok(r.ok && h.appts(B).length === 1 && h.appts(A).length === 1, 'the same form turned to another patient records that patient', [h.appts(A), h.appts(B)]);
    const a = h.appts(A)[0]; await h.must('staff', 'apptSet', { aid: a.id, st: 'cancel', by: 'منشی' });
    r = await ap(A, nA, { time: '12:00' }, { aid: a.id }); ok(!r.ok && /^REVIVE\|/.test(r.error) && /لغو/.test(r.error) && h.appts(A)[0].st === 'cancel', 'a cancelled appointment is not set again by an old form', [r, h.appts(A)]);
    r = await ap(A, nA, { time: '12:00' }, { aid: a.id, revive: 1 }); ok(r.ok && h.appts(A)[0].st === 'set' && h.appts(A)[0].time === '12:00', 'after the question it is', r);
    r = await ap(A, nA, { time: '12:30' }, { aid: a.id }); ok(r.ok, 'an ordinary edit asks nothing', r); }
  { const nm = 'نوبت با کار', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = T(id, 'book')[0], newId = uuid(), s = { kind: 'surg', day: day(4) };
    let r = await ap(id, nm, s, { task: tk.id, newId }); ok(r.ok, 'booking from a task', r); r = await ap(id, nm, Object.assign({}, s, { time: '13:00' }), { task: tk.id, newId }); ok(r.ok && h.appts(id).length === 1 && h.appts(id)[0].time === '13:00', 'pressing again with another hour is not «a colleague\'s booking»', [r, h.appts(id)]);
    r = await ap(id, nm, Object.assign({}, s, { time: '15:00' }), { task: tk.id, newId: uuid() }); ok(!r.ok && /همکارتان/.test(r.error), 'a real second receptionist is still told', r); }
  // ---------- 5.11 no-show with another appointment set
  { const mk = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id }, open = (id, k) => T(id, k).filter(t => !t.done);
    const id = await mk('نیامد دو نوبت'); await h.must('staff', 'apptSave', { appt: { plan: id, name: 'نیامد دو نوبت', phone: '09131234567', day: h.today(), time: '09:00', dur: '30', kind: 'surg', doc: DOC, note: '', by: 'م', onl: '0' }, aid: '', task: '', sendId: uuid() });
    const first = h.appts(id)[0]; await ap(id, 'نیامد دو نوبت', { kind: 'tooth', day: day(9) }); ok(!open(id, 'book').length, 'setup: both booked, no task');
    let r = await h.call('staff', 'apptSet', { aid: first.id, st: 'noshow', by: 'م' }); ok(r.ok && !open(id, 'book').length, 'no booking task: the other surgery appointment stands', T(id, 'book'));
    const sec = h.appts(id).find(a => a.st === 'set'); r = await h.call('staff', 'apptSet', { aid: sec.id, st: 'noshow', by: 'م' }); ok(r.ok && open(id, 'book').length === 1, 'the last one missed too: a booking task', T(id, 'book'));
    const id2 = await h.add('نیامد چکاپ'); await ap(id2, 'نیامد چکاپ', { day: h.today() }); await ap(id2, 'نیامد چکاپ', { day: day(6) }); const c = h.appts(id2);
    await h.call('staff', 'apptSet', { aid: c[0].id, st: 'noshow', by: 'م' }); await h.call('staff', 'apptSet', { aid: c[1].id, st: 'cancel', by: 'م' }); ok(open(id2, 'reno').length === 1, 'a missed non-surgical visit keeps its renewal task, also when the other visit is cancelled later (a cancel makes none)', T(id2, 'reno')); }
  // ---------- 5.10 win-back
  { const nm = 'جراحی در راه', id = await h.add(nm), nm2 = 'بی‌نوبت', id2 = await h.add(nm2); for (const [i, n] of [[id, nm], [id2, nm2]]) { await h.plan(i, n); await h.confirm(i, n, 'book') }
    await ap(id, nm, { kind: 'surg', day: day(50) }); await h.travel(35); const wb = async () => (await h.must('staff', 'winback', {})).items.filter(x => x.kind === 'nosurg').map(x => x.id);
    let L = await wb(); ok(!L.includes(id) && L.includes(id2), 'a booked surgery is not «جراحی نکرده»; no appointment is', L);
    await h.call('staff', 'apptSet', { aid: h.appts(id)[0].id, st: 'cancel', by: 'م' }); L = await wb(); ok(L.includes(id), 'cancelled: in the list again', L); }
  const errs = h.log().split('\n').filter(l => /TypeError|ReferenceError|SQLITE|no such column/i.test(l) && !/^perf2 index/.test(l)); ok(!errs.length, 'no server errors', errs.slice(0, 3));
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 800)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
