// plan-change-after-surgery.test.mjs (server): the plan is changed after the surgery (doctor «save», consultant «confirm» again) — a quadrant given its
// own tariff or losing it, the price of a plan row cleared, a price typed where the patient was charged nothing — and then the day's invoice is built
// again: the accountant saves the unchanged form, voids it, the manager corrects the session without a change. The recorded surgery cost does not
// follow the plan, so the invoice, the patient's ledger and the doctors' shares do not either, to the toman. A unit a correction adds is billed at the
// tariff of the plan now, as the correction moves the cost; a tooth moved to a quadrant of the same tariff keeps its amount. The tariffs a session was
// recorded at are written by the server only and not sent to the surgery and doctor logins. A unit one correction takes off leaves no trace in the next
// ones: another tooth moved onto its place brings its own record, and a unit that was charged nothing is billed when it is done again at a price.
// The steps are tried in every order: priced before or after the unit was taken off, the older or the newer of two teeth taken off, a tooth put in at another
// place in the next correction, a tooth added after the tariff was cleared. A unit charged nothing that is taken off at a price takes that price off the
// cost only (nothing was billed for it); put back, cost and invoice meet again.
// The manager's rebuild puts the plan's tariff in place of a recorded amount only where the plan has one: a row recorded at two tariffs whose price
// was cleared keeps both, and an impacted tooth is priced by the quadrant it stands in now.
// Fails on the code that read the work and its existence from the plan of today (and on the one without a line for the plan rows).
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 900) => JSON.stringify(x).slice(0, n), M = 1e6;
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const col = (id, c) => JSON.parse(h.sql(`select ${c} v from plans where id='${id}'`)[0].v || '{}'), data = id => col(id, 'data'), surg = id => col(id, 'surg');
const setData = (id, f) => { const d = data(id); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const nowAt = (ms = 1000) => new Date(Date.now() + h.off() * 864e5 + ms).toISOString(), version = id => data(id).updatedAt;
const confirm = async (id, name, d, total, P) => { const q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.record.data.s = d.s; q.record.total = total; q.record.data.parts = { S: total - P, P };
  q.record.data.updatedAt = nowAt(2000); q.next = 'book'; q.sendId = uuid(); await h.must('consultant', 'queueOpen', { id }); q.record.data._v = version(id); return h.call('consultant', 'confirm', q); };
const BASE = 31 * M, P0 = 21 * M;
const T0 = d => { d.s.ext.price = '1,000,000'; for (const k of ['ram', 'sub', 'tmp', 'anes', 'vip', 'surg']) d.s[k] = Object.assign({ sel: [], isel: [], text: '', price: '', cnt: '', jc: { U: '', L: '' }, ip: {}, icnt: {} }, d.s[k], { sel: [], isel: [], price: '', ip: {}, icnt: {} }); d.s.surg.ip = { c: '6,000,000', w: '5,000,000' }; };
const mk = async (name, mut, S) => { const id = await h.add(name); await h.plan(id, name); setData(id, d => { T0(d); mut(d); }); const r = await confirm(id, name, data(id), S + P0, P0); if (!r.ok) throw new Error(J(r));
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id); await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: S + P0, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, mut, S) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = nowAt(0); q.sendId = uuid(); q.finish = true; q.planned = S + P0; q.actual = S + P0; q.prs = P0; q.pm = 1;
  const d = { s: q.session.s }; T0(d); mut(d); q.session.rowTariffs = { rows: { ram: [1] }, teeth: { 'c:UR': ['.kc', 1] } }; /* a page can not write it */ return q };
/* the plan changed through the site: the doctor saves it, the consultant confirms it again */
const change = async (id, name, f) => { const g = await h.must('doctor', 'get', { id }), d = g.data, o = h.sql(`select total, nid from plans where id='${id}'`)[0]; f(d); d.updatedAt = nowAt(3000); d._v = version(id);
  const r = await h.call('doctor', 'save', { record: { id, name, nid: o.nid, total: o.total, data: d, healUnits: 1 }, sendId: uuid() }), c = r.ok ? await confirm(id, name, data(id), o.total, P0) : null; ok(r.ok && r.reconf && c.ok, name + ': the plan changed after the surgery and confirmed again', [r, c]); };
const inv = id => h.sql(`select id, by, net, fees, lines from fin_inv where plan='${id}' and st='ok' order by no`).map(v => Object.assign(v, { L: JSON.parse(v.lines || '[]') }));
const books = async id => { await h.must('accountant', 'finSync', {}); const g = surg(id), I = inv(id); return { cost: g.actual - g.prs, net: I.reduce((a, v) => a + Number(v.net), 0), fees: I.reduce((a, v) => a + Number(v.fees), 0),
  ledger: Number(h.sql(`select coalesce(sum(dr)-sum(cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b) + Number(h.sql(`select coalesce(sum(amount),0) a from pays where plan='${id}'`)[0].a) /* what was billed to the patient */, lines: I.flatMap(v => v.L).map(l => [l.name, Number(l.qty), Number(l.amt), Number(l.fee)].join('|')).sort() } };
const form = async (id, day) => { const v = (await h.must('accountant', 'finXlForm', { id, day })).inv[0]; return h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { pays: [], id: v.id, at: v.at, day, plan: id, pname: v.pname, discC: v.discC, discD: v.discD, parts: v.parts, note: v.note, fr: [],
  lines: v.lines.map(l => ({ svc: l.svc, payee: l.payee, sp: l.sp, ci: l.ci, shOnly: l.shOnly, qty: l.qty, price: l.price, amtFix: l.amt, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk, wkl: l.wkl })) } }); };
const fix = async (id, mut, moved) => { const g = surg(id), ses = JSON.parse(JSON.stringify(g.sessions[0])); if (mut) mut(ses.s); return h.call('manager', 'surgFix', { id, n: 1, session: ses, actual: g.actual + (moved || 0), prs: g.prs, by: 'مدیر', sendId: uuid() }); };
const setShare = a => { const s = h.sql(`select id from fin_svc where name='دندان نهفته'`)[0].id; h.sql(`select id from fin_payee where active=1 and kind='doctor'`).forEach(p => h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${s}','${p.id}',${a})`)); };
let n = 0; const record = async (tag, mut, add) => { const name = 'بیمار ' + (++n) + ' ' + tag, id = await mk(name, mut, BASE + add), r = await h.call('surgery', 'surgSave', body(id, name, mut, BASE + add)), b = r.ok ? await books(id) : {};
  ok(r.ok && b.cost === BASE + add && b.net === b.cost && b.ledger === b.cost, `${tag}: recorded, invoice and ledger = the surgery cost ${BASE + add}`, [r, b]); return { id, name, day: h.today(), b }; };
const K = '9,000,000';
try {
  const KEEP = [
    ['canine, its quadrant given its own tariff', d => { d.s.surg.isel = ['c:UR', 'cn:UR3']; }, 6 * M, d => { d.s.surg.ip['c@UR'] = K; }],
    ['canine, its quadrant given the same tariff as its own', d => { d.s.surg.isel = ['c:UR']; }, 6 * M, d => { d.s.surg.ip['c@UR'] = '6,000,000'; }],
    ['wisdom at its own tariff, cleared', d => { d.s.surg.isel = ['w:LL', 'w:UR']; d.s.surg.ip['w@LL'] = K; }, 14 * M, d => { delete d.s.surg.ip['w@LL']; }],
    ['canine at its own tariff, typed 0', d => { d.s.surg.isel = ['c:UR']; d.s.surg.ip['c@UR'] = K; }, 9 * M, d => { d.s.surg.ip['c@UR'] = '0'; }],
    ['quadrant charged nothing, priced', d => { d.s.surg.isel = ['c:UR', 'w:LL']; d.s.surg.ip['c@UR'] = '0'; }, 5 * M, d => { d.s.surg.ip['c@UR'] = K; }],
    ['ramus and subperiosteal, cleared', d => { d.s.ram.sel = ['LL5', 'LL6']; d.s.ram.price = '8,000,000'; d.s.sub.sel = ['LL4']; d.s.sub.price = '30,000,000'; }, 46 * M, d => { d.s.ram.price = ''; d.s.ram.sel = []; delete d.s.sub; }],
    ['ramus charged nothing, priced', d => { d.s.ram.sel = ['LL5']; }, 0, d => { d.s.ram.price = K; }],
    ['plan sedation, cleared', d => { d.s.anes.isel = ['sd:on']; d.s.anes.ip = { sd: '6,000,000' }; }, 6 * M, d => { d.s.anes.isel = []; d.s.anes.ip = {}; }],
    ['general anesthesia, CGF and membrane, cleared', d => { d.s.anes.isel = ['ga:on']; d.s.anes.ip = { ga: '12,000,000' }; d.s.vip.isel = ['cgf:UR', 'mem:UR']; d.s.vip.icnt = { 'cgf:UR': '2' }; d.s.vip.ip = { cgf: '3,000,000', mem: '4,000,000' }; }, 22 * M, d => { d.s.anes.ip = {}; d.s.vip.ip = {}; }],
    ['temporary crown of three kinds, cleared', d => { d.s.tmp.sel = ['UR6', 'LR6', '1:بالا', '2:پایین']; d.s.tmp.price = '1,800,000'; d.s.tmp.ip = { m43d: '1', es: '2,500,000', dn: '3,000,000' }; }, 9.1 * M, d => { d.s.tmp.price = ''; d.s.tmp.ip = {}; }],
    ['temporary crown at one price, priced by kind', d => { d.s.tmp.sel = ['1:بالا']; d.s.tmp.price = '1,800,000'; }, 1.8 * M, d => { d.s.tmp.ip = { m43d: '1', es: '2,500,000', dn: '3,000,000' }; }]];
  const D = []; setShare(2 * M); for (const [tag, mut, add, ch] of KEEP) D.push([tag, await record(tag, mut, add), ch]);
  setShare(1 * M); /* the share table of today is not the share of a recorded unit */
  ok(D[0][1].b.fees >= 2 * M && ((surg(D[0][1].id).sessions[0].rowTariffs || {}).teeth || {})['cn:UR3']?.[1] === 6 * M, 'the server writes the tariffs of the session, not the page', surg(D[0][1].id).sessions[0].rowTariffs);
  for (const role of ['surgery', 'doctor']) { const g = await h.must(role, 'get', { id: D[0][1].id }); ok(!/rowTariffs/.test(J(g, 1e7)), role + ': the recorded tariffs are not sent'); }
  for (const [tag, p, ch] of D) { await change(p.id, p.name, ch); const same = async what => { const b = await books(p.id); ok(J(b) === J(p.b), `${tag}: ${what} — cost, invoice, ledger, shares and lines stay`, { was: p.b, now: b }); };
    let r = await form(p.id, p.day); ok(r.ok, tag + ': the accountant saves the unchanged form of the day', r); await same('form saved');
    const v = inv(p.id).find(x => x.by !== 'خودکار'); if (v) { r = await h.call('accountant', 'finInvVoid', { iid: v.id, note: 'آزمون', by: 'حسابدار تست' }); ok(r.ok, tag + ': the form voided', r); await same('form voided'); }
    r = await h.call('manager', 'td1Reshare', { op: 'dry', by: 'مدیر' }); ok(r.ok, tag + ': dry run', r); }
  await h.travel(1);
  for (const [tag, p] of D) { const r = await fix(p.id), b = await books(p.id); ok(r.ok && J(b) === J(p.b), `${tag}: a correction without a change — cost, invoice, ledger, shares and lines stay`, { r, was: p.b, now: b }); }
  /* a correction that adds or moves: at the tariffs of the plan now, as the page moves the recorded cost */
  const ADD = [
    ['second canine of the quadrant given its own tariff', d => { d.s.surg.isel = ['c:UR', 'cn:UR3']; }, 6 * M, d => { d.s.surg.ip['c@UR'] = K; }, s => { s.surg.isel = ['c:UR', 'cn:UR3', 'cn:UR4']; }, 9 * M],
    ['canine corrected to another tooth of the quadrant given its own tariff', d => { d.s.surg.isel = ['c:UR', 'cn:UR3']; }, 6 * M, d => { d.s.surg.ip['c@UR'] = K; }, s => { s.surg.isel = ['c:UR', 'cn:UR4']; }, 0],
    ['canine at its own tariff, cleared, moved to a quadrant of the same tariff', d => { d.s.surg.isel = ['c:UR']; d.s.surg.ip['c@UR'] = K; }, 9 * M, d => { delete d.s.surg.ip['c@UR']; }, s => { s.surg.isel = ['c:UL']; }, 0],
    ['ramus priced 9 after 8, one more tooth', d => { d.s.ram.sel = ['LL5']; d.s.ram.price = '8,000,000'; }, 8 * M, d => { d.s.ram.price = K; }, s => { s.ram.sel = ['LL5', 'LL6']; }, 9 * M],
    ['ramus cleared, one more tooth', d => { d.s.ram.sel = ['LL5']; d.s.ram.price = '8,000,000'; }, 8 * M, d => { d.s.ram.price = ''; }, s => { s.ram.sel = ['LL5', 'LL6']; }, 0],
    ['ramus charged nothing, priced, one more tooth', d => { d.s.ram.sel = ['LL5']; }, 0, d => { d.s.ram.price = K; }, s => { s.ram.sel = ['LL5', 'LL6']; }, 9 * M]];
  for (const [tag, mut, add, ch, sesMut, moved] of ADD) { const p = await record(tag, mut, add); await change(p.id, p.name, ch); await h.travel(1);
    for (const [t, m, by] of [['corrected', sesMut, moved], ['corrected again without a change', null, 0]]) { const r = await fix(p.id, m, by), b = await books(p.id); ok(r.ok && b.cost === BASE + add + moved && b.net === b.cost && b.ledger === b.cost, `${tag}: ${t} — invoice and ledger = the cost ${BASE + add + moved}`, { r, b }); } }
  /* one correction takes a unit off, a later one puts it (or another tooth) there: [step, change, what the correction moves the cost by, by how much the
     invoice is over the cost after it: a unit taken off at another price than it was recorded at, or a tooth without a plan tariff at the list price (owner, 2026-12-14)] */
  const ownUR = d => { d.s.surg.ip['c@UR'] = K; }, sel = (...k) => s => { s.surg.isel = k; }, ram = (...k) => s => { s.ram.sel = k; }, lock = d => h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: d } });
  const D1 = [['plan', ownUR], ['fix', sel('c:UR', 'cn:UR3', 'cn:UR4'), 9 * M], ['fix', sel('c:UR', 'cn:UR3'), -9 * M], ['fix', sel('c:UR', 'cn:UR4'), 0], ['fix', null, 0]];
  const LIST = Number(h.sql("select price from fin_svc where name='دندان نهفته'")[0].price), kind = (k, v) => d => { d.s.surg.ip[k] = v; }, cg = (...k) => s => { s.vip.isel = k; }, ga = (...k) => s => { s.anes.isel = k; };
  const STEPS = [
    ['ramus charged nothing, priced, taken off, put back', ram('LL5'), null, 0, [['plan', d => { d.s.ram.price = K; }], ['fix', ram(), -9 * M, 9 * M], ['fix', null, 0, 9 * M], ['fix', ram('LL5'), 9 * M], ['fix', null, 0]]],
    ['one of two ramus charged nothing, priced, taken off, put back, in a closed period', ram('LL5', 'LL6'), null, 0, [['plan', d => { d.s.ram.price = K; }], ['fix', ram('LL5'), -9 * M, 9 * M], ['fix', ram('LL5', 'LL6'), 9 * M]], 1],
    ['quadrant typed 0, priced, taken off, put back', sel('c:UR', 'cn:UR3'), d => { d.s.surg.ip['c@UR'] = '0'; }, 0, [['plan', ownUR], ['fix', sel(), -9 * M, 9 * M], ['fix', sel('c:UR', 'cn:UR3'), 9 * M]]],
    ['CGF charged nothing, priced, taken off, put back', cg('cgf:UR'), null, 0, [['plan', d => { d.s.vip.ip = { cgf: K }; }], ['fix', cg(), -9 * M, 9 * M], ['fix', cg('cgf:UR'), 9 * M]]],
    ['anesthesia charged nothing, priced, taken off, put back', ga('ga:on'), null, 0, [['plan', d => { d.s.anes.ip = { ga: K }; }], ['fix', ga(), -9 * M, 9 * M], ['fix', ga('ga:on'), 9 * M]]],
    ['canine, the kind cleared, a canine of another quadrant added', sel('c:UR', 'cn:UR3'), null, 6 * M, [['plan', kind('c', '')], ['fix', sel('c:UR', 'cn:UR3', 'c:UL', 'cn:UL3'), 0, LIST], ['fix', sel('c:UR', 'cn:UR3'), 0]]],
    ['the same, the new tooth first in the list, in a closed period', sel('c:UR', 'cn:UR3'), null, 6 * M, [['plan', kind('c', '')], ['fix', sel('c:UL', 'cn:UL3', 'c:UR', 'cn:UR3'), 0, LIST]], 1],
    ['wisdom, the kind cleared, one of another quadrant added', sel('w:UR'), null, 5 * M, [['plan', kind('w', '')], ['fix', sel('w:UR', 'w:LL'), 0, LIST], ['fix', null, 0, LIST]]],
    ['a second canine added at 9, the first at 6 taken off, put back', sel('c:UR', 'cn:UR3'), null, 6 * M, [['plan', ownUR], ['fix', sel('c:UR', 'cn:UR3', 'cn:UR4'), 9 * M], ['fix', sel('c:UR', 'cn:UR4'), -9 * M], ['fix', null, 0], ['fix', sel('c:UR', 'cn:UR3', 'cn:UR4'), 9 * M]]],
    ['a second canine added at 6, the first at 9 taken off, in a closed period', sel('c:UR', 'cn:UR3'), kind('c', K), 9 * M, [['plan', kind('c@UR', '6,000,000')], ['fix', sel('c:UR', 'cn:UR3', 'cn:UR4'), 6 * M], ['fix', sel('c:UR', 'cn:UR4'), -6 * M]], 1],
    ['a wisdom tooth of another quadrant added at its own 9, the first at 5 taken off', sel('w:UR'), null, 5 * M, [['plan', d => { kind('w', K)(d); kind('w@LL', K)(d); }], ['fix', sel('w:UR', 'w:LL'), 9 * M], ['fix', sel('w:LL'), -9 * M]]],
    ['canine at 6 taken off at 9, another of the quadrant put in at 9', sel('c:UR', 'cn:UR3'), null, 6 * M, [['plan', ownUR], ['fix', sel(), -9 * M, 3 * M], ['fix', sel('c:UR', 'cn:UR4'), 9 * M]]],
    ['wisdom at 5 and 8, both taken off, the newer put back', sel('w:UR'), null, 5 * M, [['plan', kind('w', '8,000,000')], ['fix', sel('w:UR', 'w:UL'), 8 * M], ['fix', sel(), -16 * M, 3 * M], ['fix', sel('w:UL'), 8 * M]]],
    ['the accountant\'s form holds a tooth at its quadrant\'s own tariff, corrected to a quadrant of the same tariff, the form voided', sel('c:UR', 'cn:UR3'), kind('c@UR', '6,000,000'), 6 * M, [['form'], ['fix', sel('c:UL', 'cn:UL3'), 0], ['void'], ['fix', null, 0]]],
    ['a second canine added at the quadrant\'s own tariff, taken off, the first corrected to its place', sel('c:UR', 'cn:UR3'), null, 6 * M, D1],
    ['the same in a closed period', sel('c:UR', 'cn:UR3'), null, 6 * M, D1, 1],
    ['wisdom to a quadrant of its own tariff and back, that tariff cleared, there again', sel('w:UR'), null, 5 * M, [['plan', d => { d.s.surg.ip['w@LL'] = K; }], ['fix', sel('w:LL'), 4 * M], ['fix', sel('w:UR'), -4 * M], ['plan', d => { delete d.s.surg.ip['w@LL']; }], ['fix', sel('w:LL'), 0]]],
    ['ramus charged nothing, taken off, priced, done again', ram('LL5'), null, 0, [['fix', ram(), 0], ['plan', d => { d.s.ram.price = K; }], ['fix', ram('LL5'), 9 * M], ['fix', null, 0]]],
    ['one of two ramus charged nothing taken off, priced, done again', ram('LL5', 'LL6'), null, 0, [['fix', ram('LL5'), 0], ['plan', d => { d.s.ram.price = K; }], ['fix', ram('LL5', 'LL6'), 9 * M], ['fix', ram('LL5'), -9 * M]]],
    ['quadrant typed 0, taken off, priced, done again', sel('c:UR'), d => { d.s.surg.ip['c@UR'] = '0'; }, 0, [['fix', sel(), 0], ['plan', ownUR], ['fix', sel('c:UR'), 9 * M]]],
    ['quadrant typed 0, priced, corrected to another tooth of it', sel('c:UR', 'cn:UR3'), d => { d.s.surg.ip['c@UR'] = '0'; }, 0, [['plan', ownUR], ['fix', sel('c:UR', 'cn:UR4'), 0]]]];
  for (const [tag, on, price, add, steps, closed] of STEPS) { const p = await record(tag, d => { if (price) price(d); on(d.s); }, add); let cost = BASE + add; await h.travel(1);
    for (const [i, [what, f, by = 0, over = 0]] of steps.entries()) { if (what === 'plan') { await change(p.id, p.name, f); if (closed) await lock(p.day); continue; }
      const r = what === 'form' ? await form(p.id, p.day) : what === 'void' ? await h.call('accountant', 'finInvVoid', { iid: inv(p.id).find(x => x.by !== 'خودکار').id, note: 'آزمون', by: 'حسابدار تست' }) : await fix(p.id, f, by), b = await books(p.id);
      cost += by; ok(r.ok && b.cost === cost && b.net === cost + over && b.ledger === b.net, `${tag}: step ${i + 1} — invoice and ledger = the cost ${cost}${over ? ' + ' + over : ''}`, { r, b, T: surg(p.id).sessions[0].rowTariffs }); }
    if (closed) await lock(''); }
  /* the same-day edit counts the whole session again at the plan of now: the invoice follows the cost */
  for (const [tag, mut, add, ch, now] of [['same-day edit, quadrant given its own tariff', d => { d.s.surg.isel = ['c:UR']; }, 6 * M, d => { d.s.surg.ip['c@UR'] = K; }, 9 * M], ['same-day edit, ramus cleared', d => { d.s.ram.sel = ['LL5']; d.s.ram.price = '8,000,000'; }, 8 * M, d => { d.s.ram.price = ''; }, 0]]) {
    const p = await record(tag, mut, add); await change(p.id, p.name, ch); const r = await h.call('surgery', 'surgEdit', Object.assign(body(p.id, p.name, mut, BASE + now), { n: 1 })), b = await books(p.id); ok(r.ok && b.cost === BASE + now && b.net === b.cost && b.ledger === b.cost, `${tag}: invoice and ledger = the cost counted again ${BASE + now}`, { r, b }); }
  /* the manager's rebuild (last: it goes over every patient) */
  { const cgf = v => d => { d.s.vip.ip = { cgf: v }; }, R = [
      ['ramus at 8 and 9, cleared', d => { d.s.ram.sel = ['LL5']; d.s.ram.price = '8,000,000'; }, 8 * M, d => { d.s.ram.price = K; }, ram('LL5', 'LL6'), 9 * M, d => { d.s.ram.price = ''; }, 0],
      ['CGF one at 3 and two at 4, cleared', d => { d.s.vip.isel = ['cgf:UR']; cgf('3,000,000')(d); }, 3 * M, cgf('4,000,000'), s => { s.vip.icnt = { 'cgf:UR': '3' }; }, 8 * M, d => { d.s.vip.ip = {}; }, 0],
      ['wisdom at 5 and 7, the kind cleared', d => { d.s.surg.isel = ['w:UR']; }, 5 * M, d => { d.s.surg.ip.w = '7,000,000'; }, sel('w:UR', 'w:LL'), 7 * M, d => { delete d.s.surg.ip.w; }, 0],
      ['two canines of a quadrant at its own 9 and 7, cleared', d => { d.s.surg.isel = ['c:UR', 'cn:UR3']; d.s.surg.ip['c@UR'] = K; }, 9 * M, d => { d.s.surg.ip['c@UR'] = '7,000,000'; }, sel('c:UR', 'cn:UR3', 'cn:UR4'), 7 * M, d => { delete d.s.surg.ip['c@UR']; }, 0],
      ['canine at its quadrant\'s own 6 corrected to another quadrant at 6, the first one raised', d => { d.s.surg.isel = ['c:UR', 'cn:UR3']; d.s.surg.ip['c@UR'] = '6,000,000'; }, 6 * M, null, sel('c:UL', 'cn:UL3'), 0, ownUR, 0],
      ['two canines at a quadrant\'s own 6, one corrected to another quadrant, the first one raised', d => { d.s.surg.isel = ['c:UR', 'cn:UR3', 'cn:UR4']; d.s.surg.ip['c@UR'] = '6,000,000'; }, 12 * M, null, sel('c:UR', 'cn:UR3', 'c:UL', 'cn:UL4'), 0, ownUR, 3 * M],
      ['canine at the kind\'s 6 corrected to a quadrant of its own 6, the kind raised', d => { d.s.surg.isel = ['c:UR', 'cn:UR3']; d.s.surg.ip['c@UL'] = '6,000,000'; }, 6 * M, null, sel('c:UL', 'cn:UL3'), 0, kind('c', K), 0],
      ['wisdom at 5 and 7, the plan still at 7', d => { d.s.surg.isel = ['w:UR']; }, 5 * M, kind('w', '7,000,000'), sel('w:UR', 'w:LL'), 7 * M, null, 2 * M],
      ['ramus at 8 and 9, the plan still at 9', d => { d.s.ram.sel = ['LL5']; d.s.ram.price = '8,000,000'; }, 8 * M, d => { d.s.ram.price = K; }, ram('LL5', 'LL6'), 9 * M, null, 1 * M]], P = [];
    for (const [tag, mut, add, up, on, by, clear, rebuilt] of R) { const p = await record(tag, mut, add); if (up) await change(p.id, p.name, up); await h.travel(1); const r = await fix(p.id, on, by); if (clear) await change(p.id, p.name, clear); const b = await books(p.id); ok(r.ok && b.cost === BASE + add + by && b.net === b.cost && (by || b.fees === p.b.fees), tag + (by ? ': billed at both tariffs' : ': corrected, amount and shares stay'), { r, b }); P.push([tag, p, b, rebuilt]); }
    const r = await h.call('manager', 'td1Reshare', { op: 'run', by: 'مدیر' }); ok(r.ok, 'the manager\'s rebuild', r);
    for (const [tag, p, was, by] of P) { const b = await books(p.id); ok(b.net === was.net + by && b.ledger === b.net && b.cost === was.cost, `${tag}: after the rebuild ${by ? 'every unit at the plan tariff' : 'the recorded amounts stay'} (${was.net + by})`, { was, now: b }); } }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
