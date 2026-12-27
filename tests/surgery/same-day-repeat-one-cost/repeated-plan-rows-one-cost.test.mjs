// repeated-plan-rows-one-cost.test.mjs (the page's own count + server): one tooth, one row, for the plan rows too. A ramus block, a subperiosteal implant, a temporary crown (tooth or
// jaw), CGF / membrane of a quadrant and an impacted tooth recorded in two sessions of one day are counted once in the patient's cost, as the day's invoice bills them once; another
// canine of the same quadrant is another tooth. Work without a place (a jaw count, a sedation) is counted as recorded on both sides. The surgery part of the cost, the invoices and the
// ledger are one amount, also after a correction that makes or ends a repeat and after the last session is removed. Run: WORKER=<bundle> node repeated-plan-rows-one-cost.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
const M = 1e6; let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 800))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w;
const plan = o => d => { d.brand = 'ko'; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: '500000' }; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = ['UR6'];
  for (const k of ['ram', 'sub', 'tmp', 'anes', 'vip', 'surg']) d.s[k] = Object.assign({ sel: [], isel: [], text: '', price: '', cnt: '', jc: {}, ip: {}, icnt: {} }, d.s[k]);
  d.s.ram.price = '8,000,000'; d.s.sub.price = '30,000,000'; d.s.tmp.price = '1,800,000'; d.s.tmp.ip = o && o.oneKind ? {} : { m43d: '1', es: '2,500,000', dn: '3,000,000' }; d.s.vip.ip = { cgf: '3,000,000', mem: '4,000,000' }; d.s.anes.ip = { sd: '6,000,000', ga: '12,000,000' };
  d.s.surg.ip = { c: '6,000,000', w: '5,000,000', 'w@LL': '7,000,000' }; };
/* the sections of a session as the sheet serializes them */
const sec = (id, x) => ({ [id]: Object.assign({ lock: 1, lock2: 1, sel: [], isel: [], text: '', cnt: '', jc: {}, icnt: {} }, x) }), put = W => ({ change: s => { s.s = Object.assign({}, s.s, W); } });
const ram = (...k) => sec('ram', { sel: k }), sub = (...k) => sec('sub', { sel: k }), tmp = (...k) => sec('tmp', { sel: k }), surg = (...k) => sec('surg', { isel: k }), vip = (k, c) => sec('vip', { isel: k, icnt: c || {} }), jaw = n => sec('ram', { jc: { U: '', L: n } }), anes = k => sec('anes', { isel: [k + ':on'] });
const same = (id, t, want) => { const { sg } = w.row(id), cost = sg.actual - sg.prs, net = Number(w.net(id)), L = Number(h.sql(`select coalesce(sum(dr)-sum(cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b) + Number(h.sql(`select coalesce(sum(amount),0) a from pays where plan='${id}'`)[0].a);
  ok(cost === net && L === net && (want === undefined || cost === want), t, { cost, net, ledger: L, want, prs: sg.prs, L: w.lines(id).map(l => [l.name, l.qty, l.amt].join('|')) }); return cost; };
let n = 0; const two = async (tag, a, b, extra, o) => { const id = await w.file('بیمار ' + (++n), plan(o)), x = await w.record(id, { imp: { UR6: {} } }, false, put(a)); await h.call('accountant', 'finSync', {}); const one = w.row(id).sg, c1 = one.actual - one.prs;
  await w.toSurgery(id); const y = await w.record(id, {}, true, put(b)); ok(x.r.ok && y.r.ok, tag + ': two sessions of one day recorded', { x: x.r, y: y.r }); await h.call('accountant', 'finSync', {}); same(id, `${tag}: ${extra} more than the first session, in the cost, the invoices and the ledger`, c1 + extra); return { id, one, c1, y }; };
const warned = id => h.sql(`select wkw from fin_inv where plan='${id}' and st='ok'`).map(v => v.wkw || '').join('').split('یک بار حساب شد').length - 1;
const note = id => { const { sg, d } = w.row(id); return w.run((d, S) => typeof sameDayRepeatsReviewHtml === 'function' ? sameDayRepeatsReviewHtml(S) : '', d, sg.sessions); };
try {
  await h.call('accountant', 'finSync', {}); ok(!w.page.errors.length, 'the page\'s scripts load', w.page.errors);
  const a = await two('ramus, a second tooth beside the repeat', ram('LL5'), ram('LL5', 'LL6'), 8 * M);
  ok(/یک بار حساب می‌شود/.test(note(a.id)) && /راموس/.test(note(a.id)), 'the review of the second session names the ramus', note(a.id));
  const b = await two('ramus of two teeth, no repeat', ram('LL5'), ram('LL6'), 8 * M); ok(note(b.id) === '', 'no note without a repeat', note(b.id));
  await two('subperiosteal', sub('LL5'), sub('LL5'), 0);
  const t = await two('temporary crowns: a tooth and a jaw again, a denture beside them', tmp('UR6', '0:PMMA', '0:Essix', '1:بالا'), tmp('UR6', '0:PMMA', '0:Essix', '0:دنچر', '1:بالا', '2:پایین'), 3 * M); ok(/روکش موقت/.test(note(t.id)), 'the review names the temporary crown', note(t.id));
  const k = await two('temporary crowns of two teeth', tmp('UR6', '0:PMMA'), tmp('UR5', '0:PMMA'), 1.8 * M); ok(note(k.id) === '', 'the kind of the crown is not a repeat beside its teeth', note(k.id));
  const s1 = await two('temporary crown of the single price, the tooth and its kind again', tmp('UR6', '0:PMMA'), tmp('UR6', '0:PMMA'), 0, { oneKind: 1 }); ok(warned(s1.id) === 1, 'the invoice warns once, of the tooth', warned(s1.id));
  const s2 = await two('temporary crowns of two teeth at the single price, their kind on both', tmp('UR6', '0:PMMA'), tmp('UR5', '0:PMMA'), 1.8 * M, { oneKind: 1 }); ok(warned(s2.id) === 0 && note(s2.id) === '', 'no warning of a repeat, on the invoice or in the review', { w: warned(s2.id), n: note(s2.id) });
  await two('temporary crown of the single price, its kind only', tmp('0:PMMA'), tmp('0:PMMA'), 0, { oneKind: 1 });
  await two('CGF of a quadrant, two units, other quadrants beside the repeat', vip(['cgf:UR'], { 'cgf:UR': '2' }), vip(['cgf:UR', 'cgf:LL', 'mem:UR'], { 'cgf:UR': '2', 'cgf:LL': '3' }), 13 * M);
  /* CGF / membrane with another count in the second session: once, with the larger count (owner, 2026-12-26) */
  for (const [k, p] of [['cgf', 3], ['mem', 4]]) { const q = k + ':UR', one = c => vip([q], { [q]: c }), more = await two(k + ' of a quadrant, one unit and then three', one('1'), one('3'), 2 * p * M); ok(warned(more.id) === 1 && /بیشتر/.test(note(more.id)), 'the invoice warns once and the review says the larger count', { w: warned(more.id), n: note(more.id) });
    await h.call('manager', 'td1Reshare', { op: 'run' }); same(more.id, '  the invoices built again by the manager: the same', more.c1 + 2 * p * M); const d = await w.drop(more.id); await h.call('accountant', 'finSync', {}); ok(d.ok, '  the last session removed', d); same(more.id, '  the first session alone again', more.c1);
    await two(k + ' of a quadrant, three units and then one', one('3'), one('1'), 0); }
  await two('CGF with a larger count and another quadrant, a membrane with a smaller one', vip(['cgf:UR', 'mem:UR'], { 'cgf:UR': '1', 'mem:UR': '3' }), vip(['cgf:UR', 'cgf:LL', 'mem:UR'], { 'cgf:UR': '2', 'cgf:LL': '2', 'mem:UR': '1' }), 9 * M);
  await two('ramus by a jaw count', jaw('1'), jaw('1'), 8 * M);
  await two('ramus of a tooth, then a count of its jaw', ram('LL5'), jaw('1'), 8 * M);
  await two('ramus of a tooth, then the tooth in a jaw with a count', ram('LL5'), sec('ram', { sel: ['LL5'], jc: { U: '', L: '2' } }), 16 * M);
  await two('sedation', anes('sd'), anes('sd'), 6 * M);
  await two('two canines of one quadrant', surg('c:UR', 'cn:UR3'), surg('c:UR', 'cn:UR4'), 6 * M);
  await two('the same canine, another one beside it', surg('c:UR', 'cn:UR3'), surg('c:UR', 'cn:UR3', 'cn:UR4'), 6 * M);
  await two('the same canine', surg('c:UR', 'cn:UR3'), surg('c:UR', 'cn:UR3'), 0);
  await two('a canine quadrant without a tooth, then two of its teeth', surg('c:UR'), surg('c:UR', 'cn:UR3', 'cn:UR4'), 0);
  await two('a wisdom quadrant with its own tariff, another one beside it', surg('w:LL'), surg('w:LL', 'w:LR'), 5 * M);
  /* a correction of the first session makes the repeat, another one ends it; the last session removed */
  { const c = await two('ramus of the second session only', {}, ram('LL5'), 8 * M), fix = async W => { const x = w.sheet(c.id, { imp: { UR6: {} } }, { prev: [], at: w.row(c.id).sg.sessions[0].at }), r = w.row(c.id), S = JSON.parse(JSON.stringify(r.sg.sessions)); S[0] = Object.assign({}, S[0], { s: Object.assign({}, x.ses.s, W) });
      const was = w.amounts(c.id, r.sg.sessions), am = w.amounts(c.id, S), q = await h.call('manager', 'surgFix', { id: c.id, n: 1, session: S[0], ...am, actual: r.sg.actual + am.actual - was.actual, prs: r.sg.prs + am.prs - was.prs, rc: 1, cnt: 2, by: 'مدیر', sendId: crypto.randomUUID() }); ok(q.ok, 'the first session corrected', q); await h.call('accountant', 'finSync', {}); };
    await fix(ram('LL5')); same(c.id, 'the first session corrected to hold the same ramus: one ramus', c.c1 + 8 * M);
    await fix(ram('LL6')); same(c.id, 'corrected to another tooth: two', c.c1 + 16 * M);
    { const v = await two('CGF, two units and then three', vip(['cgf:UR'], { 'cgf:UR': '2' }), vip(['cgf:UR'], { 'cgf:UR': '3' }), 3 * M), fixV = async W => { const r = w.row(v.id), S = JSON.parse(JSON.stringify(r.sg.sessions)); S[0].s = Object.assign({}, S[0].s, W); const was = w.amounts(v.id, r.sg.sessions), am = w.amounts(v.id, S), q = await h.call('manager', 'surgFix', { id: v.id, n: 1, session: S[0], ...am, actual: r.sg.actual + am.actual - was.actual, prs: r.sg.prs + am.prs - was.prs, rc: 1, cnt: 2, by: 'مدیر', sendId: crypto.randomUUID() }); ok(q.ok, 'the first session corrected', q); await h.call('accountant', 'finSync', {}) };
      await fixV(vip(['cgf:UR'], { 'cgf:UR': '4' })); same(v.id, 'the first session corrected to four units: four', v.c1 + 6 * M); await fixV(vip([])); same(v.id, 'its CGF taken off: the three of the second', v.c1 + 3 * M); await fixV(vip(['cgf:UR'], { 'cgf:UR': '1' })); same(v.id, 'one unit there again: three', v.c1 + 3 * M); }
    await fix(ram('LL5')); const d = await w.drop(c.id); await h.call('accountant', 'finSync', {}); ok(d.ok, 'the last session removed', d); same(c.id, 'the repeat removed: the first session with its ramus', c.c1 + 8 * M); }
  /* a re-implant on the day: the CGF of its quadrant is at half tariff, once */
  { const id = await w.file('بیمار کاشت مجدد', plan()), x = await w.record(id, { imp: { UR6: { rs: 'fail', rep: 0 } } }, false, put(vip(['cgf:UR']))); await w.toSurgery(id); const y = await w.record(id, { imp: { UR6: { rs: 'redo' } } }, true, put(vip(['cgf:UR', 'cgf:UL']))); ok(x.r.ok && y.r.ok, 'a re-implant with the CGF of its quadrant again', { x: x.r, y: y.r }); await h.call('accountant', 'finSync', {});
    same(id, 'a re-implant, the CGF of its quadrant recorded before it that day: cost, invoices and ledger are one amount'); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
