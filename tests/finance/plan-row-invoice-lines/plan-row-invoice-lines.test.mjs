// plan-row-invoice-lines.test.mjs (server): the rows of a plan the surgery day charges but the automatic invoice had no line for — ramus block
// graft, subperiosteal implant, temporary crown (single price; PMMA by tooth, Essix and denture by jaw), general anesthesia, the plan's sedation
// and VIP (CGF, membrane) — are billed count × the plan's tariff, so the invoice equals the recorded surgery cost: one line per row on its own
// service (made once when the list lacks it, no doctor share until the manager gives one), each unit to the doctor who did it (nobody marked: the
// surgeon); the plan's sedation is one «سدیشن 1» line at the plan's tariff (not the list price); a temporary crown is surgery income; VIP of a
// re-implanted tooth's quadrant is at half tariff; a row without a tariff has no line; the cash discount of the surgery part counts the temporary
// crowns. A session recorded before (no ses.pl) keeps its lines, also after a correction on the day it was recorded (the surgery login's «ویرایش
// جلسه»): the correction keeps the session as it was recorded — unmarked stays unmarked, marked stays marked. Fails on the code that left those rows
// off the invoice.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 900) => JSON.stringify(x).slice(0, n), M = 1e6;
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const data = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data), surg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}');
const setData = (id, f) => { const d = data(id); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const setSurg = (id, f) => { const g = surg(id); f(g); h.sql(`update plans set surg='${JSON.stringify(g).replace(/'/g, "''")}' where id='${id}'`); };
/* a confirmed plan with its own rows (mut), surgery part S and prosthesis part P, paid and sent to surgery */
const mk = async (name, mut, S, P, unpaid) => { const id = await h.add(name); await h.plan(id, name); setData(id, mut);
  const q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.record.data.s = data(id).s; mut(q.record.data); q.record.total = S + P; q.record.data.parts = { S, P };
  q.record.data.updatedAt = new Date(Date.now() + h.off() * 864e5 + 1000).toISOString(); q.next = 'book'; q.sendId = uuid(); await h.must('consultant', 'queueOpen', { id }); q.record.data._v = h.sql(`select json_extract(data,'$.updatedAt') v from plans where id='${id}'`)[0].v; await h.must('consultant', 'confirm', q);
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  if (unpaid) await h.must('staff', 'q9Allow', { id, reason: 'تأیید مدیریت در آزمون' }); /* nothing paid yet: sent to surgery with the manager's yes */
  else await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: S + P, by: 'م', note: '' }, sendId: uuid() });
  await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, mut, sesMut, S, P) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  q.planned = S + P; q.actual = S + P; q.prs = P; q.pm = 1; mut({ s: q.session.s, pay: {} }); if (sesMut) sesMut(q.session); return q };
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name])), SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const inv = id => h.sql(`select id, by, net, fees, lines from fin_inv where plan='${id}' and st='ok' order by no`).map(v => Object.assign(v, { L: JSON.parse(v.lines || '[]') }));
const net = id => inv(id).reduce((a, v) => a + Number(v.net), 0), lines = id => { const pn = PN(); return inv(id).flatMap(v => v.L).map(l => ({ n: l.name, q: Number(l.qty), price: Number(l.price), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '', cat: l.cat })) };
const of = (id, n) => lines(id).filter(l => l.n === n), BASE = 31 * M, P0 = 21 * M;
/* the plan of the recording: 2 implants + 2 uncovery + an extraction = 31,000,000; add = what the rows of the case add to the surgery cost */
const run = async (tag, mut, sesMut, add) => { const name = 'بیمار ' + tag, m = d => { d.s.ext.price = '1,000,000'; mut(d); }, id = await mk(name, m, BASE + add, P0);
  const r = await h.call('surgery', 'surgSave', body(id, name, mut, sesMut, BASE + add, P0)); ok(r.ok, tag + ': surgery saved', r);
  const g = surg(id); ok(net(id) === BASE + add && g.actual - g.prs === BASE + add, `${tag}: invoice ${net(id)} = recorded surgery cost ${BASE + add}`, lines(id).map(l => [l.n, l.q, l.price])); return id };
const one = (id, n, q, price, tag) => { const L = of(id, n); ok(L.length === 1 && L[0].q === q && L[0].price === price && L[0].amt === q * price, `${tag}: one line «${n}» × ${q} at the plan's tariff ${price}`, lines(id).map(l => [l.n, l.q, l.price])); return L[0] || {}; };
try {
  const B = await run('پایه', () => { }, null, 0), surgeon = lines(B)[0].p, nB = lines(B).length;
  /* ramus: each tooth; a count typed for a jaw counts instead of its teeth */
  { const id = await run('راموس', d => { d.s.ram.sel = ['LL5']; d.s.ram.price = '8,000,000'; }, null, 8 * M), l = one(id, 'پیوند استخوان بلاک راموس', 1, 8 * M, 'ramus');
    ok(l.p === surgeon && l.fee === 0 && l.cat === 's' && lines(id).length === nB + 1, 'ramus: the surgeon\'s line, surgery income, no doctor share until the manager gives the row one', l);
    const sv = SV('پیوند استخوان بلاک راموس'); ok(!!sv && Number(sv.price) === 0 && Number(sv.active) === 1, 'the service row is made once in the list, price 0', sv);
    /* the surgery login corrects this session on the same day (its note only): it keeps its mark and its lines */
    const L0 = lines(id), r = await h.call('surgery', 'surgEdit', Object.assign(body(id, 'بیمار راموس', d => { d.s.ram.sel = ['LL5']; d.s.ram.price = '8,000,000'; }, ses => { ses.note = 'اصلاح یادداشت'; }, BASE + 8 * M, P0), { n: 1 }));
    ok(r.ok && surg(id).sessions[0].pl === 1 && J(lines(id)) === J(L0) && net(id) === BASE + 8 * M, 'ramus: a same-day correction of the note keeps the session\'s mark and the invoice', { r, pl: surg(id).sessions[0].pl, before: L0.map(l => [l.n, l.q, l.price]), after: lines(id).map(l => [l.n, l.q, l.price]) }); }
  { const id = await run('راموس تعداد فک', d => { d.s.ram.sel = []; d.s.ram.jc = { U: '2', L: '' }; d.s.ram.price = '8,000,000'; }, null, 16 * M); one(id, 'پیوند استخوان بلاک راموس', 2, 8 * M, 'ramus by jaw count'); }
  /* a unit marked for another doctor is his line */
  { const other = h.sql(`select name from fin_payee where active=1 and kind='doctor'`).map(x => x.name).find(n => n !== surgeon);
    const id = await run('راموس دو پزشک', d => { d.s.ram.sel = ['LL5', 'LL6']; d.s.ram.price = '8,000,000'; }, ses => { ses.st = Object.assign({}, ses.st, { ram: { LL6: other } }); }, 16 * M), L = of(id, 'پیوند استخوان بلاک راموس');
    ok(!!other && L.length === 2 && L.every(l => l.q === 1 && l.price === 8 * M) && L.some(l => l.p === surgeon) && L.some(l => l.p === other), 'ramus: the tooth marked for another doctor is that doctor\'s line', L); }
  { const id = await run('ساب', d => { d.s.sub.sel = ['LL4']; d.s.sub.price = '30,000,000'; }, null, 30 * M), l = one(id, 'ایمپلنت ساب‌پریوستئال', 1, 30 * M, 'subperiosteal'); ok(l.p === surgeon && l.fee === 0, 'subperiosteal: the surgeon\'s line', l); }
  /* temporary crown: the single price; then PMMA by tooth, Essix and denture by jaw */
  { const id = await run('روکش موقت', d => { d.s.tmp.sel = ['UR6', 'LR6']; d.s.tmp.price = '1,800,000'; }, null, 3.6 * M), l = one(id, 'روکش موقت', 2, 1.8 * M, 'temporary crown'); ok(l.cat === 's', 'temporary crown: surgery income (it is in the surgery part of the plan)', l); }
  { const id = await run('روکش موقت سه نوع', d => { d.s.tmp.sel = ['UR6', 'LR6', '1:بالا', '2:بالا', '2:پایین']; d.s.tmp.price = '1,800,000'; d.s.tmp.ip = { m43d: '1', es: '2,500,000', dn: '3,000,000' }; }, null, 3.6 * M + 2.5 * M + 6 * M);
    one(id, 'روکش موقت', 2, 1.8 * M, 'PMMA'); const e = one(id, 'روکش موقت Essix', 1, 2.5 * M, 'Essix'), dn = one(id, 'روکش موقت دنچر', 2, 3 * M, 'denture'); ok(e.cat === 's' && dn.cat === 's', 'Essix and denture of the surgery day: surgery income too', [e, dn]); }
  /* the 5% cash discount of the surgery part, given after the surgery: the temporary crowns are inside what it is counted on, and the invoice
     carries the same discount (total = the surgery cost, net = total − the discount the patient got) */
  { const tag = 'روکش موقت و تخفیف نقدی', name = 'بیمار ' + tag, S = BASE + 6.1 * M, mut = d => { d.s.ext.price = '1,000,000'; d.s.tmp.sel = ['UR6', 'LR6', '1:بالا']; d.s.tmp.price = '1,800,000'; d.s.tmp.ip = { m43d: '1', es: '2,500,000', dn: '3,000,000' }; }, id = await mk(name, mut, S, P0, true);
    let r = await h.call('surgery', 'surgSave', body(id, name, mut, null, S, P0)); ok(r.ok && net(id) === S, tag + ': surgery saved, invoice = the surgery cost ' + S, [r, net(id)]);
    r = await h.call('staff', 'm52SurgDisc', { id, op: 'on', by: 'منشی' }); await h.must('accountant', 'finSync', {});
    const v = h.sql(`select total, net, discC, cd from fin_inv where plan='${id}' and st='ok'`)[0] || {}, d = (surg(id).m52d || {}).amt, cd = JSON.parse(v.cd || '{}');
    ok(r.ok && d > 0 && Math.abs(d - S * 0.05) <= 500000 && cd.b === S, tag + ': the discount is 5% of the surgery cost with the temporary crowns (' + S + ')', { r, discount: d, base: cd.b });
    ok(Number(v.total) === S && Number(v.discC) === d && Number(v.net) === S - d, tag + ': the invoice carries the same discount: total ' + S + ', net = total − discount', v); }
  /* anesthesia: the chosen kind's own tariff */
  { const an = d => { d.s.anes.ip = { ga: '12,000,000', sd: '6,000,000' }; };
    const g = await run('بیهوشی عمومی', d => { d.s.anes.isel = ['ga:on']; an(d); }, null, 12 * M); one(g, 'بیهوشی عمومی', 1, 12 * M, 'general anesthesia');
    const s = await run('سدیشن طرح', d => { d.s.anes.isel = ['sd:on']; an(d); }, null, 6 * M), l = one(s, 'سدیشن 1', 1, 6 * M, 'plan sedation');
    ok(lines(s).filter(x => /^سدیشن/.test(x.n)).length === 1 && l.p === surgeon, 'plan sedation: the only sedation line, at the plan\'s tariff (not the list price)', lines(s).filter(x => /^سدیشن/.test(x.n)));
    const o = await run('بیهوشی قیمت واحد', d => { d.s.anes.isel = []; d.s.anes.text = '۲ ساعت'; d.s.anes.price = '5,000,000'; }, null, 5 * M); one(o, 'زمان بیهوشی', 1, 5 * M, 'anesthesia of a single-price plan'); }
  /* VIP: each quadrant × its count */
  { const id = await run('VIP', d => { d.s.vip.isel = ['cgf:UR', 'cgf:LL', 'mem:UR']; d.s.vip.icnt = { 'cgf:UR': '2' }; d.s.vip.ip = { cgf: '3,000,000', mem: '4,000,000' }; }, null, 13 * M); one(id, 'CGF', 3, 3 * M, 'CGF'); one(id, 'ممبران و تگ', 1, 4 * M, 'membrane'); }
  /* a row ticked without a tariff in the plan: the patient is charged nothing, no line */
  { const id = await run('بدون تعرفه', d => { d.s.ram.sel = ['LL5']; d.s.ram.price = ''; d.s.vip.isel = ['cgf:UR']; d.s.vip.ip = {}; }, null, 0); ok(lines(id).length === nB, 'a row without a plan tariff: no line', lines(id).map(l => [l.n, l.q, l.price])); }
  /* re-implant: the VIP of that tooth's quadrant at half tariff, the other quadrant full */
  { const tag = 'VIP کاشت مجدد', name = 'بیمار ' + tag, mut = d => { d.s.ext.price = '1,000,000'; d.s.vip.isel = ['cgf:UR', 'cgf:LL', 'mem:UR']; d.s.vip.icnt = { 'cgf:UR': '2' }; d.s.vip.ip = { cgf: '3,000,000', mem: '4,000,000' }; }, id = await mk(name, mut, BASE + 13 * M, P0);
    const q = body(id, name, mut, ses => { ses.imp.UR6 = Object.assign({}, ses.imp.UR6, { rs: 'redo', ri: 1, rp: 0 }); ses.rh = 3; }, BASE + 13 * M, P0), r = await h.call('surgery', 'surgSave', { ...q, cnt: 2 }); ok(r.ok, tag + ': surgery saved', r);
    const L = lines(id).filter(l => /CGF|ممبران/.test(l.n)).map(l => [l.n, l.q, l.price]).sort();
    ok(J(L) === J([['CGF', 1, 3 * M], ['CGF · کاشت مجدد', 2, 1.5 * M], ['ممبران و تگ · کاشت مجدد', 1, 2 * M]].sort()), tag + ': the quadrant of the re-implanted tooth at half tariff, the other quadrant full', L); }
  /* a session recorded before the rule keeps the lines it was billed with */
  { const tag = 'جلسه‌ی قدیمی', name = 'بیمار ' + tag, mut = d => { d.s.ext.price = '1,000,000'; d.s.ram.sel = ['LL5']; d.s.ram.price = '8,000,000'; d.s.anes.isel = ['sd:on']; d.s.anes.ip = { sd: '6,000,000' }; }, id = await mk(name, mut, BASE + 14 * M, P0);
    let r = await h.call('surgery', 'surgSave', body(id, name, mut, null, BASE + 14 * M, P0)); ok(r.ok, tag + ': surgery saved', r);
    /* the day as the earlier code recorded it: the session without the mark, its invoice built from it */
    setSurg(id, g => g.sessions.forEach(s => delete s.pl)); r = await h.call('manager', 'td1Reshare', { op: 'run', by: 'مدیر' }); ok(r.ok, tag + ': the unmarked day billed as before', r);
    const L1 = lines(id); ok(net(id) === BASE && L1.length === nB && !L1.some(l => /راموس|سدیشن/.test(l.n)), tag + ': no ramus or sedation line, as such a day was billed before', L1.map(l => [l.n, l.q, l.price]));
    const ws = h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic') and name like '%ویزیت%'`)[0]?.id || h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic')`)[0].id;
    r = await h.call('accountant', 'finXlWork', { op: 'add', plan: id, day: h.today(), svc: ws, qty: 1, doc: '', by: 'حسابدار' }); ok(r.ok, tag + ': the old day billed again (a day work added)', r);
    ok(!lines(id).some(l => /راموس|سدیشن/.test(l.n)) && lines(id).length === nB + 1, tag + ': still no ramus or sedation line', lines(id).map(l => [l.n, l.q, l.price]));
    r = await h.call('manager', 'td1Reshare', { op: 'dry', by: 'مدیر' }); ok(r.ok && r.change === 0, tag + ': the rebuild\'s dry run counts no change', r);
    /* the surgery login corrects that session on the same day (its note only): it stays without the mark, so its invoice keeps its lines and amount */
    const L2 = lines(id), n2 = net(id); r = await h.call('surgery', 'surgEdit', Object.assign(body(id, name, mut, ses => { ses.note = 'اصلاح یادداشت'; }, BASE + 14 * M, P0), { n: 1 })); ok(r.ok, tag + ': corrected on the same day', r);
    ok(surg(id).sessions[0].pl === undefined && J(lines(id)) === J(L2) && net(id) === n2 && !lines(id).some(l => /راموس|سدیشن/.test(l.n)), tag + ': after the same-day correction the session is still unmarked and the invoice is the same (no ramus or sedation line)', { pl: surg(id).sessions[0].pl, net: [n2, net(id)], after: lines(id).map(l => [l.n, l.q, l.price]) }); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
