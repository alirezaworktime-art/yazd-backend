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
    /* what a page may send: a share that is not the recorded one is not taken; a page that does not name the plan it read (seen.v) is from before the discounts were counted by part: refused */
    const q = await pr.evaluate(async id => { const j = Object.assign({ id }, await api('get', { id })); return { delta: calcSessionCountsDifference(j, 1, 2, 0), seen: { s: surgerySessionMarks(j.surg.sessions), a: Number(j.surg.actual), v: j.data._v } } }, id), { v, ...older } = q.seen;
    s = await h.call('staff', 'surgCounts', { id, n: 1, uc: 2, ...q, seen: older, prs: g.prs, exact: 1, by: 'منشی', sendId: A.uuid() }); ok(!!v && s.ok === false && /صفحه را تازه کنید/.test(s.error) && JSON.stringify(sg(id)) === JSON.stringify(g), T + 'an older page: refused, nothing recorded', { v, s });
    s = await h.call('staff', 'surgCounts', { id, n: 1, uc: 2, ...q, prs: g.prs - 5, prs0: g.prs - 5, exact: 1, by: 'منشی', sendId: A.uuid() }); ok(s.ok && sg(id).prs === g.prs && sg(id).actual === a0 + q.delta, T + 'a share under the recorded one: the recorded one stays', { s, a: sg(id).actual, prs: sg(id).prs });
    put(id, g);
    await counts(id, 3); ok(sg(id).actual > a0, T + 'the uncovery count raises the amount', { a0, a: sg(id).actual }); await probe(pc, id, T + 'uncovery count raised: amount and share of the page'); await counts(id, 1); await probe(pc, id, T + 'and back: the same'); ok(sg(id).actual === a0, T + 'the first amount again', { a0, a: sg(id).actual }) }
  /* the tariff of a re-implant, in reception's payment sheet on the surgery day */
  for (const [m, cs] of [[1, '40'], [0, '100']]) { const T = (m ? 'exact' : 'earlier') + ', cash ' + cs + '%, re-implant: ', nm = 'بیمار مجدد ' + m, x = await mk(nm, m, GD('p', '45', cs), pc), id = x.id; await amt(pc, id); await book(id, nm, x.t); await session(ps, id, 1, ['UR6', 'UR5'], false);
    const g = sg(id); g.sessions[0].rh = 2; Object.assign(g.sessions[0].imp.UR6, { rs: 'redo', ri: 1, rp: 0 }); put(id, g); w = await share(pc, id); g.actual = w.net; g.prs = Math.min(w.prs, w.net); put(id, g); ok(g.prs === g.actual && w.prs === w.net, T + 'the share is cut to the amount', w);
    await pr.evaluate(async id => { const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data)) }, id); await W(3500); await pr.evaluate(() => { const q = document.querySelector('[data-rcmr]'); q.querySelector('[data-rcmrf="1"]').click(); q.querySelector('[data-rcmrp]').value = '8000000'; q.querySelector('[data-rcmrs]').click() }); await W(3000);
    ok(sg(id).actual > g.actual, T + 'the tariff raises the amount', { a0: g.actual, a: sg(id).actual, s: await pr.evaluate(() => (document.getElementById('rcmRMsg') || {}).textContent) }); await probe(pc, id, T + 'amount and share of the page'); await pr.evaluate(() => document.querySelectorAll('#pcSheet').forEach(x => { x.hidden = true })) }
  /* session 2 priced on a sheet opened before the count of session 1 went up, sent without rc (the page's last try): the share is not added twice */
  for (const [m, cs, gm, gd] of [[1, '40', 'p', '45'], [0, '100', 'p', '45'], [1, '50', 'a', '30000000']]) { const T = (m ? 'exact' : 'earlier') + ', cash ' + cs + '%, ' + gd + ', older sheet: ', nm = 'بیمار برگه ' + m + cs, x = await mk(nm, m, d => { GD(gm, gd, cs)(d); d.pay.unc = '2654321' }, pc), id = x.id; await amt(pc, id); await book(id, nm, x.t); await session(ps, id, 1, ['UR6'], false);
    const s2 = JSON.parse(JSON.stringify(sg(id).sessions[0]).replace(/UR6/g, 'UR5')); for (const k of ['n', 'savedAt', 'sid', 'edited', 'ucn']) delete s2[k];
    const p = await ps.evaluate(async ([id, s2]) => { const j = await api('get', { id }), S = j.surg.sessions; return { ...surgerySaveAmounts(fromDoc(id, j.data), S.concat([s2])), seen: { s: surgerySessionMarks(S) } } }, [id, s2]);
    await counts(id, 3); await probe(pc, id, T + 'the count goes up'); await h.must('staff', 'toSurgery', { id });
    s = await h.call('surgery', 'surgSave', { id, session: s2, finish: false, ...p, pm: 1, cnt: 1, exact: 1, brand: 'ko', dupOk: 1, sendId: A.uuid() }); ok(s.ok && sg(id).sessions.length === 2, T + 'session 2 recorded', s);
    /* an earlier plan rounds its cash discount over the whole amount, so without rc only the share is exact (session-record-and-cost.js) */
    if (m) await probe(pc, id, T + 'amount and share of the page'); else { w = await share(pc, id); ok(sg(id).prs === w.prs, T + 'share of the page', { prs: sg(id).prs, w }) } }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { st.bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await end();
