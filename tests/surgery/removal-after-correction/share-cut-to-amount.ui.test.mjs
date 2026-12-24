// share-cut-to-amount.ui.test.mjs (browser + server): a general discount above the surgery work done. The prosthesis share is recorded cut to the surgery amount; when the
// uncovery count or the tariff of a re-implant raises the amount afterwards, the share is the page's again, so the prosthesis is not asked as surgery work done.
import { A, h, W, PE, st, ok, login, row, sg, setData, mk, GD, amt, book, share, session, fix, drop, end } from './removal-setup.mjs';
let s, r, w;
const probe = async (p, id, what) => { r = sg(id); w = await share(p, id); ok(r.actual === w.net && r.prs === Math.min(w.prs, w.net), what, { a: r.actual, prs: r.prs, w }) };
const put = (id, g) => h.sql(`update plans set surg='${JSON.stringify(g).replace(/'/g, "''")}' where id='${id}'`);
try {
  const pc = await login('consultant'), ps = await login('surgery'), pm = await login('manager'), pr = await login('staff');
  const counts = async (id, v) => { await pr.evaluate(id => openFile(id), id); await W(2500); await pr.click('[data-sescnt="1"]'); await W(400); await pr.fill('#uxAskSh input', String(v)); await pr.click('#uxAskOk'); await W(400); await pr.click('#uxAskOk'); await W(2500) };
  for (const [m, cs] of [[1, '40'], [0, '100']]) { const T = (m ? 'exact' : 'earlier') + ', cash ' + cs + '%: ', nm = 'بیمار سهم ' + m, x = await mk(nm, m, d => { GD('p', '45', cs)(d); d.pay.unc = '2654321' }, pc), id = x.id; await amt(pc, id); await book(id, nm, x.t); await session(ps, id, 1, ['UR6'], false);
    await probe(pc, id, T + 'recorded as the page'); const g = sg(id); ok(g.prs === g.actual, T + 'the share is cut to the amount', { a: g.actual, prs: g.prs }); const a0 = g.actual;
    /* what a page may send: a share that is not the recorded one is not taken */
    const q = await pr.evaluate(async id => { const j = Object.assign({ id }, await api('get', { id })); return { delta: calcSessionCountsDifference(j, 1, 2, 0), seen: { s: surgerySessionMarks(j.surg.sessions), a: Number(j.surg.actual) } } }, id);
    s = await h.call('staff', 'surgCounts', { id, n: 1, uc: 2, ...q, prs: g.prs - 5, exact: 1, by: 'منشی', sendId: A.uuid() }); ok(s.ok && sg(id).prs === g.prs && sg(id).actual === a0 + q.delta, T + 'a share under the recorded one: the recorded one stays', { s, a: sg(id).actual, prs: sg(id).prs });
    put(id, g);
    await counts(id, 3); ok(sg(id).actual > a0, T + 'the uncovery count raises the amount', { a0, a: sg(id).actual }); await probe(pc, id, T + 'uncovery count raised: amount and share of the page'); await counts(id, 1); await probe(pc, id, T + 'and back: the same'); ok(sg(id).actual === a0, T + 'the first amount again', { a0, a: sg(id).actual }) }
  /* the tariff of a re-implant, in reception's payment sheet on the surgery day */
  for (const [m, cs] of [[1, '40'], [0, '100']]) { const T = (m ? 'exact' : 'earlier') + ', cash ' + cs + '%, re-implant: ', nm = 'بیمار مجدد ' + m, x = await mk(nm, m, GD('p', '45', cs), pc), id = x.id; await amt(pc, id); await book(id, nm, x.t); await session(ps, id, 1, ['UR6', 'UR5'], false);
    const g = sg(id); g.sessions[0].rh = 2; Object.assign(g.sessions[0].imp.UR6, { rs: 'redo', ri: 1, rp: 0 }); put(id, g); w = await share(pc, id); g.actual = w.net; g.prs = Math.min(w.prs, w.net); put(id, g); ok(g.prs === g.actual && w.prs > w.net, T + 'the share is cut to the amount', w);
    await pr.evaluate(async id => { const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data)) }, id); await W(3500); await pr.evaluate(() => { const q = document.querySelector('[data-rcmr]'); q.querySelector('[data-rcmrf="1"]').click(); q.querySelector('[data-rcmrp]').value = '8000000'; q.querySelector('[data-rcmrs]').click() }); await W(3000);
    ok(sg(id).actual > g.actual, T + 'the tariff raises the amount', { a0: g.actual, a: sg(id).actual, s: await pr.evaluate(() => (document.getElementById('rcmRMsg') || {}).textContent) }); await probe(pc, id, T + 'amount and share of the page'); await pr.evaluate(() => document.querySelectorAll('#pcSheet').forEach(x => { x.hidden = true })) }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { st.bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await end();
