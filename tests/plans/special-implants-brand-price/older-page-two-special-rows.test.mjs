// older-page-two-special-rows.test.mjs (server only): a plan sent by an older page with two «موارد خاص» rows on one tooth. That page prices the two rows by
// two rules, so the amount depends on their order; the present page gives the tooth one special price and says so with the total it sends (record.spone).
// From an older page the server refuses the final confirmation of such a plan, and every save of an agreed plan that gives a tooth its second row, with a text
// the present page knows; nothing is recorded. A plan agreed that way before stays as it is, a draft is only stored, and a plan not agreed yet does not keep
// the mark of a count that page did not make.
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const row = id => { const x = h.sql(`select status, total, data from plans where id='${id}'`)[0]; return { status: x.status, total: Number(x.total), d: JSON.parse(x.data) } };
const REFUSAL = 'این صفحه قدیمی است و دو مورد خاص روی یک دندان را دو بار حساب می‌کند؛ صفحه را تازه کنید و طرح را دوباره باز و ثبت کنید.';
const R = (k, b) => ({ k, b, d: '', l: '' }), TWO = [R('UR6', 'زایگوما'), R('UR6', 'روت')], ONE = [R('UR6', 'زایگوما'), R('LR6', 'روت')];
/* the recorded request of the real page (implants on UR6 and LR6), with the special rows and marks of the case; `mark` is what a page that knows the rule sends */
const request = (id, nm, imp, total, mark) => { const q = JSON.parse(JSON.stringify(A.REC.confirm[0].req).split(A.REC.queueAdd[0].req.id).join(id).split('رضا آزمایشی').join(nm)); delete q.action;
  q.record.data.updatedAt = new Date(Date.now() + 1000).toISOString(); q.sendId = A.uuid(); q.next = 'book'; q.record.data._v = row(id).d.updatedAt;
  const I = q.record.data.s.imp; I.sp = imp.sp; I.ip = { ...I.ip, m43: '1', spz: '35,000,000', ...(imp.ip || {}) }; if (total) q.record.total = total; if (mark) q.record.spone = 1; return q };
const plan = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.must('consultant', 'queueOpen', { id }); return id };
const store = (id, d) => h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`);
const G = 51000000, T2 = 89000000 /* any amount the page sends: the server stores the total of a confirmation as sent */;
try {
  // ---- the final confirmation
  { const id = await plan('بیمار دو ردیف'), was = row(id), j = await h.call('consultant', 'confirm', request(id, 'بیمار دو ردیف', { sp: TWO }, T2)), r = row(id);
    ok(j.ok === false && j.error === REFUSAL && r.status === was.status && r.total === was.total && r.d.updatedAt === was.d.updatedAt, 'an older page confirms two special rows on one tooth: refused, nothing recorded', { j, st: r.status, t: r.total }) }
  { const id = await plan('بیمار دو ردیف'), j = await h.call('consultant', 'confirm', request(id, 'بیمار دو ردیف', { sp: TWO.slice().reverse() }, T2));
    ok(j.ok === false && j.error === REFUSAL && row(id).status !== 'confirmed', 'the same in the other order', j) }
  { const id = await plan('بیمار صفحه تازه'), j = await h.call('consultant', 'confirm', request(id, 'بیمار صفحه تازه', { sp: TWO, ip: { spone: '1' } }, T2, 1)), r = row(id);
    ok(j.ok && r.status === 'confirmed' && r.total === T2 && r.d.s.imp.ip.spone === '1' && r.d.s.imp.sp.length === 2, 'the present page (it says it counts one price per tooth): confirmed, the mark stays with the plan', { j, st: r.status, ip: r.d.s.imp.ip }) }
  { const id = await plan('بیمار یک ردیف'), j = await h.call('consultant', 'confirm', request(id, 'بیمار یک ردیف', { sp: ONE }, T2)), r = row(id);
    ok(j.ok && r.status === 'confirmed' && r.total === T2 && !r.d.s.imp.ip.spone, 'an older page, one row for each tooth: confirmed as sent, without the mark', { j, st: r.status }) }
  { const id = await plan('بیمار دندان دیگر'), j = await h.call('consultant', 'confirm', request(id, 'بیمار دندان دیگر', { sp: [R('UL3', 'زایگوما'), R('UL3', 'روت')] }, G));
    ok(j.ok && row(id).status === 'confirmed', 'two rows on a tooth that has no implant in the plan are not priced: confirmed', j) }
  { const id = await plan('بیمار بدون نشان'), j = await h.call('consultant', 'confirm', request(id, 'بیمار بدون نشان', { sp: TWO, ip: { m43: '' } }, G));
    ok(j.ok && row(id).status === 'confirmed', 'a plan whose special rows are not priced (no mark of that): confirmed', j) }
  { const id = await plan('بیمار طرح دوم'), q = request(id, 'بیمار طرح دوم', { sp: [] }, G); const S2 = JSON.parse(JSON.stringify(q.record.data.s)); S2.imp.sp = TWO; q.record.data.alt = { mode: 'full', text: '' }; q.record.data.s2 = S2; q.record.data.sx = [JSON.parse(JSON.stringify(S2))];
    const j = await h.call('consultant', 'confirm', q); ok(j.ok === false && j.error === REFUSAL && row(id).status !== 'confirmed', 'two rows on one tooth in the second plan: refused too', j) }

  // ---- a plan not agreed yet is only stored, without the mark of a count that page did not make
  { const id = await plan('بیمار پیش‌نویس'), q = request(id, 'بیمار پیش‌نویس', { sp: TWO, ip: { spone: '1' } }, T2); q.record.status = 'draft'; delete q.next; const S2 = JSON.parse(JSON.stringify(q.record.data.s)); q.record.data.alt = { mode: 'full', text: '' }; q.record.data.s2 = S2; q.record.data.sx = [JSON.parse(JSON.stringify(S2))];
    const j = await h.call('consultant', 'save', { record: q.record }), r = row(id);
    ok(j.ok && r.status !== 'confirmed' && r.d.s.imp.sp.length === 2 && !r.d.s.imp.ip.spone && !r.d.s2.imp.ip.spone && !r.d.sx[0].imp.ip.spone && r.d.s.imp.ip.m43 === '1', 'a draft saved by an older page is stored, and loses the mark it carried along (every plan of it)', { j, ip: r.d.s.imp.ip, ip2: r.d.s2 && r.d.s2.imp.ip });
    const q2 = request(id, 'بیمار پیش‌نویس', { sp: TWO, ip: { spone: '1' } }, T2, 1); q2.record.status = 'draft'; delete q2.next; const j2 = await h.call('consultant', 'save', { record: q2.record });
    ok(j2.ok && row(id).d.s.imp.ip.spone === '1', 'the present page saves it with the mark', { j2, ip: row(id).d.s.imp.ip }) }

  // ---- a plan agreed with two rows on one tooth before the rule (stored without the mark) stays as it is
  { const id = await plan('بیمار توافق قبلی'); await h.must('consultant', 'confirm', request(id, 'بیمار توافق قبلی', { sp: ONE }, T2));
    { const d = row(id).d; d.s.imp.sp = TWO; delete d.s.imp.ip.spone; store(id, d) } const was = row(id);
    const q = request(id, 'بیمار توافق قبلی', { sp: TWO }, T2), j = await h.call('consultant', 'confirm', q), r = row(id);
    ok(j.ok && r.status === 'confirmed' && r.total === T2 && r.d.s.imp.sp.length === 2 && !r.d.s.imp.ip.spone, 'confirmed again by an older page: accepted, the same total, still without the mark', { j, t: r.total, was: was.total });
    const q2 = request(id, 'بیمار توافق قبلی', { sp: TWO.concat([R('LR6', 'زایگوما'), R('LR6', 'روت')]) }, T2 + 1000000); q2.record.status = 'modified'; delete q2.next; const b = row(id), j2 = await h.call('consultant', 'save', { record: q2.record }), r2 = row(id);
    ok(j2.ok === false && j2.error === REFUSAL && r2.total === b.total && r2.d.updatedAt === b.d.updatedAt, 'an older page gives another tooth of that agreed plan a second row: refused, nothing changed', { j2, t: r2.total }) }
  /* an agreed plan that has the mark was counted with one price per tooth: an older page cannot store its own count over it */
  { const id = await plan('بیمار توافق تازه'); await h.must('consultant', 'confirm', request(id, 'بیمار توافق تازه', { sp: TWO, ip: { spone: '1' } }, T2, 1)); const b = row(id);
    const q = request(id, 'بیمار توافق تازه', { sp: TWO, ip: { spone: '1' } }, T2 + 6500000); q.record.status = 'modified'; delete q.next; const j = await h.call('consultant', 'save', { record: q.record }), r = row(id);
    ok(j.ok === false && j.error === REFUSAL && r.total === b.total && r.d.s.imp.ip.spone === '1', 'a plan agreed with the mark, saved by an older page with its two rows: refused, total and mark unchanged', { j, t: r.total });
    const q2 = request(id, 'بیمار توافق تازه', { sp: ONE, ip: { spone: '1' } }, T2); q2.record.status = 'modified'; delete q2.next; const j2 = await h.call('consultant', 'save', { record: q2.record });
    ok(j2.ok && row(id).d.s.imp.ip.spone === '1', 'the same plan saved by an older page with one row for each tooth: stored, the mark of the agreed plan stays', { j2, ip: row(id).d.s.imp.ip }) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
