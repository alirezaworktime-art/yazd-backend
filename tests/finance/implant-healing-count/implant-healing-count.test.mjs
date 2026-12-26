// implant-healing-count.test.mjs (server): healing by the number of implant units for every implant patient, and the two counts of a surgery session (owner, 2026-12-23).
// Plan 4 implants (3 cover + 1 healing), healing 1,000,000, uncovery 600,000. Counted healing (imp.ip.hlm + ses.hlr), typed uncovery (ses.ucn), the change after the
// session (surgCounts) by reception / assistant / manager with exact cost, invoice, difference and history; cost versus deposit; doctor's uncovery share; re-implant half;
// two sessions; correction and delete; 5% cash and general discount; closed day; repeated send; type change; mark lock; old plans and old pages.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const getData = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
const setData = (id, f) => { const d = getData(id); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`) };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}');
const row = id => h.sql(`select queue, settle from plans where id='${id}'`)[0];
const HP = 1000000, UP = 600000, BASE = 50000000, K4 = ['UR3', 'UR1', 'UL1', 'UL3'], HT = { UR3: 'heal', UR1: 'cover', UL1: 'cover', UL3: 'cover' };
const mk = async (nm, ip, o = {}) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  setData(id, d => { d.pay.unc = String(UP); if (!o.pay) { d.pay.cash = ''; d.pay.disc = ''; } Object.assign(d.pay, o.pay || {}); d.s.imp.sel = K4.slice(); d.s.imp.jc = {}; if (d.s.ovd) d.s.ovd.sel = []; if (d.s.aox) d.s.aox.sel = [];
    d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); delete d.s.imp.ip.hlc; delete d.s.imp.ip.hlm; Object.assign(d.s.imp.ip, ip || {}) });
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
/* a session of the teeth K; x: session fields; the amount as the page works it out is given (add) */
const body = (id, nm, add, x = {}, o = {}) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)), K = o.K || K4; delete q.action;
  Object.assign(q.session, { at: new Date(Date.now() + h.off() * 864e5).toISOString(), st: {}, fu: [], ucv: 1 }); q.sendId = uuid(); q.finish = o.finish !== false; q.session.s.ext.sel = [];
  q.session.s.imp = Object.assign({}, q.session.s.imp, { sel: K, jc: {} }); if (q.session.s.ovd) q.session.s.ovd = Object.assign({}, q.session.s.ovd, { sel: [] }); q.session.imp = {};
  K.forEach(k => { q.session.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: (o.HT || HT)[k], hs: '', rs: (o.redo || []).includes(k) ? 'redo' : 'new' }; if ((o.redo || []).includes(k)) Object.assign(q.session.imp[k], { ri: 1, rp: 0 }) }); if (o.redo) q.session.rh = 1;
  delete q.session.hl; delete q.session.hlk; Object.assign(q.session, x); q.pm = 1; if (o.cnt !== 0) q.cnt = o.redo ? 2 : 1; /* a re-implant by an earlier rule is refused from a page below 2 */ q.cq = 0; q.planned = T(id); q.actual = BASE + add; return q };
const save = (id, nm, add, x, o) => h.call('surgery', 'surgSave', body(id, nm, add, x, o));
const inv = (id, re) => { const L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) if (re.test(l.name)) L.push(l.name + '×' + Number(l.qty) + '@' + Number(l.price)); return L.sort().join(' ') };
const HE = /هیلینگ/, UN = /^آنکاوری/, hist = id => h.sql(`select title, detail, user, role from events where plan='${id}' and kind='surgCounts' order by at`);
const cnt = (role, id, n, x) => h.call(role, 'surgCounts', { id, n, by: 'کاربر', sendId: uuid(), ...x });
const REFRESH = 'صفحه را تازه کنید و دوباره ثبت کنید.', NEW = { hlc: '1', hlm: 'c' }, HLR = { hlr: 1, hl: 4 };
let r, g, id, nm;
try {
  /* 1. an ordinary plan, automatic counts: 4 healings (cover bases too), 3 uncoveries */
  nm = 'بیمار شمارش یک'; id = await mk(nm, NEW); r = await save(id, nm, 4 * HP + 3 * UP, HLR); g = sg(id);
  ok(r.ok && g.actual === BASE + 4 * HP + 3 * UP && g.sessions[0].hl === 4 && g.sessions[0].hlr === 1 && !g.sessions[0].hlk, 'automatic: 4 healings kept with the amount', { r, g: { a: g.actual, hl: g.sessions && g.sessions[0].hl } });
  ok(inv(id, HE) === 'هیلینگ×4@1000000' && inv(id, UN) === 'آنکاوری×3@600000', 'automatic: invoice «هیلینگ» × 4 (its own service) and «آنکاوری» × 3', [inv(id, HE), inv(id, UN)]);
  ok(h.sql(`select count(*) n from fin_svc where name='هیلینگ' and cat='s' and rule='clinic' and active=1`)[0].n === 1, 'the service «هیلینگ» exists once');
  const total0 = g.actual, diff0 = g.diff, due0 = h.tasks(id).filter(t => /unc|آنکاوری/.test(t.kind + t.title)).length;
  { h.sql(`insert or replace into fin_fee (svc,payee,amount) select s.id, p.id, 100000 from fin_svc s, fin_payee p where s.name='هیلینگ' and p.kind='doctor'`); r = await cnt('staff', id, 1, { hl: 3 }); r = await cnt('manager', id, 1, { hl: null });
    const L = h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines)).filter(l => HE.test(l.name) || UN.test(l.name));
    ok(r.ok && L.length === 2 && L.every(l => l.ci === 1 && l.pname === 'کلینیک' && !l.sp && !l.fee), '«هیلینگ» as a cost: the clinic\'s, no doctor and no share although the table has one', L); h.sql(`delete from events where plan='${id}' and kind='surgCounts'`); }
  /* 2. reception changes both later */
  r = await cnt('staff', id, 1, { uc: 5, hl: 2, delta: 2 * UP - 2 * HP }); g = sg(id);
  ok(r.ok && r.d === 2 * UP - 2 * HP && g.actual === total0 + 2 * UP - 2 * HP && g.diff === diff0 + 2 * UP - 2 * HP && g.sessions[0].ucn === 5 && g.sessions[0].hl === 2, 'reception: uncovery 3 → 5, healing 4 → 2: cost and difference move by exactly −800,000', { r, a: g.actual, total0, d: g.diff });
  ok(inv(id, HE) === 'هیلینگ×2@1000000' && inv(id, UN) === 'آنکاوری×5@600000', 'reception: the invoice follows', [inv(id, HE), inv(id, UN)]);
  { const E = hist(id); ok(E.length === 1 && E[0].user === 'کاربر' && E[0].role === 'staff' && /آنکاوری از ۳ به ۵/.test(E[0].detail) && /هیلینگ از ۴ به ۲/.test(E[0].detail) && /۸۰۰٬۰۰۰/.test(E[0].detail) && g.sessions[0].edited.by === 'کاربر', 'history: who, before, after, amount', E); }
  ok(h.tasks(id).filter(t => /unc|آنکاوری/.test(t.kind + t.title)).length === due0, 'the uncovery works are untouched');
  /* a repeated send, the same numbers again, bad numbers, a stale page, a role without the right */
  { const q = { id, n: 1, uc: 1, by: 'کاربر', sendId: uuid() }; const [a, b] = [await h.call('surgery', 'surgCounts', q), await h.call('surgery', 'surgCounts', q)]; g = sg(id); ok(a.ok && b.ok && g.actual === total0 - 2 * UP - 2 * HP && hist(id).length === 2, 'the assistant changes it too; the same send twice counts once', { a, b, g: g.actual, total0 }); }
  r = await cnt('manager', id, 1, { uc: 1, hl: 2 }); ok(r.ok && r.same && hist(id).length === 2, 'the same numbers: nothing recorded', r);
  for (const v of [100, -1, 'x', 1.5, '']) { r = await cnt('staff', id, 1, { uc: v }); ok(!r.ok && /۰ تا ۹۹/.test(r.error), 'refused: ' + J(v), r) }
  r = await cnt('staff', id, 1, { uc: 2, seen: { s: ['x|'] } }); ok(!r.ok, 'a stale page is refused', r); r = await cnt('accountant', id, 1, { uc: 2 }); ok(!r.ok, 'the accountant has no right to it', r); r = await cnt('consultant', id, 1, { uc: 1, hl: 2 }); ok(r.ok, 'the consultant may change it', r);
  { const w = await Promise.all([cnt('staff', id, 1, { uc: 7 }), cnt('surgery', id, 1, { uc: 9 })]); g = sg(id); const u = g.sessions[0].ucn; ok([7, 9].includes(u) && g.actual === total0 - 2 * HP + (u - 3) * UP, 'two people at once: the amount fits the number kept', { w, u, a: g.actual }); }
  r = await cnt('manager', id, 1, { uc: null, hl: null }); g = sg(id); ok(r.ok && g.actual === total0 && g.sessions[0].ucn === undefined && g.sessions[0].hl === 4 && inv(id, HE) === 'هیلینگ×4@1000000', 'back to automatic: the first amount exactly', { r, a: g.actual });
  /* a cost is not returnable */
  r = await h.call('staff', 'hlReturn', { id, op: 'info' }); ok(r.ok && !r.n, 'cost: no return card', r); r = await h.call('staff', 'hlReturn', { id, n: 1, by: 'پ', sendId: uuid() }); ok(!r.ok && /هزینه/.test(r.error) && sg(id).actual === total0, 'cost: a return is refused with a clear message', r);
  /* the mark and the type of healing are locked now */
  for (const [k, v] of [['hlc', '0'], ['hlm', 'd']]) { const x = h.sql(`select name, nid, total from plans where id='${id}'`)[0], d = getData(id); d.s.imp.ip[k] = v; d._v = d.updatedAt; d.updatedAt = new Date(Date.now() + h.off() * 864e5 + 5000).toISOString();
    r = await h.call('consultant', 'save', { record: { id, name: x.name, nid: x.nid, total: Number(x.total), data: d }, sendId: uuid(), next: '' }); ok(!r.ok && /هیلینگ/.test(r.error || '') && getData(id).s.imp.ip[k] !== v, 'locked after a session: ' + k, r) }

  /* 3. the surgery day with typed counts; two sessions; a deposit plan */
  nm = 'بیمار شمارش دو'; id = await mk(nm, { hlc: '1', hlm: 'd' }); r = await save(id, nm, 2 * HP + 5 * UP, { hlr: 1, hl: 2, ucn: 5 }, { K: ['UR3', 'UR1'], finish: false }); g = sg(id);
  ok(r.ok && g.actual === BASE + 2 * HP + 5 * UP && inv(id, HE) === 'هیلینگ امانی×2@1000000' && inv(id, UN) === 'آنکاوری×5@600000', 'deposit plan, typed uncovery 5: amount and invoice («هیلینگ امانی»)', { r, a: g.actual, i: [inv(id, HE), inv(id, UN)] });
  await h.must('staff', 'toSurgery', { id });
  { const q = body(id, nm, 2 * HP + 5 * UP + 3 * HP + 2 * UP, { hlr: 1, hl: 3 }, { K: ['UL1', 'UL3'] }); q.session.n = 2; q.session.at = new Date(Date.now() + h.off() * 864e5 + 6e4).toISOString(); q.dupOk = 1; r = await h.call('surgery', 'surgSave', q); g = sg(id); }
  ok(r.ok && g.sessions.length === 2 && g.actual === BASE + 5 * HP + 7 * UP, 'second session with its own counts', { r, a: g.actual, n: (g.sessions || []).length });
  r = await h.call('staff', 'hlReturn', { id, op: 'info' }); ok(r.n === 5 && r.p === HP, 'deposit: 5 healings can come back', r);
  r = await h.call('staff', 'hlReturn', { id, n: 4, by: 'پ', sendId: uuid() }); ok(r.ok && r.amount === 4 * HP, 'deposit: 4 returned', r);
  r = await cnt('staff', id, 1, { hl: 0 }); ok(!r.ok, 'deposit: the count cannot go below the healings returned', r); r = await cnt('staff', id, 2, { hl: 2 }); ok(r.ok && r.d === -HP, 'deposit: down to the returned ones is allowed, exact', r);

  /* a number changed by reception while the assistant has the next session open: the open sheet's amount takes the change in */
  nm = 'بیمار برگه‌ی باز'; id = await mk(nm, NEW); await save(id, nm, 2 * HP + UP, { hlr: 1, hl: 2 }, { K: ['UR3', 'UR1'], finish: false }); await h.must('staff', 'toSurgery', { id });
  { const seen = { s: sg(id).sessions.map(x => (x.savedAt || '') + '|') }; r = await cnt('staff', id, 1, { hl: 1, uc: 4 }); ok(r.ok && r.d === 3 * UP - HP, 'changed while the next session is open', r);
    const q = body(id, nm, 4 * HP + 3 * UP, { hlr: 1, hl: 2 }, { K: ['UL1', 'UL3'] }); q.seen = seen; q.session.n = 2; q.session.at = new Date(Date.now() + h.off() * 864e5 + 6e4).toISOString(); q.dupOk = 1; r = await h.call('surgery', 'surgSave', q);
    ok(r.ok && sg(id).actual === BASE + 3 * HP + 6 * UP, 'the open sheet saved after it: the change is in the amount', { r, a: sg(id).actual, want: BASE + 3 * HP + 6 * UP }); }

  /* 4. a session's correction and delete */
  nm = 'بیمار شمارش سه'; id = await mk(nm, NEW); await save(id, nm, 4 * HP + 3 * UP, HLR); const a3 = sg(id).actual;
  { const q = body(id, nm, 6 * HP + 1 * UP, { hlr: 1, hl: 6, ucn: 1 }); q.n = 1; r = await h.call('manager', 'surgFix', q); g = sg(id); ok(r.ok && g.actual === BASE + 6 * HP + UP && g.sessions[0].ucn === 1 && g.sessions[0].hl === 6 && inv(id, HE) === 'هیلینگ×6@1000000' && inv(id, UN) === 'آنکاوری×1@600000', 'file correction with typed counts', { r, a: g.actual, i: [inv(id, HE), inv(id, UN)] }); }
  { const q = body(id, nm, a3 - BASE, HLR); q.n = 1; q.seen = undefined; r = await h.call('surgery', 'surgEdit', q); g = sg(id); ok(r.ok && g.sessions.length === 1 && g.actual === a3 && inv(id, HE) === 'هیلینگ×4@1000000' && inv(id, UN) === 'آنکاوری×3@600000', 'same-day edit back to automatic', { r, a: g.actual, i: [inv(id, HE), inv(id, UN)] }); }
  { const q = body(id, nm, 3 * UP, {}); q.n = 1; r = await h.call('surgery', 'surgEdit', q); ok(!r.ok && /تازه کنید/.test(r.error) && sg(id).actual === a3, 'an older page (no counts) is asked to refresh; the recorded session stays', r); }

  /* 5. an older page on a new-rule plan; typed counts out of range; a session charged by count on a plan that is not */
  nm = 'بیمار شمارش چهار'; id = await mk(nm, NEW); r = await save(id, nm, 3 * UP, {}, { cnt: 0 }); ok(!r.ok && /تازه کنید/.test(r.error) && !(sg(id).sessions || []).length, 'older page: nothing recorded', r);
  r = await save(id, nm, 0, { hlr: 1, hl: 120 }); ok(!r.ok && /۰ تا ۹۹/.test(r.error), 'healing 120 refused', r); r = await save(id, nm, 0, { ...HLR, ucn: 100 }); ok(!r.ok && /۰ تا ۹۹/.test(r.error), 'uncovery 100 refused', r);
  nm = 'بیمار بی‌تیک'; id = await mk(nm, { hlc: '0', hlm: 'c' }); r = await save(id, nm, 4 * HP, HLR); ok(!r.ok, 'unticked plan: a healing count is refused', r); r = await save(id, nm, 3 * UP, {}); g = sg(id); ok(r.ok && g.actual === BASE + 3 * UP && !inv(id, HE), 'unticked plan: nothing for healing', { r, a: g.actual, i: inv(id, HE) }); r = await cnt('staff', id, 1, { hl: 2 }); ok(!r.ok, 'unticked plan: healing cannot be added after', r);
  /* a signed plan without the mark: exactly as before; its uncovery may be typed */
  nm = 'بیمار امضاشده قدیمی'; id = await mk(nm, null); r = await save(id, nm, 3 * UP, {}, { cnt: 0 }); g = sg(id); ok(r.ok && g.actual === BASE + 3 * UP && !inv(id, HE) && g.sessions[0].hl === undefined, 'signed plan without a mark: no healing, same amount', { r, a: g.actual, s: g.sessions && g.sessions[0].hl });
  r = await cnt('staff', id, 1, { uc: 4, delta: UP }); ok(r.ok && sg(id).actual === BASE + 4 * UP, 'its uncovery count can still be changed', r);

  /* 6. re-implant: UR1 (cover) again — its healing and uncovery at half */
  nm = 'بیمار کاشت مجدد'; id = await mk(nm, NEW); r = await save(id, nm, 3.5 * HP + 2.5 * UP, HLR, { redo: ['UR1'] }); g = sg(id); const a6 = g.actual;
  { const t = [...inv(id, HE).matchAll(/×(\d+)@(\d+)/g)].reduce((a, m) => a + m[1] * m[2], 0), u = [...inv(id, /آنکاوری/).matchAll(/×(\d+)@(\d+)/g)].reduce((a, m) => a + m[1] * m[2], 0); ok(r.ok && t === 3.5 * HP && u === 2.5 * UP, 're-implant: the invoice has one healing and one uncovery at half', { r, i: [inv(id, HE), inv(id, /آنکاوری/)] }); }
  r = await cnt('staff', id, 1, { hl: 1, uc: 1 }); g = sg(id); ok(r.ok && r.d === (0.5 - 3.5) * HP + (0.5 - 2.5) * UP && g.actual === a6 + r.d, 're-implant: one of each left, at half', r);
  r = await cnt('staff', id, 1, { hl: 0, uc: 0 }); ok(r.ok && sg(id).actual === BASE && !inv(id, HE) && !inv(id, /آنکاوری/), 're-implant: none left → the amount without them', { r, a: sg(id).actual, i: [inv(id, HE), inv(id, /آنکاوری/)] });

  /* 7. a second session taken back («حذف جلسه‌ی تکراری»): its counts go with it */
  nm = 'بیمار حذف جلسه'; id = await mk(nm, NEW); await save(id, nm, 2 * HP + UP, { hlr: 1, hl: 2 }, { K: ['UR3', 'UR1'], finish: false }); const a8 = sg(id).actual; await h.must('staff', 'toSurgery', { id });
  { const q = body(id, nm, 2 * HP + UP + 3 * HP + 9 * UP, { hlr: 1, hl: 3, ucn: 9 }, { K: ['UL1', 'UL3'] }); q.session.n = 2; q.session.at = new Date(Date.now() + h.off() * 864e5 + 6e4).toISOString(); q.dupOk = 1; r = await h.call('surgery', 'surgSave', q); ok(r.ok && sg(id).actual === a8 + 3 * HP + 9 * UP, 'a second session, uncovery typed 9', r);
    await cnt('staff', id, 2, { hl: 2 }); r = await h.call('manager', 'surgDrop', { id, n: 2, why: 'تکراری', by: 'مدیر', sendId: uuid() }); g = sg(id); ok(r.ok && g.sessions.length === 1 && g.actual === a8 && inv(id, HE) === 'هیلینگ×2@1000000' && inv(id, UN) === 'آنکاوری×1@600000', 'taken back: the amount and invoice of the first session alone', { r, a: g.actual, a8, i: [inv(id, HE), inv(id, UN)] }); }

  /* 8. the doctor's uncovery share: one per base really uncovered, whatever number the patient is charged */
  { const pay = w => h.sql(`select id from fin_payee where name like '%${w}%'`)[0].id, U = h.sql("select id from fin_svc where name='بستن هیلینگ'")[0].id, alv = pay('علوی'); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${U}','${alv}',200000)`); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: '' } });
    const fees = i => h.sql(`select lines from fin_inv where plan='${i}' and st='ok'`).flatMap(v => JSON.parse(v.lines || '[]')).filter(l => /^(آنکاوری|بستن هیلینگ)/.test(l.name)).reduce((a, l) => a + (Number(l.fee) || 0), 0), F = {};
    for (const [tag, x, later] of [['auto', HLR, null], ['typed', { ...HLR, ucn: 8 }, null], ['later', HLR, 0]]) { const m = 'بیمار سهم ' + tag, i = await mk(m, NEW); await save(i, m, 4 * HP + (x.ucn || 3) * UP, x); if (later != null) await cnt('staff', i, 1, { uc: later }); F[tag] = { i, day: fees(i), tasks: h.tasks(i).filter(t => t.kind === 'uncover').map(t => t.info).join() } }
    ok(['auto', 'typed', 'later'].every(k => F[k].day === 0) && F.auto.tasks && F.typed.tasks === F.auto.tasks && F.later.tasks === F.auto.tasks, 'the surgery day pays no uncovery share and books the same three bases', F);
    await h.travel(1); for (const k of ['auto', 'typed', 'later']) { for (const t of h.tasks(F[k].i).filter(t => t.kind === 'uncover' && !t.done)) await h.must('staff', 'taskDone', { id: t.id, how: 'did', note: '', by: 'منشی' }); F[k].fee = fees(F[k].i) }
    ok(['auto', 'typed', 'later'].every(k => F[k].fee === 600000), 'the uncovery day pays 3 shares in all three files', F);
    await cnt('staff', F.auto.i, 1, { uc: 1 }); ok(fees(F.auto.i) === 600000, 'a number changed after the uncovery leaves the share', fees(F.auto.i)) }

  /* 9. treatment type changed on an agreed plan: the healing by units stays in the total (every type has it) */
  nm = 'بیمار تغییر نوع'; id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const t9 = T(id);
  setData(id, d => { d.h.iOnly = 1; d.parts = { S: t9, P: 0 }; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000', hlc: '1', hlm: 'd' }); d.h.nid = '0000070155' });
  { const nid = b => { const d = String(b).padStart(9, '0').split('').map(Number), x = d.reduce((a, v, i) => a + v * (10 - i), 0) % 11; return d.join('') + (x < 2 ? x : 11 - x) }, N = nid(7123); setData(id, d => { d.h.nid = N }); h.sql(`update plans set nid='${N}' where id='${id}'`); const hh = getData(id).h;
    r = await h.call('staff', 'queueUpdate', { id, patient: { name: hh.name, nid: hh.nid, date: hh.date, phone: hh.phone, age: hh.age, asst: hh.asst, city: hh.city, ref: hh.ref, note: '', med: getData(id).med, pOnly: 0, iOnly: 0, oOnly: 0 }, type: { parts: { S: 0, P: 12000000 } } });
    ok(r.ok && T(id) === t9 + 12000000 && getData(id).s.imp.ip.hlm === 'd', 'type «فقط پایه» → «کامل»: only the prosthesis is added', { r: r.error, t: T(id), t9 }); }

  /* 10. the closed accounting day: cost moves, the books do not, the person is told */
  nm = 'بیمار روز بسته'; id = await mk(nm, NEW); await save(id, nm, 4 * HP + 3 * UP, HLR); const a7 = sg(id).actual, i7 = inv(id, /./); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: h.sql(`select day from fin_inv where plan='${id}' and st='ok'`)[0].day } });
  r = await cnt('staff', id, 1, { hl: 3 }); ok(r.ok && r.warn && /دوره‌ی بسته/.test(r.warn) && sg(id).actual === a7 - HP && inv(id, /./) === i7, 'closed day: the file cost moves, the invoice stays, a clear warning', { r, i: inv(id, /./) === i7 });
  /* 11. a plan sent by an older page (no record.healUnits): its total is without the healing by units */
  { const send = (action, i, f, mark) => { const x = h.sql(`select name, nid, total from plans where id='${i}'`)[0], d = getData(i); if (f) f(d); d._v = d.updatedAt; d.updatedAt = new Date(Date.now() + h.off() * 864e5 + 5000).toISOString(); return h.call('consultant', action, { record: { id: i, name: x.name, nid: x.nid, total: Number(x.total) - 4 * HP, data: d, ...(mark ? { healUnits: 1 } : {}) }, reason: 'هزینه', sendId: uuid(), next: '' }) };
    nm = 'بیمار صفحه‌ی مشاور'; id = await h.add(nm); await h.plan(id, nm); const units = (i, x) => setData(i, d => { d.s.imp.sel = K4.slice(); d.s.imp.jc = {}; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }, x) }); units(id, NEW);
    const st = () => J(h.sql(`select total, status, queue, data from plans where id='${id}'`)[0], 1e6), s0 = st();
    for (const a of ['save', 'toConsult', 'undecided', 'confirm']) { r = await send(a, id); ok(!r.ok && /صفحه را تازه کنید/.test(r.error || '') && st() === s0, 'older page, ' + a + ' of a plan with healing by units: refused, nothing recorded', r) }
    r = await send('save', id, d => { d.s2 = null; d.sx = [JSON.parse(JSON.stringify(d.s))]; d.s.imp.ip.hlc = '0' }); ok(!r.ok && st() === s0, 'older page: the healing of the second plan counts too', r);
    r = await send('confirm', id, null, 1); ok(r.ok && h.sql(`select status from plans where id='${id}'`)[0].status === 'confirmed', 'the page of today confirms it', r);
    for (const [t, x] of [['unticked', { hlc: '0', hlm: 'c' }], ['without the mark', { hlc: undefined, hlm: undefined }]]) { nm = 'بیمار ' + t; const i = await h.add(nm); await h.plan(i, nm); units(i, x); r = await send('confirm', i); ok(r.ok, 'older page, a plan ' + t + ': as before', r) }
    /* the brand still open: an older page's new amounts of a type change */
    nm = 'بیمار برند باز'; id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); { const N = getData(id).h; const q0 = { ir: 60e6, ko: 70e6, eu: 80e6 }; units(id, { hlc: '1', hlm: 'd' }); setData(id, d => { d.h.iOnly = 1; d.brand = 'ref'; d.pay.blater = 1; d.parts = { S: T(id), P: 0 }; d.q7t = [{ t: q0, p: 0 }] });
      const K = Object.keys(getData(id).q7t[0].t), b = String(7234).padStart(9, '0').split('').map(Number), y = b.reduce((a, v, i) => a + v * (10 - i), 0) % 11, nid = b.join('') + (y < 2 ? y : 11 - y); setData(id, d => { d.h.nid = nid }); h.sql(`update plans set nid='${nid}' where id='${id}'`); const hh = getData(id).h;
      const ch = (add, m) => h.call('staff', 'queueUpdate', { id, patient: { name: hh.name, nid, date: hh.date, phone: hh.phone, age: hh.age, asst: hh.asst, city: hh.city, ref: hh.ref, note: '', med: getData(id).med, pOnly: 0, iOnly: 0, oOnly: 0 }, type: { parts: { S: 0, P: 12e6 }, q7t: { t: Object.fromEntries(K.map(k => [k, q0[k] + add])), p: 1 }, ...m } });
      r = await ch(8e6, {}); ok(!r.ok && /تازه کنید/.test(r.error) && J(getData(id).q7t[0].t) === J(q0), 'type change, brand still open: the amounts of an older page (no healing) are refused', r); r = await ch(12e6, { healUnits: 1 }); ok(r.ok && getData(id).q7t[0].t[K[0]] === q0[K[0]] + 12e6, 'the amounts of the page of today are taken', r) } }

  /* 12. a session waiting offline from an older page (no counts), the uncovery number of session 1 typed meanwhile */
  { const marks = i => sg(i).sessions.map(x => (x.savedAt || '') + '|' + ((x.edited || {}).at || '')), second = (i, m, add, seen) => { const q = body(i, m, add, {}, { K: ['UL1', 'UL3'], cnt: 0 }); q.seen = seen && { s: seen }; q.session.n = 2; q.session.at = new Date(Date.now() + h.off() * 864e5 + 6e4).toISOString(); return q };
    const first = async (m, x, o) => { const i = await mk(m, null); const e = await save(i, m, (x && x.ucn != null ? x.ucn : 1) * UP, x || {}, { K: ['UR3', 'UR1'], finish: false, ...o }); if (!e.ok) throw new Error(J(e)); await h.must('staff', 'toSurgery', { id: i }); return i };
    nm = 'بیمار صف آفلاین'; id = await first(nm, null, { cnt: 0 }); const seen = marks(id); r = await cnt('staff', id, 1, { uc: 2 }); ok(r.ok && r.d === UP, 'session 1: uncovery 1 → 2 while session 2 waits', r);
    const q = second(id, nm, 3 * UP, seen); r = await h.call('surgery', 'surgSave', q); g = sg(id); ok(r.ok && g.sessions.length === 2 && g.actual === BASE + 4 * UP, 'the waiting session is recorded, with the typed number in the amount', { r, a: g.actual, want: BASE + 4 * UP });
    r = await h.call('surgery', 'surgSave', q); ok(r.ok && sg(id).sessions.length === 2 && sg(id).actual === BASE + 4 * UP, 'sent again: once', r);
    /* a page that read the session with its number and does not know it is still refused */
    nm = 'بیمار صف دیده'; id = await first(nm, null, { cnt: 0 }); await cnt('staff', id, 1, { uc: 2 }); const s1 = marks(id); await cnt('staff', id, 1, { uc: 5 }); r = await h.call('surgery', 'surgSave', second(id, nm, 3 * UP, s1)); ok(!r.ok && /تازه کنید/.test(r.error) && sg(id).sessions.length === 1, 'read after the number was typed: refused', r);
    r = await h.call('surgery', 'surgSave', second(id, nm, 3 * UP, null)); ok(!r.ok, 'without what it read: refused', r);
    await cnt('staff', id, 1, { uc: null }); r = await h.call('surgery', 'surgSave', second(id, nm, 3 * UP, s1)); ok(!r.ok, 'read with a number, automatic since: refused (its amount is not the one the change started from)', r);
    r = await h.call('surgery', 'surgSave', second(id, nm, 3 * UP, marks(id))); ok(r.ok && sg(id).actual === BASE + 3 * UP, 'read after it is automatic again: recorded', { r, a: sg(id).actual });
    nm = 'بیمار صف از اول'; id = await first(nm, { ucn: 3 }); const s2 = marks(id); await cnt('staff', id, 1, { uc: 4 }); r = await h.call('surgery', 'surgSave', second(id, nm, 3 * UP, s2)); ok(!r.ok, 'a number typed at the save of session 1: refused', r);
    /* the same through the file correction */
    nm = 'بیمار صف اصلاح'; id = await first(nm, null, { cnt: 0 }); const s3 = marks(id); { const f = body(id, nm, 4 * UP, { ucn: 4 }, { K: ['UR3', 'UR1'] }); f.n = 1; r = await h.call('manager', 'surgFix', f); ok(r.ok && sg(id).actual === BASE + 4 * UP, 'session 1 corrected to uncovery 4', r); }
    r = await h.call('surgery', 'surgSave', Object.assign(second(id, nm, 3 * UP, s3), { rc: 1 })); ok(!r.ok && /دوباره حساب می‌شود/.test(r.error) && sg(id).sessions.length === 1 && sg(id).actual === BASE + 4 * UP, 'a page that can count again is told so: nothing recorded', r);
    r = await h.call('surgery', 'surgSave', second(id, nm, 3 * UP, s3)); ok(r.ok && sg(id).actual === BASE + 6 * UP, 'the waiting session is recorded with that correction', { r, a: sg(id).actual }); }

  /* a change the rounded cash discount hides (0 toman) is a change too: the next one may show it */
  { nm = 'بیمار صف تخفیف'; id = await mk(nm, null, { pay: { cs: '100', disc: '5' } }); r = await save(id, nm, UP, {}, { K: ['UR3', 'UR1'], finish: false }); await h.must('staff', 'toSurgery', { id }); const seen = { s: sg(id).sessions.map(x => (x.savedAt || '') + '|') };
    r = await cnt('staff', id, 1, { uc: 2, delta: 0 }); ok(r.ok && r.d === 0, 'cash discount: an uncovery more, the amount stays by the rounding', r); const q = body(id, nm, 3 * UP, {}, { K: ['UL1', 'UL3'] }); q.seen = seen; q.rc = 1; q.session.n = 2;
    r = await h.call('surgery', 'surgSave', q); ok(!r.ok && /دوباره حساب می‌شود/.test(r.error) && sg(id).sessions.length === 1, 'the page is told to count again', r); }

  await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: '' } });
  /* 13. a deposit with a re-implanted tooth: what stays charged is never worth less than what was given back */
  for (const [t, K, ret, low, fine] of [['4 healings', K4, 3, 3, null], ['3 healings', K4.slice(0, 3), 2, 2, null], ['4 healings, 2 back', K4, 2, 2, 3]]) { nm = 'بیمار امانی ' + t; id = await mk(nm, { hlc: '1', hlm: 'd' }); const u = K.filter(k => HT[k] === 'cover').length - 0.5; r = await save(id, nm, (K.length - 0.5) * HP + u * UP, { hlr: 1, hl: K.length }, { K, redo: ['UR1'] }); const a = sg(id).actual;
    r = await h.call('staff', 'hlReturn', { id, n: ret, by: 'پ', sendId: uuid() }); ok(r.ok && r.amount === ret * HP, t + ': full-price ones come back first', r);
    r = await cnt('staff', id, 1, { hl: low }); ok(!r.ok && /عودت/.test(r.error) && sg(id).actual === a, t + ': down to ' + low + ' (one at half) after ' + ret + ' back is refused', r);
    if (fine) { r = await cnt('staff', id, 1, { hl: fine }); ok(r.ok && r.d === -HP, t + ': down to ' + fine + ' is fine', r) }
    { const n = sg(id).sessions[0].hl, all = K.filter(k => k !== 'UR3'), f = body(id, nm, 0, { hlr: 1, hl: n }, { K, redo: all.concat('UR3') }); f.n = 1; f.actual = a; r = await h.call('manager', 'surgFix', f); ok(!r.ok && /عودت/.test(r.error), t + ': a correction that makes every tooth a re-implant is refused too', r) } }
  /* 14. healings added after a return: when every healing is back, nothing of them stays charged */
  { const back = (i, n) => h.call('staff', 'hlReturn', { id: i, n, by: 'پ', sendId: uuid() }), D = { hlc: '1', hlm: 'd' };
    nm = 'بیمار امانی اضافه'; id = await mk(nm, D); r = await save(id, nm, 3.5 * HP + 2.5 * UP, { hlr: 1, hl: 4 }, { redo: ['UR1'] }); r = await back(id, 4); ok(r.ok && r.amount === 3.5 * HP, 'three full and one half given back: 3,500,000', r);
    const a = sg(id).actual; r = await cnt('staff', id, 1, { hl: 5 }); ok(r.ok && r.d === HP && sg(id).actual === a + HP, 'a fifth healing: 1,000,000 more', r);
    r = await back(id, 1); ok(r.ok && r.amount === HP && sg(id).hlBack === 4.5 * HP && r.out === 0, 'the fifth comes back for the 1,000,000 charged for it', { r, back: sg(id).hlBack });
    nm = 'بیمار امانی دو جلسه'; id = await mk(nm, D); r = await save(id, nm, 1.5 * HP + 0.5 * UP, { hlr: 1, hl: 2 }, { K: ['UR3', 'UR1'], redo: ['UR1'] }); r = await back(id, 2); ok(r.ok && r.amount === 1.5 * HP, 'session 1, one at half: 1,500,000 back', r);
    await h.must('staff', 'toSurgery', { id }); { const q = body(id, nm, 3.5 * HP + 2.5 * UP, { hlr: 1, hl: 2 }, { K: ['UL1', 'UL3'] }); q.session.n = 2; q.session.at = new Date(Date.now() + h.off() * 864e5 + 6e4).toISOString(); r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'session 2, two at the full price', r); }
    r = await back(id, 1); ok(r.ok && r.amount === HP, 'the first of session 2: 1,000,000', r); r = await back(id, 1); ok(r.ok && r.amount === HP && sg(id).hlBack === 3.5 * HP, 'the last one: 1,000,000, all of it given back', { r, back: sg(id).hlBack });
  }
  /* 16. session 1 already had a typed uncovery number when an older page (no cnt) read it: the page of now is told to count again, an older one stays refused */
  nm = 'بیمار جلسه‌ی مانده'; id = await mk(nm, null); await save(id, nm, 2 * UP, {}, { K: ['UR3', 'UR1'], finish: false, cnt: 0 }); r = await cnt('staff', id, 1, { uc: 0 }); ok(r.ok, 'waiting session: a number for session 1', r); await h.must('staff', 'toSurgery', { id });
  { const seen = { s: sg(id).sessions.map(x => (x.savedAt || '') + '|' + ((x.edited || {}).at || '')) }, p = () => { const q = body(id, nm, 4 * UP, {}, { K: ['UL1', 'UL3'], cnt: 0 }); q.session.n = 2; q.seen = seen; return q }, was = J(sg(id)), old = p(), now = { ...p(), rc: 1 };
    r = await h.call('surgery', 'surgSave', old); ok(!r.ok && /تازه کنید/.test(r.error) && J(sg(id)) === was, 'waiting session: an older page stays refused', r);
    r = await h.call('surgery', 'surgSave', now); ok(!r.ok && /دوباره حساب می‌شود/.test(r.error) && J(sg(id)) === was, 'waiting session: the page of now is told to count again', r);
    r = await h.call('surgery', 'surgSave', { ...now, cnt: 1, actual: 2 * UP }); ok(r.ok && sg(id).sessions.length === 2 && sg(id).actual === 2 * UP, 'waiting session: counted again it is recorded, under the same id', r) }
  /* 18. a session counted by the re-implant rule of now (rh 2): an older page counts every session of the file with its own formula */
  nm = 'بیمار قاعده‌ی کاشت مجدد'; id = await mk(nm, null); r = await save(id, nm, 1.5 * UP, { rh: 2 }, { K: ['UR3', 'UR1'], redo: ['UR1'], finish: false }); ok(r.ok && sg(id).sessions[0].rh === 2, 'rh 2: session 1', r); await h.must('staff', 'toSurgery', { id });
  { const was = J(sg(id), 1e6), q = body(id, nm, 3.5 * UP - 9e6, {}, { K: ['UL1', 'UL3'], cnt: 0 }), f = body(id, nm, 0, { rh: 1 }, { K: ['UR3', 'UR1'], redo: ['UR1'], cnt: 0 }); q.session.n = 2; f.n = 1;
    r = await h.call('surgery', 'surgSave', q); ok(!r.ok && r.error === REFRESH && J(sg(id), 1e6) === was, 'rh 2: the next session of an older page is refused, nothing recorded', r);
    for (const role of ['surgery', 'manager']) { r = await h.call(role, 'surgFix', { ...f, sendId: uuid() }); ok(!r.ok && r.error === REFRESH && J(sg(id), 1e6) === was, 'rh 2: a correction by an older page, ' + role + ': refused', r) }
    r = await h.call('surgery', 'surgSave', { ...q, rc: 1 }); ok(!r.ok && /دوباره حساب می‌شود/.test(r.error) && J(sg(id), 1e6) === was, 'rh 2: left waiting, after the refresh it is told to count again', r);
    for (const t of ['recorded', 'sent again: once']) { r = await h.call('surgery', 'surgSave', { ...q, rc: 1, cnt: 1, actual: BASE + 3.5 * UP }); ok(r.ok && sg(id).sessions.length === 2 && sg(id).actual === BASE + 3.5 * UP, 'rh 2: counted again, ' + t, { r, a: sg(id).actual }) } }
  nm = 'بیمار قاعده‌ی قبلی'; id = await mk(nm, null); await save(id, nm, 1.5 * UP, {}, { K: ['UR3', 'UR1'], redo: ['UR1'], finish: false }); await h.must('staff', 'toSurgery', { id }); { const q = body(id, nm, 3.5 * UP, {}, { K: ['UL1', 'UL3'], cnt: 0 }); q.session.n = 2; r = await h.call('surgery', 'surgSave', q); ok(r.ok && sg(id).sessions.length === 2, 'rh 1: an older page goes on as before', r) }
  /* 15. one healing price per file, fixed with its first surgery session */
  { const back = (i, n) => h.call('staff', 'hlReturn', { id: i, n, by: 'پ', sendId: uuid() }), info = i => h.call('staff', 'hlReturn', { id: i, op: 'info' }), D = { hlc: '1', hlm: 'd' }, ioh = i => getData(i).s.imp.ip.ioh, price = (i, v) => setData(i, d => { d.s.imp.ip.ioh = v });
    const tariff = async v => { const s = JSON.parse((h.sql("select v from kv where k='settings'")[0] || {}).v || '{}'); await h.must('manager', 'settings', { settings: { prices: Object.assign({}, s.prices, { io_heal: { price: String(v) } }) } }) };
    const setSg = (i, f) => { const s = sg(i); f(s); h.sql(`update plans set surg='${JSON.stringify(s).replace(/'/g, "''")}' where id='${i}'`) };
    const plan = (i, v) => { const x = h.sql(`select name, nid, total from plans where id='${i}'`)[0], d = getData(i); d.s.imp.ip.ioh = v; d._v = d.updatedAt; d.updatedAt = new Date(Date.now() + h.off() * 864e5 + 5000).toISOString(); return h.call('consultant', 'save', { record: { id: i, name: x.name, nid: x.nid, total: Number(x.total), data: d, healUnits: 1 }, sendId: uuid(), next: '' }) };
    const second = (i, m, add, x, o) => { const q = body(i, m, add, x, { K: ['UL1'], ...o }); q.session.n = 2; q.session.at = new Date(Date.now() + h.off() * 864e5 + 6e4).toISOString(); return q };
    /* a plan save and a settings change cannot move it: count, correction, same-day edit, second session, invoice and return */
    nm = 'بیمار قیمت ثابت'; id = await mk(nm, D); await save(id, nm, 3 * HP + 2 * UP, { hlr: 1, hl: 3 }, { K: K4.filter(k => k !== 'UL1') }); await tariff(3000000);
    r = await plan(id, '2,000,000'); ok(!r.ok && /ثابت شده/.test(r.error) && ioh(id) === '1,000,000', 'fixed: a save with another tariff is refused', r); r = await plan(id, '1,000,000'); ok(r.ok, 'fixed: a save with the same tariff is taken', r);
    r = await cnt('staff', id, 1, { hl: 5 }); ok(r.ok && r.d === 2 * HP && inv(id, HE) === 'هیلینگ امانی×5@1000000', 'fixed: a count change', { r, i: inv(id, HE) });
    { const q = body(id, nm, 4 * HP + 2 * UP, { hlr: 1, hl: 4 }, { K: K4.filter(k => k !== 'UL1') }); q.n = 1; q.hp = HP; r = await h.call('manager', 'surgFix', q); ok(r.ok && inv(id, HE) === 'هیلینگ امانی×4@1000000', 'fixed: a correction', { r, i: inv(id, HE) });
      const was = J(sg(id), 1e6); r = await h.call('manager', 'surgFix', { ...q, hp: 2 * HP, sendId: uuid() }); ok(!r.ok && /تازه کنید/.test(r.error) && J(sg(id), 1e6) === was, 'fixed: a correction counted with another price is refused', r);
      const e = body(id, nm, 3 * HP + 2 * UP, { hlr: 1, hl: 3 }, { K: K4.filter(k => k !== 'UL1') }); e.n = 1; e.hp = HP; r = await h.call('surgery', 'surgEdit', e); ok(r.ok && inv(id, HE) === 'هیلینگ امانی×3@1000000', 'fixed: a same-day edit', { r, i: inv(id, HE) }); }
    r = await back(id, 3); ok(r.ok && r.amount === 3 * HP, 'fixed: three back', r); await h.must('staff', 'toSurgery', { id });
    r = await h.call('surgery', 'surgSave', { ...second(id, nm, 4 * HP + 3 * UP, { hlr: 1, hl: 1 }), hp: HP }); ok(r.ok && inv(id, HE) === 'هیلینگ امانی×1@1000000 هیلینگ امانی×3@1000000', 'fixed: session 2 at the same price', { r, i: inv(id, HE) }); r = await back(id, 1); ok(r.ok && r.amount === HP && sg(id).hlBack === 4 * HP, 'fixed: its healing back', r);
    /* healing outside the plan's total: the stored price simply stays */
    nm = 'بیمار قیمت بی‌علامت'; id = await mk(nm, {}); setData(id, d => { d.h.iOnly = 1 }); await save(id, nm, 1 * HP + 3 * UP, { hl: 1 }); r = await plan(id, '2,000,000'); ok(r.ok && ioh(id) === '1000000', 'no mark: saved, the fixed price stays', { r, p: ioh(id) });
    /* no tariff anywhere: fixed at 0 */
    await tariff(''); nm = 'بیمار بی‌تعرفه'; id = await mk(nm, { ...D, ioh: '' }); r = await h.call('surgery', 'surgSave', { ...body(id, nm, 3 * UP, HLR), hp: 0 }); ok(r.ok && ioh(id) === '0' && !inv(id, HE), 'no tariff: fixed at 0, no healing on the invoice', { r, p: ioh(id), i: inv(id, HE) });
    await tariff(2000000); { const a = sg(id).actual; r = await cnt('staff', id, 1, { hl: 5 }); ok(r.ok && r.d === 0 && sg(id).actual === a && !inv(id, HE), '0 stays 0 after the settings have a tariff', { r, i: inv(id, HE) }); r = await back(id, 5); ok(r.ok && r.amount === 0 && r.refund === 0 && sg(id).hlRet === 5 && sg(id).actual === a, 'their return moves no money', r); }
    /* a file operated before this version: the price of the live version, the plan's tariff of now */
    nm = 'بیمار پیش از نسخه'; id = await mk(nm, D); await save(id, nm, 4 * HP + 3 * UP, HLR); price(id, '2,000,000'); { const a = sg(id).actual; r = await info(id); ok(r.p === 2 * HP && sg(id).actual === a, 'operated before: the tariff of its plan, nothing recorded moves', r); } r = await plan(id, '1,000,000'); ok(!r.ok && ioh(id) === '2,000,000', '… and fixed from now on', r);
    /* the tariff changed between the reading and the sending of the first session */
    const D0 = { hlc: undefined, hlm: undefined }, old = (i, m) => { setData(i, d => { d.h.iOnly = 1 }); const q = body(i, m, 1 * HP + 3 * UP, { hl: 1 }, { cnt: 0 }); q.session.s.imp.ip = { ioh: '1,000,000' }; return q };
    nm = 'بیمار تعرفه در راه'; id = await mk(nm, D); price(id, '2,000,000'); r = await h.call('surgery', 'surgSave', { ...body(id, nm, 4 * HP + 3 * UP, HLR), hp: HP, rc: 1 }); ok(!r.ok && /دوباره حساب می‌شود/.test(r.error) && !(sg(id).sessions || []).length, 'in between: a page that counts again is told to, nothing is recorded', r);
    r = await h.call('surgery', 'surgSave', { ...body(id, nm, 8 * HP + 3 * UP, HLR), hp: 2 * HP, rc: 1 }); ok(r.ok && sg(id).actual === BASE + 8 * HP + 3 * UP && inv(id, HE) === 'هیلینگ امانی×4@2000000', '… counted again: amount, price and invoice agree', { r, i: inv(id, HE) });
    nm = 'بیمار تعرفه بی‌شمارش'; id = await mk(nm, D); price(id, '2,000,000'); r = await h.call('surgery', 'surgSave', { ...body(id, nm, 4 * HP + 3 * UP, HLR), hp: HP }); ok(r.ok && ioh(id) === '1000000' && inv(id, HE) === 'هیلینگ امانی×4@1000000', 'in between: a page that cannot is recorded, its price is the price of the file', { r, p: ioh(id), i: inv(id, HE) });
    nm = 'بیمار صفحه‌ی قدیمی'; id = await mk(nm, D0); price(id, '2,000,000'); r = await h.call('surgery', 'surgSave', old(id, nm)); ok(r.ok && ioh(id) === '1000000' && inv(id, HE) === 'هیلینگ امانی×1@1000000', 'in between, an older page: the price of the plan it read', { r, p: ioh(id), i: inv(id, HE) });
    nm = 'بیمار پیش‌نویس کهنه'; id = await mk(nm, { hlc: '1' }); price(id, '2,000,000'); r = await h.call('surgery', 'surgSave', old(id, nm)); ok(r.ok && ioh(id) === '2,000,000', 'an older page that planned today’s total used the price of now', { r, p: ioh(id) });
    await tariff(HP); nm = 'بیمار طرح بی‌تعرفه'; id = await mk(nm, D0); { const q = old(id, nm); q.session.s.imp.ip = { m43: '1' }; price(id, '2,000,000'); r = await h.call('surgery', 'surgSave', q); ok(!r.ok && r.error === REFRESH && !(sg(id).sessions || []).length && ioh(id) === '2,000,000', 'an older page read the plan without a tariff: its price is not known, refused, nothing recorded', { r, p: ioh(id) }); }
    /* an older page and a plan without a tariff: the surgery login is not given the settings price, so the healing was counted at 0 */
    nm = 'بیمار تعرفه نامعلوم'; id = await mk(nm, D0); { const q = old(id, nm); q.session.s.imp.ip = { m43: '1' }; q.actual -= HP; price(id, ''); const was = J(sg(id)), d0 = J(getData(id), 1e6);
      for (const [t, x] of [['', {}], [', the plan total as sent', { planned: T(id) }]]) { r = await h.call('surgery', 'surgSave', { ...q, ...x, sendId: uuid() }); ok(!r.ok && r.error === REFRESH && J(sg(id)) === was && J(getData(id), 1e6) === d0 && !inv(id, HE), 'no tariff in the plan, an older page' + t + ': asked to refresh, nothing recorded', { r, p: ioh(id) }) }
      r = await h.call('surgery', 'surgSave', { ...q, rc: 1 }); ok(!r.ok && /دوباره حساب می‌شود/.test(r.error) && ioh(id) === '1000000' && !(sg(id).sessions || []).length, '… after the refresh: told to count again, the price is in the plan', { r, p: ioh(id) });
      for (const t of ['recorded', 'sent again: once']) { r = await h.call('surgery', 'surgSave', { ...q, rc: 1, cnt: 1, hp: HP, actual: q.actual + HP }); ok(r.ok && sg(id).sessions.length === 1 && sg(id).actual === BASE + HP + 3 * UP && inv(id, HE) === 'هیلینگ امانی×1@1000000', '… counted again, ' + t, { r, a: sg(id).actual, i: inv(id, HE) }) }
      /* the next session of the file, waiting since before its price was in the plan: it counted the healing of session 1 at 0 too */
      await h.must('staff', 'toSurgery', { id }); const q2 = second(id, nm, 4 * UP, {}, { cnt: 0 }), a = J(sg(id), 1e6); q2.session.hl = 0; q2.session.s.imp.ip = { m43: '1' }; r = await h.call('surgery', 'surgSave', q2); ok(!r.ok && r.error === REFRESH && J(sg(id), 1e6) === a, 'the next session of an older page without the tariff: refused', r);
      q2.session.s.imp.ip = { ioh: '1000000' }; q2.actual += HP; r = await h.call('surgery', 'surgSave', { ...q2, sendId: uuid() }); ok(r.ok && sg(id).sessions.length === 2 && sg(id).actual === BASE + HP + 4 * UP, 'the next session of an older page that read the tariff: as before', r) }
    /* a file operated before the price was kept, no tariff in its plan */
    nm = 'بیمار اصلاح تعرفه نامعلوم'; id = await mk(nm, D0); { const q = old(id, nm); r = await h.call('surgery', 'surgSave', q); price(id, ''); const c = (hl, x) => { const e = body(id, nm, 0, { hl }, { cnt: 0 }); e.session.s.imp.ip = { m43: '1' }; e.n = 1; e.actual = sg(id).actual; return { ...e, ...x } }, was = J(sg(id), 1e6);
      for (const [role, act] of [['surgery', 'surgFix'], ['manager', 'surgFix'], ['surgery', 'surgEdit']]) for (const hl of [2, 0]) { price(id, ''); const x = c(hl); r = await h.call(role, act, x); ok(!r.ok && r.error === REFRESH && J(sg(id), 1e6) === was && ioh(id) === '1000000', act + ' of ' + role + ', an older page, healing 1 → ' + hl + ', no tariff in the plan: refused, the refreshed page finds the price', { r, p: ioh(id) }) }
      price(id, ''); setSg(id, s => { s.sessions[0].hl = 0 }); r = await h.call('surgery', 'surgFix', c(0, { was: sg(id).actual })); ok(r.ok, 'a correction without healing: as before', r) }
    await tariff(''); nm = 'بیمار بی‌تعرفه قدیمی'; id = await mk(nm, D0); { const q = old(id, nm); q.session.s.imp.ip = { m43: '1' }; q.actual -= HP; price(id, ''); r = await h.call('surgery', 'surgSave', q); ok(r.ok && ioh(id) === '0' && sg(id).actual === BASE + 3 * UP, 'no tariff anywhere, an older page: recorded at 0 as before', { r, p: ioh(id) }) } await tariff(HP);
    nm = 'بیمار هیلینگ بیرون از جمع'; id = await mk(nm, { hlc: '1' }); price(id, '2,000,000'); { const q = old(id, nm); setData(id, d => { delete d.h.iOnly }); r = await h.call('surgery', 'surgSave', q); ok(r.ok && ioh(id) === '1000000', 'an older page, healing not in the plan’s total: the same total proves nothing, the price of the plan it read', { r, p: ioh(id) }); }
    nm = 'بیمار صف قدیمی'; id = await mk(nm, D0); r = await h.call('surgery', 'surgSave', { ...old(id, nm), rc: 1 }); ok(!r.ok && /دوباره حساب می‌شود/.test(r.error), 'left waiting by an older page: the page of now counts it again', r);
    { const q = old(id, nm); r = await h.call('surgery', 'surgSave', { ...q, cnt: 1, rc: 1, hp: HP }); ok(r.ok && sg(id).sessions.length === 1, '… and it is recorded', r); }
    /* 17. every healing is back and a correction left money charged for them */
    nm = 'بیمار باقی‌مانده'; id = await mk(nm, D); await save(id, nm, 1.5 * HP + 1.5 * UP, { hlr: 1, hl: 2 }, { K: ['UR3', 'UR1'], redo: ['UR3'] }); r = await back(id, 2); ok(r.ok && r.amount === 1.5 * HP, 'rest: 1,500,000 back for two, one at half', r); r = await info(id); ok(r.rest === 0 && !r.out, 'rest: nothing left', r); r = await back(id, 0); ok(!r.ok, 'rest: 0 is not a return', r);
    { const q = body(id, nm, 2 * HP + 2 * UP, { hlr: 1, hl: 2 }, { K: ['UR3', 'UR1'] }); q.n = 1; q.hp = HP; r = await h.call('manager', 'surgFix', q); ok(r.ok, 'rest: the half-price unit becomes a full one', r); }
    r = await info(id); ok(r.rest === HP / 2 && r.out === 0, 'rest: 500,000 still charged', r); r = await back(id, 1); ok(!r.ok, 'rest: no healing left to bring', r); r = await back(id, 0);
    { const L = h.sql(`select ref, d.id, l.cr from fin_doc d join fin_line l on l.doc=d.id where d.src='hlr' and l.acc='1106' and ref like '${id}:%'`), g = sg(id); ok(r.ok && r.amount === HP / 2 && g.hlBack === 2 * HP && g.hlRet === 2 && g.hlLog.length === 2 && L.reduce((a, x) => a + Number(x.cr), 0) === 2 * HP && new Set(L.map(x => x.ref)).size === 2, 'rest: recorded with its own voucher, 2,000,000 in all', { r, L, b: g.hlBack }); }
    r = await back(id, 0); ok(!r.ok && (await info(id)).rest === 0, 'rest: only once', r);
    nm = 'بیمار تعداد کمتر'; id = await mk(nm, D); await save(id, nm, 4 * HP + 3 * UP, HLR); await back(id, 2); setSg(id, s => { s.hlBack = HP; s.hlLog[0].a = HP }); r = await cnt('staff', id, 1, { hl: 2 }); ok(r.ok, 'rest: the count lowered to the returned number', r); r = await back(id, 0); ok(r.ok && r.amount === HP && sg(id).hlBack === 2 * HP, 'rest: 1,000,000 of it is returned', r);
    /* operated and partly returned before this version, the tariff changed after that return: the healings left give back what the live version gives, one tariff each */
    for (const [t, ret, now, left] of [['all back, then dearer', 2, 2 * HP, []], ['one back, then dearer', 1, 2 * HP, [2 * HP]], ['one back, then cheaper', 1, HP / 2, [HP / 2]], ['one back, an uneven tariff', 1, 777777, [777777]]]) {
      nm = 'بیمار عودت پیشین ' + t; id = await mk(nm, D); await save(id, nm, 2 * HP + UP, { hlr: 1, hl: 2 }, { K: ['UR3', 'UR1'] }); await back(id, ret); price(id, String(now)); const was = sg(id).hlBack, a = sg(id).actual;
      r = await info(id); ok(r.rest === 0 && J(r.amts) === J(left), t + ': what is offered', r); r = await back(id, left.length); ok(left.length ? r.ok && r.amount === left[0] : !r.ok, t + ': what is given back', r); r = await info(id); ok(!r.out && !r.rest && sg(id).hlBack === was + (left[0] || 0) && sg(id).actual === a, t + ': nothing after it', r) } }
  /* the settlement of a page opened before the counts (no cnt) prices these sessions by the older formula: it never replaces the recorded cost */
  for (const [t, x, o, add] of [['healing by count', { hlr: 1, hl: 2 }, {}, 2 * HP + 3 * UP], ['uncovery typed', { ucn: 5 }, {}, 5 * UP], ['re-implant of now', { rh: 2 }, { redo: ['UR1'] }, 3 * UP], ['none of them', {}, {}, 3 * UP]]) {
    nm = 'بیمار تسویه ' + t; id = await mk(nm, x.hlr ? NEW : {}); { const q = body(id, nm, add, x, o); Object.assign(q.session, x); r = await h.call('surgery', 'surgSave', q); } g = sg(id); const free = t === 'none of them'; ok(r.ok && row(id).settle === 'pending', 'settlement, ' + t + ': surgery recorded', { r, row: row(id) });
    const ev = () => h.sql(`select count(*) n from events where plan='${id}' and kind='fx5ac'`)[0].n, done = (role, y) => h.call(role, 'settleDone', { id, pays: [], by: 'کاربر', sendId: uuid(), ...y }), was = J(g, 1e6);
    if (!free) { r = await done('consultant', { actual: g.actual - UP }); ok(!r.ok && r.error === REFRESH && J(sg(id), 1e6) === was && row(id).settle === 'pending' && !ev(), 'settlement, ' + t + ', older page: refused, nothing recorded', { r, a: sg(id).actual, row: row(id) });
      if (t === 'uncovery typed') { r = await done('consultant', { actual: g.actual }); ok(r.ok && sg(id).actual === g.actual && !ev(), 'settlement, ' + t + ', older page with the recorded amount: settled as it is', r); continue } }
    r = await done('consultant', { actual: g.actual - UP, ...(free ? {} : { cnt: 1 }) }); ok(r.ok && sg(id).actual === g.actual - UP && ev() === 1, 'settlement, ' + t + (free ? ', older page' : ', page of now') + ': the recount is taken as before', { r, a: sg(id).actual }) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
