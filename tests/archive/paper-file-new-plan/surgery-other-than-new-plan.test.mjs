// surgery-other-than-new-plan.test.mjs (server + the page's own functions): a new plan (30,000,000 surgery + 21,000,000 prosthesis) confirmed on a paper file whose old course is paid, and a surgery
// that is not as that plan. The surgery is of the new plan like that of any other file: every case is run on a normal file and on a paper file, and the header, the badge, the settlement list and sheet
// and the discharge say the same on both, crowns with the prosthesis part. A session recorded on the site before the new plan is not of its surgery.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/archive/paper-file-new-plan/surgery-other-than-new-plan.test.mjs
import { moneyByPart } from '../../harness/money-by-part.mjs';
import { uuid, REC } from '../../harness/audit/A.mjs';
const T = await moneyByPart(), { h, ok, plan, session, is, M } = T, FILES = [['a normal file', 0], ['a paper file with a new plan', 1]], C70 = { opt: '3', c3: '70' };
const row = id => { const o = h.sql(`select total, data, surg from plans where id='${id}'`)[0]; return { total: Number(o.total), d: JSON.parse(o.data), sg: JSON.parse(o.surg || '{}') }; };
await T.run(async () => {
  for (const [t, paper] of FILES) { console.log('--', t);
    /* [what, terms, payments, cost with crowns, crowns, today, for the prosthesis, list, more] */
    let f = await session(await plan([[30, 's']], { paper }), 76.5, 31.5); await is(f.id, 15, 31.5, [15, 10.5, 15], 'one implant and its crown more than the plan');
    { const g = await h.must('staff', 'get', { id: f.id }), s = await T.sheetText(g); ok(/data-settle/.test(s) && /15,000,000|۱۵٬۰۰۰٬۰۰۰/.test(s), '  the sheet shows the difference', s.slice(0, 200)); }
    f = await session(await plan([[30, 's']], { paper }), 32, 0); await is(f.id, 2, 0, [-19, 0, -19], '2,000,000 more surgery work, no crowns');
    /* the prosthesis is begun while the difference is open: reception is reminded of it */
    { const day = h.today(), rec = (k, x) => { const q = JSON.parse(JSON.stringify(REC[k][0].req).split(REC.queueAdd[0].req.id).join(f.id)); delete q.action; if (q.sendId) q.sendId = uuid(); return Object.assign(q, x); };
      await h.must('staff', 'apptSave', { appt: { plan: f.id, name: f.n, phone: '09131234567', day, time: '10:00', dur: '45', kind: 'impr', doc: 'دکتر سید مجتبی علویکیا', note: '', by: '', onl: '' }, aid: '', task: '', sendId: uuid() }); const a = h.appts(f.id).filter(x => x.kind === 'impr' && x.st === 'set').pop();
      await h.must('staff', 'apptRef', { aid: a.id, op: 'set', id: f.id, by: 'منشی', payAck: 'آزمون آزمون' }); await h.must('doctor', 'prosMap', rec('prosMap')); await h.must('doctor', 'prosSess', rec('prosSess', { aid: a.id, lid: uuid(), due: day }));
      const L = h.tasks(f.id).filter(x => x.kind === 'nodis' && !Number(x.done)); ok(L.length === 1 && /تسویه نشده/.test(L[0].info), '  the prosthesis begun before its settlement: a reminder for reception', h.tasks(f.id).map(x => x.kind)); }
    f = await session(await plan([[10, 's']], { paper }), 25.5, 10.5); await is(f.id, 5, 10.5, [-25.5, 0, -25.5], 'one implant of two');
    f = await session(await plan([[21, 's'], [21, 'p']], { paper, pay: C70 }), 66, 21); { const g = await h.must('staff', 'get', { id: f.id }); ok(g.owe.d === 15 * M && await T.discharge(f.id) === 15, '70% in cash, one implant more: 15 today, the discharge asks for it', g.owe); }
    f = await session(await plan([[5, 's'], [5, 'p']], { paper, pay: C70 }), 61.5, 31.5); { const g = await h.must('staff', 'get', { id: f.id }); ok(g.owe.d === 16 * M && await T.discharge(f.id) === 16, '70% in cash, one crown more: 16 today, the discharge asks for it', g.owe); }
    f = await session(await plan([[5, 's']], { paper }), 25.5, 10.5, { finish: false }); { const g = await h.must('staff', 'get', { id: f.id }), later = Object.fromEntries(g.owe.later.map(x => [x.k, x.a / M])); ok(g.owe.d === 10 * M && later.next === 15 && later.pros === 21 && await T.discharge(f.id) === 10, 'not finished, one implant: 10 for the work done today, 15 next time, 21 for the prosthesis', g.owe); }
    /* a service outside the plan, 3,000,000 on an invoice: the money of the old course did not pay it */
    f = await session(await plan([], { paper }), 53, 21); const svc = h.sql("select id from fin_svc where cat='o' limit 1")[0].id, payee = h.sql("select id from fin_payee where kind='doctor' limit 1")[0].id;
    await h.must('accountant', 'finInvSave', { by: 'حسابدار', inv: { day: h.today(), plan: f.id, lines: [{ svc, payee, qty: 1, price: 3 * M }], fr: [], discC: 0, discD: 0, parts: 0, pays: [], note: '' }, sendId: uuid() }); await new Promise(z => setTimeout(z, 100));
    { const g = await h.must('staff', 'get', { id: f.id }), dis = await T.discharge(f.id); ok(g.owe.d === 32 * M && dis === 32, 'a service outside the plan, nothing paid for the plan: 32 of the surgery today, the discharge asks for it', { o: g.owe, dis }); }
  }
  { const { id } = await plan([[10, 's']], { paper: 1 }), { d, sg } = row(id), t = new Date(Date.parse(d.arc.np) - 36e5).toISOString(), old = { ...sg, finished: true, finishedAt: t, sessions: sg.sessions.concat([{ n: 2, at: t, savedAt: t, s: {}, imp: {} }]) };
    h.sql(`update plans set surg='${JSON.stringify(old).replace(/'/g, "''")}' where id='${id}'`); const x = (await h.must('staff', 'get', { id })).bal.part; ok(x.S === 30 * M && x.P === 21 * M, 'a session on the site before the plan: the parts of the plan are whole', x);
    ok(await T.page.run((d, sg) => isPaperCourseSurgery(d, sg), d, old) === true && await T.page.run((d, sg) => isPaperCourseSurgery(d, sg), d, { ...old, sessions: old.sessions.concat([{ n: 3, at: d.arc.np, savedAt: d.arc.np }]) }) === false, '  the page: a surgery of the old course until the plan has a session of its own'); }
});
