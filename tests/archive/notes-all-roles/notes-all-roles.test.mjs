// notes-all-roles.test.mjs (API): notes for every role — all 8 roles write and read; the writer of a personal account comes from the login (not from the page);
// the cartable is stored; the lab gets only lab notes, a plain lab employee only for his own orders; counts and the storekeeper's search;
// money untouched. Fake data only. Run: WORKER=<bundle> node notes-all-roles.test.mjs
import * as A from '../../harness/audit/A.mjs';
const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ };
const raw = async (pw, action, body = {}) => (await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: pw, ...body }) })).json();
const ROLES = ['staff', 'doctor', 'consultant', 'surgery', 'accountant', 'manager', 'inventory', 'lab'];
const add = (who, id, text, extra = {}) => (typeof who === 'string' && A.PW[who] ? h.call(who, 'fxNote', { op: 'add', id, text, kind: 'text', stage: 'other', author: 'نام تایپی', to: [], by: 'x', sendId: A.uuid(), ...extra }) : raw(who.pw, 'fxNote', { op: 'add', id, text, kind: 'text', stage: 'other', author: 'نام جعلی از صفحه', to: [], by: 'جعلی', sendId: A.uuid(), ...extra }));
const list = async (who, id) => (typeof who === 'string' ? await h.call(who, 'fxNote', { op: 'list', id }) : await raw(who.pw, 'fxNote', { op: 'list', id }));
try {
  const P1 = await h.add('بیمار توضیح یک'); await h.plan(P1, 'بیمار توضیح یک');
  const P2 = await h.add('بیمار توضیح دو');
  await h.must('consultant', 'payAdd', { id: P1, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 12000000, by: 'م', note: '' }, sendId: A.uuid() });
  const money0 = JSON.stringify(h.sql('select count(*) n, sum(amount) s from pays')[0]);
  // ---- 1. every role (shared role password) writes and reads
  for (const r of ROLES) { const x = await add(r, P1, 'توضیح ' + r, r === 'lab' ? { to: ['lab'] } : {}); ok(x.ok, r + ': writes a note', x); }
  const all = await list('staff', P1); ok(all.ok && all.notes.length === 8, 'staff reads all 8 notes', all.notes && all.notes.length);
  ok(ROLES.every(r => all.notes.some(n => n.role === r && n.text === 'توضیح ' + r)), 'each note keeps the cartable it was written from (role)', all.notes.map(n => n.role));
  ok(all.notes.every(n => n.author === (n.role === 'accountant' ? 'حسابدار تست' : 'نام تایپی')), 'shared password: the typed writer is kept (the harness accountant is a personal account: its own name)', all.notes.map(n => n.author));
  for (const r of ROLES.filter(r => r !== 'lab')) { const l = await list(r, P1); ok(l.ok && l.notes.length === 8, r + ': reads all notes', l.error || l.notes.length); }
  const ll = await list('lab', P1); ok(ll.ok && ll.notes.length === 1 && ll.notes[0].role === 'lab', 'lab: only notes for the lab or by the lab (server side)', ll.notes && ll.notes.map(n => n.role));
  const toLab = await add('surgery', P1, 'برای لاب از جراحی', { to: ['lab'] }); ok(toLab.ok, 'surgery writes a note addressed to the lab');
  ok((await list('lab', P1)).notes.length === 2, 'the lab now sees that one too');
  let x = await h.call('staff', 'fxNote', { op: 'add', id: P1, text: 'بی‌نام', kind: 'text', stage: 'other', author: '', to: [], sendId: A.uuid() }); ok(!x.ok && /نویسنده/.test(x.error), 'shared password without a writer: refused as before', x);
  // ---- 2. personal accounts: the writer is the logged-in person
  const U = { m: { name: 'مدیر شخصی تست', role: 'manager', pw: 'mgr-person-01' }, i: { name: 'انباردار شخصی تست', role: 'inventory', pw: 'inv-person-01' }, c: { name: 'مشاور شخصی تست', role: 'consultant', pw: 'cons-person-1' } };
  for (const u of Object.values(U)) await h.must('manager', 'userSave', { u: { name: u.name, role: u.role, pw: u.pw } });
  x = await add(U.m, P1, 'از حساب مدیر'); ok(x.ok, 'personal manager account writes', x);
  let L = (await list('staff', P1)).notes; let n = L.find(z => z.text === 'از حساب مدیر');
  ok(n && n.author === U.m.name && n.role === 'manager' && n.by === U.m.name, 'the writer is the account name, not what the page sent', n);
  x = await add(U.i, P2, 'از حساب انبار'); n = (await list('staff', P2)).notes.find(z => z.text === 'از حساب انبار'); ok(x.ok && n && n.author === U.i.name && n.role === 'inventory', 'personal storekeeper account writes on another patient', n);
  x = await raw(U.m.pw, 'fxNote', { op: 'add', id: P1, text: 'بدون نام در صفحه', kind: 'text', stage: 'other', author: '', to: [], sendId: A.uuid() }); ok(x.ok, 'personal account: an empty writer box is fine (the server knows the person)', x);
  const nm = (await list('staff', P1)).notes.find(z => z.text === 'از حساب مدیر');
  x = await raw(U.c.pw, 'fxNote', { op: 'edit', id: P1, nid: nm.id, text: 'دست‌بردن مشاور', kind: 'text', stage: 'other', author: 'دیگری', to: [] });
  ok(!x.ok && (await list('staff', P1)).notes.find(z => z.id === nm.id).text === 'از حساب مدیر', 'another cartable (consultant) cannot edit the manager\'s note', x);
  x = await raw(U.c.pw, 'fxNote', { op: 'del', id: P1, nid: nm.id }); ok(!x.ok && (await list('staff', P1)).notes.some(z => z.id === nm.id), 'nor delete it', x);
  x = await h.call('manager', 'fxNote', { op: 'edit', id: P1, nid: nm.id, text: 'از حساب مدیر (ویرایش)', kind: 'text', stage: 'other', author: 'دیگری', to: [], by: 'مدیر مشترک' });
  n = (await list('staff', P1)).notes.find(z => z.id === nm.id); ok(x.ok && n.author === U.m.name && n.updBy === 'مدیر مشترک' && n.text === 'از حساب مدیر (ویرایش)', 'the manager edits; the writer stays, the editor is recorded', n);
  const stn = (await list('staff', P1)).notes.find(z => z.role === 'staff');
  x = await h.call('staff', 'fxNote', { op: 'edit', id: P1, nid: stn.id, text: 'توضیح staff', kind: 'text', stage: 'other', author: 'نام عوض‌شده', to: [], by: 'منشی' });
  ok(x.ok && (await list('staff', P1)).notes.find(z => z.id === stn.id).author === 'نام تایپی', 'shared password: editing its own note keeps the writer', x);
  x = await h.call('inventory', 'fxNote', { op: 'del', id: P1, nid: stn.id }); ok(!x.ok && (await list('staff', P1)).notes.some(z => z.id === stn.id), 'the storekeeper cannot delete a reception note', x);
  const inn = (await list('staff', P1)).notes.find(z => z.role === 'inventory');
  x = await h.call('inventory', 'fxNote', { op: 'del', id: P1, nid: inn.id, by: 'انبار' }); ok(x.ok && !(await list('staff', P1)).notes.some(z => z.id === inn.id), 'the storekeeper deletes its own note', x);
  await add('inventory', P1, 'توضیح inventory');
  // ---- 3. lab: only lab notes, a plain employee only his own orders
  const sn = all.notes.find(z => z.role === 'staff');
  x = await h.call('lab', 'fxNote', { op: 'edit', id: P1, nid: sn.id, text: 'تغییر', kind: 'text', stage: 'lab', author: 'لاب', to: [] }); ok(!x.ok, 'the lab cannot edit a reception note', x);
  x = await h.call('lab', 'fxNote', { op: 'del', id: P1, nid: sn.id }); ok(!x.ok && (await list('staff', P1)).notes.some(z => z.id === sn.id), 'the lab cannot delete a reception note', x);
  const LP = { R: 'recep-nt3-001', A: 'make-nt3-a001', B: 'make-nt3-b001' };
  const D0 = await h.call('lab', 'labDefs', { op: 'get' });
  for (const d of D0.depts.filter(d => d.flags.upload)) await h.must('lab', 'labDefs', { op: 'dept', x: { id: d.id, name: d.name, active: true, sort: d.sort, flags: {} } });
  await h.must('manager', 'userSave', { u: { name: 'پذیرش لاب nt3', role: 'lab', pw: LP.R, lab: { depts: [], recep: 1 } } });
  await h.must('manager', 'userSave', { u: { name: 'کارمند الف nt3', role: 'lab', pw: LP.A, lab: { depts: [101, 102, 103] } } });
  await h.must('manager', 'userSave', { u: { name: 'کارمند ب nt3', role: 'lab', pw: LP.B, lab: { depts: [101, 102, 103] } } });
  const D1 = await h.call('lab', 'labDefs', { op: 'get' }); const uid = nm2 => D1.staff.find(s => s.name === nm2).id;
  const o = await raw(LP.R, 'lab4New', { id: P1, lid: A.uuid(), sendId: A.uuid(), order: Object.assign(JSON.parse(JSON.stringify(A.REC.prosSess[0].req.order)), { for: 'tryin' }) }); ok(o.ok, 'a lab order for patient 1', o);
  await raw(LP.R, 'labStart', { lid: o.id, wt: 101, proc: '', from: '', designer: '', box: '', note: '', prio: '' });
  const st = (await raw(LP.R, 'labOrder', { lid: o.id })).steps; x = await raw(LP.R, 'labStep', { lid: o.id, sid: st[0].id, op: 'assign', uid: uid('کارمند الف nt3') }); ok(x.ok, 'step 1 referred to employee A', x);
  x = await raw(LP.A, 'fxNote', { op: 'list', id: P1 }); ok(x.ok && x.notes.every(z => z.role === 'lab' || JSON.parse(z.tos || '[]').includes('lab')) && x.notes.length === 2, 'employee A reads the lab notes of his own order\'s patient', x);
  x = await raw(LP.A, 'fxNote', { op: 'add', id: P1, text: 'از کارمند الف', kind: 'text', stage: 'lab', author: 'جعلی', to: [], sendId: A.uuid() });
  n = (await list('staff', P1)).notes.find(z => z.text === 'از کارمند الف'); ok(x.ok && n && n.author === 'کارمند الف nt3' && n.role === 'lab' && n.stage === 'lab', 'employee A writes; writer = his account, stage لابراتوار', n);
  for (const [pw, id, w] of [[LP.A, P2, 'A, another patient'], [LP.B, P1, 'B, a patient with no work referred to him']]) {
    x = await raw(pw, 'fxNote', { op: 'list', id }); ok(!x.ok && x.m40 === 1, 'plain employee ' + w + ': cannot read notes', x);
    x = await raw(pw, 'fxNote', { op: 'add', id, text: 'نباید', kind: 'text', stage: 'lab', author: 'x', to: [], sendId: A.uuid() }); ok(!x.ok && x.m40 === 1, 'plain employee ' + w + ': cannot write', x); }
  x = await raw(LP.R, 'fxNote', { op: 'list', id: P2 }); ok(x.ok, 'lab reception (not plain) reads any patient\'s lab notes', x);
  ok(!h.sql("select count(*) n from fx_note where text='نباید'")[0].n, 'nothing was written by the refused calls');
  // ---- 4. counts and the storekeeper's search
  x = await h.call('staff', 'nt3', { op: 'counts', ids: [P1, P2, 'no-such'] }); const c1 = h.sql(`select count(*) n from fx_note where plan='${P1}' and del=0`)[0].n;
  ok(x.ok && x.n[P1] === c1 && x.n[P2] === 1 && !x.n['no-such'], 'counts per patient for the card button', x);
  for (const r of ROLES.filter(r => r !== 'lab')) { x = await h.call(r, 'nt3', { op: 'counts', ids: [P1] }); ok(x.ok && x.n[P1] === c1, r + ': counts allowed', x); }
  x = await h.call('lab', 'nt3', { op: 'counts', ids: [P1] }); ok(x.ok && !Object.keys(x.n).length, 'lab: no counts (its notes live on the order)', x);
  x = await h.call('inventory', 'nt3', { op: 'find', q: 'توضیح یک' }); ok(x.ok && x.items.length === 1 && x.items[0].id === P1 && Object.keys(x.items[0]).sort().join() === 'file,id,name', 'storekeeper finds a patient by name: id, name, file number only', x);
  await h.must('staff', 'fxFile', { op: 'set', id: P2, file: '7788', by: 'م' });
  x = await h.call('inventory', 'nt3', { op: 'find', q: '۷۷۸۸' }); ok(x.ok && x.items.length === 1 && x.items[0].id === P2 && x.items[0].file === '7788', 'by file number (Persian digits)', x);
  for (const q of ['%%', '__']) { x = await h.call('inventory', 'nt3', { op: 'find', q }); ok(x.ok && x.items.length === 0, 'wildcards are plain text (' + q + '): nothing found', x); }
  x = await h.call('staff', 'nt3', { op: 'find', q: 'توضیح' }); ok(!x.ok, 'the search is for the storekeeper / manager / accountant only', x);
  x = await h.call('inventory', 'nt3', { op: 'bad' }); ok(!x.ok, 'unknown op refused');
  x = await h.call('inventory', 'fxNote', { op: 'list', id: P1 }); ok(x.ok && x.notes.length === c1, 'storekeeper reads the notes');
  // ---- 5. money and patients untouched
  ok(JSON.stringify(h.sql('select count(*) n, sum(amount) s from pays')[0]) === money0, 'payments unchanged', money0);
  ok(h.sql('select count(*) n from plans')[0].n === 2, 'no patient added or removed');
} catch (e) { console.log('FAIL exception', e && e.stack); bad++ }
finally { h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
