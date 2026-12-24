// removal-of-two-sessions.ui.test.mjs (browser + server): a corrected session removed, then the one before it. The second removal is accepted and leaves the page's amount and
// prosthesis share of the session left, with and without a discount: the corrections of the removed session do not count any more.
import { h, PE, st, ok, login, sg, share, fix, drop, same, three, end } from './removal-setup.mjs';
let r, w;
try {
  const pc = await login('consultant'), ps = await login('surgery'), pm = await login('manager');
  /* a corrected session removed, then the one before it: its corrections went with it */
  for (const [m, gd, also] of [[1, ['', '', '50'], 0], [1, ['', '', '50'], 1], [1, ['a', '3000000', '50'], 0], [1, ['a', '3000000', '50'], 1], [0, ['p', '20', '100'], 1]]) { const T = (m ? 'exact' : 'earlier') + ', discount ' + (gd[1] || 'none') + (gd[0] === 'p' ? '%' : '') + (also ? ', session 1 corrected too' : '') + ': ', id = await three('بیمار سه ' + m + gd[1] + also, m, gd, pc, ps);
    await fix(pm, id, 3, ['LR6', 'LL5', 'LL6']); if (also) await fix(pm, id, 1, ['UR6', 'UL1']);
    const g0 = sg(id).fixl.filter(f => f.n === 3); await drop(pm, id); r = sg(id); w = await share(pc, id); ok(r.sessions.length === 2 && r.actual === w.net && r.prs === Math.min(w.prs, w.net), T + 'session 3 corrected and removed: the two left', { n: r.sessions.length, a: r.actual, prs: r.prs, w });
    if (gd[1] === '3000000' && also) { r.fixl = (r.fixl || []).concat(g0); h.sql(`update plans set surg='${JSON.stringify(r).replace(/'/g, "''")}' where id='${id}'`) } /* a file from which an earlier version removed session 3 */
    await drop(pm, id); r = sg(id); w = await share(pc, id); ok(same(r, w), T + 'then session 2 removed: the session left', { n: r.sessions.length, a: r.actual, prs: r.prs, w });
    ok(!(r.fixl || []).some(f => f.n > 1), T + 'no correction of a removed session kept', r.fixl) }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { st.bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await end();
