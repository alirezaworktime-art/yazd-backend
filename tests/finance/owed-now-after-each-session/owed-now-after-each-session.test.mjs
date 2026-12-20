// owed-now-after-each-session.test.mjs (server): td3 #12 / #14 / #9 — after a surgery session that is not the last, only the cost of the session(s) done (without the prosthesis share prs) is owed now: file header owe (why «هزینه‌ی جلسه‌ی جراحی انجام‌شده», later «برای جلسه‌ی بعد جراحی»), reception badge d + l, discharge card owe / oweW / oweL; a session saved in the old shape (no prs) keeps the whole surgery part; the next referral still asks the whole surgery part; the finish gives no false difference or credit; the invoice and doctor shares are written as before; a creditor shows on the booking card and the accountant's badges.
// Run: WORKER=<bundle> node owed-now-after-each-session.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const setData = (id, f, total) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}'${total != null ? ', total=' + total : ''} where id='${id}'`); };
const pay = (id, amount, part = 's') => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part, amount, by: 'م', note: '' }, sendId: uuid() });
const surg = async (id, name, o) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); Object.assign(q, { pm: 1, dupOk: 1 }, o); return h.call('surgery', 'surgSave', q); };
const pre = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id); return id; };
const qOf = async role => h.must(role, 'queue', { ver: '', qh: '' });
const sgOf = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg);
try {
  const n1 = 'بیمار کشیدن اول', a = await pre(n1);
  setData(a, d => { d.pay = Object.assign({}, d.pay, { opt: '2', cs: '100', cp: '100', disc: '0', n1: '', n3: '', cash: '' }); d.parts = { S: 30000000, P: 20000000 }; d.fx6b = 1; }, 50000000);
  await pay(a, 4000000);
  ok((await h.call('staff', 'toSurgery', { id: a })).ok === false, 'before surgery: the referral gate still asks the surgery part (unchanged)');
  await h.must('manager', 'fx4Allow', { id: a, step: 'surg', reason: 'آزمون جلسه‌ی اول' }); ok((await h.call('staff', 'toSurgery', { id: a })).ok, 'referral allowed by the manager');
  let r = await surg(a, n1, { finish: false, actual: 8000000, planned: 50000000, prs: 0 }); ok(r.ok, 'session 1 (extraction only, surgery not finished) saved', r);
  let sg = sgOf(a); ok(sg.actual === 8000000 && sg.prs === 0 && !sg.finished, 'surgery day: the cost and the prosthesis share are stored', { actual: sg.actual, prs: sg.prs });
  let g = await h.must('staff', 'get', { id: a }), w = g.owe;
  ok(w.d === 4000000 && w.why[0].k === 'ses' && /جلسه‌ی جراحی انجام‌شده/.test(w.why[0].t), '#12 header: owed now = session cost 8,000,000 − paid 4,000,000', w);
  const nx = (w.later || []).find(x => x.k === 'next'), pr = (w.later || []).find(x => x.k === 'pros');
  ok(nx && nx.a === 22000000 && /جلسه‌ی بعد/.test(nx.t) && pr && pr.a === 20000000, '#12 header: the rest of the surgery part (22,000,000) «برای جلسه‌ی بعد» and the prosthesis part listed as later', w.later);
  ok(g.bal.rest === 46000000, 'the balance itself is unchanged (rest = total − paid)', g.bal);
  let Q = await qOf('staff'); const bd = (Q.rcmBal || {})[a];
  ok(bd && bd.d === 4000000 && bd.l === 22000000 && /جلسه‌ی جراحی انجام‌شده/.test(bd.w), '#14 reception badge: «بدهکار ۴٬۰۰۰٬۰۰۰» with what for + «بعداً ۲۲٬۰۰۰٬۰۰۰»', bd);
  const it = Q.items.find(x => x.id === a);
  ok(it && it.owe === 4000000 && /جلسه/.test(it.oweW || '') && (it.oweL || [])[0] && it.oweL[0].a === 22000000, '#12 discharge card: owed today 4,000,000 (session) and 22,000,000 for the next session', it && { owe: it.owe, oweW: it.oweW, oweL: it.oweL });
  { const L = await h.must('accountant', 'finInvList', { from: h.today(), to: h.today() }), ba = (L.bal || {})[a]; ok(L.items.some(x => x.plan === a) && ba && ba.d === 4000000 && ba.l === 22000000, '#9 the accountant\'s invoice list carries the same badge values', { n: L.items.length, ba }); }
  /* old shape: a session saved before td3 (no prs) keeps the whole surgery part */
  h.sql(`update plans set surg=json_remove(surg,'$.prs') where id='${a}'`);
  w = (await h.must('staff', 'get', { id: a })).owe; ok(w.d === 26000000 && !(w.later || []).some(x => x.k === 'next'), 'old sessions (no prs): the whole surgery part is owed, as before', w);
  h.sql(`update plans set surg=json_set(surg,'$.prs',0) where id='${a}'`);
  /* a prosthesis share inside the amount is not asked for */
  h.sql(`update plans set surg=json_set(surg,'$.actual',12000000,'$.prs',4000000) where id='${a}'`);
  w = (await h.must('staff', 'get', { id: a })).owe; ok(w.d === 4000000, '#12 the prosthesis share the session carried (prs) is not part of today\'s debt', w);
  h.sql(`update plans set surg=json_set(surg,'$.actual',8000000,'$.prs',0) where id='${a}'`);
  await pay(a, 4000000);
  g = await h.must('staff', 'get', { id: a }); ok(g.owe.d === 0 && (g.owe.later || []).some(x => x.k === 'next' && x.a === 22000000), '#12 after paying the session: nothing owed today, 22,000,000 still for the next session', g.owe);
  Q = await qOf('staff'); ok(!((Q.rcmBal || {})[a] || {}).d && ((Q.rcmBal || {})[a] || {}).l === 22000000, '#14 badge: no «بدهکار», only «بعداً»', (Q.rcmBal || {})[a]);
  /* the next session: the referral asks the whole surgery part again (rule kept); the manager's earlier permission is used up first */
  h.sql(`delete from kv where k='fx4ok:${a}:surg'`);
  r = await h.call('staff', 'toSurgery', { id: a }); ok(r.ok === false && /۲۲٬?۰۰۰٬?۰۰۰|22000000|مانده/.test(r.error || ''), 'next session: the referral asks the rest of the surgery part', r);
  await h.must('manager', 'fx4Allow', { id: a, step: 'surg', reason: 'آزمون جلسه‌ی دوم' }); ok((await h.call('staff', 'toSurgery', { id: a })).ok, 'next referral allowed');
  r = await surg(a, n1, { finish: true, actual: 50000000, planned: 50000000, prs: 20000000 }); ok(r.ok, 'session 2 (implants, finish) saved', r);
  sg = sgOf(a); g = await h.must('staff', 'get', { id: a });
  ok(sg.finished && sg.diff === 0 && !g.owe.c && g.bal.credit === 0, '#12 the finish: no false difference and no false credit', { diff: sg.diff, owe: g.owe, credit: g.bal.credit });
  ok(g.owe.d === 22000000 && g.owe.why[0].k === 'surg', '#12 after the finish: the rest of the surgery part is owed now', g.owe);
  /* the chain: invoices and doctor shares are written from the sessions as before */
  const inv = h.sql(`select fees, total, lines from fin_inv where plan='${a}' and st='ok'`);
  ok(inv.length >= 1 && inv.every(x => Number(x.total) > 0) && inv.some(x => JSON.parse(x.fees || '[]').length || Number(x.fees) > 0 || /fee/.test(x.fees || '')), 'invoice lines and doctor shares written for the surgery day', inv.map(x => [x.total, String(x.fees).slice(0, 60)]));
  /* #9 a creditor shows on the booking card */
  const n2 = 'بیمار بستانکار نوبت', b = await pre(n2); await pay(b, 60000000);
  Q = await qOf('staff'); const ap = (Q.appts || []).find(t => t.plan === b && t.kind === 'surg'), cb = (Q.rcmBal || {})[b], g2 = await h.must('staff', 'get', { id: b });
  ok(g2.owe.c > 0 && cb && cb.c === g2.owe.c && ap && ap.cred === g2.owe.c && !ap.owe, '#9 a creditor: file, badge and surgery appointment show the same credit (no debt)', { owe: g2.owe, cb, cred: ap && ap.cred });
  ok(!/td2 owe|pl9 owe|m50a owe|rcm1 queue/.test(h.log()), 'no server error in the owe parts', (h.log().match(/(td2 owe|pl9 owe|m50a owe|rcm1 queue)[^\n]*/) || [])[0]);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 800)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
