// recorder-every-section.test.mjs (server): the recorder in every section — surgery sessions, prosthesis sessions and log, lab orders and their log, the lab
// workbench, inventory, expenses, bills, notes, files, discharge, settings; the performer fields (surgeon, prosthesis doctor, assistant)
// and every amount are exactly what the same flow gives with the shared passwords; a page cannot put a recorder into a session.
// Run: WORKER=<bundle> node recorder-every-section.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const W = v => { try { return typeof v === 'string' ? JSON.parse(v || 'null') : v } catch (e) { return null } };
const h = await start();
const PWS = { staff: 'who1b-staff-pw-1', consultant: 'who1b-cons-pw-12', surgery: 'who1b-surg-pw-12', doctor: 'who1b-doc-pw-123', lab: 'who1b-lab-pw-123', inventory: 'who1b-inv-pw-123', manager: 'who1b-mgr-pw-123', accountant: 'who1b-acc-pw-123' };
const NAME = { staff: 'منشی شخصی', consultant: 'مشاور شخصی', surgery: 'دستیار جراحی شخصی', doctor: 'پزشک طرح شخصی', lab: 'کارمند لاب شخصی', inventory: 'انباردار شخصی', manager: 'مدیر شخصی', accountant: 'حسابدار شخصی' };
const call = (who, action, body = {}) => who.startsWith('@') ? h.call(null, action, Object.assign({}, body, { password: PWS[who.slice(1)] })) : h.call(who, action, body);
const must = async (who, action, body) => { const r = await call(who, action, body); if (!r || r.ok === false) throw new Error(who + ' ' + action + ' → ' + J(r, 300)); return r };
const rx0 = (await h.call('doctor', 'rxGet', {})).tpl;
for (const r of Object.keys(PWS)) { const x = await h.call('manager', 'userSave', { u: { name: NAME[r], role: r, pw: PWS[r], lab: r === 'lab' ? { depts: [101, 102, 103, 104], sup: 1, recep: 1, designer: 1 } : undefined } }); if (!x.ok) console.log('user', r, J(x)); }
const UID = Object.fromEntries(h.sql('select id, role from users').map(u => [u.role, u.id]));
const P = (id, c = 'pros') => JSON.parse(h.sql(`select ${c} from plans where id='${id}'`)[0][c] || '{}');
const ord = (f = 'tryin') => { const o = JSON.parse(JSON.stringify(REC.prosSess[0].req.order)); o.for = f; return o };
// the same patient journey, once with shared passwords (S) and once with personal ones (U)
async function journey(name, as) {
  const s = r => as === 'U' ? '@' + r : r;
  const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await must(s('consultant'), 'payAdd', { id, pid: 'w-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() });
  await must(s('staff'), 'toSurgery', { id, by: 'منشی' });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(REC.queueAdd[0].req.id).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  if (as === 'U') q.session.wrec = { n: 'جعلی', u: 'x', k: 'u' };
  await must(s('surgery'), 'surgSave', q);
  await must(s('staff'), 'rxGive', { id, ids: [rx0.items[0].id], by: 'منشی' }); await must(s('staff'), 'fxFile', { op: 'set', id, file: String(2000 + Math.floor(Math.random() * 7000)), by: 'منشی' });
  await call(s('staff'), 'discharge', { id, by: 'منشی' });
  await must(s('surgery'), 'prosMap', { id, map: { LR6: 'a', UR6: 'a' }, note: '', by: 'پزشک' });
  await h.travel(1);
  await h.appt(id, name, 'impr', h.today(), '', '11:' + (10 + Math.floor(Math.random() * 49))); const aid = h.appts(id).slice(-1)[0].id;
  await must(s('staff'), 'apptRef', { aid, op: 'set', id, by: 'منشی' });
  const lid = uuid();
  await must(s('surgery'), 'prosSess', { id, aid, work: 'impr', result: '', note: '', by: 'د. تست', ty: 'impr', imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' }, lid, due: h.today(), order: ord(), sendId: uuid() });
  await must(s('lab'), 'labStart', { lid, wt: 101, proc: '', from: '', designer: '', box: '', note: '', prio: '' });
  for (const st of h.sql(`select id from lab_step where lab='${lid}' order by idx`)) await call(s('lab'), 'labStep', { lid, sid: st.id, op: 'quick', text: '' });
  await must(s('lab'), 'labSet', { lid, st: 'ready', note: '', by: 'لابراتوار' });
  await must(s('staff'), 'fxNote', { op: 'add', id, stage: 'plan', kind: 'text', text: 'توضیح ' + as, by: 'هر کس', author: 'هر کس' });
  await must(s('staff'), 'fileAdd', { id, file: { kind: 'img', name: 'x.png', mime: 'image/png', data: 'iVBORw0KGgo=' }, sendId: uuid(), by: 'م' });
  return { id, lid };
}
const money = id => ({ total: Number(h.sql(`select total from plans where id='${id}'`)[0].total), pays: h.sql(`select kind, part, amount, st from pays where plan='${id}' order by amount`).map(x => [x.kind, x.part, Number(x.amount), x.st]),
  actual: P(id, 'surg').actual, sess: (P(id, 'surg').sessions || []).map(x => [x.by, x.asst, x.sa, x.sa2, x.st]), pdoc: (P(id).sess || []).map(x => x.by), plog: (P(id).log || []).map(x => [x.k, x.by]) });
try {
  const S = await journey('مسیر رمز مشترک', 'S'), U = await journey('مسیر رمز شخصی', 'U');
  // ---------- surgery
  const sgS = P(S.id, 'surg').sessions || [], sgU = P(U.id, 'surg').sessions || [];
  ok(sgU.length === 1 && W(sgU[0].wrec) && sgU[0].wrec.u === UID.surgery && sgU[0].wrec.n === NAME.surgery, 'surgery: the session is stamped with the personal account (the faked wrec in the page body is replaced)', sgU[0] && sgU[0].wrec);
  ok(sgS.length === 1 && sgS[0].wrec && sgS[0].wrec.k === 'r' && sgS[0].wrec.n === 'پزشک', 'surgery: with the shared password → «پزشک» (shared)', sgS[0] && sgS[0].wrec);
  ok(sgU[0].by === sgS[0].by && sgU[0].by === REC.surgSave[0].req.session.by, 'surgery: the surgeon (performer) is exactly what was chosen, not the recorder', [sgU[0].by, sgS[0].by]);
  // ---------- money: identical in both journeys
  const mS = money(S.id), mU = money(U.id);
  ok(mS.total === mU.total && J(mS.pays) === J(mU.pays) && mS.actual === mU.actual, 'money: plan total, payments and surgery-day amount identical (shared vs personal)', [mS, mU]);
  ok(J(mS.sess) === J(mU.sess), 'performers of the surgery session identical', [mS.sess, mU.sess]);
  // ---------- prosthesis
  const prU = P(U.id), prS = P(S.id);
  ok((prU.sess || []).length && prU.sess.every(x => x.wrec && x.wrec.u === UID.surgery), 'prosthesis session: recorder = personal account', prU.sess);
  ok((prU.log || []).length && prU.log.every(x => x.wrec && (x.wrec.u || x.wrec.k === 'r')), 'prosthesis log: every new step has a recorder', prU.log.map(x => [x.k, x.wrec && x.wrec.n]));
  ok(prU.log.some(x => x.wrec && x.wrec.u === UID.lab), 'prosthesis log: the step «ready from the lab» is recorded by the lab person', prU.log.map(x => [x.k, x.wrec && x.wrec.n]));
  ok((prS.log || []).every(x => x.wrec && x.wrec.k === 'r'), 'prosthesis log with shared passwords: role labels', prS.log.map(x => x.wrec));
  // ---------- lab
  const lgU = JSON.parse(h.sql(`select log from labs where id='${U.lid}'`)[0].log), lgS = JSON.parse(h.sql(`select log from labs where id='${S.lid}'`)[0].log);
  ok(lgU.length >= 2 && lgU[0].wrec.u === UID.surgery && lgU.slice(-1)[0].wrec.u === UID.lab, 'lab order log: ordered by the surgery account, sent by the lab account', lgU.map(x => [x.st, x.wrec && x.wrec.n]));
  ok(lgS.every(x => x.wrec && x.wrec.k === 'r'), 'lab order log with shared passwords: role labels', lgS.map(x => x.wrec));
  ok(W(h.sql(`select wrec from labs where id='${U.lid}'`)[0].wrec).u === UID.surgery, 'lab order row: recorder = surgery account');
  ok(h.sql(`select done_by from lab_step where lab='${U.lid}'`).every(x => x.done_by === UID.lab), 'lab steps: done_by is the lab account (as before)');
  ok(h.sql(`select count(*) n from audit where target='${U.lid}' and json_extract(wrec,'$.u')='${UID.lab}'`)[0].n >= 2, 'lab actions in the change log carry the lab account');
  // ---------- appointments, tasks, notes, files, discharge
  ok(h.sql(`select wrec from appts where plan='${U.id}'`).length && h.sql(`select wrec from appts where plan='${U.id}'`).every(x => W(x.wrec)), 'appointments: every row has a recorder');
  const nt = h.sql(`select by, author, wrec from fx_note where plan='${U.id}'`)[0];
  ok(nt && W(nt.wrec).u === UID.staff && nt.author === NAME.staff, 'note: recorder = staff account; nt3: the writer is the account name (not the typed one)', nt);
  { const L = await must('@staff', 'fxNote', { op: 'list', id: U.id }); const n0 = (L.notes || [])[0];
    ok(n0 && W(n0.wrec).u === UID.staff && n0.author === NAME.staff, 'notes list (fxNote list) carries the recorder for the page', n0); }
  const fl = h.sql(`select wrec from files where plan='${U.id}'`)[0]; ok(fl && W(fl.wrec).u === UID.staff, 'file: recorder = staff account', fl);
  const dis = h.sql(`select wrec from audit where action='discharge' and target='${U.id}'`)[0]; ok(dis && W(dis.wrec).u === UID.staff, 'discharge: in the change log with the staff account', dis);
  const evs = h.sql(`select kind, wrec from events where plan='${U.id}'`); ok(evs.length >= 8 && evs.every(e => W(e.wrec)) && evs.filter(e => W(e.wrec).k === 'u').length >= 8, 'patient history: every event carries a recorder; the personal steps carry the account', evs.filter(e => !W(e.wrec)));
  // ---------- inventory, expenses, bills, settings
  const it = h.sql(`select id, qty from inv_items limit 1`)[0];
  if (it) { const r = await must('@inventory', 'invMove', { type: 'adj', item: it.id, n: 1, by: 'جعلی', note: 't' }); const mv = h.sql(`select by, wrec from inv_moves order by rowid desc limit 1`)[0];
    ok(r.ok && W(mv.wrec).u === UID.inventory && mv.by === NAME.inventory, 'inventory move: recorder = account', mv); }
  else { const r = await must('@inventory', 'invMove', { type: 'adj', spec: { kind: 'fix', b: 'ir', sys: 'x', d: '4', l: '10' }, n: 3, by: 'انبار', note: 't' }); const mv = h.sql(`select by, wrec from inv_moves order by rowid desc limit 1`)[0];
    ok(r.ok && mv && W(mv.wrec).u === UID.inventory, 'inventory move: recorder = account', [r, mv]); }
  await must('@accountant', 'expAdd', { sendId: uuid(), e: { day: h.today(), cat: 'supply', amount: 1000000, pay: 'cash', note: 'خرید' } });
  const ex = h.sql(`select amount, wrec from exp order by rowid desc limit 1`)[0]; ok(Number(ex.amount) === 1000000 && W(ex.wrec).u === UID.accountant, 'expense: amount as typed, recorder = accountant account', ex);
  await must('consultant', 'expAdd', { sendId: uuid(), e: { day: h.today(), cat: 'supply', amount: 2000000, pay: 'cash', note: 'خرید' }, by: 'خودکار' });
  const ex2 = h.sql(`select amount, by, wrec from exp order by rowid desc limit 1`)[0]; ok(Number(ex2.amount) === 2000000 && ex2.by !== 'خودکار' && W(ex2.wrec).k === 'r', 'expense from a shared password: «خودکار» refused as a name', ex2);
  const nAuto = h.sql(`select count(*) n from fin_inv where by='خودکار'`)[0].n, sv = (await h.call('accountant', 'finCatalog', {})).svc || [];
  const iv = await call('@accountant', 'finInvSave', { inv: { id: '', day: h.today(), plan: U.id, lines: sv.length ? [{ svc: sv[0].id, payee: '', qty: 1, price: '1000000' }] : [], discC: 0, discD: 0, parts: 0, pays: [], note: '' }, by: 'خودکار' });
  const iv2 = await call('consultant', 'finInvSave', { inv: { id: '', day: h.today(), plan: U.id, lines: sv.length ? [{ svc: sv[0].id, payee: '', qty: 1, price: '1000000' }] : [], discC: 0, discD: 0, parts: 0, pays: [], note: '' }, by: 'خودکار' });
  ok(h.sql(`select count(*) n from fin_inv where by='خودکار'`)[0].n === nAuto, 'a bill: «خودکار» can never come from the page (no new automatic bill)', [iv, iv2]);
  await must('@manager', 'settings', { settings: Object.assign({}, (await h.call('manager', 'ping')).settings) });
  const st = h.sql(`select user, wrec from audit where action='settings' order by n desc limit 1`)[0]; ok(st && W(st.wrec).u === UID.manager && st.user === NAME.manager, 'settings: change log with the manager account', st);
  // ---------- an edit by another person: the recorder stays, «we» says who changed it
  const r2 = await call('@manager', 'surgEdit', { id: U.id, n: 1, session: Object.assign({}, sgU[0], { note: 'اصلاح توسط مدیر', wrec: { n: 'جعلی', k: 'u', u: 'x' } }), sendId: uuid() });
  const sg2 = (P(U.id, 'surg').sessions || [])[0];
  if (r2 && r2.ok) ok(sg2.wrec.u === UID.surgery && sg2.we && sg2.we.u === UID.manager, 'edit of a session: wrec kept (not the faked one), we = manager', sg2);
  else ok(sg2.wrec.u === UID.surgery, 'edit refused for this role; the recorder is unchanged', [r2, sg2.wrec]);
  // ---------- discharge object, get (tasks/files), change log list
  const dU = P(U.id, 'surg').dis; if (dU) ok(dU.wrec && dU.wrec.u === UID.staff, 'discharge in the file: recorder = staff account', dU);
  const g = await h.call('manager', 'get', { id: U.id });
  ok((g.files || []).length && g.files.every(f => W(f.wrec) && W(f.wrec).u === UID.staff), 'get: files carry the recorder', (g.files || []).map(f => f.wrec));
  ok((g.tasks || []).length && g.tasks.every(t => W(t.wrec)) && g.tasks.some(t => 'wupd' in t), 'get: tasks carry wrec (and wupd)', (g.tasks || []).slice(0, 2));
  const al = await h.call('manager', 'auditList', {}); const rows = al.items || [];
  ok(rows.length && rows.every(r => typeof r.who === 'string' && r.who) && rows.some(r => r.wk === 'u') && rows.some(r => r.wk === 'r'), 'change log: every row has «who» and wk (personal and shared)', rows.slice(0, 3).map(r => [r.who, r.wk, r.user]));
  // ---------- a log trimmed from the front (80 rows kept): the old rows keep their own recorder, the new row gets this request's
  { const L80 = Array.from({ length: 80 }, (_, i) => ({ st: 'x', at: `2026-01-01T00:00:${String(i % 60).padStart(2, '0')}.${String(i).padStart(3, '0')}Z`, by: '', note: 'r' + i, lab: 0, wrec: { n: 'old' + i, u: 'o' + i, r: 'lab', k: 'u' } }));
    h.sql(`update labs set st='making', log='${JSON.stringify(L80).replace(/'/g, "''")}' where id='${U.lid}'`);
    const rT = await call('@lab', 'labSet', { lid: U.lid, st: 'ready', note: 'تازه' }), who = UID.lab;
    const lg = JSON.parse(h.sql(`select log from labs where id='${U.lid}'`)[0].log);
    ok(rT && rT.ok && lg.length === 80 && lg[0].wrec.n === 'old1' && lg[78].wrec.n === 'old79' && lg.slice(0, 79).every(x => !x.we) && lg[79].wrec.u === who,
      'trimmed log: every old row keeps its own recorder (not its neighbour\'s), the new row is the current account', [rT, lg[0].wrec, lg[78].wrec, lg[79]]); }
  // ---------- the database loses the columns under a running server (restore / rebuilt table): the write still goes through, exactly
  h.sql('alter table pays drop column wupd'); h.sql('alter table pays drop column wrec');
  const n0 = h.sql(`select count(*) n, coalesce(sum(amount),0) s from pays where plan='${U.id}'`)[0];
  const rL = await call('@consultant', 'payAdd', { id: U.id, pid: 'w-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 1234000, by: 'م', note: '' }, sendId: uuid() });
  const n1 = h.sql(`select count(*) n, coalesce(sum(amount),0) s from pays where plan='${U.id}'`)[0];
  ok(rL && rL.ok && n1.n === n0.n + 1 && Number(n1.s) === Number(n0.s) + 1234000, 'columns gone under the server: the payment is still written once, amount exact', [rL, n0, n1]);
  await call('@consultant', 'payAdd', { id: U.id, pid: 'w-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 1000, by: 'م', note: '' }, sendId: uuid() });
  const lw = h.sql(`select wrec from pays where plan='${U.id}' and amount=1000`)[0];
  ok(lw && W(lw.wrec) && W(lw.wrec).u === UID.consultant, 'the next request adds the columns again and records the recorder', lw);
} catch (e) { console.log('FAIL exception ' + (e && e.stack || e)); bad++ }
finally { h.stop() }
console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
