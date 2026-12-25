// ignored-private-fields.test.mjs (server): fields the page does not use (keys starting with «_») change nothing, and the flows that rely on the server's own
// markers keep working: reception approval, payment notes, open balance at closing, settlement, same-day edit, prosthesis start,
// joint cheque, card-to-card account, and a lab employee's own order files. Run: WORKER=<bundle> node ignored-private-fields.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
let bad = 0; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const blk = async (name, f) => { try { await f(); } catch (e) { bad++; console.log('ERR ' + name + ' ' + String(e && e.stack || e).slice(0, 400)); } };
const h = await A.start(); const OLD = REC.queueAdd[0].req.id;
const raw = async (pw, action, body = {}) => (await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: pw, ...body }) })).json();
const kv = k => h.sql(`select v from kv where k='${k}'`)[0];
const sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || 'null') || {};
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const body = (id, name, finish) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = !!finish; if (!finish) { q.session.last = 0; q.last = 0 } return q };
const ready = async (name, amount = 60000000) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id); await pay(id, amount); await h.must('staff', 'toSurgery', { id }); return id };
/* a patient sent to surgery by the consultant although only part of the agreed payment is in (the consultant may, with a reason) */
const readyShort = async (name, amount) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id); await pay(id, amount); await h.must('consultant', 'toSurgery', { id, payAck: 'بیمار بعداً می‌پردازد' }); return id };
const evN = (id, kind) => h.sql(`select count(*) c from events where plan='${id}'` + (kind ? ` and kind='${kind}'` : ''))[0].c;
const taskN = (id, kind) => h.sql(`select count(*) c from tasks where plan='${id}' and kind='${kind}'`)[0].c;
try {
  // ---------- (1) a request with an unused «_» field answers as usual and changes no stored row
  await blk('unused', async () => {
    h.sql("insert or replace into kv (k, v, t) values ('sec1:tmp', '\"x\"', 0)");
    const before = kv('sec1:tmp');
    for (const role of ['inventory', 'staff']) { const r = await h.call(role, 'ping', { _x: 'sec1:tmp' }); ok(r && r.ok !== false, role + ': ping answers', r); }
    ok(!!before && J(kv('sec1:tmp')) === J(before), 'the stored row is unchanged', kv('sec1:tmp'));
    h.sql("delete from kv where k='sec1:tmp'");
  });
  // ---------- (2) the reception approval flow (fx4) still works: approval stored, used once by the real step, then removed
  await blk('fx4', async () => {
    const n = 'آزمایشی تأیید', id = await readyShort(n, 1000000);
    let r = await h.call('surgery', 'surgSave', body(id, n, true)); ok(r && r.ok, 'the surgery is recorded', r);
    const deliv = x => h.call('doctor', 'prosSet', Object.assign({ id, stage: 'done', by: 'دکتر', note: '', labAck: 1, noLabAck: 1 }, x));
    r = await deliv({});
    ok(r && r.ok === false && /تأیید پذیرش یا مشاور/.test(r.error || ''), 'the doctor waits for an approval while the payment is short', r);
    r = await h.call('consultant', 'fx4Allow', { id, step: 'deliv', reason: 'بیمار فردا می‌پردازد', sendId: uuid() }); ok(r && r.ok !== false, 'the consultant approves', r);
    ok(!!kv('fx4ok:' + id + ':deliv'), 'the approval is stored');
    r = await deliv({}); ok(r && r.ok !== false, 'with the approval the doctor records the delivery', r);
    ok(!kv('fx4ok:' + id + ':deliv'), 'the used approval is removed after the step');
  });
  // ---------- (3) a real approval with a short payment writes its history line
  await blk('acks', async () => {
    const n = 'آزمایشی یادداشت', id = await h.add(n); await h.plan(id, n); await h.confirm(id, n, 'book');
    const e0 = evN(id, 'fxAck');
    const r = await h.call('consultant', 'fx4Allow', { id, step: 'surg', reason: 'تأیید واقعی', sendId: uuid() }); ok(r && r.ok !== false && r.short > 0, 'a real approval with a short payment', r);
    ok(evN(id, 'fxAck') === e0 + 1, 'the real approval writes one history line', evN(id, 'fxAck'));
  });
  // ---------- (4) closing an unfinished surgery: nothing owed → nothing waived; an open balance is waived exactly as computed
  await blk('ex1', async () => {
    const n1 = 'آزمایشی بخشش', id1 = await ready(n1, 60000000);
    let r = await h.call('surgery', 'surgSave', body(id1, n1, false)); ok(r && r.ok, 'a partial session recorded', r);
    await pay(id1, 900000000); /* paid more than the plan: nothing is owed */
    const w0 = Number(sg(id1).waived) || 0;
    r = await h.call('staff', 'surgStop', { id: id1, by: 'منشی', ex1: { mode: 'waive', note: 'آزمون' } }); ok(r && r.ok, 'closing the unfinished surgery works', r);
    ok((Number(sg(id1).waived) || 0) === w0, 'nothing owed: the waived amount does not change', sg(id1).waived);
    ok(evN(id1, 'ex1Waive') === 0, 'no «waived» history line', evN(id1, 'ex1Waive'));
    // a real open balance: asked first, then waived exactly as computed by the server
    const n2 = 'آزمایشی مانده', id2 = await readyShort(n2, 1000000);
    r = await h.call('surgery', 'surgSave', body(id2, n2, false)); ok(r && r.ok, 'a partial session recorded (2)', r);
    r = await h.call('staff', 'surgStop', { id: id2, by: 'منشی' }); const m = /^EX1\|(\d+)\|/.exec((r && r.error) || '');
    ok(r && r.ok === false && m && Number(m[1]) > 0, 'with an open balance the server asks first', r);
    if (m) { const owe = Number(m[1]);
      r = await h.call('staff', 'surgStop', { id: id2, by: 'منشی', ex1: { mode: 'waive', note: 'آزمون' } }); ok(r && r.ok, 'closing with «waive»', r);
      ok((Number(sg(id2).waived) || 0) === owe, 'the waived amount is exactly the open balance', { w: sg(id2).waived, owe });
      ok(evN(id2, 'ex1Waive') === 1, 'one «waived» history line', evN(id2, 'ex1Waive')); }
  });
  // ---------- (5) surgery cost difference settlement: the rest is followed up
  await blk('settle', async () => {
    const n = 'آزمایشی تسویه', id = await ready(n, 51000000) /* the plan, no more: money above it would pay the difference */;
    h.sql(`update plans set settle='pending', surg=json_set(coalesce(surg,'{}'), '$.diff', 5000000, '$.settledDiff', 0) where id='${id}'`);
    const t0 = taskN(id, 'collect');
    const r = await h.call('consultant', 'settleDone', { id, pays: [{ kind: 'cash', amount: 1000000 }], by: 'م', note: '', sendId: uuid() });
    ok(r && r.ok, 'a partial settlement is recorded', r);
    ok(taskN(id, 'collect') === t0 + 1, 'the rest is followed up with a «collect» task', taskN(id, 'collect'));
  });
  // ---------- (6) surgery same-day session edit
  await blk('surgEdit', async () => {
    const n = 'آزمایشی ویرایش', id = await ready(n);
    const snap = () => h.sql(`select n, coalesce(edits,0) e from surg_snap where pid='${id}' order by n`);
    let r = await h.call('surgery', 'surgSave', body(id, n, false)); ok(r && r.ok && r.n === 1, 'session 1 recorded', r);
    ok(snap().length === 1 && snap()[0].e === 0, 'the session is kept for a same-day edit as usual', snap());
    r = await h.call('surgery', 'surgEdit', { ...body(id, n, false), n: 1 }); ok(r && r.ok && r.edit === 1 && r.n === 1, 'the real same-day edit works', r);
    ok(snap().length === 1 && snap()[0].e === 1, 'the edit is counted on its session', snap());
  });
  // ---------- (7) the prosthesis start rule
  await blk('pros', async () => {
    const n = 'آزمایشی پروتز', id = await h.add(n); await h.plan(id, n); await h.confirm(id, n, 'book');
    const p0 = h.sql(`select pros from plans where id='${id}'`)[0].pros;
    const r = await h.call('staff', 'prosSet', { id, stage: 'impr', by: 'م', note: '' }); ok(r && r.ok === false, 'no prosthesis before surgery', r);
    ok(h.sql(`select pros from plans where id='${id}'`)[0].pros === p0, 'the record is unchanged');
  });
  // ---------- (8) joint cheque: the two shares move together
  await blk('rcm', async () => {
    const pre = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
    const a = await pre('آزمایشی زوج الف'), b = await pre('آزمایشی زوج ب'), jid = 'jid' + uuid().replace(/-/g, '').slice(0, 14);
    /* owner 2026-12-20: the split is computed (the first file's surgery part first): leave 4,000,000 of it open so the cheque splits 4M / 6M */
    const ow = (await h.call('staff', 'rcmJoint', { op: 'bal', ids: [a, b] })).files[0].sOwe;
    await h.must('consultant', 'payAdd', { id: a, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: ow - 4000000, by: 'م', note: '' }, sendId: uuid() });
    let r = await h.call('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid, rows: [{ kind: 'chq', amount: 10000000, due: h.today(), no: '1234567890123457', bank: 'ملی', ctype: 'sayad', payee: 'مریم بیرجندی' }], by: 'م', sendId: uuid() });
    ok(r && r.ok && r.n === 2 && r.sa === 4000000 && r.sb === 6000000, 'one joint cheque = two shares (4,000,000 / 6,000,000)', r);
    const ga = h.sql(`select * from pays where plan='${a}' and kind='chq'`)[0], gb = h.sql(`select * from pays where plan='${b}' and kind='chq'`)[0];
    const st = id => h.sql(`select st from pays where id='${id}'`)[0].st;
    ok(ga && gb && ga.grp && ga.grp === gb.grp, 'the two shares carry the same group', { ga, gb });
    r = await h.call('staff', 'paySet', { pid: ga.id, st: 'bounce', note: 'برگشت' }); ok(r && r.ok !== false, 'reception bounces one share', r);
    ok(st(ga.id) === 'bounce' && st(gb.id) === 'bounce', 'the other share follows', { a: st(ga.id), b: st(gb.id) });
    r = await h.call('staff', 'paySet', { pid: gb.id, st: 'ok', note: '' }); ok(r && r.ok !== false && st(ga.id) === 'ok' && st(gb.id) === 'ok', 'cashing one share cashes both (normal flow)', { r, a: st(ga.id), b: st(gb.id) });
  });
  // ---------- (9) a plain lab employee: files only of his own order, as the file's own order says
  await blk('lab', async () => {
    const P = { R: 'recep-sec1-11', X: 'make-sec1-x11', Y: 'make-sec1-y11' };
    let D0 = await h.call('lab', 'labDefs', { op: 'get' });
    for (const d of D0.depts.filter(d => d.flags.upload)) await h.must('lab', 'labDefs', { op: 'dept', x: { id: d.id, name: d.name, active: true, sort: d.sort, flags: {} } });
    const mk = (name, pw, lab) => h.must('manager', 'userSave', { u: { name, role: 'lab', pw, lab } });
    await mk('پذیرش سک', P.R, { depts: [], recep: 1 }); await mk('ساخت ایکس', P.X, { depts: [101, 102, 103] }); await mk('ساخت ایگرگ', P.Y, { depts: [101, 102, 103] });
    D0 = await h.call('lab', 'labDefs', { op: 'get' }); const U = n => D0.staff.find(s => s.name === n).id;
    const mkO = async name => { const r = await raw(P.R, 'lab4New', { id: '', name, clinic: 'کلینیک نمونه', lid: uuid(), sendId: uuid(), order: { teeth: ['UR6'] } }); await raw(P.R, 'labStart', { lid: r.id, wt: 101, proc: '', from: '', designer: '', box: '', note: '', prio: '' }); return r.id };
    const refer = async (lid, who) => { const st = (await raw(P.R, 'labOrder', { lid })).steps; const r = await raw(P.R, 'labStep', { lid, sid: st[0].id, op: 'assign', uid: U(who) }); if (!r.ok) console.log('refer', r.error); };
    const O1 = await mkO('سفارش ایکس'), O2 = await mkO('سفارش ایگرگ'); await refer(O1, 'ساخت ایکس'); await refer(O2, 'ساخت ایگرگ');
    const put = async (pw, lid) => { const d = Buffer.from('solid sec1 ' + lid).toString('base64'); const b = await raw(pw, 'labFile', { op: 'begin', lid, name: 'a.stl', size: 20, n: 1, kind: 'design' }); if (!b.ok) return b; const c = await raw(pw, 'labFile', { op: 'chunk', fid: b.id, i: 0, d }); return Object.assign({ fid: b.id, d }, c) };
    const f1 = await put(P.X, O1); ok(f1.ok && f1.done === 1, 'the employee uploads a file to his own order', f1);
    const f2 = await put(P.R, O2); ok(f2.ok && f2.done === 1, 'lab reception uploads a file to another order', f2);
    let r = await raw(P.X, 'labFile', { op: 'get', fid: f1.fid, i: 0 }); ok(r.ok && r.d === f1.d, 'he downloads his own order\'s file', r);
    r = await raw(P.X, 'labFile', { op: 'get', lid: O1, fid: f1.fid, i: 0 }); ok(r.ok && r.d === f1.d, 'he downloads his own file with his order sent along', r);
    r = await raw(P.X, 'labFile', { op: 'get', fid: f2.fid, i: 0 }); ok(r.ok === false && r.m40 === 1, 'another order\'s file is refused', r);
    // a scan in a clinic patient file
    const n = 'آزمایشی اسکن', pid = await h.add(n); await h.plan(pid, n);
    const sb = await h.call('staff', 'labFile', { op: 'begin', pid, name: 'scan.stl', size: 20, n: 1 }); ok(sb.ok, 'reception adds a scan to the patient file', sb);
    const sd = Buffer.from('solid scan').toString('base64'); r = await h.call('staff', 'labFile', { op: 'chunk', fid: sb.id, i: 0, d: sd }); ok(r.ok && r.done === 1, 'the scan is complete', r);
    r = await h.call('staff', 'labFile', { op: 'plist', pid }); ok(r.ok && r.files.length === 1, 'reception still lists the patient-file scans', r);
    r = await raw(P.R, 'labFile', { op: 'get', fid: f1.fid, i: 0 }); ok(r.ok && r.d === f1.d, 'lab reception still downloads any order file', r);
    r = await h.call('lab', 'labFile', { op: 'get', fid: f2.fid, i: 0 }); ok(r.ok && r.d === f2.d, 'the shared lab login still downloads any order file', r);
  });
  // ---------- (10) card payments: a card reader stays a card reader, card-to-card keeps its account
  await blk('card', async () => {
    const n = 'آزمایشی کارت', id = await h.add(n); await h.plan(id, n); await h.confirm(id, n, 'book');
    const pos = h.sql("select id from fin_bank where kind='pos' and active=1 order by rowid limit 1")[0]; ok(!!pos, 'a card reader exists', pos);
    const p1 = 'x-' + uuid(); let r = await h.call('consultant', 'payAdd', { id, pid: p1, pay: { kind: 'card', pos: pos.id, acct: '', part: 's', amount: 1000000, by: 'م', note: '' }, sendId: uuid() });
    const row = h.sql("select meth, pos, amount from pays where id='" + p1 + "'")[0];
    ok(r && r.ok && row && !row.meth && row.pos === pos.id && Number(row.amount) === 1000000, 'a card-reader payment', { r, row });
    const p2 = 'x-' + uuid(); r = await h.call('consultant', 'payAdd', { id, pid: p2, pay: { kind: 'card', pos: '', acct: 'K10', part: 's', amount: 2000000, by: 'م', note: '' }, sendId: uuid() });
    const row2 = h.sql("select meth, acct, amount from pays where id='" + p2 + "'")[0];
    ok(r && r.ok && row2 && row2.meth === 'xfer' && row2.acct === 'K10' && Number(row2.amount) === 2000000, 'a card-to-card payment keeps its account', { r, row2 });
  });
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 600)); }
finally { h.stop(); }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
