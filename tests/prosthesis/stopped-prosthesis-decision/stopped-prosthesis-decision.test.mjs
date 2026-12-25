// stopped-prosthesis-decision.test.mjs (owner, 2026-12-24): a prosthesis stopped by one failed implant stays stopped when only another tooth is implanted; the prosthesis
// doctor decides (go on / stay stopped until that tooth is implanted again) with a reason, and reception and the manager see «waiting for the doctor's decision».
// The failed tooth implanted again: the prosthesis goes on as before. Run: WORKER=<bundle> node stopped-prosthesis-decision.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const OLD = A.REC.queueAdd[0].req.id, P = id => JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || 'null');
const save = async (id, name, keys, ht) => { const q = JSON.parse(JSON.stringify(A.REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; const m = Object.values(q.session.imp)[0];
  q.session.imp = Object.fromEntries(keys.map(k => [k, Object.assign({}, m, { rs: 'new', ht: ht || 'cover' })])); q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = A.uuid(); q.finish = true; await h.must('surgery', 'surgSave', q) };
const again = async (id, name, keys, ht) => { h.travel(1); await h.must('consultant', 'toSurgery', { id }); await save(id, name, keys, ht) };
const stopped = async (name, removed = 1) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 900000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); await save(id, name, ['UR4', 'UR6']);
  await h.must('surgery', 'prosAct', { id, op: 'fail', teeth: ['UR4'], removed, months: 3, note: 'لق شد', by: 'دکتر آزمون' }); return id };
const open = (id, kinds) => h.tasks(id).filter(t => !t.done && kinds.includes(t.kind));
const listed = async (role, id) => { const j = await h.must(role, 'prosList', {}); return (j.items || []).find(x => x.id === id) || {} };
try {
  const N = 'بیمار توقف یک', a = await stopped(N); ok(P(a).stage === 'fail', 'setup: stopped by the failure of UR4', P(a).stage);
  await again(a, N, ['LL5'], 'heal'); let p = P(a);
  ok(p.stage === 'fail' && p.fail && p.fail.teeth.join() === 'UR4' && p.fail.ask && p.fail.newt.join() === 'LL5', 'only LL5 implanted: still stopped, the doctor is asked', p);
  ok(/LL5 کاشته شد؛.*UR4 متوقف ماند؛ منتظر تصمیم پزشک پروتز/.test(p.log.at(-1).note), 'the history says so', p.log.at(-1));
  ok(open(a, ['impr']).length === 0 && open(a, ['book']).some(t => t.info === 'reimp'), 'no impression is booked, the re-implant booking of UR4 stays', open(a, ['impr', 'book']));
  for (const r of ['staff', 'manager', 'surgery']) ok(((await listed(r, a)).fdec || {}).teeth?.join() === 'UR4', r + ' sees it waiting for the decision');
  const Q = async () => { const j = await h.must('staff', 'queue', {}); return (j.pidle || []).filter(x => x.id === a) }; let q = await Q(); ok(q.length === 1 && q[0].stage === 'fdec' && q[0].newt.join() === 'LL5', 'and it is in the work list of reception, once', q);
  let r = await h.call('surgery', 'prosAct', { id: a, op: 'fdec', dec: 'go', note: '', by: 'دکتر آزمون' }); ok(!r.ok && /دلیل/.test(r.error), 'a decision needs its reason', r);
  r = await h.call('surgery', 'prosAct', { id: a, op: 'fdec', dec: 'x', note: 'دلیل آزمون', by: 'دکتر آزمون' }); ok(!r.ok && /انتخاب/.test(r.error), 'and a choice', r);
  r = await h.call('staff', 'prosAct', { id: a, op: 'fdec', dec: 'go', note: 'دلیل آزمون', by: 'منشی' }); ok(!r.ok && /پزشک/.test(r.error), 'reception cannot decide in its own name', r); ok(P(a).stage === 'fail', 'nothing changed by the refused ones');

  /* stay stopped */
  r = await h.must('surgery', 'prosAct', { id: a, op: 'fdec', dec: 'stay', note: 'لثه آماده نیست', by: 'دکتر آزمون' }); p = P(a);
  ok(p.stage === 'fail' && !p.fail.ask && p.fail.dec.k === 'stay' && p.fail.dec.by === 'دکتر آزمون' && p.fail.dec.note === 'لثه آماده نیست' && p.fail.dec.at, 'stay: stopped, with name, reason and time', p.fail);
  ok(/متوقف بماند — دندان UR4 — لثه آماده نیست/.test(p.log.at(-1).note) && p.log.at(-1).by === 'دکتر آزمون', 'and in the history', p.log.at(-1)); ok((await Q()).length === 0 && !(await listed('staff', a)).fdec, 'nobody waits any more');
  ok(h.sql(`select count(*) n from events where plan='${a}' and title like 'تصمیم پزشک%'`)[0].n === 1, 'the patient history has the event');
  await again(a, N, ['LL6'], 'heal'); p = P(a); ok(p.stage === 'fail' && !p.fail.ask && p.fail.newt.join() === 'LL5,LL6', 'another tooth later: the decision stands, not asked again', p.fail);

  /* the doctor changes his mind: go on */
  r = await h.must('surgery', 'prosAct', { id: a, op: 'fdec', dec: 'go', note: 'با بقیه کافی است', by: 'دکتر آزمون' }); p = P(a);
  ok(p.stage === 'heal' && !p.fail && p.ready && p.fails.some(f => f.cont && !f.end && f.teeth.join() === 'UR4' && f.dec.k === 'go'), 'go: the prosthesis goes on, UR4 stays an open failure', p);
  ok(open(a, ['impr', 'uncover']).length === 1 && open(a, ['book']).filter(t => t.info === 'reimp').length === 1, 'its next work is booked, the re-implant of UR4 still waits', open(a, ['impr', 'uncover', 'book']));
  await again(a, N, ['UR4']); p = P(a); ok(p.stage === 'heal' && p.fails.every(f => f.end) && open(a, ['book']).length === 0, 'UR4 implanted again: its failure ends', [p.fails, open(a, ['book'])]);

  /* the failed tooth itself: as before */
  const N2 = 'بیمار توقف دو', b = await stopped(N2); await again(b, N2, ['UR4', 'LL5']); p = P(b); ok(p.stage === 'heal' && !p.fail && p.fails.at(-1).end && /مراحل پروتز از اول/.test(p.log.map(x => x.note).join()), 'UR4 itself (and another tooth): goes on from the start', p);
  r = await h.call('surgery', 'prosAct', { id: b, op: 'fdec', dec: 'go', note: 'دلیل آزمون', by: 'دکتر' }); ok(!r.ok, 'no decision to make there', r);
  /* asked, then the failed tooth is implanted before he answers */
  const N3 = 'بیمار توقف سه', c = await stopped(N3, 0); await again(c, N3, ['LL5']); ok(P(c).fail?.ask && open(c, ['pfail']).length === 1, 'not removed yet: waits, the removal task stays', [P(c), open(c, ['pfail'])]);
  await h.must('surgery', 'prosAct', { id: c, op: 'reimp', by: 'دکتر آزمون' }); await again(c, N3, ['UR4']); p = P(c); ok(p.stage === 'heal' && p.fails.every(f => f.end && !f.ask) && !(await listed('staff', c)).fdec, 'the tooth itself implanted: goes on, nobody waits', p);
  /* the session the decision rested on is removed */
  const N4 = 'بیمار توقف چهار', e = await stopped(N4); await again(e, N4, ['LL5'], 'heal'); await h.must('surgery', 'prosAct', { id: e, op: 'fdec', dec: 'go', note: 'با بقیه کافی است', by: 'دکتر آزمون' }); ok(P(e).stage === 'heal' && open(e, ['impr']).length === 1, 'go after LL5: the impression is booked', P(e).stage);
  r = await h.call('manager', 'surgDrop', { id: e, n: 2, why: 'تکراری', by: 'مدیر', sendId: A.uuid() }); p = P(e); ok(r.ok && p.stage === 'fail' && p.fail.teeth.join() === 'UR4' && !p.fail.ask && !(p.fail.newt || []).length, 'LL5 removed: the prosthesis is stopped again', [r, p]); ok(open(e, ['impr']).length === 0 && open(e, ['book']).some(t => t.info === 'reimp'), '  no impression for a tooth that is not implanted, the re-implant booking stays', open(e, ['impr', 'book']));
  ok(p.log.some(x => /^تصمیم پزشک: /.test(x.note) && x.by === 'دکتر آزمون') && /تصمیم پزشک دیگر برقرار نیست/.test(p.log.at(-1).note), '  the decision and its end are in the history', p.log.slice(-3)); ok(!(await listed('staff', e)).fdec, '  nobody waits');
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
