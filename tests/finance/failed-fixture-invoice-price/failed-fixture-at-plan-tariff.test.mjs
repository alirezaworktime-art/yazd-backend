// failed-fixture-at-plan-tariff.test.mjs (the page's own count + server): the automatic invoice of a surgery day prices an All on X fixture that failed in the session
// («فیل اولیه»: a second one placed, or none) at the plan's tariff of its brand group, the amount the patient's file is charged for that base, like the row of a new one:
// the invoice and the surgery part of the cost are the same amount. The services list holds another price here, so a row priced from the list shows. The failed row still
// carries no doctor share. Run: WORKER=<bundle> node failed-fixture-at-plan-tariff.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 900))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, IT = 21000000, B = ['UR5', 'UR3', 'UL3', 'UL5'], good = { g: 'it', b: 'BEGO' };
const plan = d => { d.brand = 'it'; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: '500000' }; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.aox.sel = ['0:4']; d.s.imp.bp = Object.assign({}, d.s.imp.bp, { it: String(IT) }); if (d.s.imp.ip) delete d.s.imp.ip.hlc };
try {
  await h.call('accountant', 'finSync', {}); ok(!w.page.errors.length, 'the page\'s scripts load', w.page.errors);
  h.sql(`insert or replace into fin_fee (svc, payee, amount) select s.id, p.id, 1000000 from fin_svc s, fin_payee p where p.kind<>'clinic' and s.name like 'هزینه جراحی%'`);
  for (const [tag, m] of [['a second fixture placed', { rs: 'fail', rep: 1, f2: { b: 'BEGO', sys: '', d: '4', l: '12' } }], ['none placed again', { rs: 'fail', rep: 0 }]]) {
    const id = await w.file('بیمار فک کامل ' + tag.length, plan), a = await w.record(id, { aox: B, imp: Object.fromEntries(B.map(k => [k, k === 'UR5' ? { ...good, ...m } : good])) }, true, { change: s => { s.s.imp.sel = []; Object.assign(s.s.aox, { sel: ['0:4', ...B], isel: [] }) } }), g = w.row(id).sg;
    const L = w.lines(id).filter(l => /دندان U[RL]\d/.test(String(l.why || ''))), f = L.find(l => /دندان UR5/.test(l.why)), n = L.find(l => /دندان UL5/.test(l.why)), list = n && Number(h.sql(`select price from fin_svc where id='${n.svc}'`)[0].price);
    ok(a.r.ok && g.sessions[0].fxp === 1 && L.length === 4 && f && /فيل اوليه/.test(f.why), tag + ': four fixture rows, one of them the failed fixture', { r: a.r, L });
    ok(n && Number(n.amt) === IT && list !== IT, tag + ': a new base is at the plan tariff, which is not the price of the services list', { amt: n && n.amt, list });
    ok(f && Number(f.amt) === IT, tag + ': the failed one is at the plan tariff too, as the patient is charged', { amt: f && f.amt });
    ok(w.net(id) === g.actual - g.prs, tag + ': the invoice and the surgery part of the cost are the same amount', { net: w.net(id), cost: g.actual - g.prs, L: w.lines(id).map(l => [l.name, l.qty, l.amt]) });
    ok(f && !(Number(f.fee) > 0) && n && Number(n.fee) > 0, tag + ': a doctor share on the new base, none on the failed one', { f: f && f.fee, n: n && n.fee }); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
