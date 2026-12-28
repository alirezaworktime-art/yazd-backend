// session-takes-fixtures-only.test.mjs (server): a surgery session takes only fixtures out of the store (owner, 2026-12-28). A session recorded before that took its covers and healings too:
// its correction, its removal and the full delete of the file bring them back exactly once. A loan fixture replaced in the same session by one of the clinic takes that one.
// Run: node scripts/run-test.mjs tests/surgery/session-takes-fixtures-only/session-takes-fixtures-only.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id;
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; return q };
const key = r => [r.kind, r.b, r.sys || '', r.d, r.l || ''].join('/');
const stock = () => Object.fromEntries(h.sql('select kind, b, sys, d, l, qty from inv_items').map(r => [key(r), r.qty]));
const diff = (a, b) => { const o = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = (b[k] || 0) - (a[k] || 0); if (d) o[k] = d } return o };
const sess = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg).sessions;
const parts = d => Object.keys(d).filter(k => !k.startsWith('fix/')), sum = d => Object.values(d).reduce((a, b) => a + b, 0);
const q1 = s => "'" + String(s).replace(/'/g, "''") + "'";
/* the session as version 2.10.5 recorded it: no mark, and one cover / healing out of the store for each base, with its row in the picture of the same-day correction */
const asRecordedBefore = id => { const o = h.sql(`select surg from plans where id='${id}'`)[0], sg = JSON.parse(o.surg), s = sg.sessions[sg.sessions.length - 1], ids = []; delete s.fxo;
  for (const k of Object.keys(s.imp)) { const m = s.imp[k]; if (!['heal', 'cover'].includes(m.ht)) continue; const sk = [m.ht, m.b.toLowerCase(), (m.sys || '').toLowerCase(), (m.hs || '-'), ''].join('|'), mid = 'old-' + uuid();
    h.sql(`insert or ignore into inv_items (id,k,kind,b,sys,d,l,name,unit,min,qty,act) values ('${uuid()}',${q1(sk)},'${m.ht}',${q1(m.b)},${q1(m.sys || '')},${q1(m.hs || '-')},'','','',0,0,1)`);
    const it = h.sql(`select id from inv_items where k=${q1(sk)}`)[0].id; h.sql(`insert into inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,day) values ('${mid}','${it}',-1,0,'use',${q1(s.savedAt)},'م',${q1('دندان ' + k)},'${id}','x','${h.today()}')`); h.sql(`update inv_items set qty=qty-1 where id='${it}'`); ids.push(mid) }
  const S = JSON.stringify(sg); h.sql(`update plans set surg=${q1(S)} where id='${id}'`);
  const sn = h.sql(`select after from surg_snap where pid='${id}' and n=${sg.sessions.length}`)[0], A = JSON.parse(sn.after); A.moves.push(...ids); const as = JSON.parse(A.plan.surg); delete as.sessions[as.sessions.length - 1].fxo; A.plan.surg = JSON.stringify(as); h.sql(`update surg_snap set after=${q1(JSON.stringify(A))} where pid='${id}' and n=${sg.sessions.length}`);
  return ids.length };
const actual = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg).actual;
const fix = async (id, session) => h.call('manager', 'surgFix', { id, n: 1, session, actual: actual(id), by: 'مدیر', sendId: uuid() });
try {
  let nm = 'بیمار تازه', id = await mk(nm), q = body(id, nm), keys = Object.keys(q.session.imp); keys.forEach((k, i) => { q.session.imp[k].ht = i % 2 ? 'cover' : 'heal' }); q.session.fxo = 0;
  let S = stock(), r = await h.call('surgery', 'surgSave', q), d = diff(S, stock()); ok(r.ok && !parts(d).length && sum(d) === -keys.length, 'a new session takes one fixture for each base, no cover and no healing', { r, d });
  ok(sess(id)[0].fxo === 1 && keys.every(k => ['heal', 'cover'].includes(sess(id)[0].imp[k].ht)), 'the session is marked by the server and keeps its cover / healing choice', sess(id)[0].fxo);
  let b = body(id, nm); keys.forEach(k => { b.session.imp[k].ht = 'cover'; b.session.imp[k].hs = '4.5' }); r = await h.call('surgery', 'surgEdit', { ...b, n: 1 }); ok(r.ok && J(diff(S, stock())) === J(d), 'same-day correction of the covers: the store does not move', [r, diff(S, stock())]);
  b = body(id, nm); keys.forEach(k => { b.session.imp[k].ht = 'heal' }); b.session.fxo = 0; r = await fix(id, b.session); ok(r.ok && r.moved === 0 && J(diff(S, stock())) === J(d) && sess(id)[0].fxo === 1, 'the manager changes covers to healings: nothing moves, a page cannot take the mark away', [r, diff(S, stock())]);
  r = await h.call('manager', 'm1Rep', { op: 'ptDel', id, by: 'مدیر' }); ok(r.ok && J(diff(S, stock())) === '{}', 'full delete of the file: only its fixtures come back', diff(S, stock()));

  // sessions recorded before
  const old = async name => { const id = await mk(name), q = body(id, name); Object.keys(q.session.imp).forEach((k, i) => { q.session.imp[k].ht = i % 2 ? 'cover' : 'heal' }); const S0 = stock(); await h.must('surgery', 'surgSave', q); const n = asRecordedBefore(id); return { id, name, S0, n, q } };
  let o = await old('بیمار قبلی یک'); d = diff(o.S0, stock()); ok(o.n > 0 && sum(d) === -(keys.length + o.n), 'an older session took ' + o.n + ' covers and healings too', d);
  r = await fix(o.id, JSON.parse(JSON.stringify(sess(o.id)[0]))); d = diff(o.S0, stock()); ok(r.ok && r.moved === o.n && !parts(d).length && sum(d) === -keys.length, 'its correction brings them back, the fixtures stay out', { r, d });
  r = await fix(o.id, JSON.parse(JSON.stringify(sess(o.id)[0]))); ok(r.ok && r.moved === 0 && J(diff(o.S0, stock())) === J(d), 'a second correction brings nothing more', r);
  r = await h.call('manager', 'm1Rep', { op: 'ptDel', id: o.id, by: 'مدیر' }); ok(r.ok && J(diff(o.S0, stock())) === '{}', 'then the full delete brings the fixtures back only', diff(o.S0, stock()));
  o = await old('بیمار قبلی دو'); r = await h.call('surgery', 'surgEdit', { ...body(o.id, o.name), n: 1 }); d = diff(o.S0, stock()); ok(r.ok && !parts(d).length && sum(d) === -keys.length && sess(o.id)[0].fxo === 1, 'same-day correction of an older session: covers and healings back once', { r, d });
  o = await old('بیمار قبلی سه'); { const w = stock(); b = body(o.id, o.name); b.actual = 'x'; r = await h.call('surgery', 'surgEdit', { ...b, n: 1 }); ok(!r.ok && J(diff(w, stock())) === '{}' && !sess(o.id)[0].fxo, 'a same-day correction that fails leaves the older session and its stock as they were', { r, d: diff(w, stock()), m: sess(o.id)[0].fxo }) }
  { const w = stock(); r = await h.call('manager', 'm1Rep', { op: 'ptDel', id: o.id, by: 'مدیر' }); ok(r.ok && J(diff(o.S0, stock())) === '{}', 'full delete of a file with an older session: everything it took is back once', diff(o.S0, stock()));
    r = await h.call('manager', 'm1Rep', { op: 'ptRest', tid: r.trash, by: 'مدیر' }); ok(r.ok && J(diff(w, stock())) === '{}', 'the restored file takes the same again', diff(w, stock())) }

  // a loan fixture that fails and is replaced by one of the clinic
  const loan = async (name, f2) => { const id = await mk(name), q = body(id, name), k = Object.keys(q.session.imp)[0]; Object.assign(q.session.imp[k], { src: 'loan', rs: 'fail', rep: 1 }, f2 ? { f2 } : {}); return { id, name, q, k } };
  const f2 = { b: 'برند دوم', sys: 'S', g: 'ko', d: '4', l: '10' };
  let L = await loan('بیمار امانی یک', f2); S = stock(); r = await h.call('surgery', 'surgSave', L.q); d = diff(S, stock()); ok(r.ok && d['fix/برند دوم/S/4/10'] === -1 && sum(d) === -keys.length, 'loan failed, the clinic one placed: only the clinic one leaves the store', { r, d });
  ok(h.sql(`select count(*) n from inv_moves where ref='${L.id}' and type='loan' and delta=0`)[0].n === 1 && h.sql(`select count(*) n from inv_moves where ref='${L.id}' and note like '%فیکسچر دوم%' and delta=-1`)[0].n === 1, 'the store history names both');
  let s2 = JSON.parse(JSON.stringify(sess(L.id)[0])); s2.imp[L.k].rep = 0; delete s2.imp[L.k].f2; r = await fix(L.id, s2); d = diff(S, stock()); ok(r.ok && !d['fix/برند دوم/S/4/10'] && sum(d) === -(keys.length - 1), 'corrected to «not placed again»: it comes back', { r, d });
  s2 = JSON.parse(JSON.stringify(sess(L.id)[0])); s2.imp[L.k].rep = 1; r = await fix(L.id, s2); d = diff(S, stock()); ok(r.ok && sum(d) === -keys.length, 'corrected to the same item placed again: the clinic’s own item leaves', { r, d });
  r = await h.call('manager', 'm1Rep', { op: 'ptDel', id: L.id, by: 'مدیر' }); ok(r.ok && J(diff(S, stock())) === '{}', 'full delete brings the clinic one back, not the loan', diff(S, stock()));
  L = await loan('بیمار امانی دو', null); S = stock(); r = await h.call('surgery', 'surgSave', L.q); ok(r.ok && sum(diff(S, stock())) === -keys.length, 'no second fixture chosen: the same item of the clinic leaves', diff(S, stock()));
  r = await h.call('surgery', 'surgEdit', { ...body(L.id, L.name), n: 1 }); ok(r.ok && sum(diff(S, stock())) === -keys.length, 'same-day correction to a normal implant: one fixture for each base', diff(S, stock()));
  r = await h.call('manager', 'invReport', { kind: 'recon', from: h.today(), to: h.today() }); ok(r.ok && !r.rows.filter(x => x.ref === L.id).length, 'the check of surgery against the store finds no difference', r.rows && r.rows.slice(0, 3));
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 700)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
