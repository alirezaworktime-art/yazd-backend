// patient-search.test.mjs: every server search finds a patient by file number, name, national id and mobile; the manager and the storekeeper only by a whole
// number, and never receive it. Fake data only. Run: WORKER=<bundle> node patient-search.test.mjs
import { DatabaseSync } from 'node:sqlite'; 
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href);
let bad = 0; const J = x => String(JSON.stringify(x)).slice(0, 500); const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start();
try {
  const NID = '0012345679', PH = '09130004417', N1 = 'علي يوسفي‌نژاد نمونه', N2 = 'مریم  کریمی نمونه';
  const p1 = await h.add(N1, { nid: NID, phone: PH }), p2 = await h.add(N2, { nid: '4433221100', phone: '09121112233' });
  for (const [id, n] of [[p1, N1], [p2, N2]]) { await h.plan(id, n); await h.confirm(id, n, 'book') }
  /* the recorded plan of the harness has its own national id and mobile: give the two files theirs */
  { const d = new DatabaseSync(h.sql('pragma database_list')[0].file); d.exec('PRAGMA busy_timeout=5000'); for (const [id, nid, ph] of [[p1, NID, PH], [p2, '4433221100', '09121112233']]) d.prepare("UPDATE plans SET nid=?, data=json_set(data,'$.h.nid',?,'$.h.phone',?) WHERE id=?").run(nid, nid, ph, id); d.close() }
  const waiting = await h.add('بیمار بی‌طرح نمونه', { nid: '5544332211', phone: '09155556677' });
  await h.must('staff', 'fxFile', { id: p1, file: '70123' }); await h.must('staff', 'fxFile', { id: p2, file: '170123' });
  let files = Object.fromEntries((await h.must('staff', 'list')).items.map(x => [x.id, x]));
  if (files[p1].fno !== '70123') throw new Error('file number not set: ' + J(files[p1]));
  /* ---- the files list: the mobile for the cartables that see it, none of the two numbers for the manager */
  for (const r of ['staff', 'doctor', 'consultant', 'surgery', 'accountant']) { const x = (await h.must(r, 'list')).items.find(z => z.id === p1); ok(x.phone === PH && x.nid === NID, r + ': the files list has the mobile', x) }
  { const L = (await h.must('manager', 'list')).items; ok(L.length === 3 && L.every(x => x.phone === '' && x.nid === ''), 'manager: no national id and no mobile in the files list', L[0]) }
  for (const r of ['staff', 'manager']) { const L = (await h.must(r, 'prosList')).items; ok(L.every(x => 'fno' in x && (r === 'staff' || (!x.nid && !x.phone))), r + ': the prosthesis list has the file number' + (r === 'manager' ? ' and not the two numbers' : ''), L[0]) }
  /* ---- the text forms, on the accountant's search */
  const find = async (role, q) => { const r = await h.must(role, 'nt3', { op: 'find', q }); return r.items.map(x => x.id) };
  for (const [q, what] of [['70123', 'file number'], ['۷۰۱۲۳', 'Persian digits'], ['٧٠١٢٣', 'Arabic digits'], ['علی یوسفی نژاد', 'Persian letters, a space for the half-space'], ['یوسفی‌نژاد', 'half-space'], ['نمونه علی', 'last name first'], ['علي  يوسفي', 'Arabic letters, two spaces'],
    [NID, 'national id'], ['۰۰۱۲۳۴۵۶۷۹', 'national id, Persian digits'], ['345679', 'part of the national id'], [PH, 'mobile'], ['9130004417', 'mobile without 0'], ['+989130004417', '+98'], ['+98 913 000 4417', '+98 with spaces'], ['00989130004417', '0098'], ['989130004417', '98'], ['۰۹۱۳ ۰۰۰ ۴۴۱۷', 'mobile with spaces'], ['4417', 'last four digits'], ['0913000', 'beginning of the mobile'], ['+98913000', 'beginning with +98']]) {
    const L = await find('accountant', q); ok(L.includes(p1) && !L.includes(waiting) && (q === '70123' || !/^\D/.test(q) || L[0] === p1), 'found by ' + what, [q, L.length]) }
  { const L = await find('accountant', '70123'); ok(J(L) === J([p1, p2]), 'the exact file number first, then the one that has it in it', L) }
  ok(!(await find('accountant', 'کسی نیست')).length && !(await find('accountant', '99999999')).length, 'nobody: an empty answer');
  /* ---- manager and storekeeper: a whole number only, and never the number itself */
  for (const r of ['manager', 'inventory']) {
    for (const q of [NID, PH, '+989130004417', '9130004417', '۰۰۱۲۳۴۵۶۷۹', '70123', 'یوسفی علی']) { const L = await find(r, q); ok(L.includes(p1) && !L.includes(waiting), r + ': found by ' + q, L) }
    for (const q of ['001', '0012', '001234567', '12345679', '4417', '0913', '0913000441', '913000441', '+98913000441']) ok(!(await find(r, q)).length, r + ': a part of a number finds nobody (' + q + ')');
    const a = J(await h.must(r, 'nt3', { op: 'find', q: PH })); ok(!a.includes(PH) && !a.includes(NID) && !a.includes('4417'), r + ': the answer does not have the numbers', a) }
  /* ---- the second file of a joint payment and of a credit transfer: confirmed plans, not the file itself */
  for (const [act, me] of [['rcmJoint', p2], ['creditMove', p2]]) for (const q of ['70123', NID, '+989130004417', '4417', 'علی یوسفی نژاد']) { const L = (await h.must('staff', act, { op: 'find', q, ids: [me] })).items; ok(L.length === 1 && L[0].id === p1 && L[0].file === '70123' && L[0].phone === '…4417', act + ': found by ' + q, L) }
  { const L = (await h.must('staff', 'rcmJoint', { op: 'find', q: '5544332211', ids: [p1] })).items; ok(L.length === 1 && L[0].id === waiting && !!L[0].no, 'joint payment: a patient without a confirmed plan comes with the reason and cannot be chosen', L) }
  { const L = (await h.must('manager', 'rcmJoint', { op: 'find', q: PH, ids: [p2] })).items; ok(L.length === 1 && L[0].phone === '', 'manager, joint payment: found by the whole mobile, without its last digits', L); ok(!(await h.must('manager', 'rcmJoint', { op: 'find', q: '4417', ids: [p2] })).items.length, 'manager, joint payment: not by a part of it') }
  /* ---- the invoice list: by the numbers on the invoice or in the patient's file */
  { const d = new DatabaseSync(h.sql('pragma database_list')[0].file); d.exec('PRAGMA busy_timeout=5000'); await h.must('accountant', 'finInvList', {});
    const C = d.prepare('pragma table_info(fin_inv)').all().map(c => c.name); const add = o => { const k = Object.keys(o).filter(x => C.includes(x)); d.prepare(`INSERT INTO fin_inv (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])) };
    const base = { day: h.today(), lines: '[]', total: 0, discC: 0, discD: 0, parts: 0, net: 0, fees: 0, st: 'ok', at: new Date().toISOString(), by: 'تست' };
    add({ ...base, id: 'iv-1', no: 911, plan: p1, pname: N1, nid: '', phone: '', pfile: '' }); add({ ...base, id: 'iv-2', no: 912, plan: 'x:بیماربیرونی:9177778888', party: 'x:بیماربیرونی:9177778888', pname: 'بيمار بیرونی', nid: '7788990011', phone: '09177778888', pfile: '' }); d.close();
    const inv = async (r, q) => (await h.must(r, 'finInvList', { q })).items.map(x => x.id).join();
    for (const q of ['70123', NID, '+989130004417', '4417', 'علی یوسفی نژاد', '911']) ok(await inv('accountant', q) === 'iv-1', 'invoices: found by ' + q, await inv('accountant', q));
    ok(await inv('accountant', 'بیمار بیرونی') === 'iv-2' && await inv('accountant', '8888') === 'iv-2', 'invoices: a patient without a file');
    ok(await inv('manager', PH) === 'iv-1' && await inv('manager', '7788990011') === 'iv-2' && await inv('manager', '4417') === '' && await inv('manager', '77889') === '', 'invoices, manager: whole numbers only');
    ok((await h.must('manager', 'finInvList', { q: PH })).items.every(x => !x.nid && !x.phone), 'invoices, manager: without the numbers');
    { const a = JSON.stringify(await h.must('manager', 'finInvList', { q: 'بیمار بیرونی' })); ok(a.includes('iv-2') && !a.includes('9177778888') && !a.includes('7788990011'), 'invoices, manager: a patient without a file, by name: the numbers are nowhere in the answer', a) } }
  /* ---- the entry form «1»: the manager reads it without the two numbers (the file's and the invoice's) and cannot save it back */
  { const f = h.sql('pragma database_list')[0].file, d = new DatabaseSync(f); d.exec('PRAGMA busy_timeout=5000'); d.prepare("UPDATE fin_inv SET nid=?, phone=? WHERE id='iv-1'").run(NID, PH); d.close();
    const m = await h.must('manager', 'finXlForm', { id: p1, day: h.today() }); ok(m.patient.name === N1 && m.patient.file === '70123' && m.inv.some(v => v.id === 'iv-1') && !J(m.patient).includes(NID) && !JSON.stringify(m).includes(NID) && !JSON.stringify(m).includes(PH), 'entry form, manager: the patient and the invoice without the numbers', m.patient);
    ok((await h.call('manager', 'finInvSave', { inv: { ...m.inv.find(v => v.id === 'iv-1'), note: 'x' } })).ok === false && J(h.sql("select nid, phone, note from fin_inv where id='iv-1'")[0]) === J({ nid: NID, phone: PH, note: null }), 'entry form, manager: a save is refused and the invoice keeps its numbers', h.sql("select nid, phone, note from fin_inv where id='iv-1'")[0]);
    const a = await h.must('accountant', 'finXlForm', { id: p1, day: h.today() }); ok(a.patient.nid === NID && a.patient.phone === PH && a.inv.some(v => v.nid === NID && v.phone === PH), 'entry form, accountant: with the numbers', a.patient) }
  /* ---- a corrected mobile is found at once; thousands of files stay fast */
  { const f = h.sql('pragma database_list')[0].file, d = new DatabaseSync(f); d.exec('PRAGMA busy_timeout=5000'); d.exec('BEGIN'); const c = d.prepare('pragma table_info(plans)').all().map(x => x.name), o = d.prepare('select * from plans where id=?').get(p2);
    const s = d.prepare(`INSERT INTO plans (${c.join(',')}) VALUES (${c.map(() => '?').join(',')})`); for (let i = 0; i < 6000; i++) { const x = { ...o, id: 'many-' + i, name: 'پرونده‌ی نمونه ' + i, nid: String(6000000000 + i), data: JSON.stringify({ h: { name: 'پرونده‌ی نمونه ' + i, phone: '0935' + String(1000000 + i), file: String(200000 + i) } }) }; s.run(...c.map(k => x[k])) } d.exec('COMMIT'); d.close();
    await h.must('accountant', 'list'); const t = Date.now(); for (const q of ['205999', '6000005999', '09351005999', 'نمونه 5999', PH]) { const L = await find('accountant', q); ok(L.length >= 1, '6000 files: found by ' + q, L.length) } const ms = (Date.now() - t) / 5; ok(ms < 400, '6000 files: one search takes under 0.4 s', Math.round(ms)); console.log('ms per search', Math.round(ms)) }
} catch (e) { bad++; console.log('FAIL', e && e.stack) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
