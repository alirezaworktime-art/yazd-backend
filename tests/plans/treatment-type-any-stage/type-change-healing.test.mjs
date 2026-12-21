// type-change-healing.test.mjs (server): td4 #4 review — an agreed «فقط پایه» plan with «هزینه هیلینگ» ticked (4 × 1,000,000 in its total) changed to «کامل»:
// the healing leaves the stored total and the surgery part (the type no longer charges it) as the prosthesis part comes back; changed back, it returns.
// Unticked ('0'): no healing moves. An overdenture plan keeps its healing either way (overdenture bases charge it in both types).
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start();
const row = id => h.sql(`select total, data, queue, status from plans where id='${id}'`)[0];
const data = id => JSON.parse(row(id).data);
const setData = (id, f) => { const d = data(id); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const bal = async id => (await h.must('consultant', 'get', { id })) || {};
const pat = (id, x) => { const hh = data(id).h; return Object.assign({ name: hh.name, nid: hh.nid, date: hh.date, phone: hh.phone, age: hh.age, asst: hh.asst, city: hh.city, ref: hh.ref, note: '', med: data(id).med, pOnly: 0, iOnly: 0, oOnly: 0 }, x || {}) };
const nidOf = b => { const d = String(b).padStart(9, '0').slice(0, 9).split('').map(Number), r = d.reduce((a, x, i) => a + x * (10 - i), 0) % 11; return d.join('') + (r < 2 ? r : 11 - r) };
const ownNid = (id, b) => { const n = nidOf(b); setData(id, d => { d.h.nid = n; }); h.sql(`update plans set nid='${n}' where id='${id}'`); };
const ev = id => h.sql(`select kind, user, role, detail from events where plan='${id}' and kind='planType' order by at`);
const HP = 1000000, P0 = 12000000;
const mk = async (nm, mark, ovd) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const T = Number(row(id).total);
  setData(id, d => { d.h.iOnly = 1; d.parts = { S: T, P: 0 }; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000', iohn: '4' }); if (mark) d.s.imp.ip.hlc = mark; if (ovd) d.s.ovd = Object.assign({}, d.s.ovd, { sel: ['U:4'] }); }); return { id, T } };
try {
  for (const [tag, mark, ovd, H] of [['ticked', '1', false, 4 * HP], ['unticked', '0', false, 0], ['ticked overdenture', '1', true, 0]]) {
    const { id, T } = await mk('بیمار نوع درمان هیلینگ ' + tag, mark, ovd); ownNid(id, 7000 + tag.length);
    let r = await h.call('staff', 'queueUpdate', { id, patient: pat(id, { iOnly: 0 }), type: { parts: { S: 0, P: P0 } } });
    ok(r.ok && Number(row(id).total) === T + P0 - H && data(id).parts.S === T - H && data(id).parts.P === P0, tag + ': to «کامل» → total + prosthesis − ' + H + ' of healing', { ok: r.ok, err: r.error, total: Number(row(id).total), want: T + P0 - H, parts: data(id).parts });
    r = await h.call('staff', 'queueUpdate', { id, patient: pat(id, { iOnly: 1 }), type: { was: { S: T - H, P: P0 } } });
    ok(r.ok && Number(row(id).total) === T, tag + ': back to «فقط پایه» → the first total (healing back)', { ok: r.ok, err: r.error, total: Number(row(id).total), want: T });
  }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
