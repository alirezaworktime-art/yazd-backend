// extraction-hard-tissue.test.mjs (server): td2 #2 extraction → «نسج سخت 1» at the plan tariff → doctor share → «گزارش پزشکان» / assistants report; #4 nobody named → the default surgeon; #5 pontic of a surgery day: the clinic's only, also when the share table has a share; #6 «سایر خدمات» → invoice line + share + patient balance before / after the finish (once), healing price from settings. Run: WORKER=<bundle> node extraction-hard-tissue.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const mk = async (name, f) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); if (f) setData(id, f); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(h.sql(`select total from plans where id='${id}'`)[0].total), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, finish) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = !!finish; if (!finish) { q.session.last = 0; q.last = 0 }
  const T = Number(h.sql(`select total from plans where id='${id}'`)[0].total); q.planned = T; q.actual = T; return q };
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const lines = id => { const pn = PN(); const L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) L.push({ n: l.name || '', q: Number(l.qty), price: Number(l.price), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '', why: l.why || '' }); return L };
const bal = async id => (await h.must('consultant', 'get', { id })).bal || {};
const fee = (svc, who) => { const r = h.sql(`select f.amount a from fin_fee f join fin_payee p on p.id=f.payee where f.svc='${svc}' and p.name like '%${who}%'`)[0]; return r ? Number(r.a) : 0 };
try {
  ok(JSON.parse((h.sql(`select v from kv where k='td2fee'`)[0] || {}).v || '{}').st === 'fresh', '#13 a new database is seeded in toman and only marked (never divided)');
  ok(Number(SV('GBR 1').price) === 1050000 && fee(SV('GBR 1').id, 'علوی') === 1050000, '#13 the seeds are toman (GBR 1 1,050,000)', SV('GBR 1'));
  /* #2 + #4: three extracted teeth, no pen mark, no surgeon on the session → «نسج سخت 1» × 3 at the plan tariff for the default surgeon */
  const n1 = 'بیمار نسج سخت', id1 = await mk(n1, d => { d.s.ext = Object.assign({}, d.s.ext, { sel: ['LL7', 'LR7', 'UR8'], price: '700,000' }); });
  const H1 = SV('نسج سخت 1'); h.sql(`insert or replace into fin_fee (svc,payee,amount) select '${H1.id}', id, 300000 from fin_payee where name like '%علوی%'`);
  const q1 = body(id1, n1, true); q1.session.by = ''; q1.session.asst = ''; q1.session.sa = {}; q1.session.st = {}; q1.session.s.ext.sel = ['LL7', 'LR7', 'UR8'];
  let r = await h.call('surgery', 'surgSave', q1); ok(r.ok, 'surgery with 3 extractions saved (no surgeon / assistant named)', r);
  let L = lines(id1); console.log('lines1', J(L.map(l => [l.n, l.q, l.price, l.fee, l.p]), 900));
  const X = L.filter(l => l.n === 'نسج سخت 1');
  ok(X.length && X.reduce((a, l) => a + l.q, 0) === 3 && X.every(l => l.price === 700000), '#2 extractions are «نسج سخت 1» × 3 at the plan tariff 700,000', X);
  ok(!L.some(l => l.n === 'EXT IMPLANT'), '#2 no «EXT IMPLANT» line', L);
  ok(X.every(l => /علوی/.test(l.p)) && X.reduce((a, l) => a + l.fee, 0) === 900000, '#4 nobody named → the default surgeon; #2 his share from the «نسج سخت 1» fee (3 × 300,000)', X);
  const from = h.today(), dr = await h.must('manager', 'm1Rep', { op: 'drRep', from, to: from });
  const DR = (dr.rows || []).filter(x => x.plan === id1 && x.svc === 'نسج سخت 1'); ok(DR.length && DR.reduce((a, x) => a + x.fee, 0) === 900000 && DR.every(x => /علوی/.test(x.doc)), '#2 «گزارش پزشکان»: the same share under «نسج سخت 1»', DR);
  const ar = await h.must('manager', 'mgrReport', { kind: 'asst', from, to: from }); const AR = (ar.rows || []).filter(x => x.sec === 'ext');
  ok(AR.some(x => /علوی/.test(x.by) && x.n >= 3), '#4 assistants report: the unnamed extractions are the default surgeon\'s', AR);
  /* a day already billed as «EXT IMPLANT» keeps its recorded work */
  const ss = JSON.parse(h.sql(`select surg from plans where id='${id1}'`)[0].surg);
  { const E = SV('EXT IMPLANT'); const v = h.sql(`select id, lines from fin_inv where plan='${id1}' and st='ok' and by='خودکار'`)[0]; const Lx = JSON.parse(v.lines); Lx.forEach(l => { if (l.name === 'نسج سخت 1') { l.name = 'EXT IMPLANT'; l.svc = E.id; l.wkc = 'EXTIMPLANT'; } });
    h.sql(`update fin_inv set lines='${JSON.stringify(Lx).replace(/'/g, "''")}' where id='${v.id}'`); h.sql(`update wk_unit set svc='${E.id}', wkc='EXTIMPLANT' where plan='${id1}' and wkc='${'نسج سخت 1'.replace(/\s/g, '')}'`);
    const s2 = await h.must('accountant', 'finSuggest', { id: id1, day: h.today() }); const n2 = (s2.lines || []).filter(l => /^EXT IMPLANT|^نسج سخت 1/.test(l.name)).map(l => l.name);
    ok(n2.length && n2.every(n => n === 'EXT IMPLANT'), '#2 a day recorded as «EXT IMPLANT» keeps that work (no second bill)', n2); }
  void ss;
  /* #6 «سایر خدمات» with a count and a doctor: an invoice line, the doctor's share, the patient owes it before the finish, once after */
  const n2 = 'بیمار سایر خدمات', id2 = await mk(n2); const M = SV('متفرقه'); h.sql(`insert or replace into fin_fee (svc,payee,amount) select '${M.id}', id, 100000 from fin_payee where name like '%صادقی%'`);
  const b0 = await bal(id2);
  const q2 = body(id2, n2, false); q2.session.s.ext.sel = []; q2.session.st = {}; q2.session.oth = [{ t: 'خدمت آزمایشی ویژه', amt: '3,000,000' }]; q2.session.othx = [{ teeth: ['UR1', 'UR2', 'UR3'], n: 3, doc: 'دکتر صادقی' }]; q2.actual = q2.planned + 3000000;
  r = await h.call('surgery', 'surgSave', q2); ok(r.ok, '#6 session with «سایر خدمات» saved (surgery not finished)', r);
  L = lines(id2); const O = L.filter(l => /سایر خدمات/.test(l.why)); console.log('oth', J(O, 600));
  ok(O.length === 1 && O[0].n === 'متفرقه' && O[0].q === 3 && O[0].price === 1000000 && O[0].amt === 3000000 && /صادقی/.test(O[0].p), '#6 invoice line «متفرقه» × 3 at 1,000,000 for the doctor of the row', O);
  ok(O.length === 1 && O[0].fee === 300000, '#6 the doctor\'s share (3 × 100,000)', O);
  const b1 = await bal(id2); ok(b1.total === b0.total + 3000000 && !b1.xtra, '#6 the patient owes the 3,000,000 before the surgery is finished (once, not again as an outside service)', { b0, b1 });
  { const t = await h.call('staff', 'toSurgery', { id: id2 }); if (!t.ok) await h.must('consultant', 'toSurgery', { id: id2, ok: 1, force: 1 }); }
  const q3 = body(id2, n2, true); q3.session.s.ext.sel = []; q3.session.st = {}; q3.planned = Number(h.sql(`select total from plans where id='${id2}'`)[0].total); q3.actual = q3.planned + 3000000; q3.dupOk = 1; q3.session.imp = {}; q3.session.s.imp.sel = [];
  r = await h.call('surgery', 'surgSave', q3); ok(r.ok, '#6 the surgery is finished', r);
  const b2 = await bal(id2), sg2 = JSON.parse(h.sql(`select surg from plans where id='${id2}'`)[0].surg); ok(sg2.diff === 3000000 && b2.total === b1.total, '#6 after the finish the difference holds it: the total is the same (no double count)', { diff: sg2.diff, b1: b1.total, b2: b2.total });
  /* #5 pontic of a surgery day (owner, 2026-12-26): clinic income without a doctor and without a share, also after the manager sets one */
  const n3 = 'بیمار پونتیک', id3 = await mk(n3); const PO = SV('پوینتیک'); ok(PO.rule !== 'clinic' && !h.sql(`select 1 from fin_fee where svc='${PO.id}'`).length, '#5 pontic: no seeded doctor share', PO);
  const q4 = body(id3, n3, true); q4.session.s.ext.sel = []; q4.session.st = {}; q4.session.s.pon = Object.assign({}, q4.session.s.pon, { sel: ['UR4', 'UR5'] });
  r = await h.call('surgery', 'surgSave', q4); ok(r.ok, '#5 session with 2 pontics saved', r);
  let P4 = lines(id3).filter(l => l.n === 'پوینتیک'); ok(P4.length && P4.reduce((a, l) => a + l.q, 0) === 2 && P4.every(l => l.fee === 0), '#5 pontic lines: clinic income, doctor share 0', P4);
  const alv = h.sql("select id from fin_payee where name like '%علوی%'")[0].id;
  await h.must('manager', 'm43Save', { rows: [{ svc: PO.id, payee: alv, mode: 'a', val: '400000' }] });
  ok(fee(PO.id, 'علوی') === 400000, '#5 the share table gives دکتر علوی‌کیا his pontic share', fee(PO.id, 'علوی'));
  for (let after = '', i = 0; i < 20; i++) { const a = await h.must('manager', 'm43Apply', { from: h.today(), after }); if (!a.next) break; after = a.next; }
  P4 = lines(id3).filter(l => l.n === 'پوینتیک'); ok(P4.reduce((a, l) => a + l.q, 0) === 2 && P4.every(l => l.fee === 0 && l.p === 'کلینیک'), '#5 after «اعمال تعرفه و سهم امروز» it is still the clinic\'s, no share', P4);
  const dr3 = await h.must('manager', 'm1Rep', { op: 'drRep', from, to: from }); const D3 = (dr3.rows || []).filter(x => x.plan === id3 && x.svc === 'پوینتیک');
  ok(D3.length && D3.every(x => x.clinic && !x.doc && x.fee === 0), '#5 «گزارش پزشکان»: the pontic is the clinic\'s, no doctor', D3);
  /* #6 healing: no plan tariff, settings empty → the price of the file is fixed at 0 with its first session: no line, then or later; settings set → the next
     file takes it and the service follows */
  const n4 = 'بیمار هیلینگ تنظیمات', id4 = await mk(n4, d => { d.h.iOnly = 1; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '' }); });
  const q5 = body(id4, n4, true); q5.session.s.ext.sel = []; q5.session.st = {}; q5.session.hl = 2;
  r = await h.call('surgery', 'surgSave', q5); ok(r.ok, '#6 healing session saved', r);
  let HL = (await h.must('accountant', 'finSuggest', { id: id4, day: h.today() })).lines.filter(l => l.name === 'هیلینگ امانی'); ok(!HL.length, '#6 healing without any tariff: not charged, no line', HL);
  const st = JSON.parse((h.sql(`select v from kv where k='settings'`)[0] || {}).v || '{}'); st.prices = st.prices || {}; st.prices.io_heal = { price: '450,000' };
  const sv = await h.call('manager', 'settings', { settings: st }); console.log('save settings', J(sv, 200));
  HL = (await h.must('accountant', 'finSuggest', { id: id4, day: h.today() })).lines.filter(l => l.name === 'هیلینگ امانی'); ok(!HL.length, '#6 a tariff set later does not charge that file', HL);
  const n5 = 'بیمار هیلینگ تعرفه‌دار', id5 = await mk(n5, d => { d.h.iOnly = 1; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '' }); }), q6 = body(id5, n5, true); q6.session.s.ext.sel = []; q6.session.st = {}; q6.session.hl = 2; q6.hp = 450000; /* the page says the price it counted with */
  r = await h.call('surgery', 'surgSave', q6); ok(r.ok, '#6 healing session after the tariff saved', r);
  HL = (await h.must('accountant', 'finSuggest', { id: id5, day: h.today() })).lines.filter(l => l.name === 'هیلینگ امانی');
  ok(HL.length === 1 && Number(HL[0].price) === 450000 && HL[0].qty === 2, '#6 healing: the line takes the settings «هیلینگ · هر واحد»', HL);
  ok(Number(SV('هیلینگ امانی').price) === 450000, '#6 the service «هیلینگ امانی» follows the settings price', SV('هیلینگ امانی'));
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
