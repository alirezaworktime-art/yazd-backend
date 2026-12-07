// t-g4-prosthesis: audit2 group G4 (prosthesis «ادامه درمان», m61) — report items #17, #18, #19, #31, #32. Fake patients only.
//  #17 a stage move outside m61 (prosSet, prosAct ok, lab order …) moves the teeth behind it up (pros.ts in step); op ts never pulls the patient's
//      stage back when the request changed no tooth (also when an old page sends the old stored stages back); every move of the stage is logged
//  #18 a crown delivery on some teeth: only those teeth become «تحویل شد», the patient stays at the tooth furthest behind, only the lab orders whose
//      teeth are all delivered close, no recall / 1-week call yet; the last delivery closes everything (prosSet done: labs, recall, pweek)
//  #19 op ts refuses «تحویل شد» for a tooth that is not delivered; the page has no «تحویل شده» stage chip
//  #31 the surgeon's «پونتیک» / «بدون این دندان» on a referral of every live implant is refused with no change (hold, task, history stay); the page
//      offers only «مشکلی ندارد» / «توقف» there; «توقف» works; on a referral of some teeth «بدون این دندان» works and only then clears the hold
//  #32 «ادامه درمان» saves «سایر», «تست فریم» and a note-only session; a save repeated after an error does not repeat the steps already done
// Run: node scripts/run-test.mjs tests/plans/audit2-G4-prosthesis/t-g4-prosthesis.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const blk = async f => { try { await f(); } catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 600)); } };
const rx0 = (await h.call('doctor', 'rxGet', {})).tpl;
const toDis = async (name) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(REC.queueAdd[0].req.id).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  await h.must('staff', 'rxGive', { id, ids: [rx0.items[0].id], by: 'منشی' }); await h.must('staff', 'fxFile', { op: 'set', id, file: String(2000 + Math.floor(Math.random() * 7000)), by: 'منشی' }); await h.call('staff', 'discharge', { id, by: 'منشی' }); return id };
const P = id => JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}');
const setP = (id, pr) => h.sql(`update plans set pros='${JSON.stringify(pr).replace(/'/g, "''")}' where id='${id}'`);
const labs = id => h.sql(`select no, st, data from labs where plan='${id}' order by created`).map(l => ({ no: l.no, st: l.st, teeth: (JSON.parse(l.data || '{}').teeth || []) }));
const open = (id, kind) => h.tasks(id).filter(t => !t.done && (!kind || t.kind === kind));
const IMPS = id => Object.keys(JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg).sessions.reduce((m, x) => Object.assign(m, x.imp || {}), {}));
const PT = (id, ks) => { const o = {}; (ks || IMPS(id)).forEach(k => o[k] = 'a'); return o };
const ord = (teeth) => Object.assign(JSON.parse(JSON.stringify(REC.prosSess[0].req.order)), { for: 'tryin', teeth, pon: [], m47: 1 });
const lastLog = id => (P(id).log || []).slice(-1)[0] || {};
const N = ['آزمایشی پروتز الف', 'آزمایشی پروتز ب', 'آزمایشی پروتز ج', 'آزمایشی پروتز د', 'آزمایشی پروتز ه', 'آزمایشی پروتز و', 'آزمایشی پروتز ز', 'آزمایشی پروتز ح'];
const [a, b, c, d, e, f, g, u] = [await toDis(N[0]), await toDis(N[1]), await toDis(N[2]), await toDis(N[3]), await toDis(N[4]), await toDis(N[5]), await toDis(N[6]), await toDis(N[7])]; await h.travel(1);
try {
  /* ================= #17 ================= */
  await blk(async () => {
    const [k0, k1] = IMPS(a);
    await h.must('surgery', 'prosSess', { id: a, work: 'impr', pt: PT(a), note: 'قالب', by: 'دکتر', sendId: uuid() });
    let r = await h.must('surgery', 'm61', { op: 'ts', id: a, ts: {}, by: 'دکتر' });
    ok(r.stage === 'lab' && P(a).ts[k0] === 'lab' && P(a).ts[k1] === 'lab', '#17 impression: both teeth at lab', P(a).ts);
    await h.must('staff', 'prosSet', { id: a, stage: 'tryin', by: 'منشی', note: 'کار از لابراتوار آمد' });
    ok(P(a).stage === 'tryin' && P(a).ts[k0] === 'tryin' && P(a).ts[k1] === 'tryin', '#17 prosSet tryin: the teeth behind move up with it', P(a).ts);
    r = await h.must('surgery', 'm61', { op: 'ts', id: a, ts: { [k0]: 'tryin', [k1]: 'tryin' }, by: 'دکتر' });
    ok(r.stage === 'tryin' && P(a).stage === 'tryin', '#17 a save with no tooth changed keeps the stage', r);
    // old data (stored before the fix) and an old page sending the stored stages back
    const pr = P(a); pr.ts = { [k0]: 'lab', [k1]: 'lab' }; setP(a, pr); const nlog = (P(a).log || []).length;
    r = await h.must('surgery', 'm61', { op: 'ts', id: a, ts: { [k0]: 'lab', [k1]: 'lab' }, by: 'دکتر' });
    ok(r.stage === 'tryin' && P(a).stage === 'tryin' && P(a).ts[k0] === 'tryin' && P(a).ts[k1] === 'tryin', '#17 stale stored stages sent back: no pull back (teeth read at the patient stage)', { r, ts: P(a).ts });
    ok((P(a).log || []).length === nlog, '#17 nothing changed: no history line', (P(a).log || []).slice(-2));
    r = await h.must('surgery', 'm61', { op: 'ts', id: a, ts: { [k0]: 'deliv', [k1]: 'tryin' }, by: 'دکتر' });
    ok(r.stage === 'tryin' && P(a).ts[k0] === 'deliv', '#17 one tooth ahead: the patient stays at the tooth furthest behind', { r, ts: P(a).ts });
    r = await h.must('surgery', 'm61', { op: 'ts', id: a, ts: { [k0]: 'deliv', [k1]: 'deliv' }, by: 'دکتر' });
    const lg = lastLog(a);
    ok(r.stage === 'deliv' && P(a).stage === 'deliv' && /مرحله‌ی بیمار/.test(lg.note || '') && lg.k === 'deliv', '#17 every tooth moved: the stage moves and the move is logged', { r, lg });
    // a doctor's real move back is still possible and logged
    r = await h.must('surgery', 'm61', { op: 'ts', id: a, ts: { [k1]: 'tryin' }, by: 'دکتر' });
    ok(r.stage === 'tryin' && /مرحله‌ی بیمار/.test(lastLog(a).note || ''), '#17 a tooth moved back by the doctor: the stage follows, logged', { r, lg: lastLog(a) });
    // a stage move inside prosAct (go: resume after a pause) moves the teeth behind up (old stored stages)
    const pa = P(a); pa.ts = { [k0]: 'heal', [k1]: 'lab' }; setP(a, pa);
    await h.must('surgery', 'prosAct', { id: a, op: 'pause', by: 'منشی', note: 'سفر' }); await h.must('surgery', 'prosAct', { id: a, op: 'resume', by: 'منشی', note: '' });
    ok(P(a).stage === 'tryin' && P(a).ts[k1] === 'tryin' && P(a).ts[k0] === 'tryin', '#17 prosAct resume (go → tryin): pros.ts follows', { st: P(a).stage, ts: P(a).ts });
    // a lab order (labNew) moves the teeth behind up to «lab»
    await h.must('surgery', 'm61', { op: 'ts', id: b, ts: {}, by: 'دکتر' }); const pb = P(b);
    ok(pb.stage === 'heal' && Object.values(pb.ts || {}).every(v => v === 'heal'), '#17 heal: teeth at heal', pb);
    await h.must('staff', 'prosSet', { id: b, stage: 'impr', by: 'منشی', note: '' }); const pbb = P(b); pbb.ts = Object.fromEntries(IMPS(b).map(k => [k, 'heal'])); pbb.map = PT(b); setP(b, pbb);
    await h.must('surgery', 'labNew', { id: b, lid: uuid(), order: ord(IMPS(b)), due: '' });
    ok(P(b).stage === 'lab' && Object.values(P(b).ts).every(v => v === 'lab'), '#17 labNew: the teeth move up to lab', P(b).ts);
  });
  /* ================= #19 ================= */
  await blk(async () => {
    const [k0, k1] = IMPS(c);
    await h.must('surgery', 'prosSess', { id: c, work: 'impr', pt: PT(c), note: 'قالب', by: 'دکتر', order: { teeth: [], note: 'سفارش', m47: 1 }, sendId: uuid() });
    await h.must('surgery', 'm61', { op: 'ts', id: c, ts: {}, by: 'دکتر' }); const p0 = P(c), l0 = labs(c);
    const r = await h.call('surgery', 'm61', { op: 'ts', id: c, ts: { [k0]: 'done', [k1]: 'done' }, by: 'دکتر' });
    const p1 = P(c);
    ok(r && r.ok === false && /تحویل روکش/.test(r.error || ''), '#19 op ts «تحویل شد» refused (delivery only through the delivery work)', r);
    ok(p1.stage === p0.stage && p1.stage === 'lab' && JSON.stringify(p1.ts) === JSON.stringify(p0.ts) && JSON.stringify(labs(c)) === JSON.stringify(l0), '#19 nothing changed (stage, teeth, lab orders)', { p1, l: labs(c) });
    ok(!open(c, 'recall').length && !open(c, 'pweek').length, '#19 no recall / pweek', open(c));
  });
  /* ================= #18 ================= */
  await blk(async () => {
    const [k0, k1] = IMPS(d);
    await h.must('surgery', 'prosSess', { id: d, work: 'impr', pt: PT(d), note: 'قالب', by: 'دکتر', order: { teeth: [k0], note: 'سفارش یک', m47: 1 }, sendId: uuid() });
    await h.must('surgery', 'labNew', { id: d, lid: uuid(), order: ord([k1]), due: '', dup2: 1 });
    await h.must('staff', 'prosSet', { id: d, stage: 'deliv', by: 'منشی', note: 'آماده‌ی تحویل' });
    let r = await h.must('surgery', 'm61', { op: 'ts', id: d, ts: { [k1]: 'tryin' }, by: 'دکتر' });
    ok(r.stage === 'tryin' && P(d).ts[k0] === 'deliv' && P(d).ts[k1] === 'tryin', '#18 setup: one tooth at deliv, the other at tryin; patient tryin', { r, ts: P(d).ts });
    r = await h.must('surgery', 'prosSess', { id: d, work: 'deliv', labAck: 1, pt: PT(d, [k0]), note: 'دندان ' + k0, by: 'دکتر', sendId: uuid() });
    let p = P(d), L = labs(d);
    ok(r.stage === 'tryin' && p.stage === 'tryin', '#18 delivery on one tooth: the patient stays at the tooth furthest behind', { r, st: p.stage });
    ok(p.ts[k0] === 'done' && p.ts[k1] === 'tryin' && r.ts && r.ts[k0] === 'done', '#18 only the delivered tooth is «تحویل شد»', { ts: p.ts, rts: r.ts });
    ok(L.find(l => l.teeth.includes(k0)).st === 'done' && L.find(l => l.teeth.includes(k1)).st !== 'done', '#18 only the lab order of the delivered tooth closes', L);
    ok(!open(d, 'recall').length && !open(d, 'pweek').length, '#18 no recall / 1-week call yet', open(d));
    ok((p.sess || []).length === 2 && p.lastSess.work === 'deliv' && /تحویل روکش دندان/.test(JSON.stringify(p.log.slice(-3))), '#18 the session and the per-tooth delivery are in the history', p.log.slice(-3));
    // the page sends the delivered tooth back as done: allowed (already done), stage unchanged
    r = await h.must('surgery', 'm61', { op: 'ts', id: d, ts: { [k0]: 'done', [k1]: 'tryin' }, by: 'دکتر' });
    ok(r.stage === 'tryin' && P(d).ts[k0] === 'done', '#18 ts with the delivered tooth at done: no change', r);
    r = await h.must('surgery', 'm61', { op: 'ts', id: d, ts: { [k1]: 'deliv' }, by: 'دکتر' });
    ok(r.stage === 'deliv', '#18 the other tooth reaches deliv (the patient follows)', r);
    r = await h.must('surgery', 'prosSess', { id: d, work: 'deliv', labAck: 1, pt: PT(d, [k1]), note: 'دندان ' + k1, by: 'دکتر', sendId: uuid() });
    p = P(d); L = labs(d);
    ok(p.stage === 'done' && L.every(l => l.st === 'done') && open(d, 'recall').length === 1 && open(d, 'pweek').length === 1, '#18 last tooth delivered: done, every lab order closed, recall + pweek', { st: p.stage, L, t: open(d) });
    ok(Object.values(p.ts).every(v => v === 'done'), '#18 every tooth «تحویل شد»', p.ts);
    // a delivery on every tooth at once is unchanged (done)
    await h.must('staff', 'prosSet', { id: e, stage: 'deliv', by: 'منشی', note: '' });
    r = await h.must('surgery', 'prosSess', { id: e, work: 'deliv', labAck: 1, noLabAck: 1, pt: PT(e), note: 'همه', by: 'دکتر', sendId: uuid() });
    ok(P(e).stage === 'done' && open(e, 'recall').length === 1 && open(e, 'pweek').length === 1, '#18 a delivery on every tooth: done as before', { st: P(e).stage });
  });
  /* ================= #31 ================= */
  await blk(async () => {
    const [k0, k1] = IMPS(f);
    await h.must('surgery', 'm61', { op: 'hold', id: f, teeth: [k0, k1], note: 'لق', by: 'دکتر پروتز' });
    const p0 = P(f), t0 = open(f).map(t => t.kind + '/' + t.info).sort().join();
    for (const dec of ['wo', 'pon']) {
      const r = await h.call('surgery', 'm61', { op: 'dec', id: f, dec, by: 'جراح', sendId: uuid() }), p = P(f);
      ok(r && r.ok === false && /توقف/.test(r.error || ''), '#31 every implant held: «' + dec + '» refused', r);
      ok(p.hold && (p.holds || []).length === 0 && !p.fails && !p.fail && p.stage === p0.stage && (p.log || []).length === (p0.log || []).length && open(f).map(t => t.kind + '/' + t.info).sort().join() === t0, '#31 «' + dec + '»: no change (hold, history, task)', { hold: p.hold, holds: p.holds, t: open(f) });
    }
    const r = await h.must('surgery', 'm61', { op: 'dec', id: f, dec: 'stop', by: 'جراح', sendId: uuid() }), p = P(f);
    ok(r.ok && p.stage === 'fail' && !p.hold && (p.holds || [])[0].dec === 'stop' && !open(f).some(t => t.kind === 'reno' && t.info === 'check') && open(f, 'pfail').length === 1, '#31 «توقف»: failure recorded, hold cleared, task closed', { st: p.stage, hold: p.hold, t: open(f) });
    // a referral of one tooth: «بدون این دندان» still works
    await h.must('surgery', 'm61', { op: 'hold', id: g, teeth: [IMPS(g)[0]], note: 'لق', by: 'دکتر پروتز' });
    const r2 = await h.must('surgery', 'm61', { op: 'dec', id: g, dec: 'wo', by: 'جراح', sendId: uuid() }), p2 = P(g);
    ok(r2.ok && !p2.hold && (p2.fails || []).some(x => x.cont && x.teeth.includes(IMPS(g)[0])) && p2.stage !== 'fail' && /نظر جراح/.test(lastLog(g).note || ''), '#31 one tooth held: «بدون این دندان» works', { fails: p2.fails, st: p2.stage, lg: lastLog(g) });
  });
  /* ================= #32 (server) ================= */
  await blk(async () => {
    const r = await h.call('surgery', 'prosSess', { id: u, pt: PT(u), work: 'other', note: 'پیچ شل بود؛ سفت شد', by: 'دکتر', sendId: uuid() }), p = P(u);
    ok(r && r.ok && (p.sess || []).length === 1 && p.lastSess.work === 'other' && /پیچ شل/.test(p.lastSess.note), '#32 work «سایر» saved', { r, s: p.lastSess });
    const r0 = await h.call('surgery', 'prosSess', { id: u, pt: PT(u), work: 'other', note: '', by: 'دکتر', sendId: uuid() });
    ok(r0 && r0.ok === false && (P(u).sess || []).length === 1, '#32 «سایر» without a note still asks for it', r0);
    const fs = await h.call('staff', 'finSuggest', { id: u, day: h.today() }); const lines = JSON.stringify(fs || {});
    ok(!/سایر/.test(lines), '#32 no accounting line for «سایر»', (fs && (fs.lines || [])).slice ? fs.lines : fs);
    const sid = uuid(), q = { op: 'next', id: u, st: 'tryin', days: 14, by: 'دکتر', sendId: sid };
    const n1 = await h.must('surgery', 'm61', q), n2 = await h.must('surgery', 'm61', q);
    ok(n1.ok && n2.ok && JSON.stringify(n1.nxt) === JSON.stringify(n2.nxt) && open(u).filter(t => t.kind === 'reno' && t.info === 'tryin').length === 1, '#32 the same m61 step sent twice (same sendId): done once', { n1, n2 });
  });
  /* ================= page ================= */
  const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const login = async (role, vw = 1400, vh = 900, dark = false) => { const cx = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: dark ? 'dark' : 'light' }); await cx.route(/googleapis|gstatic/, r => r.abort()); const p = await cx.newPage(); p.on('pageerror', x => PE.push(x.message.slice(0, 200))); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return { cx, p } };
  const S = p => p.evaluate(() => { const s = document.querySelector('#m61Sheet'); return { open: !!s && !s.hidden, txt: s ? s.innerText.replace(/\s+/g, ' ') : '', msg: (document.querySelector('#m61Msg') || {}).textContent || '', im: [...document.querySelectorAll('#m61Sheet .m61t.im')].map(x => x.dataset.m61t) } });
  const save = async p => { await p.click('#m61Save'); for (let i = 0; i < 60; i++) { const s = await S(p); if (!s.open || (s.msg && s.msg !== 'در حال ثبت…')) break; await W(250); } return S(p) };
  const shot = (p, n) => p.screenshot({ path: (process.env.SHOTS || process.env.TEMP || '/tmp') + '/g4-' + n + '.png' });
  try {
    const { p } = await login('surgery');
    const N2 = ['آزمایشی صفحه یک', 'آزمایشی صفحه دو', 'آزمایشی صفحه سه'], x1 = await toDis(N2[0]), x2 = await toDis(N2[1]), x3 = await toDis(N2[2]);
    // #32 «تست فریم» (no result chosen is not sent as «تکرار»)
    await p.evaluate(([id, n]) => m61Open(id, n), [x1, N2[0]]); await W(1500);
    await p.click('#m61Sheet [data-m61g="work"][data-v="frame"]'); await W(200);
    let s = await save(p), pr = P(x1);
    ok(!s.open && (pr.sess || []).length === 1 && /تست فریم/.test(pr.lastSess.note) && pr.lastSess.res === 'ok', '#32 page: «تست فریم» saved (result تأیید)', { msg: s.msg, sess: pr.sess });
    ok(pr.nxt && pr.nxt.st === 'tryin' && open(x1).some(t => t.kind === 'reno' && t.info === 'tryin'), '#32 page: the next step task for reception', pr.nxt);
    // #32 «سایر» with a note, and a note-only session
    await p.evaluate(([id, n]) => m61Open(id, n), [x1, N2[0]]); await W(1500);
    await p.click('#m61Sheet [data-m61g="work"][data-v="other"]'); await W(150); await p.fill('#m61note', 'پیچ شل بود؛ سفت شد'); s = await save(p); pr = P(x1);
    ok(!s.open && pr.sess.length === 2 && pr.lastSess.work === 'other' && /پیچ شل/.test(pr.lastSess.note), '#32 page: «سایر» with a note saved', { msg: s.msg, l: pr.lastSess });
    await p.evaluate(([id, n]) => m61Open(id, n), [x1, N2[0]]); await W(1500);
    await p.click('#m61Sheet [data-m61g="ev"][data-v="prob"]'); await W(150); await p.fill('#m61prob', 'درد خفیف'); s = await save(p); pr = P(x1);
    ok(!s.open && pr.sess.length === 3 && /درد خفیف/.test(pr.lastSess.note), '#32 page: a problem-only session saved', { msg: s.msg, l: pr.lastSess });
    // #32 retry: session + a failure the server refuses («بدون این دندان» on every implant), then «توقف»: one session, failure recorded
    await p.evaluate(([id, n]) => m61Open(id, n), [x2, N2[1]]); await W(1500);
    await p.click('#m61Sheet [data-m61g="work"][data-v="other"]'); await W(150); await p.fill('#m61note', 'معاینه');
    for (const k of (await S(p)).im) { await p.click(`#m61Sheet [data-m61t="${k}"]`); await W(150); await p.click(`#m61Sheet [data-m61g="ft"][data-v="${k}"]`); await W(150); }
    await p.click('#m61Sheet [data-m61g="fo"][data-v="wo"]'); await W(150); s = await save(p);
    ok(s.open && /توقف/.test(s.msg) && (P(x2).sess || []).length === 1, '#32 page: first save — session stored, failure refused with the reason', { msg: s.msg, n: (P(x2).sess || []).length });
    await p.click('#m61Sheet [data-m61g="fo"][data-v="stop"]'); await W(150); s = await save(p); pr = P(x2);
    ok(!s.open && (pr.sess || []).length === 1 && pr.stage === 'fail', '#32 page: second save — the session is not repeated, failure «توقف» recorded', { msg: s.msg, n: (pr.sess || []).length, st: pr.stage });
    // #19 no «تحویل شده» chip; #31 hold of every implant: only ok / stop
    await p.evaluate(([id, n]) => m61Open(id, n), [x3, N2[2]]); await W(1500); const k3 = (await S(p)).im[0];
    await p.click(`#m61Sheet [data-m61t="${k3}"]`); await W(200);
    const chips = await p.evaluate(() => [...document.querySelectorAll('#m61Sheet [data-m61st]')].map(x => x.dataset.m61st));
    ok(chips.length > 3 && !chips.includes('done'), '#19 page: no «تحویل شده» stage chip', chips);
    await p.click('#m61Sheet [data-m61x]'); await W(200);
    await h.must('surgery', 'm61', { op: 'hold', id: x3, teeth: IMPS(x3), note: 'لق', by: 'دکتر' });
    for (const [vw, vh, dark] of [[1400, 900, false], [375, 812, false], [1400, 900, true], [375, 812, true]]) {
      const tag = vw + (dark ? '-dark' : '-light'), { cx, p: q } = await login('surgery', vw, vh, dark);
      await q.evaluate(([id, n]) => m61Open(id, n), [x3, N2[2]]); await W(1500);
      const ds = await q.evaluate(() => [...document.querySelectorAll('#m61Sheet [data-m61g="dec"]')].map(x => x.dataset.v));
      ok(ds.join() === 'ok,stop', '#31 page ' + tag + ': every implant held — only «مشکلی ندارد» / «توقف»', ds);
      const lay = await q.evaluate(() => { const i = document.querySelector('#m61Sheet .in'), bs = [...document.querySelectorAll('#m61Sheet .m61op button')]; return { side: document.documentElement.scrollWidth <= innerWidth + 1 && i.scrollWidth <= i.clientWidth + 1, fit: bs.every(x => x.scrollWidth <= x.clientWidth + 2 && x.getBoundingClientRect().width > 80) } });
      ok(lay.side && lay.fit, '#31 page ' + tag + ': hold box fits (no side scroll, buttons whole)', lay); await shot(q, 'hold-' + tag);
      await q.click('#m61Sheet [data-m61x]'); await W(150);
      await q.evaluate(([id, n]) => m61Open(id, n), [x1, N2[0]]); await W(1500); await q.click('#m61Sheet .m61t.im'); await W(200);
      const l2 = await q.evaluate(() => { const i = document.querySelector('#m61Sheet .in'); return document.documentElement.scrollWidth <= innerWidth + 1 && i.scrollWidth <= i.clientWidth + 1 });
      ok(l2, '#19 page ' + tag + ': stage chips fit', l2); await shot(q, 'sheet-' + tag); await cx.close();
    }
    ok(!PE.length, 'no page errors', PE);
  } finally { await br.close(); }
} catch (e2) { console.log('ERR', String(e2 && e2.stack || e2).slice(0, 900)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
