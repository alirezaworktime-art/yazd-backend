// order-stage-changes.test.mjs: adding, deleting and making parallel a stage of a lab order (lab5 stageAdd / stageDel / stagePar, API). Run: node scripts/run-test.mjs tests/lab/order-stage-changes/order-stage-changes.test.mjs
import * as A from '../../harness/audit/A.mjs';
const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const raw = async (pw, action, body = {}) => (await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: pw, ...body }) })).json();
const P = { R: 'recep-test-11', S: 'scan-test-111', A: 'design-test-1', B: 'make-test-b11', C: 'make-test-c11', D: 'finish-test-1', X: 'super-test-11' };
const KEEP = d => { const o = Object.assign({}, d); for (const k of ['cur', 'gos', 'rets', 'reop', 'back', 'backs', 'noauto', 'designer', 'outs']) delete o[k]; return JSON.stringify(o) };
try {
  let D0 = await h.call('lab', 'labDefs', { op: 'get' });
  for (const d of D0.depts.filter(d => d.flags.upload)) await h.must('lab', 'labDefs', { op: 'dept', x: { id: d.id, name: d.name, active: true, sort: d.sort, flags: {} } });
  const mk = (name, pw, lab) => h.must('manager', 'userSave', { u: { name, role: 'lab', pw, lab } });
  await mk('پذیرش آزمایشی', P.R, { depts: [], recep: 1 }); await mk('اسکن آزمایشی', P.S, { depts: [101] }); await mk('طراح آزمایشی', P.A, { depts: [102], designer: 1 });
  await mk('ساخت ب', P.B, { depts: [103] }); await mk('ساخت ج', P.C, { depts: [103] }); await mk('پرداخت آزمایشی', P.D, { depts: [104] }); await mk('سرپرست آزمایشی', P.X, { depts: [], sup: 1 });
  D0 = await h.call('lab', 'labDefs', { op: 'get' }); const U = n => D0.staff.find(s => s.name === n).id;
  const mkOrder = async (start) => { const r = await raw(P.R, 'lab4New', { id: '', name: 'نمونه', clinic: 'کلینیک نمونه', lid: A.uuid(), sendId: A.uuid(), order: { teeth: ['UR6', 'UR5'], shade: 'A2', note: 'یادداشت سفارش' } }); const s = await raw(P.R, 'labStart', Object.assign({ lid: r.id }, start)); if (!s.ok) throw new Error(s.error); return r.id };
  const O = async lid => raw(P.R, 'labOrder', { lid }), S = async lid => (await O(lid)).steps, L5 = (pw, op, x) => raw(pw, 'lab5', Object.assign({ op }, x));
  const names = st => st.map(s => s.dname).join('،'), tidy = st => st.every((s, i) => s.idx === i), money = () => h.sql('select count(*) n, coalesce(sum(total),0) t from lab_inv')[0];
  const ev = (lid, act) => h.sql(`select count(*) n from lab_ev where lab='${lid}' and act='${act}'`)[0].n;
  const lid = await mkOrder({ wt: 101 }); let st = await S(lid), r; const o0 = await O(lid), m0 = money();
  ok(st.length === 5 && names(st).startsWith('اسکن،طراحی،ساخت،پرداخت،'), 'setup: five stages', names(st));
  // who may
  for (const [who, pw] of [['a plain employee', P.S], ['another plain employee', P.B]]) for (const op of ['stageAdd', 'stageDel', 'stagePar']) { r = await L5(pw, op, { lid, sid: st[2].id, at: 'after', dept: 103, on: 1 }); ok(!r.ok && r.m40, who + ' cannot ' + op, r) }
  r = await h.call('manager', 'lab5', { op: 'stageDel', lid, sid: st[2].id }); ok(!r.ok, 'a clinic role cannot change the stages', r);
  // add
  r = await L5(P.R, 'stageAdd', { lid, sid: st[2].id, at: 'after', dept: '' }); ok(!r.ok && /دپارتمان/.test(r.error), 'the department is required', r);
  r = await L5(P.R, 'stageAdd', { lid, sid: st[4].id, at: 'after', dept: 103 }); ok(!r.ok, 'nothing comes after «ارسال کار نهایی»', r);
  r = await L5(P.R, 'stageAdd', { lid, sid: st[1].id, at: 'after', dept: 105 }); ok(!r.ok, '«ارسال کار نهایی» is not added by hand', r);
  const v0 = (await raw(P.R, 'labList', {})).ver, sendId = A.uuid(); r = await L5(P.R, 'stageAdd', { lid, sid: st[2].id, at: 'after', dept: 104, note: 'لازم شد', sendId });
  const again = await L5(P.R, 'stageAdd', { lid, sid: st[2].id, at: 'after', dept: 104, note: 'لازم شد', sendId });
  st = await S(lid); ok(r.ok && !r.event && again.sid === r.sid && st.length === 6 && st[3].id === r.sid && st[3].dname === 'پرداخت' && st[3].st === 'pend' && tidy(st), 'reception adds a stage after «ساخت», numbers stay in order; the same send twice adds one', { r, again, n: names(st) });
  ok(ev(lid, 'stageAdd') === 1 && (await O(lid)).order.log.some(g => /^اضافه کردن مرحله‌ی «پرداخت» بعد از «ساخت» — لازم شد$/.test(g.note || '')), 'history line and one «نظارت» event', (await O(lid)).order.log.slice(-1));
  ok((await raw(P.R, 'labList', {})).ver !== v0, 'the version changes, so open pages refresh');
  await raw(P.S, 'labStep', { lid, sid: st[0].id, op: 'accept' });
  r = await L5(P.X, 'stageAdd', { lid, sid: st[0].id, at: 'before', dept: 103 }); st = await S(lid);
  ok(r.ok && st[0].id === r.sid && st[1].dname === 'اسکن' && st[1].st === 'pend' && st[1].asg === U('اسکن آزمایشی') && !st[1].acc_by && tidy(st), 'a stage before the one in hand: that one waits again, with the same person', st.map(s => [s.dname, s.st, s.asg_name]));
  ok((await O(lid)).order.data.cur.d === 'ساخت', 'the current stage is the new one', (await O(lid)).order.data.cur);
  // delete
  r = await L5(P.R, 'stageDel', { lid, sid: st[0].id }); st = await S(lid); ok(r.ok && names(st).startsWith('اسکن،طراحی،ساخت،پرداخت،پرداخت') && tidy(st) && ev(lid, 'stageDel') === 1, 'reception deletes a stage nobody started; numbers stay in order', names(st));
  await raw(P.S, 'labStep', { lid, sid: st[0].id, op: 'accept' }); r = await L5(P.R, 'stageDel', { lid, sid: st[0].id }); ok(!r.ok && /شروع شده/.test(r.error), 'a started stage is not deleted', r);
  await raw(P.S, 'labStep', { lid, sid: st[0].id, op: 'done' }); r = await L5(P.R, 'stageDel', { lid, sid: st[0].id }); ok(!r.ok && /تمام شده/.test(r.error), 'a finished stage is not deleted', r);
  r = await L5(P.R, 'stageAdd', { lid, sid: st[0].id, at: 'before', dept: 103 }); ok(!r.ok, 'nothing is added before a finished stage', r);
  await L5(P.R, 'out', { lid, sid: st[4].id, co: 'شرکت بیرونی' }); r = await L5(P.R, 'stageDel', { lid, sid: st[4].id }); let o = await O(lid);
  ok(r.ok && o.steps.length === 5 && o.order.data.outs[st[4].id].st === 'back' && /برگشت از برون‌سپاری/.test(o.order.log.slice(-1)[0].note), 'deleting a stage closes its outsourcing', { outs: o.order.data.outs, log: o.order.log.slice(-1) });
  // parallel
  st = await S(lid); r = await L5(P.R, 'stagePar', { lid, sid: st[0].id, on: 1 }); ok(!r.ok, 'the first stage has nothing before it', r);
  r = await L5(P.R, 'stagePar', { lid, sid: st[1].id, on: 1 }); ok(!r.ok && /تمام شده/.test(r.error), 'parallel with a finished stage is refused', r);
  r = await L5(P.R, 'stagePar', { lid, sid: st[4].id, on: 1 }); ok(!r.ok, '«ارسال کار نهایی» is never parallel', r);
  r = await L5(P.R, 'stagePar', { lid, sid: st[2].id, on: 1 }); st = await S(lid); ok(r.ok && st[1].grp > 0 && st[1].grp === st[2].grp && !st[3].grp, '«ساخت» parallel with «طراحی»', st.map(s => s.grp));
  r = await L5(P.R, 'stagePar', { lid, sid: st[3].id, on: 1 }); st = await S(lid); ok(r.ok && st[1].grp > 0 && st[1].grp === st[3].grp, 'a third stage joins the same group', st.map(s => s.grp));
  r = await L5(P.R, 'stagePar', { lid, sid: st[2].id, on: 0 }); st = await S(lid); ok(r.ok && !st[1].grp && st[2].grp > 0 && st[2].grp === st[3].grp, 'undo splits the group before that stage', st.map(s => s.grp));
  r = await L5(P.R, 'stagePar', { lid, sid: st[3].id, on: 0 }); st = await S(lid); ok(r.ok && st.every(s => !s.grp), 'undo of a pair leaves single stages', st.map(s => s.grp));
  await L5(P.R, 'stagePar', { lid, sid: st[2].id, on: 1 }); await raw(P.R, 'labStep', { lid, sid: st[2].id, op: 'assign', uid: U('ساخت ب') });
  r = await raw(P.B, 'labStep', { lid, sid: st[2].id, op: 'accept' }); ok(r.ok, 'the parallel stage starts while the one before it is open', r);
  r = await L5(P.R, 'stagePar', { lid, sid: st[2].id, on: 0 }); ok(!r.ok && /شروع شده/.test(r.error), 'undo is refused after the parallel stage started', r);
  r = await L5(P.R, 'stageAdd', { lid, sid: st[1].id, at: 'after', dept: 101 }); st = await S(lid); ok(r.ok && st[3].id === r.sid && st[2].st === 'acc', 'a stage added after one of two parallel stages comes after both', st.map(s => [s.dname, s.st, s.grp]));
  ok((await L5(P.R, 'stageDel', { lid, sid: r.sid })).ok, 'and can be deleted again');
  // deleting one of a pair
  await raw(P.B, 'labStep', { lid, sid: st[2].id, op: 'done' }); st = await S(lid); r = await L5(P.R, 'stageDel', { lid, sid: st[1].id }); st = await S(lid); ok(r.ok && st.every(s => !s.grp) && tidy(st), 'a pair with one deleted is no group any more', st.map(s => [s.dname, s.grp, s.st]));
  r = await L5(P.R, 'stageDel', { lid, sid: st[2].id }); ok(!r.ok && /تنها مرحله‌ی باقی‌مانده/.test(r.error), 'the last remaining stage is not deleted', r);
  // after everything is finished a stage can still be added; «ارسال کار نهایی» opens again and closes itself later
  r = await raw(P.D, 'labStep', { lid, sid: st[2].id, op: 'quick' }); ok(r.ok && r.all, 'all stages done', r);
  r = await L5(P.R, 'stageAdd', { lid, sid: st[2].id, at: 'after', dept: 104 }); o = await O(lid); ok(r.ok && !o.order.data.cur.all && o.steps[3].id === r.sid && o.steps[4].st === 'pend' && o.steps[3].asg === U('پرداخت آزمایشی'), 'a stage added at the end reopens the build and goes to the only person of its department', o.steps.map(s => [s.dname, s.st, s.asg_name]));
  r = await raw(P.D, 'labStep', { lid, sid: r.sid, op: 'quick' }); ok(r.ok && r.all, 'and the order is ready again after it', r);
  const m1 = money(); o = await O(lid); ok(m0.n === m1.n && m0.t === m1.t && KEEP(o.order.data) === KEEP(o0.order.data), 'no amount and nothing of the order sheet changed', { m0, m1 });
  // an order with parts: groups never meet, the other part keeps its stages
  const lp = await mkOrder({ parts: [{ wt: 101, teeth: ['UR6'], label: 'بخش یک' }, { wt: 101, teeth: ['UR5'], label: 'بخش دو' }] }); st = await S(lp);
  const part = p => st.filter(s => s.part === p), b0 = names(part('p2'));
  await L5(P.R, 'stagePar', { lid: lp, sid: part('p1')[2].id, on: 1 }); await L5(P.R, 'stagePar', { lid: lp, sid: part('p2')[2].id, on: 1 }); st = await S(lp);
  ok(part('p1')[1].grp > 0 && part('p1')[1].grp === part('p1')[2].grp && part('p2')[1].grp === part('p2')[2].grp && part('p1')[1].grp !== part('p2')[1].grp, 'each part has its own group number', st.map(s => [s.part, s.grp]));
  r = await L5(P.R, 'stageAdd', { lid: lp, sid: part('p1')[3].id, at: 'before', dept: 101 }); st = await S(lp); ok(r.ok && part('p1').length === 6 && part('p1')[3].id === r.sid && names(part('p2')) === b0 && tidy(st), 'a stage goes only into its own part', st.map(s => [s.part, s.idx, s.dname]));
  r = await raw(P.R, 'labStep', { lid: lp, sid: part('p2')[0].id, op: 'assign', uid: U('ساخت ب') }); r = await raw(P.B, 'labStep', { lid: lp, sid: part('p2')[0].id, op: 'accept' }); ok(r.ok, 'the other part goes on by itself', r);
  // closed order
  for (const s of await S(lp)) if (s.st === 'pend' && !s.asg && s.dept !== 105) await raw(P.R, 'labStep', { lid: lp, sid: s.id, op: 'assign', uid: U('ساخت ب') });
  r = await L5(P.X, 'finishAll', { lid: lp }); ok(r.ok, 'complete all still works', r); await raw(P.R, 'labSet', { lid: lp, st: 'ready', by: 'x' }); r = await L5(P.R, 'stageAdd', { lid: lp, sid: part('p1')[1].id, at: 'after', dept: 101 }); ok(!r.ok, 'an order that left the lab is refused', r);
} catch (e) { console.log('ERR', e && e.stack); bad++ } finally { h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
