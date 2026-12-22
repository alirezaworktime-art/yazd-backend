// follow-ups-per-tooth.test.mjs (server): uncovering and impression works of different teeth side by side (2026-12-22). Each closes only for its own teeth; a held impression, a
// dropped or edited session and an undone visit put every tooth back in one work, and an undone uncovering is not paid.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 900))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id, T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total), M = {};
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
// teeth: { UR6: 'cover', LR6: 'heal' }; more: { UR6: { rs: 'redo' } }
const body = (k, teeth, unc, fin, more) => { const { id, nm } = M[k], q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action; const im = Object.values(q.session.imp)[0];
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = !!fin; q.session.s.ext.sel = []; q.session.st = {}; q.session.unc = unc; q.session.ucv = 1; q.session.s.imp.sel = Object.keys(teeth);
  q.session.imp = Object.fromEntries(Object.entries(teeth).map(([t, ht]) => [t, Object.assign({}, im, { ht }, (more || {})[t])])); q.planned = T(id); q.actual = T(id); return q };
const good = (r, t) => { if (!r || !r.ok) ok(false, t, r); return r };
const first = async (k, ...a) => { M[k] = { nm: 'دندان ' + k }; M[k].id = await mk(M[k].nm); good(await h.call('surgery', 'surgSave', body(k, ...a)), k + ' 1') };
const next = async (k, ...a) => { good(await h.call('staff', 'toSurgery', { id: M[k].id }), k + ' toSurgery'); good(await h.call('surgery', 'surgSave', body(k, ...a)), k + ' next') };
const list = (k, kind) => h.sql(`select id, info, due from tasks where plan='${M[k].id}' and kind='${kind}' and done=0 order by due, created`);
const show = (k, kind) => list(k, kind).map(x => x.info.split(',').sort().join()).join(' | ');
const visits = (k, kind) => h.sql(`select a.id from appts a join tasks t on t.id=a.task where a.plan='${M[k].id}' and t.kind='${kind}' and t.done=0 and a.st='set'`).length;
const visit = (k, kind, tooth) => h.sql(`select a.id from appts a join tasks t on t.id=a.task where a.plan='${M[k].id}' and t.kind='${kind}' and t.info like '%${tooth}%' and a.st='set' order by t.due`)[0];
const done = async (k, kind, tooth, unc) => { const v = visit(k, kind, tooth); if (!v) return ok(false, k + ': no visit ' + kind + ' ' + tooth, list(k, kind)); good(await h.call('staff', 'apptSet', Object.assign({ aid: v.id, st: 'done', by: 'منشی' }, unc ? { unc } : {})), k + ' done'); return v.id };
const sess = async (k, work, ...t) => good(await h.call('surgery', 'prosSess', { id: M[k].id, work, pt: Object.fromEntries(t.map(x => [x, 'a'])), by: 'دکتر مرتضی پور', note: '', result: work === 'rabt' ? 'ok' : '', sameDay: 1, sendId: uuid() }), k + ' ' + work);
const undo = async k => { const e = h.sql(`select id from events where plan='${M[k].id}' and kind='apptSet' and undone=0 order by at desc, rowid desc limit 1`)[0]; return good(await h.call('staff', 'evUndo', { eid: e.id, by: 'منشی' }), k + ' undo') };
const drop = async (k, n) => good(await h.call('manager', 'surgDrop', { id: M[k].id, n, why: 'اشتباه', by: 'مدیر' }), k + ' drop');
const pros = k => JSON.parse(h.sql(`select pros from plans where id='${M[k].id}'`)[0].pros || '{}'), rec = k => { try { return h.sql(`select tooth from unc_rec where plan='${M[k].id}' order by tooth`).map(x => x.tooth).join() } catch { return '' } };
const C2 = { LR6: 'cover', UR6: 'cover' }, H2 = { LR6: 'heal', UR6: 'heal' }, R = t => ({ [t]: { rs: 'redo' } });
try {
  for (const k of ['drop', 'edit', 'undo', 'late', 'booked', 'life']) await first(k, C2, 3, true);
  for (const k of ['release', 'dropRel', 'order', 'order2', 'left']) await first(k, { LR6: 'heal' }, 0, false);
  await first('holdCover', H2, 0, false); await first('holdOut', H2, 0, false); await first('holdRedo', { LR6: 'heal' }, 0, false); await first('overdue', { LR6: 'cover' }, 3, true);
  await h.travel(7);
  await next('release', {}, 0, true); { const a = list('release', 'impr'), q = body('release', {}, 0, true); q.n = 2; good(await h.call('surgery', 'surgEdit', q), 'edit'); const b = list('release', 'impr'); ok(a.length === 1 && b.length === 1 && b[0].info === 'LR6' && b[0].due === a[0].due && visits('release', 'impr') === 1, 'the last session edited the same day: the held impression is still there', { a, b }); }
  await next('dropRel', {}, 0, true); await drop('dropRel', 2); ok(!!h.sql(`select v from kv where k='m53impr:${M.dropRel.id}'`)[0] && !list('dropRel', 'impr').length, 'the last session dropped: the impression is held again');
  await next('dropRel', {}, 0, true); ok(show('dropRel', 'impr') === 'LR6', 'and comes back with the next last session', list('dropRel', 'impr'));
  await h.travel(53); // day 60
  await next('holdCover', { LR6: 'cover' }, 3, true, R('LR6')); ok(show('holdCover', 'impr') === 'UR6' && show('holdCover', 'uncover') === 'LR6', 'held impression: a tooth implanted again with a cover screw leaves it', [show('holdCover', 'impr'), show('holdCover', 'uncover')]);
  await next('holdOut', { LR6: 'heal' }, 0, true, { LR6: { rs: 'fail', rep: 0 } }); ok(show('holdOut', 'impr') === 'UR6', 'held impression: a removed implant leaves it', show('holdOut', 'impr'));
  for (const k of ['order', 'order2']) await next(k, { UL6: 'heal' }, 0, true); await next('left', { UL6: 'heal' }, 0, false); await next('holdRedo', { UL6: 'heal' }, 0, false);
  await next('undo', { UL6: 'cover' }, 3, true); await next('overdue', { UR6: 'cover' }, 3, true);
  await h.travel(28); // day 88
  for (const k of ['drop', 'edit']) if (k === 'drop') await next(k, { UR6: 'cover' }, 3, true, R('UR6'));
  await done('life', 'uncover', 'LR6', ['LR6', 'UR6']);
  await h.travel(4); // day 92
  await done('holdCover', 'impr', 'UR6'); ok(show('holdCover', 'uncover') === 'LR6' && visits('holdCover', 'uncover') === 1, 'its impression does not close the uncovering of the other tooth', list('holdCover', 'uncover'));
  await done('drop', 'uncover', 'LR6', ['LR6']); await drop('drop', 2); ok(show('drop', 'uncover') === 'UR6' && visits('drop', 'uncover') === 1, 'a dropped re-implant after the other tooth was uncovered: its tooth waits again', list('drop', 'uncover'));
  await done('drop', 'uncover', 'UR6', ['UR6']); ok(rec('drop') === 'LR6,UR6', 'and its share is recorded once uncovered', rec('drop'));
  await next('edit', { UR6: 'cover' }, 3, true, R('UR6')); await done('edit', 'uncover', 'LR6', ['LR6']); { const q = body('edit', { UL6: 'cover' }, 3, true); q.n = 2; good(await h.call('surgery', 'surgEdit', q), 'edit 2'); const all = list('edit', 'uncover').flatMap(x => x.info.split(',')).sort().join(); ok(all === 'UL6,UR6', 'the same with an edit that names another tooth', list('edit', 'uncover')); }
  await done('undo', 'uncover', 'LR6', ['LR6', 'UR6']); { const r0 = rec('undo'); await done('undo', 'uncover', 'UL6', ['UL6']); ok(rec('undo') === 'LR6,UL6,UR6', 'uncovered by mistake', rec('undo')); await undo('undo'); ok(show('undo', 'uncover') === 'UL6' && !(pros('undo').unc || {}).UL6 && rec('undo') === r0, 'undone: the tooth waits, is not marked uncovered and not paid', [show('undo', 'uncover'), pros('undo').unc, rec('undo')]); }
  await sess('undo', 'impr', 'LR6', 'UR6'); ok(show('undo', 'uncover') === 'UL6', 'the impression of the other teeth leaves it open', show('undo', 'uncover'));
  await done('order', 'impr', 'UL6'); ok(show('order', 'impr') === 'LR6', 'the later impression done first: the earlier one waits', show('order', 'impr'));
  await sess('order2', 'impr', 'UL6'); ok(show('order2', 'impr') === 'LR6', 'the same with a prosthesis session', show('order2', 'impr'));
  await sess('order2', 'impr', 'LR6'); ok(show('order2', 'impr') === '', 'and its own session closes it', show('order2', 'impr'));
  await h.travel(3); // day 95
  await next('life', { UR6: 'cover' }, 3, true, R('UR6')); { const r = await h.call('staff', 'surgStop', { id: M.left.id, by: 'منشی', note: 'ادامه نداد', ex1: { op: 'waive', why: 'آزمایش', by: 'مدیر' } }); good(r, 'stop'); ok(show('left', 'impr') === 'LR6 | UL6', 'stopped: two impressions', show('left', 'impr')); }
  await h.travel(12); // day 107
  await sess('life', 'impr', 'LR6'); ok(show('life', 'uncover') === 'UR6' && visits('life', 'uncover') === 1, 'the uncovering of the earlier implant does not count for the new one', list('life', 'uncover'));
  await sess('left', 'impr', 'LR6'); ok(show('left', 'impr') === 'UL6', 'one impression left', show('left', 'impr'));
  await h.travel(13); // day 120
  await next('holdRedo', { LR6: 'heal' }, 0, true, R('LR6')); { const b = list('holdRedo', 'impr'); ok(b.map(x => x.info).join(' | ') === 'UL6 | LR6', 'a held tooth implanted again: one impression, on its later date', b); }
  await h.travel(20); // day 140
  await done('overdue', 'uncover', 'LR6', ['LR6']); await h.travel(14); { const v = h.sql(`select a.id, t.info from appts a join tasks t on t.id=a.task where a.plan='${M.overdue.id}' and t.kind='impr' and a.st='set'`)[0]; good(await h.call('staff', 'apptSet', { aid: v.id, st: 'done', by: 'منشی' }), 'impr'); ok(show('overdue', 'uncover') === 'UR6', 'the impression after one uncovering does not close another overdue uncovering', [v, show('overdue', 'uncover')]); }
  await sess('left', 'impr', 'UL6'); ok(show('left', 'impr') === '', 'its own session closes the later impression', show('left', 'impr'));
  { good(await h.call('staff', 'prosSet', { noLabAck: 1, id: M.order.id, stage: 'done', by: 'مدیر', note: 'دستی', doc: 'دکتر مرتضی پور' }), 'done'); ok(show('order', 'impr') === '', 'the delivery ends an overdue impression', show('order', 'impr')); }
  if (process.env.DBG) for (const k of ['holdCover', 'order']) console.log(k, h.sql(`select kind, info, done, doneAt, note from tasks where plan='${M[k].id}' and kind in ('impr','uncover')`));
} catch (e) { console.log('ERR', e && e.stack || e); bad++ }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); h.stop(); process.exit(bad ? 1 : 0);
