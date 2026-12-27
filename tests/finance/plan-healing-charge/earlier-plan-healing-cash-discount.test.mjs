// earlier-plan-healing-cash-discount.test.mjs (server): a «فقط پایه» plan agreed before the healing mark (no imp.ip.hlc), 100% cash. On such a plan the
// cash discount covers the healing too (only marked plans leave it out), and the page counts the surgery day that way. The «تخفیف نقدی» row of the
// day's automatic invoice must be the same amount, so that the invoice adds up to the surgery cost in the patient's file.
// The session amounts are the page's: 2 implants 29,000,000 + 2 healings 2,000,000, the discount of 31,000,000.
// That is for surgery recorded since the general discount is counted by plan part (the session's own mark, gdp); the invoice of a session recorded
// before (no mark) keeps the earlier count: the cash discount of the implants only. The sessions here do not decide their healing themselves (no ses.hlm: recorded before
// version 2.7.0); the healing of those that do is never discounted: surgery-day-healing-cash-discount.test.mjs. Run: WORKER=<bundle> node earlier-plan-healing-cash-discount.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
const h = await start(), OLD = REC.queueAdd[0].req.id;
let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`) };
const live = id => h.sql(`select * from fin_inv where plan='${id}' and st='ok' order by day, no`).map(v => ({ total: Number(v.total), discC: Number(v.discC), net: Number(v.net), cd: JSON.parse(v.cd || 'null'), lines: JSON.parse(v.lines || '[]').map(l => [l.name, l.qty, l.amt]) }));
try {
  /* [percent, the plan total, the day's amount after the discount, the mark of a session recorded now]: 2% is 580,000 of the plan and 620,000 of the day; 5% is rounded to the million on a plan agreed earlier */
  for (const [pct, total, actual, now] of [[2, 28420000, 30380000, 1], [5, 28000000, 29000000, 1], [2, 28420000, 30380000, 0], [5, 28000000, 29000000, 0]]) { const nm = 'بیمار هیلینگ طرح قبلی ' + pct + (now ? '' : ' جلسه‌ی قبلی'), id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm);
    setData(id, d => { d.h.iOnly = 1; d.pay.unc = ''; d.s.crw.sel = []; d.s.crw.price = ''; d.s.ext.sel = []; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); delete d.s.imp.ip.hlc; delete d.pay.exact;
      Object.assign(d.pay, { cs: '100', cp: '100', opt: '2', disc: String(pct), mode: 'cash' }); d.parts = { S: total, P: 0 }; d.ctot = total }); h.sql(`update plans set total=${total} where id='${id}'`);
    const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
    await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: total, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
    const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action; const S = q.session; S.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid();
    S.fu = []; S.st = {}; S.ucv = 1; S.rh = 0; S.s.ext.sel = []; S.s.crw.sel = []; for (const k of ['UR6', 'LR6']) S.imp[k] = Object.assign({}, S.imp[k], { ht: 'heal', rs: 'new' }); S.hlk = ['UR6', 'LR6']; S.hl = 2; if (now) S.gdp = 1;
    Object.assign(q, { planned: total, actual, prs: 0, cq: pct, hp: 1000000, pm: 1, exact: 1 });
    const r = await h.call('surgery', 'surgSave', q), sg = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}'), V = live(id);
    ok(r.ok && sg.actual === actual, pct + '%: surgery day recorded with two healings, cost ' + actual, { r, actual: sg.actual });
    const sum = k => V.reduce((a, v) => a + (k === 'cd' ? (v.cd && v.cd.a) || 0 : v[k]), 0);
    ok(V.length === 1 && sum('total') === 31000000, pct + '%: the invoice holds the implants and the healings, 31,000,000', V);
    if (now) { ok(sum('cd') === 31000000 - actual, pct + '%: «تخفیف نقدی» of the invoice = the discount in the file (' + (31000000 - actual) + ')', V.map(v => v.cd));
      ok(sum('net') === actual, pct + '%: the invoice adds up to the surgery cost of the file', { net: sum('net'), actual }); }
    else ok(sum('cd') === 31000000 - 2000000 - total, pct + '%, session recorded before: «تخفیف نقدی» of the invoice stays the discount of the implants (' + (29000000 - total) + ')', V.map(v => v.cd)); }
} catch (e) { ok(false, 'ERR ' + String(e && e.stack || e).slice(0, 600)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
