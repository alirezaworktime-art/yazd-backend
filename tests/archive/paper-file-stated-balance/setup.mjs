// shared setup of the paper-file balance tests: a paper file with one treatment, its earlier payments and what the file states. Fake data only.
import { start, uuid } from '../../harness/audit/A.mjs';
export { uuid };
export const M = 1e6;
export async function open() {
  const h = await start(); let bad = 0; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n);
  const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
  const day = n => new Date(Date.parse(h.today()) + n * 864e5).toISOString().slice(0, 10);
  const line = (price, d = -400) => ({ id: 'l' + uuid().slice(0, 10), k: 'crw', day: day(d), doc: 'دکتر نمونه', teeth: [], n: 1, price });
  const pay = (amount, d = -30, o = {}) => Object.assign({ id: 'p' + uuid().slice(0, 12), amount, day: day(d), meth: 'cash', note: '' }, o);
  /* a paper file: cost, earlier payments [[amount, days ago]], what it states ({settled} / {rem}) */
  const paper = async (name, cost, pays, stated = {}) => { const arc = Object.assign({ v6: 1, name, phone: '0913' + String(1000000 + Math.floor(Math.random() * 8999999)), nid: '', age: '40', city: 'یزد', doc: 'دکتر نمونه', pfile: '', lines: [line(cost)], pays: pays.map(p => pay(p[0], p[1])), disc: {}, settled: false, rem: '' }, stated);
    const r = await h.call('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, sendId: uuid(), arc }); if (!r.ok) throw new Error('paper file not saved: ' + J(r)); return { id: r.id, arc } };
  /* the form saved again as the page sends it: the stored lines and earlier payments (with what the page loaded), changed by `change` */
  const resave = async (f, change = {}, x = {}) => { const g = await h.call('staff', 'get', { id: f.id }), P = (g.pays || []).filter(p => p.kind === 'arc' && p.st !== 'del'), a = g.data.arc;
    const pays = P.map(p => ({ id: p.id, amount: p.amount, day: String(p.at).slice(0, 10), meth: p.meth || 'cash', note: '' }));
    const arc = Object.assign({}, f.arc, { lines: a.lines.map(l => ({ id: l.id, k: l.k, day: l.day, doc: l.doc, teeth: l.teeth, n: l.n, price: l.price })), pays, pays0: pays.map((p, i) => Object.assign({}, p, { upd: P[i].upd })), settled: !!a.settled, rem: a.rem == null ? '' : String(a.rem) }, change);
    return h.call(x.role || 'staff', 'fxArc', Object.assign({ id: f.id, by: 'منشی', sendId: uuid(), arc }, x.req || {})) };
  /* the balance the file and the accountant's lists show */
  const bal = async id => { const g = await h.call('accountant', 'get', { id }), r = await h.call('accountant', 'accReport', {}), d = (r.debt || []).find(x => x.id === id), c = (r.cred || []).find(x => x.id === id), a = g.data.arc;
    return { rest: g.bal.rest, credit: g.bal.credit, total: g.bal.total, paid: g.bal.paid, wait: g.bal.wait, listDebt: d ? d.rest : 0, listCredit: c ? c.credit : 0, imp: a.imp, over: a.over || 0 } };
  const payAdd = (id, amount, o = {}, role = 'staff') => h.call(role, 'payAdd', { id, pid: 'pp' + uuid().slice(0, 10), pay: Object.assign({ kind: 'cash', part: 's', amount, by: 'منشی', note: '' }, o), sendId: uuid() });
  const cheque = (amount, d, n) => ({ kind: 'chq', due: day(30), no: '12345678901234' + n, bank: 'ملی', ctype: 'sayad', payee: 'نگارین', day: day(d), amount });
  /* the paper form's own figures: the page's calcPaperTotals, taken from the page this bundle serves, on the file as the page loads it; change = what is
     ticked or typed in the form before it is saved ({settled}, {rem}) */
  let formula = ''; const en = s => String(s == null ? '' : s).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)), parseNumber = s => Number(en(s).replace(/[^\d]/g, '')) || 0;
  const form = async (id, change = {}, role = 'staff') => {
    if (!formula) { const html = await (await fetch(h.url)).text(), a = html.indexOf('function calcPaperTotals(){'), b = html.indexOf('function buildPaperMoneyHtml(){'); if (a < 0 || b < a) throw new Error('the page formula was not found'); formula = html.slice(a, b); }
    const j = await h.call(role, 'get', { id }), a = j.data.arc;
    const paperFile = Object.assign({ j, lines: a.lines.map(l => Object.assign({}, l)), disc: a.disc && a.disc.c ? JSON.parse(JSON.stringify(a.disc)) : { c: { m: 'a', v: '' }, d: { m: 'a', v: '' } }, settled: !!a.settled, rem: a.rem == null ? '' : String(a.rem),
      pays: (j.pays || []).filter(p => p.kind === 'arc' && p.st !== 'del').map(p => ({ id: p.id, amount: String(p.amount || '') })) }, change);
    const C = new Function('paperFile', 'parseNumber', 'toEnglishDigits', 'syncPaperDiscountTotals', 'calcImplantLineAmount', formula + '; return calcPaperTotals();')(paperFile, parseNumber, en, () => { }, l => parseNumber(l.n) * parseNumber(l.price));
    return { bal: C.bal, imp: C.imp, paid: C.paid, other: C.other } };
  /* the form and the file say the same: the form's «مانده‌ی بیمار» (minus = creditor) against the file's balance */
  const same = async (id, t) => { const F = await form(id), b = await bal(id); ok(F.bal === b.rest && F.imp === b.imp, t + ': the form shows the balance of the file', [F, b]) };
  /* a refund recorded and paid in cash; credit moved to another file */
  const refund = async (id, amount) => { await h.must('consultant', 'fx4Refund', { id, amount, note: 'استرداد', by: 'مشاور' }); const x = h.sql(`select id from refunds where plan='${id}' and st='open'`)[0]; return h.must('accountant', 'refundPay', { rid: x.id, method: 'cash', by: 'حسابدار' }) };
  const end = () => { h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0) };
  return { h, ok, J, day, line, pay, paper, resave, bal, payAdd, cheque, form, same, refund, end, fail: e => { console.log('ERR', String(e && e.stack || e).slice(0, 600)); bad++ } };
}
