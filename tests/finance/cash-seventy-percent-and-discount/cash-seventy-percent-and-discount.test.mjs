// cash-seventy-percent-and-discount.test.mjs (server): td2 #7 option 3 «۷۰٪ نقد» — the referral gate stays at 70%; td3 #14: the remaining 30% of the surgery part is shown with
// when it is due («تا روز آنکاوری/قالب‌گیری»: file header later, badge l, booking card oweL), never as plain debt, and is owed (header, badges, discharge card) from the uncovering day; #8 100% cash with 5% discount — the automatic invoice holds «تخفیف نقدی» in its clinic
// discount (doctor shares untouched, ledger balance 0), never twice, the manager's rebuild adds it to an invoice recorded without it; #9 the balance only for
// money roles. Run: WORKER=<bundle> node cash-seventy-percent-and-discount.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const setData = (id, f, total) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}'${total != null ? ', total=' + total : ''} where id='${id}'`); };
const pay = (id, amount, part = 's') => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part, amount, by: 'م', note: '' }, sendId: uuid() });
const surg = async (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; return h.call('surgery', 'surgSave', q); };
const pre = async (name, noAppt) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); if (noAppt) return id; const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id); return id; };
const qBal = async (role, id) => ((await h.must(role, 'queue', { ver: '', qh: '' })).rcmBal || {})[id];
try {
  /* ---------------- #7 option 3 ---------------- */
  const n7 = 'بیمار هفتاد درصد', c = await pre(n7, 1);
  setData(c, d => { d.pay = Object.assign({}, d.pay, { opt: '3', c3: '70', n1: '', n3: '', cash: '', rcv: '' }); d.parts = { S: 30000000, P: 21000000 }; }, 51000000);
  await pay(c, 21000000);
  let g = await h.must('staff', 'get', { id: c });
  const o3l = w => ((w && w.later) || []).find(x => x.k === 'o3');
  ok(g.owe && g.owe.d === 0 && !g.owe.c && (o3l(g.owe) || {}).a === 9000000 && /^مانده‌ی پارت جراحی — تا روز آنکاوری/.test(o3l(g.owe).t), '#14 before surgery: 70% paid → 9,000,000 (30%) shown as due on the uncovering day, not as debt', g.owe);
  const tk = (await h.must('staff', 'queue', { ver: '', qh: '' })).tasks.find(t => t.plan === c && t.kind === 'book');
  ok(tk && !tk.owe && tk.oweL && tk.oweL[0].a === 9000000, '#14 the booking card shows the remaining 30% with when it is due (no «کامل نیست»)', tk);
  ok(!(await qBal('staff', c) || {}).d && (await qBal('staff', c) || {}).l === 9000000, '#14 reception badge: «بعداً» 9,000,000, not «بدهکار»', await qBal('staff', c));
  { const t2 = h.tasks(c).find(t => t.kind === 'book'); await h.appt(c, n7, 'surg', h.today(), t2.id); }
  let r = await h.call('staff', 'toSurgery', { id: c }); ok(r.ok, '#7 the referral to surgery still passes at 70% (rule kept)', r);
  r = await surg(c, n7); ok(r.ok, '#7 surgery saved', r);
  const b7 = (await h.must('consultant', 'get', { id: c })).bal; let s7 = (await h.must('staff', 'get', { id: c })).owe;
  ok(s7.d === Math.min(b7.rest, Math.max(0, (b7.diff || 0) - (b7.waived || 0))) && (o3l(s7) || {}).a > 0, '#14 after surgery, before the uncovering day: the 30% still waits (only a surgery cost difference is owed now)', { s7, b7 });
  await h.appt(c, n7, 'uncover', h.today()); /* the uncovering day: the remaining 30% is owed now */
  s7 = (await h.must('staff', 'get', { id: c })).owe;
  ok(s7.d > 0 && s7.d === Math.min(b7.rest, 9000000 + Math.max(0, (b7.diff || 0) - (b7.waived || 0))) && !o3l(s7), '#14 on the uncovering day: owed now = rest of the surgery part (+ a surgery cost difference)', { s7, b7 });
  ok((await qBal('staff', c) || {}).d === s7.d, '#7 after surgery the reception badge shows it (before td2: nothing)', await qBal('staff', c));
  const it = (await h.must('staff', 'queue', { ver: '', qh: '' })).items.find(x => x.id === c);
  ok(it && it.owe === s7.d, '#7 the discharge card carries the amount still owed (no «settled»)', it && it.owe);
  await pay(c, s7.d);
  g = await h.must('staff', 'get', { id: c }); ok(!g.owe.d, '#7 after paying the rest: nothing owed', g.owe);
  ok(!(await qBal('staff', c)), '#7 no badge after the rest is paid', await qBal('staff', c));

  /* ---------------- #9 roles ---------------- */
  const n9 = 'بیمار بستانکار', e = await pre(n9); await pay(e, 60000000); await h.must('staff', 'toSurgery', { id: e }); await surg(e, n9);
  const b9 = (await h.must('consultant', 'get', { id: e })).bal;
  for (const role of ['staff', 'consultant', 'accountant', 'manager']) { const x = await h.must(role, 'get', { id: e }); ok(x.owe && x.owe.c === b9.credit && b9.credit > 0 && !x.owe.d, '#9 ' + role + ': the file carries the credit (بستانکار)', { owe: x.owe, b9 }); }
  for (const role of ['surgery', 'doctor']) { const x = await h.call(role, 'get', { id: e }); ok(x.owe === undefined && x.bal === undefined, '#9 ' + role + ': no money in the file', { owe: x.owe, bal: x.bal }); }
  { const w = (await h.must('staff', 'get', { id: e })).owe;
    for (const role of ['consultant', 'manager']) { const q = await h.must(role, 'queue', { ver: '', qh: '' }); ok(q.rcmBal && typeof q.rcmBal === 'object', '#9 ' + role + ' cartable gets the «بدهکار» / «بستانکار» badges', Object.keys(q));
      const on = (q.items || []).some(x => x.id === e) || Object.values(q).some(v => Array.isArray(v) && v.some(x => x && x.plan === e));
      if (on) ok((q.rcmBal || {})[e] && q.rcmBal[e].c === w.c, '#9 ' + role + ' badge = the file amount', { b: (q.rcmBal || {})[e], w }); else console.log('     (' + role + ': this patient is not on its cartable)'); } }
  { const q = await h.call('surgery', 'queue', { ver: '', qh: '' }); ok(!q.rcmBal, '#9 the surgery cartable has no money badges', q.rcmBal); }

  /* ---------------- #8 cash discount ---------------- */
  const sv = Object.fromEntries(h.sql('select id, name, cat from fin_svc').map(x => [x.id, x]));
  const inv = id => h.sql(`select id, by, discC, discD, total, net, fees, note, cd, lines from fin_inv where plan='${id}' and st='ok'`);
  const ledger = id => Number(h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party in (select party from fin_inv where plan='${id}')`)[0].b);
  const na = 'بیمار نقدی کامل', A = await pre(na), nb = 'بیمار اقساطی', B = await pre(nb);
  /* the control patient B (no discount) is operated first: its invoice gives the surgery services of this session at the plan tariffs. A's plan surgery
     part is stored after its cash discount (plans/100 isCashDiscountActive): S = that work − 5% (rounded as the plan rounds it), and A pays S — so the invoice net
     (work − «تخفیف نقدی») must equal what A paid. */
  const rnd = v => v >= 1e6 ? Math.round(v / 1e6) * 1e6 : Math.round(v);
  await pay(B, 30000000); await h.must('staff', 'toSurgery', { id: B }); ok((await surg(B, nb)).ok, '#8 control surgery saved');
  const sS = JSON.parse(inv(B)[0].lines).filter(l => l.cat === 's' && l.name !== 'هیلینگ امانی').reduce((s, l) => s + l.amt, 0), payA = sS - rnd(sS * 5 / 100);
  setData(A, d => { d.pay = Object.assign({}, d.pay, { opt: '2', cs: '100', cp: '100', disc: '5', mode: 'cash', n1: '', n3: '', cash: '' }); d.parts = { S: payA, P: 21000000 }; }, payA + 21000000);
  await pay(A, payA); await h.must('staff', 'toSurgery', { id: A });
  ok((await surg(A, na)).ok, '#8 surgery saved (paid ' + payA + ' for surgery work of ' + sS + ')');
  const IA = inv(A), IB = inv(B); ok(IA.length === 1 && IB.length === 1, '#8 one automatic invoice each', { a: IA.length, b: IB.length });
  const a = IA[0], b = IB[0], cd = JSON.parse(a.cd || 'null');
  const sBase = JSON.parse(a.lines).filter(l => l.cat === 's' && l.name !== 'هیلینگ امانی').reduce((s, l) => s + l.amt, 0);
  ok(cd && cd.a === rnd(sBase * 5 / 100) && cd.b === sBase && cd.p === 5, '#8 the invoice holds the 5% cash discount of its surgery services', { cd, sBase });
  ok(Number(a.discC) === cd.a && /تخفیف نقدی 5٪: \d+/.test(a.note), '#8 it is the clinic discount, with the «تخفیف نقدی» line in the note', { discC: a.discC, note: a.note });
  ok(Number(a.fees) === Number(b.fees) && Number(a.total) === Number(b.total), '#8 doctor shares untouched (same as a patient without the discount)', { a: [a.fees, a.total], b: [b.fees, b.total] });
  ok(!b.cd && Number(b.discC) === 0, '#8 a plan without the cash discount gets none', { cd: b.cd, discC: b.discC });
  ok(Number(a.net) === Number(a.total) - cd.a, '#8 net = services − cash discount', a);
  await h.must('accountant', 'finSync', {}); const LA = ledger(A); ok(sBase === sS && Number(a.net) === payA && LA === 0, '#8 ledger balance of the patient = 0 (invoice net = what the patient paid)', { LA, sBase, sS, payA, net: a.net });
  const fs0 = (await h.must('accountant', 'finSuggest', { id: A, day: h.today() })).balance; ok(Number(fs0) === LA, '#8 the accounting balance (finSuggest) reads the same', { fs0, LA });
  /* never twice: the day rebuilt again (manager's rebuild + any change) */
  let rs = await h.must('manager', 'td1Reshare', { op: 'dry' }); ok(rs.change === 0, '#8 rebuild dry: nothing to change', rs);
  await h.must('manager', 'td1Reshare', { op: 'run' }); const a2 = inv(A)[0]; ok(a2.discC === a.discC && a2.cd === a.cd && a2.net === a.net && inv(A).length === 1, '#8 a rebuild never applies it twice', { a2: [a2.discC, a2.cd], a: [a.discC, a.cd] });
  /* an invoice recorded before td2 (no cash discount): kept as recorded until the manager's rebuild */
  h.sql(`update fin_inv set cd=NULL, discC=0, note=replace(note, ' · تخفیف نقدی 5٪: ${cd.a}', '') where id='${a.id}'`);
  const sg = JSON.parse(h.sql(`select surg from plans where id='${A}'`)[0].surg);
  { const ap = await h.call('manager', 'm43Apply', { from: h.today(), after: '' }); const k = inv(A)[0];
    ok(ap && ap.ok !== false && !k.cd && Number(k.discC) === 0, '#8 a re-pricing («اعمال تعرفه و سهم امروز», the td2 one-time reprice) keeps a recorded invoice as it was', { ap, cd: k.cd, discC: k.discC }); }
  rs = await h.must('manager', 'td1Reshare', { op: 'dry' }); ok(rs.change === 1, '#8 rebuild dry: the invoice without the cash discount is a change', rs);
  rs = await h.must('manager', 'td1Reshare', { op: 'run' }); const a3 = inv(A)[0];
  ok(rs.done === 1 && JSON.parse(a3.cd).a === cd.a && Number(a3.discC) === cd.a && Number(a3.fees) === Number(a.fees), '#8 the manager\'s rebuild adds it (shares unchanged)', { rs, a3: [a3.cd, a3.discC, a3.fees] });
  await h.must('accountant', 'finSync', {}); ok(ledger(A) === LA, '#8 ledger balance back to the same', ledger(A));
  rs = await h.must('manager', 'td1Reshare', { op: 'dry' }); ok(rs.change === 0, '#8 rebuild is idempotent', rs);
  /* the manager's report: the cash discount is the clinic's, the doctor deduction is unchanged */
  const m35 = await h.call('manager', 'm1Rep', { op: 'drRep', from: h.today(), to: h.today() });
  if (m35 && m35.ok && Array.isArray(m35.rows)) { const RA = m35.rows.filter(x => x.plan === A), RB = m35.rows.filter(x => x.plan === B);
    ok(RA.reduce((s, x) => s + x.dC, 0) === cd.a && RA.reduce((s, x) => s + (x.ded || 0), 0) === RB.reduce((s, x) => s + (x.ded || 0), 0), '#8 manager report: clinic discount = cash discount, doctor deductions unchanged', { dC: RA.reduce((s, x) => s + x.dC, 0), ded: [RA.reduce((s, x) => s + (x.ded || 0), 0), RB.reduce((s, x) => s + (x.ded || 0), 0)] }); }
  else console.log('     (m35 rows action not reachable this way: ' + J(m35, 120) + ')');
  ok(!/td2 cd/.test(h.log()), '#8 no server error from the cash-discount part', (h.log().match(/td2 cd[^\n]*/) || [])[0]);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 800)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
