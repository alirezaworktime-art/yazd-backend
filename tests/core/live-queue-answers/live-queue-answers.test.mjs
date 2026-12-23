// live-queue-answers.test.mjs: what a poll of the cartable gets back.
// The short «same» answer: only the version moved and nothing the reply shows changed → no rows are sent again (every role; from the server's 20 s copy too).
// Any change the reply shows → the full answer. A page from before this (it sends qh) keeps getting the full answer after every change.
// A new Tehran day: the first poll returns the new day's lists and runs the daily tasks, although nobody wrote anything since yesterday.
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ };
const ROLES = ['staff', 'doctor', 'consultant', 'surgery', 'manager'], size = j => JSON.stringify(j).length;
const day = n => new Date(Date.now() + (h.off() + n) * 864e5 + 3.5 * 36e5).toISOString().slice(0, 10);
const Q = {}, full = async r => Q[r] = await h.must(r, 'queue', { ver: '', qhash: '' });
/* a poll as the page sends it: the version and the hash of the content on its screen */
const poll = async r => { const j = await h.must(r, 'queue', { ver: Q[r].ver, qhash: Q[r].qh }), n = { same: !!j.same, size: size(j), j }; if (j.same) Q[r] = Object.assign({}, Q[r], { ver: j.ver }); else Q[r] = j; return n };
const brief = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { same: v.same, size: v.size }]));
const all = async () => { const o = {}; for (const r of ROLES) o[r] = await poll(r); return o };
/* what a full answer would say now, next to what the page holds (without the version and the hash) */
const bare = j => JSON.stringify(Object.assign({}, j, { ver: 0, sv: 0, qh: 0 }));
const fresh = async r => bare(await h.must(r, 'queue', { ver: '', qhash: '' })) === bare(Q[r]);
try {
  const a = await h.add('بیمار یک'), b = await h.add('بیمار دو'), c = await h.add('بیمار سه');
  await h.plan(b, 'بیمار دو'); await h.plan(c, 'بیمار سه'); await h.confirm(c, 'بیمار سه');
  for (const r of ROLES) await full(r);
  await all(); /* the maintenance of the first minute */
  { const o = await all(); ok(ROLES.every(r => o[r].same), 'nothing written: «same» for every role', brief(o)); }
  /* a booking far away: the version moves, no cartable changes */
  const visit = async n => h.must('staff', 'apptSave', { appt: { plan: b, name: 'بیمار دو', phone: '09131234567', day: day(n), time: '09:00', dur: '30', kind: 'visit', doc: '', note: '', by: 'منشی', onl: '0' }, aid: '', task: '', sendId: A.uuid() });
  for (const [i, n] of [40, 41, 42].entries()) { const v0 = Q.staff.ver; await visit(n); const o = await all();
    ok(ROLES.every(r => o[r].same && o[r].size < 200 && o[r].j.ver !== v0), `a visit in ${n} days (not in any cartable): every open page gets the short answer (${i + 1})`, brief(o)); }
  { await visit(43); const o1 = await poll('staff'), keep = Q.staff; Q.staff = Object.assign({}, keep, { ver: 'x' }); const o2 = await poll('staff');
    ok(o1.same && o2.same, 'a second reception page (the server\'s copy of the answer) gets the short answer too', { o1: o1.size, o2: o2.size }); }
  for (const r of ROLES) ok(await fresh(r), r + ': what the page keeps is what a full answer would give');
  /* a change that is on the screen is sent */
  await h.add('بیمار چهار');
  { const o = await all(); ok(!o.staff.same && o.staff.j.items.some(x => x.name === 'بیمار چهار') && !o.doctor.same && o.consultant.same && o.surgery.same, 'a new patient: reception and the doctor get the full answer, consultant and surgery the short one', brief(o)); }
  await visit(1);
  { const o = await all(); ok(!o.staff.same && o.staff.j.appts.some(x => x.day === day(1)), 'a visit tomorrow (in reception\'s list): the full answer', brief(o)); }
  /* parts of the reply added after the lists: the consultant's note on a returned plan, «سفارش لاب ثبت نشده» */
  { h.sql(`update plans set data=json_set(data,'$.fx7back',json_object('note','عکس تازه','by','مشاور','at',queuedAt)) where id='${a}'`); await visit(44); const o = await all();
    ok(!o.doctor.same && o.doctor.j.items.some(x => /عکس تازه/.test(x.back || '')), 'the note of a returned plan reaches the doctor', brief(o)); }
  { h.sql(`update plans set pros=json_object('stage','lab','at','2026-01-01T08:00:00Z') where id='${c}'`); await visit(45); const o = await all();
    ok(!o.staff.same && (o.staff.j.f6no || []).some(x => x.id === c), '«سفارش لاب ثبت نشده» reaches reception', { b: brief(o), f: o.staff.j.f6no }); }
  { const o = await all(); ok(ROLES.every(r => o[r].same), 'and then «same» again', brief(o)); }
  for (const r of ROLES) ok(await fresh(r), r + ': still what a full answer would give');
  /* the page from before this change: it sends qh and keeps the old version after a short answer */
  { const old = await h.must('staff', 'queue', { ver: '', qh: '' }); await visit(46); const j = await h.must('staff', 'queue', { ver: old.ver, qh: old.qh });
    ok(!j.same && Array.isArray(j.items) && j.items.length === old.items.length && j.ver !== old.ver, 'a page from before this gets the full answer after a change, as before', { same: j.same });
    const k = await h.must('staff', 'queue', { ver: j.ver, qh: j.qh }); ok(k.same === true, 'and «same» while nothing is written', { same: k.same }); }
  { const g = await h.must('staff', 'ping', {}); ok(Array.isArray(g.queue.items) && !g.queue.same, 'the login answer carries the full cartable');
    for (const r of ROLES) { const g = (await h.must(r, 'ping', {})).queue; await visit(47); const j = await h.must(r, 'queue', { ver: g.ver, qhash: g.qh }); ok(j.same === true && bare(g) === bare(await h.must(r, 'queue', { ver: '' })), r + ': the login answer is the same as a poll\'s, so the first change elsewhere is short too', { same: j.same }); } }
  /* ---- the night: no one writes after midnight ---- */
  const t = h.tasks(c).find(x => x.kind === 'book'); await h.appt(c, 'بیمار سه', 'surg', day(1), t ? t.id : '');
  await all(); await all(); await h.travel(1);
  { const s = await poll('surgery'); ok(!s.same && (s.j.appts || []).some(x => x.plan === c && x.day === day(0)), 'after midnight: the first poll of the surgery page has today\'s surgery visit', { same: s.same, a: (s.j.appts || []).map(x => x.day) });
    const o = await poll('staff'); ok(!o.same && (o.j.tasks || []).some(x => x.kind === 'stuckq'), 'after midnight: the first poll of reception ran the daily tasks («منتظر از دیروز»)', { same: o.same, t: (o.j.tasks || []).map(x => x.kind) }); }
  { const o = await poll('manager'); ok(!o.same, 'a new day is always sent in full (the labels «امروز / فردا» are drawn again)', { same: o.same }); }
  await all(); { const o = await all(); ok(ROLES.every(r => o[r].same), 'the new day, nothing written: «same»', brief(o)); }
  for (const r of ROLES) ok(await fresh(r), r + ': the new day\'s lists');
} catch (e) { bad++; console.log('FAIL exception', e.stack) } finally { h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
