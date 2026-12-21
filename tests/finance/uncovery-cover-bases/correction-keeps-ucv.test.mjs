// correction-keeps-ucv.test.mjs (server): td4 #11 review — a session's uncovery rule (ucv) is its own: the same-day edit (surgEdit) and the correction from the
// patient file (surgFix) keep the stored session's ucv whatever the request carries. A td4 session (2 of 6 bases «کاور») corrected by a request without ucv still
// bills «آنکاوری» × 2; a session saved before td4 (no ucv) corrected by a request with ucv: 1 still bills × 6. Run: WORKER=<bundle> node …
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const UNC = 500000, FEE = 200000, TEETH = ['UR6', 'UR5', 'UR4', 'UL4', 'UL5', 'UL6'], HT = { UR6: 'cover', UR5: 'cover', UR4: 'heal', UL4: 'heal', UL5: 'chl', UL6: 'none' };
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
  setData(id, d => { d.pay.unc = UNC; d.s.imp = Object.assign({}, d.s.imp, { sel: TEETH.slice(), jc: {} }); d.s.ovd = Object.assign({}, d.s.ovd, { sel: [] }); });
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, ucv, redo) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action;
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.session.st = {}; q.session.s.ext.sel = [];
  q.session.s.imp = Object.assign({}, q.session.s.imp, { sel: TEETH.slice(), jc: {} }); q.session.s.ovd = Object.assign({}, q.session.s.ovd, { sel: [] }); q.session.imp = {};
  TEETH.forEach(k => { q.session.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: HT[k], hs: '', rs: redo === k ? 'redo' : 'new' }; });
  if (redo) q.session.rh = 1; if (ucv) q.session.ucv = 1; else delete q.session.ucv; delete q.session.hlk; delete q.session.hl; q.session.unc = 3; q.planned = T(id); q.actual = T(id); return q };
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const lines = id => { const pn = Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name])), L = [];
  for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) L.push({ n: l.name, q: Number(l.qty), price: Number(l.price), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '' }); return L };
const stockKinds = id => h.sql(`select i.kind k, count(*) n from inv_moves m join inv_items i on i.id=m.item where m.ref='${id}' and m.type='use' group by i.kind`).reduce((a, r) => (a[r.k] = Number(r.n), a), {});
const ses = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg).sessions.slice(-1)[0];
const fix = (id, name, ucv, act) => { const q = body(id, name, ucv); q.n = 1; q.sendId = uuid(); return h.call(act === 'surgFix' ? 'manager' : 'surgery', act, q) };
try {
  const U = SV('آنکاوری'); h.sql(`insert or replace into fin_fee (svc,payee,amount) select '${U.id}', id, ${FEE} from fin_payee where name like '%علوی%'`);
  const run = async (tag, act, ucv0, ucv1, want) => { const nm = 'بیمار اصلاح ' + tag, id = await mk(nm);
    let r = await h.call('surgery', 'surgSave', body(id, nm, ucv0)); ok(r.ok, tag + ': session saved', r);
    r = await fix(id, nm, ucv1, act); ok(r && r.ok, tag + ': ' + act + ' accepted', r);
    const s = ses(id); ok(ucv0 ? s.ucv === 1 : s.ucv === undefined, tag + ': the stored session keeps its own ucv (' + (ucv0 ? '1' : 'none') + ')', { ucv: s.ucv });
    await h.must('accountant', 'finSync', {}); const L = lines(id).filter(l => l.n === 'آنکاوری');
    ok(L.length === 1 && L[0].q === want && L[0].amt === want * UNC && L[0].fee === 0 && L[0].p === 'کلینیک', tag + ': invoice «آنکاوری» × ' + want + ' after the correction (td4 #8: clinic income, the share on the uncovery day)', L); };
  await run('A', 'surgEdit', true, false, 2);   /* td4 session, same-day edit from a page without ucv */
  await run('B', 'surgEdit', false, true, 6);   /* old session, same-day edit carrying ucv: 1 */
  await run('C', 'surgFix', true, false, 2);    /* td4 session, file correction without ucv */
  await run('D', 'surgFix', false, true, 6);    /* old session, file correction carrying ucv: 1 */
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
