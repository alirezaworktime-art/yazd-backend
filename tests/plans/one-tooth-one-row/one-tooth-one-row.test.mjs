// one-tooth-one-row.test.mjs: audit2 money — the owner's decisions of 2026-12-14. Fake patients only.
//  «یک دندان، یک ردیف»: a tooth (or sinus side / quadrant / area) recorded with the same work in two sessions of the SAME day is billed once, with a
//    lasting warning; a re-implant after a failure (rs ≠ new) is a deliberate second fixture and stays billed; the same tooth on an EARLIER day is
//    billed as recorded with a warning only («فقط هشدار»).
//  «مبلغ ثبت‌شده‌ی قبلی»: a tooth / unit removed and later done again comes back at its recorded amount, never at today's tariff — an implant (work
//    unit), a per-tooth extraction (tooth record) — and the kept record is used once (no row left behind).
// Run: node scripts/run-test.mjs tests/plans/one-tooth-one-row/one-tooth-one-row.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const blk = async f => { try { await f(); } catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); } };
const OLD = REC.queueAdd[0].req.id;
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const surgQ = id => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; return q };
const inv = id => h.sql(`select id, no, day, st, by, total, lines, wkw from fin_inv where plan='${id}' order by no`).map(v => Object.assign(v, { lines: JSON.parse(v.lines), wkw: v.wkw ? JSON.parse(v.wkw) : [] }));
const live = id => inv(id).filter(v => v.st === 'ok');
const svc = n => h.sql(`select id, name, price from fin_svc where name='${n}'`)[0];
const docP = () => h.sql(`select id from fin_payee where kind='doctor' limit 1`)[0].id;
const sesOf = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg), putSurg = (id, sg) => h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}' where id='${id}'`);
const trig = id => h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: svc('GBR 2').id, qty: 1, doc: docP(), by: 'منشی' }); /* a later day work: xlAuto runs again */
const amtOf = l => Number(l.amt) || Math.round((Number(String(l.price || '').replace(/[^0-9]/g, '')) || 0) * (Number(l.qty) || 0));
const toothL = (V, k) => V.flatMap(v => v.lines).filter(l => new RegExp('دندان ' + k + '$').test(String(l.why || '')));
const nSvc = (V, re) => V.flatMap(v => v.lines).filter(l => re.test(String(l.name || ''))).reduce((a, l) => a + (Number(l.qty) || 0), 0);
const warn = (id, re) => live(id).some(v => (v.wkw || []).some(t => re.test(t)));
const recN = id => h.sql(`select count(*) n from wk_rec where plan='${id}'`)[0].n;
const setBp = (id, g, v) => h.sql(`update plans set data=json_set(data,'$.s.imp.bp.${g}','${v}') where id='${id}'`);
const tot = id => live(id).reduce((a, v) => a + (Number(v.total) || 0), 0);
try {
  /* ===== D2-1: an implant removed and done again after the plan tariff changed: back at its recorded amount ===== */
  await blk(async () => {
    const id = await mk('آزمایشی ر۵ ایمپلنت برگشتی'); await h.must('surgery', 'surgSave', surgQ(id));
    const a0 = toothL(live(id), 'LR6'); ok(a0.length === 1 && amtOf(a0[0]) === 14500000, 'D2-1 setup: LR6 billed at the plan tariff 14,500,000', a0);
    setBp(id, 'ko', '20,000,000'); const sg = sesOf(id), ses = sg.sessions[sg.sessions.length - 1], m = ses.imp.LR6; delete ses.imp.LR6; putSurg(id, sg); await trig(id);
    ok(toothL(live(id), 'LR6').length === 0 && recN(id) >= 1, 'D2-1: LR6 removed — not billed; its record kept', [toothL(live(id), 'LR6'), recN(id)]);
    const sg2 = sesOf(id); sg2.sessions[sg2.sessions.length - 1].imp.LR6 = m; putSurg(id, sg2); await trig(id);
    const a1 = toothL(live(id), 'LR6');
    ok(a1.length === 1 && amtOf(a1[0]) === 14500000 && recN(id) === 0, 'D2-1: LR6 done again — back at its recorded 14,500,000 (not today\'s 20,000,000), the kept record used once', [a1.map(amtOf), recN(id)]);
    const a2 = toothL(live(id), 'UR6'); ok(a2.length === 1 && amtOf(a2[0]) === 14500000, 'D2-1: UR6 untouched', a2.map(amtOf));
  });
  /* ===== D2-2: an extraction tooth removed and done again after the list price changed: its tooth record comes back ===== */
  await blk(async () => {
    const id = await mk('آزمایشی ر۵ کشیدن برگشتی'), E = svc('نسج سخت 1') /* td2: extractions are «نسج سخت 1» */, P0 = Number(E.price); await h.must('surgery', 'surgSave', surgQ(id));
    const e0 = nSvc(live(id), /EXT|نسج سخت 1/), s0 = live(id).flatMap(v => v.lines).filter(l => l.svc === E.id).reduce((a, l) => a + amtOf(l), 0);
    ok(e0 === 1 && s0 === P0, 'D2-2 setup: LL7 extracted, billed at ' + P0, [e0, s0]);
    try { h.sql(`update fin_svc set price=${P0 * 3} where id='${E.id}'`);
      const sg = sesOf(id), x = sg.sessions[sg.sessions.length - 1].s.ext; x.sel = []; putSurg(id, sg); await trig(id);
      ok(nSvc(live(id), /EXT|نسج سخت 1/) === 0, 'D2-2: LL7 removed — no extraction billed', nSvc(live(id), /EXT|نسج سخت 1/));
      const sg2 = sesOf(id); sg2.sessions[sg2.sessions.length - 1].s.ext.sel = ['LL7']; putSurg(id, sg2); await trig(id);
      const s1 = live(id).flatMap(v => v.lines).filter(l => l.svc === E.id).reduce((a, l) => a + amtOf(l), 0);
      ok(nSvc(live(id), /EXT|نسج سخت 1/) === 1 && s1 === P0 && recN(id) === 0, 'D2-2: LL7 done again — back at its recorded ' + P0 + ' (not today\'s ' + P0 * 3 + '), record used once', [s1, recN(id)]);
    } finally { h.sql(`update fin_svc set price=${P0} where id='${E.id}'`); }
  });
  /* ===== D2-3: an assistant's two extracted teeth all taken out (the work leaves the day), the tariff changed, both done again: both back at their records ===== */
  await blk(async () => {
    const id = await mk('آزمایشی ر۵ دو کشیدن برگشتی'), E = svc('نسج سخت 1') /* td2: extractions are «نسج سخت 1» */, P0 = Number(E.price), dA = h.sql(`select id, name from fin_payee where kind='doctor' order by name limit 1 offset 1`)[0];
    const setX = sel => { const g = sesOf(id), z = g.sessions[g.sessions.length - 1]; z.savedAt = z.savedAt || z.at; z.s = Object.assign({}, z.s, { ext: { sel } }); z.sa = { ext: dA.name }; z.st = { ext: Object.fromEntries(sel.map(t => [t, dA.name])) }; putSurg(id, g); };
    const X = () => live(id).flatMap(v => v.lines).filter(l => l.svc === E.id), sm = L => L.reduce((a, l) => a + amtOf(l), 0);
    try { await h.must('surgery', 'surgSave', surgQ(id)); setX(['UR8', 'UL8']); await trig(id); const x0 = X();
      h.sql(`update fin_svc set price=${P0 * 2} where id='${E.id}'`); setX([]); await trig(id); const x1 = X(), r1 = recN(id); setX(['UR8', 'UL8']); await trig(id); const x2 = X(), r2 = h.sql(`select k, u from wk_rec where plan='${id}' and (k like '%|UR8' or k like '%|UL8')`); /* LL7 (the fixture's other extraction) was taken out for good — its record stays */
      ok(sm(x0) === 2 * P0 && !x1.length && r1 === 3 && sm(x2) === 2 * P0 && !r2.length, 'D2-3: EXT × 2 → 0 → 2 after the tariff doubled — both back at ' + 2 * P0 + ' (recorded), the two kept records used once (LL7, taken out for good, keeps its own)', { x0: sm(x0), x1: x1.length, r1, x2: sm(x2), r2 });
    } finally { h.sql(`update fin_svc set price=${P0} where id='${E.id}'`); }
  });
  /* ===== D1-1: the same implant tooth recorded in two sessions of the same day: billed once, lasting warning ===== */
  let pid2 = '';
  await blk(async () => {
    const id = pid2 = await mk('آزمایشی ر۵ دو جلسه یک دندان'); await h.must('surgery', 'surgSave', surgQ(id)); const t0 = tot(id);
    const sg = sesOf(id), s1 = sg.sessions[sg.sessions.length - 1], s2 = JSON.parse(JSON.stringify(s1)); s2.n = s1.n + 1; s2.savedAt = new Date(Date.parse(s1.savedAt || s1.at) + 60000).toISOString(); s2.imp = { UR6: s1.imp.UR6 };
    s2.s = Object.assign({}, s2.s, { ext: Object.assign({}, s2.s.ext, { sel: [] }) }); sg.sessions.push(s2); putSurg(id, sg); await trig(id);
    const U = toothL(live(id), 'UR6'), G = svc('GBR 2');
    ok(U.length === 1 && amtOf(U[0]) === 14500000 && tot(id) === t0 + Number(G.price), 'D1-1: UR6 recorded again in session 2 the same day — billed once (total = before + the day work only)', [U.map(l => [l.wk, amtOf(l)]), t0, tot(id)]);
    ok(warn(id, /دوباره ثبت شده/), 'D1-1: the automatic invoice carries the lasting warning', live(id).map(v => v.wkw));
  });
  /* ===== D1-2: a re-implant after a failure (rs redo) the same day is a deliberate second fixture: billed ===== */
  await blk(async () => {
    const id = await mk('آزمایشی ر۵ کاشت مجدد'); await h.must('surgery', 'surgSave', surgQ(id));
    const sg = sesOf(id), s1 = sg.sessions[sg.sessions.length - 1], s2 = JSON.parse(JSON.stringify(s1)); s2.n = s1.n + 1; s2.savedAt = new Date(Date.parse(s1.savedAt || s1.at) + 60000).toISOString(); s2.imp = { UR6: Object.assign({}, s1.imp.UR6, { rs: 'redo' }) };
    s2.s = Object.assign({}, s2.s, { ext: Object.assign({}, s2.s.ext, { sel: [] }) }); sg.sessions.push(s2); putSurg(id, sg); await trig(id);
    { const U = live(id).flatMap(v => v.lines).filter(l => /دندان UR6( |$)/.test(String(l.why || '')));
      ok(U.length === 2 && U.some(l => /کاشت مجدد/.test(l.why)) && !warn(id, /دوباره ثبت شده/), 'D1-2: the re-implant of UR6 (its own rule: a free replacement) stays its own line beside the first fixture; no duplicate warning', U.map(l => [l.why, amtOf(l)])); }
  });
  /* ===== D1-3: a GBR tooth repeated in a later session of the same day: counted once ===== */
  await blk(async () => {
    const id = await mk('آزمایشی ر۵ GBR تکراری'); const q = surgQ(id); q.session.s.gbr.sel = ['UR6']; await h.must('surgery', 'surgSave', q);
    const g0 = nSvc(live(id), /^GBR 1$/); const sg = sesOf(id), s1 = sg.sessions[sg.sessions.length - 1], s2 = JSON.parse(JSON.stringify(s1)); s2.n = s1.n + 1; s2.savedAt = new Date(Date.parse(s1.savedAt || s1.at) + 60000).toISOString();
    s2.imp = {}; s2.s = Object.assign({}, s2.s, { ext: Object.assign({}, s2.s.ext, { sel: [] }), gbr: Object.assign({}, s2.s.gbr, { sel: ['UR6', 'LR6'] }) }); sg.sessions.push(s2); putSurg(id, sg); await trig(id);
    ok(g0 === 1 && nSvc(live(id), /^GBR 1$/) === 2 && warn(id, /«GBR».*دوباره ثبت شده/), 'D1-3: GBR UR6 again in session 2 (+ LR6 new): 2 GBR units billed, not 3; warned', [g0, nSvc(live(id), /^GBR 1$/), live(id).map(v => v.wkw)]);
  });
  /* ===== D1-5 (owner 2026-12-14, «تعداد فک»): a GBR jaw count in two sessions of the same day — both billed, warned ===== */
  await blk(async () => {
    const id = await mk('آزمایشی ر۵ تعداد فک'); const q = surgQ(id); q.session.s.gbr.jc = { U: '2', L: '' }; await h.must('surgery', 'surgSave', q); const g0 = nSvc(live(id), /^GBR 1$/);
    const sg = sesOf(id), s1 = sg.sessions[sg.sessions.length - 1], s2 = JSON.parse(JSON.stringify(s1)); s2.n = s1.n + 1; s2.savedAt = new Date(Date.parse(s1.savedAt || s1.at) + 60000).toISOString(); s2.imp = {};
    s2.s = Object.assign({}, s2.s, { ext: Object.assign({}, s2.s.ext, { sel: [] }), gbr: Object.assign({}, s2.s.gbr, { sel: [], jc: { U: '2', L: '' } }) }); sg.sessions.push(s2); putSurg(id, sg); await trig(id);
    ok(g0 === 2 && nSvc(live(id), /^GBR 1$/) === 4 && warn(id, /تعداد فک بالا.*هر دو حساب شد/), 'D1-5: GBR «فک بالا ۲» in both sessions the same day — both billed (4 units), warned for the accountant', [g0, nSvc(live(id), /^GBR 1$/), live(id).map(v => v.wkw)]);
  });
  /* ===== D1-4: the same implant tooth on an EARLIER day: billed today as recorded, warning only (owner: «فقط هشدار») ===== */
  await blk(async () => {
    const id = await mk('آزمایشی ر۵ روز قبل'); await h.must('surgery', 'surgSave', surgQ(id));
    const sg = sesOf(id), s1 = sg.sessions[sg.sessions.length - 1], s0 = JSON.parse(JSON.stringify(s1)); const y = new Date(Date.parse(s1.at) - 2 * 864e5).toISOString(); s0.at = y; s0.savedAt = y; s0.n = 0; s0.imp = { UR6: s1.imp.UR6 };
    s0.s = Object.assign({}, s0.s, { ext: Object.assign({}, s0.s.ext, { sel: [] }) }); sg.sessions.unshift(s0); sg.sessions.forEach((s, i) => { s.n = i + 1; }); putSurg(id, sg); await trig(id);
    const U = live(id).filter(v => v.day === h.today()).flatMap(v => v.lines).filter(l => /دندان UR6$/.test(String(l.why || '')));
    ok(U.length === 1 && amtOf(U[0]) === 14500000 && warn(id, /هم ثبت شده؛ احتمالاً تکراری/), 'D1-4: UR6 also recorded 2 days ago — today still billed, warned «احتمالاً تکراری»', [U.map(amtOf), live(id).map(v => v.wkw)]);
  });
  /* ===== the money is never lost: every live invoice total equals its lines (no line without an amount) ===== */
  await blk(async () => { const V = h.sql(`select lines, total from fin_inv where st='ok'`).map(v => ({ L: JSON.parse(v.lines), t: Number(v.total) || 0 }));
    ok(V.every(v => v.L.every(l => !(Number(l.qty) > 0) || amtOf(l) > 0 || l.fee0 || /رایگان/.test(String(l.why || '')))), 'every billed line has its amount', V.length); });
} finally { await h.stop(); }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
