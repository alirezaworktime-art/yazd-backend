// fa1 I-delete-trail (audit integrity/0): «حذف کامل پرونده» stays allowed, but every delete leaves a permanent row in m33_log (who, when, file number, initials,
// counts and sums of the payments / refunds / invoices / vouchers taken out, closed cash day / locked period) that outlives the 30-day trash and is in backup / import.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
// a copy of the bundle with a test backup key and a test import key (the real ones are never read or printed)
const BK = 'fa1i-backup-key', IK = 'fa1iimportkey';
{ let src = fs.readFileSync(process.env.WORKER, 'utf8');
  src = /const BACKUP_HASH='[0-9a-f]*';/.test(src) ? src.replace(/const BACKUP_HASH='[0-9a-f]*';/, `const BACKUP_HASH='${sha('ipk-bk|' + BK)}';`) : `const BACKUP_HASH='${sha('ipk-bk|' + BK)}';\n` + src;
  src = src.replace(/const IMPORT_KEY='[^']*';/, `const IMPORT_KEY='${IK}';`);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fa1i-')), 'worker.mjs'); fs.writeFileSync(f, src); process.env.WORKER = f; }
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
const h = await A.start(); let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const post = async body => (await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
const M = 1000000, logRows = () => h.sql('select * from m33_log order by at').map(r => Object.assign(r, { info: JSON.parse(r.info || '{}') }));
const hasLog = () => h.sql("select count(*) n from sqlite_master where name='m33_log'")[0].n === 1;
const n1 = q => h.sql(q)[0].n;
try {
  // ---- the finding: a patient with money on a closed cash day inside a locked period
  const name = 'رضا حذفی نمونه', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 5 * M, by: 'م', note: '' }, sendId: uuid() });
  const d0 = h.today(), c0 = await h.call('accountant', 'cashDay', { day: d0 });
  let r = await h.call('accountant', 'cashClose', { day: d0, counted: String(c0.expected), note: '', by: 'حسابدار' }); ok(r.ok, 'the cash day is closed', r);
  const at0 = h.sql(`select at from pays where plan='${id}'`)[0].at;
  // a paid refund, an invoice and its voucher of the same patient on that day (rows as the live tables hold them), and a cancelled payment / a void invoice that carry no money
  h.sql(`insert into refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) values ('rf1','${id}','${name}',${1 * M},'','paid','م','${at0}','${at0}','ح','cash','${at0}')`);
  h.sql(`insert into refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) values ('rf2','${id}','${name}',${3 * M},'','open','م','${at0}','','','','${at0}')`);
  h.sql(`insert into refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) values ('rf3','${id}','${name}',${9 * M},'','cancel','م','${at0}','','','','${at0}')`);
  h.sql(`insert into pays (id,plan,name,kind,part,amount,st,at,by,upd) values ('pdel','${id}','${name}','cash','s',${7 * M},'del','${at0}','م','${at0}')`);
  h.sql(`insert into fin_inv (id,no,day,plan,pname,total,net,st,at,by) values ('iv1',9001,'${d0}','${id}','${name}',${2 * M},${2 * M},'ok','${at0}','ح')`);
  h.sql(`insert into fin_inv (id,no,day,plan,pname,total,net,st,at,by) values ('iv2',9002,'${d0}','${id}','${name}',${8 * M},${8 * M},'void','${at0}','ح')`);
  h.sql(`insert into fin_doc (id,no,day,desc,src,ref,by,at,st) values ('dc1',9001,'${d0}','صورتحساب','inv','iv1','ح','${at0}','ok')`);
  h.sql(`insert into fin_line (id,doc,day,acc,dr,cr,live) values ('ln1','dc1','${d0}','1103',${2 * M},0,1)`);
  h.sql(`insert into fin_line (id,doc,day,acc,dr,cr,live) values ('ln2','dc1','${d0}','4101',0,${2 * M},1)`);
  await h.travel(3);
  r = await h.call('accountant', 'finCatSave', { t: 'set', x: { lockDay: d0 } }); ok(r.ok, 'the accounting period is locked up to that day', r);

  r = await h.call('manager', 'm1Rep', { op: 'ptInfo', id });
  ok(r.ok && r.name === name && r.info && r.info.pays === 5 * M && r.info.n.pays === 2 && r.info.n.refunds === 3, 'ptInfo answers as before (name, counts, payment sum)', r);
  ok(!hasLog() || logRows().length === 0, 'looking at a file (ptInfo) writes no delete record');
  r = await h.call('manager', 'm1Rep', { op: 'ptDel', id, by: 'مدیر تست' });
  ok(r.ok && r.trash && r.name === name && r.info.pays === 5 * M, 'the full delete is still allowed on a closed day / locked period and answers as before', r);
  ok(n1(`select count(*) n from pays where plan='${id}'`) === 0 && n1(`select count(*) n from plans where id='${id}'`) === 0 && n1(`select count(*) n from refunds where plan='${id}'`) === 0 && n1(`select count(*) n from fin_inv where plan='${id}'`) === 0 && n1("select count(*) n from fin_doc where id='dc1'") === 0 && n1("select count(*) n from fin_line where doc='dc1'") === 0, 'the file and its money rows are removed as before');
  const tidA = r.trash; let L = hasLog() ? logRows() : []; const a = L[0] || { info: {} }, I = a.info;
  ok(L.length === 1 && a.id === tidA && a.plan === id, 'the delete left one permanent row (same id as the trash row)', L);
  ok(a.by === 'مدیر تست' && a.user === '' && a.role === 'manager' && Math.abs(Date.parse(a.at) - (Date.now() + h.off() * 864e5)) < 120000, 'who (typed name, shared login, role) and when', a);
  ok(a.ini === 'ر.ح.ن.' && !JSON.stringify(a).includes('رضا') && !JSON.stringify(a).includes('حذفی'), 'only the initials of the patient, not the name', a);
  ok(I.pays && I.pays.n === 1 && I.pays.sum === 5 * M, 'payments: count and sum of the live ones (the cancelled one is not money)', I);
  ok(I.refunds && I.refunds.n === 1 && I.refunds.sum === 1 * M && I.refunds.open === 1 && I.refunds.openSum === 3 * M, 'refunds: paid count and sum, unpaid ones apart, cancelled ones not counted', I);
  ok(I.inv && I.inv.n === 1 && I.inv.sum === 2 * M && I.docs && I.docs.n === 1 && I.docs.sum === 2 * M, 'invoices and vouchers: count and sum (void invoice not counted)', I);
  ok(I.closed === 4 && I.locked === 4 && I.lockDay === d0, 'it says how many of those rows were on a closed cash day and in the locked period', I);
  r = await h.call('manager', 'm1Rep', { op: 'ptTrash' });
  ok(r.ok && r.days === 30 && r.items.length === 1 && r.items[0].name === name && r.items[0].info.pays === 5 * M, 'the 30-day trash lists the file as before', r);
  ok(Array.isArray(r.log) && r.log.length === 1 && r.log[0].id === tidA && r.log[0].ini === 'ر.ح.ن.' && r.log[0].info.pays.sum === 5 * M && r.log[0].by === 'مدیر تست' && r.log[0].user === '', 'the manager gets the permanent record with the list of deleted files', r.log);
  for (const role of ['accountant', 'staff', 'consultant']) { const x = await h.call(role, 'm1Rep', { op: 'ptTrash' }); ok(x.ok === false && !x.log, role + ' does not get the list or the record', x) }

  // ---- neighbours: a paper file with a file number and no money, deleted by a personal manager account; restore; delete again
  await h.must('manager', 'userSave', { u: { name: 'مینا مدیری', role: 'manager', pw: 'tmgrperson1' } });
  const DOC = 'د. اکبر پور', arc = { v6: 1, name: 'حسن کریمی', phone: '09131112233', nid: '4420099887', age: '40', city: 'یزد', doc: DOC, pfile: '7701', pays: [], disc: {}, settled: false, rem: '', open: false,
    lines: [{ id: 'l' + uuid().slice(0, 8), k: 'ext', day: new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10), doc: DOC, teeth: ['UR8'], n: 1, price: 800000 }] };
  r = await h.call('staff', 'fxArc', { id: '', by: 'منشی', ackFile: 1, arc }); ok(r.ok && r.id, 'a paper file is saved', r); const pid = r.id;
  const cnt = () => ({ tasks: n1(`select count(*) n from tasks where plan='${pid}'`), events: n1(`select count(*) n from events where plan='${pid}'`), appts: n1(`select count(*) n from appts where plan='${pid}'`) });
  const before = cnt();
  r = await post({ action: 'm1Rep', password: 'tmgrperson1', op: 'ptDel', id: pid, by: 'نام تایپی' }); ok(r.ok && r.trash, 'a personal manager account deletes it', r); const tidB = r.trash;
  L = logRows(); let b = L.find(x => x.id === tidB) || { info: { pays: {}, refunds: {}, inv: {}, docs: {} } };
  ok(L.length === 2 && b.user === 'مینا مدیری' && b.by === 'مینا مدیری' && b.file === '7701' && b.ini === 'ح.ک.', 'the record names the person, the file number and the initials', b);
  ok(b.info.pays.n === 0 && b.info.pays.sum === 0 && b.info.refunds.n === 0 && b.info.inv.n === 0 && b.info.docs.n === 0 && b.info.closed === 0 && b.info.locked === 0, 'a file without money: zero counts, nothing closed or locked', b.info);
  r = await h.call('manager', 'm1Rep', { op: 'ptRest', tid: tidB, by: 'مدیر تست' }); ok(r.ok && r.id === pid, 'the file is put back', r);
  ok(n1(`select count(*) n from plans where id='${pid}'`) === 1 && JSON.stringify(before) === JSON.stringify(cnt()), 'restore brings every row back as before', [before, cnt()]);
  L = logRows(); b = L.find(x => x.id === tidB);
  ok(L.length === 2 && b && b.restAt && b.restBy === 'مدیر تست', 'the record of a restored delete stays, marked as restored', b);
  r = await h.call('manager', 'm1Rep', { op: 'ptTrash' }); ok(r.items.length === 1 && r.log.length === 1 && r.log[0].id === tidA, 'the list shows only the deletes that were not put back', r.log);
  r = await h.call('manager', 'm1Rep', { op: 'ptDel', id: pid, by: 'مدیر تست' }); ok(r.ok && r.trash !== tidB, 'the restored file can be deleted again', r); const tidC = r.trash;
  L = logRows(); ok(L.length === 3 && !!L.find(x => x.id === tidB && x.restAt) && !!L.find(x => x.id === tidC && !x.restAt), 'the second delete adds a row; the earlier row of the same file is untouched', L.map(x => [x.id, x.restAt]));

  // ---- backup / import carry the record; a wipe request cannot remove it
  let j = await post({ action: 'backup', key: BK }); const B = (j.tables || {}).m33_log || [];
  ok(j.ok && B.length === 3 && B.some(x => x.id === tidA && JSON.parse(x.info).pays.sum === 5 * M), 'backup has m33_log with the rows and their sums', B);
  h.sql('delete from m33_log');
  j = await post({ action: 'import', key: IK, tables: { m33_log: B } }); ok(j && j.ok && logRows().length === 3 && logRows().find(x => x.id === tidA).info.pays.sum === 5 * M, 'import puts the rows back with their amounts', j);
  j = await post({ action: 'import', key: IK, wipe: ['m33_log'], tables: { m33_log: B.slice(0, 1) } }); ok(j && j.ok && logRows().length === 3, 'an import with «wipe» does not remove delete records', j);

  // ---- the record outlives the 30-day trash (and the 400-day audit purge has nothing to do with it)
  await h.travel(31); r = await h.call('manager', 'm1Rep', { op: 'ptTrash' });
  ok(r.items.length === 0 && n1('select count(*) n from m33_trash') === 0, 'after 30 days the trash is empty as before', r.items);
  ok(r.log.length === 2 && r.log.some(x => x.id === tidA && x.info.pays.sum === 5 * M && x.info.closed === 4) && r.log.some(x => x.id === tidC), 'the permanent record is still shown to the manager', r.log);
  r = await h.call('manager', 'm1Rep', { op: 'ptRest', tid: tidA, by: 'مدیر' }); ok(r.ok === false && /30/.test(r.error), 'restore after 30 days is refused as before', r);
  await h.travel(420); r = await h.call('manager', 'm1Rep', { op: 'ptTrash' }); ok(r.log.length === 2 && logRows().length === 3, 'after 450 days every record is still there', r.log);
  // ---- review: cheques that never became money are kept apart from received payments (the reports count only st 'ok')
  const n2 = 'چک دار نمونه', id2 = await h.add(n2); await h.plan(id2, n2); await h.confirm(id2, n2, 'book'); const now = h.sql('select at from m33_log order by at desc limit 1')[0].at;
  h.sql(`insert into pays (id,plan,name,kind,part,amount,due,no,st,at,by,upd) values ('q1','${id2}','${n2}','chq','s',${50 * M},'2027-01-01','1','bounce','${now}','م','${now}')`);
  h.sql(`insert into pays (id,plan,name,kind,part,amount,due,no,st,at,by,upd) values ('q2','${id2}','${n2}','chq','s',${30 * M},'2027-02-01','2','wait','${now}','م','${now}')`);
  h.sql(`insert into pays (id,plan,name,kind,part,amount,st,at,by,upd) values ('q3','${id2}','${n2}','cash','s',${2 * M},'ok','${now}','م','${now}')`);
  h.sql(`insert into pays (id,plan,name,kind,part,amount,st,at,by,upd) values ('q4','${id2}','${n2}','cash','s',${4 * M},null,null,null,null)`);
  h.sql(`insert into pays (id,plan,name,kind,part,amount,st,at,by,upd) values ('q5','${id2}','${n2}','cash','s',-1500000,'ok','garbage','م','')`);
  r = await h.call('manager', 'm1Rep', { op: 'ptDel', id: id2, by: 'مدیر تست' }); ok(r.ok && r.info.pays === 84.5 * M, 'the trash line of a file with cheques is as before (every live row)', r);
  let q = (logRows().find(x => x.id === r.trash) || { info: {} }).info.pays || {};
  ok(q.n === 2 && q.sum === 0.5 * M, 'received payments: only the rows the reports count as received', q);
  ok(q.wait === 1 && q.waitSum === 30 * M && q.bounce === 1 && q.bounceSum === 50 * M && q.other === 1 && q.otherSum === 4 * M, 'waiting cheque, bounced cheque and a row without a state are each counted apart; no amount is dropped', q);

  // ---- review: a delete made before m33_log existed (trash row only) gets its permanent record before the 30-day purge
  const n3 = 'قدیمی حذف نمونه', id3 = await h.add(n3); await h.plan(id3, n3); await h.confirm(id3, n3, 'book');
  await h.must('consultant', 'payAdd', { id: id3, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 9 * M, by: 'م', note: '' }, sendId: uuid() });
  r = await h.call('manager', 'm1Rep', { op: 'ptDel', id: id3, by: 'مدیر قدیم' }); const tid3 = r.trash, at3 = h.sql(`select at from m33_trash where id='${tid3}'`)[0].at;
  h.sql(`delete from m33_log where id='${tid3}'`); const nLog = logRows().length;
  r = await h.call('manager', 'm1Rep', { op: 'ptTrash' }); let o3 = r.log.find(x => x.id === tid3) || { info: { pays: {} } };
  ok(r.items.some(x => x.id === tid3) && o3.info.pays.n === 1 && o3.info.pays.sum === 9 * M && o3.info.late === 1 && o3.by === 'مدیر قدیم' && o3.at === at3 && o3.ini === 'ق.ح.ن.' && o3.user === '', 'an old trash row gets its record (same id, time, typed name, initials, sums) marked as built later', o3);
  ok(logRows().length === nLog + 1 && !JSON.stringify(logRows().find(x => x.id === tid3)).includes('قدیمی'), 'one row is added, without the patient name', logRows().length);
  r = await h.call('manager', 'm1Rep', { op: 'ptTrash' }); ok(logRows().length === nLog + 1 && n1(`select count(*) n from m33_log where id='${tid3}'`) === 1, 'rows that already have a record are not written again', logRows().length);
  h.sql(`delete from m33_log where id='${tid3}'`); await h.travel(31);
  r = await h.call('manager', 'm1Rep', { op: 'ptTrash' }); o3 = r.log.find(x => x.id === tid3);
  ok(n1(`select count(*) n from m33_trash where id='${tid3}'`) === 0 && !!o3 && o3.info.pays.sum === 9 * M, 'a purge of an old trash row writes its record first: the 9,000,000 delete keeps a trace', o3);
} catch (e) { console.log('FAIL exception ' + (e && e.stack || e)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
