// added-group-journey.test.mjs (server): an implant group added in the settings through a whole treatment (owner, 2026-12-29): tariff → plan → surgery day → invoice → ledger →
// doctor share → reports agree; a later tariff change or a correction moves no recorded amount; a group without a tariff is refused, never free; a file with the five old groups is
// billed as before. Run: WORKER=<bundle> node added-group-journey.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const Q = o => JSON.stringify(o).replace(/'/g, "''"), sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}'), data = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
const F = (b, g, x = {}) => Object.assign({ b, sys: '', g, d: '4', l: '10', ht: 'cover', hs: '', rs: 'new' }, x), JAPAN = 'هزینه جراحی ژاپنی', KOREA = 'هزینه جراحی کره ای';
const change = async x => h.call('manager', 'implantBrands', Object.assign({ ver: (await h.must('manager', 'implantBrands', { op: 'list' })).ver }, x)), tariff = (k, n, price) => change({ op: 'saveGroup', k, n, price });
const lines = id => h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines || '[]')), billed = id => { const o = {}; lines(id).forEach(l => { const t = / \| دندان (\S+)/.exec(l.why || ''); if (t) o[t[1]] = [l.name, Number(l.amt)] }); return o };
const patient = async (nm, teeth, bp, brand) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const d = data(id); d.s.imp.sel = teeth; d.s.imp.sp = []; d.s.imp.bp = bp; d.brand = brand; h.sql(`update plans set data='${Q(d)}' where id='${id}'`);
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 300000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const session = imp => { const q = JSON.parse(JSON.stringify(A.REC.surgSave[0].req.session)); q.at = new Date().toISOString(); q.s = { imp: Object.assign({}, q.s.imp, { sel: Object.keys(imp) }) }; q.st = {}; q.imp = imp; return q };
const save = (id, imp, actual, brand) => h.call('surgery', 'surgSave', { id, session: session(imp), finish: true, actual, planned: actual, brand, exact: 1, pm: 1, cnt: 3, sendId: A.uuid() });
const fix = async (id, edit) => { const s = sg(id), ses = JSON.parse(JSON.stringify(s.sessions[0])); edit(ses); return h.call('manager', 'surgFix', { id, n: 1, session: ses, actual: Number(s.actual) || 0, planned: Number(s.planned) || 0, exact: 1, pm: 1, cnt: 3, by: 'مدیر', sendId: A.uuid() }) };
const FIVE = { ir: '13,500,000', ko: '14,500,000', it: '20,500,000', sw: '22,500,000' };
try {
  await h.must('manager', 'settings', { settings: { prices: { imp: { bp: { ir: '13500000', ko: '14500000', it: '20500000', sw: '22500000', rt: '21000000' } } } } });
  let r = await tariff('', 'ژاپنی', '17,250,500'); const G = r.k; ok(r.ok && G === 'g2', 'the group is there', r); await change({ op: 'saveBrand', x: { g: G, b: 'Alpha', sys: '', d: ['4'], l: ['10'], h: [] } });
  /* a plan of the added group: its own tariff wins over the settings */
  const id = await patient('بیمار آزمایشی یک', ['UR6', 'UR5', 'LL6'], Object.assign({}, FIVE, { [G]: '17,250,500' }), G); await tariff(G, 'ژاپنی', '19000000');
  r = await save(id, { UR6: F('Alpha', G), UR5: F('Straumann Alpha', G), LL6: F('IZEN', 'ko') }, 49001000, G); ok(r.ok, 'the session is recorded', r);
  const want = { UR6: [JAPAN, 17250500], UR5: [JAPAN, 17250500], LL6: [KOREA, 14500000] }; ok(JSON.stringify(billed(id)) === JSON.stringify(want), 'billed on the service of the group, at the tariff of the plan, whatever the brand is called', billed(id)); ok(sg(id).sessions[0].imp.UR6.gp === undefined, 'no second price beside the tariff of the plan');
  const units = h.sql(`select svc, amt from wk_unit where plan='${id}' and n>0`).filter(u => u.svc === 'brand-' + G); ok(units.length === 2 && units.every(u => Number(u.amt) === 17250500), 'the ledger of works has them', units);
  /* the plan has no tariff of the group: the one of the surgery day is kept with the fixture */
  const two = await patient('بیمار آزمایشی دو', ['UR6', 'LL6'], FIVE, 'ko'); r = await save(two, { UR6: F('Alpha', G), LL6: F('IZEN', 'ko') }, 33500000, 'ko'); ok(r.ok && sg(two).sessions[0].imp.UR6.gp === 19000000, 'kept with the fixture', sg(two).sessions[0].imp);
  ok(JSON.stringify(billed(two)) === JSON.stringify({ UR6: [JAPAN, 19000000], LL6: [KOREA, 14500000] }), 'billed at it', billed(two)); await tariff(G, 'ژاپنی', '25000000');
  r = await fix(two, s => { s.note = 'x'; delete s.imp.UR6.gp }); ok(r.ok && billed(two).UR6[1] === 19000000 && sg(two).sessions[0].imp.UR6.gp === 19000000, 'a later tariff and a correction move nothing', [r, billed(two)]);
  r = await fix(two, s => { s.imp.UR6 = F('IZEN', 'ko') }); ok(r.ok && billed(two).UR6[0] === KOREA && billed(two).UR6[1] === 14500000 && sg(two).sessions[0].imp.UR6.gp === undefined, 'corrected to a Korean fixture', [r, billed(two)]);
  r = await fix(two, s => { s.imp.UR6 = F('Alpha', G) }); ok(r.ok && billed(two).UR6[0] === JAPAN && billed(two).UR6[1] === 25000000, 'and back: at the tariff of today', [r, billed(two)]);
  /* no tariff: refused with the reason, nothing stored */
  const three = await patient('بیمار آزمایشی سه', ['UR6'], FIVE, 'ko'); r = await save(three, { UR6: F('Beta', 'g1') }, 0, 'ko'); ok(r.ok === false && /مستقل/.test(r.error) && /تعرفه ندارد/.test(r.error) && !(sg(three).sessions || []).length, 'a group without a tariff is refused', r);
  await tariff('g1', 'مستقل', '11000000'); r = await save(three, { UR6: F('Beta', 'g1') }, 11000000, 'ko'); ok(r.ok && billed(three).UR6[0] === 'هزینه جراحی مستقل' && billed(three).UR6[1] === 11000000, 'and recorded once it has one', [r, billed(three)]);
  r = await fix(three, s => { s.imp.UR6.rs = 'redo' }); ok(r.ok, 'a re-implant of the group', r);
  /* five old groups */
  const old = await patient('بیمار آزمایشی چهار', ['UR6', 'UR5', 'UR4', 'UL6', 'UL5'], FIVE, 'ko'); r = await save(old, { UR6: F('A', 'ir'), UR5: F('B', 'ko'), UR4: F('C', 'it'), UL6: F('D', 'sw'), UL5: F('Root', 'rt') }, 92000000, 'ko');
  ok(JSON.stringify(Object.values(billed(old)).map(x => x[1])) === JSON.stringify([13500000, 14500000, 20500000, 22500000, 21000000]), 'the five groups as before', billed(old));
  /* the brand chosen later by the patient */
  { const nm = 'بیمار آزمایشی پنج', p = await h.add(nm); await h.plan(p, nm); await h.confirm(p, nm, 'book'); const d = data(p), n = d.s.imp.sel.length; d.brand = 'ref'; d.pay = { mode: 'inst', opt: '1', cs: '50', cp: '50', disc: '0', blater: 1, exact: 1 }; d.s.imp.bp = FIVE; d.s.imp.sp = []; delete d.q7t; delete d.ctot; const t0 = n * 13500000 + 5000000; d.parts = { S: t0, P: 0 }; h.sql(`update plans set data='${Q(d)}', total=${t0} where id='${p}'`);
    const t1 = n * 25000000 + 5000000; r = await h.call('staff', 'pl10Brand', { id: p, brand: G, total: t1 - 1000000, parts: { S: t1 - 1000000, P: 0 } }); ok(r.ok === false && /مبلغ طرح/.test(r.error), 'another amount is refused', r);
    r = await h.call('staff', 'pl10Brand', { id: p, brand: G, total: t1, parts: { S: t1, P: 0 } }); ok(r.ok && r.total === t1 && data(p).brand === G && data(p).s.imp.bp[G] === '25000000', 'chosen at reception: the tariff is kept in the plan', r);
    ok(/ژاپنی/.test((h.sql(`select detail from events where plan='${p}' and kind='pl10Brand'`)[0] || {}).detail), 'the history names the group'); }
  /* the doctor share: nothing until the manager sets it, then in the invoices made after */
  const share = l => Number(l.fee) || 0; ok(lines(id).filter(l => l.name === JAPAN).every(l => share(l) === 0), 'no share before the manager sets it', lines(id));
  { const N = b => (b.rows || []).filter(x => /سهم پزشک تعیین نشده/.test(JSON.stringify(x))), rep = () => h.call('manager', 'm1Rep', { op: 'drRep', from: h.today(), to: h.today() }); r = await rep(); ok(r.ok && N(r).length && N(r).every(x => /ژاپنی|مستقل/.test(JSON.stringify(x))), 'the doctors report says it, for the added groups only', r); }
  r = await h.must('manager', 'm43Get', {}).catch(e => ({ e: e.message })); ok(r.brandSvc && r.brandSvc.includes(JAPAN) && r.svc.some(s => s.id === 'brand-' + G && Number(s.price) === 25000000), 'the share table lists the group at its tariff', r.e || r.brandSvc);
  await h.must('manager', 'm43Save', { rows: [{ svc: 'brand-' + G, payee: '*', mode: 'a', val: '3000000' }] }); await h.must('manager', 'm43Apply', { from: h.today() }); const J = lines(id).filter(l => l.name === JAPAN); ok(J.length === 2 && J.every(l => share(l) === 3000000 && Number(l.amt) === 17250500), 'the share of the manager is in the invoice, the amounts stay', J);
  { const L = h.sql("select sum(dr) d, sum(cr) c from fin_line where live=1")[0]; ok(Number(L.d) === Number(L.c) && Number(L.d) > 0, 'the ledger is balanced', L); }
  /* a paper file: the group stays with the tooth, the share is the one of its own service */
  { const L = { id: 'l1', k: 'imp', day: h.today(), doc: 'د. اکبر پور', teeth: ['UR6', 'UR5'], n: 2, price: 25000000, ds: 0, imp: { UR6: { b: 'Alpha', d: '4', l: '10', g: G }, UR5: { b: 'IZEN', d: '4', l: '10' } } };
    r = await h.call('staff', 'fxArc', { id: '', by: 'م', ackDup: 1, ackFile: 1, sendId: A.uuid(), arc: { v6: 1, name: 'بیمار آزمایشی شش', phone: '', nid: '', age: '40', city: 'یزد', doc: 'د. اکبر پور', pfile: '', pays: [], disc: {}, settled: false, rem: '', open: false, lines: [L] } }); const T = r.id && data(r.id).arc.lines[0];
    ok(r.ok && T.imp.UR6.g === G && T.imp.UR6.sv === JAPAN && !T.imp.UR5.g, 'a paper file keeps the group of each tooth', [r, T]); ok(r.ok && Number(T.price) === 25000000 && Number(T.n) === 2, 'and its own amount', T); }
  /* reports */
  r = await h.must('manager', 'mgrReport', { kind: 'conv', from: h.today(), to: h.today(), p: { g: 'brand' } }).catch(e => ({ e: e.message })); ok(r.rows && r.rows.some(x => Object.values(x).includes('ژاپنی')), 'the report by brand names the group', r);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
