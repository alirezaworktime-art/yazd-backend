// an order divided into groups of teeth: the work type and starting stage saved with every group, the start of each part at its own stage with its own person,
// parts that go on independently, and the same money as before. Fake orders only. Run: node scripts/run-test.mjs tests/lab/split-teeth-parts/split-teeth-parts.test.mjs
import * as A from '../../harness/audit/A.mjs';
const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const raw = async (pw, action, body = {}) => (await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: pw, ...body }) })).json();
const P = { R: 'recep-test-31', S: 'super-test-31', D: 'design-tst-31', B: 'maker-test-31' }, defs = (op, x) => h.must('lab', 'labDefs', { op, x });
try {
  let D = await h.must('lab', 'labDefs', { op: 'get' }); for (const d of D.depts.filter(d => d.flags.upload)) await defs('dept', { id: d.id, name: d.name, active: true, sort: d.sort, flags: {} }); /* no file needed in this test */
  const mk = (name, pw, lab) => h.must('manager', 'userSave', { u: { name, role: 'lab', pw, lab } });
  await mk('پذیرش', P.R, { depts: [], recep: 1 }); await mk('سرپرست', P.S, { depts: [], sup: 1 }); await mk('طراح یک', P.D, { depts: [102], designer: 1 }); await mk('طراح دو', 'design-tst-32', { depts: [102], designer: 1 });
  await mk('سازنده یک', P.B, { depts: [103] }); await mk('سازنده دو', 'maker-test-32', { depts: [103] });
  const short = (await defs('proc', { name: 'کوتاه', steps: [{ d: 103, g: 0 }, { d: 104, g: 0 }, { d: 105, g: 0 }] })).id, wCrown = 101, wResin = (await defs('wt', { name: 'رزین نمونه', proc: short })).id, wOff = (await defs('wt', { name: 'کنار گذاشته', proc: short, active: false })).id;
  D = await h.must('lab', 'labDefs', { op: 'get' }); const U = n => D.staff.find(s => s.name === n).id;
  const pl = (await h.must('lab', 'lab5', { op: 'plistSave', x: { name: 'لیست', items: [{ n: 'روکش', u: 'tooth', p: 1000000, w: [wCrown] }, { n: 'رزین', u: 'tooth', p: 300000, w: [wResin] }] } })).id;
  const acct = (await h.must('lab', 'lab5', { op: 'acctSave', x: { name: 'مرکز نمونه', kind: 'clinic', plist: pl } })).id;
  const neu = (split, teeth = ['UR6', 'UR5', 'LL6']) => raw(P.R, 'lab4New', { id: '', name: 'کار نمونه', clinic: 'مرکز نمونه', acct, lid: A.uuid(), sendId: A.uuid(), order: { teeth, split } });
  const S = async lid => (await raw(P.R, 'labOrder', { lid })).steps, order = async lid => (await raw(P.R, 'labOrder', { lid })).order, G1 = ['UR6', 'UR5'], G2 = ['LL6'];

  // ---- saved with the order
  let r = await neu([{ label: 'گروه ۱', teeth: G1, wt: wCrown, start: 1 }, { label: 'گروه ۲', teeth: G2, wt: wResin }]), o = (await order(r.id)).data.split;
  ok(r.ok && o[0].wt === wCrown && o[0].start === 1 && o[0].dept === 102 && o[1].wt === wResin && !o[1].start, 'the work type and starting stage of every group are saved', o); const L1 = r.id;
  r = await neu([{ label: 'گروه ۱', teeth: G1 }, { label: 'گروه ۲', teeth: G2 }]); o = (await order(r.id)).data.split; ok(r.ok && o.length === 2 && o.every(g => !('wt' in g) && !('start' in g)), 'both may be left for the start of the work', o);
  const n0 = h.sql('select count(*) n from labs')[0].n;
  r = await neu([{ label: 'گروه ۱', teeth: G1, wt: 987654 }, { label: 'گروه ۲', teeth: G2 }]); ok(!r.ok && /نوع کارِ «گروه ۱»/.test(r.error), 'an unknown work type is refused', r);
  r = await neu([{ label: 'گروه ۱', teeth: G1 }, { label: 'گروه ۲', teeth: G2, wt: wOff }]); ok(!r.ok && /«گروه ۲»/.test(r.error), 'an inactive work type is refused', r);
  r = await neu([{ label: 'گروه ۱', teeth: G1, wt: wCrown, start: 9 }, { label: 'گروه ۲', teeth: G2 }]); ok(!r.ok && /مرحله‌ی شروعِ «گروه ۱»/.test(r.error), 'a stage outside the process is refused', r);
  r = await neu([{ label: 'گروه ۱', teeth: G1, wt: wCrown, start: 4 }, { label: 'گروه ۲', teeth: G2 }]); ok(!r.ok, 'the final shipment is not a starting stage', r);
  ok(h.sql('select count(*) n from labs')[0].n === n0, 'a refused order writes nothing');

  // ---- the start: all or nothing
  const parts = [{ label: 'گروه ۱', teeth: G1, wt: wCrown, proc: '', start: 1, asg: U('طراح دو') }, { label: 'گروه ۲', teeth: G2, wt: wResin, proc: '', start: 0, asg: U('سازنده یک') }], start = (lid, ps) => raw(P.R, 'labStart', { lid, parts: ps });
  for (const [x, re, t] of [[{ start: 9 }, /مرحله‌ی شروعِ بخش 2/, 'a wrong stage'], [{ start: -1 }, /مرحله‌ی شروع/, 'a negative stage'], [{ start: 2 }, /مرحله‌ی شروع/, 'the final shipment'], [{ asg: 'nobody' }, /انجام‌دهنده‌ی بخش 2/, 'an unknown person'], [{ wt: '' }, /نوع کارِ بخش 2/, 'no work type']]) {
    r = await start(L1, [parts[0], Object.assign({}, parts[1], x)]); const l = await order(L1); ok(!r.ok && re.test(r.error) && l.st === 'new' && !l.data.parts && !(await S(L1)).length, 'refused, nothing written: ' + t, r) }
  await h.must('manager', 'userSave', { u: { id: U('سازنده دو'), name: 'سازنده دو', role: 'lab', active: false } }); r = await start(L1, [parts[0], Object.assign({}, parts[1], { asg: U('سازنده دو') })]); ok(!r.ok, 'a person who is switched off is refused', r);
  await h.must('manager', 'userSave', { u: { id: U('سازنده دو'), name: 'سازنده دو', role: 'lab', active: true } });

  r = await start(L1, parts); let s = await S(L1); const p1 = () => s.filter(x => x.part === 'p1'), p2 = () => s.filter(x => x.part === 'p2');
  ok(r.ok && p1().map(x => x.st).join() === 'skip,pend,pend,pend,pend' && p2().map(x => x.st).join() === 'pend,pend,pend', 'the stages before the chosen one are «رد شد», only in that part', s.map(x => [x.part, x.dname, x.st]));
  ok(p1()[0].done_name === 'پذیرش' && !!p1()[0].done_at, 'a passed stage keeps who and when', p1()[0]);
  ok(p1()[1].asg_name === 'طراح دو' && p2()[0].asg_name === 'سازنده یک' && !p1()[2].asg, 'the starting stage of every part belongs to its own person', s.map(x => [x.part, x.dname, x.asg_name]));
  o = await order(L1); const log = o.log.map(x => x.note).join(' | '); ok(/گروه ۱ ← نوع کار نمونه، شروع از «طراحی» \(رد شد: اسکن\)، ارجاع به طراح دو · گروه ۲ ← رزین نمونه، ارجاع به سازنده یک/.test(log), 'the history of the order says it', log);
  ok(o.data.designer && o.data.designer.name === 'طراح دو', 'the person of a design stage is the designer of the order', o.data.designer);
  const ev = h.sql(`select act, step, detail from lab_ev where lab='${L1}' order by rowid`); ok(ev.findIndex(e => e.act === 'start') < ev.findIndex(e => e.act === 'skip') && ev.filter(e => e.act === 'skip').length === 1 && ev.filter(e => e.act === 'assign').length === 2, '«نظارت»: start, the passed stage, the two referrals', ev);

  // ---- every part goes on by itself
  const all = async part => { for (let k = 0; k < 8; k++) { s = await S(L1); const x = s.find(v => v.part === part && v.st === 'pend' && !/ارسال/.test(v.dname)); if (!x) return; const e = await raw(P.S, 'labStep', { lid: L1, sid: x.id, op: 'accept' }), f = await raw(P.S, 'labStep', { lid: L1, sid: x.id, op: 'done' }); if (!e.ok || !f.ok) return ok(false, 'step ' + x.dname, [e, f]) } };
  r = await raw(P.B, 'labList', {}); ok(r.items.some(x => x.id === L1), 'the person of the second part sees the order at once', r.items);
  await all('p2'); s = await S(L1); ok(p2().every(x => x.st === 'done') && p1().map(x => x.st).join() === 'skip,pend,pend,pend,pend' && (await order(L1)).data.cur.d === 'طراحی', 'the second part is finished while the first still waits in its first stage', s.map(x => [x.part, x.dname, x.st]));
  await all('p1'); s = await S(L1); o = await order(L1); ok(p1().slice(1).every(x => x.st === 'done') && p1()[0].st === 'skip' && o.data.cur.all === 1, 'then the first part goes through its own stages', [o.data.cur, s.map(x => [x.part, x.dname, x.st])]);

  // ---- a starting stage closed by the clinic's own scan: its person gets the next stage of the same part
  const cs = (await defs('dept', { name: 'اسکن کلینیک', active: true, flags: {} })).id, pc = (await defs('proc', { name: 'با اسکن', steps: [{ d: cs, g: 0 }, { d: 102, g: 0 }, { d: 105, g: 0 }] })).id, wc = (await defs('wt', { name: 'با اسکن', proc: pc })).id;
  r = await raw(P.R, 'lab4New', { id: '', name: 'کار اسکن', clinic: 'مرکز نمونه', acct, lid: A.uuid(), sendId: A.uuid(), order: { teeth: ['UR6', 'LL6'], meth: 'scan' } });
  await start(r.id, [{ label: 'الف', teeth: ['UR6'], wt: wc, asg: U('طراح یک') }, { label: 'ب', teeth: ['LL6'], wt: wc, asg: U('طراح دو') }]); s = await S(r.id);
  ok(s.filter(x => x.dept === cs).every(x => x.st === 'done') && s.filter(x => x.dept === 102).map(x => x.asg_name).join() === 'طراح یک,طراح دو', 'the scan of the clinic passes both persons on to their own part', s.map(x => [x.part, x.dname, x.st, x.asg_name]));

  // ---- money: the same rows for the same teeth and work types, with or without a chosen stage and person
  const rows = lid => h.sql(`select part, sum, vat, total, lines from lab_inv where lab='${lid}' and st<>'void' order by part`).map(x => ({ part: x.part, sum: x.sum, vat: x.vat, total: x.total, L: JSON.parse(x.lines).map(v => [v.t, v.q, v.p, v.amt]) }));
  const L2 = (await neu()).id; r = await start(L2, parts.map(({ label, teeth, wt, proc }) => ({ label, teeth, wt, proc }))); s = await S(L2); ok(r.ok && s.every(x => x.st === 'pend') && s.length === 8, 'an older page (no stage, no person) starts every part at its first stage', s.map(x => [x.part, x.st]));
  await h.must('lab', 'lab5', { op: 'inv', lid: L1 }); await h.must('lab', 'lab5', { op: 'inv', lid: L2 }); const a = rows(L1), b = rows(L2);
  ok(a.length === 2 && a[0].total === 2000000 && a[1].total === 300000, 'each part: its teeth × its own price', a); ok(JSON.stringify(a) === JSON.stringify(b), 'the same amounts as without a stage and a person', [a, b]);
} catch (e) { console.log('ERR', e && e.stack || e); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
