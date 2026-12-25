// special-implant-tariff.test.mjs (server): a zygoma / nasal / pterygoid implant («موارد خاص») is charged to the patient at the plan's tariff of that
// kind (imp.ip.spz / spn / spt, the surgery-day sheet), and the automatic invoice bills the same figure: the implant line of that tooth carries the
// special tariff (the fixture typed by hand, or picked from the catalog under a brand group), the other implants the plan's brand tariff, so the
// invoice equals the recorded surgery cost. The surgeon's share of the line is the share of its service row, as before. A session recorded before
// this rule (no ses.pl, the server's mark) keeps its lines when the day is billed again and under the manager's rebuild; a correction keeps the
// mark as recorded. The kind corrected in a session (special to ordinary, ordinary to special, one special kind to another; same day and later) moves
// the invoice with the cost, also under a person's form. Fails on the code that billed every special implant at the brand tariff.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 900) => JSON.stringify(x).slice(0, n), M = 1e6;
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const data = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data), surg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}');
const setData = (id, f) => { const d = data(id); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const setSurg = (id, f) => { const g = surg(id); f(g); h.sql(`update plans set surg='${JSON.stringify(g).replace(/'/g, "''")}' where id='${id}'`); };
/* a confirmed plan with its own rows (mut), surgery part S and prosthesis part P, paid and sent to surgery */
const mk = async (name, mut, S, P) => { const id = await h.add(name); await h.plan(id, name); setData(id, mut);
  const q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.record.data.s = data(id).s; mut(q.record.data); q.record.total = S + P; q.record.data.parts = { S, P };
  q.record.data.updatedAt = new Date(Date.now() + h.off() * 864e5 + 1000).toISOString(); q.next = 'book'; q.sendId = uuid(); await h.must('consultant', 'queueOpen', { id }); q.record.data._v = h.sql(`select json_extract(data,'$.updatedAt') v from plans where id='${id}'`)[0].v; await h.must('consultant', 'confirm', q);
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id); await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: S + P, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, mut, sesMut, S, P) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  q.planned = S + P; q.actual = S + P; q.prs = P; q.pm = 1; mut({ s: q.session.s, pay: {} }); if (sesMut) sesMut(q.session); return q };
const inv = id => h.sql(`select id, by, net, fees, lines from fin_inv where plan='${id}' and st='ok' order by no`).map(v => Object.assign(v, { L: JSON.parse(v.lines || '[]') }));
const net = id => inv(id).reduce((a, v) => a + Number(v.net), 0), imp = id => inv(id).flatMap(v => v.L).filter(l => / \| دندان /.test(String(l.why || ''))).map(l => [l.name, Number(l.qty), Number(l.price), Number(l.amt), Number(l.fee) || 0, /دندان (\S+)/.exec(l.why)[1]]);
const run = async (tag, mut, sesMut, S, P = 21 * M) => { const name = 'بیمار ' + tag, id = await mk(name, d => { d.s.ext.price = '1,000,000'; mut(d); }, S, P);
  const r = await h.call('surgery', 'surgSave', body(id, name, mut, sesMut, S, P)); ok(r.ok, tag + ': surgery saved', r); return id };
const SP = (k, v, b) => d => { d.s.imp.ip = Object.assign({}, d.s.imp.ip, { m43: '1', ['sp' + k]: v }); d.s.imp.sp = [{ k: 'UR6', b, d: '', l: '' }]; };
const typed = b => ses => { ses.imp.UR6 = Object.assign({}, ses.imp.UR6, { b, sys: '', g: '' }); };
try {
  /* the plan of the recording: 2 Korean implants (14,500,000 each) + 2 uncovery (500,000) + an extraction (1,000,000) = 31,000,000 */
  const B = await run('پایه', () => { }, null, 31 * M), LB = imp(B); console.log('BASE', J(LB));
  ok(net(B) === 31 * M && LB.length === 2 && LB.every(l => l[2] === 14.5 * M), 'ordinary implants: the plan\'s brand tariff, invoice = surgery cost', { net: net(B), LB });
  ok(surg(B).sessions.every(s => s.pl === 1), 'a session recorded by this server carries its mark (ses.pl)', surg(B).sessions.map(s => s.pl));
  const feeB = LB[0][4];
  for (const [tag, k, b, price] of [['زایگوما', 'z', 'زایگوما', 60 * M], ['نازال', 'n', 'نازال', 40 * M], ['تریگوئید', 't', 'تریگوئید', 45 * M]]) {
    const cost = 16.5 * M + price, id = await run(tag, SP(k, price.toLocaleString('en-US'), b), typed(b), cost), L = imp(id), s = L.find(l => l[5] === 'UR6'), o = L.filter(l => l[5] !== 'UR6');
    ok(!!s && s[1] === 1 && s[2] === price && s[3] === price, tag + ': the implant of that tooth is billed at the plan\'s special tariff ' + price, L);
    ok(o.length === 1 && o[0][2] === 14.5 * M, tag + ': the other implant keeps the brand tariff', L);
    ok(net(id) === cost && surg(id).actual - surg(id).prs === cost, `${tag}: invoice ${net(id)} = recorded surgery cost ${cost}`, { net: net(id), sg: [surg(id).actual, surg(id).prs] });
    ok(!!s && s[0] === LB[0][0] && s[4] === feeB, tag + ': the same service row and surgeon share as an ordinary implant of the plan', { s, base: LB[0] }); }
  /* the fixture picked from the catalog under the Italian group, its name says zygoma: the special tariff, not the Italian one */
  { const cost = 76.5 * M, id = await run('زایگوما کاتالوگ', SP('z', '60,000,000', 'زایگوما'), ses => { ses.imp.UR6 = Object.assign({}, ses.imp.UR6, { b: 'JD', sys: 'Zygoma', g: 'it' }); }, cost), s = imp(id).find(l => l[5] === 'UR6');
    ok(!!s && s[2] === 60 * M && net(id) === cost, 'catalog fixture named zygoma: the special tariff, invoice = surgery cost', { s, net: net(id) }); }
  /* the plan has the special row, but an ordinary named fixture was placed on that tooth: the brand tariff (as the sheet charges it) */
  { const id = await run('کاشت معمولی', SP('z', '60,000,000', 'زایگوما'), null, 31 * M), L = imp(id);
    ok(L.length === 2 && L.every(l => l[2] === 14.5 * M) && net(id) === 31 * M, 'an ordinary fixture on the special row\'s tooth: the brand tariff', L); }
  /* a session recorded before the rule: its lines stay as billed, also when the day is billed again and under the manager's rebuild */
  { const cost = 76.5 * M, tag = 'جلسه‌ی قدیمی', name = 'بیمار ' + tag, mut = SP('z', '60,000,000', 'زایگوما'), id = await mk(name, d => { d.s.ext.price = '1,000,000'; mut(d); }, cost, 21 * M);
    const q = body(id, name, mut, typed('زایگوما'), cost, 21 * M); let r = await h.call('surgery', 'surgSave', q); ok(r.ok, tag + ': surgery saved', r);
    /* the day as the earlier code recorded it: the session without the mark, its invoice built from it */
    setSurg(id, g => g.sessions.forEach(s => delete s.pl)); const d0 = h.today(); r = await h.call('manager', 'td1Reshare', { op: 'run', by: 'مدیر' }); ok(r.ok, tag + ': the unmarked day billed as before', r);
    const L1 = imp(id); ok(L1.length === 2 && L1.every(l => l[2] === 14.5 * M), tag + ': both implants at the brand tariff, as such a day was billed before', L1);
    const ws = h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic') and name like '%ویزیت%'`)[0]?.id || h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic')`)[0].id;
    r = await h.call('accountant', 'finXlWork', { op: 'add', plan: id, day: d0, svc: ws, qty: 1, doc: '', by: 'حسابدار' }); ok(r.ok, tag + ': the old day billed again (a day work added)', r);
    ok(J(imp(id)) === J(L1), tag + ': the implant lines stay', { before: L1, after: imp(id) });
    r = await h.call('manager', 'td1Reshare', { op: 'dry', by: 'مدیر' }); ok(r.ok && r.change === 0, tag + ': the rebuild\'s dry run counts no change', r);
    r = await h.call('manager', 'td1Reshare', { op: 'run', by: 'مدیر' }); ok(r.ok, tag + ': the manager\'s rebuild ran', r);
    ok(J(imp(id)) === J(L1), tag + ': after the rebuild button the implant lines are unchanged', { before: L1, after: imp(id) });
    const g = surg(id), ses = JSON.parse(JSON.stringify(g.sessions[0])); ses.note = 'اصلاح یادداشت';
    r = await h.call('manager', 'surgFix', { id, n: 1, session: ses, actual: g.actual, by: 'مدیر', sendId: uuid() }); ok(r.ok, tag + ': the manager corrects a note', r);
    ok(surg(id).sessions[0].pl === undefined && J(imp(id)) === J(L1), tag + ': the corrected session stays unmarked and its lines stay', { pl: surg(id).sessions[0].pl, L: imp(id) }); }
  /* a correction of a marked session keeps the mark and the special tariff */
  { const g = surg(B), ses = JSON.parse(JSON.stringify(g.sessions[0])); ses.note = 'اصلاح یادداشت'; delete ses.pl;
    const r = await h.call('manager', 'surgFix', { id: B, n: 1, session: ses, actual: g.actual, by: 'مدیر', sendId: uuid() }); ok(r.ok, 'the manager corrects a note of a marked session', r);
    ok(surg(B).sessions[0].pl === 1 && net(B) === 31 * M, 'the corrected session keeps its mark (the page does not send it) and its invoice', { pl: surg(B).sessions[0].pl, net: net(B) }); }
  /* the kind of a placed implant corrected: the cost and the invoice both take the tariff of the new kind — a special one recorded by mistake, an ordinary
     one recorded by mistake, and back again; on the same day by the surgery login and later by the manager */
  { const mutZ = d => { d.s.ext.price = '1,000,000'; SP('z', '60,000,000', 'زایگوما')(d); d.s.imp.ip.spn = '40,000,000'; }, P0 = 21 * M, plain = null;
    const correct = async (id, name, kind, S, how) => { if (how === 'same day') return h.call('surgery', 'surgEdit', Object.assign(body(id, name, mutZ, kind ? typed(kind) : plain, S, P0), { n: 1 }));
      const ses = JSON.parse(JSON.stringify(surg(id).sessions[0])), b = body(id, name, mutZ, kind ? typed(kind) : plain, S, P0).session; ses.imp = b.imp; return h.call('manager', 'surgFix', { id, n: 1, session: ses, actual: S + P0, by: 'مدیر', sendId: uuid() }); };
    let n = 0; for (const how of ['same day', 'next day']) for (const [from, to, S0, S1, p0, p1] of [['زایگوما', null, 76.5 * M, 31 * M, 60 * M, 14.5 * M], [null, 'زایگوما', 31 * M, 76.5 * M, 14.5 * M, 60 * M], ['زایگوما', 'نازال', 76.5 * M, 56.5 * M, 60 * M, 40 * M]]) {
      const tag = `${how}, ${from || 'ordinary'} → ${to || 'ordinary'}`, name = 'بیمار اصلاح ' + (++n), id = await mk(name, mutZ, S0, P0), at = () => (imp(id).find(l => l[5] === 'UR6') || [])[3], st = () => ({ net: net(id), cost: surg(id).actual - surg(id).prs, L: imp(id) });
      let r = await h.call('surgery', 'surgSave', body(id, name, mutZ, from ? typed(from) : plain, S0, P0)); ok(r.ok && at() === p0 && net(id) === S0, tag + ': recorded', { r, ...st() });
      if (how === 'next day') await h.travel(1);
      r = await correct(id, name, to, S1, how); ok(r.ok && at() === p1 && net(id) === S1 && surg(id).actual - surg(id).prs === S1, `${tag}: corrected, the implant is billed ${p1}, invoice = the corrected surgery cost ${S1}`, { r, ...st() });
      r = await h.call('manager', 'td1Reshare', { op: 'dry', by: 'مدیر' }); ok(r.ok && r.change === 0, tag + ': the day is recorded at the new kind (a rebuild changes nothing)', r);
      r = await correct(id, name, from, S0, how); ok(r.ok && at() === p0 && net(id) === S0, tag + ': corrected back, billed ' + p0 + ' again', { r, ...st() }); }
    /* an accountant's form holds the implant line: the line is not changed silently, the form says so with the difference; saved again without its price it takes the
       tariff of the new kind, and the voided form leaves the same amount on the automatic invoice */
    { const tag = 'accountant\'s form', name = 'بیمار فرم', S0 = 76.5 * M, S1 = 31 * M, id = await mk(name, mutZ, S0, P0), D = h.today(); let r = await h.call('surgery', 'surgSave', body(id, name, mutZ, typed('زایگوما'), S0, P0)); ok(r.ok, tag + ': recorded', r);
      const z = inv(id)[0].L.find(l => /دندان UR6/.test(l.why)), ln = x => Object.assign({ svc: z.svc, payee: z.payee, init: z.init, qty: 1, wk: z.wk, wkn: z.wkn, why: z.why }, x), save = l => h.call('accountant', 'finInvSave', { by: 'حسابدار', inv: { id: (form() || {}).id || '', day: D, plan: id, lines: [l], discC: 0, discD: 0, parts: 0, pays: [], note: '' } });
      const form = () => inv(id).find(v => v.by !== 'خودکار'), warn = () => ((h.sql(`select wkw from fin_inv where id='${(form() || {}).id}'`)[0] || {}).wkw) || '';
      r = await save(ln({ price: '' })); ok(r.ok && form().L[0].amt === 60 * M && net(id) === S0 && !/نوع ایمپلنت/.test(warn()), tag + ': holds the zygoma at its recorded 60M, no warning', { r, w: warn(), ...st0() });
      function st0() { return { net: net(id), L: imp(id) }; }
      r = await correct(id, name, null, S1, 'same day'); ok(r.ok && form().L[0].amt === 60 * M && /نوع ایمپلنت/.test(warn()), tag + ': after the correction the line keeps its amount and the form warns', { r, w: warn(), ...st0() });
      const sg = await h.must('accountant', 'finSuggest', { id, day: D }), w = sg.lines.find(l => l.wk === z.wk); ok(w.price === 14.5 * M && (sg.wkSvcW || []).some(x => x.wk === z.wk), tag + ': the form page gets the same warning', { price: w.price, W: sg.wkSvcW });
      r = await save(ln({ price: '', wkl: form().L[0].wkl })); ok(r.ok && form().L[0].amt === 14.5 * M && net(id) === S1 && !/نوع ایمپلنت/.test(warn()), tag + ': saved again without its price: 14.5M, invoices = the corrected cost, no warning', { r, w: warn(), ...st0() });
      r = await h.call('accountant', 'finInvVoid', { iid: form().id, note: 'آزمون', by: 'حسابدار' }); ok(r.ok && !form() && net(id) === S1, tag + ': voided, the automatic invoice bills 14.5M', { r, ...st0() }); } }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
