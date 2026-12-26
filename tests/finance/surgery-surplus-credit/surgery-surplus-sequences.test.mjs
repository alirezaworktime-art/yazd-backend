// surgery-surplus-sequences.test.mjs (server; owner, 2026-12-26): files whose surgery part was paid, then random steps: discount on and off, the session corrected, settlements, refunds recorded, paid and
// cancelled, transfers and their undoing, payments of the prosthesis, the delivery. After every step all places agree (file-steps.mjs) and the credit is what a count of its own expects: the fall of the
// surgery cost, less what was settled with «از مانده کم شود» and what was given back or moved, never less than what stands above the whole cost; nothing once the file is settled to the toman.
// Run: WORKER=<bundle> [SEED=n] [RUNS=n] node surgery-surplus-sequences.test.mjs
import { openClinic, M, S0, P0 } from './file-steps.mjs';
const T = await openClinic(), { h } = T; let s = Number(process.env.SEED) || Date.now() % 1e6; const seed = s, RUNS = Number(process.env.RUNS) || 12, rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }, int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = L => L[int(0, L.length - 1)];
T.quiet = 1; console.log('seed ' + seed); const num = q => Number(h.sql(q)[0].a) || 0; let steps = 0, withCredit = 0;
for (let run = 0; run < RUNS; run++) await T.part('run ' + run, async () => {
  const id = await T.file('ترتیب ' + run), to = await T.file('مقصد ' + run), log = [], loose = run % 2 === 0; /* loose: prosthesis money recorded for the surgery part, without settlements and dearer work */
  const early = pick([0, 0, 3 * M + 1, 12 * M]); let work = S0, kept = 0, fall = 0, before = 0;
  await T.pay(to, 1 * M); await T.pay(id, S0); if (rnd() < 0.3) { await T.allCash(id); before = 1.5 * M; } if (early) { await h.travel(1); await T.pay(id, early); } await T.refer(id); work = S0 - before; await T.save(id, work);
  /* the prices of the page have the discount of the plan in them; planned stays 51,000,000 for a file without one */
  if (before) h.sql(`update plans set surg=json_set(surg,'$.planned',${work + P0},'$.diff',0) where id='${id}'`), h.sql(`update plans set settle='' where id='${id}'`);
  const check = async t => { log.push(t); steps++; const g = T.surg(id), disc = Number((g.m52d || {}).amt) || 0; fall = Math.max(0, S0 - before - work); kept = Math.min(kept, Math.max(0, -(Number(g.settledDiff) || 0))); /* a dearer correction netted against an open refund takes back a part of it */
    const rf = num(`select sum(amount) a from refunds where plan='${id}' and st in ('open','paid')`), rfPaid = num(`select sum(amount) a from refunds where plan='${id}' and st='paid'`), out = -num(`select sum(amount) a from pays where plan='${id}' and st='ok' and amount<0`), got = num(`select sum(amount) a from pays where plan='${id}' and st='ok'`), done = num(`select json_extract(pros,'$.stage')='done' a from plans where id='${id}'`);
    const whole = got - rf - (work - disc + P0), own = done ? 0 : S0 - (work - disc) - Math.min(kept, fall) - rf - out, touched = rf + out > 0 || got > S0 + early, want = whole === 0 && touched ? 0 : Math.max(0, whole, own); if (want) withCredit++;
    const y = await T.same(id, 'run ' + run + ' step ' + log.length + ' ' + log.join(' > '), { credit: want, owed: Math.max(0, (T.last = await T.get(id)).rest + want + T.last.rfHeld) }); if (!y) throw new Error('stop ' + JSON.stringify([g.sessions.map(z => z.savedAt), h.sql(`select at, amount, st from refunds where plan='${id}'`)])); return want; };
  let c = await check('surgery' + (before ? ' with the discount before it' : '') + (early ? ' and ' + early + ' ahead' : ''));
  for (let k = 0; k < 14; k++) {
    const open = h.sql(`select id from refunds where plan='${id}' and st='open'`), moved = h.sql(`select grp from pays where plan='${id}' and kind='tr' and st='ok' and amount<0`), settle = h.sql(`select settle from plans where id='${id}'`)[0].settle, g = T.surg(id);
    const can = ['work', 'work', 'pros']; if (!before) can.push(g.m52d ? 'off' : 'on', g.m52d ? 'off' : 'on'); if (c > 0) can.push('refund', 'refund', 'move'); if (open.length) can.push('pay', 'pay', 'cancel'); if (moved.length) can.push('undo'); const less = (Number(g.settledDiff) || 0) - (Number(g.diff) || 0); if (!loose && settle === 'pending' && less > 0) can.push('settle', 'settle', 'settle');
    const x = pick(can); let r = { ok: true }, t = x; if (rnd() < 0.3) await h.travel(1); else await new Promise(z => setTimeout(z, 5));
    if (x === 'work') { work = S0 - before - pick(loose ? [0, 1, 4, 9] : [-6, 0, 2, 5, 11]) * M - int(0, 1) * 1234567 * (loose ? 1 : 0); await T.fix(id, work); t += ' ' + work; }
    if (x === 'on' || x === 'off') await T.discount(id, x);
    if (x === 'pros') { const a = pick([2 * M, 7 * M + 5, P0]); await T.pay(id, a, loose ? 's' : 'p'); t += ' ' + a; }
    if (x === 'refund') { const a = pick([c, Math.ceil(c / 3)]), q = await T.refund(id, c + 1); if (q.ok) T.ok(false, 'more than the credit was given back', log); r = await T.refund(id, a); t += ' ' + a; }
    if (x === 'move') { const a = pick([c, Math.ceil(c / 2)]); r = await T.move(id, to, a); t += ' ' + a; }
    if (x === 'undo') r = await T.undo(pick(moved).grp); if (x === 'cancel') r = await T.cancelRefund(pick(open).id);
    if (x === 'pay') { r = await T.payRefund(pick(open).id); if (!r.ok) { t += ' refused'; const b = await T.get(id); r = { ok: b.rfHeld < b.rfOpen }; } }
    if (x === 'settle') { const own = Math.min(less, c), a = own > 0 ? pick([0, own, Math.ceil(own / 2)]) : 0; r = await T.settle(id, a); kept = Number(T.surg(id).settledKept) || 0; t += ' ' + a + ' kept ' + kept; T.ok(kept <= S0 - work, 'kept is of the fall', [kept, work]) }
    if (!r.ok) T.ok(false, 'run ' + run + ' ' + log.join(' > ') + ' > ' + t, r); c = await check(t); await T.same(to, 'the other file, run ' + run + ' ' + log.join(' > ')); }
  h.sql(`update plans set pros='{"stage":"done","log":[{"stage":"done"}]}' where id='${id}'`); await check('delivered'); });
T.quiet = 0; T.ok(withCredit > steps / 5, 'steps ' + steps + ', with a credit ' + withCredit);
await h.stop?.(); console.log(T.bad ? 'FAILED ' + T.bad + ' seed ' + seed : 'ALL OK'); process.exit(T.bad ? 1 : 0);
