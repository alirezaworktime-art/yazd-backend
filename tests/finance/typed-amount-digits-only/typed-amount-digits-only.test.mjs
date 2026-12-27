// typed-amount-digits-only.test.mjs (server): an amount typed in the joint payment of two files and in the re-implant tariff is digits only, as in every
// other payment: "1.5", a negative number or letters are refused and nothing is written (never read as their digits); grouped digits are still read.
// Run: WORKER=<bundle> node typed-amount-digits-only.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); const M = 1e6; let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const OLD = REC.surgSave[0].req.id;
const file = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const total = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const rows = jid => h.sql(`select amount from pays where id like 'jt-${jid}-%' order by id`).map(x => Number(x.amount));
const newJid = () => 'digits' + uuid().replace(/-/g, '').slice(0, 12);
const joint = (a, b, jid, R) => h.call('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid, rows: R, by: 'م', sendId: uuid() });
try {
  const a = await file('رقم یک'), b = await file('رقم دو');
  // ---- the joint payment
  for (const v of ['1.5', 1.5, -1000, '-1000', '1e6', '12abc', '1500000.0', '15e5']) { const jid = newJid(), r = await joint(a, b, jid, [{ kind: 'cash', amount: v }]);
    ok(r.ok === false && /رقم/.test(r.error || '') && !rows(jid).length, 'joint payment: the amount ' + JSON.stringify(v) + ' is refused, nothing is written', { r, rows: rows(jid) }); }
  { const jid = newJid(), r = await joint(a, b, jid, [{ kind: 'cash', amount: 3 * M }, { kind: 'card', pos: '', amount: '7.5' }]); ok(r.ok === false && /ردیف ۲|ردیف 2/.test(r.error || '') && !rows(jid).length, 'one bad row refuses the whole payment and names the row', { r, rows: rows(jid) }); }
  { const jid = newJid(), r = await joint(a, b, jid, [{ kind: 'cash', amount: 2 * M, sh: ['1.5', 2 * M - 15] }]); ok(r.ok === false && /رقم/.test(r.error || '') && !rows(jid).length, 'a typed share "1.5" is refused, not read as 15', { r, rows: rows(jid) }); }
  for (const [v, n] of [['2,500,000', 2500000], ['۲٬۵۰۰٬۰۰۰', 2500000], [2500000, 2500000]]) { const jid = newJid(), r = await joint(a, b, jid, [{ kind: 'cash', amount: v }]), R = rows(jid);
    ok(r.ok && R.reduce((s, x) => s + x, 0) === n, 'joint payment: ' + JSON.stringify(v) + ' is recorded as ' + n, { r, R }); }
  // ---- the re-implant tariff typed by reception
  { const id = await file('رقم سه'); await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 90 * M, by: 'م', note: '' }, sendId: uuid() });
    const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, 'رقم سه', 'surg', h.today(), tk.id); await h.must('staff', 'toSurgery', { id });
    const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = true; q.actual = total(id);
    q.session.imp.LR6.rs = 'redo'; q.session.imp.LR6.ri = 1; q.session.imp.LR6.rp = '0'; q.session.rh = 3; q.cnt = 2; await h.must('surgery', 'surgSave', q);
    const sg = () => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg), n = sg().sessions[0].n, act = Number(sg().actual), rp = () => Number(sg().sessions[0].imp.LR6.rp) || 0;
    for (const [v, d] of [['1.5', 15], ['-3000000', 3000000], ['3000000.0', 30000000]]) { const r = await h.call('staff', 'rcmRedo', { id, n, k: 'LR6', rp: v, delta: d, by: 'م', sendId: uuid() });
      ok(r.ok === false && /رقم/.test(r.error || '') && rp() === 0 && Number(sg().actual) === act, 're-implant tariff: ' + JSON.stringify(v) + ' is refused, the cost stays', { r, rp: rp(), actual: sg().actual }); }
    const r = await h.call('staff', 'rcmRedo', { id, n, k: 'LR6', rp: '3,000,000', delta: 3000000, by: 'م', sendId: uuid() }); ok(r.ok && rp() === 3000000 && Number(sg().actual) > act, 're-implant tariff: "3,000,000" is recorded as 3000000', { r, rp: rp() }); }
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
