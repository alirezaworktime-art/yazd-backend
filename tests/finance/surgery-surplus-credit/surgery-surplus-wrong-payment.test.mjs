// surgery-surplus-wrong-payment.test.mjs (server; owner, 2026-12-26): two files go through the same random steps (work corrected, discount on and off, money paid ahead, the treatment type, the
// prosthesis price). In one the money before the surgery is right from the start; in the other it is recorded wrong (less, more, or for the prosthesis part) and put right at a random step: corrected, or voided and entered again with its real day. Sometimes it was also recorded twice and the second one voided before the surgery. From then on
// both have the same credit and owe the same, also after refunds, and no file ever has more credit than its surgery cost fell. Not tried: a cost
// that rises on money paid ahead before the wrong payment is put right (then too little is credit until reception corrects the session). Run: WORKER=<bundle> [SEED=n] [RUNS=n] node surgery-surplus-wrong-payment.test.mjs
import { openClinic, M, S0, P0 } from './file-steps.mjs';
const T = await openClinic(), { h } = T; let s = Number(process.env.SEED) || Date.now() % 1e6; const seed = s, RUNS = Number(process.env.RUNS) || 14, rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }, int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = L => L[int(0, L.length - 1)];
T.quiet = 1; console.log('seed ' + seed); let steps = 0, withCredit = 0;
for (let run = 0; run < RUNS; run++) await T.part('run ' + run, async () => {
  const right = pick([S0, S0, S0, 33 * M]), wrong = pick([3 * M, 20 * M, 25 * M + 7, 45 * M, 'p']), log = [right + ' recorded as ' + wrong], F = [await T.file('درست ' + run), await T.file('اشتباه ' + run)], both = async f => { for (const id of F) await f(id); };
  await T.pay(F[0], right); const bad = wrong === 'p' ? await T.pay(F[1], right, 'p') : await T.pay(F[1], wrong); if (rnd() < 0.4) { await T.void(await T.pay(F[1], wrong === 'p' ? right : wrong, wrong === 'p' ? 'p' : 's')); log.push('recorded twice'); } const day0 = h.today(); await both(T.refer); let work = S0 - pick([0, 0, 2, 5]) * M, least = work, prs = P0, on = false, fixed = false, only = false, ahead = false; await both(id => T.save(id, work)); log.push('work ' + work);
  const at = int(0, 6);
  for (let k = 0; k < 11; k++) {
    if (k === at) { const again = rnd() < 0.5; if (again) { await T.void(bad); await T.moveDay(await T.pay(F[1], right), new Date(Date.parse(day0) - 864e5).toISOString().slice(0, 10)); } else await T.correct(bad, wrong === 'p' ? { part: 's' } : { amount: right }); fixed = true; log.push(again ? 'voided and entered again' : 'put right'); }
    else { const x = pick(['work', 'work', 'on', 'ahead', 'again', 'type', 'price'].concat(fixed && (!only || right === S0) ? ['refund', 'refund'] : [])); let t = x; const mayRise = fixed || !ahead; if (rnd() < 0.3) await h.travel(1);
      if (x === 'work') { const w = S0 - pick([0, 2, 5, 7, 11]) * M; work = mayRise ? w : Math.min(w, work); least = Math.min(least, work); t += ' ' + work; await both(id => T.fix(id, work, { prs })); } if (x === 'again') await both(id => T.fix(id, work, { prs }));
      if (x === 'on' && (mayRise || !on)) { const op = on ? 'off' : 'on'; await both(id => T.discount(id, op)); on = !on; t += ' ' + op; }
      if (x === 'ahead') { ahead = true; const a = pick([1, 4, 6]) * M; await both(id => T.pay(id, a)); t += ' ' + a; }
      if (x === 'type') { only = !only; const P = prs = only ? 0 : P0; await both(id => T.type(id, { iOnly: only ? 1 : 0 }, only ? undefined : { parts: { S: S0, P } })); }
      if (x === 'price' && !only) { prs = pick([11, 21, 31]) * M; await both(id => T.confirm(id, S0 + prs, { S: S0, P: prs })); t += ' ' + prs; }
      if (x === 'refund') { const c = (await T.get(F[0])).credit; if (c > 0) { const a = pick([c, Math.ceil(c / 3)]); for (const id of F) { const r = await T.refund(id, a); if (!r.ok || !(await T.payRefund(r.id)).ok) T.ok(false, 'run ' + run + ' ' + log.join(' > ') + ' > refund ' + a, r); } t += ' ' + a; } }
      log.push(t); }
    steps++; const [a, b] = [await T.get(F[0]), await T.get(F[1])], name = 'run ' + run + ' ' + log.join(' > '); await both(id => T.same(id, name));
    const whole = b => Math.max(0, -b.rest), most = S0 - least + S0 * 0.05; for (const x of fixed ? [a, b] : [a]) if (x.credit > Math.max(whole(x), most)) T.ok(false, name + ': more credit than the surgery cost fell', x);
    if (a.credit) withCredit++; if (fixed && (a.credit !== b.credit || a.owed !== b.owed)) { T.ok(false, name, { right: [a.credit, a.owed, T.surg(F[0]).surplus], wrong: [b.credit, b.owed, T.surg(F[1]).surplus] }); throw new Error('stop'); } } });
T.quiet = 0; T.ok(withCredit > steps / 5, 'steps ' + steps + ', with a credit ' + withCredit);
await h.stop?.(); console.log(T.bad ? 'FAILED ' + T.bad + ' seed ' + seed : 'ALL OK'); process.exit(T.bad ? 1 : 0);
