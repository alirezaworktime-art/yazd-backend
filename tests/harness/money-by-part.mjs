// money-by-part.mjs: files of a plan of 30,000,000 surgery + 21,000,000 prosthesis (two implants of 15,000,000 with a crown of 10,500,000 each) for the tests of what is owed of each part after a
// surgery that cost more or less than the plan. Amounts are in million toman. is() asks every place that says what is owed: the header, the badge, the settlement sheet of the page, the
// settlement list and the discharge.
import { start, uuid, REC } from './audit/A.mjs';
import { pageFunctions } from './page-functions.mjs';
import { paperFile } from './paper-file.mjs';
export async function moneyByPart() {
  let bad = 0, seq = 0; const M = 1e6, J = (x, n = 600) => JSON.stringify(x === undefined ? null : x).slice(0, n);
  const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++; };
  const h = await start(), page = await pageFunctions(h.url), OLD = REC.queueAdd[0].req.id;
  const pay = (id, amount, part = 's') => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part, amount: Math.round(amount * M), by: 'م', note: '' }, sendId: uuid() });
  /* a confirmed plan with these payments: [[amount, part]]; paper: on a paper file whose old course is paid; pay: the payment terms */
  const plan = async (pays = [], { paper, pay: terms } = {}) => { const n = 'بیمار پارت ' + (++seq), id = paper ? await paperFile(h, n) : await h.add(n); if (!paper) await h.plan(id, n); await h.confirm(id, n, 'book'); const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
    d.pay = Object.assign({}, d.pay, { cs: '', cp: '', cash: '', n1: '', n3: '', disc: '0', c3: '', opt: '2' }, terms); d.parts = { S: 30 * M, P: 21 * M }; d.fx6b = 1; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${51 * M} where id='${id}'`);
    for (const [a, p] of pays) await pay(id, a, p); return { id, n }; };
  const req = (f, cost, crowns, x) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(f.id).split('رضا آزمایشی').join(f.n)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); return Object.assign(q, { pm: 1, dupOk: 1, finish: true, planned: 51 * M, actual: cost * M, prs: crowns * M }, x); };
  /* a surgery session: the whole cost with the crowns of the implants placed, and those crowns; x = { finish: false }: more sessions to come */
  const session = async (f, cost, crowns, x) => { const r = await h.call('staff', 'toSurgery', { id: f.id }); if (!r.ok) await h.must('consultant', 'toSurgery', { id: f.id, ok: 1, force: 1, payAck: 'آزمون آزمون', by: 'م' }); await h.must('surgery', 'surgSave', req(f, cost, crowns, x)); return f; };
  const correct = (f, cost, crowns) => h.must('manager', 'surgFix', { ...req(f, cost, crowns), n: 1, at0: 1, by: 'مدیر', cnt: 1 });
  /* the same by the surgery login on the day of the session */
  const edit = (f, cost, crowns) => h.must('surgery', 'surgEdit', { ...req(f, cost, crowns), n: 1 });
  const paidOut = async id => { for (const x of h.sql(`select id from refunds where plan='${id}' and st='open'`)) await h.must('accountant', 'refundPay', { rid: x.id, method: 'cash', by: 'م' }); };
  /* the settlement of the difference: received, or a refund that stays open (paidOut) */
  const settle = (id, x = {}) => h.must('staff', 'settleDone', { id, by: 'م', pays: x.pay ? [{ kind: 'cash', amount: x.pay * M }] : [], ...(x.refund ? { refund: { amount: x.refund * M, note: 'برگشت' } } : {}) });
  const refund = (id, a) => h.must('consultant', 'fx4Refund', { id, amount: String(a * M), note: 'برگشت پول', by: 'م' });
  const move = async (id, a) => { const to = await plan(); await h.must('staff', 'creditMove', { from: id, to: to.id, amount: a * M, mid: 'mv' + uuid().replace(/-/g, '').slice(0, 12), note: 'خانواده', by: 'م' }); };
  const discharge = async id => { const f = 'T-' + uuid().slice(0, 6); h.sql(`update plans set data=json_set(data,'$.h.file','${f}') where id='${id}'`); h.sql(`insert into rxlog (id, plan, at, by) values ('rx-${f}','${id}','${new Date(Date.now() + h.off() * 864e5 + 1000).toISOString()}','x')`); const r = await h.call('staff', 'discharge', { id, by: 'م' }); if (r.ok) h.sql(`update plans set surg=json_remove(surg,'$.dis') where id='${id}'`); /* he can be asked again */ return r.ok ? 0 : (Number(((r.error || '').match(/^ACK\|(\d+)/) || [])[1]) || NaN) / M; };
  const sheet = j => page.run(j => { paymentSheet = { _j: j, _o: { need: { s: j.data.parts.S, p: j.data.parts.P } } }; paymentSheet.reg = registeredByPart(j); const D = j.settle === 'pending' ? splitSurgeryDifference(j) : null; return { s: partStillOwed('s'), p: partStillOwed('p'), D } }, j);
  /* owed today and for the prosthesis; list = [surgery work, prosthesis, still to be received] of the settlement list (null: not in it) */
  const is = async (id, now, later, list, t) => { const g = await h.must('staff', 'get', { id }), q = await h.must('staff', 'queue', { ver: '', qh: '' }), w = g.owe, L = (w.later || []).reduce((s, x) => s + x.a, 0), b = ((q.rcmBal || {})[id] || {}).d || 0, x = sheet(g), l = (q.settle || []).find(x => x.id === id);
    ok(w.d === now * M && L === later * M && b === now * M, t + ': ' + now + ' today, ' + later + ' for the prosthesis', { d: w.d, why: w.why, later: w.later, badge: b, held: g.bal.part.held }); ok(x.s === now * M && x.p === later * M, '  the settlement sheet too', x);
    const v = l ? [(l.allPros ? 0 : l.diff) / M, (l.pros || 0) / M, (l.allPros ? 0 : l.due === undefined ? l.diff : l.due) / M] : null; ok(J(v) === J(list), '  the settlement list: ' + J(list), v); ok(J(x.D && [x.D.pros / M, x.D.due / M]) === J(list && [list[1], list[2]]), '  and the sheet splits the difference like it', x.D);
    const d = await discharge(id); ok(d === now, '  the discharge asks for the same', d); return g; };
  /* the difference as the settlement sheet of the page writes it */
  const sheetText = j => page.run(j => buildSurgeryDifferenceHtml(j), j);
  const run = async f => { try { await f(); } catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); } h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0); };
  return { h, page, ok, pay, plan, session, correct, edit, paidOut, settle, refund, move, discharge, is, sheetText, run, M };
}
