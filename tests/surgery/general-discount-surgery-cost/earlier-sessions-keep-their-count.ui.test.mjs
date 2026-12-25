// earlier-sessions-keep-their-count.ui.test.mjs (browser + server): two files with the same plan (general discount in toman, the surgery part all in cash
// with 5%) and the same surgery day. One is recorded now: its session carries the mark of the count by plan part, the surgery as planned costs the plan
// total and the invoice holds the surgery share of the discount. The other is recorded by a page of the version before that count (no mark): it keeps the
// earlier cost and its invoice the whole discount as one pool, and nothing of that moves when the file is counted again: the page's own count, a count
// typed later and put back, a rebuild of the day's invoice, the settlement of its difference. Run: WORKER=<bundle> node earlier-sessions-keep-their-count.ui.test.mjs
import { planDay, W, A } from '../../harness/browser/plan-day.mjs';
const w = await planDay(), { h, ok } = w, V = 5100000, T = ['UR6', 'LR6'];
const owed = id => Number(h.sql(`select coalesce(sum(l.dr-l.cr),0) b from fin_line l join fin_doc d on d.id=l.doc where l.live=1 and l.acc='1106' and l.party='p:${id}' and d.src='inv'`)[0].b) || 0;
/* what the books hold for a file: the general discount, the cash discount and the net of its invoices, and the patient's ledger account */
const books = id => { const I = w.invoices(id), s = f => I.reduce((a, v) => a + f(v), 0); return { n: I.length, surgery: s(v => v.lines.reduce((a, l) => a + (l.cat === 's' ? Number(l.amt) || 0 : 0), 0)), gd: s(v => v.gdT || 0), cd: s(v => (v.cd && v.cd.a) || 0), net: s(v => v.net), owed: owed(id) } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
try {
  const p = await w.login('consultant'), ps = await w.login('surgery'), st = await w.login('staff'), N = ['بیمار جلسه‌ی تازه', 'بیمار جلسه‌ی قبلی'], ID = [];
  for (const nm of N) { const id = await w.sent(nm); ID.push(id); await w.openForm(p, id); await p.click('#brandTotals [data-brand="ko"]'); await w.discount(p, 'a', V);
    await p.click('[data-pl9pm="cash"]'); await W(200); await p.fill('#p_disc', '5'); await W(300); await w.agree(p, id); await w.book(id, nm, w.row(id).total) }
  const pp = await w.pagePlan(p, ID[0]), g = pp.gd, day = h.today();
  ok(g && g.d === V && g.dS > 0 && g.dP > 0 && w.row(ID[0]).total === w.row(ID[1]).total && pp.total < pp.S + pp.P, 'two files, the same plan: the discount on both parts, the surgery part all in cash', { pp, totals: ID.map(id => w.row(id).total) });
  const m0 = await w.session(ps, ID[0], T, true, 'ko'); await W(1200);
  await w.earlierPage(ps, true); const m1 = await w.session(ps, ID[1], T, true, 'ko'); await W(1500); await w.earlierPage(ps, false);
  const [a, b] = ID.map(id => w.row(id)), ba = books(ID[0]), bb = books(ID[1]);
  /* recorded now */
  ok(!m0 && (a.sg.sessions || []).length === 1 && a.sg.sessions[0].gdp === 1, 'recorded now: the session carries the mark of its count', { m0, gdp: ((a.sg.sessions || [])[0] || {}).gdp });
  ok(a.sg.actual === a.total && a.sg.diff === 0, 'recorded now: surgery as planned costs the plan total', { actual: a.sg.actual, total: a.total });
  ok(ba.n === 1 && ba.gd === g.dS && ba.net === a.total - pp.P && ba.owed === ba.net, 'recorded now: the invoice holds the surgery share of the discount and adds up to the surgery part of the plan', ba);
  /* recorded by a page of the version before: 5% of the day's amount less the prosthesis before its share of the discount; the whole discount on the first invoice */
  const gross = pp.S + pp.P, was = gross - Math.round((gross - (pp.P + g.dP)) * 5 / 100);
  ok(!m1 && (b.sg.sessions || []).length === 1 && b.sg.sessions[0].gdp === undefined, 'recorded by a page before this count: the session has no mark', { m1, gdp: ((b.sg.sessions || [])[0] || {}).gdp });
  ok(b.sg.actual === was && was !== b.total && b.sg.diff === was - b.total, 'recorded before: the earlier cost, with its difference from the plan', { actual: b.sg.actual, was, total: b.total, diff: b.sg.diff });
  ok(bb.n === 1 && bb.gd === V && bb.cd === Math.round((bb.surgery - V) * 5 / 100) && bb.net === bb.surgery - V - bb.cd && bb.owed === bb.net, 'recorded before: the invoice holds the whole discount, the cash discount of what is left', bb);
  /* counted again by the page as it is */
  const pc = await w.pageCost(p, ID[1]), pn = await w.pageCost(p, ID[0]);
  ok(pc.cost === b.sg.actual && pn.cost === a.sg.actual, 'the page counts each file at its recorded cost', { before: pc, now: pn });
  /* reception types another uncovery count for the recorded session and puts it back */
  const turn = un => st.evaluate(async ([id, un]) => { const j = Object.assign({ id }, await api('get', { id })), sg = j.surg || {}, S = sg.sessions || [], c = recordedSessionCounts(S[0]); if (!c) return { error: 'no counts' };
    const uc = un === c.auto ? null : un, d = calcSessionCountsDifference(j, 1, uc, c.heal), seen = { s: surgerySessionMarks(S) }; if (sg.actual != null && sg.actual !== '') seen.a = Number(sg.actual);
    try { return Object.assign({ d }, await api('surgCounts', { id, n: 1, uc, delta: d, exact: 1, seen, by: 'پذیرش', sendId: crypto.randomUUID() })) } catch (e) { return { d, error: e.message } } }, [ID[1], un]);
  const t1 = await turn(1); await W(900); const mid = w.row(ID[1]).sg.actual, t2 = await turn(2); await W(900);
  ok(t1.ok && t2.ok && t1.d < 0 && t2.d === -t1.d && mid === b.sg.actual + t1.d, 'recorded before: one uncovery less is recorded, then both again', { t1, t2, mid });
  ok(w.row(ID[1]).sg.actual === b.sg.actual && same(books(ID[1]), bb), 'recorded before: after that the cost and the books are as recorded', { actual: w.row(ID[1]).sg.actual, books: books(ID[1]) });
  /* the day's automatic invoices are built again */
  const r = await h.call('manager', 'm43Apply', { from: day, to: day, by: 'مدیر' }); await W(800);
  ok(r.ok && same(books(ID[1]), bb), 'recorded before: a rebuild of the day keeps the invoice as recorded', { r, books: books(ID[1]) });
  ok(same(books(ID[0]), ba), 'recorded now: the rebuild keeps its invoice too', books(ID[0]));
  /* the consultant settles the difference of the earlier file: the page counts the sessions again for it */
  const sd = await p.evaluate(async id => { try { return await api('settleDone', { id, refund: null, note: '', pays: [], by: 'مشاور' }) } catch (e) { return { ok: false, error: e.message } } }, ID[1]); await W(800);
  const e = w.row(ID[1]);
  ok(sd.ok && e.settle === 'done' && e.sg.actual === b.sg.actual && same(books(ID[1]), bb), 'recorded before: the settlement keeps the recorded cost and books', { sd, settle: e.settle, actual: e.sg.actual, books: books(ID[1]) });
  ok(!w.PE.length, 'no page error', w.PE);
} catch (e) { ok(false, 'ERR ' + String(e && e.stack || e).slice(0, 600)) }
await w.stop(); console.log(w.bad() ? 'FAILED ' + w.bad() : 'ALL OK'); process.exit(w.bad() ? 1 : 0);
