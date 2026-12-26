// clinic-income-shares.test.mjs (server): pontic, crowns, uncovery and healing are clinic income. Charged on the surgery day (owner, 2026-12-26) pontic, healing
// and uncovery have no doctor and no share; a doctor's share is paid on the uncovery day and for the prosthesis steps he did: surgery day → patient cost → balance → invoice line → share → journal (2103) →
// «گزارش پزشکان»; uncovery: billed with the surgery (no share), the uncovering doctor's share on the uncovery day; prosthesis impression; and the one-time
// rebuild of an automatic invoice recorded the old way (line to the surgeon), a manual one kept. Run: WORKER=<bundle> node clinic-income-shares.test.mjs
import { freePort } from '../../harness/free-port.mjs';
import { start, uuid, REC, PW } from '../../harness/audit/A.mjs';
import { spawn } from 'node:child_process'; import path from 'node:path';
const W = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const dbf = h.sql('pragma database_list')[0].file, dir = path.dirname(dbf); let p = null, log = '';
const boot = async () => { if (p) { p.kill(); await W(1500); } const port = await freePort(); log = '';
  p = spawn(process.execPath, ['--no-warnings', new URL('../../harness/audit/server-clock.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], { env: { ...process.env, APP_DIR: path.join(dir, 'app'), DB_FILE: dbf, RUN_DIR: dir, PORT: String(port), HOST: '127.0.0.1', IMPORT_KEY: '' } });
  p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d); for (let i = 0; i < 150 && !/listening/.test(log); i++) await W(100);
  const url = `http://127.0.0.1:${port}/`; return async (role, action, body = {}) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: role ? PW[role] : undefined, ...body }) })).json(); };
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const HP = 1000000, UNC = 500000, BASES = ['UR3', 'UR1', 'UL1', 'UL3'];
function pay(id, amount) { return h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() }); }
const mk = async (name, f) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); if (f) setData(id, f);
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id); await pay(id, T(id)); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, finish) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action;
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = !!finish; q.planned = T(id); q.actual = T(id); return q };
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const PID = w => h.sql(`select id from fin_payee where name like '%${w}%'`)[0].id;
const lines = id => { const pn = PN(), L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]'))
  L.push({ n: l.name || '', q: Number(l.qty), price: Number(l.price), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '', sp: pn[l.sp] || '', sh: !!l.shOnly }); return L };
const sum = (L, k) => L.reduce((a, l) => a + l[k], 0);
const due = id => { const r = h.sql(`select coalesce(sum(cr),0) c from fin_line where live=1 and acc='2103' and party='d:${id}'`)[0]; return Number(r.c) || 0 };
const drRows = async (plan, svc) => { const from = h.today(), r = await h.must('manager', 'm1Rep', { op: 'drRep', from, to: from }); return (r.rows || []).filter(x => x.plan === plan && x.svc === svc) };
const sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg);
try {
  const alv = PID('علوی'), sad = PID('صادقی');
  const fee = (svc, pid, a) => h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${svc === 'هیلینگ امانی' ? 'svtd1hl' : SV(svc).id}', '${pid}', ${a})`);
  fee('پوینتیک', alv, 400000); fee('هیلینگ امانی', alv, 100000); fee('آنکاوری', alv, 200000); fee('بستن هیلینگ', sad, 250000); fee('قالبگیری پایه', sad, 300000);
  /* A: two pontics on the surgery day → the clinic's line, no doctor and no share although the share table has one */
  const nA = 'بیمار پونتیک کلینیک', A = await mk(nA); const qA = body(A, nA, true); qA.session.s.ext.sel = []; qA.session.st = {}; qA.session.s.pon = Object.assign({}, qA.session.s.pon, { sel: ['UR4', 'UR5'] });
  const due0 = due(alv); let r = await h.call('surgery', 'surgSave', qA); ok(r.ok, 'A: surgery with 2 pontics saved', r);
  await h.must('accountant', 'finSync', {});
  const PA = lines(A).filter(l => l.n === 'پوینتیک'); console.log('A', J(PA, 600));
  ok(PA.length && PA.every(l => l.p === 'کلینیک' && !l.sp), 'A: the pontic line is the clinic\'s, no doctor on it', PA);
  ok(sum(PA, 'q') === 2 && sum(PA, 'fee') === 0, 'A: 2 pontics, no share', PA);
  const ptA = Number(SV('پوینتیک').price) || 0, dA = await drRows(A, 'پوینتیک');
  ok(sum(PA, 'amt') === sum(PA, 'q') * (PA[0] ? PA[0].price : 0) && sum(PA, 'amt') > 0, 'A: the patient\'s amount is the clinic\'s revenue (qty × price)', { PA, ptA });
  ok(dA.length === 1 && dA.every(x => x.clinic && !x.doc && x.fee === 0 && x.qty === 2), 'A: «گزارش پزشکان»: the clinic\'s, no doctor', dA);
  { const own = lines(A).filter(l => /علوی/.test(l.p)); ok(due(alv) - due0 === sum(own, 'fee'), 'A: the journal owes the surgeon only the share of his own lines (2103)', { before: due0, after: due(alv), own }); }
  /* B: overdenture 4 bases, 3 healings, uncovery billed with the surgery (no share), then uncovered by صادقی → his share that day */
  const nB = 'بیمار هیلینگ آنکاوری کلینیک', B = await mk(nB, d => { d.pay.unc = UNC; d.s.imp.sel = []; d.s.ovd = Object.assign({}, d.s.ovd, { sel: ['U:4'] }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); });
  const qB = body(B, nB, true); qB.session.st = {}; qB.session.s.ext.sel = []; qB.session.s.imp.sel = []; qB.session.s.ovd = Object.assign({}, qB.session.s.ovd, { sel: ['U:4'].concat(BASES) }); qB.session.imp = {};
  BASES.forEach(k => { qB.session.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: k === 'UL3' ? 'cover' : 'heal', hs: '', rs: 'new' }; }); qB.session.hlk = ['UR3', 'UR1', 'UL1']; qB.actual = T(B) + 3 * HP;
  r = await h.call('surgery', 'surgSave', qB); ok(r.ok, 'B: surgery with 3 healings saved', r);
  let LB = lines(B); console.log('B', J(LB.map(l => [l.n, l.q, l.price, l.amt, l.fee, l.p, l.sp, l.sh]), 900));
  const HB = LB.filter(l => l.n === 'هیلینگ امانی'), UB = LB.filter(l => l.n === 'آنکاوری');
  ok(HB.length === 1 && HB[0].q === 3 && HB[0].amt === 3 * HP && HB[0].p === 'کلینیک' && !HB[0].sp && HB[0].fee === 0, 'B: healing × 3 is the clinic\'s, no doctor and no share', HB);
  ok(UB.length === 1 && UB[0].q === 4 && UB[0].amt === 4 * UNC && UB[0].p === 'کلینیک' && UB[0].fee === 0 && !UB[0].sp, 'B: uncovery × 4 billed with the surgery, the clinic\'s, no share yet', UB);
  const bB = (await h.must('consultant', 'get', { id: B })).bal || {}; ok(bB.rest === 3 * HP, 'B: the patient owes the healings (the plan paid)', bB);
  const tk = h.tasks(B).find(t => t.kind === 'uncover' && !t.done); ok(!!tk, 'B: the uncovery task', h.tasks(B).map(t => t.kind));
  await h.must('staff', 'apptSave', { appt: { plan: B, name: nB, phone: '09131234567', day: h.today(), time: '12:00', dur: '30', kind: 'uncover', doc: 'دکتر صادقی', note: '', by: 'منشی', onl: '0' }, aid: '', task: tk.id, sendId: uuid() });
  r = await h.call('staff', 'taskDone', { id: tk.id, how: 'did', note: '', by: 'منشی' }); ok(r.ok, 'B: uncovered by دکتر صادقی', r);
  const pr = JSON.parse(h.sql(`select pros from plans where id='${B}'`)[0].pros || '{}'); ok(pr.unc && pr.unc.UL3 && /صادقی/.test(pr.unc.UL3.by), 'B: pr.unc records who uncovered', pr.unc);
  LB = lines(B); const SB = LB.filter(l => l.n === 'بستن هیلینگ' && l.sh); console.log('B2', J(LB.filter(l => l.n === 'آنکاوری'), 600));
  ok(SB.length === 1 && SB[0].q === 1 && SB[0].amt === 0 && SB[0].fee === 250000 && /صادقی/.test(SB[0].sp) && SB[0].p === 'کلینیک', 'B: the uncovering doctor\'s share 1 × 250,000, no amount', SB);
  const bB2 = (await h.must('consultant', 'get', { id: B })).bal || {}; ok(bB2.rest === bB.rest, 'B: the share line changes nothing the patient owes', { before: bB, after: bB2 });
  const dB = await drRows(B, 'بستن هیلینگ'); ok(dB.reduce((a, x) => a + x.fee, 0) === 250000 && dB.filter(x => x.fee).every(x => /صادقی/.test(x.doc) && !x.clinic && x.qty === 1 && x.amt === 0), 'B: «گزارش پزشکان»: the uncovery share under صادقی', dB);
  { const st = await h.must('accountant', 'finPayee', { pid: sad, from: h.today(), to: h.today() }), R = (st.rows || []).filter(x => x.svc === 'بستن هیلینگ');
    ok(R.length === 1 && Number(R[0].fee) === 250000, 'B: the payee statement of صادقی lists his uncovery share (a clinic line with his share)', st.rows); }
  { /* every per-doctor report gives the share to the doctor in sp, as «گزارش پزشکان» does */
    const d = h.today(), x = await h.must('accountant', 'finXl', { from: d, to: d }), pd = x.perDoc || [], sd = pd.find(r => /صادقی/.test(r.doc)), cl = pd.find(r => r.doc === 'کلینیک');
    ok(sd && sd.fee === 250000 && !(cl && cl.fee), 'finXl «دستمزد پزشکان»: the uncovery share under صادقی, none under «کلینیک»', pd);
    const mx = (x.matrix || []).find(m => m.svc === 'بستن هیلینگ'); ok(mx && Object.entries(mx.c).some(([k, v]) => /صادقی/.test(k) && v === 250000) && !mx.c['کلینیک'], 'finXl matrix: بستن هیلینگ × صادقی = 250,000', mx);
    const ds = await h.must('accountant', 'finXlSheet', { kind: 'docs', from: d, to: d }), dr = (ds.rows || []).filter(r => r.svc === 'بستن هیلینگ' && r.fee);
    ok(dr.length === 1 && /صادقی/.test(dr[0].doc) && dr[0].fee === 250000, 'finXlSheet docs: the share row is صادقی\'s', ds.rows && ds.rows.filter(r => r.svc === 'بستن هیلینگ'));
    const s2 = await h.must('accountant', 'finXlSheet', { kind: 's2', from: d, to: d }), sr = (s2.rows || []).filter(r => r.plan === B);
    ok(sr.some(r => /صادقی/.test(r.doc) && r.c['بستن هیلینگ'] === 1) && sr.some(r => r.doc === 'کلینیک' && r.c['هیلینگ امانی'] === 3 && r.c['آنکاوری'] === 4) && !sr.some(r => r.doc !== 'کلینیک' && r.c['هیلینگ امانی']), 'finXlSheet s2: the uncovery share صادقی, healing and uncovery of the surgery the clinic', sr.map(r => [r.doc, r.c]));
    const mr = await h.must('manager', 'mgrReport', { kind: 'svcrev', from: d, to: d }), md = mr.byDoc || [], ms = md.find(r => /صادقی/.test(r.k || r.name || r.doc || ''));
    ok(ms && ms.fee === 250000 && !(md.find(r => (r.k || r.name || r.doc) === 'کلینیک') || {}).fee, 'mgrReport svcrev byDoc: the share under صادقی, none under «کلینیک»', md); }
  /* C: prosthesis impression by صادقی → «قالبگیری پایه» the clinic's, his share */
  const nC = 'بیمار قالب کلینیک', C = await mk(nC); const now = new Date(Date.now() + h.off() * 864e5).toISOString();
  h.sql(`update plans set pros='${JSON.stringify({ stage: 'impr', map: { UR6: 'a' }, sess: [{ at: now, work: 'impr', by: 'دکتر صادقی' }], log: [{ k: 'impr', at: now, by: 'دکتر صادقی' }] })}' where id='${C}'`);
  { const sg0 = await h.must('accountant', 'finSuggest', { id: C, day: h.today() }); const LC = (sg0.lines || []).filter(l => l.name === 'قالبگیری پایه');
    ok(LC.length === 1 && LC[0].payee === PID('کلینیک') && LC[0].sp === sad && LC[0].ci === 1, 'C: suggested «قالبگیری پایه» is the clinic\'s, the share to صادقی who took it', LC);
  }
  /* D (owner, 2026-12-21: no rebuild of the past): a day billed before the release (kv td4from) in the old shape — the pontic line to the surgeon with
     his share — stays exactly as billed when that day is billed again (the accountant adds a day work) */
  const nD = 'بیمار پونتیک قدیمی', D = await mk(nD); const qD = body(D, nD, true); qD.session.s.ext.sel = []; qD.session.st = {}; qD.session.s.pon = Object.assign({}, qD.session.s.pon, { sel: ['UR4'] });
  r = await h.call('surgery', 'surgSave', qD); ok(r.ok, 'D: surgery with 1 pontic saved', r);
  const inv = h.sql(`select id, day, lines, total from fin_inv where plan='${D}' and st='ok' and by='خودکار'`)[0]; const L0 = JSON.parse(inv.lines);
  L0.forEach(l => { if (l.name === 'پوینتیک') { l.payee = alv; l.pname = 'د.علوی کیا'; delete l.sp; delete l.spn; delete l.ci; l.fee = 400000; l.feeNet = 400000; } });
  h.sql(`update fin_inv set lines='${JSON.stringify(L0).replace(/'/g, "''")}' where id='${inv.id}'`); h.sql(`update wk_unit set payee='${alv}', fee=400000, fee0=0, sp=null where plan='${D}' and svc='${SV('پوینتیک').id}'`);
  const tf = h.sql(`select v from kv where k='td4from'`)[0].v; h.sql(`update kv set v='9999-12-31' where k='td4from'`); /* the release is after this day */
  fee('پوینتیک', alv, 500000); /* the share table changed since */
  const ws = h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic') and name like '%ویزیت%'`)[0]?.id || h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic')`)[0].id;
  r = await h.call('accountant', 'finXlWork', { op: 'add', plan: D, day: inv.day, svc: ws, qty: 1, doc: '', by: 'حسابدار' }); ok(r.ok, 'D: the old day billed again (a day work added)', r);
  const PD = lines(D).filter(l => l.n === 'پوینتیک');
  ok(PD.length === 1 && /علوی/.test(PD[0].p) && !PD[0].sp && PD[0].fee === 400000, 'D: the old day stays as billed — the surgeon\'s line with his recorded share', PD);
  ok(PD.length === 1 && PD[0].amt === Number(L0.find(l => l.name === 'پوینتیک').amt), 'D: the pontic amount unchanged', { PD, L0: L0.filter(l => l.name === 'پوینتیک') });
  h.sql(`update kv set v='${tf}' where k='td4from'`);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
if (p) p.kill(); await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
