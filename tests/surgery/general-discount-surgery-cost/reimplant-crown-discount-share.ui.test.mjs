// reimplant-crown-discount-share.ui.test.mjs (browser + server): a re-implant in a plan with a general discount. The crown of a re-implanted tooth is
// not charged a second time, so it must not count for the prosthesis share of the discount either: with one crown of two charged, half of the crowns'
// discount comes off, exactly as without the re-implant. Two patients with the same sessions, one with a discount in toman, one without: the two files
// differ by the surgery share plus half of the prosthesis share. Run: WORKER=<bundle> node reimplant-crown-discount-share.ui.test.mjs
import { planDay, W } from '../../harness/browser/plan-day.mjs';
const w = await planDay(), { h, ok } = w, V = 5100000;
try {
  const p = await w.login('consultant'), ps = await w.login('surgery'), N = ['بیمار کاشت مجدد با تخفیف', 'بیمار کاشت مجدد بی‌تخفیف'], ID = [];
  for (const i of [0, 1]) { const id = await w.sent(N[i]); ID.push(id); await w.openForm(p, id); await p.click('#brandTotals [data-brand="ko"]'); if (!i) await w.discount(p, 'a', V); await w.agree(p, id); await w.book(id, N[i], w.row(id).total) }
  const g = (await w.pagePlan(p, ID[0])).gd, M = [];
  ok(g && g.d === V && g.dS > 0 && g.dP > 0 && g.dP % 2 === 0, 'the discount is split by the two parts', g);
  for (const id of ID) M.push(await w.session(ps, id, ['UR6'], false, 'ko')); await W(800);
  const one = ID.map(id => w.row(id).sg);
  ok(M.every(m => !m) && one.every(s => (s.sessions || []).length === 1), 'session 1: one implant of two placed', M);
  ok(one[1].actual - one[0].actual === g.dS + g.dP / 2, 'session 1: one crown of two charged, half of the crowns\' discount', { with: one[0].actual, without: one[1].actual, g });
  await h.travel(100); for (const id of ID) await w.refer(id); M.length = 0;
  for (const id of ID) M.push(await w.session(ps, id, ['UR6'], true, 'ko', ['UR6'])); await W(800);
  const two = ID.map(id => w.row(id).sg), redo = two.map(s => ((s.sessions || [])[1] || {}).imp || {});
  ok(M.every(m => !m) && two.every(s => (s.sessions || []).length === 2) && redo.every(x => x.UR6 && x.UR6.rs === 'redo'), 'session 2, 100 days later: the same tooth re-implanted, surgery finished', { M, n: two.map(s => (s.sessions || []).length) });
  ok(two[1].prs === one[1].prs, 'without a discount: the re-implant charges no second crown', { one: one[1].prs, two: two[1].prs });
  ok(two[1].actual - two[0].actual === g.dS + g.dP / 2, 'with the discount: still one crown of two charged, half of the crowns\' discount', { with: two[0].actual, without: two[1].actual, apart: two[1].actual - two[0].actual, expected: g.dS + g.dP / 2 });
  ok(two[1].prs - two[0].prs === g.dP / 2, 'the prosthesis the sessions carry is less half of the crowns\' discount', { with: two[0].prs, without: two[1].prs });
  ok(!w.PE.length, 'no page error', w.PE);
} catch (e) { ok(false, 'ERR ' + String(e && e.stack || e).slice(0, 600)) }
await w.stop(); console.log(w.bad() ? 'FAILED ' + w.bad() : 'ALL OK'); process.exit(w.bad() ? 1 : 0);
