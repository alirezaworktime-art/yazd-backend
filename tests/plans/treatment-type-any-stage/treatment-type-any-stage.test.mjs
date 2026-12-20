// treatment-type-any-stage.test.mjs (server): «فقط پایه ایمپلنت» set after the waiting stage (reception / manager) → plan total less the prosthesis part, parts, history, balance, reception settlement, surgery session and invoice follow; set back → the prosthesis part returns; «فقط پروتز» only flags; a stale plan form is refused; a prosthesis session blocks «فقط پایه»
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start();
const row = id => h.sql(`select total, data, queue, status from plans where id='${id}'`)[0];
const data = id => JSON.parse(row(id).data);
const setData = (id, f) => { const d = data(id); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const bal = async id => (await h.must('consultant', 'get', { id })) || {};
const pat = (id, x) => { const hh = data(id).h; return Object.assign({ name: hh.name, nid: hh.nid, date: hh.date, phone: hh.phone, age: hh.age, asst: hh.asst, city: hh.city, ref: hh.ref, note: '', med: data(id).med, pOnly: 0, iOnly: 0, oOnly: 0 }, x || {}) };
const nidOf = b => { const d = String(b).padStart(9, '0').slice(0, 9).split('').map(Number), r = d.reduce((a, x, i) => a + x * (10 - i), 0) % 11; return d.join('') + (r < 2 ? r : 11 - r) };
const ownNid = (id, b) => { const n = nidOf(b); setData(id, d => { d.h.nid = n; }); h.sql(`update plans set nid='${n}' where id='${id}'`); };
const ev = id => h.sql(`select kind, user, role, detail from events where plan='${id}' and kind='planType' order by at`);
try {
  const nm = 'بیمار نوع درمان', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  const T0 = Number(row(id).total), P0 = 12000000; ok(T0 > P0 && ['confirmed', 'modified'].includes(row(id).status) && row(id).queue !== 'waiting', 'a confirmed plan past the waiting stage', { T0, st: row(id).status, q: row(id).queue });
  setData(id, d => { d.parts = { S: T0 - P0, P: P0 }; });
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T0 - P0, by: 'م', note: '' }, sendId: uuid() });
  const b0 = (await bal(id)).bal; ok(b0.total === T0 && b0.rest === P0, 'balance before: total and rest = the prosthesis part', b0);
  const v0 = data(id).updatedAt;
  /* reception: «فقط پایه ایمپلنت» after the waiting stage */
  let r = await h.call('staff', 'queueUpdate', { id, patient: pat(id, { iOnly: 1 }), type: { was: { S: 1, P: 1 } } });
  ok(r.ok && r.total === T0 - P0 && r.was === T0, 'reception sets «فقط پایه ایمپلنت»: total less the stored prosthesis part', r);
  let d = data(id); ok(d.h.iOnly === 1 && d.parts.P === 0 && d.parts.S === T0 - P0 && Number(row(id).total) === T0 - P0, 'flag, parts and plan total stored', { h: d.h.iOnly, parts: d.parts, t: row(id).total });
  ok(d.updatedAt !== v0 && d.h.typeBy && d.h.typeAt, 'version moved; who and when kept', { v0, v: d.updatedAt, by: d.h.typeBy });
  let E = ev(id); ok(E.length === 1 && /کامل.*فقط پایه ایمپلنت/.test(E[0].detail) && E[0].detail.includes(String(T0)) && E[0].detail.includes(String(T0 - P0)), 'history: type before / after and the total before / after', E);
  const g1 = await bal(id); ok(g1.bal.total === T0 - P0 && g1.bal.rest === 0, 'balance: nothing owed for the prosthesis any more', g1.bal);
  ok(!g1.owe || !(Number(g1.owe.now) > 0 || Number(g1.owe.amt) > 0), 'reception settlement: nothing to settle', g1.owe);
  ok(!h.tasks(id).some(t => !t.done && ['impr', 'labready', 'pcall', 'pweek'].includes(t.kind)), 'no open prosthesis task', h.tasks(id));
  /* a stale plan form (opened before the change) is refused */
  { const q = { record: { id, data: Object.assign(JSON.parse(JSON.stringify(d)), { _v: v0, h: Object.assign({}, d.h, { iOnly: 0 }) }), name: nm, nid: d.h.nid, status: row(id).status, total: T0 }, sendId: uuid() };
    const s = await h.call('consultant', 'save', q); ok(!s.ok && s.stale, 'a consultant form opened before the change cannot save the old type and total', s); }
  /* the same type again: no change, no new history */
  r = await h.call('staff', 'queueUpdate', { id, patient: pat(id, { iOnly: 1, city: 'یزد' }) }); ok(r.ok && r.total === undefined && ev(id).length === 1 && Number(row(id).total) === T0 - P0, 'saving the sheet again with the same type changes no money', r);
  /* manager sets it back: the page prices the prosthesis part, which is added */
  r = await h.call('manager', 'queueUpdate', { id, patient: pat(id, { iOnly: 0 }), type: { parts: { S: 0, P: P0 } } });
  ok(r.ok && r.total === T0, 'manager sets it back to «کامل»: the prosthesis part returns', r);
  d = data(id); ok(!d.h.iOnly && d.parts.P === P0 && (await bal(id)).bal.rest === P0, 'parts and balance back', { parts: d.parts });
  r = await h.call('staff', 'queueUpdate', { id, patient: pat(id, { iOnly: 1 }), type: { parts: { S: 0, P: -5 } } }); ok(r.ok && r.total === T0 - P0, 'to «فقط پایه» the server uses the stored part, not the page', r);
  r = await h.call('staff', 'queueUpdate', { id, patient: pat(id, { iOnly: 0 }), type: { parts: { S: 0, P: -5 } } }); ok(!r.ok && Number(row(id).total) === T0 - P0, 'a negative prosthesis part is refused, nothing changes', r);
  r = await h.call('staff', 'queueUpdate', { id, patient: pat(id, { iOnly: 1, pOnly: 1 }) }); ok(!r.ok, 'two types at once are refused', r);
  /* «فقط پروتز»: flags only, no money */
  r = await h.call('staff', 'queueUpdate', { id, patient: pat(id, { pOnly: 1 }), type: { parts: { S: 0, P: P0 } } });
  ok(r.ok && data(id).h.pOnly === 1 && !data(id).h.iOnly && r.total === T0, '«فقط پایه» → «فقط پروتز»: the prosthesis part comes back with the change, pOnly set', r);
  r = await h.call('staff', 'queueUpdate', { id, patient: pat(id, { pOnly: 0 }) }); ok(r.ok && !data(id).h.pOnly && r.total === T0 && ev(id).length === 5, '«فقط پروتز» removed: no money change, history line', { r, n: ev(id).length });
  /* surgery day + invoice follow the new type */
  r = await h.call('staff', 'queueUpdate', { id, patient: pat(id, { iOnly: 1 }) }); ok(r.ok && r.total === T0 - P0, 'set to «فقط پایه» again (stored parts)', r);
  { const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done) || h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk ? tk.id : ''); await h.must('staff', 'toSurgery', { id });
    const OLD = REC.queueAdd[0].req.id, q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
    const T = Number(row(id).total); q.planned = T; q.actual = T; const s = await h.call('surgery', 'surgSave', q); ok(s.ok, 'surgery session saved for the «فقط پایه» patient', s);
    const g = (await bal(id)).bal; ok(g.total === T0 - P0, 'after the surgery the patient owes the surgery part only', g);
    const L = ((await h.must('accountant', 'finSuggest', { id, day: h.today() })).lines || []); ok(L.length && !L.some(l => /روکش|پروتز/.test(l.name)), 'automatic invoice: surgery lines, no prosthesis line', L.map(l => l.name)); }
  /* a draft plan: flags only, the page amount (not owed) */
  const n2 = 'بیمار پیش‌نویس نوع', id2 = await h.add(n2); await h.plan(id2, n2); const t2 = Number(row(id2).total); ownNid(id2, 512345678);
  r = await h.call('staff', 'queueUpdate', { id: id2, dupOk: 1, patient: pat(id2, { iOnly: 1 }), type: { total: t2 - 1000, parts: { S: t2 - 1000, P: 0 } } });
  ok(r.ok && data(id2).h.iOnly === 1 && Number(row(id2).total) === t2 - 1000 && (await bal(id2)).bal.hold, 'draft plan: type and the page amount (a plan not agreed is not owed)', { r, st: row(id2).status });
  /* a prosthesis session recorded: «فقط پایه» refused */
  const n3 = 'بیمار پروتز شده', id3 = await h.add(n3); await h.plan(id3, n3); await h.confirm(id3, n3, 'book'); ownNid(id3, 612345679);
  h.sql(`update plans set pros='${JSON.stringify({ stage: 'impr', sess: [{ day: h.today(), ty: 'impr' }] })}' where id='${id3}'`);
  r = await h.call('staff', 'queueUpdate', { id: id3, dupOk: 1, patient: pat(id3, { iOnly: 1 }), type: { was: { S: 1, P: 1 } } }); ok(!r.ok && !data(id3).h.iOnly, 'a recorded prosthesis session blocks «فقط پایه»', r);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
