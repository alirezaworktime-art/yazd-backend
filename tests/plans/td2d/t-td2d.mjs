// t-td2d (server): td2 #3 All on X brand («کره‌ای هم مجاز»: invoice brand row Italian unless allowed, brand chosen later only Italian / Korean) and td2 #10 edit own section (surgery login corrects a session of 3 days ago → amount, settlement, invoice, balance, history; reception edits the patient after the doctor opened the file; other roles refused). Run: WORKER=<bundle> node t-td2d.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const data = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
const setData = (id, d) => h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`);
const mk = async (name, edit) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); if (edit) { const d = data(id); edit(d); setData(id, d) }
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, finish) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = !!finish; return q };
const sv = () => Object.fromEntries(h.sql('select id, name from fin_svc').map(x => [x.id, x.name]));
const lines = (id, day) => { const S = sv(), L = []; for (const v of h.sql(`select lines, day from fin_inv where plan='${id}' and st='ok'` + (day ? ` and day='${day}'` : ''))) for (const l of JSON.parse(v.lines || '[]')) L.push(Object.assign({}, l, { nm: S[l.svc] || l.name })); return L };
const aoxSes = (q, g, keys) => { const s = q.session; s.s.imp.sel = []; s.imp = {}; s.s.aox = Object.assign({}, s.s.aox, { sel: ['0:4'].concat(keys) });
  keys.forEach(k => { s.imp[k] = { b: g ? (g === 'ko' ? 'Dentium' : 'JD') : 'دستی', sys: g ? 'x' : '', g: g || '', d: '4', l: '10', ht: 'cover', hs: '', rs: 'new' } }); return q };
try {
  // ---- #3: All on X without «کره‌ای هم مجاز», an Iranian brand left on the plan, a fixture typed by hand → the brand row is Italian
  const nA = 'آل آن ایکس ایتالیایی', A = await mk(nA, d => { d.brand = 'ir'; d.s.aox.sel = ['0:4']; d.s.imp.sel = [] });
  let q = aoxSes(body(A, nA, true), '', ['UR1', 'UR3', 'UL1', 'UL3']); q.brand = 'ir'; let r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'All on X session saved (fixtures typed by hand)', r);
  let L = lines(A).filter(l => /هزینه جراحی/.test(l.nm)); ok(L.length && L.every(l => l.nm === 'هزینه جراحی ایتالیایی') && L.reduce((a, l) => a + Number(l.qty), 0) === 4, 'invoice: 4 × «هزینه جراحی ایتالیایی», never Iranian', L.map(l => [l.nm, l.qty, l.price]));
  ok(L.every(l => Number(l.price) === 21000000), 'at the plan\'s Italian tariff', L.map(l => l.price));
  // ---- #3: «کره‌ای هم مجاز» + Korean chosen, Korean fixtures → Korean row at the Korean tariff
  const nB = 'آل آن ایکس کره‌ای', B = await mk(nB, d => { d.brand = 'ko'; d.s.aox.sel = ['0:4']; d.s.aox.isel = ['ko:ok']; d.s.imp.sel = [] });
  q = aoxSes(body(B, nB, true), 'ko', ['UR1', 'UR3', 'UL1', 'UL3']); q.brand = 'ko'; r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'Korean All on X session saved', r);
  L = lines(B).filter(l => /هزینه جراحی/.test(l.nm)); ok(L.length && L.every(l => l.nm === 'هزینه جراحی کره ای' && Number(l.price) === 14500000) && L.reduce((a, l) => a + Number(l.qty), 0) === 4, 'invoice: 4 × «هزینه جراحی کره ای» at the Korean tariff', L.map(l => [l.nm, l.qty, l.price]));
  // ---- #3: the brand chosen later: only a brand the plan offers
  const nC = 'آل آن ایکس برند بعدا', C = await h.add(nC); await h.plan(C, nC); await h.confirm(C, nC, 'book');
  { const d = data(C); d.s.aox.sel = ['0:4']; d.s.imp.sel = []; d.brand = 'ref'; d.pay = Object.assign({}, d.pay, { blater: 1 }); setData(C, d) }
  for (const b of ['ko', 'ir', 'sw']) { r = await h.call('staff', 'pl10Brand', { id: C, brand: b, total: 1, parts: { S: 1, P: 0 }, sendId: uuid() }); ok(r.ok === false && /فقط برند ایتالیایی/.test(r.error), 'brand later «' + b + '» refused: All on X without «کره‌ای هم مجاز»', r) }
  r = await h.call('staff', 'pl10Brand', { id: C, brand: 'it', total: 1, parts: { S: 1, P: 0 }, sendId: uuid() }); ok(!/All on X/.test(String(r.error || '')), 'Italian passes the brand check (the amount check follows)', r);
  { const d = data(C); d.s.aox.isel = ['ko:ok']; setData(C, d) } r = await h.call('staff', 'pl10Brand', { id: C, brand: 'ir', total: 1, parts: { S: 1, P: 0 }, sendId: uuid() }); ok(r.ok === false && /ایتالیایی یا کره‌ای/.test(r.error), 'with «کره‌ای هم مجاز»: Iranian still refused', r);
  r = await h.call('staff', 'pl10Brand', { id: C, brand: 'ko', total: 1, parts: { S: 1, P: 0 }, sendId: uuid() }); ok(!/All on X/.test(String(r.error || '')), 'with «کره‌ای هم مجاز»: Korean passes the brand check', r);

  // ---- #10: the surgery login corrects a session of 3 days ago (its own section)
  const nm = 'بیمار اصلاح جراحی', id = await mk(nm); const q1 = body(id, nm, true); const planned = Number(h.sql(`select total from plans where id='${id}'`)[0].total); q1.actual = planned; q1.planned = planned;
  r = await h.call('surgery', 'surgSave', q1); ok(r.ok, 'session recorded, surgery finished', r); const day0 = h.today();
  const imp0 = lines(id, day0).filter(l => /هزینه جراحی/.test(l.nm)).reduce((a, l) => a + Number(l.qty), 0);
  const bal0 = (await h.must('consultant', 'get', { id })).bal || {};
  await h.travel(3);
  r = await h.call('surgery', 'surgEdit', { ...body(id, nm, true), n: 1 }); ok(r.ok === false && /اصلاح جلسه‌ی جراحی/.test(r.error), 'the same-day edit now points to «اصلاح جلسه‌ی جراحی» (no «به مدیر بگویید»)', r);
  for (const role of ['staff', 'consultant', 'accountant', 'lab']) { r = await h.call(role, 'surgFix', { id, n: 1, session: q1.session, actual: planned, sendId: uuid() }); ok(r.ok === false, role + ': another role\'s section → refused', r && r.error) }
  const keys = Object.keys(q1.session.imp), drop = keys[keys.length - 1], s2 = body(id, nm, true).session; delete s2.imp[drop]; for (const k of Object.keys(s2.s || {})) { const sec = s2.s[k]; if (sec && Array.isArray(sec.sel)) sec.sel = sec.sel.filter(t => t !== drop) }
  r = await h.call('surgery', 'surgFix', { id, n: 1, session: s2, actual: planned - 21000000, by: 'دکتر علویکیا', sendId: uuid() }); ok(r.ok, 'surgery login: the session of 3 days ago corrected', r);
  const sg = JSON.parse(h.sql(`select surg, settle from plans where id='${id}'`)[0].surg), st = h.sql(`select settle from plans where id='${id}'`)[0].settle;
  ok(sg.actual === planned - 21000000 && sg.diff === -21000000 && st === 'pending', 'patient cost recomputed (actual, difference) → «منتظر تسویه»', { a: sg.actual, d: sg.diff, st });
  ok(sg.sessions[0].edited && sg.sessions[0].edited.by === 'دکتر علویکیا' && sg.sessions[0].edited.role === 'surgery' && !sg.sessions[0].edited.mgr, 'the session carries who corrected it and when', sg.sessions[0].edited);
  const imp1 = lines(id, day0).filter(l => /هزینه جراحی/.test(l.nm)).reduce((a, l) => a + Number(l.qty), 0);
  ok(imp1 === imp0 - 1, 'the automatic invoice of that day follows: one implant line less', { imp0, imp1 });
  const bal1 = (await h.must('consultant', 'get', { id })).bal || {}; ok(bal1.total === bal0.total - 21000000, 'patient file balance follows the new cost', { bal0, bal1 });
  const ev = h.sql(`select title, user, role, at from events where plan='${id}' and kind='surgFix'`); ok(ev.length === 1 && /پزشک/.test(ev[0].title) && /دکتر علویکیا/.test(ev[0].title) && ev[0].role === 'surgery' && ev[0].at, 'history: who, role and time of the correction', ev);
  r = await h.call('manager', 'surgFix', { id, n: 1, session: body(id, nm, true).session, actual: planned, sendId: uuid() }); ok(r.ok && JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg).actual === planned, 'the manager edits any session too (back to the full session)', r);
  // ---- #10: reception edits the patient after the doctor opened the file; the treatment type stays with the plan
  { const d = data(id); d.h.iOnly = 1; setData(id, d) }
  const P = Object.assign({}, data(id).h, { name: nm + ' اصلاح‌شده', nid: String(2000000000 + Math.floor(Math.random() * 7999999999)), phone: '0912' + String(1000000 + Math.floor(Math.random() * 8999999)), city: 'یزد', iOnly: 0, pOnly: 1, med: { y: {}, t: {}, other: 'حساسیت به پنی‌سیلین' }, note: 'یادداشت پذیرش' });
  r = await h.call('staff', 'queueUpdate', { id, patient: P, dupOk: 1, sendId: uuid() }); const d1 = data(id);
  ok(r.ok && d1.h.name === nm + ' اصلاح‌شده' && d1.h.city === 'یزد' && d1.note === 'یادداشت پذیرش' && h.sql(`select name from plans where id='${id}'`)[0].name === nm + ' اصلاح‌شده', 'reception: name, city, note edited after surgery', { r, h: d1.h });
  ok(d1.h.iOnly === 1 && !d1.h.pOnly, 'the treatment type (plan\'s) is kept', d1.h);
  r = await h.call('surgery', 'queueUpdate', { id, patient: P, dupOk: 1 }); ok(r.ok === false, 'surgery login cannot edit reception\'s section', r);
  ok(h.sql(`select count(*) c from audit where target='${id}' and action='queueUpdate'`)[0].c >= 1, 'change log has the reception edit');
  { const tb = await h.call('accountant', 'finTrial', {}); const rows = (tb && (tb.rows || tb.items)) || []; const dr = rows.reduce((a, x) => a + (Number(x.dr) || 0), 0), cr = rows.reduce((a, x) => a + (Number(x.cr) || 0), 0); ok(tb && tb.ok !== false && Math.abs(dr - cr) < 1, 'accounting trial balance balanced', { dr, cr }) }
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 700)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
