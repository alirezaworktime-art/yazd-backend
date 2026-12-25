// failed-fixture-at-plan-tariff.test.mjs (server): the automatic invoice of a surgery day prices the row of a fixture that failed in the session («فیل اولیه»: removed, or
// with a second fixture placed) at the plan's tariff of its brand group, the amount the patient's file is charged for that tooth, exactly as the row of a new implant.
// The services list holds another price for the brand rows here, so a row priced from the list shows. The failed row still carries no doctor share.
// Run: WORKER=<bundle> node failed-fixture-at-plan-tariff.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const h = await start(), OLD = REC.queueAdd[0].req.id, KO = 14500000, IT = 21000000;
const getData = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
const setData = (id, f) => { const d = getData(id); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const mk = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  setData(id, d => { d.pay.cash = ''; d.pay.disc = ''; d.s.imp.sel = ['UR3', 'UR1']; d.s.imp.jc = {}; d.s.imp.bp = Object.assign({}, d.s.imp.bp, { ko: String(KO), it: String(IT) }); if (d.s.ovd) d.s.ovd.sel = []; if (d.s.aox) d.s.aox.sel = []; });
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id; };
/* one session: UR3 as the fixture record m says, UR1 an ordinary new implant */
const save = (id, nm, m) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action; const fx = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'cover', hs: '', rs: 'new' };
  Object.assign(q.session, { at: new Date().toISOString(), st: {}, fu: [], ucv: 1, imp: { UR3: Object.assign({}, fx, m), UR1: fx } }); q.session.s.ext.sel = []; q.session.s.imp = Object.assign({}, q.session.s.imp, { sel: ['UR3', 'UR1'], jc: {} }); if (q.session.s.ovd) q.session.s.ovd = Object.assign({}, q.session.s.ovd, { sel: [] });
  delete q.session.hl; delete q.session.hlk; return h.call('surgery', 'surgSave', Object.assign(q, { sendId: uuid(), finish: true, pm: 1, cnt: 1, exact: 1, cq: 0, planned: T(id), actual: T(id) })); };
const rows = id => h.sql(`select lines from fin_inv where plan='${id}' and st='ok' and by='خودکار'`).flatMap(v => JSON.parse(v.lines || '[]')).filter(l => /دندان (UR3|UR1)/.test(String(l.why || '')));
try {
  for (const [tag, m, want] of [['removed, none placed again', { rs: 'fail', rep: 0 }, KO], ['second fixture of the Korean group', { rs: 'fail', rep: 1, f2: { b: 'IZEN', sys: '', d: '4', l: '12' } }, KO], ['second fixture of the Italian group', { rs: 'fail', rep: 1, g: 'it', b: 'BEGO', f2: { b: 'BEGO', sys: '', d: '4', l: '12' } }, IT]]) {
    const nm = 'بیمار فیکسچر ' + tag.length, id = await mk(nm), r = await save(id, nm, m), L = rows(id), bad3 = L.find(l => /دندان UR3/.test(l.why)), good = L.find(l => /دندان UR1/.test(l.why));
    const list = h.sql(`select id, price from fin_svc`).reduce((a, s) => (a[s.id] = Number(s.price), a), {});
    ok(r.ok && L.length === 2 && bad3 && good && /فيل اوليه/.test(bad3.why) && /جديد/.test(good.why), tag + ': the day has a row for the failed fixture and one for the new implant', { r, L });
    ok(good && Number(good.amt) === KO && list[good.svc] !== KO, tag + ': the new implant is at the plan tariff, which is not the price of the services list', { amt: good && good.amt, list: good && list[good.svc] });
    ok(bad3 && Number(bad3.amt) === want && Number(bad3.qty) === 1, tag + ': the failed fixture is at the plan tariff of its group, as the patient is charged', { amt: bad3 && bad3.amt, want, list: bad3 && list[bad3.svc] });
    ok(bad3 && !(Number(bad3.fee) > 0), tag + ': the failed fixture carries no doctor share', { fee: bad3 && bad3.fee }); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)); }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
