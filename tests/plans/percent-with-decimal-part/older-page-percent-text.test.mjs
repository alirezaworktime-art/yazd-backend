// older-page-percent-text.test.mjs (server only): the final confirmation sent by an older page with a percent it misread. That page keeps the typed text
// («۲/۵», «۲٫۵», «2,5») and reads it as 25, so it sends a total with ten times the discount, or option 3 with 75% cash for 7.5%. The server refuses such a
// confirmation with a text the present page knows, and records nothing. The plain text the present page writes («2.5») is accepted, a draft is only stored, and
// a stored plan is not counted again. A percent above 100 (the whole plan off, or option 3 with its default 70) and 0 in option 3 are refused as well, as the
// present page does at its button.
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const row = id => { const x = h.sql(`select status, total, data from plans where id='${id}'`)[0]; return { status: x.status, total: Number(x.total), d: JSON.parse(x.data) } };
const REFUSAL = 'این صفحه قدیمی است و درصد این طرح را اشتباه می‌خواند؛ صفحه را تازه کنید و طرح را دوباره باز و ثبت کنید.';
/* the recorded request of the real page (a plan of 51,000,000: surgery part 30,000,000, prosthesis part 21,000,000), with the terms an older page would send */
const request = (id, nm, pay, total) => { const q = JSON.parse(JSON.stringify(A.REC.confirm[0].req).split(A.REC.queueAdd[0].req.id).join(id).split('رضا آزمایشی').join(nm)); delete q.action;
  q.record.data.updatedAt = new Date(Date.now() + 1000).toISOString(); q.sendId = A.uuid(); q.next = 'book'; q.record.data._v = row(id).d.updatedAt; Object.assign(q.record.data.pay, pay); if (total) q.record.total = total; return q };
const plan = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.must('consultant', 'queueOpen', { id }); return id };
const G = 51000000, off = { gdm: 'p', gdw: 'c', gdwhy: 'آزمایش' };
try {
  // ---- «تخفیف کلی» in percent
  for (const v of ['۲/۵', '۲٫۵', '2,5', '2/5', '۲،۵']) { const id = await plan('بیمار درصد'), was = row(id), j = await h.call('consultant', 'confirm', request(id, 'بیمار درصد', { ...off, gdv: v, gdAmt: '12750000' }, G - 12750000)), r = row(id);
    ok(j.ok === false && j.error === REFUSAL && r.status === was.status && r.total === was.total && r.d.updatedAt === was.d.updatedAt, `«${v}» as the general discount percent: the confirmation is refused, nothing recorded`, { j, st: r.status, t: r.total }) }
  for (const [v, d] of [['2.5', 1275000], ['۲.۵', 1275000], ['25', 12750000], ['۲۵٪', 12750000], ['', 0]]) { const id = await plan('بیمار درصد'), j = await h.call('consultant', 'confirm', request(id, 'بیمار درصد', { ...off, gdv: v, gdAmt: d ? String(d) : '' }, G - d)), r = row(id);
    ok(j.ok && r.status === 'confirmed' && r.total === G - d && r.d.pay.gdv === v, `«${v}» is a plain percent: confirmed with ${G - d}`, { j, st: r.status, t: r.total }) }
  { const id = await plan('بیمار تومان'), j = await h.call('consultant', 'confirm', request(id, 'بیمار تومان', { gdm: 'a', gdw: 'c', gdwhy: 'آزمایش', gdv: '1,275,000', gdAmt: '1275000' }, G - 1275000)), r = row(id);
    ok(j.ok && r.status === 'confirmed' && r.total === G - 1275000, 'a discount in toman keeps its thousands separators', { j, t: r.total }) }

  // ---- the cash percent of option 3
  for (const v of ['7/5', '۶۲/۵', '۶۲٫۵', '62,5']) { const id = await plan('بیمار گزینه سه'), was = row(id), j = await h.call('consultant', 'confirm', request(id, 'بیمار گزینه سه', { opt: '3', c3: v })), r = row(id);
    ok(j.ok === false && j.error === REFUSAL && r.status === was.status && r.d.updatedAt === was.d.updatedAt, `option 3 with «${v}»: the confirmation is refused, nothing recorded`, { j, st: r.status }) }
  for (const v of ['7.5', '62.5', '۸۰', '']) { const id = await plan('بیمار گزینه سه'), j = await h.call('consultant', 'confirm', request(id, 'بیمار گزینه سه', { opt: '3', c3: v })), r = row(id);
    ok(j.ok && r.status === 'confirmed' && r.d.pay.c3 === v && r.total === G, `option 3 with «${v}»: confirmed`, { j, st: r.status }) }
  // ---- a percent the count takes for another one
  for (const [v, pay, total] of [['150', { ...off, gdv: '150', gdAmt: '51000000' }, 0], ['۱۰۰.۵', { ...off, gdv: '۱۰۰.۵', gdAmt: '51000000' }, 0], ['625', { opt: '3', c3: '625' }, G], ['0', { opt: '3', c3: '0' }, G]]) { const id = await plan('بیمار درصد بزرگ'), was = row(id), q = request(id, 'بیمار درصد بزرگ', pay, total); q.record.total = total; const j = await h.call('consultant', 'confirm', q), r = row(id);
    ok(j.ok === false && j.error === REFUSAL && r.status === was.status && r.total === was.total && r.d.updatedAt === was.d.updatedAt, `«${v}» as ${pay.opt ? 'the cash percent of option 3' : 'the general discount percent'}: the confirmation is refused, nothing recorded`, { j, st: r.status, t: r.total }) }
  { const id = await plan('بیمار صد درصد'), q = request(id, 'بیمار صد درصد', { ...off, gdv: '100', gdAmt: '51000000' }); q.record.total = 0; const j = await h.call('consultant', 'confirm', q); ok(j.ok && row(id).status === 'confirmed' && row(id).total === 0, '100 is a percent: confirmed', j) }

  /* a text left in a box that is not in use is no percent of the plan */
  { const id = await plan('بیمار گزینه یک'), j = await h.call('consultant', 'confirm', request(id, 'بیمار گزینه یک', { opt: '1', c3: '7/5', gdm: 'a', gdv: '' })); ok(j.ok && row(id).status === 'confirmed', 'instalments (option 1) with a text left in the option 3 box: confirmed', j) }
  { const id = await plan('بیمار نقد کامل'), j = await h.call('consultant', 'confirm', request(id, 'بیمار نقد کامل', { opt: '3', c3: '7/5', mode: 'cash', cs: '100', cp: '100' })); ok(j.ok && row(id).status === 'confirmed', '«نقد کامل» with a text left in the option 3 box: confirmed', j) }

  // ---- a draft is only stored; its confirmation is what is refused
  { const id = await plan('بیمار پیش‌نویس'), q = request(id, 'بیمار پیش‌نویس', { ...off, gdv: '۲/۵' }, G - 12750000); q.record.status = 'draft'; delete q.next;
    const j = await h.call('consultant', 'save', { record: q.record }); ok(j.ok && row(id).d.pay.gdv === '۲/۵' && row(id).status !== 'confirmed', 'a draft saved with «۲/۵» is stored as a draft', j);
    const j2 = await h.call('consultant', 'confirm', request(id, 'بیمار پیش‌نویس', { ...off, gdv: '۲/۵', gdAmt: '12750000' }, G - 12750000)); ok(j2.ok === false && j2.error === REFUSAL && row(id).status !== 'confirmed', 'and its confirmation with that text is refused', j2) }

  // ---- a plan agreed with such a text before: not counted again; confirming it again needs the percent typed again
  { const id = await plan('بیمار توافق قبلی'); await h.must('consultant', 'confirm', request(id, 'بیمار توافق قبلی', { ...off, gdv: '25', gdAmt: '12750000' }, G - 12750000));
    { const d = row(id).d; d.pay.gdv = '۲/۵'; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`) } const was = row(id);
    const g = await h.call('staff', 'get', { id }); ok(g.ok !== false && Number(g.total) === G - 12750000 && g.data.pay.gdv === '۲/۵', 'the stored plan is read as it was agreed: the same total and text', { t: g.total, gdv: g.data && g.data.pay && g.data.pay.gdv });
    const j = await h.call('consultant', 'confirm', request(id, 'بیمار توافق قبلی', { ...off, gdv: '۲/۵', gdAmt: '12750000' }, G - 12750000)), r = row(id);
    ok(j.ok === false && j.error === REFUSAL && r.total === was.total && r.d.updatedAt === was.d.updatedAt, 'confirming it again with the old text is refused and changes nothing', { j, t: r.total }) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
