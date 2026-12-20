// lab-cartable-requests.test.mjs: lab cartable requests (owner, 2026-12-13) — API. Run: WORKER=<bundle> node lab-cartable-requests.test.mjs
import * as A from '../../harness/audit/A.mjs';
const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ };
const raw = async (pw, action, body = {}) => (await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: pw, ...body }) })).json();
const P = { R: 'recep-test-15', S: 'sup-test-1515', D: 'design-tst-15', N: 'neworks-tst15', E: 'employ-test15' };
try {
  const mk = (name, pw, lab) => h.must('manager', 'userSave', { u: { name, role: 'lab', pw, lab } });
  await mk('پذیرش ۱۵', P.R, { depts: [], recep: 1 }); await mk('سرپرست ۱۵', P.S, { depts: [], sup: 1 });
  await mk('طراح ۱۵', P.D, { depts: [102], designer: 1, recep: 1 }); await mk('محمد آزمایشی', P.N, { depts: [103], nw: 1 }); await mk('کارمند ۱۵', P.E, { depts: [] }); /* not alone in a department: no automatic referral */
  let D0 = await h.call('lab', 'labDefs', { op: 'get' }); const U = n => D0.staff.find(s => s.name === n).id;
  ok(D0.staff.find(s => s.name === 'محمد آزمایشی').nw === 1, '#2 the staff list carries «پذیرش کار تازه» (nw)', D0.staff);
  const newO = async (name, order = { teeth: ['UR6'] }) => (await raw(P.R, 'lab4New', { id: '', name, clinic: 'کلینیک نمونه', lid: A.uuid(), sendId: A.uuid(), order })).id;
  const start = lid => raw(P.R, 'labStart', { lid, wt: 101, proc: '', from: '', designer: '', box: '', note: '', prio: '' });
  const steps = async lid => (await raw(P.R, 'labOrder', { lid })).steps;
  const O1 = await newO('کار یک'), O2 = await newO('کار دو'), O3 = await newO('کار تازه'); await start(O1); await start(O2);
  const st1 = await steps(O1), sd = st1.find(s => /طراح/.test(s.dname)); await raw(P.R, 'labStep', { lid: O1, sid: sd.id, op: 'assign', uid: U('طراح ۱۵') });
  // ---- #1 designer: only the referred work, even with «پذیرش» ticked
  let L = await raw(P.D, 'labList', {}); ok(L.ok && L.m40 === 1 && L.items.length === 1 && L.items[0].id === O1, '#1 the designer (also ticked «پذیرش») sees only the work referred to him', L.items && L.items.map(x => x.name));
  let r = await raw(P.D, 'labOrder', { lid: O2 }); ok(!r.ok && r.m40 === 1, '#1 the designer cannot open another work', r);
  r = await raw(P.D, 'labStart', { lid: O3, wt: 101 }); ok(!r.ok, '#1 the designer cannot start a new work', r);
  // ---- #2 «پذیرش کار تازه»
  L = await raw(P.N, 'labList', {}); ok(L.ok && L.m40 === 1 && L.items.some(x => x.id === O3) && !L.items.some(x => x.id === O2), '#2 nw sees the new work, not the started work of others', L.items && L.items.map(x => x.name));
  ok(L.items.every(x => !x.data || x.data.acct === undefined), '#2 … without the account / money', L.items.map(x => x.data));
  r = await raw(P.N, 'labOrder', { lid: O3 }); ok(r.ok && r.order.id === O3, '#2 nw opens the new work', r.error);
  r = await raw(P.N, 'labOrder', { lid: O2 }); ok(!r.ok, '#2 nw cannot open a started work not referred to him', r);
  r = await raw(P.N, 'labStart', { lid: O3, wt: 101, proc: '', from: '', designer: '', box: '', note: '', prio: '' }); ok(r.ok, '#2 nw starts the new work', r);
  r = await raw(P.N, 'labStart', { lid: O2, wt: 101, proc: '', from: '', designer: '', box: '', note: '', prio: '' }); ok(!r.ok, '#2 nw cannot restart a work in progress', r);
  r = await raw(P.E, 'labList', {}); ok(r.ok && !r.items.some(x => x.id === O3 || x.id === O1), 'a plain employee still sees no new work', r.items && r.items.map(x => x.name));
  r = await raw(P.N, 'lab5', { op: 'edit', lid: O1, x: { pon: [] } }); ok(!r.ok, '#2 nw cannot edit an order', r);
  // ---- #3 the department's own file before «پایان کار»
  D0 = await h.call('lab', 'labDefs', { op: 'get' }); const dDes = D0.depts.find(d => /طراح/.test(d.name)); ok(dDes && dDes.flags.upload, 'setup: «طراحی» needs a file', dDes);
  const O4 = await newO('کار فایل'); await start(O4); let S4 = await steps(O4); const s4 = S4.find(s => /طراح/.test(s.dname));
  for (const s of S4.filter(s => s.idx < s4.idx)) await raw(P.S, 'labStep', { lid: O4, sid: s.id, op: 'quick' });
  await raw(P.R, 'labStep', { lid: O4, sid: s4.id, op: 'assign', uid: U('طراح ۱۵') }); r = await raw(P.D, 'labStep', { lid: O4, sid: s4.id, op: 'accept' }); ok(r.ok, 'the designer accepts the design step', r);
  const up = async (pw, lid, kind) => { const b = await raw(pw, 'labFile', { op: 'begin', lid, kind, name: 'f-' + kind + '.stl', size: 3, gz: 0, n: 1 }); if (!b.ok) return b; return raw(pw, 'labFile', { op: 'chunk', fid: b.id || b.fid, i: 0, d: 'QUJD' }) };
  r = await raw(P.D, 'labStep', { lid: O4, sid: s4.id, op: 'done' }); ok(!r.ok && r.needFile === 1 && /طراحی/.test(r.error), '#3 no file: «پایان کار» refused, the message names the design file', r);
  r = await up(P.D, O4, 'scan'); ok(r.ok, 'a scan file uploaded by the designer', r);
  r = await raw(P.D, 'labStep', { lid: O4, sid: s4.id, op: 'done' }); ok(!r.ok && r.needFile === 1 && r.kind === 'design', '#3 a file of another kind is not enough', r);
  r = await up(P.D, O4, 'design'); ok(r.ok, 'the design file uploaded', r);
  r = await raw(P.D, 'labStep', { lid: O4, sid: s4.id, op: 'done' }); ok(r.ok, '#3 with the design file the step is finished', r);
  const O5 = await newO('کار سرپرست'); await start(O5); const S5 = await steps(O5), s5 = S5.find(s => /طراح/.test(s.dname));
  for (const s of S5.filter(s => s.idx < s5.idx)) await raw(P.S, 'labStep', { lid: O5, sid: s.id, op: 'quick' });
  r = await raw(P.S, 'labStep', { lid: O5, sid: s5.id, op: 'quick' }); ok(r.ok, '#3 the supervisor may finish without the file', r);
  // ---- #6 «کار نهایی», nothing required
  const O6 = await newO('کار نهایی', { teeth: ['UR6'], implant: ['کار نهایی'] }); let o6 = (await raw(P.R, 'labOrder', { lid: O6 })).order; ok(o6 && o6.data.implant === 'کار نهایی', '#6 «کار نهایی» is stored', o6 && o6.data);
  r = await raw(P.R, 'lab4New', { id: '', name: 'کار بی‌دستورکار', clinic: 'کلینیک نمونه', lid: A.uuid(), sendId: A.uuid(), order: { teeth: ['UR6'], ctype: [], cmat: [] } }); ok(r.ok, '#6 a new work with nothing of the work order chosen is accepted', r);
  r = await raw(P.R, 'lab4New', { id: '', name: 'کار دو گزینه', clinic: 'کلینیک نمونه', lid: A.uuid(), sendId: A.uuid(), order: { teeth: ['UR5'], implant: ['کار نهایی', 'essix'] } }); ok(!r.ok && /یک گزینه/.test(r.error || ''), '#6 «ایمپلنت» stays one option', r);
  // ---- #7 abutments and pontics
  const O7 = await newO('کار پونتیک', { teeth: ['UR6', 'UR5', 'UR4'] });
  r = await raw(P.R, 'lab5', { op: 'edit', lid: O7, x: { teeth: ['UR6', 'UR5', 'UR4', 'UR3'], pon: ['UR5', 'UR3', 'LL1'] } }); let o7 = (await raw(P.R, 'labOrder', { lid: O7 })).order;
  ok(r.ok && o7.data.teeth.length === 4 && JSON.stringify(o7.data.pon.slice().sort()) === JSON.stringify(['UR3', 'UR5']), '#7 reception adds a tooth and sets the pontics (a tooth not in the order is dropped)', o7.data);
  ok((o7.log || []).some(e => /پونتیک/.test(e.note || '')) && o7.data.editLog.some(e => e.ch.some(c => c.k === 'pon')), '#7 the change is in the order history', o7.log);
  h.sql(`update labs set st='ready' where id='${O7}'`);
  r = await raw(P.R, 'lab5', { op: 'edit', lid: O7, x: { pon: ['UR5'] } }); ok(!r.ok && /سرپرست/.test(r.error || ''), '#7 a delivered order: reception refused', r);
  r = await raw(P.S, 'lab5', { op: 'edit', lid: O7, x: { pon: ['UR5'] } }); ok(r.ok, '#7 … the supervisor may', r);
  r = await raw(P.D, 'lab5', { op: 'edit', lid: O1, x: { pon: [] } }); ok(!r.ok, '#7 a designer cannot', r);
  // ---- #9 split teeth
  const O9 = await newO('کار جدا', { teeth: ['UR6', 'UR5', 'LL6'], split: [{ label: 'گروه ۱', teeth: ['UR6', 'UR5'] }, { label: 'گروه ۲', teeth: ['LL6', 'LL6', 'UL1'] }] });
  let o9 = (await raw(P.R, 'labOrder', { lid: O9 })).order; ok(o9.data.split && o9.data.split.length === 2 && JSON.stringify(o9.data.split[1].teeth) === '["LL6"]', '#9 the groups are stored with the order (teeth outside the order dropped)', o9.data.split);
  const O9b = await newO('کار یک گروه', { teeth: ['UR6'], split: [{ label: 'گروه ۱', teeth: ['UR6'] }] }); ok(!(await raw(P.R, 'labOrder', { lid: O9b })).order.data.split, '#9 one group is not a split', '');
  r = await raw(P.R, 'labStart', { lid: O9, parts: o9.data.split.map(g => ({ label: g.label, teeth: g.teeth, wt: 101, proc: '' })), box: '', note: '', prio: '' }); const S9 = await steps(O9);
  const parts = [...new Set(S9.map(s => s.part).filter(Boolean))]; ok(r.ok && parts.length === 2, '#9 started as two groups, each with its own stages', { r, parts });
  const first = parts.map(p => S9.filter(s => s.part === p).sort((a, b) => a.idx - b.idx)[0]); r = await raw(P.S, 'labStep', { lid: O9, sid: first[0].id, op: 'accept' }); const r2 = await raw(P.S, 'labStep', { lid: O9, sid: first[1].id, op: 'accept' });
  ok(r.ok && r2.ok, '#9 both groups go on at the same time', [r, r2]);
} catch (e) { console.log('ERR', e && e.stack || e); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
