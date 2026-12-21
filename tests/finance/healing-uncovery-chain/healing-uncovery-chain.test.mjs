// healing-uncovery-chain.test.mjs (server): td3 #2/#5/#16 — overdenture bases ticked «هیلینگ بسته شد» on the surgery day → ses.hl / hlk → «هیلینگ امانی» × ticked
// on the invoice; uncovery × every unit placed at the plan tariff with the surgeon's share; «عودت هیلینگ» (whole and partial) → refund → the patient is in debt
// neither in the file nor in the accounts (1106); no return during a surgery course; an older session keeps its typed count. Run: WORKER=<bundle> node …
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const HP = 1000000, UNC = 500000, BASES = ['UR3', 'UR1', 'UL1', 'UL3'];
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
  setData(id, d => { d.pay.unc = UNC; d.s.imp.sel = []; d.s.ovd = Object.assign({}, d.s.ovd, { sel: ['U:4'] }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); });
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id); await pay(id, T(id)); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, finish, heal) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action;
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = !!finish; q.session.st = {}; q.session.s.ext.sel = []; q.session.s.imp.sel = [];
  q.session.s.ovd = Object.assign({}, q.session.s.ovd, { sel: ['U:4'].concat(BASES) }); q.session.imp = {};
  BASES.forEach(k => { q.session.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: heal.includes(k) ? 'heal' : 'cover', hs: '', rs: 'new' }; });
  q.session.hlk = heal.concat(['UR3x']); q.session.hl = 99; q.planned = T(id); q.actual = T(id) + heal.length * HP; return q };
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const lines = id => { const pn = Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name])), L = [];
  for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) L.push({ n: l.name, q: Number(l.qty), price: Number(l.price), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '' }); return L };
const bal = async id => (await h.must('consultant', 'get', { id })).bal || {};
const led = id => { const r = h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0]; return Number(r.b) || 0 };
const sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg);
function pay(id, amount) { return h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() }); }
try {
  const U = SV('آنکاوری'); h.sql(`insert or replace into fin_fee (svc,payee,amount) select '${U.id}', id, 200000 from fin_payee where name like '%علوی%'`);
  /* A: overdenture patient (not «فقط پایه»), 4 bases, 3 closed with a healing, paid in full, then all 3 returned */
  const nA = 'بیمار اوردنچر هیلینگ', A = await mk(nA);
  const qA = body(A, nA, false, ['UR3', 'UR1', 'UL1']);
  let r = await h.call('surgery', 'surgSave', qA); ok(r.ok, 'A: session saved (not finished) with 3 of 4 bases ticked', r);
  const s1 = sg(A).sessions.slice(-1)[0]; ok(s1.hl === 3 && J(s1.hlk) === J(['UR3', 'UR1', 'UL1']), 'A: ses.hl = the ticked bases (typed 99 and an unknown tooth ignored)', { hl: s1.hl, hlk: s1.hlk });
  r = await h.call('staff', 'hlReturn', { id: A, n: 1, sendId: uuid() }); ok(!r.ok, 'A: no return while the surgery course is open', r);
  const tk = h.tasks(A).filter(t => t.kind === 'uncover'); ok(tk.length === 1 && tk[0].info === 'UL3', 'A: only the cover base gets the uncovery booking', tk.map(t => t.info));
  let L = lines(A); console.log('linesA', J(L.map(l => [l.n, l.q, l.price, l.fee, l.p]), 900));
  const H = L.filter(l => l.n === 'هیلینگ امانی'), Un = L.filter(l => l.n === 'آنکاوری');
  ok(H.length === 1 && H[0].q === 3 && H[0].price === HP, '#2/#5 invoice: «هیلینگ امانی» × 3 at the tariff', H);
  ok(Un.length === 1 && Un[0].q === 4 && Un[0].price === UNC && Un[0].amt === 4 * UNC, '#16 invoice: «آنکاوری» × 4 (every base) at the plan tariff', Un);
  ok(Un.length === 1 && Un[0].fee === 0 && Un[0].p === 'کلینیک', '#16 td4 #8: the uncovery is clinic income, no share on the surgery day (the uncovering doctor gets it that day)', Un);
  const from = h.today(), dr = await h.must('manager', 'm1Rep', { op: 'drRep', from, to: from }); const DR = (dr.rows || []).filter(x => x.plan === A && x.svc === 'آنکاوری');
  ok(DR.length && DR.reduce((a, x) => a + x.fee, 0) === 0, '#16 «گزارش پزشکان»: no uncovery share on the surgery day', DR);
  { const t = await h.call('staff', 'toSurgery', { id: A }); if (!t.ok) await h.must('consultant', 'toSurgery', { id: A, ok: 1, force: 1 }); }
  const qF = body(A, nA, true, []); qF.session.imp = {}; qF.session.s.ovd.sel = []; qF.session.hlk = []; qF.dupOk = 1; qF.planned = T(A); qF.actual = T(A) + 3 * HP; qF.session.fu = [];
  r = await h.call('surgery', 'surgSave', qF); ok(r.ok, 'A: surgery finished (an empty last session)', r);
  ok(sg(A).diff === 3 * HP, 'A: the surgery difference holds the 3 healings', sg(A).diff);
  const b0 = await bal(A); await pay(A, b0.rest); await h.must('accountant', 'finSync', {});
  const b1 = await bal(A); ok(b1.rest === 0, 'A: paid in full', b1); const l1 = led(A); console.log('ledger after pay', l1);
  r = await h.must('staff', 'hlReturn', { id: A, n: 3, by: 'پذیرش', sendId: uuid() }); ok(r.amount === 3 * HP && r.refund === 3 * HP, 'A: return 3 → 3,000,000 open refund', r);
  const rf = h.sql(`select id from refunds where plan='${A}' and st='open'`)[0]; await h.must('accountant', 'refundPay', { rid: rf.id, method: 'cash' }); await h.must('accountant', 'finSync', {});
  const b2 = await bal(A); ok(!(b2.rest > 0) && !b2.credit && b2.rfOpen === 0, 'A: after the refund the file owes nothing and has no credit', b2);
  ok(led(A) === l1, 'A: the accounts (1106) are where they were before the return — not in debt', { before: l1, after: led(A) });
  /* B: overdenture, paid only the plan (not the healings), returns 1 of 2: owes only the one left, the accounts agree */
  const nB = 'بیمار اوردنچر نیمه', B = await mk(nB);
  r = await h.call('surgery', 'surgSave', body(B, nB, true, ['UR3', 'UL3'])); ok(r.ok, 'B: surgery with 2 healings finished', r);
  await h.must('accountant', 'finSync', {}); const lb = led(B);
  r = await h.must('staff', 'hlReturn', { id: B, n: 1, by: 'پذیرش', sendId: uuid() }); ok(r.amount === HP && !r.refund, 'B: return 1 of 2 not paid for: no refund', r);
  await h.must('accountant', 'finSync', {}); const bb = await bal(B);
  ok(bb.rest === HP && !bb.credit, 'B: the file owes only the healing still out', bb);
  ok(led(B) === lb - HP, 'B: the accounts fall by the returned healing', { before: lb, after: led(B) });
  /* C: an older page (no ticks) keeps its typed count */
  const nC = 'بیمار صفحه‌ی قدیمی', C = await mk(nC); const qC = body(C, nC, true, ['UR3']); delete qC.session.hlk; qC.session.hl = '۲';
  r = await h.call('surgery', 'surgSave', qC); ok(r.ok && sg(C).sessions.slice(-1)[0].hl === 2 && !sg(C).sessions.slice(-1)[0].hlk, 'C: a session without ticks keeps its typed count (2)', sg(C).sessions.slice(-1)[0]);
  /* D: a plan without the uncovery tariff: the service list price (td1 #15), still one per base */
  const nD = 'بیمار بدون تعرفه آنکاوری', D = await mk(nD); setData(D, d => { d.pay.unc = ''; });
  r = await h.call('surgery', 'surgSave', body(D, nD, true, [])); ok(r.ok, 'D: saved', r);
  const UD = lines(D).filter(l => l.n === 'آنکاوری'); ok(UD.length === 1 && UD[0].q === 4 && UD[0].price === Number(SV('آنکاوری').price) && UD[0].fee === 0, 'D: «آنکاوری» × 4 at the service list price (clinic income)', UD);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
