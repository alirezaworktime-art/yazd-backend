// the server-only files of the tests of the general discount: a plan of 30M surgery and 21M prosthesis, its surgery, its books, and the request the page sends (gd)
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); export const { uuid, REC } = A; export const M=1e6;
export const h = await A.start(), OLD = REC.surgSave[0].req.id;
export const row = id => { const x = h.sql(`select total, data, surg, settle from plans where id='${id}'`)[0], d = JSON.parse(x.data); return { total: Number(x.total), pay: d.pay, parts: d.parts, d, settle:x.settle, sg: JSON.parse(x.surg || 'null') } };
export const file = async (name, disc) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data), S = disc ? 28.5 * M : 30 * M;
  Object.assign(d.pay, { exact: 1, opt: '2', cs: '100', cash: '', n1: '', disc: disc ? '5' : '0' }); d.parts = { S, P: 21 * M }; d.ctot = S + 21 * M; delete d.q7t; h.sql(`update plans set total=${S + 21 * M}, data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); return id };
export const refer = async id => { await h.call('consultant', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, 'x', 'surg', h.today(), tk.id); return h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون', by: 'منشی' }) };
export const op = (id, T, x = {}, role='surgery', act='surgSave') => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)), s = q.session; delete q.action; s.at = new Date(Date.now() + h.off() * 864e5).toISOString(); Object.assign(q, { sendId: uuid(), pm: 1, dupOk: 1, exact: 1, cq: 0, finish: true, planned: row(id).total, prs: T.length * 10.5 * M, actual: T.length * 25.5 * M }, x);
  s.s.imp.sel = T; s.s.crw.sel = T; s.s.ext.sel = []; s.st = {}; s.imp = Object.fromEntries(T.map(t => [t, { ...REC.surgSave[0].req.session.imp.UR6, ht: 'cover' }])); return h.call(role, act, q) };
export const T2 = ['UR6', 'LR6'], invs = id => h.sql(`select id, day, by, total, discC, discD, net, fees, gdT, cd, cr, note from fin_inv where plan='${id}' and st='ok'`), sum = (id, k) => invs(id).reduce((a, v) => a + (Number(v[k]) || 0), 0);
export const ledger = async id => { await h.must('accountant', 'finSync', {}); return Number(h.sql(`select coalesce(sum(dr)-sum(cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b) }, bal = async id => (await h.must('consultant', 'get', { id })).bal;
export const lines = id => h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v=>JSON.parse(v.lines)).map(l=>({n:l.name,cat:l.cat,amt:l.amt,p:l.pname,sp:l.spn,fee:l.fee,net:l.feeNet}));
export const share = async (id,amt=3300000) => { const l = JSON.parse(h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)[0].lines).find(x => x.payee); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${l.svc}','${l.payee}',${amt})`); return l };
/* what the page sends: amt of the surgery part; no prosthesis change */
export const gd = (id, amt, w='c', x={}, role='staff') => { const r=row(id), p=r.pay, a0=Number(p.gdAmt)||0, cash=String(p.disc)==='5'&&p.cs==='100', k=cash?.95:1; const G=Math.round(r.parts.S/k)+a0-amt, P=r.parts.P, n=((r.sg||{}).sessions||[]).length;
  return h.call(role,'genDisc',Object.assign({id,amt,w:amt?w:'',why:amt?'x':'',gross:G,total:Math.round(G*k)+P,parts:{S:G,P},by:'م'},n?{seen:n,surgD:Math.round((a0-amt)*k)}:{},x)) };
await h.must('accountant','finSync',{});
let bad = 0; const J = (x, n = 900) => String(JSON.stringify(x)).slice(0, n);
export const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
export const part = async (t, f) => { try { await f() } catch (e) { ok(false, t + ' stopped: ' + String(e.stack).slice(0, 500)) } };
/* the parts of the discount day by day: [clinic, doctors] */
export const days = id => { const D = {}; invs(id).forEach(v => { const k = v.cr ? JSON.parse(v.cr).day : v.day, x = D[k] ||= [0, 0]; x[0] += v.discC; x[1] += v.discD }); return Object.keys(D).sort().map(k => D[k]) };
export const books = async id => [(await bal(id)).total, await ledger(id), sum(id, 'net'), sum(id, 'fees')];
export const next = async (id, n = 3) => { h.sql(`update plans set queue='surgery' where id='${id}'`); await h.travel(n) };
export const finish = () => { h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0) };
