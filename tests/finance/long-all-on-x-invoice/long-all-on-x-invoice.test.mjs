// long-all-on-x-invoice.test.mjs (server + print): the automatic invoice of an All on X «لانگ» — one line per base with its kind and brand, together exactly the
// plan's Long surgery price, in one or two sessions; a recorded amount never changes. Run: WORKER=<bundle> node long-all-on-x-invoice.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
let bad = 0; const J = (x, n = 1500) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start();
const LT = 300000000, G = { it: ['Megagen', 'AnyRidge'], ko: ['Osstem', 'TSIII'] };
/* a patient with a confirmed Long plan */
const long = async (name, sel, icnt = {}, lt = LT) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
  const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); Object.assign(d.s.aox, { sel, isel: ['t:long'], icnt }); d.s.aox.ip.lt = lt.toLocaleString('en-US'); d.s.aox.ip.lq = '90,000,000';
  h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); return id; };
const ses = (id, name, imp, o = {}) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(REC.queueAdd[0].req.id).join(id).split('رضا آزمایشی').join(name)); delete q.action; const s = q.session;
  s.at = new Date(Date.now() + h.off() * 864e5 + (o.min || 0) * 6e4).toISOString(); s.n = o.n || 1; s.st = {}; s.s.ext.sel = []; s.s.imp.sel = o.own || [];
  s.imp = {}; for (const [k, v] of Object.entries(imp)) { const [g, b] = String(v).split(':'); s.imp[k] = { b: b || G[g][0], sys: b ? '' : G[g][1], d: '4', l: '10', g }; }
  Object.assign(s.s.aox, { sel: Object.keys(imp).filter(k => !(o.own || []).includes(k)), isel: o.classic ? [] : ['t:long'], icnt: o.icnt || {} });
  if (o.last === false) { s.last = 0; q.last = 0; q.finish = false; } else q.finish = true; q.planned = q.actual = Number(h.sql(`select total from plans where id='${id}'`)[0].total); q.sendId = uuid(); return q; };
const save = async (id, name, imp, o) => { const q = ses(id, name, imp, o); h.sql(`update plans set queue='surgery' where id='${id}'`) /* sent to surgery */; await h.must('surgery', 'surgSave', q); return q; };
const inv = id => h.sql(`select id, no, day, lines, total, fees from fin_inv where plan='${id}' and st='ok' order by day, no`).map(v => Object.assign(v, { L: JSON.parse(v.lines) }));
const lg = id => inv(id).flatMap(v => v.L.filter(l => / \| لانگ · /.test(l.why)).map(l => ({ day: v.day, k: (/دندان (\S+)/.exec(l.why) || [])[1] || '', kind: / \| لانگ · ([^·|]+)/.exec(l.why)[1].trim(), brand: l.why.split(' | ')[1], amt: l.amt, fee: l.fee, svc: l.name })));
const sum = L => L.reduce((a, l) => a + l.amt, 0), P = (L, k) => (L.find(l => l.k === k) || {}).amt;
try {
  await h.must('accountant', 'finSync', {});
  /* the surgeon's share per implant */
  const SV = h.sql("select id, name from fin_svc where name like 'هزینه جراحی%'"), PY = h.sql("select id, name from fin_payee where active=1 and kind<>'clinic'");
  for (const s of SV) for (const p of PY) h.sql(`insert or replace into fin_fee (svc, payee, amount) values ('${s.id}', '${p.id}', 1000000)`);

  // 1: six Italian fixtures, surgery finished
  let id = await long('نمونه لانگ یک', ['0:6']); await save(id, 'نمونه لانگ یک', { UR6: 'it', UR4: 'it', UR2: 'it', UL2: 'it', UL4: 'it', UL6: 'it' }); let L = lg(id);
  ok(L.length === 6 && sum(L) === LT && L.every(l => l.amt === 50000000 && l.kind === 'پلاس' && l.brand === 'Megagen AnyRidge'), 'six bases: six lines of 50,000,000, together the plan price', L);
  ok(L.every(l => l.fee === 1000000), 'the surgeon keeps his share per implant', L);
  const J0 = J(inv(id).map(v => [v.no, v.lines]), 1e5); await h.must('accountant', 'finSync', {}); await h.travel(1);
  const sg = await h.must('accountant', 'finSuggest', { id, day: inv(id)[0].day }); ok(sum(sg.lines.filter(l => l.lg).map(l => ({ amt: l.price }))) === LT && J(inv(id).map(v => [v.no, v.lines]), 1e5) === J0, 'the suggestion of that day says the same amounts and the recorded invoice stays', sg.lines);

  // 2: kinds, brands and a price that does not divide
  id = await long('نمونه لانگ دو', ['0:7'], { 'mx:U:z': '2', 'mx:U:t': '1', 'mx:U:n': '1' });
  await save(id, 'نمونه لانگ دو', { UR7: 'it', UR5: 'it', UR3: 'ko', UR1: 'ko', UL2: 'it', UL4: 'it', UL6: 'it' }, { icnt: { 'mx:U:z': '2', 'mx:U:t': '1', 'mx:U:n': '1' } }); L = lg(id);
  const by = {}; L.forEach(l => { by[l.kind] = (by[l.kind] || 0) + 1; }); ok(by['زایگوما'] === 2 && by['تریگوئید'] === 1 && by['نازال'] === 1 && by['پلاس'] === 3, 'the kinds of the plan: 2 zygoma, 1 pterygoid, 1 nasal, 3 Plus', by);
  ok(L.length === 7 && sum(L) === LT && L.every(l => Number.isInteger(l.amt)) && new Set(L.map(l => l.amt)).size === 2 && L.filter(l => l.brand === 'Osstem TSIII').length === 2, 'the leftover tomans are on the last base, each base with its own brand', L);
  id = await long('نمونه لانگ سه', ['0:2']); await save(id, 'نمونه لانگ سه', { UR6: 'it:Zygoma X', UL4: 'it' }); L = lg(id); ok((L.find(l => l.k === 'UR6') || {}).kind === 'زایگوما' && (L.find(l => l.k === 'UL4') || {}).kind === 'پلاس', 'a kind written on the fixture is taken', L);

  // 3: two jaws in two sessions on two days, an ordinary implant beside them
  id = await long('نمونه لانگ چهار', ['0:6', '1:4']); await save(id, 'نمونه لانگ چهار', { UR6: 'it', UR4: 'it', UR2: 'it', UL2: 'it', UL4: 'it', UL6: 'it' }, { last: false }); L = lg(id);
  ok(L.length === 6 && L.every(l => l.amt === 30000000), 'upper jaw first: 6 of 10 parts', L); const d1 = J(inv(id).map(v => v.lines), 1e5);
  await h.travel(3); await save(id, 'نمونه لانگ چهار', { LR5: 'ko', LR3: 'ko', LL3: 'ko', LL5: 'ko', LR7: 'it' }, { n: 2, own: ['LR7'] }); L = lg(id);
  ok(L.length === 10 && sum(L) === LT && J(inv(id).slice(0, 1).map(v => v.lines), 1e5) === d1, 'lower jaw later: together the plan price, the first invoice unchanged', L);
  const o7 = inv(id).flatMap(v => v.L).find(l => /دندان LR7/.test(l.why)); ok(o7 && o7.amt > 0 && !/لانگ/.test(o7.why) && o7.amt !== 30000000, 'the ordinary implant keeps its own tariff', o7);

  // 4: more bases than planned later: nothing more to bill, the share stays
  await h.travel(1); await save(id, 'نمونه لانگ چهار', { LL7: 'it' }, { n: 3 }); L = lg(id); ok(L.length === 11 && sum(L) === LT && P(L, 'LL7') === 0 && L.find(l => l.k === 'LL7').fee === 1000000, 'a base beyond the plan: 0, with the surgeon\'s share', L);

  // 5: fewer bases than planned, surgery finished in a session without a base
  id = await long('نمونه لانگ پنج', ['0:6']); await save(id, 'نمونه لانگ پنج', { UR4: 'it', UR2: 'it', UL2: 'it', UL4: 'it' }, { last: false }); L = lg(id); ok(sum(L) === 200000000, 'four of six bases: four parts', L);
  await h.travel(1); await save(id, 'نمونه لانگ پنج', { LR7: 'it' }, { n: 2, own: ['LR7'], classic: true }); L = lg(id);
  ok(sum(L) === LT && L.length === 5 && L[4].k === '' && L[4].amt === 100000000 && L[4].fee === 0, 'finished without the other two: the rest on one named line without a share', { L, all: inv(id).map(v => v.L.map(l => [l.name, l.why, l.amt])) });

  // 6: a day recorded before this rule
  id = await long('نمونه لانگ شش', ['0:6']); await save(id, 'نمونه لانگ شش', { UR4: 'it', UR2: 'it', UL2: 'it' }, { last: false });
  { const v = inv(id)[0], O = v.L.map(l => / \| لانگ/.test(l.why) ? Object.assign({}, l, { why: l.why.replace(/ \| لانگ.*$/, ''), price: 21000000, amt: 21000000 }) : l); h.sql(`update fin_inv set lines='${JSON.stringify(O).replace(/'/g, "''")}' where id='${v.id}'`); h.sql(`update wk_unit set amt=21000000, why=substr(why,1,instr(why,' | لانگ')-1) where plan='${id}' and why like '% | لانگ%'`); }
  const old = J(inv(id)[0].L, 1e5); await h.travel(1); await save(id, 'نمونه لانگ شش', { UR6: 'it', UL4: 'it', UL6: 'it' }, { n: 2 }); L = lg(id);
  ok(J(inv(id)[0].L, 1e5) === old && L.length === 3 && sum(L) === LT - 63000000, 'the recorded day stays; the next bases share what is left', L);

  // 7: a classic All on X and a Long plan without a price are as before
  id = await long('نمونه لانگ هفت', ['0:4'], {}, 0); await save(id, 'نمونه لانگ هفت', { UR4: 'it', UR2: 'it', UL2: 'it', UL4: 'it' }); ok(lg(id).length === 0 && inv(id)[0].L.filter(l => /دندان/.test(l.why)).length === 4, 'a Long plan without a price: the brand tariff as before', inv(id)[0].L);
  // 8: a base placed after the rest was billed: the rest already holds its part
  id = await long('نمونه لانگ هشت', ['0:6']); await save(id, 'نمونه لانگ هشت', { UR4: 'it', UR2: 'it', UL2: 'it', UL4: 'it' }, { last: false }); await h.travel(1); await save(id, 'نمونه لانگ هشت', { LR7: 'it' }, { n: 2, own: ['LR7'], classic: true });
  await h.travel(1); await save(id, 'نمونه لانگ هشت', { UR6: 'it', UL6: 'it' }, { n: 3 }); L = lg(id); ok(L.length === 7 && sum(L) === LT && P(L, 'UL6') === 0, 'bases placed after the rest was billed add nothing', L);

  // 8b: a base of an earlier day is taken out later
  id = await long('نمونه لانگ ده', ['0:6']); await save(id, 'نمونه لانگ ده', { UR4: 'it', UR2: 'it', UL2: 'it' }, { last: false }); await h.travel(1); await save(id, 'نمونه لانگ ده', { UR6: 'it', UL4: 'it', UL6: 'it' }, { n: 2 });
  { const S = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg).sessions[0], q = ses(id, 'نمونه لانگ ده', { UR4: 'it', UR2: 'it' }, { last: false }); q.session.at = S.at; const d2 = J(inv(id)[1].L, 1e5); await h.must('manager', 'surgFix', { id, n: 1, session: q.session, actual: q.actual, sendId: uuid() }); L = lg(id);
    ok(sum(L) === LT && L.length === 6 && J(inv(id)[1].L, 1e5) === d2, 'a base taken out of an earlier day: its day keeps the total, the later day unchanged', L); }

  // 9: the session is corrected the same day (another tooth, one base fewer, one back)
  id = await long('نمونه لانگ نه', ['0:4']); let q9 = await save(id, 'نمونه لانگ نه', { UR4: 'it', UR2: 'it', UL2: 'it', UL4: 'it' });
  const fix = async T => { const S = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg).sessions[0], q = ses(id, 'نمونه لانگ نه', T); q.session.at = S.at; await h.must('surgery', 'surgFix', { id, n: 1, session: q.session, actual: q.actual, sendId: uuid() }); return lg(id); };
  L = await fix({ UR5: 'it', UR2: 'it', UL2: 'it', UL4: 'it' }); ok(L.length === 4 && sum(L) === LT && P(L, 'UR5') > 0, 'another tooth: still the plan price', L);
  L = await fix({ UR2: 'it', UL2: 'it', UL4: 'it' }); ok(sum(L) === LT && L.filter(l => l.k).length === 3, 'one base fewer: still the plan price', L);
  L = await fix({ UR4: 'it', UR2: 'it', UL2: 'it', UL4: 'it' }); ok(sum(L) === LT && L.filter(l => l.k).length === 4, 'the base is back: still the plan price', L);
  L = await fix({ UR4: 'it', UR2: 'it' }); ok(sum(L) === LT && L.filter(l => l.k).length === 2, 'two bases fewer: still the plan price', L);
  L = await fix({ UR4: 'it' }); ok(sum(L) === LT && L.length === 2, 'one more out: the rest grows', L);
  L = await fix({ UR4: 'it', UR5: 'it', UR2: 'it', UL2: 'it', UL4: 'it' }); ok(sum(L) === LT && L.length === 5, 'all back and one more: still the plan price', L);

  // 10: the patient does not go on after four of six bases: the rest is billed on the day the surgery is closed
  id = await long('نمونه لانگ یازده', ['0:6']); await save(id, 'نمونه لانگ یازده', { UR4: 'it', UR2: 'it', UL2: 'it', UL4: 'it' }, { last: false }); const d10 = J(inv(id)[0].L, 1e5); await h.travel(5);
  await h.must('staff', 'surgStop', { id, by: 'منشی', ex1: { mode: 'collect' } }); L = lg(id); const r10 = inv(id).flatMap(v => v.L).find(l => /مانده‌ی مبلغ/.test(l.why)) || {};
  ok(sum(L) === LT && L.length === 5 && L[4].day === h.today() && L[4].amt === 100000000 && L[4].fee === 0 && J(inv(id)[0].L, 1e5) === d10, 'surgery closed unfinished: the rest is on that day, the first invoice unchanged', L);
  ok(r10.cat === 's', 'the rest is surgery income, like the bases (cash discount, income account)', r10);
  await h.must('manager', 'td1Reshare', { op: 'run', by: 'مدیر', sendId: uuid() }); ok(sum(lg(id)) === LT && lg(id).length === 5, 'the manager\'s rebuild adds nothing', lg(id));

  // 11: the first jaw on a day before the unit ledger (m1from): its recorded amounts count
  id = await long('نمونه لانگ دوازده', ['0:4', '1:4']); h.sql(`update kv set v='${new Date(Date.parse(h.today()) + 864e5).toISOString().slice(0, 10)}' where k='m1from'`); await save(id, 'نمونه لانگ دوازده', { UR4: 'it', UR2: 'it', UL2: 'it', UL4: 'it' }, { last: false });
  const o11 = inv(id)[0].L.filter(l => /دندان/.test(l.why)).reduce((a, l) => a + l.amt, 0), j11 = J(inv(id)[0].L, 1e5); await h.travel(1); await save(id, 'نمونه لانگ دوازده', { LR4: 'it', LR2: 'it', LL2: 'it', LL4: 'it' }, { n: 2 }); L = lg(id);
  ok(o11 > 0 && L.length === 4 && sum(L) === LT - o11 && J(inv(id)[0].L, 1e5) === j11, 'an older first day: the second jaw takes what is left of the plan price', { o11, L });

} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
if (bad) console.log(h.log().slice(-1500));
h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
