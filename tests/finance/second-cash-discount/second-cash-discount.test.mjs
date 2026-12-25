// second-cash-discount.test.mjs (server): after the surgery day the cash discount of the surgery part is refused when the plan itself already has it there (surgery part
// 100% cash with a discount percent), whatever the prosthesis terms are. A file that has it on already still shows it and can take it off.
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const row = id => { const x = h.sql(`select total, data, surg from plans where id='${id}'`)[0]; return { total: Number(x.total), d: JSON.parse(x.data), sg: JSON.parse(x.surg || '{}') } };
const put = (id, d, sg) => h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}'${sg ? `, surg='${JSON.stringify(sg).replace(/'/g, "''")}'` : ''} where id='${id}'`);
const info = id => h.call('staff', 'm52SurgDisc', { id, op: 'info' }), M = 1e6;
/* a plan confirmed on terms without the cash discount, its surgery done; then its terms, total and parts as a confirmation on the terms «pay» stores them */
const done = async (nm, pay, off) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 30 * M, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); await h.surg(id, nm);
  const r = row(id); Object.assign(r.d.pay, { mode: '', opt: '1', cash: '' }, pay); const P = 21 * M, S = r.total - P; r.d.parts = { S: S - (off || 0), P }; put(id, r.d); h.sql(`update plans set total=${S - (off || 0) + P} where id='${id}'`); return id };
try {
  for (const [i, cp] of ['100', '40', '0', ''].entries()) for (const exact of [0, 1]) { const T = (exact ? 'exact' : 'earlier') + ' plan, surgery 100% cash, prosthesis ' + (cp || 'not set') + ': ', id = await done('بیمار ' + i + exact, Object.assign({ cs: '100', cp, disc: '5' }, exact ? { exact: 1 } : {}), 1.5 * M);
    let s = await info(id); ok(s.ok && s.on === 0 && s.can === 0 && /تخفیف پرداخت نقدی/.test(s.why || ''), T + 'not offered, with the reason', s);
    const g = JSON.stringify(row(id).sg); s = await h.call('staff', 'm52SurgDisc', { id, op: 'on', by: 'منشی' }); ok(s.ok === false && /تخفیف پرداخت نقدی/.test(s.error || '') && JSON.stringify(row(id).sg) === g, T + '«on» refused, nothing recorded', s) }
  for (const [t, pay] of [['surgery part 50% cash', { cs: '50', cp: '40', disc: '5' }], ['surgery part 99% cash, prosthesis 100%', { cs: '99', cp: '100', disc: '5' }]]) { const id = await done('بیمار ' + t.length, pay); let s = await info(id); ok(s.ok && s.can === 1 && s.amt > 0, t + ': offered', s);
    s = await h.call('staff', 'm52SurgDisc', { id, op: 'on', by: 'منشی' }); ok(s.ok && s.on === 1 && row(id).sg.waived > 0, t + ': given', s);
    /* a file that got it before the plan's terms counted: shown and can be taken off, not given again */
    const r = row(id); Object.assign(r.d.pay, { cs: '100' }); put(id, r.d); s = await info(id); ok(s.ok && s.on === 1 && s.amt === r.sg.waived, 'already on in a plan with its own discount: still shown', s);
    s = await h.call('staff', 'm52SurgDisc', { id, op: 'off', by: 'منشی' }); ok(s.ok && s.on === 0 && !row(id).sg.waived, 'and can be taken off', s); s = await h.call('staff', 'm52SurgDisc', { id, op: 'on', by: 'منشی' }); ok(s.ok === false && !row(id).sg.waived, 'then not given again', s) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
