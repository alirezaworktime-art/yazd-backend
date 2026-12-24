// delete-and-restore-safety.test.mjs (audit2-money M3): «حذف از صف» only for an untouched admission (#7), a full backup → wipe → import round trip keeps every table and column (#9),
// «حذف کامل پرونده» never frees an invoice / voucher / lab number and a restore renumbers a row whose number was taken (#13). Fake patients only.
// Run: WORKER=<bundle> node delete-and-restore-safety.test.mjs   (or: node scripts/run-test.mjs tests/plans/delete-and-restore-safety/delete-and-restore-safety.test.mjs)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
// a copy of the bundle with test-only backup / import keys (random per run)
const IK = 'tk' + crypto.randomBytes(8).toString('hex'), BK = 'bk' + crypto.randomBytes(8).toString('hex');
{ let src = fs.readFileSync(process.env.WORKER, 'utf8'); src = /const BACKUP_HASH='[0-9a-f]*';/.test(src) ? src.replace(/const BACKUP_HASH='[0-9a-f]*';/, `const BACKUP_HASH='${sha('ipk-bk|' + BK)}';`) : `const BACKUP_HASH='${sha('ipk-bk|' + BK)}';\n` + src;
  src = src.replace(/const IMPORT_KEY='[^']*';/, `const IMPORT_KEY='${IK}';`); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm3w-')), f = path.join(dir, 'worker.mjs'); fs.writeFileSync(f, src); process.env.WORKER = f;
  /* review: the same bundle with a 2000-byte file budget, for the one-budget backup test */
  if (!/const BACKUP_FILE_BYTES_LIMIT = 120e6;/.test(src)) throw new Error('BACKUP_FILE_BYTES_LIMIT not found'); const fs2 = path.join(dir, 'worker-small.mjs'); fs.writeFileSync(fs2, src.replace(/const BACKUP_FILE_BYTES_LIMIT = 120e6;/, 'const BACKUP_FILE_BYTES_LIMIT = 2000;')); process.env.WORKER_SMALL = fs2; }
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const W = ms => new Promise(r => setTimeout(r, ms)); const J = x => JSON.stringify(x);
const n1 = q => Number((h.sql(q)[0] || {}).n) || 0;
const MSG = 'پرونده طرح درمان دارد؛ «بیمار رفت» را بزنید';
const servers = [h];
try {
  /* ---------------- #7 queueDelete ---------------- */
  const del = id => h.call('staff', 'queueDelete', { id });
  const rows = id => ({ p: n1(`select count(*) n from plans where id='${id}'`), f: n1(`select count(*) n from files where plan='${id}'`), nt: n1(`select count(*) n from fx_note where plan='${id}'`) });
  const fileAdd = id => h.must('staff', 'fileAdd', { id, file: { kind: 'xray', name: 'opg.png', mime: 'image/png', data: 'iVBORw0KGgo=' }, by: 'منشی' });
  { const id = await h.add('پذیرش اشتباه'); const r = await del(id); ok(r.ok && rows(id).p === 0, '#7 an untouched admission (queued, nothing written) is still deleted', r); }
  const nmB = 'بیمار برگشتی', idB = await h.add(nmB); await h.plan(idB, nmB); await fileAdd(idB);
  await h.must('doctor', 'fxNote', { id: idB, op: 'add', text: 'یادداشت پزشک', author: 'دکتر', stage: 'plan', by: 'دکتر' });
  { const b = await h.call('consultant', 'fx7aBack', { id: idB, note: 'سینوس را هم اضافه کنید', by: 'مشاور' }); ok(b.ok && h.sql(`select queue from plans where id='${idB}'`)[0].queue === 'waiting', '#7 setup: consultant sent the written plan back (queue waiting)', b);
    const tot0 = h.sql(`select total from plans where id='${idB}'`)[0].total;
    const r = await del(idB), R = rows(idB); ok(!r.ok && r.error === MSG && R.p === 1 && R.f === 1 && R.nt === 1 && h.sql(`select total from plans where id='${idB}'`)[0].total === tot0, '#7 plan sent back by the consultant: refused with the message; plan, file, note kept', [r, R]); }
  const nmC = 'بیمار رفته', idC = await h.add(nmC); await h.plan(idC, nmC);
  { await h.must('staff', 'fx7aLeft', { id: idC, note: 'رفت', by: 'منشی' }); const rp = await h.call('staff', 'queueReopen', { id: idC, patient: { name: nmC, phone: '09131112233', nid: '1234567890' } });
    const r = await del(idC); ok(rp.ok && !r.ok && r.error === MSG && rows(idC).p === 1, '#7 «بیمار رفت» then «ارسال به پزشک» (unconfirmed plan): refused, plan kept', [rp, r]); }
  { const id = await h.add('فقط فایل'); await fileAdd(id); const r = await del(id); ok(!r.ok && r.error === MSG && rows(id).p === 1 && rows(id).f === 1, '#7 an admission with an uploaded file: refused, file kept', r); }
  { const id = await h.add('فقط یادداشت'); await h.must('staff', 'fxNote', { id, op: 'add', text: 'یادداشت پذیرش', author: 'منشی', stage: 'plan', by: 'منشی' }); const r = await del(id); ok(!r.ok && rows(id).p === 1 && rows(id).nt === 1, '#7 an admission with a note: refused, note kept', r); }
  { const nm = 'رفت و برگشت', id = await h.add(nm); await h.must('staff', 'fx7aLeft', { id, note: 'رفت', by: 'منشی' }); await h.must('staff', 'queueReopen', { id, patient: { name: nm, phone: '09131112244', nid: '1234567891' } });
    const r = await del(id); ok(!r.ok && r.error === MSG && rows(id).p === 1, '#7 a bare admission that went «بیمار رفت» and came back: refused (history of lost/return)', [h.state(id), r]); }
  { const q = await h.call('staff', 'queue', { ver: '', qh: '' }), it = id => (q.items || []).find(x => x.id === id) || {};
    ok(it(idB).status !== 'queued' && it(idB).back, '#7 the reception card of a returned plan carries status / back (the page hides «حذف از صف»)', it(idB)); }

  /* ---------------- #13 full delete keeps the numbers ---------------- */
  const rx0 = (await h.call('doctor', 'rxGet', {})).tpl;
  const toDis = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
    await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
    const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(REC.queueAdd[0].req.id).join(id)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
    await h.must('staff', 'rxGive', { id, ids: [rx0.items[0].id], by: 'منشی' }); await h.must('staff', 'fxFile', { op: 'set', id, file: String(2000 + Math.floor(Math.random() * 7000)), by: 'منشی' }); await h.call('staff', 'discharge', { id, by: 'منشی' }); return id };
  const ord = () => { const o = JSON.parse(JSON.stringify(REC.prosSess[0].req.order)); o.for = 'tryin'; return o };
  const mkLab = async name => { const id = await toDis(name); await h.must('surgery', 'prosMap', { id, map: { LR6: 'a', UR6: 'a' }, note: '', by: 'پزشک' }); const lid = uuid();
    await h.appt(id, name, 'impr', h.today(), '', '1' + Math.floor(Math.random() * 8) + ':' + (10 + Math.floor(Math.random() * 49))); const aid = h.appts(id).slice(-1)[0].id; await h.call('staff', 'apptRef', { aid, op: 'set', id, by: 'منشی' });
    await h.must('surgery', 'prosSess', { id, aid, work: 'impr', result: '', note: '', by: 'د. تست', sendId: uuid(), ty: 'impr', sameDay: 1, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' }, lid, due: h.today(), order: ord() });
    await h.call('lab', 'labStart', { lid, wt: '990001', proc: '', from: '', designer: '', box: '', note: '', prio: '' }); return { id, lid } };
  const sv = h.sql(`select id from fin_svc where active=1 limit 1`)[0].id, D = h.today();
  const inv = async (plan, price) => h.must('accountant', 'finInvSave', { inv: { id: '', day: D, plan, lines: [{ svc: sv, payee: 'py0', qty: 1, price }], discC: 0, discD: 0, parts: 0, pays: [], note: '' }, by: 'حسابدار' });
  const nos = plan => ({ lab: h.sql(`select no from labs where plan='${plan}'`).map(r => r.no), inv: h.sql(`select no from fin_inv where plan='${plan}'`).map(r => r.no), doc: h.sql(`select d.no from fin_doc d join fin_inv i on i.doc=d.id where i.plan='${plan}'`).map(r => r.no) });
  const dups = () => ({ lab: h.sql(`select no, count(*) n from labs group by no having n>1`), inv: h.sql(`select no, count(*) n from fin_inv group by no having n>1`), doc: h.sql(`select no, count(*) n from fin_doc group by no having n>1`), linv: h.sql(`select no, count(*) n from lab_inv group by no having n>1`) });
  const noDup = d => !d.lab.length && !d.inv.length && !d.doc.length && !d.linv.length;
  const PA = await mkLab('بیمار الف آزمایشی'); await inv(PA.id, 2000000); await inv(PA.id, 2500000); const NA = nos(PA.id);
  const maxBefore = { lab: n1('select max(no) n from labs'), inv: n1('select max(no) n from fin_inv'), doc: n1('select max(no) n from fin_doc'), linv: n1('select max(no) n from lab_inv') };
  ok(NA.lab.length === 1 && NA.inv.length >= 2 && NA.doc.length >= 2 && NA.lab[0] === maxBefore.lab && Math.max(...NA.inv) === maxBefore.inv, '#13 setup: A holds the newest lab / invoice / voucher numbers', [NA, maxBefore]);
  const dA = await h.call('manager', 'm1Rep', { op: 'ptDel', id: PA.id, by: 'مدیر' }); ok(dA.ok && n1(`select count(*) n from plans where id='${PA.id}'`) === 0, '#13 manager deletes A completely', dA);
  const PB = await mkLab('بیمار ب آزمایشی'); await inv(PB.id, 3000000); await inv(PB.id, 3500000); const NB = nos(PB.id);
  ok(NB.lab[0] > maxBefore.lab && Math.min(...NB.inv) > maxBefore.inv && Math.min(...NB.doc) > Math.max(...NA.doc), '#13 B after the delete gets new numbers above A\'s (none reused)', [NA, NB, maxBefore]);
  ok(n1(`select max(no) n from lab_inv`) >= maxBefore.linv && !dups().linv.length, '#13 lab ledger numbers are not reused either', dups().linv);
  const rA = await h.call('manager', 'm1Rep', { op: 'ptRest', tid: dA.trash, by: 'مدیر' }); const NA2 = nos(PA.id);
  ok(rA.ok && J(NA2) === J(NA) && noDup(dups()) && Array.isArray(rA.renum) && !rA.renum.length, '#13 restore A: its own numbers come back, no number twice', [rA, NA2, dups()]);
  // a file deleted before this fix (no high-water mark): another patient took its numbers; restore gives the restored rows new numbers
  const PC = await mkLab('بیمار ج آزمایشی'); await inv(PC.id, 4000000); const NC = nos(PC.id);
  const cash = plan => J(h.sql(`select (select sum(amount) from pays where plan='${plan}' and st<>'del') p, (select sum(total) from fin_inv where plan='${plan}') i, (select sum(dr) from fin_line where doc in (select doc from fin_inv where plan='${plan}')) dr`)[0]), MC = cash(PC.id);
  const dC = await h.call('manager', 'm1Rep', { op: 'ptDel', id: PC.id, by: 'مدیر' }); ok(dC.ok && n1(`select count(*) n from kv where k like 'm33no:%'`) >= 3, '#13 the delete keeps the last used numbers in kv (m33no:*)', h.sql(`select k, v from kv where k like 'm33no:%'`));
  await (async () => { const sqlite = await import('node:sqlite'); const dbf = h.sql(`select file from pragma_database_list where name='main'`)[0].file; const d = new sqlite.DatabaseSync(dbf); d.prepare(`DELETE FROM kv WHERE k LIKE 'm33no:%'`).run(); d.close(); })();
  const PD = await mkLab('بیمار د آزمایشی'); await inv(PD.id, 4500000); const ND = nos(PD.id);
  ok(ND.lab[0] === NC.lab[0] && ND.inv[0] === NC.inv[0], '#13 setup (old data, no kv mark): D took C\'s lab and invoice numbers', [NC, ND]);
  const rC = await h.call('manager', 'm1Rep', { op: 'ptRest', tid: dC.trash, by: 'مدیر' }); const NC2 = nos(PC.id);
  ok(rC.ok && noDup(dups()) && NC2.lab[0] !== NC.lab[0] && NC2.inv[0] !== NC.inv[0] && J(nos(PD.id)) === J(ND), '#13 restore C: rows whose number was taken get new numbers; D keeps its own; no number twice', [rC, NC2, dups()]);
  ok((rC.renum || []).some(x => x.t === 'labs' && String(x.old) === String(NC.lab[0]) && String(x.no) === String(NC2.lab[0])) && (rC.renum || []).some(x => x.t === 'fin_inv'), '#13 the answer lists the renumbered rows (shown to the manager)', rC.renum);
  ok(!h.sql(`select no from lab_ev where lab='${PC.lid}'`).some(r => r.no != null && String(r.no) !== String(NC2.lab[0])), '#13 the restored lab history rows carry the new lab number', h.sql(`select no from lab_ev where lab='${PC.lid}'`));
  ok(cash(PC.id) === MC, '#13 the restored money rows keep their amounts (payments, invoices, voucher lines)', [MC, cash(PC.id)]);

  /* ---------------- #7 review: invoice / recorded work / refund / prescription / online form also keep the admission; qdOk on the queue ---------------- */
  { const sqlite = await import('node:sqlite'); const dbf = h.sql(`select file from pragma_database_list where name='main'`)[0].file; const K = {};
    for (const t of ['fin_inv', 'xl_work', 'refunds', 'rxlog', 'intake']) K[t] = await h.add('پذیرش با ' + t);
    const d = new sqlite.DatabaseSync(dbf); const now = new Date().toISOString();
    d.prepare(`INSERT INTO fin_inv (id,no,day,plan,total,st) VALUES ('qi1',(SELECT COALESCE(MAX(no),0)+1 FROM fin_inv),?,?,1500000,'ok')`).run(D, K.fin_inv);
    d.prepare(`INSERT INTO xl_work (id,plan,day,svc,qty,doc,by,at,del) VALUES ('qx1',?,?,?,1,'دکتر','منشی',?,0)`).run(K.xl_work, D, sv, now);
    d.prepare(`INSERT INTO refunds (id,plan,name,amount,st,by,at) VALUES ('qr1',?,'پذیرش با refunds',700000,'open','منشی',?)`).run(K.refunds, now);
    d.prepare(`INSERT INTO rxlog (id,plan,at,by,items) VALUES ('qrx1',?,?,'منشی','[]')`).run(K.rxlog, now);
    d.prepare(`INSERT INTO intake (tok,created,st,name,plan,filledAt) VALUES ('qtk1',?,'used','پذیرش با intake',?,?)`).run(now, K.intake, now); d.close();
    const idU = await h.add('پذیرش دست‌نخورده'), idFl = await h.add('پذیرش با فایل'); await fileAdd(idFl); /* the last add / fileAdd bump the version */
    const q = await h.call('staff', 'queue', { ver: '', qh: '' }), it = id => (q.items || []).find(x => x.id === id) || {};
    ok(it(idU).qdOk === 1 && it(idFl).qdOk === 0 && Object.values(K).every(id => it(id).qdOk === 0) && it(idB).qdOk === 0, '#7 review: the queue marks qdOk (1 only on the untouched admission; 0 with a file, invoice, work, refund, prescription or online form)', Object.fromEntries(Object.entries(Object.assign({ idU, idFl, idB }, K)).map(([k, v]) => [k, it(v).qdOk])));
    const mq = await h.call('manager', 'queue', { ver: '', qh: '' }); ok((mq.items || []).find(x => x.id === idU)?.qdOk === 1, '#7 review: the manager\'s queue carries qdOk too', 0);
    for (const t of Object.keys(K)) { const r = await del(K[t]); ok(!r.ok && r.error === MSG && rows(K[t]).p === 1, `#7 review: an admission with a ${t} row is refused and kept`, r); }
    ok(n1(`select count(*) n from fin_inv where id='qi1'`) === 1 && n1(`select sum(amount) n from refunds where id='qr1'`) === 700000 && n1(`select count(*) n from intake where tok='qtk1' and plan='${K.intake}'`) === 1, '#7 review: the invoice, refund and online form stay with their admission', 0);
    const r = await del(idU); ok(r.ok && rows(idU).p === 0, '#7 review: the untouched admission is still deleted', r);
    const n0 = await h.add('یادداشت تازه'); const q1 = await h.call('staff', 'queue', { ver: '', qh: '' }); await h.must('staff', 'fxNote', { id: n0, op: 'add', text: 'یادداشت', author: 'منشی', stage: 'plan', by: 'منشی' });
    const q2 = await h.call('staff', 'queue', { ver: q1.ver, qh: q1.qh }); ok(!q2.same && (q2.items || []).find(x => x.id === n0)?.qdOk === 0, '#7 review: a note on a waiting admission refreshes the queue at once (qdOk 0)', [q1.ver, q2.ver, q2.same]); }

  /* ---------------- #9 backup → wipe → import round trip ---------------- */
  const bk0 = await h.call(null, 'backup', { key: BK }); ok(bk0.ok, '#9 backup answers with the test key', bk0.error);
  const DBF = h.sql(`select file from pragma_database_list where name='main'`)[0].file;
  const sqlite = await import('node:sqlite'); const now = new Date().toISOString();
  { const d = new sqlite.DatabaseSync(DBF);
    d.prepare(`INSERT INTO pays (id,plan,name,kind,part,amount,st,at,by,note,meth,acct,pos) VALUES ('p-x',?,'بیمار ب آزمایشی','card','s',25000000,'ok',?,'منشی','کارت‌به‌کارت','xfer','ملت','')`).run(PB.id, now);
    d.prepare(`INSERT INTO pays (id,plan,name,kind,part,amount,due,no,st,at,by,note,payee,ctype) VALUES ('p-c',?,'بیمار ب آزمایشی','chq','s',40000000,'2027-01-01','123456','wait',?,'منشی','چک','دکتر الف','sayad')`).run(PB.id, now);
    d.prepare(`INSERT INTO users (id,name,role,active,created,roles) VALUES ('u-r','کارمند ساختگی','staff',1,?,'["staff","consultant"]')`).run(now);
    d.prepare(`INSERT OR REPLACE INTO fin_share (svc,payee,mode,val,upd,by) VALUES (?,'py0','p',35,?,'مدیر')`).run(sv, now);
    d.prepare(`INSERT INTO lab_fac (id,no,acct,title,day,at,sum,disc,total,st) VALUES ('f1',1,'a1','فاکتور ساختگی',?,?,9000000,500000,8500000,'open')`).run(D, now);
    d.prepare(`UPDATE lab_inv SET fac='f1', part='p1', mat=1, matinfo='{}', dpct=12.5, kind='manual' WHERE id=(SELECT id FROM lab_inv ORDER BY no LIMIT 1)`).run();
    d.prepare(`INSERT INTO lab_pay (id,acct,day,amount,method,note,by,created,del,type,chq,chqday,fac) VALUES ('lp1','a1',?,3000000,'chq','چک لاب','مدیر',?,0,'in','777','2027-02-01','f1')`).run(D, now);
    d.prepare(`INSERT OR REPLACE INTO surg_snap (pid,n,at,day,by,name,edits,before,after) VALUES (?,1,?,?,'جراحی','بیمار ب آزمایشی',1,'{}','{}')`).run(PB.id, now, D);
    d.prepare(`INSERT OR REPLACE INTO lab_fchunk (fid,i,d) VALUES ('fc1',0,'AAAA'),('fc1',1,'BBBB')`).run();
    d.exec('CREATE TABLE IF NOT EXISTS unc_rec (plan TEXT, tooth TEXT, life TEXT, day TEXT, by TEXT, src TEXT, at TEXT, PRIMARY KEY (plan, tooth, life))'); /* td4: the uncovery-share records */
    d.prepare(`INSERT OR REPLACE INTO unc_rec (plan,tooth,life,day,by,src,at) VALUES (?,'UR6',?,?,'دکتر صادقی','unc',?)`).run(PB.id, now, D, now);
    d.prepare(`UPDATE lab_acct SET ext='{"x":1}' WHERE id=(SELECT id FROM lab_acct LIMIT 1)`).run();
    d.close(); }
  const PE = await mkLab('بیمار ه آزمایشی'); const dE = await h.call('manager', 'm1Rep', { op: 'ptDel', id: PE.id, by: 'مدیر' }); ok(dE.ok, '#9 setup: one file waits in the 30-day trash (m33_trash)', dE);
  const bk = await h.call(null, 'backup', { key: BK }); const T = bk.tables || {};
  const tablesOf = f => { const d = new sqlite.DatabaseSync(f, { readOnly: true }); try { return d.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name`).all().map(r => r.name) } finally { d.close() } };
  const T1 = tablesOf(DBF);
  ok(bk.ok && T1.every(t => Array.isArray(T[t])), '#9 the backup carries every table of the real schema', T1.filter(t => !Array.isArray(T[t])));
  ok(['fin_share', 'lab_fac', 'lab_fchunk', 'surg_snap', 'm33_trash', 'unc_rec'].every(t => (T[t] || []).length), '#9 fin_share, lab_fac, lab_fchunk, surg_snap, m33_trash, unc_rec have their rows', ['fin_share', 'lab_fac', 'lab_fchunk', 'surg_snap', 'm33_trash', 'unc_rec'].map(t => [t, (T[t] || []).length]));
  ok((T.pays || []).find(p => p.id === 'p-c')?.payee === 'دکتر الف' && (T.users || []).find(u => u.id === 'u-r')?.roles, '#9 money / role columns are in the backup rows (pays.payee, users.roles)', 0);
  // restore into a fresh server: wipe everything the import may wipe, then import
  const h2 = await A.start(); servers.push(h2); const DBF2 = h2.sql(`select file from pragma_database_list where name='main'`)[0].file;
  const imp = await (await fetch(h2.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: J({ action: 'import', key: IK, wipe: Object.keys(T), tables: T, items: T.plans }) })).json();
  ok(imp.ok, '#9 the import accepts the full backup', imp);
  const all = (f, t) => { const d = new sqlite.DatabaseSync(f, { readOnly: true }); try { return { cols: d.prepare(`SELECT name FROM pragma_table_info(?) ORDER BY cid`).all(t).map(r => r.name), rows: d.prepare(`SELECT * FROM ${t}`).all().map(r => ({ ...r })) } } finally { d.close() } };
  const PCOLS = ['id', 'name', 'nid', 'status', 'jalali', 'total', 'emailStatus', 'emailError', 'emailTo', 'emailedAt', 'fileId', 'fileName', 'edits', 'createdAt', 'updatedAt', 'data', 'queue', 'queuedAt', 'doneAt', 'consultAt', 'doneDay', 'surg', 'surgN', 'surgAt', 'settle'];
  const norm = (t, r) => { const o = {}; for (const k of Object.keys(r).sort()) { let v = r[k]; if (t === 'plans' && PCOLS.includes(k) && (v === null || v === '')) v = ['total', 'edits', 'surgN'].includes(k) ? 0 : ''; /* putRow writes '' (0 for its number columns) for an empty plans column, as before; the app reads both alike */ o[k] = typeof v === 'number' ? Number(v) : v; } return J(o); };
  const T2 = tablesOf(DBF2), diff = [];
  for (const t of T1) {
    if (!T2.includes(t)) { diff.push(t + ': no table'); continue; }
    const a = all(DBF, t), b = all(DBF2, t);
    if (J(a.cols.slice().sort()) !== J(b.cols.slice().sort())) diff.push(t + ': columns ' + J(a.cols.filter(c => !b.cols.includes(c))));
    if (t === 'kv') { const B = new Map(b.rows.map(r => [r.k, r.v])); const miss = a.rows.filter(r => !String(r.k).startsWith('sid:') && r.k !== 'ver' && r.k !== 'qver' && B.get(r.k) !== r.v).map(r => r.k); if (miss.length) diff.push('kv: ' + J(miss.slice(0, 10))); continue; }
    if (t === 'files') { /* within the file budget, all of them */ }
    const sa = a.rows.map(r => norm(t, r)).sort(), sb = b.rows.map(r => norm(t, r)).sort();
    if (J(sa) !== J(sb)) { const SB = new Set(sb), SA = new Set(sa); const ma = sa.filter(x => !SB.has(x))[0], mb = sb.filter(x => !SA.has(x))[0]; const oa = ma ? JSON.parse(ma) : {}, ob = mb ? JSON.parse(mb) : {}; diff.push(t + `: ${sa.length} vs ${sb.length} rows; differs in ` + J(Object.keys(Object.assign({}, oa, ob)).filter(k => J(oa[k]) !== J(ob[k])).map(k => [k, String(oa[k]).slice(0, 80), String(ob[k]).slice(0, 80)]))); }
  }
  ok(!diff.length, `#9 round trip: all ${T1.length} tables equal row by row and column by column (pays.acct/payee/ctype, users.roles, lab_inv.fac/part/mat/dpct/kind, lab_pay.chq/chqday/fac, fin_share, lab_fac, lab_fchunk, surg_snap, m33_trash, unc_rec)`, diff);
  const money = f => { const d = new sqlite.DatabaseSync(f, { readOnly: true }); try { return d.prepare(`SELECT (SELECT SUM(amount) FROM pays) p, (SELECT SUM(dr) FROM fin_line) dr, (SELECT SUM(cr) FROM fin_line) cr, (SELECT SUM(total) FROM fin_inv) i, (SELECT SUM(total) FROM lab_fac) lf, (SELECT SUM(amount) FROM lab_pay) lp, (SELECT SUM(total) FROM lab_inv) li`).get() } finally { d.close() } };
  ok(J(money(DBF)) === J(money(DBF2)), '#9 money totals equal after the restore', [money(DBF), money(DBF2)]);
  // an old-format backup (no new tables, no new columns) still imports
  const h3 = await A.start(); servers.push(h3); const OLD = JSON.parse(J(T)); for (const t of ['fin_share', 'lab_fac', 'lab_fchunk', 'surg_snap', 'm33_trash', 'm33_log']) delete OLD[t];
  (OLD.pays || []).forEach(p => { delete p.acct; delete p.payee; delete p.ctype; }); (OLD.users || []).forEach(u => delete u.roles); (OLD.lab_inv || []).forEach(x => { delete x.fac; delete x.part; delete x.mat; delete x.matinfo; delete x.dpct; delete x.kind; });
  const imp3 = await (await fetch(h3.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: J({ action: 'import', key: IK, wipe: Object.keys(OLD), tables: OLD, items: OLD.plans }) })).json();
  const DBF3 = h3.sql(`select file from pragma_database_list where name='main'`)[0].file;
  ok(imp3.ok && all(DBF3, 'pays').rows.length === all(DBF, 'pays').rows.length && all(DBF3, 'plans').rows.length === all(DBF, 'plans').rows.length && J(money(DBF3).p) === J(money(DBF).p), '#9 an old-format backup still imports (plans and payments complete)', imp3);
  // the lab file chunks also page with part 'fchunk'
  { const p1 = await h.call(null, 'backup', { key: BK, part: 'fchunk', max: 1 }); ok(p1.ok && (p1.tables.lab_fchunk || []).length >= 1, '#9 backup part «fchunk» pages the lab file chunks', p1); }
  /* review: files, lab chunks and the trash share ONE budget (2000 bytes in this bundle); the rest pages with part fchunk / trash; a restore never wipes lab_fchunk */
  { const W0 = process.env.WORKER; process.env.WORKER = process.env.WORKER_SMALL; const h4 = await A.start(); servers.push(h4); process.env.WORKER = W0;
    const b0 = await h4.call(null, 'backup', { key: BK }); ok(b0.ok, 'review setup: small-budget server answers the backup', b0.error);
    const DB4 = h4.sql(`select file from pragma_database_list where name='main'`)[0].file, now = new Date().toISOString(), x = n => 'Q'.repeat(n);
    { const d = new sqlite.DatabaseSync(DB4); d.prepare(`INSERT INTO files (id,plan,kind,name,mime,size,data,at,by,del) VALUES ('fl1','p1','xray','a.png','image/png',1500,?,?,'منشی',0)`).run(x(1500), now);
      for (let i = 0; i < 3; i++) d.prepare(`INSERT OR REPLACE INTO lab_fchunk (fid,i,d) VALUES ('fA',?,?)`).run(i, x(400));
      for (const id of ['t1', 't2']) d.prepare(`INSERT INTO m33_trash (id,plan,name,file,at,by,info,data) VALUES (?,?,'حذف‌شده','1',?,'مدیر','{}',?)`).run(id, 'pl-' + id, now, '"' + x(298) + '"');
      d.close(); }
    const b = await h4.call(null, 'backup', { key: BK }), T4 = b.tables || {}, big = (T4.files || []).reduce((a, r) => a + String(r.data || '').length, 0) + (T4.lab_fchunk || []).reduce((a, r) => a + String(r.d || '').length, 0) + (T4.m33_trash || []).reduce((a, r) => a + String(r.data || '').length, 0);
    ok(b.ok && big <= 2000 && (T4.files || []).length === 1 && (T4.lab_fchunk || []).length === 1 && b.fchunkNext === 'fA|0' && !(T4.m33_trash || []).length && b.trashNext === '^', 'review: the main backup stays inside one budget (files 1500 + one 400 chunk; the trash waits for its part)', { big, f: (T4.files || []).length, c: (T4.lab_fchunk || []).length, fn: b.fchunkNext, t: (T4.m33_trash || []).length, tn: b.trashNext });
    const pc = await h4.call(null, 'backup', { key: BK, part: 'fchunk', after: b.fchunkNext }), pt = await h4.call(null, 'backup', { key: BK, part: 'trash', after: b.trashNext });
    ok(pc.ok && (pc.tables.lab_fchunk || []).map(r => r.i).join() === '1,2' && !pc.next && pt.ok && (pt.tables.m33_trash || []).map(r => r.id).join() === 't1,t2' && !pt.next, 'review: part fchunk / trash give the rest from the cursors', [pc.next, pt.next, (pc.tables.lab_fchunk || []).length, (pt.tables.m33_trash || []).length]);
    const im = await (await fetch(h4.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: J({ action: 'import', key: IK, wipe: ['lab_fchunk'], tables: { lab_fchunk: T4.lab_fchunk } }) })).json();
    const nc = (() => { const d = new sqlite.DatabaseSync(DB4, { readOnly: true }); try { return d.prepare(`SELECT COUNT(*) n FROM lab_fchunk WHERE fid='fA'`).get().n } finally { d.close() } })();
    ok(im.ok && Number(nc) === 3, 'review: a restore of a partial backup with wipe lab_fchunk keeps every chunk (lab_fchunk is never wiped)', [im, nc]); }

  /* ---------------- page: «حذف از صف» only on an untouched card; restore toast lists new numbers ---------------- */
  { const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }); const PEr = [];
    const idG = await h.add('پذیرش با تصویر آزمایشی'); await fileAdd(idG); const nmF = 'پذیرش تازه آزمایشی', idF = await h.add(nmF);
    const login = async (role, vw, vh, dark) => { const c = await b.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: dark ? 'dark' : 'light' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PEr.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); if (dark) await p.evaluate(() => { document.documentElement.dataset.theme = 'dark' }); return { c, p } };
    const shot = (p, f) => p.screenshot({ path: (process.env.SHOTS || (process.env.TEMP || '/tmp')) + '/m3-' + f + '.png' });
    for (const [vw, vh] of [[1400, 900], [375, 812]]) for (const dark of [false, true]) { const tag = vw + (dark ? '-dark' : '-light');
      { const { c, p } = await login('staff', vw, vh, dark); await p.evaluate(() => { try { openRoleTile('plan') } catch (e) { } try { receptionQueueFilter = 'all'; renderQueue() } catch (e) { } }); await W(800);
        const S = await p.evaluate(([a, bb, g]) => { const card = id => [...document.querySelectorAll('#rList .item')].find(x => x.querySelector(`[data-fx7left="${id}"]`)); const ca = card(a), cb = card(bb), cg = card(g);
          return { a: !!ca, aDel: !!(ca && ca.querySelector('[data-qdel]')), b: !!cb, bDel: !!(cb && cb.querySelector('[data-qdel]')), bEdit: !!(cb && cb.querySelector('[data-qedit]')), g: !!cg, gDel: !!(cg && cg.querySelector('[data-qdel]')), gEdit: !!(cg && cg.querySelector('[data-qedit]')), over: document.documentElement.scrollWidth - innerWidth }; }, [idF, idB, idG]);
        ok(S.a && S.aDel && S.b && !S.bDel && S.bEdit && S.g && !S.gDel && S.gEdit && S.over <= 1, `#7 page ${tag}: «حذف از صف» on the untouched admission only (returned plan, admission with an image: «ویرایش» + «بیمار رفت»), no overflow`, S);
        for (const [k, id] of [['b', idB], ['f', idF]]) { const el = await p.$(`#rList .item:has([data-fx7left="${id}"])`); if (el) await el.screenshot({ path: (process.env.SHOTS || (process.env.TEMP || '/tmp')) + '/m3-card-' + k + '-' + tag + '.png' }); } await c.close(); }
      { const { c, p } = await login('manager', vw, vh, dark);
        const t = await p.evaluate(async () => { deletedPatients = [{ id: 'tX', name: 'بیمار آزمایشی', info: {} }]; askDialog = async () => true; const api0 = api; api = async (a, b, o) => (a === 'm1Rep' && b && b.op === 'ptRest') ? { ok: true, id: 'x', name: 'بیمار آزمایشی', skipped: [], renum: [{ t: 'fin_inv', old: 12, no: 15 }, { t: 'labs', old: 1003, no: 1007 }] } : api0(a, b, o);
          try { await restoreDeletedPatient('tX'); } catch (e) { } const el = document.getElementById('toast'); return { txt: el ? el.textContent : '', shown: el ? !el.hidden : false }; });
        await W(200); ok(/صورتحساب ۱۲ شد ۱۵/.test(t.txt) && /کار لابراتوار ۱۰۰۳ شد ۱۰۰۷/.test(t.txt), `#13 page ${tag}: the restore message names the renumbered rows`, t);
        const box = await p.evaluate(() => { const el = document.getElementById('toast'); if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, w: innerWidth }; });
        ok(box && box.l >= -1 && box.r <= box.w + 1, `#13 page ${tag}: the message fits the screen`, box); await shot(p, 'toast-' + tag); await c.close(); } }
    ok(!PEr.length, 'no page errors', PEr); await b.close(); }
} catch (e) { console.log('FAIL exception', e && e.stack); bad++; }
finally { servers.forEach(s => s.stop()); }
console.log(bad ? `FAILED ${bad}` : 'ALL OK'); process.exit(bad ? 1 : 0);
