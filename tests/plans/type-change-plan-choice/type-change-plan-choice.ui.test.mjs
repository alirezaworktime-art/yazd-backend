// type-change-plan-choice.ui.test.mjs (UI): two full plans wait for reception's choice and the treatment type changes («فقط پایه ایمپلنت» and back): plan and brand can still be
// chosen, at the amounts the page shows. Also the pages of a surgery correction (opened before a newer session: refused) and of «ایمپلنت برداشته شد» (its own failure).
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A; const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const row = id => { const x = h.sql(`select total, data from plans where id='${id}'`)[0], d = JSON.parse(x.data); return { total: Number(x.total), d } };
try {
  const cp = await login('consultant'), sp = await login('staff');
  const confirm = async (id, opt) => { await h.must('consultant', 'queueOpen', { id }); return cp.evaluate(async ({ id, opt }) => { const j = await api('get', { id }), r = fromDoc(id, j.data || {}); r.h.nid = opt.nid;
    if (opt.ref) { r.brand = 'ref'; r.pay.blater = 1 } else { r.brand = 'ko'; r.pay.blater = 0 } Object.assign(r.pay, opt.pay || {});
    const d2 = JSON.parse(JSON.stringify(toDoc(r).s)); d2.imp.sel = d2.imp.sel.concat(['UL6']); d2.crw.sel = d2.crw.sel.concat(['UL6']); r.alt = { mode: 'full', text: '' }; r.sx = [restorePlanSections(d2)]; r.s2 = r.sx[0]; r.pay.plater = 1;
    const d = toDoc(r); d.updatedAt = new Date().toISOString(); return api('confirm', { record: { id, data: d, name: (r.h.name || '').trim(), nid: r.h.nid || '', status: d.status, total: planTotal(r), jalali: d.jalali || '' }, next: 'book', sendId: uuid() }) }, { id, opt: Object.assign({ nid: String(1000000000 + Math.floor(Math.random() * 8999999999)) }, opt) }) };
  const type = async (id, on) => { await sp.reload(); await W(2500); /* a fresh page: nothing left open by the patient before */ await sp.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); await sp.evaluate(id => openPatientInfoEdit(id), id); await W(2000); await sp.evaluate(on => { const c = $('rc_ionly'); c.checked = on; c.dispatchEvent(new Event('change', { bubbles: true })) }, on); await sp.click('#rcSend'); await W(2500); return row(id) };
  // the amounts the page shows for plan n (every brand)
  const shown = (id, n) => sp.evaluate(async ({ id, n }) => { const j = await api('get', { id }), r = fromDoc(id, j.data || {}), s = n > 1 ? r.sx[n - 2] : r.s; return Object.fromEntries(BRANDS.map(b => [b.k, planTotal(Object.assign({}, r, { s, sx: [], s2: null, alt: { mode: 'none', text: '' }, brand: b.k }))])) }, { id, n });
  const pick = async (id, n) => { await sp.evaluate(async id => { const j = await api('get', { id }); alternativePlansPrintSheet(fromDoc(id, j.data || {})) }, id); await W(500); await sp.click(`#q7PlSh [data-q7pick="${n}"]`); await W(2200); return sp.evaluate(() => { const m = $('q7PlMsg').textContent, s = $('q7PlSh'), hid = s.hidden; s.hidden = true; ['pl10BrSh', 'pcSheet'].forEach(i => { const x = $(i); if (x) x.hidden = true }); return { hid, m } }) };
  const brand = async (id, k) => { await sp.evaluate(async id => { const j = await api('get', { id }); openPatientBrandSheet(fromDoc(id, j.data || {})) }, id); await W(500); await sp.click(`#pl10BrSh [data-pl10br="${k}"]`); await W(2200); return sp.evaluate(() => { const m = $('pl10BrMsg').textContent, s = $('pl10BrSh'), hid = s.hidden; s.hidden = true; document.querySelectorAll('#pcSheet').forEach(x => x.hidden = true); return { hid, m } }) };
  let i = 0;
  for (const [t, opt] of [['', {}], [' (surgery all in cash)', { pay: { cs: '100', cp: '50' } }]]) for (const n of [1, 2]) for (const ref of [0, 1]) {
    const nm = 'نوع طرح ' + (++i), id = await h.add(nm); await h.plan(id, nm); const c = await confirm(id, Object.assign({ ref }, opt)); if (!c || c.ok === false) { ok(false, 'confirm', c); continue }
    const t0 = row(id).total, r1 = await type(id, true), want = await shown(id, n); ok(r1.d.h.iOnly === 1 && r1.total < t0, `plan ${n}${ref ? ', brand later' : ''}${t}: the prosthesis part left`, [t0, r1.total]);
    const p = await pick(id, n); ok(p.hid && !Number(row(id).d.pay.plater), '  reception chooses the plan', p);
    if (ref) { const b = await brand(id, 'it'); ok(b.hid && row(id).d.brand === 'it', '  and the brand', b); }
    ok(row(id).total === want[ref ? 'it' : 'ko'], '  at the amount the page shows', [row(id).total, want]); }
  { const nm = 'نوع طرح برند برگشت', id = await h.add(nm); await h.plan(id, nm); await confirm(id, { ref: 1 }); const w0 = await shown(id, 2); await pick(id, 2); await type(id, true); await type(id, false); const b = await brand(id, 'it'); ok(b.hid && row(id).total === w0.it, 'the type there and back before the brand: the first amount', [b, row(id).total, w0]); }
  { const nm = 'نوع طرح برگشت', id = await h.add(nm); await h.plan(id, nm); await confirm(id, {}); const t0 = row(id).total; await type(id, true); const r = await type(id, false), want = await shown(id, 2), p = await pick(id, 2); ok(r.total === t0 && p.hid && row(id).total === want.ko, 'type set back to «کامل»: the total returns and plan 2 can be chosen', [t0, r.total, p, row(id).total, want]); }
  { // plan chosen first, the type changes before the brand
    const nm = 'نوع طرح برند', id = await h.add(nm); await h.plan(id, nm); await confirm(id, { ref: 1 }); await pick(id, 2); { const p = JSON.parse(JSON.stringify(row(id).d.h)); p.iOnly = 1; const r = await h.call('staff', 'queueUpdate', { id, patient: p, type: { was: { S: 0, P: 0 } } }); ok(r.ok === false && !row(id).d.h.iOnly, 'plan 2 chosen, no brand yet: the type without the new amounts is refused', r); }
    await type(id, true); const want = await shown(id, 1), b = await brand(id, 'it'); ok(b.hid && row(id).total === want.it, 'plan 2 chosen, then the type in the page, then the brand', [b, row(id).total, want]); }

  /* surgery pages */
  const OLD = REC.queueAdd[0].req.id, nm = 'اصلاح هم‌زمان', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: row(id).total, by: 'م', note: '' }, sendId: uuid() });
  const session = async (teeth, fin, amt) => { await h.must('staff', 'toSurgery', { id }); const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action; const im = Object.values(q.session.imp)[0];
    Object.assign(q, { sendId: uuid(), finish: fin, pm: 1, planned: row(id).total, actual: amt }); q.session.at = new Date().toISOString(); q.session.s.imp.sel = teeth; q.session.imp = Object.fromEntries(teeth.map(t => [t, Object.assign({}, im)])); return h.must('surgery', 'surgSave', q) };
  const sg = () => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg), A1 = row(id).total; await session(['LR6', 'UR6'], false, A1);
  const mp = await login('manager'), save = async () => { await mp.evaluate(() => { const b = $('sgSave'); b.scrollIntoView(); b.click() }); await W(1200); await mp.click('#srOk'); await W(3500) };
  await mp.evaluate(id => openSessionCorrection(id), id); await W(2500); await session(['UL6', 'UL4'], true, A1 + 16500000); await save();
  ok(sg().actual === A1 + 16500000 && !sg().sessions[0].edited, 'correction sheet opened before session 2: not saved, the cost stays', [A1, sg().actual, sg().sessions[0].edited]);
  ok(await mp.evaluate(() => /هم‌زمان تغییر کرد/.test(document.body.innerText)), 'and the page says why');
  await mp.reload(); await W(3000); await mp.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); await mp.evaluate(id => { const o = window.askDialog; window.askDialog = askDialog = async () => ({ n: '1' }); return openSessionCorrection(id).finally(() => { askDialog = o }) }, id); await W(2500); await save();
  ok(!!sg().sessions[0].edited && sg().actual === A1 + 16500000 && sg().sessions.length === 2, 'opened again: saved, the cost of both sessions stays', [sg().actual - A1, sg().sessions[0].edited]);
  for (const t of ['LR6', 'UR6']) await h.must('surgery', 'prosAct', { id, op: 'fail', teeth: [t], cont: 1, removed: 0, months: 3, note: '', by: 'دکتر تست' });
  const dp = await login('surgery'); await dp.evaluate(id => openFile(id, 'x'), id); await W(2500); await dp.click('[data-pft="pros"]'); await W(800);
  const btn = '[data-p2op="reimp"][data-teeth="UR6"]'; ok(await dp.evaluate(b => document.querySelectorAll(b).length === 1 && document.querySelectorAll('[data-p2op="reimp"]').length === 2, btn), 'each failure has its own button');
  await dp.evaluate(b => document.querySelector(b).click(), btn); await W(300); await dp.evaluate(b => document.querySelector(b).click(), btn); await W(2000);
  { const f = JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros).fails.filter(x => x.removed).map(x => x.teeth.join()); ok(f.join('|') === 'UR6', 'its button records its own implant as removed', f); }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
