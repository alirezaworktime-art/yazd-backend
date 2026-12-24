// consultant-reconfirm.test.mjs: audit2 group G1 (consultant confirm) — report items #14, #29, #30, #33. Fake patients only.
//  #14 a re-confirm (after «ارسال به پزشک», after «بیمار برگشت», from the archive after انصراف) of a patient without surgery gets the booking task (server),
//      and the consultant's page shows the outcome sheet for such a re-confirm (page)
//  #29 confirm runs m50Gen like save (reception task «gen» for «ویزیت دندانپزشک عمومی» / «ارجاع به پزشک دیگر»)
//  #30 a corrected mobile reaches the open tasks, the coming appointments, reception's task cards and the next recall task
//  #33 a plan changed after surgery: consultant task «reconf» (closed by confirm), badge on the reception / surgery cards; the fx4 gate stays
//  review: a lost prosthesis-only patient re-confirmed from the archive (with or without «نوبت روزهای بعد») gets no second impression task / appointment;
//      an appointment's own number (a companion's) is kept when the plan's mobile changes; a paper-file edit of the mobile reaches the coming appointments;
//      plans changed after surgery before «reconf» existed get the task from the daily tick (once); «reconf» has a Persian label; the re-confirm sheet of a
//      signed plan hides «فکر کند» / «پشیمان شد» (the server refuses both)
// Run: node scripts/run-test.mjs tests/plans/consultant-reconfirm/consultant-reconfirm.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ };
const W = ms => new Promise(r => setTimeout(r, ms));
const OLD = REC.queueAdd[0].req.id;
const sub = (o, id, name) => JSON.parse(JSON.stringify(o).split(OLD).join(id).split('رضا آزمایشی').join(name));
const ver = id => (h.sql(`select json_extract(data,'$.updatedAt') v from plans where id='${id}'`)[0] || {}).v;
const open = (id, kind) => h.sql(`select id, kind, phone, info, note from tasks where plan='${id}' and done=0${kind ? ` and kind='${kind}'` : ''}`);
const planH = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data).h;
const reopen = (id, ph) => { const P = planH(id); return h.call('staff', 'queueReopen', { id, patient: Object.assign({}, P, ph ? { phone: ph } : {}, { note: '', med: {} }) }) };
let T0 = 0; const conf = async (id, name, next, mut) => { const q = sub(REC.confirm[0].req, id, name); delete q.action; q.record.data.updatedAt = new Date(Date.now() + h.off() * 864e5 + 1000 + (T0 += 1000)).toISOString(); q.next = next; q.sendId = uuid();
  await h.call('consultant', 'queueOpen', { id }); q.record.data._v = ver(id); if (mut) mut(q.record.data, q); return h.must('consultant', 'confirm', q) };
const surgTo = async (id, name, last) => { await h.must('staff', 'q9Allow', { id, reason: 'تست', sendId: uuid() }); const ts = await h.call('staff', 'toSurgery', { id, payAck: 'تست' }); if (!ts || ts.ok === false) throw new Error('toSurgery ' + JSON.stringify(ts)); return h.surg(id, name, last) };
const ids = {};
const S0 = id => h.sql(`select status, queue, surgN from plans where id='${id}'`)[0];
const qbump = () => h.sql(`update kv set v='${Date.now()}' where k='qver'`);
try {
  /* ================= #14 server ================= */
  { // A: reception «ارسال به پزشک» → doctor → consultant re-confirms without an outcome
    const name = 'آزمایشی بازنگری', id = ids.A = await h.add(name); await h.plan(id, name); await conf(id, name, 'book');
    await h.appt(id, name, 'surg', (() => { const d = new Date(Date.parse(h.today()) + 5 * 864e5); return d.toISOString().slice(0, 10) })(), open(id, 'book')[0].id);
    const r = await reopen(id); ok(r.ok && S0(id).queue === 'waiting' && !open(id, 'book').length, '#14 A reopen: book task closed, queue waiting', [r, S0(id), open(id)]);
    await h.plan(id, name); ok(S0(id).status === 'modified' && S0(id).queue === 'consult', '#14 A back at the consultant (modified)', S0(id));
    await conf(id, name, '');
    const b = open(id, 'book'); ok(S0(id).queue === 'done' && b.length === 1, '#14 A re-confirm with next="" makes one booking task', [S0(id), open(id)]);
    await h.travel(1); const w = await h.where(id); await h.travel(-1);
    ok(w.includes('staff:tasks'), '#14 A next day the patient is still in reception\'s task list', w);
  }
  { // C: confirmed → plan changed (back to consult) → «فکر می‌کند» → reception «بیمار برگشت» → consultant re-confirms
    const name = 'آزمایشی مردد', id = await h.add(name); await h.plan(id, name); await conf(id, name, 'book');
    const q = sub(REC.confirm[0].req, id, name); q.record.data.updatedAt = new Date(Date.now() + 60000).toISOString(); q.record.data._v = ver(id); q.record.total = Number(q.record.total) + 1000000; q.record.status = 'modified';
    await h.must('consultant', 'save', { record: q.record });
    const q2 = sub(REC.confirm[0].req, id, name); q2.record.data.updatedAt = new Date(Date.now() + 90000).toISOString(); q2.record.data._v = ver(id); q2.record.total = q.record.total;
    await h.must('consultant', 'undecided', { record: q2.record, reason: 'هزینه', note: '', sendId: uuid() });
    ok(S0(id).queue === 'undecided' && !open(id, 'book').length, '#14 C undecided: booking closed', [S0(id), open(id)]);
    const bk = await h.call('staff', 'undecidedSet', { id, to: 'back' }); ok(bk.ok && bk.to === 'consult', '#14 C «بیمار برگشت» → consultant', bk);
    T0 += 200000; await conf(id, name, '');
    ok(S0(id).queue === 'done' && open(id, 'book').length === 1, '#14 C re-confirm with next="" makes one booking task', [S0(id), open(id)]);
  }
  { // L: انصراف (bookLost) → the consultant re-confirms from the archive
    const name = 'آزمایشی انصراف', id = await h.add(name); await h.plan(id, name); await conf(id, name, 'book');
    await h.must('staff', 'bookLost', { id, by: 'منشی' }); ok(S0(id).queue === 'lost' && !open(id, 'book').length, '#14 L lost, booking closed', [S0(id), open(id)]);
    await conf(id, name, ''); ok(S0(id).queue === 'done' && open(id, 'book').length === 1, '#14 L re-confirm from the archive makes one booking task', [S0(id), open(id)]);
  }
  { // controls: an outcome chosen on the re-confirm is not doubled; a future surgery appointment means no task; a first confirm with no outcome is as before
    const name = 'آزمایشی کنترل', id = await h.add(name); await h.plan(id, name); await conf(id, name, 'book');
    await reopen(id); await h.plan(id, name); await conf(id, name, 'book');
    ok(open(id, 'book').length === 1, '#14 control: re-confirm with «نوبت روزهای بعد» → exactly one booking task', open(id));
    const name2 = 'آزمایشی نوبت‌دار', id2 = await h.add(name2); await h.plan(id2, name2); await conf(id2, name2, 'book');
    await reopen(id2); await h.plan(id2, name2);
    await h.appt(id2, name2, 'surg', new Date(Date.parse(h.today()) + 4 * 864e5).toISOString().slice(0, 10));
    await conf(id2, name2, ''); ok(!open(id2, 'book').length, '#14 control: a future surgery appointment already set → no booking task', open(id2));
    const name3 = 'آزمایشی اول', id3 = await h.add(name3); await h.plan(id3, name3); await conf(id3, name3, '');
    ok(!open(id3, 'book').length, '#14 control: a first confirm without outcome is unchanged (no task)', open(id3));
    const name4 = 'آزمایشی امروز', id4 = await h.add(name4); await h.plan(id4, name4); await conf(id4, name4, 'book'); await reopen(id4); await h.plan(id4, name4); await conf(id4, name4, 'today');
    ok(!open(id4, 'book').length && h.sql(`select count(*) n from appts where plan='${id4}' and kind='surg' and st='set' and day='${h.today()}'`)[0].n === 1, '#14 control: re-confirm with «جراحی امروز» → today\'s appointment, no booking task', [open(id4), h.appts(id4)]);
  }
  { // prosthesis only: the impression task is not doubled by a re-confirm
    const name = 'آزمایشی فقط پروتز', id = await h.add(name, { pOnly: 1 }); await h.plan(id, name); await conf(id, name, 'book');
    ok(open(id, 'impr').length === 1, '#14 pOnly first confirm → one impression task', open(id));
    await reopen(id); await h.plan(id, name); await conf(id, name, '');
    ok(open(id, 'impr').length === 1 && !open(id, 'book').length, '#14 pOnly re-confirm → still one impression task, no surgery booking', open(id));
  }
  { // review: prosthesis only, lost → the impression task closed by the انصراف (fix7a pause: «انصراف؛ نوبت نگرفت»; fix7c: LOST_PROSTHESIS_NOTE + cancelled appointment in
    // pros.f7cCa) comes back after the confirm → an archive re-confirm, with «نوبت روزهای بعد» or none, makes no second impression task / appointment
    const dayF = new Date(Date.parse(h.today()) + 6 * 864e5).toISOString().slice(0, 10);
    for (const [tag, next, withAppt, dead] of [['pause-book', 'book', false, false], ['pause-none', '', false, false], ['pause-book+appt', 'book', true, false], ['dead-book', 'book', true, true], ['dead-none', '', true, true], ['dead-book-noappt', 'book', false, true]]) {
      const name = 'آزمایشی پروتز انصراف ' + tag, id = await h.add(name, { pOnly: 1 }); await h.plan(id, name); await conf(id, name, 'book');
      let aid = ''; if (withAppt) { await h.appt(id, name, 'impr', dayF); aid = h.sql(`select id from appts where plan='${id}' and kind='impr'`)[0].id; }
      if (!dead) await h.must('staff', 'bookLost', { id, by: 'منشی' });
      else { // the state syncLostProsthesisPatient's «dead» branch leaves (prosthesis/066): tasks closed LOST_PROSTHESIS_NOTE, the impression appointment cancelled and listed in pros.f7cCa
        const pr = JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros); if (aid) pr.f7cCa = [aid];
        h.sql(`update plans set queue='lost', pros='${JSON.stringify(pr)}' where id='${id}'`); h.sql(`update tasks set done=1, doneAt='${new Date().toISOString()}', note='انصراف بیمار (فقط پروتز)' where plan='${id}' and kind='impr' and done=0`);
        if (aid) h.sql(`update appts set st='cancel' where id='${aid}'`); qbump(); }
      ok(S0(id).queue === 'lost' && !open(id, 'impr').length, '#14 review pOnly ' + tag + ': lost, impression task closed', [S0(id), h.tasks(id)]);
      if (tag === 'dead-book') { // the page: no outcome sheet for this re-confirm (the impression work comes back by itself)
        ids.PDB = { id, name }; continue; }
      T0 += 5000; await conf(id, name, next, d => { d.h.pOnly = 1 });
      const ap = h.sql(`select count(*) n from appts where plan='${id}' and kind='impr' and st='set'`)[0].n;
      ok(S0(id).queue === 'done' && open(id, 'impr').length === 1 && ap === (withAppt ? 1 : 0),
        '#14 review pOnly ' + tag + ': re-confirm → exactly one open impression task' + (withAppt ? ', its appointment back, none added' : ''), [S0(id), open(id), h.appts(id)]);
    }
  }
  { // review #30: an appointment's own number (a companion's) stays; a paper-file edit of the mobile reaches the coming appointments
    const name = 'آزمایشی همراه', id = await h.add(name); await h.plan(id, name); await conf(id, name, 'book'); const ph0 = planH(id).phone, COMP = '09121112233';
    const day7 = new Date(Date.parse(h.today()) + 7 * 864e5).toISOString().slice(0, 10);
    for (const ph of [ph0, COMP]) await h.must('staff', 'apptSave', { appt: { plan: id, name, phone: ph, day: day7, time: ph === COMP ? '11:00' : '10:00', dur: '30', kind: 'chk', doc: 'دکتر', note: '', by: 'منشی', onl: '0' }, aid: '', task: '', sendId: uuid() });
    const NEW = '09136660011', g = await h.must('consultant', 'get', { id }); const data = g.data; data.h.phone = NEW; data.updatedAt = new Date(Date.now() + 450000).toISOString(); data._v = ver(id);
    await h.must('consultant', 'save', { record: { id, name, nid: data.h.nid, total: g.total, data } });
    const A2 = h.sql(`select phone, time from appts where plan='${id}' and day='${day7}' order by time`);
    ok(A2.length === 2 && A2[0].phone === NEW && A2[1].phone === COMP, '#30 review: the appointment with the old number gets the new one; the number of a companion stays', A2);
    const M = 1000000, AK = 'د. اکبر پور', PHA = '09137001122', arc = { v6: 1, name: 'آزمایشی کاغذی تلفن', phone: PHA, nid: '', age: '40', city: 'یزد', doc: AK, pfile: '', disc: {}, settled: false, rem: '', open: false,
      lines: [{ id: 'l' + uuid().slice(0, 10), k: 'imp', day: new Date(Date.parse(h.today()) - 200 * 864e5).toISOString().slice(0, 10), doc: AK, teeth: ['UR5'], n: 1, price: 10 * M, imp: { UR5: { b: 'Root', d: '4', l: '10' } } }], pays: [] };
    const pid = (await h.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, arc })).id;
    await h.must('staff', 'apptSave', { appt: { plan: pid, name: arc.name, phone: PHA, day: day7, time: '12:00', dur: '30', kind: 'chk', doc: 'دکتر', note: '', by: 'منشی', onl: '0' }, aid: '', task: '', sendId: uuid() });
    const PHB = '09137003344'; const e = await h.call('staff', 'fxArc', { id: pid, by: 'منشی', ackDup: 1, ackFile: 1, arc: Object.assign({}, arc, { phone: PHB }) });
    ok(e && e.ok && planH(pid).phone === PHB && h.sql(`select phone from appts where plan='${pid}' and st='set'`)[0].phone === PHB, '#30 review: a paper-file edit of the mobile reaches the coming appointment', [e, h.appts(pid)]);
  }
  /* ================= #29 ================= */  /* ================= #29 ================= */
  { const name = 'آزمایشی عمومی', id = await h.add(name); await h.plan(id, name);
    await conf(id, name, 'book', d => { d.h.gen = 1; d.h.genN = 'جرم‌گیری'; d.h.rdoc = 1; d.h.rdocN = 'دکتر ارتودنسی' });
    const g = open(id, 'gen'); ok(g.length === 1 && /جرم‌گیری/.test(g[0].info) && /ارتودنسی/.test(g[0].info), '#29 confirm with «عمومی» + «ارجاع» ticked → one reception task «gen»', open(id));
    await reopen(id); await h.plan(id, name);
    await conf(id, name, '', d => { delete d.h.gen; delete d.h.rdoc });
    ok(!open(id, 'gen').length, '#29 re-confirm with both unticked → the «gen» task is closed', open(id));
  }
  /* ================= #30 ================= */
  { const name = 'آزمایشی تلفن', id = await h.add(name); await h.plan(id, name); await conf(id, name, 'book');
    const ph0 = planH(id).phone, tb = open(id, 'book')[0]; ok(tb && tb.phone === ph0, '#30 book task has the plan phone', [tb, ph0]);
    // a future appointment (booked from the task) and an old stale task the way older data has it
    const day5 = new Date(Date.parse(h.today()) + 5 * 864e5).toISOString().slice(0, 10);
    await h.must('staff', 'apptSave', { appt: { plan: id, name, phone: ph0, day: day5, time: '10:00', dur: '30', kind: 'chk', doc: 'دکتر', note: '', by: 'منشی', onl: '0' }, aid: '', task: '', sendId: uuid() });
    const NEW = '09135556677';
    const g = await h.must('consultant', 'get', { id }); const data = g.data; data.h.phone = NEW; data.updatedAt = new Date(Date.now() + 400000).toISOString(); data._v = ver(id);
    const s = await h.call('consultant', 'save', { record: { id, name, nid: data.h.nid, total: g.total, data } }); ok(s.ok && planH(id).phone === NEW, '#30 consultant corrects the mobile', s);
    ok(open(id, 'book')[0].phone === NEW, '#30 the open booking task now has the new number', open(id));
    ok(h.sql(`select phone from appts where plan='${id}' and day='${day5}'`)[0].phone === NEW, '#30 the coming appointment now has the new number', h.appts(id));
    const q = await h.call('staff', 'queue', { ver: '' }); ok((q.tasks || []).filter(t => t.plan === id && !t.done).every(t => t.phone === NEW), '#30 reception task card shows the new number', (q.tasks || []).filter(t => t.plan === id));
    // older data: an open task with the old number is shown with the plan's number; finishing a recall task copies the plan's number
    h.sql(`insert into tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) values ('t30rc','${id}','${name}','09130000000','recall','${h.today()}',0,'','','','2026-01-01T00:00:00Z','چکاپ سالانه')`); qbump();
    const q2 = await h.call('staff', 'queue', { ver: '' }); ok(((q2.tasks || []).find(t => t.id === 't30rc') || {}).phone === NEW, '#30 a task stored with an old number is shown with the current plan number', (q2.tasks || []).find(t => t.id === 't30rc'));
    await h.must('staff', 'taskDone', { id: 't30rc', by: 'منشی' });
    const rc = open(id, 'recall'); ok(rc.length === 1 && rc[0].phone === NEW, '#30 the next yearly recall task takes the current number', rc);
    // reception's «ارسال به پزشک» with a corrected number
    const NEW2 = '09137778899'; await reopen(id, NEW2);
    ok(open(id).every(t => t.phone === NEW2) && open(id).length >= 1, '#30 queueReopen with a new number updates the open tasks', open(id));
  }
  /* ================= #33 ================= */
  { const name = 'آزمایشی بعد جراحی', id = ids.S = await h.add(name); await h.plan(id, name); await conf(id, name, 'book');
    const sv = await surgTo(id, name, false); ok(S0(id).queue === 'surgpart' && Number(S0(id).surgN) === 1, '#33 partial surgery', [sv, S0(id)]);
    const g = await h.must('doctor', 'get', { id }); const d = g.data; d._v = ver(id); const imp = d.s.imp; imp.sel = (Array.isArray(imp.sel) ? imp.sel : Object.keys(imp.sel || {})).concat(['LL6', 'LL7']); d.updatedAt = new Date(Date.now() + 500000).toISOString();
    const r = await h.call('doctor', 'save', { record: { id, data: d, name, nid: d.h.nid || '', status: d.status, total: 1 } });
    const st = h.sql(`select status, queue, json_extract(data,'$.fx4chg') c from plans where id='${id}'`)[0];
    ok(r.ok && st.status === 'modified' && st.c && st.queue === 'surgpart', '#33 doctor save after surgery: modified + fx4chg, queue kept', [r, st]);
    ok(open(id, 'reconf').length === 1, '#33 a consultant task «reconf» is made', open(id));
    const d2 = (await h.must('doctor', 'get', { id })).data; d2._v = ver(id); d2.updatedAt = new Date(Date.now() + 600000).toISOString(); await h.call('doctor', 'save', { record: { id, data: d2, name, nid: '', status: 'modified', total: 1 } });
    ok(open(id, 'reconf').length === 1, '#33 a second save makes no second task', open(id));
    const qc = await h.call('consultant', 'queue', { ver: '' }); ok((qc.tasks || []).some(t => t.plan === id && t.kind === 'reconf' && !t.done), '#33 the consultant gets the task', qc.tasks);
    const qs = await h.call('staff', 'queue', { ver: '' }); const it = (qs.items || []).find(x => x.id === id);
    ok(it && it.fx4w === 1, '#33 the reception card carries the «changed» mark', it);
    ok((qs.tasks || []).filter(t => t.plan === id && !t.done && t.kind === 'book').every(t => t.fx4w === 1), '#33 reception\'s booking task carries the mark too', (qs.tasks || []).filter(t => t.plan === id));
    ok((qs.tasks || []).filter(t => t.plan !== id).every(t => !t.fx4w), '#33 no mark on other patients', 0);
    const t2 = await h.call('staff', 'toSurgery', { id, payAck: 'تست' }); ok(t2.ok === false && /مشاور باید طرح تازه را تأیید کند/.test(t2.error || ''), '#33 the gate itself stays: next surgery refused before the re-confirmation', t2);
    T0 += 900000; await conf(id, name, '');
    const st2 = h.sql(`select status, queue, json_extract(data,'$.fx4chg') c from plans where id='${id}'`)[0];
    ok(!open(id, 'reconf').length && st2.status === 'confirmed' && !st2.c && st2.queue === 'surgpart', '#33 the consultant\'s confirm closes the task and the change; queue kept', [st2, open(id)]);
    ok(open(id, 'book').filter(t => t.info !== 'cont').length === 0, '#33 no surgery-booking task made by the re-confirm of an operated patient', open(id));
    const qs2 = await h.call('staff', 'queue', { ver: '' }); ok(!((qs2.items || []).find(x => x.id === id) || {}).fx4w, '#33 mark gone after the re-confirmation');
    const t3 = await h.call('staff', 'toSurgery', { id, payAck: 'تست' }); ok(!(t3.ok === false && /مشاور باید طرح تازه/.test(t3.error || '')), '#33 after the re-confirmation the next surgery is no longer held by the change', t3);
  }
  { // review #33: a plan changed after surgery that has no «reconf» task (older data) gets it from the daily tick, once
    const id = ids.S2 = await h.add('آزمایشی قدیمی'); const name = 'آزمایشی قدیمی'; await h.plan(id, name); await conf(id, name, 'book'); await surgTo(id, name, false);
    const g = await h.must('doctor', 'get', { id }); const d = g.data; d._v = ver(id); d.s.imp.sel = (Array.isArray(d.s.imp.sel) ? d.s.imp.sel : Object.keys(d.s.imp.sel || {})).concat(['UL6']); d.updatedAt = new Date(Date.now() + 800000).toISOString();
    await h.must('doctor', 'save', { record: { id, data: d, name, nid: '', status: d.status, total: 1 } });
    h.sql(`delete from tasks where plan='${id}' and kind='reconf'`); h.sql(`delete from kv where k='a2reconf'`); qbump();
    await h.call('staff', 'queue', { ver: '' }); ok(open(id, 'reconf').length === 1, '#33 review: the tick makes the missing «reconf» task', open(id));
    await h.call('consultant', 'queue', { ver: '' }); ok(open(id, 'reconf').length === 1, '#33 review: a second queue read makes no second task', open(id));
    ok(h.sql(`select count(*) n from tasks t join plans p on p.id=t.plan where t.kind='reconf' and t.done=0 and not (p.status='modified' and json_extract(p.data,'$.fx4chg') is not null)`)[0].n === 0, '#33 review: no «reconf» task on a plan without a change waiting', 0);
    T0 += 950000; await conf(id, name, ''); ok(!open(id, 'reconf').length, '#33 review: the re-confirmation closes the task made by the tick', open(id));
  }
  /* ================= page ================= */
  { const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }); const PE = [];
    const login = async (role, vw, vh, dark) => { const c = await b.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: dark ? 'dark' : 'light' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); if (dark) await p.evaluate(() => { document.documentElement.dataset.theme = 'dark' }); return { c, p } };
    const shot = (p, f) => p.screenshot({ path: (process.env.SHOTS || (process.env.TEMP || '/tmp')) + '/g1-' + f + '.png' });
    // a fresh re-confirm case (reopen → doctor → consultant)
    const name = 'آزمایشی صفحه', id = await h.add(name); await h.plan(id, name); await conf(id, name, 'book'); await reopen(id); await h.plan(id, name);
    const nSg = 'آزمایشی امضاشده', idSg = await h.add(nSg); await h.plan(idSg, nSg); await conf(idSg, nSg, 'book'); await h.must('staff', 'bookLost', { id: idSg, by: 'منشی' }); // signed + lost: re-confirm from the archive
    const name2 = 'آزمایشی ثبت‌شده', id2 = await h.add(name2); await h.plan(id2, name2); await conf(id2, name2, 'book'); // done + booked: a plain edit
    for (const [vw, vh, dark] of [[1400, 900, false], [375, 812, false], [1400, 900, true], [375, 812, true]]) {
      const tag = vw + (dark ? '-dark' : '-light'); const { c, p } = await login('consultant', vw, vh, dark);
      await p.evaluate(async id => { openForm(await fetchRecord(id)) }, id); await W(1500);
      await p.evaluate(() => document.getElementById('confirmBtn').click()); await W(1500);
      const s = await p.evaluate(() => ({ out: !document.getElementById('outSheet').hidden, n: document.querySelectorAll('#outSheet [data-out]').length, st: planForm.status }));
      ok(s.out && s.n === 5 && s.st === 'modified', '#14 page ' + tag + ': re-confirm of a reopened patient shows the outcome sheet', s);
      const lay = await p.evaluate(() => { const sh = document.querySelector('#outSheet .sheet, #outSheet > div') || document.getElementById('outSheet'); const r = sh.getBoundingClientRect(); const btn = [...document.querySelectorAll('#outSheet [data-out]')].map(x => { const q = x.getBoundingClientRect(); return [q.left, q.right, q.width, q.height] });
        return { sw: document.documentElement.scrollWidth, iw: innerWidth, l: r.left, r: r.right, btn } });
      ok(lay.sw <= lay.iw + 1 && lay.btn.every(([l, r, w, hh]) => l >= -1 && r <= lay.iw + 1 && w > 40 && hh > 20), '#14 page ' + tag + ': the sheet fits, no sideways scroll', lay);
      await shot(p, 'out-' + tag);
      { const sg = h.sql(`select status, json_extract(data,'$.fx4chg') c from plans where id='${id}'`)[0], signed = sg.status === 'confirmed' || (sg.status === 'modified' && !sg.c);
        const vis = await p.evaluate(() => [...document.querySelectorAll('#outSheet [data-out]')].filter(b => b.offsetParent && !b.hidden).map(b => b.dataset.out).join(','));
        ok(vis === (signed ? 'book,today' : 'book,today,think,other,lost'), '#14 review page ' + tag + ': ' + (signed ? 'a signed plan shows only the two accepted outcomes (the server refuses «فکر کند» / «سایر» / «پشیمان شد»)' : 'all five outcomes'), [vis, sg]); }
      await p.click('#outClose'); await W(300);
      ok(await p.evaluate(() => [...document.querySelectorAll('#outSheet [data-out]')].every(b => !b.hidden)), '#14 review page ' + tag + ': closing the sheet shows all five again (a first confirm)', 0);
      { await p.evaluate(async id => { openForm(await fetchRecord(id)) }, idSg); await W(1500); await p.evaluate(() => document.getElementById('confirmBtn').click()); await W(1500);
        const vis = await p.evaluate(() => !document.getElementById('outSheet').hidden && [...document.querySelectorAll('#outSheet [data-out]')].filter(b => b.offsetParent && !b.hidden).map(b => b.dataset.out).join(','));
        ok(vis === 'book,today' && S0(idSg).status === 'confirmed', '#14 review page ' + tag + ': archive re-confirm of a signed plan: sheet with only «نوبت روزهای بعد» / «جراحی امروز»', [vis, S0(idSg)]);
        const lay = await p.evaluate(() => { const r = [...document.querySelectorAll('#outSheet [data-out]')].filter(b => !b.hidden).map(x => x.getBoundingClientRect()); return { sw: document.documentElement.scrollWidth, iw: innerWidth, ok: r.every(q => q.left >= -1 && q.right <= innerWidth + 1 && q.height > 20) } });
        ok(lay.ok && lay.sw <= lay.iw + 1, '#14 review page ' + tag + ': the two-button sheet fits', lay); await shot(p, 'out2-' + tag);
        await p.click('#outClose'); await W(300); }
      if (ids.PDB) { await p.evaluate(async id => { openForm(await fetchRecord(id)) }, ids.PDB.id); await W(1500);
        await p.evaluate(() => document.getElementById('confirmBtn').click()); await W(1500);
        ok(await p.evaluate(() => document.getElementById('outSheet').hidden), '#14 review page ' + tag + ': a lost prosthesis-only patient whose impression work comes back asks no outcome', 0);
        await p.evaluate(() => { ['sgnSheet', 'pkSheet'].forEach(x => { const e = document.getElementById(x); if (e) e.hidden = true }) }); }
      ok(await p.evaluate(() => !!(TASK_LABELS.reconf && /تأیید دوباره/.test(TASK_LABELS.reconf[0]) && TASK_GROUP_BY_KIND.reconf)), '#33 review page ' + tag + ': task «reconf» has a Persian label', await p.evaluate(() => TASK_LABELS.reconf));
      // control: a done + booked patient → no outcome sheet (the edit goes on to signing)
      await p.evaluate(async id => { openForm(await fetchRecord(id)) }, id2); await W(1500);
      await p.evaluate(() => document.getElementById('confirmBtn').click()); await W(1500);
      ok(await p.evaluate(() => document.getElementById('outSheet').hidden), '#14 page ' + tag + ': an edit of a booked patient asks no outcome', 0);
      await p.evaluate(() => { ['sgnSheet', 'pkSheet'].forEach(x => { const e = document.getElementById(x); if (e) e.hidden = true }) });
      await c.close();
    }
    // #33 badge: reception (sdone card / tasks) and surgery card, consultant «صف من» task
    const S = ids.S; const name3 = 'آزمایشی نشان', id3 = await h.add(name3); await h.plan(id3, name3); await conf(id3, name3, 'book'); await surgTo(id3, name3, false);
    { const g = await h.must('doctor', 'get', { id: id3 }); const d = g.data; d._v = ver(id3); d.s.imp.sel = (Array.isArray(d.s.imp.sel) ? d.s.imp.sel : Object.keys(d.s.imp.sel || {})).concat(['UR6']); d.updatedAt = new Date(Date.now() + 700000).toISOString();
      await h.must('doctor', 'save', { record: { id: id3, data: d, name: name3, nid: '', status: d.status, total: 1 } }); }
    for (const [vw, vh, dark] of [[1400, 900, false], [375, 812, false], [1400, 900, true], [375, 812, true]]) {
      const tag = vw + (dark ? '-dark' : '-light');
      { const { c, p } = await login('consultant', vw, vh, dark); await p.evaluate(() => { showView('queue'); renderQueue() }); await W(600);
        const s = await p.evaluate(id => { const b = document.querySelector(`#rcfList [data-open="${id}"]`); const it = b && b.closest('.item'); const r = it && it.getBoundingClientRect(); return { b: !!b, w: !document.getElementById('rcfW').hidden, txt: it ? it.textContent : '', r: r ? [r.left, r.right] : null, sw: document.documentElement.scrollWidth, iw: innerWidth } }, id3);
        ok(s.b && s.w && /تأیید دوباره/.test(s.txt) && s.r[0] >= -1 && s.r[1] <= s.iw + 1 && s.sw <= s.iw + 1, '#33 page ' + tag + ': consultant cartable lists the re-confirmation with an open button', s);
        ok(await p.evaluate(() => document.querySelectorAll('#rcfList .item').length) === 1, '#33 page ' + tag + ': only the plan still waiting is listed (the re-confirmed one is gone)', await p.evaluate(() => document.querySelectorAll('#rcfList .item').length));
        await p.evaluate(id => document.querySelector(`#rcfList [data-open="${id}"]`).scrollIntoView({ block: 'center' }), id3); await shot(p, 'cons-' + tag);
        await p.click(`#rcfList [data-open="${id3}"]`); await W(1800); ok(await p.evaluate(id => planForm && planForm.id === id && !document.getElementById('viewForm').hidden, id3), '#33 page ' + tag + ': the button opens the plan form', 0);
        await c.close(); }
      { const { c, p } = await login('staff', vw, vh, dark); await p.evaluate(() => { try { openRoleTile('sdone') } catch (e) { } try { renderDischargeSection() } catch (e) { } }); await W(800);
        const s = await p.evaluate(id => { const card = document.querySelector(`#sdList [data-sd="${id}"]`); const b = card && card.querySelector('.fx4w'); const r = b && b.getBoundingClientRect(); return { card: !!card, b: !!b, txt: b ? b.textContent : '', r: r ? [r.left, r.right, r.height] : null, sw: document.documentElement.scrollWidth, iw: innerWidth } }, id3);
        ok(s.card && s.b && /منتظر تأیید دوباره‌ی مشاور/.test(s.txt) && s.r[0] >= -1 && s.r[1] <= s.iw + 1 && s.sw <= s.iw + 1, '#33 page ' + tag + ': reception surgery-done card shows the badge, inside the screen', s);
        await p.evaluate(id => { document.querySelector(`#sdList [data-sd="${id}"]`).scrollIntoView({ block: 'start' }); scrollBy(0, -90) }, id3); await shot(p, 'recep-' + tag);
        const o = await p.evaluate(() => [...document.querySelectorAll('#sdList [data-sd] .fx4w')].length); ok(o === 1, '#33 page ' + tag + ': only the changed patient carries it (not the re-confirmed one)', o);
        await c.close(); }
    }
    { const { c, p } = await login('surgery', 375, 812, false); await p.evaluate(() => { queueItems = queueItems.concat([{ id: 'x1', name: 'آزمایشی کارت', queue: 'surgery', surgAt: new Date().toISOString(), surgN: 1, fx4w: 1 }]); renderSurgeryQueue() }); await W(300);
      const s = await p.evaluate(() => { const b = document.querySelector('#qList .fx4w'); const r = b && b.getBoundingClientRect(); return { b: !!b, r: r ? [r.left, r.right] : null, iw: innerWidth } });
      ok(s.b && s.r[0] >= -1 && s.r[1] <= s.iw + 1, '#33 page: the surgery card shows the badge (375px)', s); await c.close(); }
    { const { c, p } = await login('staff', 1400, 900, false); ok(await p.evaluate(() => !!(TASK_LABELS.reconf && /تأیید دوباره/.test(TASK_LABELS.reconf[0]))), '#33 review page: reception has the «reconf» label too (file history, archive calendar)', 0);
      const fh = await p.evaluate(async id => { try { const j = await api('get', { id }); return (j.tasks || []).filter(t => t.kind === 'reconf').map(t => (TASK_LABELS[t.kind] || [t.kind])[0]) } catch (e) { return String(e) } }, ids.S);
      ok(Array.isArray(fh) && fh.length && fh.every(x => /^تأیید دوباره/.test(x)), '#33 review page: the closed «reconf» task of the file is labelled in Persian, not «reconf»', fh); await c.close(); }
    // the server answer for the lost prosthesis-only patient after the page left it: «نوبت روزهای بعد» doubles nothing
    { const { id, name } = ids.PDB; T0 += 5000; await conf(id, name, 'book', d => { d.h.pOnly = 1 });
      ok(open(id, 'impr').length === 1 && h.sql(`select count(*) n from appts where plan='${id}' and kind='impr' and st='set'`)[0].n === 1, '#14 review pOnly dead-book: re-confirm «نوبت روزهای بعد» → one impression task, the appointment back, none added', [open(id), h.appts(id)]); }
    ok(!PE.length, 'page: no page errors', PE);
    await b.close();
  }
} catch (e) { ok(false, 'ERR ' + (e && e.stack || e)) } finally { h.stop() }
console.log(bad ? `FAILED ${bad}` : 'ALL OK'); process.exit(bad ? 1 : 0);
