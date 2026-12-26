// service-doctor-share.test.mjs (server): every surgery service to the doctor who did it («قلم پزشک»), unmarked = the surgeon; td1Reshare rebuilds old automatic invoices. Run: WORKER=<bundle> node service-doctor-share.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 400) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, finish) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = !!finish; if (!finish) { q.session.last = 0; q.last = 0 } return q };
const stock = () => Object.fromEntries(h.sql('select id, qty from inv_items').map(r => [r.id, r.qty]));
const P = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const lines = id => { const pn = P(); const L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) L.push({ n: l.name || '', q: Number(l.qty), p: pn[l.payee] || '' }); return L };
const has = (L, n, p, q) => L.filter(l => l.n.includes(n) && l.p.includes(p)).reduce((a, l) => a + l.q, 0) === q; /* merge with audit2 money: the units of one doctor may be on several lines (one work per impacted kind) — the sum counts */
try {
  console.log('payees', Object.values(P()).join(' / '));
  const SURG = 'علوی', AS = 'صادقی';
  const n1 = 'بیمار سهم پزشک', id = await mk(n1); const q = body(id, n1, true); const by = q.session.by;
  q.session.s.gbr = Object.assign({}, q.session.s.gbr || {}, { sel: ['UR6', 'UL6', 'UL5'], icnt: { 'gn:UR6': '2' }, isel: [], jc: {} });
  q.session.sa = { gbr: 'دکتر صادقی' }; q.session.asst = '';
  q.session.st = { gbr: { UL6: 'دکتر صادقی', UL5: 'دکتر صادقی' } };
  let r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'session saved', r);
  let L = lines(id); console.log('lines', J(L, 900)); { const sg = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg); const ss = sg.sessions[sg.sessions.length - 1]; console.log('stored', J({ by: ss.by, sa: ss.sa, asst: ss.asst, st: ss.st, gbr: ss.s.gbr }, 700)) }
  { const fs2 = await h.call('manager', 'finSuggest', { id }); console.log('sug', J((fs2.lines || []).map(l => [l.name, l.qty, P()[l.payee], l.why]), 900)) }
  ok(new RegExp(SURG).test(by || ''), 'session surgeon is the clinic surgeon', by);
  ok(has(L, 'GBR', SURG, 2), 'GBR: the surgeon\'s unmarked tooth with 2 units → 2 for the surgeon', L);
  ok(has(L, 'GBR', AS, 2), 'GBR: 2 pen-marked teeth → 2 for the assistant', L);
  ok(!L.some(l => /سدیشن/.test(l.n)), 'no sedation line from the section assistants', L);
  const imp = L.filter(l => /هزینه جراحی/.test(l.n)); ok(imp.length > 0 && imp.every(l => l.p.includes(SURG)), 'implants stay with the surgeon', imp);
  /* an old automatic invoice booked everything to the surgeon: the manager rebuilds it */
  const pays0 = J(h.sql(`select id, amount, st from pays where plan='${id}' order by id`), 2000);
  const sid = h.sql("select id from fin_payee where name like '%علوی%'")[0].id;
  const v = h.sql(`select id, lines from fin_inv where plan='${id}' and st='ok' and by='خودکار'`)[0]; const old = JSON.parse(v.lines); old.forEach(l => l.payee = sid);
  h.sql(`update fin_inv set lines='${JSON.stringify(old).replace(/'/g, "''")}' where id='${v.id}'`);
  ok(!has(lines(id), 'GBR', AS, 2), 'old-style invoice: all to the surgeon');
  ok((await h.call('staff', 'td1Reshare', { op: 'dry' })).ok === false, 'td1Reshare: manager only');
  const d = await h.must('manager', 'td1Reshare', { op: 'dry' }); ok(d.change >= 1 && !d.done, 'dry run counts the day, changes nothing', d);
  ok(!has(lines(id), 'GBR', AS, 2), 'dry run did not change the invoice');
  const run = await h.must('manager', 'td1Reshare', { op: 'run' }); ok(run.done >= 1 && !run.failed, 'run rebuilds', run);
  L = lines(id); ok(has(L, 'GBR', AS, 2) && has(L, 'GBR', SURG, 2), 'after rebuild: GBR split per doctor', L);
  ok(J(h.sql(`select id, amount, st from pays where plan='${id}' order by id`), 2000) === pays0, 'payments untouched');
  const again = await h.must('manager', 'td1Reshare', { op: 'dry' }); ok(again.change === 0, 'a second dry run finds nothing to change', again);
  /* (14) «GBR ستاره‌دار»: the patient pays it, booked as its own service to the surgeon, out of the GBR counts */
  const n3 = 'بیمار جی بی ار ستاره', g3 = await mk(n3); const q3 = body(g3, n3, true);
  q3.session.s.gbr = Object.assign({}, q3.session.s.gbr || {}, { sel: ['UR6', 'UL6'], icnt: { 'gn:UR6': '2', 'gs:UR6': '1', 'gs:UL6': '5' }, isel: [], jc: {} });
  q3.session.sa = { gbr: 'دکتر صادقی' }; q3.session.asst = ''; q3.session.st = { gbr: { UL6: 'دکتر صادقی' } };
  r = await h.call('surgery', 'surgSave', q3); ok(r.ok, '(14) session with starred GBR saved', r);
  const ic3 = JSON.parse(h.sql(`select surg from plans where id='${g3}'`)[0].surg).sessions.at(-1).s.gbr.icnt; ok(ic3['gs:UR6'] === '1', '(14) the star count is stored', ic3);
  const L3 = lines(g3); console.log('lines14', J(L3, 600));
  ok(has(L3, 'ستاره', SURG, 2), '(14) starred units (UR6 1 + UL6 capped at its 1 unit) → «GBR ستاره‌دار» ×2 for the surgeon', L3);
  ok(has(L3, 'GBR 1', SURG, 1) && !L3.some(l => l.n === 'GBR 1' && l.p.includes(AS)), '(14) the rest stays «GBR 1»: 1 for the surgeon, nothing left for the assistant', L3);
  const sv3 = h.sql("select price from fin_svc where name='GBR ستاره‌دار'")[0], g1 = h.sql("select price from fin_svc where name='GBR 1'")[0]; ok(sv3 && sv3.price === g1.price, '(14) the service exists with the GBR 1 price', [sv3, g1]);
  /* (15) sinus, alveoloplasty, FGG, impacted teeth: × the units, not 1 per session */
  const n5 = 'بیمار شمارش واحد', g5 = await mk(n5); const q5 = body(g5, n5, true); const X = q5.session.s;
  X.sin = Object.assign({}, X.sin || {}, { sel: [], isel: ['o:راست', 'o:چپ'] }); X.alv = Object.assign({}, X.alv || {}, { sel: ['UR', 'UL', 'LR'], isel: [] });
  X.surg = Object.assign({}, X.surg || {}, { sel: [], isel: ['c:UR3', 'w:LL8'] }); X.gbr = Object.assign({}, X.gbr || {}, { sel: [], isel: [], icnt: {} });
  q5.session.sa = { sin: 'دکتر صادقی' }; q5.session.asst = ''; q5.session.st = { sin: { 'o:چپ': 'دکتر صادقی' } };
  r = await h.call('surgery', 'surgSave', q5); ok(r.ok, '(15) session saved', r);
  const L5 = lines(g5); console.log('lines15', J(L5, 700));
  ok(has(L5, 'سینوس باز', SURG, 1) && has(L5, 'سینوس باز', AS, 1), '(15) two open sinus sides → 2 lines-units, each to its doctor', L5);
  ok(has(L5, 'آلوئولوپلاستی', SURG, 3), '(15) alveoloplasty × 3 quadrants', L5);
  ok(has(L5, 'نهفته', SURG, 2), '(15) impacted teeth × 2', L5);
  { const dd = JSON.parse(h.sql(`select data from plans where id='${g5}'`)[0].data), num = v => Number(String(v || '').replace(/[^0-9]/g, '')) || 0, PS = dd.s || {};
    const pr = {}; for (const v of h.sql(`select lines from fin_inv where plan='${g5}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) pr[l.name] = Number(l.price);
    console.log('price15', J({ inv: pr, plan: { alv: PS.alv && PS.alv.price, sin: PS.sin && PS.sin.ip, ext: PS.ext && PS.ext.price } }, 600));
    if (num(PS.alv && PS.alv.price)) ok(pr['آلوئولوپلاستی'] === num(PS.alv.price), '(15) alveoloplasty at the plan tariff', pr);
    if (num(PS.ext && PS.ext.price)) ok(pr['EXT IMPLANT'] === num(PS.ext.price), '(15) extraction at the plan tariff', pr); }
  /* (13) «مغایرت» measures the surgery part only until the prosthesis visits start */
  const mk13 = async (n2, short) => { const m = await h.add(n2); await h.plan(m, n2); await h.confirm(m, n2, 'book');
    const pt = JSON.parse(h.sql(`select data from plans where id='${m}'`)[0].data).parts, T = Number(h.sql(`select total from plans where id='${m}'`)[0].total), S = Math.round(Number(pt.S) * T / (Number(pt.S) + Number(pt.P)));
    await h.must('consultant', 'payAdd', { id: m, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: S - 2000000 - short, by: 'م', note: '' }, sendId: uuid() });
    await h.must('staff', 'payAdd', { id: m, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 2000000, by: 'م', note: 'چک (مغایرت)' }, sendId: uuid() }); return { m, T, S, pt } };
  const A13 = await mk13('بیمار مغایرت پروتز', 0), B13 = await mk13('بیمار کسری جراحی', 1000000);
  ok(Number(A13.pt.P) > 0, 'the plan has a prosthesis part', A13.pt);
  const M12 = async id => ((await h.must('staff', 'queue', { ver: '', qh: '' })).m12 || {})[id];
  ok(!(await M12(A13.m)), '(13) surgery part paid in full: no «مغایرت» for the prosthesis part', await M12(A13.m));
  ok((await M12(B13.m)) === 1000000, '(13) a real shortfall in the surgery part still shows', await M12(B13.m));
  h.sql(`update plans set pros='${JSON.stringify({ stage: 'impr', sess: [{ day: h.today(), ty: 'impr' }], log: [{ k: 'impr', at: new Date().toISOString() }] })}' where id='${A13.m}'`);
  await h.must('consultant', 'payAdd', { id: B13.m, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 1000000, by: 'م', note: '' }, sendId: uuid() });
  ok(!(await M12(B13.m)), '(13) the shortfall paid: no «مغایرت»', await M12(B13.m));
  ok((await M12(A13.m)) === A13.T - A13.S, '(13) after the prosthesis visits start: the whole balance', [await M12(A13.m), A13.T - A13.S]);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 600)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
