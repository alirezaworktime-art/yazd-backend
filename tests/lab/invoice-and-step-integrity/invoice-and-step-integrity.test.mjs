// lab orders and their money rows after an edit: agreed extra lines, typed discount and typed amounts stay; a repeated send records once; the work type of
// an order in parts; a step sent back counts from 0; outsourcing of a removed step is closed; the ledger by Jalali month. Fake orders only.
import { start, uuid } from '../../harness/audit/A.mjs';
const h = await start(); let bad = 0;
const ok = (c, t, x) => { if (!c) { bad++; console.log('FAIL', t, x === undefined ? '' : JSON.stringify(x).slice(0, 400)) } };
const L5 = (op, b = {}) => h.call('lab', 'lab5', Object.assign({ op }, b)), M5 = (op, b = {}) => h.must('lab', 'lab5', Object.assign({ op }, b));
const blk = async f => { try { await f(); } catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 500)) } };
try {
  const D = await h.must('lab', 'labDefs', {}), dep = D.depts.filter(d => !/طراح|اسکن|ارسال|خروج|scan|design/i.test(d.name) && !((d.flags || {}).upload || (d.flags || {}).test || (d.flags || {}).single)).slice(0, 2).map(d => ({ d: d.id }));
  const proc = (await h.must('lab', 'labDefs', { op: 'proc', x: { name: 'پروسه آزمون', steps: dep } })).id, proc2 = (await h.must('lab', 'labDefs', { op: 'proc', x: { name: 'پروسه دوم', steps: dep } })).id;
  const w1 = (await h.must('lab', 'labDefs', { op: 'wt', x: { name: 'کار یک', proc } })).id, w3 = (await h.must('lab', 'labDefs', { op: 'wt', x: { name: 'کار سه', proc } })).id;
  await M5('staffSave', { x: { name: 'کارمند آزمون', pw: 'tstaffx12', depts: dep.map(x => x.d) } }); const uid = h.sql(`select id from users where role='lab' and name='کارمند آزمون'`)[0].id;
  const pl = (await M5('plistSave', { x: { name: 'لیست آزمون', items: [{ n: 'یک', u: 'tooth', p: 1000000, w: [w1] }, { n: 'سه', u: 'tooth', p: 3000000, w: [w3] }] } })).id;
  const acct = (await M5('acctSave', { x: { name: 'مرکز آزمون', kind: 'clinic', plist: pl } })).id;
  const T3 = ['UR5', 'UR4', 'UR3'], T4 = T3.concat(['UR2']);
  const mk = async (teeth, o = {}) => { const r = await h.must('lab', 'lab4New', { name: 'سفارش آزمون', clinic: 'مرکز آزمون', acct, lid: uuid(), order: { for: 'tryin', teeth, note: '' } }); if (o.start !== 0) await h.must('lab', 'labStart', Object.assign({ lid: r.id, wt: w1, proc }, o.parts ? { parts: o.parts } : {})); return r.id };
  const rows = lid => h.sql(`select * from lab_inv where lab='${lid}' and st<>'void' order by no`).map(r => Object.assign(r, { L: JSON.parse(r.lines) })), row = lid => rows(lid)[0];
  const steps = lid => h.sql(`select * from lab_step where lab='${lid}' order by idx`), data = lid => JSON.parse(h.sql(`select data from labs where id='${lid}'`)[0].data);
  const inv = async (teeth, o) => { const lid = await mk(teeth, o); await M5('inv', { lid }); return lid };
  const edit = (lid, x) => M5('edit', { lid, x });

  await blk(async () => { /* 6.1 */
    const lid = await inv(T3), i = row(lid); ok(i.total === 3000000, 'setup: 3 teeth', i);
    await M5('invSet', { id: i.id, lines: i.L.concat([{ t: 'اضافه', q: 1, p: 500000, u: 'item' }]), disc: 300000, note: '' }); ok(row(lid).total === 3200000, 'extra line and discount', row(lid));
    await edit(lid, { pon: ['UR5'] }); let n = row(lid); ok(n.total === 3200000 && n.L.length === 2 && n.disc === 300000, 'a pontic mark changes no amount', n);
    await edit(lid, { teeth: T4 }); n = row(lid); ok(n.total === 4200000 && n.L.length === 2 && n.L[0].q === 4 && n.disc === 300000, 'one more tooth: only the own line follows the teeth', n);
    await edit(lid, { wtid: w3 }); n = row(lid); ok(n.total === 12200000 && n.L[0].p === 3000000 && n.L[1].amt === 500000 && n.disc === 300000, 'another work type: own line from the price list, the rest stays', n);
    await M5('mset', { id: n.id, note: 'یادداشت' }); ok(row(lid).total === 12200000 && row(lid).disc === 300000, 'a note in the ledger keeps the typed discount', row(lid));
    await M5('inv', { lid, force: 1 }); n = row(lid); ok(n.L.length === 1 && n.total === 12000000, 'the button «from the price list» still starts over', n); });
  await blk(async () => { /* 6.2, 6.3 */
    const lid = await inv(T3.slice(0, 2)), i = row(lid); await M5('mset', { id: i.id, sum: 1500000, dpct: 0 }); ok(row(lid).total === 1500000, 'typed amount');
    await M5('mset', { id: i.id, note: 'توافقی' }); ok(row(lid).total === 1500000 && row(lid).note === 'توافقی', 'a note changes no money', row(lid));
    await M5('mset', { id: i.id, matinfo: 'زیرکونیا' }); ok(row(lid).total === 1500000, 'material info changes no money', row(lid));
    let r = await edit(lid, { pon: ['UR5'] }); ok(row(lid).total === 1500000 && !r.warn, 'a pontic mark keeps the typed amount', [r, row(lid)]);
    r = await edit(lid, { teeth: T3 }); ok(row(lid).total === 1500000 && /دستی/.test(r.warn || ''), 'other teeth: kept, and the user is told', [r, row(lid)]);
    await M5('mset', { id: i.id, dpct: 10 }); ok(row(lid).total === 1350000, 'percent on the typed amount', row(lid)); await M5('mset', { id: i.id, dpct: 0 }); ok(row(lid).total === 1500000, 'percent taken off', row(lid));
    await M5('mset', { id: i.id, p: 1100000, q: 3, mat: 100000, dpct: 0 }); ok(row(lid).total === 3400000, 'a new unit price counts the row again', row(lid));
    await edit(lid, { teeth: T4 }); ok(row(lid).total === 4500000, 'then the amount follows the teeth with the agreed price', row(lid)); });
  await blk(async () => { /* 6.1: the units split over two lines; an order divided into parts after its row was made */
    const lid = await inv(T3), i = row(lid), a = i.L[0], q = () => row(lid).L.map(x => x.q).join() + ':' + row(lid).total; await M5('invSet', { id: i.id, lines: [Object.assign({}, a, { q: 2 }), Object.assign({}, a, { t: 'توافقی', q: 1, p: 800000 })], disc: 0, note: '' });
    await edit(lid, { pon: ['UR5'] }); ok(q() === '2,1:2800000', 'split units: a pontic mark changes nothing', q()); await edit(lid, { teeth: T4 }); ok(q() === '3,1:3800000', 'one more tooth is counted once', q());
    await edit(lid, { teeth: T3 }); ok(q() === '2,1:2800000', 'and taken off once', q()); await edit(lid, { wtid: w3 }); ok(q() === '2,1:6800000', 'another work type does not count the split unit twice', q());
    const l2 = await inv(['UR5', 'UR4', 'LL1']), j = row(l2); await M5('invSet', { id: j.id, lines: j.L.concat([{ t: 'اضافه', q: 1, p: 500000, u: 'item' }]), disc: 300000, note: '' });
    h.sql(`update labs set st='redo' where id='${l2}'`); await h.must('lab', 'labStart', { lid: l2, parts: [{ wt: w1, teeth: ['UR5', 'UR4'] }, { wt: w1, teeth: ['LL1'] }] });
    let r = await edit(l2, { pon: ['UR5'] }); ok(rows(l2).length === 2 && /۳٬۲۰۰٬۰۰۰/.test(r.warn || ''), 'the row of the undivided order is replaced: the user is told its amount', [r, rows(l2)]);
    const [x, y] = rows(l2); await M5('mset', { id: x.id, sum: 1500000, dpct: 0 }); await M5('mset', { id: y.id, sum: 700000, dpct: 0 }); r = await edit(l2, { wtid: w3 }); ok(/۱٬۵۰۰٬۰۰۰/.test(r.warn || '') && /۷۰۰٬۰۰۰/.test(r.warn || ''), 'typed totals of two parts: both old amounts are told', r); });
  await blk(async () => { /* 6.4 */
    const n = () => h.sql(`select count(*) n, coalesce(sum(amount),0) s from lab_pay where del=0`)[0], lid = await inv(T3);
    const p = { acct, amount: 5000000, type: 'card', sendId: uuid() }, [a, b] = await Promise.all([L5('pay6', p), L5('pay6', p)]); const c = await L5('pay6', p); ok(a.ok && b.ok && c.ok && n().n === 1 && n().s === 5000000, 'the same payment three times is one payment', n());
    await L5('pay6', Object.assign({}, p, { sendId: uuid() })); ok(n().n === 2, 'a new form is a new payment', n());
    const m = { lid, acct, p: 200000, q: 1, note: 'دستی', sendId: uuid() }; await L5('madd', m); await L5('madd', m); ok(rows(lid).filter(x => x.kind === 'manual').length === 1, 'one manual row', rows(lid).length);
    const f = { acct, ids: [row(lid).id], title: 'ف', sendId: uuid() }, f1 = await L5('facMake', f), f2 = await L5('facMake', f); ok(f1.ok && f2.ok && f1.id === f2.id, 'a repeated invoice returns the first one', [f1, f2]);
    const l4 = await mk(T4), s0 = steps(l4)[0]; await h.must('lab', 'labStep', { lid: l4, sid: s0.id, op: 'accept' }); const q = { lid: l4, sid: s0.id, n: 1, sendId: uuid() }; await L5('perf', q); await L5('perf', q); ok(steps(l4)[0].dc === 1, 'a repeated performance counts once', steps(l4)[0]); });
  await blk(async () => { /* 6.5 */
    const P = (a, b) => [{ wt: a, teeth: ['UR5', 'UR4'] }, { wt: b, teeth: ['LL1'] }];
    const lid = await inv(T3.slice(0, 2).concat(['LL1']), { parts: P(w1, w1) }), tot = () => rows(lid).map(r => r.total).sort().join(); ok(tot() === '1000000,2000000', 'setup: parts', tot());
    await edit(lid, { wtid: w3 }); const d = data(lid); ok(tot() === '3000000,6000000' && d.parts.every(p => p.wtid === w3 && p.wt === 'کار سه') && d.wtid === w3, 'the parts and their rows take the new work type', [tot(), d.parts]);
    const l2 = await inv(T3.slice(0, 2).concat(['LL1']), { parts: P(w1, w3) }), b0 = JSON.stringify(rows(l2)), r = await L5('edit', { lid: l2, x: { wtid: w3, name: 'نام دیگر' } });
    ok(r.ok === false && /نوع کار/.test(r.error) && JSON.stringify(rows(l2)) === b0 && data(l2).wtid === w1, 'parts with different work types: refused, nothing saved', r); });
  await blk(async () => { /* 6.6 */
    const dc = () => steps(lid)[0], lid = await mk(T4), sid = steps(lid)[0].id;
    const doit = async n => { const s = steps(lid)[0]; if (s.st === 'pend') await h.must('lab', 'labStep', { lid, sid, op: 'accept' }); return M5('perf', { lid, sid, n }) };
    await doit(4); ok(dc().st === 'done', 'setup: 4 of 4', dc()); await h.must('lab', 'labStep', { lid, sid, op: 'reopen', text: 'اصلاح' });
    let r = await doit(1); ok(r.dc === 1 && dc().st === 'acc', 'sent back: 1 of 4 leaves the step open', r); await doit(3);
    await h.must('lab', 'labStep', { lid, sid, op: 'goto', uid }); r = await doit(1); ok(r.dc === 1 && dc().st === 'acc', 'back to an earlier stage counts from 0', r); await doit(3);
    h.sql(`update labs set st='redo' where id='${lid}'`); await h.must('lab', 'labStart', { lid, from: 0, wt: '', proc: '' }); r = await doit(1); ok(r.dc === 1 && dc().st === 'acc', 'a redo from a stage counts from 0', r); });
  await blk(async () => { /* 6.7 */
    const outs = async lid => (await M5('outs', { st: 'out' })).items.filter(x => x.lid === lid).length, lid = await mk(T3), s = steps(lid)[1]; await M5('out', { lid, sid: s.id, co: 'شرکت آزمون' }); ok(await outs(lid) === 1, 'setup: outside');
    await M5('reproc', { lid, proc: proc2, start: 0 }); const lg = JSON.parse(h.sql(`select log from labs where id='${lid}'`)[0].log).slice(-1)[0].note; ok(await outs(lid) === 0 && data(lid).outs[s.id].st === 'back' && /شرکت آزمون/.test(lg), 'a removed step is not outside any more; the history says so', [data(lid).outs, lg]);
    const s2 = steps(lid)[0]; await M5('out', { lid, sid: s2.id, co: 'شرکت آزمون' }); await M5('finishAll', { lid }); ok(await outs(lid) === 0, 'all steps completed');
    const l2 = await mk(T3), z = steps(l2)[0]; await M5('out', { lid: l2, sid: z.id, co: 'شرکت آزمون' }); h.sql(`update labs set st='redo' where id='${l2}'`); await h.must('lab', 'labStart', { lid: l2, wt: w1, proc }); ok(await outs(l2) === 0 && steps(l2).length === 2, 'a full restart', data(l2).outs);
    const l3 = await mk(T3), s3 = steps(l3)[0]; await M5('out', { lid: l3, sid: s3.id, co: 'شرکت آزمون' }); await h.must('lab', 'labStep', { lid: l3, sid: s3.id, op: 'skip', text: 'لازم نیست' }); ok(await outs(l3) === 0, 'a skipped step', data(l3).outs);
    const l4 = await mk(T3); await M5('out', { lid: l4, sid: steps(l4)[1].id, co: 'شرکت آزمون' }); h.sql(`update labs set st='redo' where id='${l4}'`); await h.must('lab', 'labStart', { lid: l4, parts: [{ wt: w1, teeth: ['UR5', 'UR4'] }, { wt: w1, teeth: ['UR3'] }] }); ok(await outs(l4) === 0 && /شرکت آزمون/.test(h.sql(`select log from labs where id='${l4}'`)[0].log), 'a start in parts', data(l4).outs);
    const p3 = (await h.must('lab', 'labDefs', { op: 'proc', x: { name: 'پروسه سه', steps: [dep[0], dep[1], dep[0]] } })).id, l5 = await mk(T3); await M5('reproc', { lid: l5, proc: p3, start: 0 }); const z5 = steps(l5); await M5('out', { lid: l5, sid: z5[1].id, co: 'شرکت آزمون' });
    await M5('deptChange', { lid: l5, sid: z5[0].id, dept: dep[1].d, mode: 'replace', cont: z5[2].idx }); ok(await outs(l5) === 0 && steps(l5)[1].st === 'skip', 'steps skipped by a department change', [data(l5).outs, steps(l5)]); });
  await blk(async () => { /* 6.8 */
    const a2 = (await M5('acctSave', { x: { name: 'مرکز ماه', kind: 'clinic', plist: pl } })).id, l1 = await inv(T3.slice(0, 1)), l2 = await inv(T3.slice(0, 2));
    h.sql(`update lab_inv set acct='${a2}', day='2026-11-10' where lab='${l1}'`); h.sql(`update lab_inv set acct='${a2}', day='2026-11-25' where lab='${l2}'`);
    const r = await M5('agg', { acct: a2, by: 'month' }); ok(r.items.map(x => [x.k, x.n, x.sum].join(':')).join() === '1405/09:1:2000000,1405/08:1:1000000', 'one row for each Jalali month, the newest first', r.items); });
} catch (e) { bad++; console.log('ERR', e.stack.slice(0, 600)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
