// second-session-uncovery-task.test.mjs (server): the cover bases of a patient's second surgery session are in the uncovering task too (owner, 2026-12-22). Before, a session
// saved without the uncovery tick left its new teeth out when a task was already open. The visit made with the task names the same teeth.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 1200))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, teeth, unc, ht, more) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; const im = Object.values(q.session.imp)[0];
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = false; q.session.s.ext.sel = []; q.session.st = {}; q.session.unc = unc; q.session.ucv = 1;
  q.session.s.imp.sel = teeth.slice(); q.session.imp = Object.fromEntries(teeth.map(k => [k, Object.assign({}, im, { ht: ht || 'cover' }, more)])); q.planned = T(id); q.actual = T(id); return q };
const save = async (id, nm, teeth, unc, ht, more) => { const r = await h.call('surgery', 'surgSave', body(id, nm, teeth, unc, ht, more)); if (!r.ok) ok(false, 'session of ' + nm, r); return r };
const open = id => h.sql(`select id, due, info, note from tasks where plan='${id}' and kind='uncover' and done=0 order by due, id`);
const visits = id => h.sql(`select note, day, task from appts where plan='${id}' and kind='uncover' and st='set' order by day`);
const set = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean).sort().join();
try {
  for (const [nm, u1, u2] of [['بدون تیک هر دو', 0, 0], ['تیک فقط جلسه‌ی اول', 3, 0], ['تیک هر دو', 3, 3], ['تیک فقط جلسه‌ی دوم', 0, 3]]) {
    const id = await mk(nm); await save(id, nm, ['LR6', 'UR6'], u1); const a = open(id), va = visits(id); ok(a.length === 1 && set(a[0].info) === 'LR6,UR6', nm + ': session 1 in the task', a);
    await h.call('staff', 'toSurgery', { id }); await save(id, nm, ['LR6', 'UL6'], u2); const b = open(id), v = visits(id);
    ok(b.length === 1 && set(b[0].info) === 'LR6,UL6,UR6', nm + ': the new tooth of session 2 is in the same task, once each', b);
    ok(v.length === va.length && v.every(x => x.day === b[0].due && set(x.note.split('— دندان ')[1]) === 'LR6,UL6,UR6'), nm + ': the visit names the three teeth on the day of the task', v);
  }
  { const nm = 'تکرار همان دندان', id = await mk(nm); await save(id, nm, ['LR6', 'UR6'], 0); const a = open(id); await h.call('staff', 'toSurgery', { id }); await save(id, nm, ['LR6'], 0); ok(JSON.stringify(open(id)) === JSON.stringify(a), 'the same tooth again changes nothing', open(id)); }
  { const nm = 'جلسه‌ی دوم با هیلینگ', id = await mk(nm); await save(id, nm, ['LR6', 'UR6'], 0); const a = open(id); await h.call('staff', 'toSurgery', { id }); await save(id, nm, ['UL6'], 0, 'heal'); ok(JSON.stringify(open(id)) === JSON.stringify(a), 'a healing base of session 2 stays out of the uncovering', open(id)); }
  { const nm = 'یادداشت دستی', id = await mk(nm); await save(id, nm, ['LR6', 'UR6'], 3); h.sql(`update appts set note='با بیمار هماهنگ شد' where plan='${id}' and kind='uncover'`); await h.call('staff', 'toSurgery', { id }); await save(id, nm, ['UL6'], 0);
    ok(visits(id).length === 1 && visits(id)[0].note === 'با بیمار هماهنگ شد' && set(open(id)[0].info) === 'LR6,UL6,UR6', 'a note written by a person stays', visits(id)); }
  for (const u of [0, 3]) { const nm = 'فیل و برداشته شده ' + u, id = await mk(nm); await save(id, nm, ['LR6', 'UR6'], 3); const a = open(id), v = visits(id); await h.call('staff', 'toSurgery', { id }); await save(id, nm, ['UL6'], u, 'cover', { rs: 'fail', rep: 0 });
    ok(JSON.stringify([open(id), visits(id)]) === JSON.stringify([a, v]), 'an implant removed in the same session is not in the uncovering (' + u + ')', open(id)); }
  { const nm = 'فقط فیل', id = await mk(nm); await save(id, nm, ['UL6'], 0, 'cover', { rs: 'fail', rep: 0 }); ok(open(id).length === 0, 'only a removed implant: no uncovering task', open(id)); }
  for (const u of [0, 3]) { const nm = 'نوبت ساعت‌دار ' + u, id = await mk(nm); await save(id, nm, ['LR6', 'UR6'], 3); const day = new Date(Date.parse(open(id)[0].due) + 9 * 864e5).toISOString().slice(0, 10); h.sql(`update appts set day='${day}', time='10:00' where plan='${id}' and kind='uncover'`);
    await h.call('staff', 'toSurgery', { id }); await save(id, nm, ['UL6'], u); const v = visits(id); ok(v.length === 1 && v[0].day === day && set(open(id)[0].info) === 'LR6,UL6,UR6', 'a visit booked for an hour keeps its day (' + u + ')', v); }
  const re = []; for (const u of [0, 3]) for (const [k, teeth, ht] of [['one', ['UR6'], 'cover'], ['all', ['LR6', 'UR6'], 'cover'], ['heal', ['UR6'], 'heal'], ['healall', ['LR6', 'UR6'], 'heal']]) { const nm = 'کاشت مجدد ' + k + u, id = await mk(nm); await save(id, nm, ['LR6', 'UR6'], 3); re.push([k, nm, u, id, open(id)[0], teeth, ht]); }
  const far = []; for (const [nm, u] of [['دو ماه فاصله', 0], ['دو ماه فاصله با نوبت', 3]]) { const id = await mk(nm); await save(id, nm, ['LR6', 'UR6'], u); far.push([nm, u, id, open(id)[0]]); }
  await h.travel(60);
  for (const [nm, u, id, a] of far) { await h.call('staff', 'toSurgery', { id }); await save(id, nm, ['UL6'], 0); const b = open(id); ok(b.length === 2 && b[0].due === a.due && set(b[0].info) === 'LR6,UR6' && set(b[1].info) === 'UL6', nm + ': the earlier teeth keep their date, the new one gets its own task', b); }
  await h.travel(25);
  for (const [k, nm, u, id, a, teeth, ht] of re) { await h.call('staff', 'toSurgery', { id }); await save(id, nm, teeth, u, ht, { rs: 'redo' }); const b = open(id), v = visits(id);
    if (k === 'one') ok(b.length === 2 && b[0].due === a.due && set(b[0].info) === 'LR6' && set(b[1].info) === 'UR6' && b[1].due > a.due && v.some(x => x.task === b[0].id && set(x.note.split('— دندان ')[1]) === 'LR6'), nm + ': implanted again after 85 days: its own later date, the other tooth stays', { a, b, v });
    if (k === 'all') ok(b.length === 1 && b[0].due > a.due && set(b[0].info) === 'LR6,UR6' && v.length === 1 && v[0].day === b[0].due, nm + ': every tooth implanted again: the one task and its visit move', { a, b, v });
    if (k === 'heal') ok(b.length === 1 && b[0].due === a.due && set(b[0].info) === 'LR6', nm + ': again with a healing abutment: out of the uncovering', { a, b });
    if (k === 'healall') ok(b.length === 0 && v.length === 0, nm + ': nothing left to uncover: the task and its automatic visit end', { b, v }); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
