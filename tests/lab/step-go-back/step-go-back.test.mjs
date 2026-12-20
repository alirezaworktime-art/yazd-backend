// step-go-back.test.mjs: «برگشت به مراحل قبلی» — labStep op 'goto' (API). Run: node scripts/run-test.mjs tests/lab/step-go-back/step-go-back.test.mjs
import * as A from '../../harness/audit/A.mjs';
const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const raw = async (pw, action, body = {}) => (await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: pw, ...body }) })).json();
const P = { R: 'recep-test-11', S: 'scan-test-111', A: 'design-test-1', B: 'make-test-b11', C: 'make-test-c11', D: 'finish-test-1', X: 'super-test-11' };
const KEEP = d => { const o = Object.assign({}, d); for (const k of ['cur', 'gos', 'rets', 'reop', 'back', 'backs', 'noauto', 'designer']) delete o[k]; return JSON.stringify(o) };
try {
  let D0 = await h.call('lab', 'labDefs', { op: 'get' });
  for (const d of D0.depts.filter(d => d.flags.upload)) await h.must('lab', 'labDefs', { op: 'dept', x: { id: d.id, name: d.name, active: true, sort: d.sort, flags: {} } });
  const mk = (name, pw, lab) => h.must('manager', 'userSave', { u: { name, role: 'lab', pw, lab } });
  await mk('پذیرش آزمایشی', P.R, { depts: [], recep: 1 }); await mk('اسکن آزمایشی', P.S, { depts: [101] }); await mk('طراح آزمایشی', P.A, { depts: [102], designer: 1 });
  await mk('ساخت ب', P.B, { depts: [103] }); await mk('ساخت ج', P.C, { depts: [103] }); await mk('پرداخت آزمایشی', P.D, { depts: [104] }); await mk('سرپرست آزمایشی', P.X, { depts: [], sup: 1 });
  D0 = await h.call('lab', 'labDefs', { op: 'get' }); const U = n => D0.staff.find(s => s.name === n).id;
  let r = await raw(P.R, 'lab4New', { id: '', name: 'نمونه', clinic: 'کلینیک نمونه', lid: A.uuid(), sendId: A.uuid(), order: { teeth: ['UR6', 'UR5'], shade: 'A2', note: 'یادداشت سفارش' } }); const lid = r.id;
  r = await raw(P.R, 'labStart', { lid, wt: 101, proc: '', from: '', designer: '', box: '', note: '', prio: '' }); ok(r.ok, 'reception starts the order', r);
  const O = async () => raw(P.R, 'labOrder', { lid }), S = async () => (await O()).steps;
  let st = await S();
  await raw(P.S, 'labStep', { lid, sid: st[0].id, op: 'quick' }); await raw(P.A, 'labStep', { lid, sid: st[1].id, op: 'quick', next: U('ساخت ج') });
  st = await S(); r = await raw(P.C, 'labStep', { lid, sid: st[2].id, op: 'accept' }); st = await S();
  ok(st[0].st === 'done' && st[1].st === 'done' && st[2].st === 'acc' && st[2].acc_by === U('ساخت ج'), 'setup: two stages done, the third in the hands of «ساخت ج»', st.map(s => s.st));
  const o0 = await O(), inv0 = h.sql(`select count(*) n, coalesce(sum(total),0) t from lab_inv where lab='${lid}'`)[0], f0 = h.sql(`select count(*) n from lab_file where lab='${lid}'`)[0].n, ret0 = h.sql(`select count(*) n from lab_ret where lab='${lid}'`)[0].n;
  // who may use it
  r = await raw(P.C, 'labStep', { lid, sid: st[0].id, op: 'goto', uid: U('اسکن آزمایشی') }); ok(!r.ok, 'the employee holding the work cannot send it to another stage', r);
  r = await raw(P.B, 'labStep', { lid, sid: st[0].id, op: 'goto', uid: U('اسکن آزمایشی') }); ok(!r.ok, 'another plain employee cannot either', r);
  r = await raw(P.R, 'labStep', { lid, sid: st[0].id, op: 'goto', uid: '' }); ok(!r.ok && /کارمند/.test(r.error), 'the employee is required', r);
  r = await raw(P.R, 'labStep', { lid, sid: st[0].id, op: 'goto', uid: 'nobody' }); ok(!r.ok, 'an unknown employee is refused', r);
  r = await raw(P.R, 'labStep', { lid, sid: st[2].id, op: 'goto', uid: U('ساخت ب') }); ok(!r.ok && /تغییر انجام‌دهنده/.test(r.error), 'the current stage itself is refused (that is «تغییر انجام‌دهنده»)', r);
  r = await raw(P.R, 'labStep', { lid, sid: st[4].id, op: 'goto', uid: U('پرداخت آزمایشی') }); ok(!r.ok, '«ارسال کار نهایی» cannot be chosen', r);
  // back, no reason (optional)
  r = await raw(P.R, 'labStep', { lid, sid: st[0].id, op: 'goto', uid: U('اسکن آزمایشی') }); ok(r.ok && r.dir === 'back', 'reception sends the work back to the first stage without a reason', r);
  let o = await O(); st = o.steps; const d = o.order.data;
  ok(st.slice(0, 4).every(s => s.st === 'pend' && !s.acc_by && !s.done_by) && st[0].asg === U('اسکن آزمایشی'), 'that stage and every later one wait again; the stage is referred to the chosen employee', st.map(s => [s.st, s.asg_name]));
  ok(o.order.st === 'making' && d.rets === 1 && d.reop && d.reop[st[0].id], 'order stays in the making; return counted and marked like «باز کردن دوباره»', { st: o.order.st, rets: d.rets, reop: d.reop });
  ok(h.sql(`select count(*) n from lab_ret where lab='${lid}' and kind='refresh'`)[0].n === ret0 + 1, 'one row in the returns report', null);
  const g = (d.gos || [])[0] || {};
  ok(g.dir === 'back' && g.by === 'پذیرش آزمایشی' && g.name === 'اسکن آزمایشی' && g.prev.length === 4 && g.prev[0].done === 'اسکن آزمایشی' && g.prev[1].done === 'طراح آزمایشی' && g.prev[2].acc === 'ساخت ج', 'who did what before is kept on the order', g);
  const lg = o.order.log.map(x => x.note).filter(x => /^برگشت کار از/.test(x || ''));
  ok(lg.length === 1 && /از «ساخت» \(در دست ساخت ج\) به مرحله‌ی «اسکن» — ارجاع به اسکن آزمایشی$/.test(lg[0]), 'history line: who, from which stage, to which stage and employee', lg);
  ok(h.sql(`select count(*) n from lab_ev where lab='${lid}' and act='reopen' and detail like '%ارجاع به اسکن آزمایشی%'`)[0].n === 1, 'supervision event written', null);
  ok(KEEP(d) === KEEP(o0.order.data), 'order sheet data (teeth, shade, note, …) unchanged', { a: KEEP(o0.order.data), b: KEEP(d) });
  // the path goes on from there
  r = await raw(P.S, 'labStep', { lid, sid: st[0].id, op: 'quick' }); ok(r.ok, 'the chosen employee does the stage again', r);
  st = await S(); ok(st[1].asg === U('طراح آزمایشی'), 'next stage goes on as before', st[1]);
  // forward, with a reason, by the supervisor's own account
  r = await raw(P.X, 'labStep', { lid, sid: st[3].id, op: 'goto', uid: U('پرداخت آزمایشی'), text: 'طراحی و ساخت قبلی درست است' }); ok(r.ok && r.dir === 'fwd', 'the supervisor jumps forward with a reason', r);
  o = await O(); st = o.steps;
  ok(st[1].st === 'skip' && st[2].st === 'skip' && /پرش به مرحله‌ی «پرداخت»/.test(st[1].note) && st[3].st === 'pend' && st[3].asg === U('پرداخت آزمایشی'), 'stages between become «رد شد»; the target goes to the chosen employee', st.map(s => [s.st, s.asg_name, s.note]));
  ok(h.sql(`select count(*) n from lab_ret where lab='${lid}'`)[0].n === ret0 + 1 && o.order.data.rets === 1, 'a jump forward is not a return', o.order.data.rets);
  ok(o.order.log.some(x => /^پرش کار از «طراحی» \(در دست طراح آزمایشی\) به مرحله‌ی «پرداخت» — ارجاع به پرداخت آزمایشی: طراحی و ساخت قبلی درست است$/.test(x.note || '')), 'history line of the jump with its reason', o.order.log.slice(-2));
  // back from the finished build
  r = await raw(P.D, 'labStep', { lid, sid: st[3].id, op: 'quick' }); ok(r.ok && r.all, 'last stage: ready to leave', r);
  st = await S(); r = await raw(P.R, 'labStep', { lid, sid: st[2].id, op: 'goto', uid: U('ساخت ب'), text: 'رنگ' }); ok(r.ok && r.dir === 'back', 'a finished build can go back too (to a skipped stage)', r);
  o = await O(); st = o.steps; ok(st[2].st === 'pend' && st[2].asg === U('ساخت ب') && st[3].st === 'pend' && st[4].st === 'pend' && st[1].st === 'skip' && !o.order.data.cur.all, 'from the chosen stage on it waits again; earlier ones stay', st.map(s => s.st));
  // nothing lost
  const inv1 = h.sql(`select count(*) n, coalesce(sum(total),0) t from lab_inv where lab='${lid}'`)[0], f1 = h.sql(`select count(*) n from lab_file where lab='${lid}'`)[0].n;
  ok(inv1.n === inv0.n && inv1.t === inv0.t && f1 === f0 && KEEP(o.order.data) === KEEP(o0.order.data) && (o.order.data.gos || []).length === 3, 'amounts, files and order data unchanged; three moves kept', { inv0, inv1, f0, f1 });
  // closed order
  r = await raw(P.X, 'lab5', { op: 'finishAll', lid }); ok(r.ok, 'complete all still works after the moves', r); r = await raw(P.R, 'labSet', { lid, st: 'ready', by: 'x' }); ok(r.ok, 'reception sends to the clinic', r);
  st = await S(); r = await raw(P.R, 'labStep', { lid, sid: st[0].id, op: 'goto', uid: U('اسکن آزمایشی') }); ok(!r.ok, 'an order that left the lab is refused', r);
} catch (e) { console.log('ERR', e && e.stack); bad++ } finally { h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
