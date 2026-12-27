// plan-healing-discount.ui.test.mjs (UI + server chain): td4 #4 review — the consultant's percentage discount (10%) leaves the healing deposit out: an overdenture plan
// with «هزینه هیلینگ» ticked (4 × 1,000,000) costs 4,000,000 more than the same plan unticked; on the surgery day 3 healings closed add 3,000,000 and 0 closed add
// nothing; after the return of the 3 healings the patient's credit is the unticked plan's credit + 4,000,000 (the whole deposit back, undiscounted).
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const getData = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
const setData = (id, f) => { const d = getData(id); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const HP = 1000000, BASES = ['UR3', 'UR1', 'UL1', 'UL3'], HT = { UR3: 'heal', UR1: 'chl', UL1: 'heal', UL3: 'cover' };
const ovd = d => { d.pay.unc = ''; d.s.imp.sel = []; d.s.ovd = Object.assign({}, d.s.ovd, { sel: ['U:4'] }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); };
const sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}');
const lines = id => { const L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) L.push({ n: l.name, q: Number(l.qty), price: Number(l.price), amt: Number(l.amt) }); return L };
const bal = async id => (await h.must('consultant', 'get', { id })).bal || {};
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: A.uuid() });
/* a confirmed overdenture plan; mark: '1' / '0' / null (no mark: saved before td4). The stored total is what the consultant's page computes for that plan (planTotal). */
const mk = async (nm, mark, pc) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); setData(id, d => { ovd(d); if (mark) d.s.imp.ip.hlc = mark; d.pay.gdm = 'p'; d.pay.gdv = '10'; d.pay.gdw = 'c'; d.pay.gdwhy = 'آزمون'; });
  const t = await pc.evaluate(async id => { const j = await api('get', { id }); return planTotal(fromDoc(id, j.data)) }, id); h.sql(`update plans set total=${t} where id='${id}'`);
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); await pay(id, T(id)); await h.must('staff', 'toSurgery', { id }); return id };
/* the surgery day of a plan, the page's own numbers: the session fields and surgActual */
const surgDay = async (ps, id, HT, n) => { await ps.evaluate(() => pollQueue(true)); await W(1500); await ps.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), id); await W(2500);
  return ps.evaluate(([B, HT, n]) => { const x = surgeryDay.s.ovd; B.forEach(k => { x.sel[k] = true; surgeryDay.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: HT[k], hs: '', rs: 'new' } }); x.sel['U:4'] = true; if (n === false) surgeryDay.hlOn = false; else { surgeryDay.hlT = n; if (surgeryDay.hlOn == null && !wasRecordedWithoutHealing()) surgeryDay.hlOn = true; /* the staff put the tick on: it is off from the start (owner, 2026-12-27) */ } renderImps(); /* n: the healings typed; false: the tick «هزینه هیلینگ» off */
    const f = surgeryHealingSessionFields(), ses = Object.assign({ s: serializePlanSections(surgeryDay.s), imp: JSON.parse(JSON.stringify(surgeryDay.imp)), ucv: 1 }, f), a = surgeryNetAfterCashDiscount(surgeryDay.rec, surgActual(surgeryDay.rec, [ses]));
    return { f, actual: a, planned: planTotal(surgeryDay.rec), sum: document.getElementById('sgHlW').textContent.replace(/\s+/g, ' '), ses } }, [BASES, HT, n]) };
const save = async (id, nm, d) => { const OLD = A.REC.queueAdd[0].req.id; const q = JSON.parse(JSON.stringify(A.REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action;
  q.session = Object.assign({}, q.session, d.ses, { at: new Date(Date.now() + h.off() * 864e5).toISOString(), st: {}, fu: [] }); q.session.s.ext = Object.assign({}, q.session.s.ext || {}, { sel: [] }); q.sendId = A.uuid(); q.finish = true; q.pm = 1; q.planned = d.planned; q.actual = d.actual;
  return h.call('surgery', 'surgSave', q) };
let s;
try {
  const pc = await login('consultant'), ps = await login('surgery');
  const HT3 = { UR3: 'heal', UR1: 'chl', UL1: 'heal', UL3: 'cover' }, HT0 = { UR3: 'cover', UR1: 'cover', UL1: 'cover', UL3: 'cover' };
  const n0 = 'بیمار تخفیف بدون هیلینگ', P0 = await mk(n0, '0', pc), n1 = 'بیمار تخفیف هیلینگ', P1 = await mk(n1, '1', pc), n2 = 'بیمار تخفیف هیلینگ صفر', P2 = await mk(n2, '1', pc);
  s = await pc.evaluate(async id => { const j = await api('get', { id }); const r = fromDoc(id, j.data), T = calcPlanTotals(r); return { gd: T.gd, hl: T.hl } }, P1);
  ok(s.gd && s.hl === 4 * HP, 'the ticked plan has the 10% discount and the 4,000,000 healing', s);
  ok(T(P1) - T(P0) === 4 * HP, 'plan: ticked − unticked = 4,000,000 (the healing is not discounted)', { t1: T(P1), t0: T(P0) });
  const d0 = await surgDay(ps, P0, HT0, false), d1 = await surgDay(ps, P1, HT3, 3), d2 = await surgDay(ps, P2, HT0, 0);
  ok(d1.f.hl === 3 && d1.actual - d0.actual === 3 * HP, 'surgery day: 3 healings closed → + 3,000,000, undiscounted', { a1: d1.actual, a0: d0.actual, f: d1.f });
  ok(d2.f.hl === 0 && d2.actual === d0.actual, 'surgery day: 0 healings closed → the same as the unticked plan', { a2: d2.actual, a0: d0.actual, f: d2.f });
  ok(d1.planned === T(P1) && d0.planned === T(P0), 'planned = the stored totals', { p1: d1.planned, t1: T(P1), p0: d0.planned, t0: T(P0) });
  let r = await save(P0, n0, d0); ok(r.ok, 'unticked: saved', r); r = await save(P1, n1, d1); ok(r.ok, 'ticked (3 closed): saved', r); r = await save(P2, n2, d2); ok(r.ok, 'ticked (0 closed): saved', r);
  const c0 = -(await bal(P0)).rest, c2 = -(await bal(P2)).rest;
  ok(c2 === c0 + 4 * HP, 'ticked, 0 closed: owed back = unticked + 4,000,000', { c0, c2 });
  r = await h.must('staff', 'hlReturn', { id: P1, n: 3, by: 'پذیرش', sendId: A.uuid() }); ok(r.amount === 3 * HP, 'return of 3 healings → 3,000,000', r);
  const b1 = await bal(P1); ok(!(b1.rest > 0) && -b1.rest === c0 + 4 * HP && b1.rfOpen === 3 * HP, 'after the return: not in debt, owed back (credit + open refund) = unticked + 4,000,000', { b1, c0 });
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
