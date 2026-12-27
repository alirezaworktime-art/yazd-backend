// plan-healing-charge.ui.test.mjs (UI + server chain): healing of an overdenture patient (4 bases, tariff 1,000,000). The plan form has no «هزینه هیلینگ» any more (owner,
// 2026-12-26): a plan not agreed yet has none in its total, for the consultant (1280 and 390 px) and the doctor. A plan agreed with it keeps it: the surgery day with
// 3 healings typed charges 3,000,000 (ses.hl 3) → difference −1,000,000, invoice «هیلینگ امانی» × 3, return of 3 → refund, not in debt after. A plan agreed with the
// tick off or without the mark: the surgery day charges the 4 fixtures, as a deposit.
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
const mk = async (nm, mark, pc) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); setData(id, d => { ovd(d); if (mark) d.s.imp.ip.hlc = mark; });
  const t = await pc.evaluate(async id => { const j = await api('get', { id }); return planTotal(fromDoc(id, j.data)) }, id); h.sql(`update plans set total=${t} where id='${id}'`);
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); await pay(id, T(id)); await h.must('staff', 'toSurgery', { id }); return id };
/* the surgery day of a plan, the page's own numbers: the session fields and surgActual */
const surgDay = async (ps, id, n = null) => { await ps.evaluate(() => pollQueue(true)); await W(1500); await ps.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), id); await W(2500);
  return ps.evaluate(([B, HT, n]) => { const x = surgeryDay.s.ovd; B.forEach(k => { x.sel[k] = true; surgeryDay.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: HT[k], hs: '', rs: 'new' } }); x.sel['U:4'] = true; surgeryDay.hlT = n; if (surgeryDay.hlOn == null && !wasRecordedWithoutHealing()) surgeryDay.hlOn = true; /* the staff put the tick on: it is off from the start (owner, 2026-12-27) */ renderImps();
    const f = surgeryHealingSessionFields(), ses = Object.assign({ s: serializePlanSections(surgeryDay.s), imp: JSON.parse(JSON.stringify(surgeryDay.imp)), ucv: 1 }, f), a = surgeryNetAfterCashDiscount(surgeryDay.rec, surgActual(surgeryDay.rec, [ses]));
    return { f, actual: a, planned: planTotal(surgeryDay.rec), sum: document.getElementById('sgHlW').textContent.replace(/\s+/g, ' '), ses } }, [BASES, HT, n]) };
const save = async (id, nm, d) => { const OLD = A.REC.queueAdd[0].req.id; const q = JSON.parse(JSON.stringify(A.REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action;
  q.session = Object.assign({}, q.session, d.ses, { at: new Date(Date.now() + h.off() * 864e5).toISOString(), st: {}, fu: [] }); q.session.s.ext = Object.assign({}, q.session.s.ext || {}, { sel: [] }); q.sendId = A.uuid(); q.finish = true; q.pm = 1; q.planned = d.planned; q.actual = d.actual;
  return h.call('surgery', 'surgSave', q) };
let s;
try {
  const pc = await login('consultant');
  /* 1. the form of a plan not agreed yet: no tick, no healing in the surgery part, the total or the PDF, also when it was written with it */
  const fp = await h.add('بیمار طرح هیلینگ'); await h.plan(fp, 'بیمار طرح هیلینگ'); setData(fp, d => { ovd(d); d.s.imp.ip.hlc = '1'; d.s.imp.ip.hlm = 'd' });
  for (const [role, vp] of [['consultant', null], ['consultant', { width: 390, height: 800 }], ['doctor', null]]) { const pf = await login(role, vp), m = role + (vp ? ' 390' : ''); await pf.evaluate(async id => { openForm(await fetchRecord(id)) }, fp); await W(1500); const t0 = await pf.evaluate(() => { const ip = planForm.s.imp.ip; Object.assign(ip, { hlc: '1', hlm: 'd', ioh: '1000000' }); const t = planTotal(planForm); ['hlc', 'hlm', 'ioh'].forEach(k => { delete ip[k] }); return t });
    s = await pf.evaluate(() => ({ box: document.querySelectorAll('[data-cl15h],#planHealLine').length, mark: planForm.s.imp.ip.hlc, t: planTotal(planForm), line: implantOnlyHealingLine(planForm), txt: /هزینه هیلینگ/.test(document.getElementById('viewForm').innerText), sw: document.documentElement.scrollWidth, vw: innerWidth }));
    ok(!s.box && s.mark === undefined && s.t === t0 - 4 * HP && !s.line && !s.txt && s.sw <= s.vw + 1, m + ': no healing in the plan form, the total nor the PDF', { t0, s }); await pf.context().close() }
  const ps = await login('surgery');
  /* 2. ticked plan: 3 healings typed on the surgery day */
  const n1 = 'بیمار هیلینگ زده', P1 = await mk(n1, '1', pc); const tot1 = T(P1); const d1 = await surgDay(ps, P1, 3);
  ok(d1.f.hl === 3 && d1.planned === tot1, 'ticked: the session records 3 healings; planned = the stored total', { f: d1.f, planned: d1.planned, tot1 });
  let r = await save(P1, n1, d1); ok(r.ok, 'ticked: surgery saved (finished)', r);
  const diff1 = sg(P1).diff;
  await h.must('accountant', 'finSync', {}); let H = lines(P1).filter(l => l.n === 'هیلینگ امانی'); ok(H.length === 1 && H[0].q === 3 && H[0].price === HP, 'ticked: invoice «هیلینگ امانی» × 3 at 1,000,000', H);
  let b = await bal(P1); const cr1 = b.credit;
  r = await h.must('staff', 'hlReturn', { id: P1, n: 3, by: 'پذیرش', sendId: A.uuid() }); ok(r.amount === 3 * HP, 'ticked: return of 3 healings → 3,000,000 off the file', r);
  b = await bal(P1); ok(!(b.rest > 0), 'ticked: after the return the patient owes nothing', b);
  /* 3. a plan agreed with the tick off: the surgery day decides */
  const n2 = 'بیمار هیلینگ نزده', P2 = await mk(n2, '0', pc); const tot2 = T(P2); const d2 = await surgDay(ps, P2);
  ok(d2.f.hl === 4 && d2.f.hlr === 1 && d2.f.hlm === 'd', 'unticked in the plan: the session records its 4 fixtures, a deposit', d2);
  /* the recorded plan has more work than this session (extraction …), the same in every plan here: compare the plans with each other */
  ok(d2.actual - d1.actual === HP, 'surgery amount: 4 healings, one more than the ticked plan’s 3 closed', { d1: d1.actual, d2: d2.actual });
  r = await save(P2, n2, d2); ok(r.ok, 'unticked: saved', r);
  ok(diff1 === sg(P2).diff - 5 * HP, 'the surgery difference: −1,000,000 against 4 in the plan, +4,000,000 without them', { diff1, diff2: sg(P2).diff });
  await h.must('accountant', 'finSync', {}); H = lines(P2).filter(l => l.n === 'هیلینگ امانی'); ok(H.length === 1 && H[0].q === 4 && H[0].price === HP, 'unticked: invoice «هیلینگ امانی» × 4', lines(P2));
  ok(tot2 === tot1 - 4 * HP, 'unticked plan total = ticked plan total − 4,000,000', { tot1, tot2 });
  /* 4. a confirmed plan saved before td4 (no mark): its total has no healing, the surgery day charges it */
  const n3 = 'بیمار طرح قدیمی', P3 = await mk(n3, null, pc); const tot3 = T(P3); const d3 = await surgDay(ps, P3);
  ok(tot3 === tot2 && d3.f.hl === 4 && d3.f.hlm === 'd' && d3.actual === d2.actual, 'no mark: plan total without healing, the surgery day as with the tick off', { tot3, f: d3.f, actual: d3.actual });
  s = await pc.evaluate(async id => { const j = await api('get', { id }); return implantOnlyHealingLine(fromDoc(id, j.data)) }, P3); ok(s === '', 'no mark: no healing on the PDF', s);
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
