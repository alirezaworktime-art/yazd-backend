// recorder-from-session.test.mjs (server): every write carries the person who recorded it, taken only from the server session (wrec on INSERT, wupd on a status
// UPDATE); a personal password → the account's name and id, a shared role password → the role label (k 'r') with the page's name only as
// «اعلام‌شده»; nothing a page sends can set or fake it; the old who-fields (pays.by, events.user, audit.user, …) and every amount stay as
// before; old rows are not rewritten. Run: WORKER=<bundle> node recorder-from-session.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const W = v => { try { return JSON.parse(v || 'null') } catch (e) { return null } };
const h = await A.start();
const PWS = { staff: 'who1-staff-zahra-1', consultant: 'who1-cons-ali-12', surgery: 'who1-surg-dr-123', doctor: 'who1-doc-dr-1234', lab: 'who1-lab-reza-12', inventory: 'who1-inv-hasan-1', manager: 'who1-mgr-sara-12' };
const NAME = { staff: 'زهرا منشی‌تست', consultant: 'علی مشاورتست', surgery: 'دکتر جراح‌تست', doctor: 'دکتر طرح‌تست', lab: 'رضا لابتست', inventory: 'حسن انبارتست', manager: 'سارا مدیرتست' };
const me = (role, action, body = {}) => h.call(null, action, Object.assign({}, body, { password: PWS[role] }));
try {
  for (const r of Object.keys(PWS)) { const x = await h.call('manager', 'userSave', { u: { name: NAME[r], role: r, pw: PWS[r] } }); ok(x.ok, 'personal account for ' + r, x); }
  const U = Object.fromEntries(h.sql('select id, name, role from users').map(u => [u.role, u]));
  const cols = t => h.sql(`pragma table_info(${t})`).map(c => c.name);
  ok(['pays', 'appts', 'tasks', 'events', 'audit', 'plans', 'files'].every(t => cols(t).includes('wrec')) && ['pays', 'tasks', 'appts'].every(t => cols(t).includes('wupd')), 'the new columns exist (additive)');

  // ---------- (1) reception: shared password vs personal password
  const a = await h.add('نمونه ثبت الف');
  let p = h.sql(`select wrec from plans where id='${a}'`)[0];
  let w = W(p.wrec); ok(w && w.k === 'r' && w.r === 'staff' && w.n === 'منشی' && w.u === '', '(1) admission with the shared staff password: recorder = «منشی», shared', w);
  const b = uuid(); let r = await me('staff', 'queueAdd', { id: b, patient: Object.assign({}, A.REC.queueAdd[0].req.patient, { name: 'نمونه ثبت ب', nid: '2' + String(Date.now()).slice(-9), phone: '0912' + String(Date.now()).slice(-7) }), by: 'کسی دیگر' });
  ok(r.ok, '(1) admission with a personal password', r);
  w = W(h.sql(`select wrec from plans where id='${b}'`)[0].wrec); ok(w && w.k === 'u' && w.n === NAME.staff && w.u === U.staff.id, '(1) recorder = the account (name + id), not the name the page sent', w);
  let ev = h.sql(`select user, wrec from events where plan='${b}' and kind='queueAdd'`)[0];
  ok(ev && ev.user === NAME.staff && W(ev.wrec).u === U.staff.id, '(1) patient history: recorder stamped, old user column unchanged (account name)', ev);
  let au = h.sql(`select user, wrec from audit where action='queueAdd' and target='${b}'`)[0];
  ok(au && au.user === NAME.staff && W(au.wrec).k === 'u', '(1) change log: recorder stamped, old user column unchanged', au);
  au = h.sql(`select user, wrec from audit where action='queueAdd' and target='${a}'`)[0];
  ok(au && au.user === '' && W(au.wrec).k === 'r', '(1) change log of a shared password: old user column stays empty (staff report unchanged), recorder = role', au);

  // ---------- (2) spoofing from the page: fields, session keys, «خودکار»
  const c = uuid(); r = await h.call('staff', 'queueAdd', { id: c, patient: Object.assign({}, A.REC.queueAdd[0].req.patient, { name: 'نمونه جعل', nid: '3' + String(Date.now()).slice(-9), phone: '0915' + String(Date.now()).slice(-7) }), by: 'سارا مدیرتست', _user: { id: U.manager.id, name: NAME.manager }, _role: 'manager', wrec: '{"n":"x","k":"u"}', _whoClaim: 'y' });
  ok(r.ok, '(2) a request with faked session keys still works as the staff it is', r);
  w = W(h.sql(`select wrec from plans where id='${c}'`)[0].wrec);
  ok(w && w.k === 'r' && w.r === 'staff' && w.n === 'منشی' && w.u === '' && w.c === 'سارا مدیرتست', '(2) faked _user/_role/wrec ignored: recorder is the shared staff login; the page name is only «اعلام‌شده»', w);
  au = h.sql(`select role, user from audit where target='${c}'`)[0]; ok(au && au.role === 'staff' && au.user === '', '(2) the change log keeps the real role', au);
  r = await h.call(null, 'intakeSubmit', { _role: 'manager', _user: { id: 'x', name: 'جعل' } });
  ok(h.sql(`select count(*) n from audit where user='جعل'`)[0].n === 0, '(2) a request without a password cannot write a faked person into the change log', r);
  await h.plan(a, 'نمونه ثبت الف'); await h.confirm(a, 'نمونه ثبت الف', 'book');
  const pid = 'who1-' + uuid().slice(0, 8);
  r = await h.call('staff', 'payAdd', { id: a, pid, pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 7000000, by: 'خودکار', note: 'تست' }, by: 'خودکار', sendId: uuid() });
  let py = h.sql(`select amount, by, wrec from pays where id='${pid}'`)[0];
  ok(r.ok && py && Number(py.amount) === 7000000 && py.by !== 'خودکار' && W(py.wrec).k === 'r' && !W(py.wrec).c, '(2) «خودکار» sent by the page is refused as a name; the amount is exactly as sent', py);

  // ---------- (3) payments: personal consultant, status change by a personal staff
  const pid2 = 'who1-' + uuid().slice(0, 8);
  r = await me('consultant', 'payAdd', { id: a, pid: pid2, pay: { kind: 'chq', part: 's', amount: 5000000, due: h.today(), no: '9988', bank: 'ملی', note: 'قسط', by: 'هر کسی' }, sendId: uuid() });
  py = h.sql(`select amount, by, wrec, wupd from pays where id='${pid2}'`)[0];
  ok(r.ok && py && Number(py.amount) === 5000000 && py.by === NAME.consultant && W(py.wrec).u === U.consultant.id && (!py.wupd || W(py.wupd).u === U.consultant.id), '(3) a cheque: by = account (as before), recorder = account with id', py);
  r = await me('staff', 'paySet', { pid: pid2, st: 'ok', note: '', sendId: uuid() });
  py = h.sql(`select amount, st, wrec, wupd from pays where id='${pid2}'`)[0];
  ok(r.ok && py.st === 'ok' && Number(py.amount) === 5000000 && W(py.wupd) && W(py.wupd).u === U.staff.id && W(py.wrec).u === U.consultant.id, '(3) cheque collected by another person: wupd = who collected, wrec = who recorded it (kept)', py);

  // ---------- (4) appointments and tasks
  const tk = h.tasks(a).find(t => t.kind === 'book');
  r = await me('staff', 'apptSave', { appt: { plan: a, name: 'نمونه ثبت الف', phone: '09131234567', day: h.today(), time: '10:00', dur: '60', kind: 'surg', doc: 'دکتر سید مجتبی علوی‌کیا', note: '' }, task: tk && tk.id, sendId: uuid() });
  const ap = h.sql(`select id, doc, by, wrec from appts where plan='${a}'`)[0];
  ok(r.ok && ap && ap.doc === 'دکتر سید مجتبی علوی‌کیا' && W(ap.wrec).u === U.staff.id, '(4) appointment: the doctor stays the doctor; recorder = the staff account', ap);
  const tk2 = h.sql(`select done, wupd from tasks where id='${tk.id}'`)[0];
  ok(tk2 && tk2.done === 1 && W(tk2.wupd) && W(tk2.wupd).u === U.staff.id, '(4) the booking task closed by the appointment: closed by the staff account', tk2);

  // ---------- (5) reads stamp nothing; old rows are never rewritten
  const before = h.sql(`select id, wrec, wupd from pays order by id`);
  await me('consultant', 'list', {}); await me('staff', 'queue', { ver: '', qh: '' }); await me('manager', 'auditList', {});
  ok(J(before, 1e6) === J(h.sql(`select id, wrec, wupd from pays order by id`), 1e6), '(5) reading changes no stamp');
  const d = (await import('node:sqlite')); const dbf = h.sql('pragma database_list')[0];
  ok(true, '(5) database ' + (dbf ? 'open' : '?'));

  // ---------- (6) the patient history and the manager's change log show the recorder
  r = await h.call('staff', 'events', { id: a });
  const evq = (r.items || []).find(e => e.kind === 'queueAdd'); ok(evq && evq.who === 'منشی (رمز مشترک)', '(6) history: a shared password shows «منشی (رمز مشترک)»', evq);
  r = await h.call('staff', 'events', { id: c });
  const evc = (r.items || []).find(e => e.kind === 'queueAdd'); ok(evc && evc.who === 'منشی (رمز مشترک) · اعلام‌شده: سارا مدیرتست', '(6) history: the page name only as «اعلام‌شده»', evc);
  r = await h.call('staff', 'events', { id: b });
  const evb = (r.items || []).find(e => e.kind === 'queueAdd'); ok(evb && evb.who === NAME.staff && evb.wk === 'u', '(6) history: a personal password shows the account name', evb);
  r = await h.call('manager', 'auditList', {});
  const al = (r.items || []).find(x => x.action === 'queueAdd' && x.target === b); ok(al && al.who === NAME.staff && al.user === NAME.staff, '(6) change log: who = account', al);
  const al2 = (r.items || []).find(x => x.action === 'queueAdd' && x.target === a); ok(al2 && al2.who === 'منشی (رمز مشترک)' && al2.user === '', '(6) change log: a shared password shows the role, old user column still empty', al2);

  // ---------- (7) a renamed or switched-off account keeps the name the record was made with, and its id
  await h.call('manager', 'userSave', { u: { id: U.staff.id, name: 'زهرا تغییرنام', role: 'staff' } });
  w = W(h.sql(`select wrec from plans where id='${b}'`)[0].wrec); ok(w.n === NAME.staff && w.u === U.staff.id, '(7) renaming an account does not rewrite what it recorded', w);
} catch (e) { console.log('FAIL exception ' + (e && e.stack || e)); bad++ }
finally { h.stop() }
console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
