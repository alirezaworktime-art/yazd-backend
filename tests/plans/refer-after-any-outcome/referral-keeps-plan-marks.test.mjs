// referral-keeps-plan-marks.test.mjs (server only): the consent and signature taken for a referral to the surgeon go on as a confirm of the stored plan. A plan with two «موارد خاص» rows
// on one tooth counted by the page of now (it says so: record.spone) is confirmed and keeps its mark; from an older page it is refused as at the final confirmation. The signature of a plan the
// patient agreed to before asks nothing about how its amounts were counted: two special rows, or a percent as an older page read it, stay as they are with the agreed amount.
// Run: WORKER=<bundle> node referral-keeps-plan-marks.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A; const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const OLD = A.REC.queueAdd[0].req.id, J = v => JSON.parse(JSON.stringify(v)), sample = (id, nm) => JSON.parse(JSON.stringify(A.REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm));
const row = id => { const r = h.sql(`select status, total, sign, data from plans where id='${id}'`)[0]; return { ...r, total: Number(r.total), d: JSON.parse(r.data) } };
const store = (id, d) => h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`);
const REFUSAL = 'این صفحه قدیمی است و دو مورد خاص روی یک دندان را دو بار حساب می‌کند؛ صفحه را تازه کنید و طرح را دوباره باز و ثبت کنید.';
const R = (k, b) => ({ k, b, d: '', l: '' }), TWO = [R('UR6', 'زایگوما'), R('UR6', 'روت')], SIGN = 'data:image/png;base64,iVBORw0KGgo=', T = 89000000;
/* the special rows and marks of the case on the recorded plan (implants on UR6 and LR6) */
const special = (d, ip) => { Object.assign(d.s.imp, { sp: TWO, ip: { ...d.s.imp.ip, m43: '1', spz: '35,000,000', ...ip } }); return d };
const undecided = async (nm, ip) => { const id = await h.add(nm); await h.plan(id, nm); const rec = sample(id, nm).record; await h.must('consultant', 'queueOpen', { id }); rec.data._v = row(id).d.updatedAt; rec.data.updatedAt = new Date(Date.now() + 1000).toISOString(); rec.data.status = rec.status = 'draft';
  special(rec.data, ip); rec.total = T; rec.data.parts = { S: T, P: 0 }; rec.spone = ip.spone ? 1 : undefined; await h.must('consultant', 'undecided', { record: rec, reason: 'قیمت بالاست', note: '', sendId: uuid() }); return id };
const agreed = async (nm, f) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const d = row(id).d; f(d); d.parts = { S: T, P: 0 }; store(id, d); h.sql(`update plans set total=${T}, sign='' where id='${id}'`); return id };
/* what the page sends: the stored plan, its parts and total, and the marks of the page */
const send = (id, marks, role = 'consultant') => { const r = row(id), d = J(r.d); d._v = r.d.updatedAt; if (!d.parts) d.parts = { S: r.total, P: 0 }; return h.call(role, 'confirmForReferral', { record: { id, data: d, name: 'x', total: r.total, jalali: '1405/10/05', healUnits: 1, exact: 2, ...marks }, sign: SIGN, fileName: 'a.pdf', next: 'today', sendId: uuid() }) };
try {
  for (const role of ['consultant', 'staff']) { const id = await undecided('بیمار دو ردیف ' + role, { spone: '1' }), r = await send(id, { spone: 1 }, role), s = row(id);
    ok(r.ok && s.status === 'confirmed' && s.total === T && s.d.s.imp.ip.spone === '1' && s.d.s.imp.sp.length === 2, role + ': two special rows on one tooth, the page of now: confirmed for the referral, the mark stays', { r, st: s.status, ip: s.d.s.imp.ip }) }
  { const id = await undecided('بیمار دو ردیف صفحه قدیمی', { spone: '1' }), r = await send(id, {}), s = row(id); ok(!r.ok && r.error === REFUSAL && s.status !== 'confirmed' && !s.sign, 'the same from an older page: refused, nothing recorded', { r, st: s.status }) }
  for (const [nm, ip] of [['with the mark', { spone: '1' }], ['without the mark', {}]]) for (const marks of [{ spone: 1 }, {}]) { const id = await agreed('بیمار توافق ' + nm, d => special(d, ip)), was = row(id), r = await send(id, marks), s = row(id);
    ok(r.ok && s.sign === SIGN && s.total === T && JSON.stringify(s.d.s.imp) === JSON.stringify(was.d.s.imp), 'an agreed plan with two special rows, ' + nm + (marks.spone ? '' : ', from an older page') + ': signed, plan and amount as they were', { r, sign: !!s.sign, t: s.total }) }
  for (const [nm, pay] of [['a general discount', { gdm: 'p', gdv: '2/5', gdwhy: 'آشنا' }], ['a cash percent of option 3', { mode: 'inst', opt: '3', cs: '', cp: '', c3: '7/5' }]]) { const id = await agreed('بیمار ' + nm, d => Object.assign(d.pay, pay)), was = row(id), r = await send(id, { spone: 1 }), s = row(id);
    ok(r.ok && s.sign === SIGN && s.total === T && s.d.pay.gdv === was.d.pay.gdv && s.d.pay.c3 === was.d.pay.c3, 'an agreed plan, ' + nm + ' written as an older page read it: signed, terms and amount as they were', { r, sign: !!s.sign, t: s.total, p: s.d.pay }) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
