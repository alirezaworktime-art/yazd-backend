// gbr-totals-per-doctor.test.mjs (server): td2 #1/#12 — surgery-day GBR and GBR* as session totals split per doctor (ses.s.gbr.gt): the stored session is made consistent
// (no teeth, cnt = n + s), the automatic invoice books «GBR 1» and «GBR ستاره‌دار» per doctor at the plan tariff, each doctor's share (fin_fee) follows,
// «گزارش پزشکان» and «کار دستیاران» show the units per doctor, two same-day sessions with totals warn, the manager's correction (surgFix) rebooks;
// an old-shape session (teeth + gn:/gs:) bills exactly as before; a paper file's «جراحی GBR*» (gbr4) reaches accounting as «GBR ستاره‌دار». Run: WORKER=<bundle> node gbr-totals-per-doctor.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x, 900))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, finish) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = !!finish; if (!finish) { q.session.last = 0; q.last = 0 } return q };
const P = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const SV = () => Object.fromEntries(h.sql('select id, name from fin_svc').map(r => [r.id, r.name]));
const lines = id => { const pn = P(), sv = SV(); const L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) L.push({ n: sv[l.svc] || l.name || '', q: Number(l.qty), p: pn[l.payee] || '', pid: l.payee, svc: l.svc, price: Number(l.price), fee: Number(l.fee) || 0 }); return L };
const sum = (L, n, p) => L.filter(l => l.n === n && l.p.includes(p)).reduce((a, l) => a + l.q, 0);
const SG = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}');
const SUR = 'علوی', AS = 'صادقی';
try {
  /* ---- 1) GBR 3 (surgeon 2, assistant 1) and GBR* 2 (assistant 1, the rest — 1 — to the surgeon) */
  const n1 = 'بیمار جی بی ار کل', id = await mk(n1), q = body(id, n1, true), by = q.session.by;
  const tar = Number(String(JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data).s.gbr.price || '').replace(/[^0-9]/g, ''));
  q.session.s.gbr = Object.assign({}, q.session.s.gbr || {}, { sel: ['UR6'], isel: [], jc: { U: '2', L: '' }, cnt: '9', icnt: { 'gn:UR6': '2', 'gs:UR6': '1' },
    gt: { n: '۳', s: 2, by: { [by]: 2, 'دکتر صادقی': 1 }, sby: { 'دکتر صادقی': 1 } } });
  q.session.sa = { gbr: 'دکتر صادقی' }; q.session.asst = ''; q.session.st = { gbr: { UR6: 'دکتر صادقی' } };
  let r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'session with GBR / GBR* totals saved', r);
  const ss = SG(id).sessions.at(-1), g = ss.s.gbr;
  ok(J(g.gt) === J({ n: 3, s: 2, by: { [by]: 2, 'دکتر صادقی': 1 }, sby: { 'دکتر صادقی': 1 } }), 'stored totals are clean numbers (Persian digits → 3)', g.gt);
  ok(J(g.sel) === '[]' && g.cnt === '5' && !g.jc.U && !g.icnt['gn:UR6'] && !g.icnt['gs:UR6'] && !(ss.st && ss.st.gbr), 'the section is consistent: no teeth / jaw counts / per-tooth counts, cnt = 5, no per-tooth doctors', { g, st: ss.st });
  const L = lines(id); console.log('lines', J(L.filter(l => /GBR/.test(l.n)), 900));
  ok(sum(L, 'GBR 1', SUR) === 2 && sum(L, 'GBR 1', AS) === 1, 'invoice: «GBR 1» 2 for the surgeon, 1 for the assistant', L);
  ok(sum(L, 'GBR ستاره‌دار', AS) === 1 && sum(L, 'GBR ستاره‌دار', SUR) === 1, 'invoice: «GBR ستاره‌دار» 1 for the assistant, the rest (1) for the surgeon', L);
  ok(L.filter(l => /GBR/.test(l.n)).every(l => l.price === tar), 'every GBR line at the plan GBR tariff (' + tar + ')', L.filter(l => /GBR/.test(l.n)));
  /* doctor share: fin_fee of (service, doctor) × qty */
  const fee = (svc, pid) => Number((h.sql(`select amount from fin_fee where svc='${svc}' and payee='${pid}'`)[0] || {}).amount) || 0;
  const G = L.filter(l => /GBR/.test(l.n)); ok(G.length >= 4 && G.every(l => l.fee === fee(l.svc, l.pid) * l.q), 'each GBR line carries its doctor\'s share (fin_fee × qty)', G.map(l => [l.n, l.p, l.q, l.fee, fee(l.svc, l.pid)]));
  /* reports: «گزارش پزشکان» rows and «کار دستیاران» units */
  const day = h.today(); const dr = await h.must('manager', 'm1Rep', { op: 'drRep', from: day, to: day }), R = (dr.rows || []).filter(x => x.pat === n1 && /GBR/.test(x.svc));
  const rq = (svc, p) => R.filter(x => x.svc === svc && String(x.doc).includes(p)).reduce((a, x) => a + x.qty, 0);
  ok(rq('GBR 1', SUR) === 2 && rq('GBR 1', AS) === 1 && rq('GBR ستاره‌دار', SUR) === 1 && rq('GBR ستاره‌دار', AS) === 1, '«گزارش پزشکان»: GBR and GBR ستاره‌دار rows per doctor', R);
  const mr = await h.must('manager', 'mgrReport', { kind: 'asst', from: day, to: day }), ar = (mr.rows || []).filter(x => x.sec === 'gbr');
  const an = p => ar.filter(x => String(x.by).includes(p)).reduce((a, x) => a + x.n, 0);
  ok(an(SUR) >= 3 && an(AS) >= 2, '«کار دستیاران»: GBR + GBR* units per doctor (surgeon 3, assistant 2)', ar);
  /* ---- 2) the manager corrects the session (surgFix): GBR 4 all to the assistant, GBR* 0 — the invoice follows */
  const fx = JSON.parse(JSON.stringify(ss)); fx.s.gbr.gt = { n: 4, s: 0, by: { 'دکتر صادقی': 4 }, sby: {} };
  r = await h.call('manager', 'surgFix', { id, n: ss.n || SG(id).sessions.length, session: fx, actual: SG(id).actual + tar, sendId: uuid() }); ok(r.ok, 'surgFix saved', r);
  const g2 = SG(id).sessions.at(-1).s.gbr; ok(g2.cnt === '4' && g2.gt.n === 4 && g2.gt.s === 0, 'corrected section: cnt 4', g2);
  const L2 = lines(id); ok(sum(L2, 'GBR 1', AS) === 4 && sum(L2, 'GBR 1', SUR) === 0 && sum(L2, 'GBR ستاره‌دار', SUR) + sum(L2, 'GBR ستاره‌دار', AS) === 0, 'after the correction: «GBR 1» 4 for the assistant, no starred line', L2.filter(l => /GBR/.test(l.n)));
  /* ---- 3) an old-shape session (teeth + gn / gs) bills exactly as before */
  const n3 = 'بیمار جی بی ار قدیمی', g3 = await mk(n3), q3 = body(g3, n3, true);
  q3.session.s.gbr = Object.assign({}, q3.session.s.gbr || {}, { sel: ['UR6', 'UL6'], icnt: { 'gn:UR6': '2', 'gs:UR6': '1', 'gs:UL6': '5' }, isel: [], jc: {} });
  q3.session.sa = { gbr: 'دکتر صادقی' }; q3.session.asst = ''; q3.session.st = { gbr: { UL6: 'دکتر صادقی' } };
  r = await h.call('surgery', 'surgSave', q3); ok(r.ok, 'old-shape session saved', r);
  const o3 = SG(g3).sessions.at(-1); ok(J(o3.s.gbr.sel) === '["UR6","UL6"]' && o3.s.gbr.icnt['gn:UR6'] === '2' && !o3.s.gbr.gt && o3.st.gbr.UL6, 'old shape kept as sent', o3.s.gbr);
  const L3 = lines(g3); ok(sum(L3, 'GBR ستاره‌دار', SUR) === 2 && sum(L3, 'GBR 1', SUR) === 1 && sum(L3, 'GBR 1', AS) === 0, 'old shape: «GBR ستاره‌دار» ×2 to the surgeon, «GBR 1» ×1 (as td1)', L3.filter(l => /GBR/.test(l.n)));
  /* ---- 4) two sessions of the same day with GBR totals: both billed, a warning */
  const n4 = 'بیمار دو جلسه', g4 = await mk(n4);
  const qa = body(g4, n4, false); qa.session.s.gbr = Object.assign({}, qa.session.s.gbr || {}, { sel: [], isel: [], jc: {}, icnt: {}, gt: { n: 1, s: 0, by: {}, sby: {} } }); qa.session.imp = {}; qa.session.s.imp = Object.assign({}, qa.session.s.imp || {}, { sel: [] });
  r = await h.call('surgery', 'surgSave', qa); ok(r.ok, 'first session (GBR 1) saved', r);
  { const sg = SG(g4), s1 = sg.sessions.at(-1), s2 = JSON.parse(JSON.stringify(s1)); s2.n = (s1.n || 1) + 1; s2.sid = uuid(); s2.at = new Date(Date.parse(s1.at) + 60000).toISOString(); s2.s.gbr.gt = { n: 2, s: 1, by: {}, sby: {} }; s2.s.gbr.cnt = '3';
    sg.sessions.push(s2); h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}' where id='${g4}'`); } /* a second session of the same day (GBR 2 + GBR* 1) */
  const fs4 = await h.must('accountant', 'finSuggest', { id: g4, day }), L4 = (fs4.lines || []).map(l => ({ n: l.name, q: l.qty, p: P()[l.payee] || '' }));
  ok(sum(L4, 'GBR 1', SUR) === 3 && sum(L4, 'GBR ستاره‌دار', SUR) === 1, 'both sessions billed: GBR 3 and GBR* 1, all the surgeon\'s (no split given)', L4.filter(l => /GBR/.test(l.n)));
  ok((fs4.a2dup || []).some(w => /GBR/.test(w) && /تعداد کل/.test(w)), 'a lasting warning names the two same-day GBR totals', fs4.a2dup);
  /* ---- 5) paper file: «جراحی GBR*» (gbr4) → «GBR ستاره‌دار» with the doctor's share */
  const D1 = new Date(Date.now() + (h.off() - 3) * 864e5).toISOString().slice(0, 10);
  const pl = { id: 'l' + uuid().slice(0, 8), k: 'gbr4', day: D1, doc: 'د. اکبر پور', teeth: [], n: 2, price: 10500000, ds: {} };
  r = await h.call('staff', 'fxArc', { id: '', by: 'م', ackDup: 1, ackFile: 1, arc: { v6: 1, name: 'بیمار کاغذی ستاره', phone: '', nid: '', age: '40', city: 'یزد', doc: 'د. اکبر پور', pfile: '', pays: [], disc: {}, settled: false, rem: '', open: false, lines: [pl] } });
  ok(r.ok, 'paper file with «جراحی GBR*» saved', r);
  const d5 = await h.must('manager', 'm1Rep', { op: 'drRep', from: D1, to: D1 }), x5 = (d5.rows || []).filter(x => x.pat === 'بیمار کاغذی ستاره');
  const svS = (h.sql("select id from fin_svc where name='GBR ستاره‌دار'")[0] || {}).id, pA = (h.sql("select id from fin_payee where name='د. اکبر پور'")[0] || {}).id;
  ok(x5.length === 1 && x5[0].svc === 'GBR ستاره‌دار' && x5[0].qty === 2 && x5[0].doc === 'د. اکبر پور', '«گزارش پزشکان»: the paper GBR* line is «GBR ستاره‌دار» × 2 for its doctor (was dropped)', { x5, skip: d5.skip });
  ok(x5[0] && x5[0].fee === fee(svS, pA) * 2 && x5[0].fee > 0, 'its doctor share = the fee table × 2', [x5[0] && x5[0].fee, fee(svS, pA)]);
  const mp = await h.must('manager', 'm1Rep', { op: 'drMap' }); ok((mp.keys || []).includes('gbr4') && mp.map.gbr4 === 'GBR ستاره‌دار', 'the mapping table lists gbr4 → «GBR ستاره‌دار»', mp.map);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
