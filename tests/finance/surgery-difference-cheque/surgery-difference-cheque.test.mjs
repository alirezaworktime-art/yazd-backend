// surgery-difference-cheque.test.mjs (server): a cheque taken for the surgery-cost difference (settleDone) keeps its kind and «در وجه» in their own
// fields, a listed payee and a typed one, like a cheque of «پرداخت‌ها» (payAdd); once collected it is booked on the payee's own bank account.
// The same for an earlier-dated cheque of a paper file (savePastPayment).
import { start, uuid } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++ };
const h = await start(), PE = 'مریم بیرجندی';
const file = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const sg = { sessions: [], planned: 30e6, actual: 40e6, diff: 10e6, settledDiff: 0 };
  h.sql(`update plans set settle='pending', surg='${JSON.stringify(sg)}' where id='${id}'`); return id };
const chq = (no, amount, payee, ctype) => ({ kind: 'chq', amount, due: h.today(), no, bank: 'ملی', ctype, payee, note: 'تسویه‌ی اختلاف جراحی' });
const row = no => h.sql(`select id, plan, st, amount, payee, ctype, note, part from pays where no='${no}'`)[0] || {};
const acc = async id => { await h.must('accountant', 'finSync', {}); return h.sql(`select l.acc, l.dr from fin_line l join fin_doc d on d.id=l.doc where l.live=1 and d.src='pchq' and d.ref='${id}' and l.dr>0`) };
try {
  const id = await file('بیمار چک اختلاف');
  let r = await h.call('staff', 'settleDone', { id, by: 'منشی', refund: null, note: '', pays: [chq('70001', 6e6, PE, 'sayad'), chq('70002', 4e6, 'گیرنده‌ی آزمایشی', 'digi')] });
  ok(r.ok, 'the difference is settled with two cheques', r);
  const a = row('70001'), b = row('70002');
  ok(a.payee === PE && a.ctype === 'sayad' && a.st === 'wait' && a.amount === 6e6, 'the first cheque keeps payee and kind', a);
  ok(b.payee === 'گیرنده‌ی آزمایشی' && b.ctype === 'digi', 'a typed payee is kept too', b);
  r = await h.call('staff', 'settleDone', { id: await file('بیمار گیرنده خالی'), by: 'منشی', pays: [chq('70003', 6e6, '*', 'sayad')] });
  ok(r.ok === false && !row('70003').id, '«سایر» without a name is refused, as in payAdd', r);
  // the same cheque through payAdd: both go to the same bank account when collected
  const id2 = await file('بیمار چک عادی'); await h.must('consultant', 'payAdd', { id: id2, pid: uuid(), pay: Object.assign({ part: 's' }, chq('70004', 6e6, PE, 'sayad')), sendId: uuid() });
  const c = row('70004'); for (const x of [a, c]) if (x.id) await h.must('consultant', 'paySet', { pid: x.id, st: 'ok' });
  const A1 = await acc(a.id), A2 = await acc(c.id); 
  const last = L => (L[0] || {}).acc, own = (h.sql(`select acc from fin_bank where kind='bank' and name='${PE}'`)[0] || {}).acc;
  ok(own && last(A1) === own && last(A2) === own, 'collected: booked on the payee\'s bank account like the payAdd cheque', { settle: A1, payAdd: A2, own });
  // an earlier-dated cheque of a paper file is a cheque like the others
  { const dd = n => new Date(Date.parse(h.today()) + n * 864e5).toISOString().slice(0, 10), AK = 'د. اکبر پور';
    const p = (await h.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, arc: { v6: 1, name: 'بیمار کاغذی چک', phone: '09130000001', nid: '', age: '40', city: 'یزد', doc: AK, pfile: '', disc: {}, settled: false, rem: '', open: false,
      lines: [{ id: 'l' + uuid().slice(0, 10), k: 'imp', day: dd(-200), doc: AK, teeth: ['UR5'], n: 1, price: 10e6, imp: { UR5: { b: 'Root', d: '4', l: '10' } } }], pays: [] } })).id;
    r = await h.call('accountant', 'payAdd', { id: p, pay: Object.assign({ part: 's', day: dd(-5) }, chq('70005', 5e6, PE, 'digi')), sendId: uuid() });
    const d = row('70005'); ok(r.ok && d.payee === PE && d.ctype === 'digi', 'paper file, earlier-dated cheque: payee and kind are kept', { r, d });
    // a payee nobody typed before is kept too, on a paper file and on a normal one; «سایر» without a name is refused
    for (const [i, x] of [p, id2].entries()) { const nm = 'گیرنده‌ی تازه ' + (i ? 'دو' : 'یک'), add = (no, pe) => h.call('accountant', 'payAdd', { id: x, pay: Object.assign({ part: 's', day: dd(-5) }, chq(no, 2e6, pe, 'sayad')), sendId: uuid() });
      r = await add('7001' + i, nm); ok(r.ok && row('7001' + i).payee === nm, 'earlier-dated cheque, typed payee kept', { r, d: row('7001' + i) }); r = await add('7002' + i, '*'); ok(r.ok === false && !row('7002' + i).id, 'earlier-dated cheque, «سایر» without a name refused', r) } }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
