// removal-after-correction.ui.test.mjs (browser + server): the last surgery session removed after an earlier one was corrected. The amount, its prosthesis share and the
// difference are those of the page for the sessions left, whatever the general discount (toman or percent, small or large) and the cash percent, in plans counted to
// the toman and in earlier ones. Which figures of the page the server takes: removal-page-figures.ui.test.mjs.
import { PE, st, ok, login, sg, share, fix, drop, same, two, end } from './removal-setup.mjs';
let s, r, w;
try {
  const pc = await login('consultant'), ps = await login('surgery'), pm = await login('manager');
  const V = [['a', '3000000', '50'], ['a', '20000000', '100'], ['a', '20000000', '50'], ['p', '20', '40'], ['a', '60000000', '100'], ['', '', '100']];
  for (const m of [1, 0]) for (const gd of V) { const T = (m ? 'exact' : 'earlier') + ', discount ' + (gd[1] || 'none') + (gd[0] === 'p' ? '%' : '') + ', cash ' + gd[2] + '%: ', id = await two('بیمار ' + m + V.indexOf(gd), m, gd, pc, ps);
    await fix(pm, id, 1, ['UR6', 'LL5']); await drop(pm, id); r = sg(id); w = await share(pc, id); ok(same(r, w), T + 'amount, prosthesis share and difference of the session left', { a: r.actual, prs: r.prs, diff: r.diff, pl: r.planned, w }) }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { st.bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await end();
