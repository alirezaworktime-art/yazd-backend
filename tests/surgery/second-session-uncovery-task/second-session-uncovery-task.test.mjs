// second-session-uncovery-task.test.mjs (server): the cover bases of a patient's second surgery session are in the uncovering task too (owner, 2026-12-22). Before, a session
// saved without the uncovery tick left its new teeth out when a task was already open. The visit made with the task names the same teeth.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 1200))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, teeth, unc, ht, more) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.cnt = 2; const im = Object.values(q.session.imp)[0];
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
  /* two open tasks with different teeth (sessions more than a month apart) are two works */
  const again = async (id, nm, teeth, u, ht, more, fin) => { await h.call('staff', 'toSurgery', { id }); const q = body(id, nm, teeth, u, ht, more); if (fin) q.finish = true; const r = await h.call('surgery', 'surgSave', q); if (!r.ok) ok(false, nm, r) };
  /* the teeth of the visit's work, or (a visit without a work) of the patient's first open uncovery work */
  const teethOf = aid => { const a = h.sql(`select a.plan, a.task, k.info from appts a left join tasks k on k.id=a.task where a.id='${aid}'`)[0]; return a.info || (h.sql(`select info from tasks where plan='${a.plan}' and kind='uncover' order by done, created`)[0] || {}).info || '' };
  const S = L => L.map(x => set(x.info)).sort().join(' | '), st = async (aid, s) => { const r = await h.call('staff', 'apptSet', { aid, st: s, by: 'منشی', ...(s === 'done' ? { unc: ['LR6', 'UR6', 'UL6'].filter(k => teethOf(aid).includes(k)) } : {}) }); if (!r.ok) ok(false, 'visit → ' + s, r) };
  const vis = tid => h.sql(`select id, st from appts where task='${tid}'`)[0], P = {};
  for (const k of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'I']) { const nm = 'دو کار ' + k, id = await mk(nm); await save(id, nm, k === 'B' ? ['UR6'] : ['LR6', 'UR6'], 3); P[k] = { nm, id }; }
  for (const u of [0, 3]) { const nm = 'برداشته شده ' + u, id = await mk(nm); await save(id, nm, ['LR6', 'UR6'], 3); await again(id, nm, ['UR6'], u, 'cover', { rs: 'fail', rep: 0 }, u === 3); ok(S(open(id)) === 'LR6' && visits(id)[0].note.endsWith('— دندان LR6'), nm + ': an implant removed later leaves its task and visit', [open(id), visits(id)]); }
  await h.travel(60);
  for (const k of 'ABCDEFGI') { const { nm, id } = P[k]; await again(id, nm, ['UL6'], k === 'C' ? 0 : 3); }
  { const L = open(P.D.id), [x, y] = L, v = vis(x.id); await st(v.id, 'noshow'); ok(S(open(P.D.id)) === 'LR6,UR6 | UL6', 'a missed visit keeps its own work open', open(P.D.id)); await st(v.id, 'set'); ok(S(open(P.D.id)) === 'LR6,UR6 | UL6' && vis(y.id).st === 'set', 'set back: the other teeth keep their work and visit', open(P.D.id)); }
  { const x = open(P.E.id)[0], v = vis(x.id); await st(v.id, 'cancel'); ok(S(open(P.E.id)) === 'LR6,UR6 | UL6', 'a cancelled visit keeps its own work open', open(P.E.id)); await st(v.id, 'set'); ok(S(open(P.E.id)) === 'LR6,UR6 | UL6', 'cancelled and set back: both works stay', open(P.E.id)); }
  { const x = open(P.F.id)[0]; let r = await h.call('staff', 'taskDone', { id: x.id, how: 'did', note: '', by: 'منشی' }); ok(r.ok && S(open(P.F.id)) === 'UL6', 'the first uncovering done', r); r = await h.call('staff', 'taskDone', { id: x.id, undo: 1, by: 'منشی' }); ok(r.ok && S(open(P.F.id)) === 'LR6,UR6 | UL6', 'and undone while the other teeth wait', r); }
  await h.travel(25);
  await again(P.A.id, P.A.nm, ['UL6'], 3, 'cover', { rs: 'redo' }); { const b = open(P.A.id); ok(S(b) === 'LR6,UR6 | UL6' && visits(P.A.id).length === 2 && b[1].due > '2027-06', 'the tooth of the second task implanted again: once, on its later date', b); }
  await again(P.B.id, P.B.nm, ['UR6'], 0, 'cover', { rs: 'redo' }); { const b = open(P.B.id); ok(b.length === 1 && S(b) === 'UL6,UR6' && visits(P.B.id).length === 1 && visits(P.B.id)[0].day === b[0].due, 'the only tooth of the first task implanted again: the near task takes it, the empty one ends', { b, v: visits(P.B.id) }); }
  await again(P.C.id, P.C.nm, ['UL6'], 3, 'cover', { rs: 'redo' }); ok(S(open(P.C.id)) === 'LR6,UR6 | UL6', 'the same with an unticked second session', open(P.C.id));
  await again(P.G.id, P.G.nm, ['LL6'], 3); ok(S(open(P.G.id)) === 'LL6,UL6 | LR6,UR6', 'a third session joins the near task, not the oldest', open(P.G.id));
  await again(P.I.id, P.I.nm, ['LL6'], 0); ok(S(open(P.I.id)) === 'LL6,UL6 | LR6,UR6', 'the same without the tick', open(P.I.id));
  /* impressions: implanted again with a healing abutment 80 days after a finished surgery */
  const impr = id => h.sql(`select due, info from tasks where plan='${id}' and kind='impr' and done=0 order by due`), H = {};
  for (const k of ['last', 'open']) { const nm = 'قالب‌گیری ' + k, id = await mk(nm), q = body(id, nm, ['LR6', 'UR6'], 0, 'heal'); q.finish = true; const r = await h.call('surgery', 'surgSave', q); if (!r.ok) ok(false, nm, r); H[k] = { nm, id, due: (impr(id)[0] || {}).due }; }
  await h.travel(80);
  await again(H.last.id, H.last.nm, ['UR6'], 0, 'heal', { rs: 'redo' }, true); { const b = impr(H.last.id); ok(S(b) === 'LR6 | UR6' && b[0].due === H.last.due && b[1].due > b[0].due, 'last session: the re-implanted tooth has its own later impression', { b, H }); }
  await again(H.open.id, H.open.nm, ['UR6'], 0, 'heal', { rs: 'redo' }); { const k = JSON.parse(h.sql(`select v from kv where k='m53impr:${H.open.id}'`)[0].v); ok(!impr(H.open.id).length && set(k.info) === 'LR6,UR6' && k.due === H.open.due, 'surgery not finished: the impressions wait together, the untouched tooth is not delayed', { k, H }); }
  /* booked visits, dates and shares */
  const Q = {}; for (const k of ['book', 'back', 'fail', 'new', 'life', 'undo', 'edit', 'icover', 'iout']) { const nm = 'حالت ' + k, id = await mk(nm), q = body(id, nm, k === 'life' ? ['LR6'] : ['LR6', 'UR6'], 3, k[0] === 'i' ? 'heal' : 'cover'); q.finish = k !== 'life'; const r = await h.call('surgery', 'surgSave', q); if (!r.ok) ok(false, nm, r); Q[k] = { nm, id, t: open(id)[0], i: impr(id)[0] }; }
  const book = async k => { const x = Q[k], d = x.t.due, r = await h.appt(x.id, x.nm, 'uncover', d, x.t.id); x.v = h.sql(`select id, day, time from appts where task='${x.t.id}' and st='set' and coalesce(time,'')<>''`)[0]; return r };
  await book('edit'); { const x = Q.edit, q = body(x.id, x.nm, ['LR6'], 3); q.finish = true; const r = await h.call('surgery', 'surgEdit', Object.assign(q, { n: 1 })); ok(r.ok && !!x.v && !open(x.id).length, 'a same-day edit after the visit was booked makes no second task', { r, o: open(x.id), v: x.v }); }
  await h.travel(20);
  for (const k of ['fail', 'new']) { const x = Q[k]; await again(x.id, x.nm, ['UR6'], 3, 'cover', k === 'fail' ? { rs: 'fail', rep: 1 } : { rs: 'new' }, true); const b = open(x.id); ok(b.length === 1 && S(b) === 'LR6,UR6' && b[0].due > x.t.due, 'the tooth placed again after 20 days (' + k + '): the later date', { b, t: x.t }); }
  await h.travel(20); await again(Q.life.id, Q.life.nm, ['UL6'], 3);
  await book('book'); await book('back'); await h.travel(40);
  for (const k of ['book', 'back']) { const x = Q[k]; ok(!!x.v && !open(x.id).length, 'the uncovering is booked for an hour', x); await again(x.id, x.nm, ['UR6'], 3, 'cover', { rs: 'redo' }, true); const v = h.sql(`select day, time, st from appts where id='${x.v.id}'`)[0]; ok(S(open(x.id)) === 'UR6' && v.st === 'set' && v.day === x.v.day && v.time === x.v.time && set(h.sql(`select info from tasks where id='${x.t.id}'`)[0].info) === 'LR6', 'implanted again: it leaves the booked work, the visit stays', { o: open(x.id), v }); }
  await again(Q.life.id, Q.life.nm, ['LR6'], 3, 'cover', { rs: 'redo' });
  await again(Q.icover.id, Q.icover.nm, ['UR6'], 3, 'cover', { rs: 'redo' }, true); ok(S(impr(Q.icover.id)) === 'LR6' && impr(Q.icover.id)[0].due === Q.icover.i.due && S(open(Q.icover.id)) === 'UR6', 'again with a cover screw: out of the impression, in the uncovering', [impr(Q.icover.id), open(Q.icover.id)]);
  await again(Q.iout.id, Q.iout.nm, ['UR6'], 0, 'heal', { rs: 'fail', rep: 0 }, true); ok(S(impr(Q.iout.id)) === 'LR6', 'a removed implant is in no impression', impr(Q.iout.id));
  await h.travel(12);
  { const x = Q.book, r = await h.call('staff', 'apptSet', { aid: x.v.id, st: 'done', doc: 'دکتر', unc: ['LR6'] }); ok(r.ok && S(open(x.id)) === 'UR6', 'the booked visit done: the re-implanted tooth still waits', [r, open(x.id)]); }
  { const x = Q.back; await st(x.v.id, 'noshow'); await st(x.v.id, 'set'); ok(S(open(x.id)).includes('UR6'), 'missed and set back: the re-implanted tooth still waits', open(x.id)); }
  { const x = Q.undo; let r = await h.call('staff', 'taskDone', { id: x.t.id, how: 'did', note: '', by: 'منشی' }); ok(r.ok, 'uncovered', r); await again(x.id, x.nm, ['UR6'], 3, 'cover', { rs: 'redo' }, true); r = await h.call('staff', 'taskDone', { id: x.t.id, undo: 1, by: 'منشی' }); ok(!r.ok && S(open(x.id)) === 'UR6', 'an uncovering whose tooth has its own work again is not undone', [r, open(x.id)]); }
  await h.travel(42); { const x = Q.life, L = open(x.id), ul = L.find(t => t.info === 'UL6'); const r = await h.call('staff', 'taskDone', { id: ul.id, how: 'did', note: '', by: 'منشی' }); ok(r.ok && S(open(x.id)) === 'LR6' && visits(x.id).length === 1, 'the other tooth uncovered: the re-implanted one keeps its work and visit', [L, open(x.id)]); }
  /* the teeth of one uncovering are not closed by the work of other teeth; an impression keeps its date over an unfinished session */
  const Z = {}; for (const k of ['late', 'visit', 'mix', 'hold']) { const nm = 'ترتیب ' + k, id = await mk(nm), q = body(id, nm, ['LR6', 'UR6'], 3, k === 'mix' || k === 'hold' ? 'heal' : 'cover'); q.finish = true; const r = await h.call('surgery', 'surgSave', q); if (!r.ok) ok(false, nm, r); Z[k] = { nm, id, i: impr(id)[0] }; }
  await h.travel(80);
  for (const k of ['late', 'visit', 'mix', 'hold']) await again(Z[k].id, Z[k].nm, ['UR6'], 3, k === 'hold' ? 'heal' : 'cover', { rs: 'redo' }, true);
  await h.travel(2); await again(Z.hold.id, Z.hold.nm, [], 0, 'heal'); await h.travel(3); await again(Z.hold.id, Z.hold.nm, [], 0, 'heal', {}, true);
  { const b = impr(Z.hold.id); ok(S(b) === 'LR6 | UR6' && b[0].info === 'LR6' && b[0].due === Z.hold.i.due, 'an unfinished session between: the first impression keeps its date', { b, i: Z.hold.i }); }
  await h.travel(12);
  { const id = Z.mix.id, v = h.sql(`select a.id from appts a join tasks t on t.id=a.task where a.plan='${id}' and t.kind='impr' and a.st='set'`)[0]; await st(v.id, 'done'); ok(S(open(id)) === 'UR6' && visits(id).length === 1, 'the impression of one tooth does not close the uncovering of the other', [open(id), impr(id)]); }
  await h.travel(78);
  for (const k of ['late', 'visit']) { const id = Z[k].id, L = open(id), y = L.find(t => t.info === 'UR6'), rec = () => h.sql(`select tooth from unc_rec where plan='${id}'`).map(x => x.tooth).sort().join(); ok(S(L) === 'LR6 | UR6', 'two uncoverings wait (' + k + ')', L);
    if (k === 'late') { let r = await h.call('staff', 'taskDone', { id: y.id, how: 'did', note: '', by: 'منشی' }); ok(r.ok && S(open(id)) === 'LR6', 'the later uncovering done first: the earlier one still waits', [r, open(id)]); r = await h.call('staff', 'taskDone', { id: L.find(t => t.info === 'LR6').id, how: 'did', note: '', by: 'منشی' }); ok(r.ok && !open(id).length && rec() === 'LR6,UR6', 'both uncoverings are recorded for the share', [r, rec()]); }
    else { await st(vis(y.id).id, 'done'); ok(S(open(id)) === 'LR6', 'the same by its visit', open(id)); } }
  /* an uncovering nobody recorded does not stay open for ever; the first impression beside a later one */
  const N = {}, nw = async (k, teeth, u, ht, fin) => { const nm = 'بدون ثبت ' + k, id = await mk(nm), q = body(id, nm, teeth, u, ht); q.finish = fin; const r = await h.call('surgery', 'surgSave', q); if (!r.ok) ok(false, nm, r); N[k] = { nm, id, t: open(id)[0] } }, more = (k, ...a) => again(N[k].id, N[k].nm, ...a);
  for (const k of ['sess', 'loose', 'done']) await nw(k, ['UR6'], 3, 'cover', true);
  for (const k of ['two', 'stop']) await nw(k, ['LR6'], 0, 'heal', false); await nw('twice', ['LR6', 'UR6'], 0, 'heal', true); N.twice.i = impr(N.twice.id)[0];
  await h.travel(60); for (const k of ['sess', 'loose', 'done']) await more(k, ['LR6'], 0, 'heal', {}, true);
  await more('two', ['UL6'], 0, 'heal', {}, true); await more('stop', ['UL6'], 0, 'heal'); { const b = impr(N.two.id); ok(S(b) === 'LR6 | UL6' && b[0].info === 'LR6', 'the held impression and a later one: two works', b); }
  { const r = await h.call('staff', 'surgStop', { id: N.stop.id, by: 'منشی', note: 'ادامه نداد', ex1: { op: 'waive', why: 'آزمایش', by: 'مدیر' } }), b = impr(N.stop.id), all = b.flatMap(x => set(x.info).split(',')).sort().join(); ok(r.ok && all === 'LR6,UL6' && b[0].info === 'LR6' && b.length === 2, 'two unfinished sessions, then stopped: each tooth keeps its date', [r, b]); }
  await h.travel(20); await more('twice', ['UR6'], 0, 'heal', { rs: 'redo' }, true); for (const f of [false, false, true]) { await h.travel(1); await more('twice', [], 0, 'heal', {}, f); }
  { const b = impr(N.twice.id); ok(S(b) === 'LR6 | UR6' && b[0].info === 'LR6' && b[0].due === N.twice.i.due, 'two unfinished sessions in a row: the first impression keeps its date', { b, i: N.twice.i }); }
  { const x = N.loose; await h.appt(x.id, x.nm, 'uncover', h.today(), ''); const v = h.sql(`select id from appts where plan='${x.id}' and kind='uncover' and st='set' and time='09:00' and day='${h.today()}'`)[0]; await st(v.id, 'done'); ok(!open(x.id).length, 'an uncovering visit without a task or teeth ends the first uncovering', open(x.id)); }
  await h.travel(27); { const v = h.sql(`select a.id from appts a join tasks t on t.id=a.task where a.plan='${N.two.id}' and t.kind='impr' and t.info='LR6' and a.st='set'`)[0]; await st(v.id, 'done'); ok(S(impr(N.two.id)) === 'UL6', 'the first impression done: the later one waits', impr(N.two.id)); }
  { const x = N.sess, r = await h.call('surgery', 'prosSess', { id: x.id, work: 'impr', pt: { UR6: 'a', LR6: 'a' }, by: 'دکتر مرتضی پور', note: '', result: '', sameDay: 1, sendId: uuid() }); ok(r.ok && !open(x.id).length, 'an impression session of the tooth ends its unrecorded uncovering', [r, open(x.id)]); }
  { const x = N.done, r = await h.call('staff', 'prosSet', { noLabAck: 1, id: x.id, stage: 'done', by: 'مدیر', note: 'دستی', doc: 'دکتر مرتضی پور' }); ok(r.ok && !open(x.id).length, 'the delivery ends an overdue uncovering', [r, open(x.id)]); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
