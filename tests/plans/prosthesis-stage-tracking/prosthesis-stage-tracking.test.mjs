// prosthesis-stage-tracking.test.mjs: audit2 group G4 (prosthesis «ادامه درمان», m61) — report items #17, #18, #19, #31, #32. Fake patients only.
//  #17 a stage move outside m61 (prosSet, prosAct ok, lab order …) moves the teeth behind it up (pros.ts in step); op ts never pulls the patient's
//      stage back when the request changed no tooth (also when an old page sends the old stored stages back); every move of the stage is logged
//  #18 a crown delivery on some teeth: only those teeth become «تحویل شد», the patient stays at the tooth furthest behind, only the lab orders whose
//      teeth are all delivered close, no recall / 1-week call yet; the last delivery closes everything (prosSet done: labs, recall, pweek)
//  #19 op ts refuses «تحویل شد» for a tooth that is not delivered; the page has no «تحویل شده» stage chip
//  #31 the surgeon's «پونتیک» / «بدون این دندان» on a referral of every live implant is refused with no change (hold, task, history stay); the page
//      offers only «مشکلی ندارد» / «توقف» there; «توقف» works; on a referral of some teeth «بدون این دندان» works and only then clears the hold
//  #32 «ادامه درمان» saves «سایر», «تست فریم» and a note-only session; a save repeated after an error does not repeat the steps already done
// Run: node scripts/run-test.mjs tests/plans/prosthesis-stage-tracking/prosthesis-stage-tracking.test.mjs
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
const [a, b, c, d, e, f, g, u] = [await toDis(N[0]), await toDis(N[1]), await toDis(N[2]), await toDis(N[3]), await toDis(N[4]), await toDis(N[5]), await toDis(N[6]), await toDis(N[7])];
const NR = ['آزمایشی بازبینی یک', 'آزمایشی بازبینی دو', 'آزمایشی بازبینی سه', 'آزمایشی بازبینی چهار', 'آزمایشی بازبینی پنج', 'آزمایشی بازبینی شش', 'آزمایشی بازبینی هفت', 'آزمایشی بازبینی هشت'];
const RV = []; for (const n of NR) RV.push(await toDis(n)); await h.travel(1);
const SG = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg); const setSG = (id, sg) => h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}' where id='${id}'`);
const addImp = (id, k, rs) => { const sg = SG(id), s0 = sg.sessions[0], k0 = Object.keys(s0.imp)[0]; s0.imp[k] = Object.assign({}, s0.imp[k0], rs ? { rs } : {}); if (!rs) delete s0.imp[k].rs; delete s0.imp[k].rep; setSG(id, sg); };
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
    { const pu = P(u); pu.stage = 'impr'; pu.map = PT(u); setP(u, pu); } /* audit2 final review: at impr a «سایر» session must bill nothing */
    const r = await h.call('surgery', 'prosSess', { id: u, pt: PT(u), work: 'other', note: 'پیچ شل بود؛ سفت شد', by: 'دکتر', sendId: uuid() }), p = P(u);
    ok(r && r.ok && (p.sess || []).length === 1 && p.lastSess.work === 'other' && /پیچ شل/.test(p.lastSess.note), '#32 work «سایر» saved', { r, s: p.lastSess });
    const r0 = await h.call('surgery', 'prosSess', { id: u, pt: PT(u), work: 'other', note: '', by: 'دکتر', sendId: uuid() });
    ok(r0 && r0.ok === false && (P(u).sess || []).length === 1, '#32 «سایر» without a note still asks for it', r0);
    const fs = await h.call('staff', 'finSuggest', { id: u, day: h.today() }); const lines = JSON.stringify(fs || {});
    ok(!/سایر|قالبگیری|تحویل|امتحان رزین/.test(lines) && P(u).stage, '#32 no accounting line for «سایر»', (fs && (fs.lines || [])).slice ? fs.lines : fs);
    const sid = uuid(), q = { op: 'next', id: u, st: 'tryin', days: 14, by: 'دکتر', sendId: sid };
    const n1 = await h.must('surgery', 'm61', q), n2 = await h.must('surgery', 'm61', q);
    ok(n1.ok && n2.ok && JSON.stringify(n1.nxt) === JSON.stringify(n2.nxt) && open(u).filter(t => t.kind === 'reno' && t.info === 'tryin').length === 1, '#32 the same m61 step sent twice (same sendId): done once', { n1, n2 });
  });
  /* ================= review points ================= */
  await blk(async () => {
    const [v, w, y, z, z2, z3] = RV;
    // R1/R5: a page opened before the stage moved sends the stages it opened with (ts0) — no pull back
    const [v0, v1] = IMPS(v); const lidV = uuid();
    await h.must('surgery', 'prosSess', { id: v, work: 'impr', pt: PT(v), note: 'قالب', by: 'دکتر', sendId: uuid() });
    await h.must('surgery', 'labNew', { id: v, lid: lidV, order: ord(IMPS(v)), due: '' });
    await h.must('surgery', 'm61', { op: 'ts', id: v, ts: {}, by: 'دکتر' }); const T0 = { [v0]: 'lab', [v1]: 'lab' };
    await h.must('staff', 'prosSet', { id: v, stage: 'tryin', by: 'منشی', note: 'کار آمد' });
    let r = await h.must('surgery', 'm61', { op: 'ts', id: v, ts: T0, ts0: T0, by: 'دکتر' });
    ok(r.stage === 'tryin' && P(v).stage === 'tryin' && P(v).ts[v0] === 'tryin' && P(v).ts[v1] === 'tryin', 'R1 stale page (ts0 = lab) after the stage moved to tryin: no pull back', { r, ts: P(v).ts });
    // R4: a backward move (the clinic sends the work back to the lab) brings the teeth down with it; a later change of one tooth keeps «lab»
    const lv = h.sql(`select id from labs where plan='${v}' and st not in ('done','cancel') order by created desc limit 1`)[0].id;
    h.sql(`update labs set st='ready' where id='${lv}'`); /* the lab delivered it (the lab's own steps are not this test's) */
    r = await h.must('surgery', 'labSet', { lid: lv, st: 'redo', note: 'رنگ عوض شود', by: 'دکتر' });
    ok(P(v).stage === 'lab' && P(v).ts[v0] === 'lab' && P(v).ts[v1] === 'lab', 'R4 labSet redo: the teeth come down to lab', { st: P(v).stage, ts: P(v).ts });
    r = await h.must('surgery', 'm61', { op: 'ts', id: v, ts: { [v0]: 'tryin' }, by: 'دکتر' });
    ok(r.stage === 'lab' && P(v).stage === 'lab' && P(v).after, 'R4 one tooth changed after the redo: the patient stays at lab (redo marker kept)', { r, after: P(v).after });
    await h.must('staff', 'prosSet', { id: v, stage: 'deliv', by: 'منشی', note: '' }); const pv = P(v); pv.ts = { [v0]: 'done', [v1]: 'deliv' }; setP(v, pv);
    await h.must('staff', 'prosSet', { id: v, stage: 'tryin', by: 'منشی', note: 'برگشت' });
    ok(P(v).ts[v1] === 'tryin' && P(v).ts[v0] === 'done', 'R4 prosSet to an earlier stage: teeth come down, «تحویل شد» stays', P(v).ts);
    // R2/R8: «توقف» whose failure was already recorded (the first try failed after it): the retry clears the hold, no second failure
    await h.must('surgery', 'm61', { op: 'hold', id: w, teeth: IMPS(w), note: 'لق', by: 'دکتر پروتز' }); await W(5);
    await h.must('surgery', 'prosAct', { id: w, op: 'fail', teeth: IMPS(w), note: 'نیمه‌ی اول', by: 'جراح' });
    const nf = open(w, 'pfail').length;
    r = await h.call('surgery', 'm61', { op: 'dec', id: w, dec: 'stop', by: 'جراح', sendId: uuid() }); let p = P(w);
    ok(r && r.ok && !p.hold && p.stage === 'fail' && (p.holds || []).length === 1 && open(w, 'pfail').length === nf && !open(w).some(t => t.kind === 'reno' && t.info === 'check'), 'R2 «توقف» retried after the failure was recorded: hold cleared, no second failure', { r, hold: p.hold, t: open(w) });
    // «پونتیک» whose failure was already recorded: the retry clears the hold and sets the pontic in one write
    const [y0] = IMPS(y); await h.must('surgery', 'm61', { op: 'hold', id: y, teeth: [y0], note: 'لق', by: 'دکتر پروتز' }); await W(5);
    await h.must('surgery', 'prosAct', { id: y, op: 'fail', cont: 1, teeth: [y0], note: 'نیمه‌ی اول', by: 'جراح' }); const nfs = (P(y).fails || []).length;
    r = await h.call('surgery', 'm61', { op: 'dec', id: y, dec: 'pon', by: 'جراح', sendId: uuid() }); p = P(y);
    ok(r && r.ok && !p.hold && (p.fails || []).length === nfs && p.map && p.map[y0] === 'p' && p.fails.some(f => f.pon) && /پونتیک شد/.test(JSON.stringify(p.log.slice(-2))), 'R2 «پونتیک» retried: hold cleared, pontic set, no second failure', { r, map: p.map, fails: p.fails });
    // R7: a fixture removed on the surgery day (not placed again) is not a live tooth — the delivery of the others closes the case
    addImp(z, 'LL8', 'fail'); await h.must('staff', 'prosSet', { id: z, stage: 'deliv', by: 'منشی', note: '' }); await h.must('surgery', 'm61', { op: 'ts', id: z, ts: {}, by: 'دکتر' });
    const zt = IMPS(z).filter(k => k !== 'LL8');
    r = await h.must('surgery', 'prosSess', { id: z, work: 'deliv', labAck: 1, noLabAck: 1, pt: PT(z, zt), note: 'همه', by: 'دکتر', sendId: uuid() });
    ok(P(z).stage === 'done' && open(z, 'recall').length === 1 && !('LL8' in (P(z).ts || {})), 'R7 removed fixture: the delivery of the rest closes the case (done, recall)', { st: P(z).stage, ts: P(z).ts });
    // an implant tooth that is not an abutment of the map: a delivery of every abutment of the map is the whole delivery
    addImp(z2, 'LL8'); const p2 = P(z2); p2.map = PT(z2, IMPS(z2).filter(k => k !== 'LL8')); setP(z2, p2);
    await h.must('staff', 'prosSet', { id: z2, stage: 'deliv', by: 'منشی', note: '' }); await h.must('surgery', 'm61', { op: 'ts', id: z2, ts: {}, by: 'دکتر' });
    r = await h.must('surgery', 'prosSess', { id: z2, work: 'deliv', labAck: 1, noLabAck: 1, pt: P(z2).map, note: 'همه', by: 'دکتر', sendId: uuid() });
    ok(P(z2).stage === 'done' && open(z2, 'recall').length === 1, 'R7 every abutment of the map delivered: done (an extra implant tooth not in the map does not hold it)', { st: P(z2).stage });
    // R6: a partial delivery that moves the stage clears the leftover wait / redo marker
    const [q0, q1] = IMPS(z3); await h.must('staff', 'prosSet', { id: z3, stage: 'deliv', by: 'منشی', note: '' });
    const p3 = P(z3); p3.map = PT(z3); p3.ts = { [q0]: 'deliv', [q1]: 'tryin' }; p3.stage = 'tryin'; p3.wait = { at: new Date().toISOString(), k: 'tryin' }; p3.after = 'tryin'; setP(z3, p3);
    r = await h.must('surgery', 'prosSess', { id: z3, work: 'deliv', labAck: 1, noLabAck: 1, pt: PT(z3, [q1]), note: 'دندان ' + q1, by: 'دکتر', sendId: uuid() }); p = P(z3);
    ok(p.stage === 'deliv' && p.ts[q1] === 'done' && !p.wait && !p.after, 'R6 partial delivery moved the stage: wait / after cleared', { st: p.stage, ts: p.ts, wait: p.wait, after: p.after });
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
    await p.evaluate(([id, n]) => openProsthesisActionSheet(id, n), [x1, N2[0]]); await W(1500);
    await p.click('#m61Sheet [data-m61g="work"][data-v="frame"]'); await W(200);
    let s = await save(p), pr = P(x1);
    ok(!s.open && (pr.sess || []).length === 1 && /تست فریم/.test(pr.lastSess.note) && pr.lastSess.res === 'ok', '#32 page: «تست فریم» saved (result تأیید)', { msg: s.msg, sess: pr.sess });
    ok(pr.nxt && pr.nxt.st === 'tryin' && open(x1).some(t => t.kind === 'reno' && t.info === 'tryin'), '#32 page: the next step task for reception', pr.nxt);
    // #32 «سایر» with a note, and a note-only session
    await p.evaluate(([id, n]) => openProsthesisActionSheet(id, n), [x1, N2[0]]); await W(1500);
    await p.click('#m61Sheet [data-m61g="work"][data-v="other"]'); await W(150); await p.fill('#m61note', 'پیچ شل بود؛ سفت شد'); s = await save(p); pr = P(x1);
    ok(!s.open && pr.sess.length === 2 && pr.lastSess.work === 'other' && /پیچ شل/.test(pr.lastSess.note), '#32 page: «سایر» with a note saved', { msg: s.msg, l: pr.lastSess });
    await p.evaluate(([id, n]) => openProsthesisActionSheet(id, n), [x1, N2[0]]); await W(1500);
    await p.click('#m61Sheet [data-m61g="ev"][data-v="prob"]'); await W(150); await p.fill('#m61prob', 'درد خفیف');
    /* audit2 money R2-B: the same work and teeth already recorded today (only the note differs) — the doctor is asked; «بله» records the second session */
    let q32 = ''; const sv32 = save(p); for (let i = 0; i < 60 && !q32; i++) { q32 = await p.evaluate(() => { const x = $('uxAskSh'); return x && !x.hidden ? ($('uxAskT') || {}).textContent : '' }); if (q32) await p.click('#uxAskOk'); else await W(200); }
    s = await sv32; pr = P(x1);
    ok(/ثبت شده است/.test(q32) && !s.open && pr.sess.length === 3 && /درد خفیف/.test(pr.lastSess.note), '#32 page: a problem-only session saved (same work and teeth today: asked, «بله»)', { q32, msg: s.msg, l: pr.lastSess });
    // #32 retry: a failure the server refuses («بدون این دندان» on every implant; audit2 M2 #6: no longer offered, refused before the session), then «توقف»: one session, failure recorded
    await p.evaluate(([id, n]) => openProsthesisActionSheet(id, n), [x2, N2[1]]); await W(1500);
    await p.click('#m61Sheet [data-m61g="work"][data-v="other"]'); await W(150); await p.fill('#m61note', 'معاینه');
    for (const k of (await S(p)).im) { await p.click(`#m61Sheet [data-m61t="${k}"]`); await W(150); await p.click(`#m61Sheet [data-m61g="ft"][data-v="${k}"]`); await W(150); }
    await p.evaluate(() => { continueTreatmentState.fo = 'wo' }); s = await save(p);
    ok(s.open && /توقف/.test(s.msg) && (P(x2).sess || []).length === 0, '#32 page: first save — failure refused with the reason, before the session', { msg: s.msg, n: (P(x2).sess || []).length });
    await p.click('#m61Sheet [data-m61g="fo"][data-v="stop"]'); await W(150); s = await save(p); pr = P(x2);
    ok(!s.open && (pr.sess || []).length === 1 && pr.stage === 'fail', '#32 page: second save — the session is not repeated, failure «توقف» recorded', { msg: s.msg, n: (pr.sess || []).length, st: pr.stage });
    // R3: a step already saved whose choices were changed since is not sent again with the new ones: a clear message (a later step refused once: the next step)
    const x6 = RV[6]; await p.evaluate(([id, n]) => openProsthesisActionSheet(id, n), [x6, NR[6]]); await W(1500);
    await p.click('#m61Sheet [data-m61g="work"][data-v="other"]'); await W(150); await p.fill('#m61note', 'معاینه');
    if (!(await p.evaluate(() => !!(continueTreatmentState && continueTreatmentState.nx)))) { await p.click('#m61Sheet [data-m61g="nx"]'); await W(150); }
    let nx1 = 0; const rtN = (r, rq) => { let b = {}; try { b = JSON.parse(rq.postData() || '{}') } catch (e) { } if (rq.method() === 'POST' && b.action === 'm61' && b.op === 'next' && !nx1++) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'خطای آزمون' }) }); return r.fallback() };
    await p.route('**', rtN); s = await save(p); await p.unroute('**', rtN);
    await p.fill('#m61note', 'معاینه‌ی دوم'); s = await save(p); pr = P(x6);
    ok(s.open && /با انتخاب‌های دیگری ثبت شده/.test(s.msg) && (pr.sess || []).length === 1 && /معاینه$/.test(pr.lastSess.note) && pr.stage !== 'fail', 'R3 page: changed choices of a saved step — clear message, nothing sent twice', { msg: s.msg, n: (pr.sess || []).length, st: pr.stage });
    await p.click('#m61Sheet [data-m61x]'); await W(200);
    // R1: the sheet opened before the stage moved elsewhere; a save of the next step only does not pull the patient back
    const x5 = RV[7]; await h.must('surgery', 'prosSess', { id: x5, work: 'impr', pt: PT(x5), note: 'قالب', by: 'دکتر', sendId: uuid() }); await h.must('surgery', 'm61', { op: 'ts', id: x5, ts: {}, by: 'دکتر' });
    await p.evaluate(([id, n]) => openProsthesisActionSheet(id, n), [x5, NR[7]]); await W(1500);
    await h.must('staff', 'prosSet', { id: x5, stage: 'tryin', by: 'منشی', note: 'کار آمد' });
    if (!(await p.evaluate(() => !!(continueTreatmentState && continueTreatmentState.nx)))) { await p.click('#m61Sheet [data-m61g="nx"]'); await W(150); }
    s = await save(p); pr = P(x5);
    ok(!s.open && pr.stage === 'tryin' && Object.values(pr.ts).every(v => v === 'tryin'), 'R1 page: sheet opened at lab, stage moved to tryin meanwhile, next-step save keeps tryin', { msg: s.msg, st: pr.stage, ts: pr.ts });
    // #19 no «تحویل شده» chip; #31 hold of every implant: only ok / stop
    await p.evaluate(([id, n]) => openProsthesisActionSheet(id, n), [x3, N2[2]]); await W(1500); const k3 = (await S(p)).im[0];
    await p.click(`#m61Sheet [data-m61t="${k3}"]`); await W(200);
    const chips = await p.evaluate(() => [...document.querySelectorAll('#m61Sheet [data-m61st]')].map(x => x.dataset.m61st));
    ok(chips.length > 3 && !chips.includes('done'), '#19 page: no «تحویل شده» stage chip', chips);
    await p.click('#m61Sheet [data-m61x]'); await W(200);
    await h.must('surgery', 'm61', { op: 'hold', id: x3, teeth: IMPS(x3), note: 'لق', by: 'دکتر' });
    for (const [vw, vh, dark] of [[1400, 900, false], [375, 812, false], [1400, 900, true], [375, 812, true]]) {
      const tag = vw + (dark ? '-dark' : '-light'), { cx, p: q } = await login('surgery', vw, vh, dark);
      await q.evaluate(([id, n]) => openProsthesisActionSheet(id, n), [x3, N2[2]]); await W(1500);
      const ds = await q.evaluate(() => [...document.querySelectorAll('#m61Sheet [data-m61g="dec"]')].map(x => x.dataset.v));
      ok(ds.join() === 'ok,stop', '#31 page ' + tag + ': every implant held — only «مشکلی ندارد» / «توقف»', ds);
      const lay = await q.evaluate(() => { const i = document.querySelector('#m61Sheet .in'), bs = [...document.querySelectorAll('#m61Sheet .m61op button')]; return { side: document.documentElement.scrollWidth <= innerWidth + 1 && i.scrollWidth <= i.clientWidth + 1, fit: bs.every(x => x.scrollWidth <= x.clientWidth + 2 && x.getBoundingClientRect().width > 80) } });
      ok(lay.side && lay.fit, '#31 page ' + tag + ': hold box fits (no side scroll, buttons whole)', lay); await shot(q, 'hold-' + tag);
      await q.click('#m61Sheet [data-m61x]'); await W(150);
      await q.evaluate(([id, n]) => openProsthesisActionSheet(id, n), [x1, N2[0]]); await W(1500); await q.click('#m61Sheet .m61t.im'); await W(200);
      const l2 = await q.evaluate(() => { const i = document.querySelector('#m61Sheet .in'); return document.documentElement.scrollWidth <= innerWidth + 1 && i.scrollWidth <= i.clientWidth + 1 });
      ok(l2, '#19 page ' + tag + ': stage chips fit', l2); await shot(q, 'sheet-' + tag); await cx.close();
    }
    ok(!PE.length, 'no page errors', PE);
  } finally { await br.close(); }
} catch (e2) { console.log('ERR', String(e2 && e2.stack || e2).slice(0, 900)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
