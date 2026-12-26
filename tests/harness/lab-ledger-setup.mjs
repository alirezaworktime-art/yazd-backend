// shared start of the lab ledger money tests: a server, a work type with a two-step process, personal lab accounts (supervisor, reception, a maker),
// price lists and accounts made by the test, and orders by the lab. Invented names only.
import { start, uuid } from './audit/A.mjs';
export { uuid };
export const h = await start();
export const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
let bad = 0;
export const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++; };
export const finish = () => { console.log(bad ? 'FAILED ' + bad : 'ALL OK'); h.stop(); setTimeout(() => process.exit(bad ? 1 : 0), 300); };
export const PASS = { sup: 'sup-test-1111', recep: 'recep-test-11', maker: 'make-test-a11' };
export const as = async (who, action, body = {}) => (await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: PASS[who], ...body }) })).json();
export const L5 = (op, b = {}) => h.call('lab', 'lab5', Object.assign({ op }, b)), M5 = (op, b = {}) => h.must('lab', 'lab5', Object.assign({ op }, b));
const D = await h.must('lab', 'labDefs', {});
export const steps = D.depts.filter(d => !/طراح|اسکن|ارسال|خروج|scan|design/i.test(d.name) && !((d.flags || {}).upload || (d.flags || {}).test || (d.flags || {}).single)).slice(0, 2).map(d => ({ d: d.id }));
export const proc = (await h.must('lab', 'labDefs', { op: 'proc', x: { name: 'پروسه آزمون', steps } })).id;
export const workType = async name => (await h.must('lab', 'labDefs', { op: 'wt', x: { name, proc } })).id;
const user = (name, pw, lab) => h.must('manager', 'userSave', { u: { name, role: 'lab', pw, lab } });
await user('سرپرست آزمایشی', PASS.sup, { depts: [], sup: 1 }); await user('پذیرش آزمایشی', PASS.recep, { depts: [], recep: 1 }); await user('کارمند ساخت', PASS.maker, { depts: steps.map(x => x.d) });
export const makerId = h.sql(`select id from users where role='lab' and name='کارمند ساخت'`)[0].id;
// an account with its own price list: items = [{ w: work type id, p: unit price, b: base fee }]
export const account = async (name, items) => { const plist = items ? (await M5('plistSave', { x: { name: 'لیست ' + name, items: items.map((i, k) => ({ n: 'قلم ' + (k + 1), u: i.u || 'tooth', p: i.p, b: i.b || 0, w: [i.w] })) } })).id : null; return (await M5('acctSave', { x: Object.assign({ name, kind: 'clinic' }, plist ? { plist } : {}) })).id; };
export const order = async (acct, clinic, teeth, wt) => { const r = await h.must('lab', 'lab4New', { name: 'سفارش آزمون', clinic, acct, lid: uuid(), order: { for: 'tryin', teeth, note: '' } }); await h.must('lab', 'labStart', { lid: r.id, wt, proc }); return r.id; };
export const send = async lid => { await L5('finishAll', { lid }); return h.call('lab', 'labSet', { lid, st: 'ready' }); };
export const rows = lid => h.sql(`select * from lab_inv where lab='${lid}' and st<>'void' order by no`).map(r => Object.assign(r, { L: JSON.parse(r.lines) }));
export const owed = acct => Number(h.sql(`select coalesce(sum(total),0) t from lab_inv where acct='${acct}' and st<>'void'`)[0].t);
// an order in parts (teeth: one list for each part), an order sent back by the clinic and started again (whole, or with other parts), an invoice of all the order's own rows
export const inParts = (wt, teeth) => teeth.map(t => ({ wt, proc, teeth: t }));
export const orderInParts = async (acct, clinic, wt, teeth) => { const lid = (await h.must('lab', 'lab4New', { name: 'سفارش آزمون', clinic, acct, lid: uuid(), order: { for: 'tryin', teeth: teeth.flat(), note: '' } })).id; await h.must('lab', 'labStart', { lid, parts: inParts(wt, teeth) }); return lid; };
export const restart = async (lid, wt, teeth) => { await h.must('doctor', 'labSet', { lid, st: 'redo', by: 'پزشک', note: 'اصلاح شود' }); const r = await as('recep', 'labStart', teeth ? { lid, parts: inParts(wt, teeth) } : { lid, wt, proc }); if (r.ok === false) throw new Error('labStart ' + r.error); };
export const invoiceOf = async lid => { const R = rows(lid).filter(x => !x.kind && !x.fac), r = await M5('facMake', { acct: R[0].acct, ids: R.map(x => x.id), disc: 0, title: 'فاکتور آزمون', sendId: uuid() }); return r.id; };
export const inFigures = s => String(s || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/٬/g, '');
// the amounts a warning names as not billed (+) or billed too much (-), added up
export const namedGap = warn => [...inFigures(warn).matchAll(/؛ (\d+)(?: \(پیش از[^)]*\))? (هنوز حساب نشده|بیشتر حساب شده)/g)].reduce((s, m) => s + (/هنوز/.test(m[2]) ? 1 : -1) * Number(m[1]), 0);
