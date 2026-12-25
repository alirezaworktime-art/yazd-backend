// second-delivery-prosthesis-prepaid.test.mjs (server + the page's «تعیین تکلیف مالی» figures): a second delivery with a typed amount for a patient who has already
// paid into the prosthesis part while the prosthesis is not finished (one of two crowns delivered). The typed amount is owed the day it is recorded: what was paid ahead
// for the prosthesis stays for the prosthesis, whichever part it was registered on. Money that comes after the second delivery pays it before the prosthesis part;
// money above the whole plan pays it at once. The settlement sheet asks for the same amounts (partStillOwed on the server's answer): the second delivery with the
// prosthesis part, and the prosthesis part in full once it is paid.
// Fails on the code where the money paid ahead for the prosthesis was used for the second delivery (nothing owed today, no badge) and the sheet called the
// prosthesis part settled, or took the money of the second delivery off it; and on the code where the typed amount never reached the file.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
import { FE } from '../../harness/frontend-dir.mjs';
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm';
let bad = 0; const J = (x, n = 900) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const P = id => JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}');
const PT = id => { const p = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data || '{}').parts, S = Number(p.S), Pp = Number(p.P); return Math.round(S * T(id) / (S + Pp)) };
// the page's own figures of the sheet: registeredByPart + partStillOwed (finance/registered-payments-deduction.js), fed with the server's answer
const page = vm.createContext({ paymentSheet: null }); vm.runInContext(fs.readFileSync(path.join(FE, 'src/app/scripts/finance/registered-payments-deduction.js'), 'utf8'), page);
const sheet = (g, S, Pp) => { page.paymentSheet = { _j: g, _o: { need: { s: S, p: Pp }, cashS: S, cashP: Pp } }; page.g = g; return vm.runInContext("paymentSheet.reg = registeredByPart(g); [partStillOwed('s'), partStillOwed('p')]", page) };
const names = L => (L || []).map(x => x.t + '=' + x.a).join(' + ');
const B = async id => { const g = await h.call('staff', 'get', { id }), S = PT(id), [s, p] = sheet(g, S, T(id) - S); return { rest: g.bal.rest, credit: g.bal.credit, d: g.owe.d, c: g.owe.c, why: names(g.owe.why), later: names(g.owe.later), s, p } };
const badge = async id => ((await h.call('staff', 'queue', { ver: '', qh: '' })).rcmBal || {})[id] || null;
const sess = (id, x) => h.call('surgery', 'prosSess', Object.assign({ id, result: '', note: '', by: 'پزشک', sendId: uuid() }, x));
const pay = (id, amount, part) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part, amount, by: 'م', note: '' }, sendId: uuid() });
const LATER = 'پارت پروتز — تا تحویل پروتز', REDEL = 'تحویل مجدد روکش نهایی', AMT = 2000000, pt = { LR6: 'a', UR6: 'a' };
// surgery finished, one of two crowns delivered; before = paid before the surgery (on the surgery part), then = paid after the first delivery on the prosthesis part
const oneCrown = async (name, before, then = 0) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await pay(id, before === 'S' ? PT(id) : before === 'all' ? T(id) : before, 's'); await h.must('staff', 'toSurgery', { id, payAck: 'آزمون ارجاع' });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  const rx0 = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx0.items[0].id], by: 'منشی' }); await h.call('staff', 'fxFile', { op: 'set', id, file: String(2000 + Math.floor(Math.random() * 7000)), by: 'منشی' }); await h.must('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون ترخیص' });
  await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); await h.travel(1); let r = await sess(id, { work: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' } }); if (!r.ok) throw new Error('impression ' + J(r));
  await h.travel(1); await h.must('surgery', 'prosSet', { id, stage: 'deliv', by: 'پزشک', note: 'آزمون' }); await h.call('staff', 'fx4Allow', { id, step: 'deliv', reason: 'آزمون تحویل', sendId: uuid() });
  r = await sess(id, { work: 'deliv', pt: { LR6: 'a' }, noLabAck: 1 }); if (!r.ok || P(id).stage !== 'deliv') throw new Error('partial delivery ' + J(r)); if (then) await pay(id, then, 'p'); await h.travel(1); return id };
const redeliver = async id => { const r = await sess(id, { work: 'deliv2', pt: { LR6: 'a' }, amt: AMT }); if (!r.ok) throw new Error('second delivery ' + J(r)) };
try {
  // ---- the whole plan paid before: on the surgery part, or each part on its own
  for (const [name, before, split] of [['بیمار همه یک‌جا', 'all', 0], ['بیمار هر پارت جدا', 'S', 1]]) {
    const id = await oneCrown(name, before, split ? 21000000 : 0); if (T(id) !== 51000000 || PT(id) !== 30000000) throw new Error('plan ' + T(id) + ' ' + PT(id));
    const a = await B(id); ok(a.rest === 0 && a.d === 0 && a.s === 0 && a.p === 0, name + ': setup, the whole plan is paid', a);
    await redeliver(id); const b = await B(id);
    ok(b.rest === AMT && b.d === AMT && b.why === REDEL + '=' + AMT && b.later === '', name + ': the 2,000,000 is owed now under its own name, nothing waits', b);
    { const g = await badge(id); ok(g && g.d === AMT && g.w === REDEL, name + ': the reception badge says so', g) }
    ok(b.s === 0 && b.p === AMT, name + ': the sheet asks for 2,000,000 with the prosthesis part', b);
    await pay(id, AMT, 'p'); const c = await B(id); ok(c.rest === 0 && c.d === 0 && c.c === 0 && c.credit === 0 && c.s === 0 && c.p === 0, name + ': after it is paid nothing is owed and there is no credit', c);
  }
  // ---- 10,000,000 of the 21,000,000 of the prosthesis paid ahead; the second delivery paid on the prosthesis part or on the surgery part
  for (const part of ['p', 's']) {
    const id = await oneCrown('بیمار پیش‌پرداخت ' + part, 'S', 10000000), a = await B(id); ok(a.d === 0 && a.later === LATER + '=11000000' && a.p === 11000000, 'setup: 11,000,000 of the prosthesis part waits', a);
    await redeliver(id); const b = await B(id); ok(b.d === AMT && b.why === REDEL + '=' + AMT && b.later === LATER + '=11000000' && b.rest === 13000000, 'owed now 2,000,000, the prosthesis part still waits with 11,000,000', b);
    ok(b.s === 0 && b.p === 13000000, 'the sheet: 13,000,000 with the prosthesis part', b);
    await pay(id, 500000, part); const m = await B(id); ok(m.d === 1500000 && m.later === LATER + '=11000000', '500,000 paid: 1,500,000 of the second delivery is left', m);
    await pay(id, 1500000, part); const c = await B(id); ok(c.d === 0 && c.later === LATER + '=11000000' && c.rest === 11000000 && c.p === 11000000, `paid on part «${part}»: nothing owed now, 11,000,000 waits, the sheet asks for 11,000,000`, c);
  }
  // ---- 1,000,000 above the plan paid before: it pays the second delivery at once
  { const id = await oneCrown('بیمار بستانکار', 'all'); await pay(id, 1000000, 'p'); const a = await B(id); ok(a.credit === 1000000, 'setup: 1,000,000 credit', a); await redeliver(id); const b = await B(id); ok(b.rest === 1000000 && b.d === 1000000 && b.why === REDEL + '=1000000' && b.p === 1000000, 'the credit pays 1,000,000 of it, 1,000,000 is owed now', b) }
  // ---- a second and a third delivery on different days, one payment between them
  { const id = await oneCrown('بیمار دو بار', 'S', 5000000); await redeliver(id); await pay(id, 3000000, 'p'); let b = await B(id); ok(b.d === 0 && b.later === LATER + '=15000000', 'the 1,000,000 above the second delivery goes to the prosthesis part', b);
    await h.travel(1); await redeliver(id); b = await B(id); ok(b.d === AMT && b.why === REDEL + '=' + AMT && b.later === LATER + '=15000000' && b.rest === 17000000, 'the next one is owed now in full', b) }
} catch (e) { console.log('ERR', e.stack); bad++; }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); h.stop(); setTimeout(() => process.exit(bad ? 1 : 0), 300);
