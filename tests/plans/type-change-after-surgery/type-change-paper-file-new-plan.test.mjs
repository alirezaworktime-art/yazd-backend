// type-change-paper-file-new-plan.test.mjs (server + the page's own functions): «فقط پایه ایمپلنت» chosen, and taken back, after the surgery of a new plan confirmed on a paper file whose old course is paid.
// The crowns leave the cost of that surgery and come back as on a normal file: every case is run on both. A paper file without a new plan has no sessions to price.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/plans/type-change-after-surgery/type-change-paper-file-new-plan.test.mjs
import { moneyByPart } from '../../harness/money-by-part.mjs';
const T = await moneyByPart(), { h, ok, plan, session, is, M } = T, FILES = [['a normal file', 0], ['a paper file with a new plan', 1]];
const row = id => { const o = h.sql(`select total, data, surg from plans where id='${id}'`)[0]; return { total: Number(o.total), d: JSON.parse(o.data), sg: JSON.parse(o.surg || '{}') }; };
let no = 512345670; const ownNid = id => { const d = String(++no).split('').map(Number), r = d.reduce((a, x, i) => a + x * (10 - i), 0) % 11, n = d.join('') + (r < 2 ? r : 11 - r); h.sql(`update plans set nid='${n}', data=json_set(data,'$.h.nid','${n}') where id='${id}'`); };
const type = (id, iOnly, amounts) => { const { d } = row(id), x = d.h; return h.call('staff', 'queueUpdate', { id, dupOk: 1, patient: { name: x.name, nid: x.nid, date: x.date, phone: x.phone, age: x.age, asst: x.asst, city: x.city, ref: x.ref, note: '', med: d.med, pOnly: 0, oOnly: 0, iOnly }, type: amounts }); };
const total = async (id, paper) => (await h.must('staff', 'get', { id })).bal.total / M - (paper ? 10 : 0);
await T.run(async () => {
  for (const [t, paper] of FILES) { console.log('--', t); let f;
    for (const [a, p, paid] of [[25.5, 10.5, 10], [76.5, 31.5, 30], [51, 21, 10]]) { f = await session(await plan([[paid, 's']], { paper }), a, p); ownNid(f.id); const b0 = (await h.must('staff', 'get', { id: f.id })).owe, r = await type(f.id, 1), g = await h.must('staff', 'get', { id: f.id });
      ok(r.ok && await total(f.id, paper) === a - p && g.bal.credit === 0 && g.owe.d === (a - p - paid) * M && !g.owe.later.length, `surgery ${a - p} + crowns ${p}, ${paid} paid, then implants only: costs ${a - p}, owes ${a - p - paid}`, { r, b: g.bal.total, c: g.bal.credit, o: g.owe });
      const back = await type(f.id, 0, { parts: { S: 30 * M, P: 21 * M }, surg: { n: row(f.id).sg.sessions.length, d: p * M, prs: p * M } }), b1 = (await h.must('staff', 'get', { id: f.id })).owe; ok(back.ok && await total(f.id, paper) === a && JSON.stringify(b1) === JSON.stringify(b0), '  and back: as before', { back, b0, b1 }); }
    f = await session(await plan([[5, 's']], { paper }), 25.5, 10.5, { finish: false });
    ownNid(f.id); await type(f.id, 1); { const g = await h.must('staff', 'get', { id: f.id }), sg = row(f.id).sg; ok(await total(f.id, paper) === 30 && g.owe.d === 10 * M && !Number(sg.diff) && sg.actual === 15 * M && sg.endPrs === undefined, 'surgery not finished, one implant, 5 paid, then implants only: the surgery part, 10 today, no difference before the end', { o: g.owe, sg: [sg.actual, sg.diff, sg.endPrs] }); }
    await session(f, 30, 0, { planned: 30 * M }); await is(f.id, 25, 0, null, '  and finished as the plan of the implants');
  }
  /* the request of the page's form counts the sessions of the new plan, not those of an old course alone */
  { const f = await session(await plan([[30, 's']], { paper: 1 }), 76.5, 31.5), r = row(f.id), sent = (d, surg) => T.page.run((id, d, surg) => { TYPE_REC = { id, data: d, queue: '', surg }; const get = document.getElementById; document.getElementById = k => k === 'rc_ionly' ? { checked: true } : /^rc_/.test(k) ? { checked: false } : get.call(document, k); try { return (treatmentTypeAmounts(id) || {}).surg || null } finally { document.getElementById = get } }, f.id, d, surg);
    ok((sent(r.d, r.sg) || {}).n === 2, 'the page prices the sessions of a new plan for a change of type', sent(r.d, r.sg)); ok(sent(Object.assign({}, r.d, { fx4c: undefined }), r.sg) === null, '  not those of a paper file without one'); }
});
