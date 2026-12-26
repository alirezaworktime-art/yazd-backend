// surgery-surplus-sequences.test.mjs (server; owner, 2026-12-26): files whose surgery part was paid, then random steps: discount on and off, the session corrected or saved again as it is, settlements,
// refunds recorded, paid and cancelled, transfers and their undoing, payments of the prosthesis and of a dearer surgery, payments voided and entered again or moved to another day, a cheque that bounced
// and was replaced, the delivery.
// After every step all places agree (file-steps.mjs) and the credit is what a count of its own expects: every toman is put in a box when it moves (the surgery, paid ahead, the credit, given
// back). Nothing is credit once the file is settled to the toman.
// Run: WORKER=<bundle> [SEED=n] [RUNS=n] node surgery-surplus-sequences.test.mjs
import { openClinic, M, S0, P0 } from './file-steps.mjs';
const T = await openClinic(), { h } = T; let s = Number(process.env.SEED) || Date.now() % 1e6; const seed = s, RUNS = Number(process.env.RUNS) || 12, rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }, int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = L => L[int(0, L.length - 1)];
T.quiet = 1; console.log('seed ' + seed); const num = q => Number(h.sql(q)[0].a) || 0; let steps = 0, withCredit = 0;
for (let run = 0; run < RUNS; run++) await T.part('run ' + run, async () => {
  const id = await T.file('ترتیب ' + run), to = await T.file('مقصد ' + run), log = [], loose = run % 2 === 0; /* loose: money paid ahead is recorded for the surgery part, without settlements */
  const early = pick([0, 0, 3 * M + 1, 12 * M]), out = () => num(`select sum(amount) a from refunds where plan='${id}' and st in ('open','paid')`) - num(`select sum(amount) a from pays where plan='${id}' and st='ok' and amount<0`);
  await T.pay(to, 1 * M); const chq = pick([0, 0, 12 * M]); /* no cash discount beside a cheque */ await T.pay(id, S0 - chq); if (chq) await h.must('accountant', 'paySet', { pid: await T.pay(id, chq, 's', 'chq'), st: 'ok', by: 'ح' }); let before = 0; if (!chq && rnd() < 0.3) { await T.allCash(id); before = 1.5 * M; } if (early) { await h.travel(1); await T.pay(id, early); } await T.refer(id); let work = S0 - before; await T.save(id, work);
  /* the prices of the page have the discount of the plan in them; planned stays 51,000,000 for a file without one */
  if (before) h.sql(`update plans set surg=json_set(surg,'$.planned',${work + P0},'$.diff',0) where id='${id}'`), h.sql(`update plans set settle='' where id='${id}'`);
  /* the boxes: ahead (paid ahead after the surgery), credit, used (money paid ahead that a dearer surgery uses), debt (of the surgery), gone (given back or moved) */
  const B = { ahead: 0, credit: before, used: 0, debt: 0, gone: 0, cost: work }, surgeryGets = a => { const u = Math.min(B.used, a); B.used -= u; B.ahead += u; B.credit += a - u; };
  const paid = a => { const v = Math.min(B.debt, a); B.debt -= v; B.ahead += a - v; }, comesBack = a => { const v = Math.min(B.debt, a); B.debt -= v; surgeryGets(a - v); };
  const count = () => { const g = T.surg(id), cost = work - (Number((g.m52d || {}).amt) || 0), gone = out(); if (gone < B.gone) comesBack(B.gone - gone); else { let a = gone - B.gone, v = Math.min(a, B.credit); B.credit -= v; a -= v; v = Math.min(a, B.ahead); B.ahead -= v; B.debt += a - v; } B.gone = gone;
    let a = cost - B.cost; B.cost = cost; if (a > 0) { let v = Math.min(a, B.credit); B.credit -= v; a -= v; v = Math.min(a, B.ahead); B.ahead -= v; B.used += v; B.debt += a - v; } else comesBack(-a); };
  const check = async t => { log.push(t); steps++; count(); const b = T.last = await T.get(id), got = num(`select sum(amount) a from pays where plan='${id}' and st='ok'`), rf = num(`select sum(amount) a from refunds where plan='${id}' and st in ('open','paid')`), done = num(`select json_extract(pros,'$.stage')='done' a from plans where id='${id}'`);
    const whole = got - rf - (B.cost + P0), touched = B.gone > 0 || got > S0 + early, want = whole === 0 && touched ? 0 : Math.max(0, whole, done ? 0 : B.credit); if (want) withCredit++;
    const y = await T.same(id, 'run ' + run + ' step ' + log.length + ' ' + log.join(' > '), { credit: want, owed: Math.max(0, b.rest + want + b.rfHeld) }); if (!y) throw new Error('stop ' + JSON.stringify([B, h.sql(`select at, amount, st from refunds where plan='${id}'`), h.sql(`select at, amount, st, part from pays where plan='${id}'`)])); return want; };
  let c = await check('surgery' + (before ? ' with the discount before it' : '') + (early ? ' and ' + early + ' ahead' : ''));
  for (let k = 0; k < 16; k++) {
    const open = h.sql(`select id from refunds where plan='${id}' and st='open'`), moved = h.sql(`select grp from pays where plan='${id}' and kind='tr' and st='ok' and amount<0`), settle = h.sql(`select settle from plans where id='${id}'`)[0].settle, g = T.surg(id), mine = h.sql(`select id, amount, part from pays where plan='${id}' and st='ok' and kind='cash'`), cheque = h.sql(`select id, amount from pays where plan='${id}' and st='ok' and kind='chq'`)[0];
    const can = ['work', 'work', 'again', 'pros', 'void', 'day']; if (cheque) can.push('bounce'); if (B.debt > 0) can.push('dearer', 'dearer'); if (!before && !chq) can.push(g.m52d ? 'off' : 'on', g.m52d ? 'off' : 'on'); if (c > 0) can.push('refund', 'refund', 'move'); if (open.length) can.push('pay', 'pay', 'cancel'); if (moved.length) can.push('undo'); const less = (Number(g.settledDiff) || 0) - (Number(g.diff) || 0); if (!loose && settle === 'pending' && less > 0) can.push('settle', 'settle', 'settle');
    const x = pick(can); let r = { ok: true }, t = x; if (rnd() < 0.3) await h.travel(1); else await new Promise(z => setTimeout(z, 5));
    if (x === 'work') { work = S0 - before - pick([-6, 0, 2, 5, 11]) * M - int(0, 1) * 1234567; await T.fix(id, work); t += ' ' + work; }
    if (x === 'again') { const w = JSON.stringify([g.actual, g.diff]); await T.fix(id, work); const g1 = T.surg(id); T.ok(JSON.stringify([g1.actual, g1.diff]) === w, 'saved again as it is'); }
    if (x === 'on' || x === 'off') await T.discount(id, x);
    if (x === 'pros') { const a = pick([2 * M, 7 * M + 5, P0]); await T.pay(id, a, loose ? 's' : 'p'); if (loose) paid(a); t += ' ' + a; }
    if (x === 'dearer') { const a = pick([B.debt, B.debt, Math.ceil(B.debt / 2)]); await T.pay(id, a); paid(a); t += ' ' + a; }
    if (x === 'void') { const p = pick(mine); await T.enterAgain(p.id); t += ' and entered again ' + p.amount; }
    if (x === 'day') { const p = pick(mine); await T.moveDay(p.id, h.today()); t += ' of a payment of ' + p.amount; }
    if (x === 'bounce') { await T.pay(id, cheque.amount); await h.must('accountant', 'paySet', { pid: cheque.id, st: 'bounce', by: 'ح' }); t += ' of the cheque, replaced with cash'; }
    if (x === 'refund') { const a = pick([c, Math.ceil(c / 3)]), q = await T.refund(id, c + 1); if (q.ok) T.ok(false, 'more than the credit was given back', log); r = await T.refund(id, a); t += ' ' + a; }
    if (x === 'move') { const a = pick([c, Math.ceil(c / 2)]); r = await T.move(id, to, a); t += ' ' + a; }
    if (x === 'undo') r = await T.undo(pick(moved).grp); if (x === 'cancel') r = await T.cancelRefund(pick(open).id);
    if (x === 'pay') { r = await T.payRefund(pick(open).id); if (!r.ok) { t += ' refused'; const b = await T.get(id); r = { ok: b.rfHeld < b.rfOpen }; } }
    if (x === 'settle') { const own = Math.min(less, c), a = own > 0 ? pick([0, own, Math.ceil(own / 2)]) : 0, kept0 = Number(g.creditKept) || 0; r = await T.settle(id, a); const kept = (Number(T.surg(id).creditKept) || 0) - kept0; t += ' ' + a + ' kept ' + kept; T.ok(kept === Math.max(0, Math.min(less, B.credit) - a), 'run ' + run + ' ' + log.join(' > ') + ': what is not given back is kept', [kept, less, a, B]); B.credit -= kept; B.ahead += kept; }
    if (!r.ok) T.ok(false, 'run ' + run + ' ' + log.join(' > ') + ' > ' + t, r); c = await check(t); await T.same(to, 'the other file, run ' + run + ' ' + log.join(' > ')); }
  h.sql(`update plans set pros='{"stage":"done","log":[{"stage":"done"}]}' where id='${id}'`); await check('delivered'); });
T.quiet = 0; T.ok(withCredit > steps / 5, 'steps ' + steps + ', with a credit ' + withCredit);
await h.stop?.(); console.log(T.bad ? 'FAILED ' + T.bad + ' seed ' + seed : 'ALL OK'); process.exit(T.bad ? 1 : 0);
