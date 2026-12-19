// sessions-forms-voids-a.test.mjs: audit2 money — verifier round 1 (2026-12-14) cases for «یک دندان، یک ردیف» and «مبلغ ثبت‌شده‌ی قبلی» across sessions, forms and voids. Fake patients only.
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + ' ' + String(JSON.stringify(x)).slice(0, 1200)); if (!c) bad++ };
const blk = async f => { try { await f(); } catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); } };
const OLD = REC.queueAdd[0].req.id;
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const surgQ = id => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; return q };
const inv = id => h.sql(`select id, no, day, st, by, total, lines, fr, wkw from fin_inv where plan='${id}' order by no`).map(v => Object.assign(v, { lines: JSON.parse(v.lines), fr: v.fr ? JSON.parse(v.fr) : [], wkw: v.wkw ? JSON.parse(v.wkw) : [] }));
const live = id => inv(id).filter(v => v.st === 'ok');
const svc = n => h.sql(`select id, name, price from fin_svc where name='${n}'`)[0];
const docP = () => h.sql(`select id from fin_payee where kind='doctor' limit 1`)[0].id;
const stFill = z => { const x = z && z.s && z.s.ext, w = z && z.sa && typeof z.sa === 'object' ? z.sa.ext : ''; if (!x || !w) return; const on = v => Array.isArray(v) ? v : Object.keys(v || {}).filter(k => v[k]);
  z.st = Object.assign({}, z.st || {}); z.st.ext = Object.assign(Object.fromEntries(on(x.sel).map(t => [t, w])), (z.st && z.st.ext) || {}); };
const sesOf = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg), putSurg = (id, sg) => { (sg.sessions || []).forEach(stFill); return h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}' where id='${id}'`); };
const trig = id => h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: svc('GBR 2').id, qty: 1, doc: docP(), by: 'منشی' });
const amtOf = l => Number(l.amt) || Math.round((Number(String(l.price || '').replace(/[^0-9]/g, '')) || 0) * (Number(l.qty) || 0));
const toothL = (V, k) => V.flatMap(v => v.lines).filter(l => new RegExp('دندان ' + k + '$').test(String(l.why || '')));
const byName = (V, re) => V.flatMap(v => v.lines).filter(l => re.test(String(l.name || '')));
const recs = id => h.sql(`select k, u from wk_rec where plan='${id}'`);
const units = id => h.sql(`select wk, n, svc, amt, fee, h, tt from wk_unit where plan='${id}' order by wk, n`);
const setBp = (id, g, v) => h.sql(`update plans set data=json_set(data,'$.s.imp.bp.${g}','${v}') where id='${id}'`);
const tot = id => live(id).reduce((a, v) => a + (Number(v.total) || 0), 0);
const accSave = (inv, by = 'حسابدار تست') => h.call('accountant', 'finInvSave', { by, inv: Object.assign({ discC: 0, discD: 0, parts: 0, pays: [], note: '' }, inv) });
const lnQ = L => L.map(l => ({ svc: l.svc, payee: l.payee, qty: l.qty, price: l.price, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk, wkn: l.wkn, wkp: l.wkp, wkc: l.wkc, wkl: l.wkl }));
const dup2 = (sg, f) => { const s1 = sg.sessions[sg.sessions.length - 1], s2 = JSON.parse(JSON.stringify(s1)); s2.n = (s1.n || sg.sessions.length) + 1; s2.savedAt = new Date(Date.parse(s1.savedAt || s1.at) + 60000).toISOString(); s2.imp = {}; s2.s = Object.assign({}, s2.s, { ext: Object.assign({}, s2.s.ext, { sel: [] }), gbr: Object.assign({}, (s2.s || {}).gbr || {}, { sel: [] }) }); f(s1, s2); sg.sessions.push(s2); return [s1, s2]; };
try {
  /* S1: UR6 implant in s1 and s2 same day (billed once, s1). Plan tariff rises. The correction removes UR6 from s1 (the duplicate) -> s2 now bills UR6. */
  await blk(async () => {
    const id = await mk('آزمایشی وA یک'); await h.must('surgery', 'surgSave', surgQ(id));
    const sg = sesOf(id); dup2(sg, (s1, s2) => { s2.imp = { UR6: JSON.parse(JSON.stringify(s1.imp.UR6)) }; }); putSurg(id, sg); await trig(id);
    const u0 = toothL(live(id), 'UR6'); console.log('S1 before', u0.map(l => [l.wk, amtOf(l)]), tot(id));
    setBp(id, 'ko', '20,000,000');
    const sg2 = sesOf(id); delete sg2.sessions[sg2.sessions.length - 2].imp.UR6; putSurg(id, sg2); await trig(id);
    const u1 = toothL(live(id), 'UR6');
    ok(u1.length === 1 && amtOf(u1[0]) === 14500000, 'S1: UR6 duplicate correction keeps the recorded 14,500,000', { u1: u1.map(l => [l.wk, amtOf(l)]), recs: recs(id).map(r => r.k), tot: tot(id) });
  });
  /* S2: same with GBR tooth, price of service GBR 1 raised */
  await blk(async () => {
    const id = await mk('آزمایشی وA دو'); const q = surgQ(id); q.session.s.gbr = Object.assign({}, q.session.s.gbr || {}, { sel: ['UR6'] }); await h.must('surgery', 'surgSave', q);
    const G = svc('GBR 1'), P0 = Number(G.price);
    const sg = sesOf(id); dup2(sg, (s1, s2) => { s2.s.gbr = Object.assign({}, s1.s.gbr, { sel: ['UR6'] }); }); putSurg(id, sg); await trig(id);
    const g0 = byName(live(id), /^GBR 1$/); console.log('S2 before', g0.map(l => [l.wk, l.qty, amtOf(l)]), 'plan gbr tariff', h.sql(`select json_extract(data,'$.s.gbr.price') p from plans where id='${id}'`));
    try { h.sql(`update fin_svc set price=${P0 * 3} where id='${G.id}'`); h.sql(`update plans set data=json_set(data,'$.s.gbr.price','${P0 * 3}') where id='${id}'`);
      const sg2 = sesOf(id); sg2.sessions[sg2.sessions.length - 2].s.gbr.sel = []; putSurg(id, sg2); await trig(id);
      const g1 = byName(live(id), /^GBR 1$/), a0 = g0.reduce((a, l) => a + amtOf(l), 0), a1 = g1.reduce((a, l) => a + amtOf(l), 0);
      ok(g1.reduce((a, l) => a + l.qty, 0) === 1 && a1 === a0, 'S2: GBR UR6 duplicate correction keeps the recorded amount', { a0, a1, g1: g1.map(l => [l.wk, l.qty, amtOf(l)]), recs: recs(id).map(r => r.k) });
    } finally { h.sql(`update fin_svc set price=${P0} where id='${G.id}'`); }
  });
  /* S3: a person's form holds s2's GBR UR6 (s1 had no GBR). The assistant then adds GBR UR6 to s1 (same day): billed once? */
  await blk(async () => {
    const id = await mk('آزمایشی وA سه'); const q = surgQ(id); await h.must('surgery', 'surgSave', q);
    const sg = sesOf(id); dup2(sg, (s1, s2) => { s2.s.gbr = Object.assign({}, s1.s.gbr || {}, { sel: ['UR6'] }); }); putSurg(id, sg); await trig(id);
    const a = live(id).find(v => v.by === 'خودکار'); const e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), note: 'فرم' });
    const t0 = tot(id), g0 = byName(live(id), /^GBR 1$/).reduce((x, l) => x + l.qty, 0);
    const sg2 = sesOf(id); const s1 = sg2.sessions[sg2.sessions.length - 2]; s1.s.gbr = Object.assign({}, s1.s.gbr || {}, { sel: ['UR6'] }); putSurg(id, sg2); await trig(id);
    const g1 = byName(live(id), /^GBR 1$/); const n1 = g1.reduce((x, l) => x + l.qty, 0);
    ok(e.ok && g0 === 1 && n1 === 1, 'S3: GBR UR6 in s1 & s2 with s2 held by a form: billed once', { e: e.ok || e.error, g0, n1, lines: g1.map(l => [l.wk, l.qty, amtOf(l)]), wkw: live(id).map(v => v.wkw), t0, t1: tot(id) });
  });
  /* S4: known gap: extraction LL7 removed (kept T: record), price x3, LL7 re-added (no rebuild), then a person's form saved from finSuggest; then rebuild */
  await blk(async () => {
    const id = await mk('آزمایشی وA چهار'), E = svc('نسج سخت 1') /* td2: extractions are «نسج سخت 1» */, P0 = Number(E.price); await h.must('surgery', 'surgSave', surgQ(id));
    try { h.sql(`update fin_svc set price=${P0 * 3} where id='${E.id}'`);
      let sg = sesOf(id); sg.sessions[sg.sessions.length - 1].s.ext.sel = []; putSurg(id, sg); await trig(id);
      console.log('S4 recs after removal', recs(id).map(r => r.k));
      sg = sesOf(id); sg.sessions[sg.sessions.length - 1].s.ext.sel = ['LL7']; putSurg(id, sg);
      const S = (await h.call('accountant', 'finSuggest', { id, day: h.today() })).lines || []; const ex = S.filter(l => /EXT|نسج سخت 1/.test(l.name));
      const e = await accSave({ day: h.today(), plan: id, lines: lnQ(ex), note: 'فرم کشیدن' });
      const fm = live(id).filter(v => v.by !== 'خودکار').flatMap(v => v.lines).filter(l => /EXT|نسج سخت 1/.test(l.name));
      console.log('S4 form', e.ok || e.error, fm.map(l => [l.wk, l.qty, amtOf(l)]), 'units', units(id).filter(u => /x/.test(u.wk)));
      await trig(id);
      const all = byName(live(id), /EXT|نسج سخت 1/); const s1 = all.reduce((a, l) => a + amtOf(l), 0);
      ok(all.reduce((a, l) => a + l.qty, 0) === 1 && s1 === P0, 'S4: LL7 re-added and billed by a form: recorded ' + P0, { s1, all: all.map(l => [l.wk, l.qty, amtOf(l)]), recs: recs(id).map(r => r.k), units: units(id).filter(u => /x/.test(u.wk)) });
    } finally { h.sql(`update fin_svc set price=${P0} where id='${E.id}'`); }
  });
  /* S5: void of a form that held a unit of a work removed meanwhile, then the work re-added */
  await blk(async () => {
    const id = await mk('آزمایشی وA پنج'); await h.must('surgery', 'surgSave', surgQ(id));
    const a = live(id).find(v => v.by === 'خودکار'); const e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), note: 'فرم' });
    const u0 = toothL(live(id), 'LR6').map(amtOf); setBp(id, 'ko', '20,000,000');
    let sg = sesOf(id); const m = sg.sessions[sg.sessions.length - 1].imp.LR6; delete sg.sessions[sg.sessions.length - 1].imp.LR6; putSurg(id, sg); await trig(id);
    const F = live(id).find(v => v.id === a.id); const vr = await h.call('accountant', 'finInvVoid', { id: F.id, why: 'تست', by: 'حسابدار تست' });
    console.log('S5 void', vr && (vr.ok || vr.error), 'recs', recs(id).map(r => r.k), 'LR6 now', toothL(live(id), 'LR6').map(amtOf));
    sg = sesOf(id); sg.sessions[sg.sessions.length - 1].imp.LR6 = m; putSurg(id, sg); await trig(id);
    const u1 = toothL(live(id), 'LR6');
    ok(u1.length === 1 && amtOf(u1[0]) === u0[0], 'S5: LR6 (held, removed, form voided, re-added) back at its recorded ' + u0[0], { u1: u1.map(amtOf), recs: recs(id).map(r => r.k) });
  });
} finally { await h.stop(); }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
