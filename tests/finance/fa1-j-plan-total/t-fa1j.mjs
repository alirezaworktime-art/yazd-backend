// t-fa1j (server + page), work item fa1 J — audit integrity/1, balance/0, balance/5, integrity/4:
// reception's three changes of a confirmed plan (m50PayMode, pl10Brand, q7Plan) take only the total the server can redo; before / after in the
// history; «آخرین مبلغ پذیرفته‌شده» and the version follow; an older stale ctot is read right without rewriting the row.
// Run: WORKER=<bundle> node t-fa1j.mjs   (node scripts/run-test.mjs tests/finance/fa1-j-plan-total/t-fa1j.mjs)
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
let bad = 0; const PE = []; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); const OLD = REC.queueAdd[0].req.id;
const sub = (o, id, name) => JSON.parse(JSON.stringify(o).split(OLD).join(id).split('رضا آزمایشی').join(name));
const row = id => { const x = h.sql(`select status, total, data from plans where id='${id}'`)[0], d = JSON.parse(x.data); return { status: x.status, total: Number(x.total), ctot: d.ctot, ctotAt: d.ctotAt, v: d.updatedAt, pay: d.pay || {}, parts: d.parts || null, chg: d.fx4chg || null, q7t: d.q7t, brand: d.brand, d } };
const ver = id => row(id).v;
const bal = async id => (await h.call('consultant', 'get', { id })).bal;
const ev = (id, kind) => h.sql(`select title, detail from events where plan='${id}' and kind='${kind}' order by at`);
const aud = (id, action) => h.sql(`select info from audit where target='${id}' and action='${action}' order by rowid`).map(x => x.info);
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'p-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'مشاور', note: 'پیش' }, sendId: uuid() });
// consultant confirm through the API with a changed record (mut gets the request)
const cf = async (id, name, mut) => { const q = sub(REC.confirm[0].req, id, name); delete q.action; q.record.data.updatedAt = new Date(Date.now() + 1000).toISOString(); q.next = 'book'; q.sendId = uuid(); if (mut) mut(q); await h.must('consultant', 'queueOpen', { id }); q.record.data._v = ver(id); return h.call('consultant', 'confirm', q) };
// the doctor saves the confirmed plan with one more extraction tooth (no confirm): the plan gets an open edit (fx4chg), the total stays
const docEdit = async (id, name, extra) => { const q = sub(REC.confirm[0].req, id, name), cur = row(id).d; const rec = { id, name: q.record.name, nid: q.record.nid, total: 999, jalali: q.record.jalali, data: cur };
  rec.data.s.ext.sel = (rec.data.s.ext.sel || []).concat(['LL6']); rec.data._v = ver(id); rec.data.updatedAt = new Date(Date.now() + 5000).toISOString(); if (extra) extra(rec); await h.call('doctor', 'queueOpen', { id }); return h.call('doctor', 'save', { record: rec }) };
const mk = async name => { const id = await h.add(name); await h.plan(id, name); return id };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
try {
  // =========================================================== 1) m50PayMode
  { const name = 'نقدی الف', id = await mk(name); await h.confirm(id, name, 'book'); const r0 = row(id), g0 = await h.call('consultant', 'get', { id }), v0 = g0.data._v;
    ok(r0.total === 51000000 && r0.ctot === 51000000 && !!r0.ctotAt, 'a confirmed plan: total 51,000,000, accepted amount written with its time', { t: r0.total, ctot: r0.ctot, at: r0.ctotAt });
    await pay(id, 10000000);
    let r = await h.call('staff', 'm50PayMode', { id, mode: 'cash', total: 1, parts: { S: 1, P: 0 } });
    ok(r.ok === false && /حساب سرور/.test(r.error || '') && row(id).total === 51000000 && !row(id).pay.m50o, 'cash with total 1 is refused, nothing stored', r);
    r = await h.call('staff', 'm50PayMode', { id, mode: 'cash', total: 48450000, parts: { S: 30000000, P: 21000000 } });
    ok(r.ok === false && row(id).total === 51000000, 'cash with a total that is not the page discount (48,450,000) is refused', r);
    r = await h.call('staff', 'm50PayMode', { id, mode: 'cash', total: 48000000, parts: { S: 30000000, P: 21000000 } }); const r1 = row(id);
    ok(r.ok === true && r1.total === 48000000 && r1.pay.m50o && r1.parts.S + r1.parts.P === 48000000, 'cash with the page amount (51,000,000 less 5% rounded = 48,000,000) is stored', r);
    ok(r1.ctot === 48000000 && r1.ctotAt > r0.ctotAt, 'the accepted amount follows the new total', { ctot: r1.ctot, at: r1.ctotAt });
    ok(r1.v !== r0.v && r1.v > r0.v, 'the version of the plan moved', { before: r0.v, after: r1.v });
    const e1 = ev(id, 'm50PayMode'); ok(e1.length === 1 && /از 51000000 به 48000000/.test(e1[0].detail), 'history: total before and after', e1);
    const a1 = aud(id, 'm50PayMode'); ok(a1.length === 1 && /"from":51000000/.test(a1[0]) && /"to":48000000/.test(a1[0]), 'the change log carries the two amounts', a1);
    // integrity/4: the consultant's form, opened before reception's change, is refused
    const q = sub(REC.confirm[0].req, id, name); delete q.action; q.sendId = uuid(); q.next = ''; q.record.total = 51000000; q.record.data._v = v0; q.record.data.updatedAt = new Date(Date.now() + 2000).toISOString();
    r = await h.call('consultant', 'confirm', q); ok(r.ok === false && r.stale === 1 && row(id).total === 48000000 && !!row(id).pay.m50o, 'a consultant confirm from the form opened before the change is refused (stale); the discount stays', r);
    r = await h.call('consultant', 'save', { record: q.record }); ok(r.ok === false && r.stale === 1 && row(id).total === 48000000, 'the same for a consultant save', r);
    // balance/0: the next plan edit does not bring the old amount back
    const b1 = await bal(id); const s = await docEdit(id, name); const r2 = row(id), b2 = await bal(id);
    ok(s.ok && r2.status === 'modified' && !!r2.chg, 'the doctor edits the plan (open edit)', s);
    ok(b1.total === 48000000 && b2.total === 48000000 && b2.rest === b1.rest, 'the debt stays on the cash amount after the edit (was back to 51,000,000)', { before: b1.total, after: b2.total, rest: b2.rest });
    // back to the plan terms
    await h.confirm(id, name, ''); /* the consultant confirms the page copy again: plan terms, 51,000,000 */ }
  { const name = 'نقدی ب', id = await mk(name); await h.confirm(id, name, 'book');
    let r = await h.call('staff', 'm50PayMode', { id, mode: 'cash', total: 48000000, parts: { S: 30000000, P: 21000000 } }); ok(r.ok === true, 'second file: cash stored', r);
    r = await h.call('staff', 'm50PayMode', { id, mode: 'cash', total: 2, parts: { S: 1, P: 1 } }); ok(r.ok === true && r.same === 1 && row(id).total === 48000000, 'cash again changes nothing', r);
    r = await h.call('staff', 'm50PayMode', { id, mode: 'plan', total: 999000000, parts: { S: 1, P: 0 } }); ok(r.ok === false && row(id).total === 48000000, 'back to the plan with total 999,000,000 is refused', r);
    r = await h.call('staff', 'm50PayMode', { id, mode: 'plan', total: 50000000, parts: { S: 30000000, P: 20000000 } }); ok(r.ok === false && row(id).total === 48000000, 'back with a near amount (50,000,000) is refused', r);
    r = await h.call('consultant', 'm50PayMode', { id, mode: 'plan', total: 51000000, parts: { S: 30000000, P: 21000000 } }); const r1 = row(id);
    ok(r.ok === true && r1.total === 51000000 && !r1.pay.m50o && r1.ctot === 51000000, 'back with the amount the discount came from (51,000,000) is stored; accepted amount follows', r);
    const e = ev(id, 'm50PayMode'); ok(e.length === 2 && /از 48000000 به 51000000/.test(e[1].detail), 'history: both changes with before and after', e); }
  { const name = 'نقدی ج', id = await mk(name); await h.confirm(id, name, 'book'); await pay(id, 50000000);
    const r = await h.call('staff', 'm50PayMode', { id, mode: 'cash', total: 48000000, parts: { S: 30000000, P: 21000000 } });
    ok(r.ok === false && /پرداخته/.test(r.error || '') && row(id).total === 51000000, 'a new total under what the patient has paid (50,000,000) is refused', r); }
  { const name = 'نقدی د', id = await mk(name); const c = await cf(id, name, q => { q.record.data.pay.cs = '100'; q.record.data.pay.cp = '100'; q.record.total = 48000000 }); ok(c.ok, 'a plan that is 100% cash with discount itself (48,000,000)', c);
    const r = await h.call('staff', 'm50PayMode', { id, mode: 'cash', total: 46000000, parts: { S: 30000000, P: 21000000 } });
    ok(r.ok === false && /خودش/.test(r.error || '') && row(id).total === 48000000, 'no second cash discount on it', r); }
  { const name = 'نقدی ه', id = await mk(name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
    await pay(id, 30000000); await h.must('staff', 'toSurgery', { id }); await h.surg(id, name);
    const r = await h.call('staff', 'm50PayMode', { id, mode: 'cash', total: 48000000, parts: { S: 30000000, P: 21000000 } });
    ok(r.ok === false && /بعد از روز جراحی/.test(r.error || '') && row(id).total === 51000000, 'after the surgery day the whole-plan cash discount is refused (surgery part only)', r);
    const i = await h.call('staff', 'm52SurgDisc', { id, op: 'info' }); ok(i.ok && i.can === 1, 'the surgery-part discount is still offered', i); }
  // =========================================================== 2) rows from before the fix: stale accepted amount, read side
  { const name = 'قدیمی الف', id = await mk(name); await h.confirm(id, name, 'book'); const d = row(id).d;
    // as the old m50PayMode left it: new total and parts, ctot of the confirmation, no ctotAt
    d.pay.m50o = { opt: d.pay.opt, n1: d.pay.n1, n3: d.pay.n3, disc: d.pay.disc, mode: d.pay.mode }; Object.assign(d.pay, { cs: '100', cp: '100', cash: '', n1: '', n3: '', mode: 'cash', disc: '5', m50By: 'منشی', m50At: new Date().toISOString() }); d.parts = { S: 28235294, P: 19764706 }; delete d.ctotAt;
    h.sql(`update plans set total=48000000, data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); await h.call('staff', 'queue', { ver: '', qh: '' });
    const b0 = await bal(id); await W(20); const s = await docEdit(id, name); const r1 = row(id), b1 = await bal(id);
    ok(s.ok && !!r1.chg && r1.ctot === 51000000 && !r1.ctotAt, 'an old row with a stale accepted amount gets an open edit; the row is not rewritten', { ctot: r1.ctot, at: r1.ctotAt });
    ok(b0.total === 48000000 && b1.total === 48000000, 'its debt is read from the amount the patient accepted (48,000,000), not the stale 51,000,000', { before: b0.total, after: b1.total });
    const L = await h.call('accountant', 'fx4Lists', {}); const it = JSON.stringify(L).includes(id) ? ((L.debt || L.debtors || []).find(x => x.id === id) || null) : null; ok(!it || Number(it.rest === undefined ? it.total : it.rest) <= 48000000, 'the debtors list uses the same amount', it); }
  { const name = 'قدیمی ب', id = await mk(name); await h.confirm(id, name, 'book'); const d = row(id).d; delete d.ctotAt; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`);
    // neighbouring normal case: an open edit of the consultant with its own new total — the accepted amount stays owed
    const q = sub(REC.confirm[0].req, id, name); q.record.data = row(id).d; q.record.data.s.ext.sel = ['LL6']; q.record.data._v = ver(id); q.record.data.updatedAt = new Date(Date.now() + 3000).toISOString(); q.record.total = 60000000;
    const s = await h.call('consultant', 'save', { record: q.record }); const r1 = row(id), b1 = await bal(id);
    ok(s.ok && r1.total === 60000000 && b1.total === 51000000, 'an unaccepted edit (60,000,000) is still not owed: the debt stays 51,000,000', { row: r1.total, bal: b1.total }); }
  // =========================================================== 3) pl10Brand
  const cPage = await login('consultant'), sPage = await login('staff');
  // the consultant's page confirms a changed copy of the stored plan (the page computes the totals; api adds parts and the amounts of the plans)
  const pageConfirm = async (id, opt) => { await h.must('consultant', 'queueOpen', { id }); return cPage.evaluate(async ({ id, opt }) => { const j = await api('get', { id }); const r = fromDoc(id, j.data || {});
    if (opt.ref) { r.brand = 'ref'; r.pay.blater = 1 } else { r.brand = 'ko'; r.pay.blater = 0 } Object.assign(r.pay, opt.pay || {});
    if (opt.sp) { r.s.imp.ip.m43 = '1'; r.s.imp.sp = [{ k: 'UR6', b: 'Root', d: '', l: '' }] }
    if (opt.alt) { const d2 = JSON.parse(JSON.stringify(toDoc(r).s)); d2.imp.sel = d2.imp.sel.concat(['UL6']); d2.crw.sel = d2.crw.sel.concat(['UL6']); r.alt = { mode: 'full', text: '' }; r.sx = [secFrom(d2)]; r.s2 = r.sx[0]; r.pay.plater = 1 }
    const d = toDoc(r); d.updatedAt = new Date().toISOString(); const tot = k => planTotal(Object.assign({}, r, { brand: k })), alt = k => r.sx && r.sx[0] ? planTotal(Object.assign({}, r, { s: r.sx[0], sx: [], s2: null, alt: { mode: 'none', text: '' }, brand: k })) : 0;
    const out = { total: planTotal(r), by: Object.fromEntries(BRANDS.map(b => [b.k, tot(b.k)])), alt: Object.fromEntries(BRANDS.map(b => [b.k, alt(b.k)])) };
    out.res = await api('confirm', { record: { id, data: d, name: (r.h.name || '').trim(), nid: r.h.nid || '', status: d.status, total: out.total, jalali: d.jalali || '' }, next: 'book', sendId: uuid() }); return out }, { id, opt }) };
  const brandSheet = async (id, k) => { await sPage.evaluate(async id => { const j = await api('get', { id }); pl10BrandSheet(fromDoc(id, j.data || {})) }, id); await W(600); await sPage.click(`#pl10BrSh [data-pl10br="${k}"]`); await W(2500); return sPage.evaluate(() => { const m = document.getElementById('pl10BrMsg'), s = document.getElementById('pl10BrSh'); const o = { hidden: !!(s && s.hidden), msg: m ? m.textContent : '' }; if (s) s.hidden = true; document.querySelectorAll('#pcSheet').forEach(x => x.hidden = true); return o }) };
  { const name = 'برند الف', id = await mk(name); const c = await pageConfirm(id, { ref: 1 }); const r0 = row(id);
    ok(c.res && c.res.ok !== false && r0.brand === 'ref' && r0.total === c.total && c.by.it > c.total, 'a plan with «برند بعداً» confirmed from the consultant page', { total: c.total, by: c.by });
    let r = await h.call('staff', 'pl10Brand', { id, brand: 'sw', total: 1, parts: { S: 1, P: 0 } }); ok(r.ok === false && /حساب سرور/.test(r.error || '') && row(id).brand === 'ref' && row(id).total === c.total, 'brand with total 1 is refused, nothing stored', r);
    r = await h.call('staff', 'pl10Brand', { id, brand: 'it', total: c.by.it - 1000000, parts: { S: 1, P: 0 } }); ok(r.ok === false && row(id).brand === 'ref', 'the Italian brand a million too cheap is refused', r);
    r = await h.call('staff', 'pl10Brand', { id, brand: 'it', total: c.by.sw, parts: { S: 1, P: 0 } }); ok(r.ok === false && row(id).brand === 'ref', 'the Italian brand with the Swiss amount is refused', r);
    const s = await brandSheet(id, 'it'); const r1 = row(id);
    ok(s.hidden && r1.brand === 'it' && r1.total === c.by.it && r1.pay.blater === 0, 'reception picks the Italian brand in the page: stored with the page amount', { s, total: r1.total, want: c.by.it });
    ok(r1.ctot === c.by.it && r1.v > r0.v && r1.parts.S + r1.parts.P === c.by.it, 'accepted amount, version and parts follow', { ctot: r1.ctot });
    const e = ev(id, 'pl10Brand'); ok(e.length === 1 && e[0].detail.includes('از ' + c.total + ' به ' + c.by.it), 'history: total before and after', e);
    const a = aud(id, 'pl10Brand'); ok(a.length === 1 && a[0].includes('"from":' + c.total) && a[0].includes('"to":' + c.by.it), 'the change log carries the two amounts', a);
    await pay(id, c.by.it); const sv = await docEdit(id, name); const b = await bal(id); ok(sv.ok && b.total === c.by.it && !(b.credit > 0), 'after the next plan edit the patient is not shown as a creditor (balance/0)', { total: b.total, credit: b.credit });
    r = await h.call('staff', 'pl10Brand', { id, brand: 'sw', total: c.by.sw, parts: { S: 1, P: 0 } }); ok(r.ok === false && /قبلاً/.test(r.error || ''), 'the brand is chosen once', r); }
  { const name = 'برند ب', id = await mk(name); const c = await pageConfirm(id, { ref: 1, pay: { cs: '100', cp: '100', disc: '5', gdm: 'p', gdv: '10', gdw: 'c', gdwhy: 'آزمایش' } }); const r0 = row(id);
    ok(c.res && c.res.ok !== false && r0.total === c.total && c.by.sw > c.total, '«برند بعداً» with «تخفیف کلی» 10% and 100% cash with discount', { total: c.total, by: c.by });
    let r = await h.call('staff', 'pl10Brand', { id, brand: 'sw', total: c.by.sw + 2000000, parts: { S: 1, P: 0 } }); ok(r.ok === false && row(id).brand === 'ref', 'a wrong amount is refused there too', r);
    const s = await brandSheet(id, 'sw'); ok(s.hidden && row(id).brand === 'sw' && row(id).total === c.by.sw, 'the page amount of the Swiss brand (after both discounts) is accepted', { s, total: row(id).total, want: c.by.sw }); }
  { const name = 'برند ج', id = await mk(name); const c = await pageConfirm(id, { ref: 1, sp: 1 }); const r0 = row(id);
    ok(c.res && c.res.ok !== false && r0.total === c.total, '«برند بعداً» with a «موارد خاص» Root implant', { total: c.total, by: c.by });
    const s = await brandSheet(id, 'ko'); ok(s.hidden && row(id).brand === 'ko' && row(id).total === c.by.ko, 'the page amount (the special implant priced apart) is accepted', { s, total: row(id).total, want: c.by.ko }); }
  // =========================================================== 4) q7Plan
  const planSheet = async (id, n) => { await sPage.evaluate(async id => { const j = await api('get', { id }); q7PlanSheet(fromDoc(id, j.data || {})) }, id); await W(600); await sPage.click(`#q7PlSh [data-q7pick="${n}"]`); await W(2500); return sPage.evaluate(() => { const m = document.getElementById('q7PlMsg'), s = document.getElementById('q7PlSh'); const o = { hidden: !!(s && s.hidden), msg: m ? m.textContent : '' }; if (s) s.hidden = true; ['pl10BrSh', 'pcSheet'].forEach(i => { const x = document.getElementById(i); if (x) x.hidden = true }); return o }) };
  { const name = 'طرح الف', id = await mk(name); const c = await pageConfirm(id, { alt: 1 }); const r0 = row(id);
    ok(c.res && c.res.ok !== false && r0.pay.plater === 1 && Array.isArray(r0.q7t) && r0.q7t.length === 2 && r0.q7t[0].t.ko === c.total && r0.q7t[1].t.ko === c.alt.ko && c.alt.ko > c.total, 'two full plans, «ارجاع به پذیرش»: the confirmation stores the amount of each plan', { q7t: r0.q7t, total: c.total, alt: c.alt.ko });
    const dg = await h.call('doctor', 'get', { id }); ok(dg.data && dg.data.q7t === undefined && dg.data.ctotAt === undefined, 'the doctor does not get these amounts', Object.keys(dg.data || {}));
    let r = await h.call('staff', 'q7Plan', { id, pick: 2, total: 1, parts: { S: 1, P: 0 } }); ok(r.ok === false && /حساب سرور/.test(r.error || '') && row(id).pay.plater === 1 && row(id).total === c.total, 'plan 2 with total 1 is refused, nothing stored', r);
    r = await h.call('staff', 'q7Plan', { id, pick: 1, total: 7, parts: { S: 7, P: 0 } }); ok(r.ok === false && row(id).pay.plater === 1, 'plan 1 with another total is refused', r);
    r = await h.call('staff', 'q7Plan', { id, pick: 2 }); ok(r.ok === false && row(id).pay.plater === 1, 'plan 2 without its amount is refused (the total would stay that of plan 1)', r);
    const s = await planSheet(id, 2); const r1 = row(id);
    ok(s.hidden && r1.pay.plater === 0 && r1.total === c.alt.ko && r1.ctot === c.alt.ko && r1.v > r0.v, 'reception picks plan 2 in the page: stored with the page amount; accepted amount and version follow', { s, total: r1.total, want: c.alt.ko });
    const e = ev(id, 'q7Plan'); ok(e.length === 1 && e[0].detail.includes('طرح 2 از 2') && e[0].detail.includes('از ' + c.total + ' به ' + c.alt.ko), 'history: the plan and the total before and after', e);
    const a = aud(id, 'q7Plan'); ok(a.length === 1 && a[0].includes('"from":' + c.total) && a[0].includes('"to":' + c.alt.ko), 'the change log carries the two amounts', a); }
  { const name = 'طرح ب', id = await mk(name); const c = await pageConfirm(id, { alt: 1 }); const r0 = row(id);
    const s = await planSheet(id, 1); const r1 = row(id); ok(s.hidden && r1.pay.plater === 0 && r1.total === c.total && r1.v > r0.v, 'plan 1 picked in the page: the total stays', { s, total: r1.total });
    const e = ev(id, 'q7Plan'); ok(e.length === 1 && e[0].detail.includes('جمع طرح ' + c.total + ' (بدون تغییر)'), 'history says the total did not change', e); }
  { const name = 'طرح ج', id = await mk(name); const c = await pageConfirm(id, { alt: 1, ref: 1 }); const r0 = row(id);
    ok(c.res && c.res.ok !== false && r0.brand === 'ref' && r0.q7t && Object.keys(r0.q7t[1].t).length === 5, 'plan and brand both later: the amounts of every plan and brand are stored', r0.q7t);
    const s = await planSheet(id, 2); const r1 = row(id); ok(r1.pay.plater === 0 && r1.total === c.total && r1.brand === 'ref' && r1.q7t.length === 1, 'plan 2 picked: the total waits for the brand', { s, total: r1.total });
    let r = await h.call('staff', 'pl10Brand', { id, brand: 'it', total: c.by.it, parts: { S: 1, P: 0 } }); ok(r.ok === false && row(id).brand === 'ref', 'the Italian amount of plan 1 is refused for plan 2', r);
    const s2 = await brandSheet(id, 'it'); ok(s2.hidden && row(id).brand === 'it' && row(id).total === c.alt.it, 'the brand picked in the page: the amount of plan 2 with that brand', { s2, total: row(id).total, want: c.alt.it }); }
  { // plans confirmed before the fix (no stored amounts): plan 1 as before, another plan waits for the consultant; nobody else can put the amounts in
    const name = 'طرح د', id = await mk(name); const alt = q => { q.record.data.pay.plater = 1; q.record.data.alt = { mode: 'full', text: '' }; const s2 = JSON.parse(JSON.stringify(q.record.data.s)); s2.imp.sel = s2.imp.sel.concat(['UL6']); q.record.data.sx = [s2]; q.record.data.s2 = s2 };
    const c = await cf(id, name, alt); ok(c.ok && row(id).q7t === undefined, 'an old-style confirmation without the amounts', c);
    let r = await h.call('staff', 'q7Plan', { id, pick: 2, total: 65500000, parts: { S: 44500000, P: 21000000 } }); ok(r.ok === false && /مشاور/.test(r.error || '') && row(id).pay.plater === 1, 'plan 2 is refused until the consultant confirms again', r);
    const sv = await docEdit(id, name, rec => { rec.data.q7t = [{ t: { ko: 51000000 } }, { t: { ko: 1 } }] }); ok(sv.ok && row(id).q7t === undefined, 'a save cannot bring amounts of its own', { sv, q7t: row(id).q7t });
    const c2 = await cf(id, name, q => { alt(q); q.record.data.q7t = [{ t: { ko: 51000000 } }] }); ok(c2.ok && row(id).q7t === undefined, 'amounts that do not match the plans are not stored', c2);
    r = await h.call('staff', 'q7Plan', { id, pick: 1, total: 51000000, parts: { S: 30000000, P: 21000000 } }); ok(r.ok === true && row(id).total === 51000000 && row(id).pay.plater === 0, 'plan 1 with the confirmed total is stored as before', r); }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
