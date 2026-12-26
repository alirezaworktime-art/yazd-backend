// partial-failure-and-corrections.test.mjs (server): failed implants tooth by tooth (re-implant booking, removal task, prosthesis map), and corrections of recorded surgery sessions
// that must not undo each other (cost, stock, earlier sessions).
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 900))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id, T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total), M = {};
const run = q => { try { h.sql(q) } catch (e) { if (!/no.*(row|result|column)|not return/i.test(String(e))) throw e } };
const good = (r, t) => { if (!r || !r.ok) ok(false, t, r); return r };
const body = (k, teeth, fin, more = {}) => { const { id, nm } = M[k], q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action; q.cnt = 2; const im = Object.values(q.session.imp)[0];
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = !!fin; q.session.s.ext.sel = []; q.session.st = {}; q.session.unc = 0; q.session.s.imp.sel = teeth;
  q.session.imp = Object.fromEntries(teeth.map(t => [t, Object.assign({}, im, { ht: 'heal' }, more)])); q.planned = T(id); q.actual = T(id); return q };
const first = async (k, teeth = ['LR6', 'UR6', 'UL4'], fin = true) => { const nm = 'شکست ' + k, id = await h.add(nm); M[k] = { nm, id }; await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); good(await h.call('surgery', 'surgSave', body(k, teeth, fin)), k + ' 1') };
const next = async (k, teeth, fin = true, more = {}, amt) => { good(await h.call('staff', 'toSurgery', { id: M[k].id }), k + ' toSurgery'); const q = body(k, teeth, fin, more); if (amt) { q.actual = amt; q.pm = 1 } good(await h.call('surgery', 'surgSave', q), k + ' next'); return q };
const pros = k => JSON.parse(h.sql(`select pros from plans where id='${M[k].id}'`)[0].pros || '{}'), surg = k => JSON.parse(h.sql(`select surg from plans where id='${M[k].id}'`)[0].surg);
const open = (k, kind) => h.sql(`select id, info, due, note from tasks where plan='${M[k].id}' and kind='${kind}' and done=0 order by created, info`);
const setMap = (k, map) => run(`update plans set pros=json_set(pros,'$.map',json('${JSON.stringify(map)}')) where id='${M[k].id}'`);
const act = (k, b) => h.call('surgery', 'prosAct', { id: M[k].id, by: 'دکتر تست', ...b }), fail = async (k, teeth, removed, cont = 1) => good(await act(k, { op: 'fail', teeth, cont, removed, months: 3, note: '' }), k + ' fail');
const waiting = k => (pros(k).fails || []).filter(f => !f.end).flatMap(f => f.teeth).sort().join();
const stock = () => Object.fromEntries(h.sql('select id, qty from inv_items').map(r => [r.id, r.qty])), diff = (a, b) => { const o = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = (b[k] || 0) - (a[k] || 0); if (d) o[k] = d } return o };
const marks = k => surg(k).sessions.map(s => (s.savedAt || '') + '|' + ((s.edited || {}).at || '')), copy = x => JSON.parse(JSON.stringify(x));
try {
  /* re-implant booking of a removed implant */
  for (const k of ['other', 'soft', 'appt', 'drop', 'stop', 'whole']) await first(k);
  for (const k of ['other', 'soft', 'appt', 'drop', 'stop']) await fail(k, ['LR6'], 1);
  await fail('whole', ['LR6'], 1, 0);
  await h.travel(20);
  for (const k of ['other', 'soft', 'whole', 'drop', 'stop', 'appt']) { const due = open(k, 'book')[0].due; M[k].due = due; }
  const same = k => { const b = open(k, 'book'); return b.length === 1 && b[0].info === 'reimp' && b[0].due === M[k].due && /LR6/.test(b[0].note) };
  await next('other', ['UL6']); ok(same('other') && waiting('other') === 'LR6', 'work on another tooth: the re-implant booking stays on its own day', open('other', 'book'));
  await next('soft', []); ok(same('soft'), 'a session without an implant: the booking stays', open('soft', 'book'));
  await next('whole', []); ok(same('whole') && pros('whole').stage === 'fail', 'the same when the whole prosthesis waits for the re-implant', open('whole', 'book'));
  await next('drop', ['UL6']); good(await h.call('manager', 'surgDrop', { id: M.drop.id, n: 2, why: 'اشتباه', by: 'مدیر' }), 'drop'); ok(same('drop'), 'the session dropped as a duplicate: the booking stays', open('drop', 'book'));
  await next('stop', ['UL6'], false); ok(open('stop', 'book').length === 1 && open('stop', 'book')[0].info === 'cont', 'surgery not finished: one booking, for its next session', open('stop', 'book'));
  good(await h.call('staff', 'surgStop', { id: M.stop.id, by: 'منشی', note: 'ادامه نداد', ex1: { mode: 'waive', why: 'آزمایش', by: 'مدیر' } }), 'stop'); ok(same('stop'), 'the patient does not go on with it: the re-implant booking is back', open('stop', 'book'));
  { const tk = open('appt', 'book')[0]; await h.appt(M.appt.id, M.appt.nm, 'surg', M.appt.due, tk.id); await next('appt', ['UL6']); ok(!open('appt', 'book').length && h.sql(`select id from appts where plan='${M.appt.id}' and kind='surg' and st='set' and day='${M.appt.due}'`).length === 1, 'an already booked re-implant visit stays, without a second booking task', [open('appt', 'book'), M.appt.due, h.appts(M.appt.id)]); }
  await first('visit'); await fail('visit', ['LR6'], 1); M.visit.due = open('visit', 'book')[0].due; await h.appt(M.visit.id, M.visit.nm, 'surg', '2030-01-05'); await next('visit', ['UL6']); ok(open('visit', 'book').length === 1 && open('visit', 'book')[0].due === M.visit.due, 'another surgery visit cancelled at the end of surgery does not stand for the re-implant', [open('visit', 'book'), h.appts(M.visit.id)]);
  /* two teeth in one failure */
  for (const k of ['pair', 'pairOpen']) { await first(k); setMap(k, { LR6: 'a', UR6: 'a', UL4: 'a' }); }
  await fail('pair', ['LR6', 'UR6'], 1); await fail('pairOpen', ['LR6', 'UR6'], 0);
  await first('pairAll'); setMap('pairAll', { LR6: 'a', UR6: 'a', UL4: 'a' }); await fail('pairAll', ['LR6', 'UR6'], 1, 0);
  await h.travel(20); M.pair.due = open('pair', 'book')[0].due; M.pairAll.due = open('pairAll', 'book')[0].due;
  await next('pair', ['LR6'], true, { rs: 'redo' });
  { const p = pros('pair'), b = open('pair', 'book'), e = p.fails.filter(f => f.end); ok(waiting('pair') === 'UR6' && e.length === 1 && e[0].teeth.join() === 'LR6' && e[0].res === 'reimp', 'one of two failed teeth re-implanted: only its failure ends', p.fails);
    ok(p.map.LR6 === 'a' && !p.map.UR6 && p.map.UL4 === 'a', 'only that tooth is an abutment again', p.map);
    ok(b.length === 1 && b[0].info === 'reimp' && b[0].due === M.pair.due && /UR6/.test(b[0].note) && !/LR6/.test(b[0].note), 'the other tooth keeps its booking', b); }
  await next('pair', ['UR6'], true, { rs: 'redo' }); ok(waiting('pair') === '' && pros('pair').map.UR6 === 'a' && !open('pair', 'book').length, 'then the other one: nothing waits', [pros('pair').fails, open('pair', 'book')]);
  await next('pairOpen', ['LR6'], true, { rs: 'redo' }); ok(open('pairOpen', 'pfail').map(x => x.info).join('|') === 'UR6', 'not removed yet: the removal task keeps only the other tooth', open('pairOpen', 'pfail'));
  await next('pairAll', ['LR6'], true, { rs: 'redo' }); { const p = pros('pairAll'), b = open('pairAll', 'book'); ok(p.stage !== 'fail' && waiting('pairAll') === 'UR6' && !p.map.UR6 && p.map.LR6 === 'a' && b.length === 1 && b[0].due === M.pairAll.due && /UR6/.test(b[0].note), 'prosthesis stopped for two teeth, one re-implanted: the other still waits', [p.stage, p.fails, p.map, b]); }
  /* two failures, one removal at a time */
  for (const k of ['two', 'twoB']) { await first(k); await fail(k, ['LR6'], 0); await fail(k, ['UR6'], 0); }
  good(await act('two', { op: 'reimp', note: '' }), 'removed'); ok(open('two', 'pfail').map(x => x.info).join('|') === 'UR6', 'one implant removed: the removal task of the other stays', open('two', 'pfail'));
  good(await act('twoB', { op: 'reimp', teeth: ['UR6'], note: '' }), 'removed UR6'); ok(open('twoB', 'pfail').map(x => x.info).join('|') === 'LR6' && pros('twoB').fails.filter(f => f.removed).map(f => f.teeth.join()).join('|') === 'UR6', 'the named implant is the removed one', [pros('twoB').fails, open('twoB', 'pfail')]);
  { const r = await act('twoB', { op: 'reimp', teeth: ['UR6'], note: '' }); ok(r.ok === false && waiting('twoB') === 'LR6,UR6' && open('twoB', 'pfail').length === 1 && open('twoB', 'book').length === 1, 'the same removal again changes nothing', [r, open('twoB', 'book')]); }
  /* the removal visit and a stop of the whole prosthesis: each failure keeps its own removal */
  { await first('rmv'); await fail('rmv', ['LR6'], 0); await fail('rmv', ['UR6'], 0); const tk = open('rmv', 'pfail').find(x => x.info === 'UR6'); await h.appt(M.rmv.id, M.rmv.nm, 'rmv', h.today(), tk.id); const v = h.appts(M.rmv.id).find(x => x.kind === 'rmv');
    good(await h.call('staff', 'apptSet', { aid: v.id, st: 'done', doc: 'دکتر تست' }), 'visit done'); ok(pros('rmv').fails.filter(f => f.removed).map(f => f.teeth.join()).join('|') === 'UR6' && open('rmv', 'pfail').map(x => x.info).join('|') === 'LR6', 'a done removal visit removes the implant it was booked for', [pros('rmv').fails, open('rmv', 'pfail')]); }
  for (const k of ['stopA', 'stopB', 'stopC']) { await first(k); await fail(k, ['UR6'], 0); await fail(k, ['LR6'], 0, 0); }
  good(await act('stopA', { op: 'reimp', note: '' }), 'removed A'); ok(!!pros('stopA').fail.removed && !pros('stopA').fails[0].removed && open('stopA', 'pfail').map(x => x.info).join('|') === 'UR6', 'the implant that stopped the prosthesis removed: the task of the other failure stays', [pros('stopA'), open('stopA', 'pfail')]);
  good(await act('stopB', { op: 'reimp', teeth: ['UR6'], note: '' }), 'removed B'); ok(!pros('stopB').fail.removed && !!pros('stopB').fails[0].removed && open('stopB', 'pfail').map(x => x.info).join('|') === 'LR6', 'the other one removed while the prosthesis is stopped: only that one', [pros('stopB'), open('stopB', 'pfail')]);
  { const r = await act('stopB', { op: 'reimp', teeth: ['UR6'], note: '' }); ok(r.ok === false && !pros('stopB').fail.removed, 'the same removal again does not remove the implant that stopped the prosthesis', [r, pros('stopB').fail]); }
  { const tk = open('stopC', 'pfail').find(x => x.info === 'UR6'); await h.appt(M.stopC.id, M.stopC.nm, 'rmv', h.today(), tk.id); const v = h.appts(M.stopC.id).find(x => x.kind === 'rmv'); good(await h.call('staff', 'apptSet', { aid: v.id, st: 'done', doc: 'دکتر تست' }), 'visit C'); ok(!pros('stopC').fail.removed && !!pros('stopC').fails[0].removed && open('stopC', 'pfail').map(x => x.info).join('|') === 'LR6', 'the same by its visit', [pros('stopC'), open('stopC', 'pfail')]); }
  /* corrections */
  await first('cost', ['LR6', 'UR6'], false); const seen0 = { a: surg('cost').actual, s: marks('cost') }, ses1 = copy(surg('cost').sessions[0]), A1 = seen0.a;
  await next('cost', ['UL6'], true, {}, A1 + 16500000);
  { const r = await h.call('manager', 'surgFix', { cnt: 2, id: M.cost.id, n: 1, session: Object.assign({}, ses1, { note: 'یادداشت' }), actual: A1, seen: seen0, sendId: uuid() }); ok(r.ok === false && /هم‌زمان/.test(r.error) && surg('cost').actual === A1 + 16500000, 'a correction opened before a newer session is refused, the cost stays', [r, surg('cost').actual]); }
  const seen1 = { a: surg('cost').actual, s: marks('cost') };
  good(await h.call('manager', 'surgFix', { cnt: 2, id: M.cost.id, n: 1, session: Object.assign({}, ses1, { note: 'یک' }), actual: seen1.a, seen: seen1, sendId: uuid() }), 'fresh');
  { const r = await h.call('surgery', 'surgFix', { cnt: 2, id: M.cost.id, n: 1, session: Object.assign({}, ses1, { note: 'دو' }), actual: seen1.a, seen: { s: seen1.s }, sendId: uuid() }); ok(r.ok === false && surg('cost').sessions[0].note === 'یک', 'a second correction of the same session from an older sheet is refused', r); }
  { const q = body('cost', ['UL6'], true); q.n = 2; q.seen = { s: seen1.s }; const r = await h.call('surgery', 'surgEdit', q); ok(r.ok === false && /هم‌زمان/.test(r.error) && surg('cost').sessions.length === 2, 'the same for the same-day edit', r); }
  /* stock and earlier sessions after a dropped / edited session */
  for (const k of ['stk', 'stkEdit']) await first(k, ['LR6', 'UR6'], false);
  const S0 = stock(), a0 = surg('stk').actual; await next('stk', ['UL6'], true, {}, a0 + 16000000);
  { const s = copy(surg('stk').sessions[1]); s.imp.UL6.d = '4.7'; good(await h.call('manager', 'surgFix', { cnt: 2, id: M.stk.id, n: 2, session: s, actual: a0 + 17000000, sendId: uuid() }), 'fix 2');
    const f = copy(surg('stk').sessions[0]); f.note = 'اصلاح‌شده'; good(await h.call('manager', 'surgFix', { cnt: 2, id: M.stk.id, n: 1, session: f, actual: a0 + 19000000, sendId: uuid() }), 'fix 1'); }
  good(await h.call('manager', 'surgDrop', { id: M.stk.id, n: 2, why: 'اشتباه', by: 'مدیر' }), 'drop'); ok(JSON.stringify(diff(S0, stock())) === '{}', 'a corrected session dropped: the stock is as before it', diff(S0, stock()));
  { const g = surg('stk'); ok(g.sessions.length === 1 && g.sessions[0].note === 'اصلاح‌شده' && g.actual === a0 + 2000000, 'the correction of the earlier session and its amount stay', [g.sessions.length, g.sessions[0].note, g.actual - a0]); }
  const S1 = stock(), q2 = await next('stkEdit', ['UL6']); const S2 = stock();
  { const f = copy(surg('stkEdit').sessions[0]); f.imp.LR6.d = '4.7'; f.note = 'اصلاح‌شده'; good(await h.call('manager', 'surgFix', { cnt: 2, id: M.stkEdit.id, n: 1, session: f, actual: q2.actual, sendId: uuid() }), 'fix 1b'); const S3 = stock();
    const q = body('stkEdit', ['UL6'], true); q.n = 2; good(await h.call('surgery', 'surgEdit', q), 'edit 2'); ok(JSON.stringify(diff(S3, stock())) === '{}' && surg('stkEdit').sessions[0].imp.LR6.d === '4.7', 'an edit of the last session keeps the correction of an earlier one, and its stock', [diff(S3, stock()), surg('stkEdit').sessions[0].imp.LR6.d]); }
  { run(`update plans set data=json_set(data,'$.s.imp.ip.hlc','0'), surg=json_remove(surg,'$.sessions[1].hlr') where id='${M.stkEdit.id}'`); /* session 2 as recorded before the healing tick, so the refusal comes after the edit has begun */ const g = surg('stkEdit'), s = copy(g.sessions[1]); good(await h.call('manager', 'surgFix', { cnt: 2, id: M.stkEdit.id, n: 2, session: s, actual: g.actual + 3000000, sendId: uuid() }), 'fix 2b'); const S4 = stock();
    const q = body('stkEdit', ['UL6'], true); q.n = 2; q.cq = 5; q.session.hlk = ['UL6']; q.session.hlr = 0; const r = await h.call('surgery', 'surgEdit', q); ok(r.ok === false && surg('stkEdit').actual === g.actual + 3000000 && JSON.stringify(diff(S4, stock())) === '{}', 'a refused edit puts back the corrected amount', [r, surg('stkEdit').actual - g.actual, diff(S4, stock())]); }
  /* reception's change of a re-implant amount (rcmRedo) counts as a change of its session */
  await first('redo', ['LR6', 'UR6'], false); { const g = surg('redo'); g.sessions[0].imp.LR6.rs = 'redo'; run(`update plans set surg='${JSON.stringify(g)}' where id='${M.redo.id}'`); const b0 = g.actual; await next('redo', ['UL6'], true, {}, b0 + 16000000); const s0 = marks('redo');
    good(await h.call('staff', 'rcmRedo', { id: M.redo.id, n: 1, k: 'LR6', rp: 5000000, delta: 5000000, by: 'منشی', sendId: uuid() }), 'rcmRedo'); const q = body('redo', ['UL6'], true); q.n = 2; q.pm = 1; q.actual = b0 + 16000000; q.seen = { s: s0 };
    const r = await h.call('surgery', 'surgEdit', q); ok(r.ok === false && /هم‌زمان/.test(r.error) && surg('redo').actual === b0 + 21000000, 'an edit sheet opened before reception changed an amount is refused', [r, surg('redo').actual - b0]);
    good(await h.call('manager', 'surgDrop', { id: M.redo.id, n: 2, why: 'اشتباه', by: 'مدیر' }), 'drop'); const e = surg('redo'); ok(e.sessions[0].imp.LR6.rp === 5000000 && e.actual === b0 + 5000000, 'session 2 dropped: the amount reception gave session 1 stays in the cost', [e.sessions[0].imp.LR6.rp, e.actual - b0]); }
  /* a correction recorded before fixd was kept */
  await first('older', ['LR6', 'UR6'], false); { const b0 = surg('older').actual; await next('older', ['UL6'], true, {}, b0 + 16000000); const f = copy(surg('older').sessions[0]); f.note = 'اصلاح‌شده'; good(await h.call('manager', 'surgFix', { cnt: 2, id: M.older.id, n: 1, session: f, actual: b0 + 18000000, sendId: uuid() }), 'fix older'); run(`update plans set surg=json_remove(surg,'$.fixd') where id='${M.older.id}'`);
    good(await h.call('manager', 'surgDrop', { id: M.older.id, n: 2, why: 'اشتباه', by: 'مدیر' }), 'drop'); const e = surg('older'); ok(e.sessions[0].note === 'اصلاح‌شده' && e.actual === b0 + 2000000, 'an older correction of session 1: contents and amount both stay', [e.sessions[0].note, e.actual - b0]); }
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
