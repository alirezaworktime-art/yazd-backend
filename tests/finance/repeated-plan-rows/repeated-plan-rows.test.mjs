// repeated-plan-rows.test.mjs (server): «one tooth, one record» for the plan rows — a ramus block, a subperiosteal implant, a temporary crown (tooth or
// jaw), CGF / membrane of a quadrant recorded in two sessions of one day is billed once, with the lasting warning; the units only one session did are
// all billed. A jaw count, a sedation or an anesthesia has no tooth to tell a repeat by: both are billed, with the warning. Of a unit charged nothing
// in one session and charged in the other, the charged one is billed; a row charged nothing in both has no line and no warning. The copy a person's
// form holds is the one that stays. Fails on the code without a line for the plan rows, and on the one that billed every copy without a warning.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 900) => JSON.stringify(x).slice(0, n), M = 1e6;
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const col = (id, c) => JSON.parse(h.sql(`select ${c} v from plans where id='${id}'`)[0].v || '{}');
const setData = (id, f) => { const d = col(id, 'data'); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const nowAt = (ms = 0) => new Date(Date.now() + h.off() * 864e5 + ms).toISOString();
const ROWS = ['ram', 'sub', 'tmp', 'anes', 'vip'], BASE = 31 * M, P0 = 21 * M;
const PRICES = d => { d.s.ext.price = '1,000,000'; for (const k of ROWS) d.s[k] = { sel: [], isel: [], text: '', price: '', cnt: '', jc: { U: '', L: '' }, ip: {}, icnt: {} };
  d.s.ram.price = '8,000,000'; d.s.sub.price = '30,000,000'; d.s.tmp.price = '1,800,000'; d.s.tmp.ip = { m43d: '1', es: '2,500,000', dn: '3,000,000' }; d.s.vip.ip = { cgf: '3,000,000', mem: '4,000,000' }; d.s.anes.ip = { sd: '6,000,000', ga: '12,000,000' }; d.s.surg.ip = { c: '6,000,000', w: '5,000,000' }; };
/* a confirmed plan at those prices (mut changes them), paid and sent to surgery */
const mk = async (name, mut) => { const id = await h.add(name), m = d => { PRICES(d); if (mut) mut(d); }; await h.plan(id, name); setData(id, m);
  const q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.record.data.s = col(id, 'data').s; q.record.total = BASE + P0; q.record.data.parts = { S: BASE, P: P0 };
  q.record.data.updatedAt = nowAt(1000); q.next = 'book'; q.sendId = uuid(); await h.must('consultant', 'queueOpen', { id }); q.record.data._v = col(id, 'data').updatedAt; await h.must('consultant', 'confirm', q);
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id); await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: BASE + P0, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const put = (ses, w) => { for (const [id, x] of Object.entries(w)) ses.s[id] = Object.assign({ sel: [], isel: [], text: '', cnt: '', jc: { U: '', L: '' }, icnt: {} }, x); };
/* the first session has the two implants and an extraction of the recording, the second only its own work */
const save = async (id, name, w, second) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = nowAt(second ? 60000 : 0); q.sendId = uuid(); q.finish = !!second; q.planned = q.actual = BASE + P0; q.prs = P0; q.pm = 1;
  if (second) { q.session.imp = {}; q.session.s = {}; q.dupOk = 1; await h.call('consultant', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, name, 'surg', h.today(), tk.id); await h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون', by: 'منشی' }); }
  put(q.session, w); const r = await h.call('surgery', 'surgSave', q); if (!r.ok) ok(false, name + ': session saved', r); };
const inv = id => h.sql(`select id, by, net, lines, wkw from fin_inv where plan='${id}' and st='ok' order by no`).map(v => Object.assign(v, { L: JSON.parse(v.lines || '[]') }));
const books = async id => { await h.must('accountant', 'finSync', {}); const I = inv(id); return { net: I.reduce((a, v) => a + Number(v.net), 0), L: I.flatMap(v => v.L).filter(l => /راموس|پریوستئال|موقت|سدیشن|بیهوشی|CGF|ممبران|نهفته/.test(l.name)).map(l => [l.name, Number(l.qty), Number(l.amt)].join('|')).sort(),
  ledger: Number(h.sql(`select coalesce(sum(dr)-sum(cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b) + Number(h.sql(`select coalesce(sum(amount),0) a from pays where plan='${id}'`)[0].a),
  once: I.map(v => v.wkw || '').join('').split('یک بار حساب شد').length - 1, both: I.map(v => v.wkw || '').join('').split('هر دو حساب شد').length - 1 }; };
let n = 0; const two = async (tag, a, b, want, once, both, o = {}) => { const name = 'بیمار ' + (++n) + ' ' + tag, id = await mk(name, o.before), day = h.today(); await save(id, name, a, false); if (o.between) setData(id, o.between); await save(id, name, b, true); const x = await books(id);
  ok(x.net === BASE + want && x.ledger === x.net, `${tag}: ${want} billed, invoice and ledger`, x); ok(x.once === once && x.both === both, `${tag}: warnings — billed once ${once}, both billed ${both}`, x); return { id, name, day, x }; };
const ram = (...k) => ({ ram: { sel: k } }), tmp = (...k) => ({ tmp: { sel: k } }), vip = (k, c) => ({ vip: { isel: k, icnt: c || {} } }), jaw = c => ({ ram: { jc: { U: '', L: c } } }), anes = k => ({ anes: { isel: [k + ':on'] } });
try {
  await two('ramus', ram('LL5'), ram('LL5'), 8 * M, 1, 0);
  const R2 = await two('ramus, a second tooth beside the repeat', ram('LL5'), ram('LL5', 'LL6'), 16 * M, 1, 0);
  await two('ramus of two teeth, no repeat', ram('LL5'), ram('LL6'), 16 * M, 0, 0);
  await two('subperiosteal', { sub: { sel: ['LL5'] } }, { sub: { sel: ['LL5'] } }, 30 * M, 1, 0);
  await two('temporary crown of a tooth', tmp('UR6'), tmp('UR6'), 1.8 * M, 1, 0);
  const T = await two('temporary crowns of a tooth and a jaw, a denture beside them', tmp('UR6', '1:بالا'), tmp('UR6', '1:بالا', '2:پایین'), 7.3 * M, 2, 0);
  await two('CGF of a quadrant, two units, other quadrants beside the repeat', vip(['cgf:UR'], { 'cgf:UR': '2' }), vip(['cgf:UR', 'cgf:LL', 'mem:UR'], { 'cgf:LL': '3' }), 19 * M, 1, 0);
  await two('ramus by a jaw count', jaw('1'), jaw('1'), 16 * M, 0, 1);
  await two('ramus of a tooth, then a count of its jaw', ram('LL5'), jaw('1'), 16 * M, 0, 1);
  await two('sedation', anes('sd'), anes('sd'), 12 * M, 0, 1);
  await two('sedation, then general anesthesia', anes('sd'), anes('ga'), 18 * M, 0, 0);
  await two('ramus charged nothing, priced before the second session', ram('LL5'), ram('LL5'), 8 * M, 1, 0, { before: d => { d.s.ram.price = ''; }, between: d => { d.s.ram.price = '8,000,000'; } });
  await two('ramus priced, cleared before the second session', ram('LL5'), ram('LL5'), 8 * M, 1, 0, { between: d => { d.s.ram.price = ''; } });
  await two('impacted quadrant typed 0, priced before the second session', { surg: { isel: ['c:UR'] } }, { surg: { isel: ['c:UR'] } }, 9 * M, 1, 0, { before: d => { d.s.surg.ip['c@UR'] = '0'; }, between: d => { d.s.surg.ip['c@UR'] = '9,000,000'; } });
  await two('charged nothing in both', Object.assign(jaw('1'), anes('sd'), { sub: { sel: ['LL5'] } }), Object.assign(jaw('1'), anes('sd'), { sub: { sel: ['LL5'] } }), 0, 0, 0, { before: d => { d.s.ram.price = d.s.sub.price = ''; d.s.anes.ip = {}; } });
  /* the copy that is billed taken off by a correction: the other session's is billed, the day stays the same */
  { await h.travel(1); const g = col(R2.id, 'surg'), ses = JSON.parse(JSON.stringify(g.sessions[0])); delete ses.s.ram; const r = await h.call('manager', 'surgFix', { id: R2.id, n: 1, session: ses, actual: g.actual, prs: g.prs, by: 'مدیر', sendId: uuid() }), b = await books(R2.id);
    ok(r.ok && b.net === BASE + 16 * M && b.ledger === b.net && b.once === 0, 'the billed copy taken off: the other session\'s two teeth are billed, no warning left', { r, b }); }
  /* an accountant's form of the day, saved unchanged and then voided: the same figures, nothing billed again */
  { const v = (await h.must('accountant', 'finXlForm', { id: T.id, day: T.day })).inv[0], lines = v.lines.map(l => ({ svc: l.svc, payee: l.payee, sp: l.sp, ci: l.ci, shOnly: l.shOnly, qty: l.qty, price: l.price, amtFix: l.amt, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk, wkl: l.wkl }));
    let r = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { pays: [], id: v.id, at: v.at, day: T.day, plan: T.id, pname: v.pname, discC: v.discC, discD: v.discD, parts: v.parts, note: v.note, fr: [], lines } }), b = await books(T.id); ok(r.ok && b.net === T.x.net && b.ledger === b.net && J(b.L) === J(T.x.L), 'the accountant saves the day\'s form: the same figures', { r, b });
    const f = inv(T.id).find(x => x.by !== 'خودکار'); r = await h.call('accountant', 'finInvVoid', { iid: f && f.id, note: 'آزمون', by: 'حسابدار تست' }); b = await books(T.id); ok(r.ok && b.net === T.x.net && b.ledger === b.net && J(b.L) === J(T.x.L), 'the form voided: the same figures', { r, b }); }
  /* the form of the day holds the crown of the second session; the first session is corrected to hold it too: the form's copy stays */
  { const id = await mk('بیمار فرم', null), name = 'بیمار فرم', day = h.today(); await save(id, name, {}, false); await save(id, name, Object.assign(tmp('UR6'), vip(['cgf:UR'])), true); const was = await books(id), v = (await h.must('accountant', 'finXlForm', { id, day })).inv[0];
    let r = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { pays: [], id: v.id, at: v.at, day, plan: id, pname: v.pname, discC: v.discC, discD: v.discD, parts: v.parts, note: v.note, fr: [], lines: v.lines.map(l => ({ svc: l.svc, payee: l.payee, sp: l.sp, ci: l.ci, shOnly: l.shOnly, qty: l.qty, price: l.price, amtFix: l.amt, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk, wkl: l.wkl })) } }); ok(r.ok, 'the form of the day saved', r);
    await h.travel(1); const g = col(id, 'surg'), ses = JSON.parse(JSON.stringify(g.sessions[0])); put(ses, Object.assign(tmp('UR6'), vip(['cgf:UR']))); r = await h.call('manager', 'surgFix', { id, n: 1, session: ses, actual: g.actual, prs: g.prs, by: 'مدیر', sendId: uuid() }); const b = await books(id);
    ok(r.ok && was.net === BASE + 4.8 * M && b.net === was.net && b.ledger === b.net && J(b.L) === J(was.L), 'the copy the form holds stays; the first session\'s is not billed beside it', { r, was, b });
    /* then to three units of the CGF: the larger count, the two more beside the form */
    await h.travel(1); const g3 = col(id, 'surg'), s3 = JSON.parse(JSON.stringify(g3.sessions[0])); put(s3, vip(['cgf:UR'], { 'cgf:UR': '3' })); r = await h.call('manager', 'surgFix', { id, n: 1, session: s3, actual: g3.actual, prs: g3.prs, by: 'مدیر', sendId: uuid() }); const c = await books(id);
    ok(r.ok && c.net === was.net + 6 * M && c.ledger === c.net, 'the first session corrected to three units of it: three are billed, one in the form', { r, was, c }); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
