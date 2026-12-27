// reimplant-free-uncovery.test.mjs (server): a session recorded by the rule of now (rh 3) charges no uncovery for a re-implanted base — invoice, counts, All on X and overdenture bases, a typed
// number — while the other bases stay full and the rest of the re-implant stays at half; a session recorded before (rh 2) keeps its half uncovery on a correction, a count and a rebuild;
// a page that still charges the half is refused; the uncovery task and the doctor's share of the uncovery day stay as they were.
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
  delete q.session.hl; delete q.session.hlk; Object.assign(q.session, x); q.pm = 1; if (o.cnt !== 0) q.cnt = 1; q.cq = 0; q.planned = T(id); q.actual = BASE + add; return q };
const save = (id, nm, add, x, o) => { const q = body(id, nm, add, x, o); q.cnt = 2; return h.call('surgery', 'surgSave', q) };
const L = (id, re, day) => h.sql(`select lines from fin_inv where plan='${id}' and st='ok'${day ? ` and day='${day}'` : ''}`).flatMap(v => JSON.parse(v.lines || '[]')).filter(l => re.test(l.name));
const inv = (id, re) => L(id, re).map(l => l.name + '×' + Number(l.qty) + '@' + Number(l.price)).sort().join(' '), UN = /^آنکاوری/;
/* the bases of an All on X or an overdenture (sec), with the mark of a re-implanted one among them (rhb), as the page sends them */
const setBases = (q, sec, sel) => { q.cnt = 2; q.session.s.imp.sel = []; q.session.s[sec] = Object.assign({}, q.session.s[sec], { sel }); if (Object.values(q.session.imp).some(m => m.rs === 'redo')) q.session.rhb = 1; return q };
const cnt = (id, uc, delta) => h.call('staff', 'surgCounts', { id, n: 1, uc, by: 'کاربر', cnt: 2, sendId: uuid(), ...(delta === undefined ? {} : { delta }) });
const RED = { K: ['UR3', 'UR1'], redo: ['UR1'], HT: { UR3: 'cover', UR1: 'cover' } }, REFRESH = 'صفحه را تازه کنید و دوباره ثبت کنید.';
let r, id, nm;
try {
  /* 1. one new and one re-implanted base, both covered */
  nm = 'بیمار آنکاوری رایگان'; id = await mk(nm, null); { const q = body(id, nm, UP, { rh: 3, unc: 3 }, RED); q.cnt = 2; q.session.s.gbr = Object.assign({}, q.session.s.gbr, { sel: [], cnt: '2', gt: { n: 2, s: 0, r: 1, rs: 0, by: {}, sby: {} } }); r = await h.call('surgery', 'surgSave', q); }
  ok(r.ok && sg(id).sessions[0].rh === 3 && inv(id, UN) === 'آنکاوری×1@600000', 'invoice: the new base full, no uncovery line of the re-implanted one', { r, i: inv(id, UN) });
  ok(/GBR 1 · کاشت مجدد×1@/.test(inv(id, /^GBR/)) && Number(L(id, /^GBR 1 · کاشت مجدد$/)[0].price) * 2 === Number(L(id, /^GBR 1$/)[0].price), 'invoice: its GBR stays at half', inv(id, /^GBR/));
  { const T = h.tasks(id).filter(t => t.kind === 'uncover'); ok(T.length === 1, 'the uncovery task is there', T) }
  /* 2. the number typed: the new base is paid first, one more than the bases is charged */
  const a0 = sg(id).actual; r = await cnt(id, 1, 0); ok(r.ok && sg(id).actual === a0 && inv(id, UN) === 'آنکاوری×1@600000', 'typed 1: the new base stays full', { r, i: inv(id, UN) });
  r = await cnt(id, 3, UP); ok(r.ok && sg(id).actual === a0 + UP && inv(id, UN) === 'آنکاوری×2@600000', 'typed 3: two charged', { r, i: inv(id, UN) });
  r = await cnt(id, 0, -2 * UP); ok(r.ok && sg(id).actual === a0 - UP && !inv(id, UN), 'typed 0: none', { r, i: inv(id, UN) });
  r = await cnt(id, null, UP); ok(r.ok && sg(id).actual === a0 && inv(id, UN) === 'آنکاوری×1@600000', 'automatic again', { r, i: inv(id, UN) });
  /* an older page (no cnt) works the number out with the half: refused, nothing recorded */
  r = await cnt(id, 0, -UP); { const was = JSON.stringify(sg(id)), old = (uc, delta) => h.call('staff', 'surgCounts', { id, n: 1, uc, delta, by: 'کاربر', sendId: uuid() });
    r = await old(1, UP / 2); ok(!r.ok && r.error === REFRESH && JSON.stringify(sg(id)) === was, 'older page: a count is refused', r); await cnt(id, 1, UP); r = await old(0, -UP / 2); ok(!r.ok && r.error === REFRESH && sg(id).actual === a0, 'older page: 1 to 0 is refused', r); await cnt(id, null, 0) }
  /* 3. a page that charges the half: refused for a correction, a next session and a settlement */
  { const was = JSON.stringify(sg(id)), f = body(id, nm, 1.5 * UP, { rh: 3 }, RED); f.n = 1; r = await h.call('manager', 'surgFix', f); ok(!r.ok && r.error === REFRESH && JSON.stringify(sg(id)) === was, 'older page: a correction is refused, nothing recorded', r);
    r = await h.call('manager', 'surgFix', { ...f, rc: 1, sendId: uuid() }); ok(!r.ok && /دوباره حساب می‌شود/.test(r.error), 'a page that can count again is told so', r);
    f.actual = sg(id).actual; r = await h.call('manager', 'surgFix', { ...f, cnt: 2, sendId: uuid() }); ok(r.ok && inv(id, UN) === 'آنکاوری×1@600000', 'corrected by the page of now: the same uncovery', { r, i: inv(id, UN) }) }
  /* 4. the uncovery day: the doctor's share as before (half service for the re-implanted base), no amount */
  { const U = h.sql("select id from fin_svc where name='بستن هیلینگ'")[0], sad = h.sql("select id from fin_payee where name like '%صادقی%'")[0].id; h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${U.id}','${sad}',250000)`); await h.call('staff', 'discharge', { id, by: 'منشی' }); await h.travel(1);
    await h.must('staff', 'apptSave', { appt: { plan: id, name: nm, phone: '09131234567', day: h.today(), time: '12:00', dur: '30', kind: 'uncover', doc: 'دکتر صادقی', note: '', by: 'منشی', onl: '0' }, aid: '', task: '', sendId: uuid() });
    r = await h.call('staff', 'apptSet', { aid: h.appts(id).filter(a => a.kind === 'uncover').slice(-1)[0].id, st: 'done', unc: ['UR3', 'UR1'], by: 'منشی' }); const S = L(id, /./, h.today()).filter(l => l.shOnly).map(l => [l.name, Number(l.fee), Number(l.amt)]).sort();
    ok(r.ok !== false && JSON.stringify(S) === JSON.stringify([['بستن هیلینگ · کاشت مجدد', 125000, 0], ['بستن هیلینگ', 250000, 0]]), 'uncovery day: 250,000 and half for the re-implanted base, no amount', { r, S }) }
  /* 5. only a re-implanted base: no uncovery on the invoice */
  nm = 'بیمار فقط کاشت مجدد'; id = await mk(nm, null); r = await save(id, nm, 0, { rh: 3 }, { K: ['UR1'], redo: ['UR1'] }); ok(r.ok && !inv(id, UN), 'only a re-implant: no uncovery line', { r, i: inv(id, UN) });
  { const a = sg(id).actual; r = await cnt(id, 2, 0); ok(r.ok && sg(id).sessions[0].ucn === 2 && sg(id).actual === a && !inv(id, UN), 'only a re-implant with a cover, typed 2: nothing charged', { r, i: inv(id, UN) }) }
  nm = 'بیمار مجدد با هیلینگ'; id = await mk(nm, null); r = await save(id, nm, 0, { rh: 3 }, { K: ['UR1'], redo: ['UR1'], HT: { UR1: 'heal' } }); { const a = sg(id).actual; r = await cnt(id, 1, 0); ok(r.ok && sg(id).sessions[0].ucn === 1 && sg(id).actual === a && !inv(id, UN), 'only a re-implant with a healing, typed 1: nothing charged', { r, i: inv(id, UN) }) }
  /* one new base with a cover, one re-implanted with a healing: the typed second is the re-implanted one */
  nm = 'بیمار مجدد هیلینگ و نو'; id = await mk(nm, null); r = await save(id, nm, UP, { rh: 3 }, { K: ['UR3', 'UR1'], redo: ['UR1'], HT: { UR3: 'cover', UR1: 'heal' } }); { const a = sg(id).actual; r = await cnt(id, 2, 0); ok(r.ok && sg(id).actual === a && inv(id, UN) === 'آنکاوری×1@600000', 'new with a cover, re-implant with a healing, typed 2: one charged', { r, i: inv(id, UN) }) }
  /* one new base with a healing: the typed second is that one, the re-implanted cover base stays free */
  nm = 'بیمار نو هیلینگ و مجدد'; id = await mk(nm, null); r = await save(id, nm, 0, { rh: 3 }, { K: ['UR3', 'UR1'], redo: ['UR1'], HT: { UR3: 'heal', UR1: 'cover' } }); { const a = sg(id).actual, i0 = inv(id, UN); r = await cnt(id, 2, UP); ok(!i0 && r.ok && sg(id).actual === a + UP && inv(id, UN) === 'آنکاوری×1@600000', 'new with a healing, re-implant with a cover: none, typed 2: one charged', { r, i0, i: inv(id, UN) }) }
  /* 6. an overdenture base re-implanted */
  nm = 'بیمار اوردنچر مجدد'; id = await mk(nm, null); r = await h.call('surgery', 'surgSave', setBases(body(id, nm, UP, { rh: 3 }, { K: ['LR3', 'LL3'], redo: ['LL3'], HT: { LR3: 'cover', LL3: 'cover' } }), 'ovd', ['1:2', 'LR3', 'LL3']));
  ok(r.ok && inv(id, UN) === 'آنکاوری×1@600000', 'overdenture: the re-implanted base free, the other full', { r, i: inv(id, UN) });
  /* 6b. a base of an All on X and of an overdenture, beside the same file with only new bases: the uncovery of the re-implanted base is in no amount of the patient; on the uncovery day its doctor has the half service */
  const many = q => q > 0 ? 'آنکاوری×' + q + '@600000' : '';
  for (const [m, sec, K, chips] of [['All on X', 'aox', ['UR5', 'UR2', 'UL2', 'UL5'], ['0:4']], ['overdenture', 'ovd', ['LR3', 'LL3'], ['1:2']]]) { const n = K.length, X = {}, HC = Object.fromEntries(K.map(k => [k, 'cover']));
    for (const [w, redo] of [['new', []], ['redo', [K[1]]]]) { nm = 'بیمار ' + m + ' ' + w; id = await mk(nm, null); setData(id, d => { d.s.imp.sel = []; d.s[sec] = Object.assign({}, d.s[sec], { sel: chips.concat(K) }) });
      const q = setBases(body(id, nm, (n - redo.length) * UP, redo.length ? { rh: 3 } : {}, { K, redo, HT: HC }), sec, chips.concat(K)); if (!redo.length) delete q.session.rh; r = await h.call('surgery', 'surgSave', q); const j = await h.call('staff', 'get', { id }); X[w] = { id, total: j.bal && j.bal.total, rest: j.bal && j.bal.rest };
      ok(r.ok && inv(id, UN) === many(n - redo.length), m + ', ' + w + ': the invoice', { r, i: inv(id, UN) }) }
    ok(X.new.total > 0 && X.new.total - X.redo.total === UP && X.new.rest - X.redo.rest === UP, m + ': the file balance is one uncovery less', X); id = X.redo.id;
    { const a = sg(id).actual; for (const [t, uc] of [['all its bases typed', n], ['one less typed', n - 1], ['automatic again', null]]) { r = await cnt(id, uc, 0); ok(r.ok && sg(id).actual === a && inv(id, UN) === many(n - 1), m + ', ' + t + ': the new bases, the same amount', { r, i: inv(id, UN) }) } }
    { const was = JSON.stringify(sg(id)); r = await cnt(id, 0, -n * UP); ok(!r.ok && JSON.stringify(sg(id)) === was, m + ': an amount with the uncovery of the re-implanted base in it is refused', r) }
    await h.call('staff', 'discharge', { id, by: 'منشی' }); await h.travel(1); await h.must('staff', 'apptSave', { appt: { plan: id, name: nm, phone: '09131234567', day: h.today(), time: '12:00', dur: '30', kind: 'uncover', doc: 'دکتر صادقی', note: '', by: 'منشی', onl: '0' }, aid: '', task: '', sendId: uuid() });
    r = await h.call('staff', 'apptSet', { aid: h.appts(id).filter(a => a.kind === 'uncover').slice(-1)[0].id, st: 'done', unc: K, by: 'منشی' }); const F = L(id, /./, h.today()).filter(l => l.shOnly).map(l => [l.name, Number(l.qty), Number(l.fee), Number(l.amt)]).sort((a, b) => a[2] - b[2]);
    ok(r.ok !== false && JSON.stringify(F) === JSON.stringify([['بستن هیلینگ · کاشت مجدد', 1, 125000, 0], ['بستن هیلینگ', n - 1, (n - 1) * 250000, 0]]), m + ': the uncovery day: the share of each new base and half of it for the re-implanted one, no amount', { r, F }) }
  /* 6c. the next day one base of the All on X again, with no jaw count, 1 or 4 in the session: only that base was placed, its uncovery is free (the fixture amount is not looked at here); a base placed for the
     first time beside it has its uncovery (other), one the first day placed is not charged again (placed) */
  for (const [t, chips, other, placed] of [['no count', [], 0, 0], ['count 1', ['0:1'], 0, 0], ['count 4', ['0:4'], 0, 0], ['count 4, a new base beside it', ['0:4'], 1, 0], ['count 4, a base of the first day beside it', ['0:4'], 0, 1]]) { const K = ['UR5', 'UR2', 'UL2', 'UL5'], HC = Object.fromEntries(K.map(k => [k, 'cover'])), T2 = other || placed ? ['UR2', 'UL5'] : ['UR2'], K1 = other ? K.slice(0, 3) : K, n1 = K1.length; nm = 'بیمار روز بعد ' + t; id = await mk(nm, null); setData(id, d => { d.s.imp.sel = []; d.s.aox = Object.assign({}, d.s.aox, { sel: ['0:4'].concat(K) }) });
    { const q = setBases(body(id, nm, n1 * UP, {}, { K: K1, HT: HC, finish: false }), 'aox', ['0:' + n1].concat(K1)); r = await h.call('surgery', 'surgSave', q); ok(r.ok && inv(id, UN) === many(n1), t + ': the first session charges its bases', { r, i: inv(id, UN) }) } await h.travel(1); await h.must('staff', 'toSurgery', { id });
    const q = setBases(body(id, nm, (n1 + other) * UP, { rh: 3 }, { K: T2, redo: ['UR2'], HT: HC }), 'aox', chips.concat(T2)); q.session.n = 2; r = await h.call('surgery', 'surgSave', q); const day2 = () => L(id, UN, h.today()).reduce((a, l) => a + Number(l.amt), 0);
    ok(r.ok && day2() === other * UP, t + ': the uncovery of the second session on the invoice', { r, i: inv(id, UN) }); const a = sg(id).actual;
    r = await h.call('staff', 'surgCounts', { id, n: 2, uc: T2.length, by: 'کاربر', cnt: 2, delta: 0, sendId: uuid() }); ok(r.ok && sg(id).actual === a && day2() === other * UP, t + ': the bases placed typed, the same', { r, i: inv(id, UN) }) }
  /* 7. recorded before (rh 2): half, on a rebuild, a count and a correction too */
  const HALF = 'آنکاوری · کاشت مجدد×1@300000 آنکاوری×1@600000'; nm = 'بیمار کاشت مجدد پیشین'; id = await mk(nm, null); r = await save(id, nm, 1.5 * UP, { rh: 2 }, RED); ok(r.ok && inv(id, UN) === HALF, 'before: half', { r, i: inv(id, UN) });
  const b0 = sg(id).actual; r = await cnt(id, 3, UP); ok(r.ok && sg(id).actual === b0 + UP && inv(id, UN) === 'آنکاوری · کاشت مجدد×1@300000 آنکاوری×2@600000', 'before: a count moves it by its own rule', { r, i: inv(id, UN) }); r = await cnt(id, null, -UP); ok(r.ok && sg(id).actual === b0 && inv(id, UN) === HALF, 'before: automatic again', { r, i: inv(id, UN) });
  { const f = body(id, nm, 0, { rh: 2 }, RED); f.n = 1; f.cnt = 2; f.actual = b0; r = await h.call('manager', 'surgFix', f); ok(r.ok && sg(id).sessions[0].rh === 2 && sg(id).actual === b0 && inv(id, UN) === HALF, 'before: corrected, half stays', { r, i: inv(id, UN) }) }
  /* 8. the first session with a re-implant sent by an older page (cnt 1 or none, any rule before 3): refused, nothing recorded; a page that can count again is told so and records it with the free uncovery */
  nm = 'بیمار صفحه‌ی پیشین'; id = await mk(nm, null); { const none = () => !(sg(id).sessions || []).length && !inv(id, /./), q = body(id, nm, 1.5 * UP, { rh: 2 }, RED);
    for (const [t, rh, c] of [['rh 2', 2, 1], ['rh 1, no counts', 1, 0], ['no rule', 0, 1]]) { const x = { ...q, session: { ...q.session, rh }, cnt: c, sendId: uuid() }; if (!rh) delete x.session.rh; if (!c) delete x.cnt;
      r = await h.call('surgery', 'surgSave', x); ok(!r.ok && r.error === REFRESH && none(), 'new session of an older page, ' + t + ': refused, nothing recorded', { r, i: inv(id, UN) });
      r = await h.call('surgery', 'surgSave', { ...x, rc: 1 }); ok(!r.ok && /دوباره حساب می‌شود/.test(r.error) && none(), 'new session of an older page, ' + t + ': a page that can count again is told so', r) }
    r = await h.call('surgery', 'surgSave', { ...q, session: { ...q.session, rh: 3 }, cnt: 2, actual: BASE + UP, rc: 1 }); ok(r.ok && sg(id).sessions.length === 1 && sg(id).actual === BASE + UP && inv(id, UN) === 'آنکاوری×1@600000', 'counted again: recorded, the re-implanted base free', { r, i: inv(id, UN) }) }
  nm = 'بیمار بدون کاشت مجدد'; id = await mk(nm, null); r = await h.call('surgery', 'surgSave', body(id, nm, 2 * UP, {}, { K: RED.K, HT: RED.HT })); ok(r.ok && inv(id, UN) === 'آنکاوری×2@600000', 'older page, no re-implant: recorded as before', { r, i: inv(id, UN) });
  /* a correction by an older page: one that makes a base a re-implant is refused, one of a session that had it before keeps its rule */
  { const was = JSON.stringify(sg(id)), f = body(id, nm, 1.5 * UP, { rh: 2 }, RED); f.n = 1; r = await h.call('manager', 'surgFix', f); ok(!r.ok && r.error === REFRESH && JSON.stringify(sg(id)) === was, 'older page: a correction that adds a re-implant is refused', r) }
  nm = 'بیمار اصلاح پیشین'; id = await mk(nm, null); await save(id, nm, 1.5 * UP, { rh: 2 }, RED); { const f = body(id, nm, 1.5 * UP, { rh: 2 }, RED); f.n = 1; r = await h.call('manager', 'surgFix', f); ok(r.ok && sg(id).sessions[0].rh === 2 && inv(id, UN) === HALF, 'older page: a correction of a session recorded with the half keeps it', { r, i: inv(id, UN) }) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
