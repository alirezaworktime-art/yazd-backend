// refer-after-any-outcome.test.mjs: after every consultation outcome (not decided, other, declined) reception and the consultant take the consent and refer to the surgeon; the plan is the stored one, the payment gate is asked. Run: WORKER=<bundle> node refer-after-any-outcome.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A; const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const OLD = A.REC.queueAdd[0].req.id, J = v => JSON.parse(JSON.stringify(v)), sample = (id, nm) => JSON.parse(JSON.stringify(A.REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm));
const SIGN = 'data:image/png;base64,iVBORw0KGgo=';
const row = id => { const r = h.sql(`select status, queue, total, sign, data, lost, surg from plans where id='${id}'`)[0]; return Object.assign({}, r, { d: JSON.parse(r.data), back: ((JSON.parse(r.surg || '{}') || {}).fx7back) || null }) };
const open = (id, k) => h.sql(`select id from tasks where plan='${id}' and kind in (${k.map(x => `'${x}'`).join(',')}) and done=0`).length;
/* a patient after the consultation, not confirmed: to = '' (not decided), 'other', 'lost' */
const outcome = async (nm, to, change) => { const id = await h.add(nm); await h.plan(id, nm); const q = sample(id, nm), rec = q.record; await h.must('consultant', 'queueOpen', { id });
  rec.data._v = row(id).d.updatedAt; rec.data.updatedAt = new Date(Date.now() + 1000).toISOString(); rec.data.status = rec.status = 'draft'; if (change) change(rec);
  await h.must('consultant', 'undecided', { record: rec, reason: to === 'other' ? 'سایر' : 'قیمت بالاست', note: 'منتظر جواب خانواده', ...(to === 'other' ? { out: 'other' } : {}), sendId: uuid() });
  if (to === 'lost') await h.must('consultant', 'undecidedSet', { id, to: 'lost', reason: 'قیمت بالاست', note: 'منتظر جواب خانواده' }); return id };
/* what the page sends: the stored plan, its parts and the choices made on the consent page */
const page = (id, ch = {}) => { const r = row(id), d = J(r.d); d._v = r.d.updatedAt; Object.assign(d, ch.data || {}); d.pay = Object.assign({}, d.pay, ch.pay || {}); if (!d.parts) d.parts = { S: ch.total || r.total, P: 0 };
  return Object.assign({ record: { id, data: d, name: 'x', total: ch.total === undefined ? r.total : ch.total, jalali: '1405/10/05', healUnits: 1, exact: 2 }, sign: SIGN, fileName: 'a.pdf', next: 'today', sendId: uuid() }, ch.req || {}) };
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const lastConfirm = id => (h.sql(`select title, detail, role from events where plan='${id}' and kind='confirm' order by at desc limit 1`)[0]) || {};
try {
  for (const [to, word] of [['', 'مردد'], ['other', 'سایر'], ['lost', 'انصراف']]) for (const role of ['staff', 'consultant']) { const tag = word + ' / ' + role, id = await outcome('بیمار ' + word + ' ' + role, to), was = row(id);
    let r = await h.call(role, 'toSurgery', { id }); ok(!r.ok && r.consent === 1 && !/^ACK/.test(r.error), tag + ': a referral without a consent is refused and asks for the consent, not for money', r); ok(row(id).queue === (to === 'lost' ? 'lost' : 'undecided'), tag + ': the patient stays where he was', row(id).queue);
    r = await h.call(role, 'referralNeeds', { id }); ok(r.ok && r.need.sign && !r.need.plan, tag + ': the page is told what is missing', r);
    r = await h.call(role, 'confirmForReferral', page(id, { req: { sign: '' } })); ok(!r.ok && /امضا/.test(r.error) && row(id).status !== 'confirmed', tag + ': no signature, no confirm', r);
    const body = page(id); r = await h.call(role, 'confirmForReferral', body); let s = row(id); ok(r.ok && s.status === 'confirmed' && s.queue === 'done' && s.sign === SIGN && s.total === was.total, tag + ': signed → confirmed with the same amount', { r, q: s.queue, st: s.status, t: s.total, w: was.total });
    ok(JSON.stringify(s.d.s) === JSON.stringify(was.d.s) && s.d.brand === was.d.brand, tag + ': the plan itself is not touched'); ok(!open(id, ['fol1', 'fol4', 'fol3']) && open(id, ['book']) === 1, tag + ': the follow-up calls are closed; until the surgery he is in the booking list');
    const e = lastConfirm(id); ok(e.role === role && e.detail.includes('برای ارجاع به جراح') && e.detail.includes(word) && e.detail.includes('منتظر جواب خانواده'), tag + ': the history keeps the outcome and its reason', e);
    ok(h.sql(`select id from events where plan='${id}' and kind='undecided'`).length === 1, tag + ': the outcome line itself stays');
    const again = await h.call(role, 'confirmForReferral', body); ok(again.ok && h.sql(`select id from events where plan='${id}' and kind='confirm'`).length === 1, tag + ': the same signature sent twice is one confirm', again);
    r = await h.call(role, 'toSurgery', { id }); ok(!r.ok && (role === 'staff' ? /تسویه‌ی مالی/.test(r.error) : /^ACK\|/.test(r.error)) && row(id).queue === 'done', tag + ': then the payment is asked as always', r);
    await pay(id, was.total); r = await h.call(role, 'toSurgery', { id }); s = row(id); ok(r.ok && s.queue === 'surgery' && !open(id, ['book']), tag + ': paid → in the surgery cartable', { r, q: s.queue });
    r = await h.call(role === 'staff' ? 'staff' : 'surgery', 'fx5SurgCancel', { id, why: 'بیمار ترسید', reason: 'بیمار ترسید', sendId: uuid() }); s = row(id); ok(r.ok && s.queue === 'done' && open(id, ['book']) === 1, tag + ': no surgery that day → back to the booking list, not to the follow-ups', { r, q: s.queue }); }

  { const id = await outcome('بیمار هفتاد درصد', '', rec => { Object.assign(rec.data.pay, { mode: 'inst', opt: '3', c3: '', cs: '', cp: '', cash: '' }) }), T = row(id).total, P = row(id).d.parts, S = P ? P.S : T;
    await h.must('staff', 'confirmForReferral', page(id)); const S1 = row(id).d.parts.S; await pay(id, Math.round(S1 * .7) - 2000000); let r = await h.call('staff', 'toSurgery', { id }); ok(!r.ok && /تسویه/.test(r.error), '70% cash rule: less than 70% is refused', { r, S, S1 });
    await pay(id, 2000000); r = await h.call('staff', 'toSurgery', { id }); ok(r.ok, '70% cash rule: 70% of the surgery part is enough', r) }

  { const id = await outcome('بیمار قفل', ''), r0 = row(id); let r;
    for (const role of ['doctor', 'surgery', 'accountant', 'manager', 'lab', 'inventory']) { r = await h.call(role, 'confirmForReferral', page(id)); ok(!r.ok && row(id).status !== 'confirmed', role + ' cannot confirm for a referral', r) }
    r = await h.call('staff', 'confirm', page(id)); ok(!r.ok && row(id).status !== 'confirmed', 'reception has no ordinary confirm', r);
    r = await h.call('staff', 'confirm', Object.assign(page(id), { _referral: { outcome: 'x' }, referralConfirm: true, action2: 'confirmForReferral' })); ok(!r.ok && row(id).status !== 'confirmed', 'no field of the request opens it either', r);
    const p1 = page(id); p1.record.data.s.imp.sel = (p1.record.data.s.imp.sel || []).slice(1); r = await h.call('staff', 'confirmForReferral', p1); ok(!r.ok && /یکی نیست/.test(r.error), 'a tooth taken out of the plan is refused', r);
    const p2 = page(id); p2.record.data.s.imp.sel = (p2.record.data.s.imp.sel || []).concat('LL7'); r = await h.call('consultant', 'confirmForReferral', p2); ok(!r.ok && /یکی نیست/.test(r.error), 'a tooth added is refused', r);
    r = await h.call('staff', 'confirmForReferral', page(id, { total: Math.round(r0.total * .8) })); ok(!r.ok, 'reception cannot lower the amount', r);
    const p3 = page(id); p3.record.data._v = '2020-01-01T00:00:00.000Z'; r = await h.call('staff', 'confirmForReferral', p3); ok(!r.ok && r.stale, 'an older copy of the plan is refused', r);
    r = await h.call('staff', 'confirmForReferral', page(id, { data: { brand: 'sw' }, pay: { gdv: '50', gdm: 'p', disc: '90' } })); const s = row(id); ok(r.ok && s.d.brand === r0.d.brand && String(s.d.pay.gdv || '') === String(r0.d.pay.gdv || '') && String(s.d.pay.disc || '') === String(r0.d.pay.disc || ''), 'a brand or discount sent for a plan that has its own is ignored', { r, b: s.d.brand, p: s.d.pay }) }

  { const two = rec => { const s2 = J(rec.data.s); s2.imp.sel = (s2.imp.sel || []).slice(0, 1); rec.data.sx = [s2]; rec.data.s2 = s2; rec.data.alt = { mode: 'full', text: '' }; rec.data.brand = 'ref'; rec.data.pay = { opt: '1', n1: '', m2: '', n3: '', disc: '' } };
    const id = await outcome('بیمار انتخاب‌نکرده', '', two); let r = await h.call('staff', 'referralNeeds', { id }); ok(r.ok && r.need.plan && r.need.brand && r.need.pay, 'plan, brand and payment not chosen: all three are asked', r);
    const st = row(id), s2 = st.d.sx[0], go = (ch = {}, pick = 2) => h.call('staff', 'confirmForReferral', page(id, { total: 90000000, data: Object.assign({ s: s2, parts: { S: 90000000, P: 0 }, brand: 'it' }, ch.data || {}), pay: ch.pay || { mode: 'inst', opt: '3' }, req: pick ? { pick } : {} }));
    r = await go({}, 0); ok(!r.ok && /طرح را انتخاب/.test(r.error), 'the plan has to be picked', r); r = await go({ data: { brand: 'ref' } }); ok(!r.ok && /برند/.test(r.error), 'the brand has to be chosen', r); r = await go({ pay: { mode: '', opt: '' } }); ok(!r.ok && /روش پرداخت/.test(r.error), 'the payment has to be chosen', r);
    r = await go(); const s = row(id); ok(r.ok && s.d.brand === 'it' && s.d.pay.opt === '3' && s.total === 90000000 && s.d.alts && s.d.alts.pick === 2 && s.d.alts.plans.length === 2 && s.d.alt.mode === 'none', 'all chosen → confirmed; the other plan is kept', { r, b: s.d.brand, p: s.d.pay, t: s.total }) }

  { const nm = 'بیمار امضا نشده', id = await h.add(nm); await h.plan(id, nm); const q = sample(id, nm); delete q.action; q.next = 'book'; q.sign = ''; q.sendId = uuid(); await h.must('consultant', 'queueOpen', { id }); q.record.data._v = row(id).d.updatedAt; q.record.data.updatedAt = new Date(Date.now() + 1000).toISOString(); await h.must('consultant', 'confirm', q);
    const b = row(id); let r = await h.call('staff', 'toSurgery', { id }); ok(!r.ok && r.consent, 'confirmed without a signature: the consent page opens for reception', r);
    r = await h.call('staff', 'confirmForReferral', page(id, { total: 1, data: { brand: 'ir' } })); const s = row(id); ok(r.ok && s.sign && s.total === b.total && s.d.brand === b.d.brand && JSON.stringify(s.d.parts) === JSON.stringify(b.d.parts), 'an agreed plan only gets its signature; its amount stays', { r, t: s.total, w: b.total, p: s.d.parts, q: b.d.parts });
    await pay(id, 5000000); await h.must('staff', 'bookLost', { id, by: 'منشی' }); r = await h.call('consultant', 'referralNeeds', { id }); ok(r.ok && !r.need.sign && r.lost, 'declined after signing: the earlier signature may be used', r);
    await h.call('staff', 'ping', {}); r = await h.call('consultant', 'confirmForReferral', page(id, { req: { sign: '' } })); ok(r.ok && row(id).queue === 'done' && !open(id, ['paylost']) && open(id, ['book']) === 1, 'he comes back with it; the refund question is closed', { r, q: row(id).queue }) }

  { const id = await outcome('بیمار فقط پروتز', '', rec => { rec.data.h.pOnly = 1 }); let r = await h.call('staff', 'referralNeeds', { id }); ok(!r.ok && /پروتز/.test(r.error), 'prosthesis only: no referral to the surgeon', r);
    r = await h.call('staff', 'confirmForReferral', page(id)); ok(!r.ok && row(id).status !== 'confirmed', 'prosthesis only: no confirm by reception', r) }
  { const nm = 'بیمار نزد مشاور', id = await h.add(nm); let r = await h.call('staff', 'referralNeeds', { id }); ok(!r.ok && /پزشک/.test(r.error), 'the plan is still with the doctor: refused', r); await h.plan(id, nm); r = await h.call('staff', 'confirmForReferral', page(id)); ok(!r.ok && /مشاور/.test(r.error), 'still in the consultation: reception waits for the outcome', r) }
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
