// voids-drops-edits-b.test.mjs: audit2 money — verifier round 4 (2026-12-14): voids, drops, edits, preview forms and GBR counts with «یک دندان، یک ردیف» / «مبلغ ثبت‌شده‌ی قبلی». Fake patients only.
// verE1 scratch (fake patients)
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
const dump = V => V.map(v => [v.by, v.total, v.lines.map(l => [l.name, l.qty, amtOf(l), String(l.wk||'').slice(-30), l.payee]), v.wkw]);
const gq = V => byName(V, /GBR (1|ستاره)/).filter(l => !/GBR 2/.test(l.name));
const gsum = V => { const L = gq(V); return { q: L.reduce((a, l) => a + l.qty, 0), a: L.reduce((a, l) => a + amtOf(l), 0) }; };
const Ggr = (s, sel) => { s.s = Object.assign({}, s.s || {}); s.s.gbr = Object.assign({}, s.s.gbr || {}, { sel }); };
const fv = (iid, note='تست ابطال') => h.call('accountant', 'finInvVoid', { iid, note, by: 'حسابدار تست' });
const two = async (name, f2) => { const id = await mk(name); const q = surgQ(id); q.finish = false; q.session.last = 0; q.last = 0; const r1 = await h.call('surgery', 'surgSave', q); console.log(name,'s1', JSON.stringify(r1).slice(0,120));
  const q2 = surgQ(id); q2.session.imp = {}; q2.session.s = Object.assign({}, q2.session.s, { ext: Object.assign({}, q2.session.s.ext, { sel: [] }) }); q2.session.st = {}; q2.dupOk = 1; f2(q2.session, q.session);
  await h.call('staff', 'toSurgery', { id }); const r2 = await h.call('surgery', 'surgSave', q2); console.log(name,'s2', JSON.stringify(r2).slice(0, 200)); return id; };
const u6 = id => toothL(live(id), 'UR6'), qa = L => [L.reduce((a, l) => a + (Number(l.qty)||0), 0), L.reduce((a, l) => a + amtOf(l), 0)];
const tooth6 = s => { s.imp = { UR6: { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'heal', hs: '', rs: 'new' } }; };
const fees = id => h.sql(`select fees from fin_inv where plan='${id}' and st='ok'`).reduce((a, r) => a + (Number(r.fees) || 0), 0);
const two2 = async (name, f1, f2) => { const id = await mk(name); const q = surgQ(id); q.finish = false; q.session.last = 0; q.last = 0; f1(q.session); const r1 = await h.call('surgery', 'surgSave', q); console.log(name,'s1', JSON.stringify(r1).slice(0,120));
  const q2 = surgQ(id); q2.session.imp = {}; q2.session.s = Object.assign({}, q2.session.s, { ext: Object.assign({}, q2.session.s.ext, { sel: [] }) }); q2.session.st = {}; q2.dupOk = 1; f2(q2.session);
  await h.call('staff', 'toSurgery', { id }); const r2 = await h.call('surgery', 'surgSave', q2); console.log(name,'s2', JSON.stringify(r2).slice(0, 200)); return id; };
const G5 = (s, extra, doc) => { s.s = Object.assign({}, s.s); s.s.gbr = Object.assign({}, s.s.gbr || {}, { sel: ['UR5'] }); if (extra) s.s.gbr.icnt = { 'gn:UR5': String(extra) }; if (doc) s.st = Object.assign({}, s.st || {}, { gbr: { UR5: doc } }); };
try {
  /* E7b: real API — manager surgFix removes UR6 from s1 (the kept occurrence) after the plan tariff rose; then preview + form */
  await blk(async () => {
    const id = await two('آزمایشی وE هفت‌ب', tooth6); const u0 = qa(u6(id)), t0 = tot(id);
    setBp(id, 'ko', '20,000,000'); const S0 = sesOf(id); const s1 = JSON.parse(JSON.stringify(S0.sessions[0])); delete s1.imp.UR6;
    const fx = await h.call('manager', 'surgFix', { id, n: 1, session: s1, actual: S0.actual, by: 'مدیر تست', sendId: uuid() }); console.log('E7b fix', JSON.stringify(fx).slice(0, 200), JSON.stringify(dump(live(id))));
    const ua = qa(u6(id));
    const S = (await h.call('accountant', 'finSuggest', { id, day: h.today() })).lines || []; const s6 = S.filter(l => /UR6$/.test(String(l.why || '')));
    console.log('E7b suggest', JSON.stringify(s6.map(l => [l.qty, l.price, l.amt, l.wk, l.tp])));
    const e = await accSave({ day: h.today(), plan: id, lines: lnQ(s6), note: 'فرم پیش‌نمایش' }); const u1 = qa(u6(id)); console.log('E7b save', e.ok || e.error, JSON.stringify(dump(live(id))));
    ok(ua[0] === 1 && ua[1] === u0[1] && u1[0] === 1 && u1[1] === u0[1], 'E7b: surgFix of kept occurrence + form from preview: UR6 once at recorded', { u0, ua, u1, t0, t1: tot(id) });
  });
  /* E7c: same as E7b but no tariff change in the form step: form saved from the auto line instead */
  /* E8: GBR UR5 in both sessions, different doctors via st */
  await blk(async () => {
    const id = await two2('آزمایشی وE هشت', s => G5(s, 0, 'دکتر اکبرپور'), s => G5(s, 0, 'دکتر صادقی'));
    const G = gsum(live(id)), f0 = fees(id); console.log('E8 inv', JSON.stringify(dump(live(id))), f0);
    ok(G.q === 1, 'E8: GBR UR5 both sessions: billed once', { G, f0 });
    const d = await h.call('manager', 'surgDrop', { id, n: 2, why: 'تکراری', by: 'مدیر تست', sendId: uuid() }); const G1 = gsum(live(id));
    console.log('E8 drop', d.ok || d.error, JSON.stringify(dump(live(id))), fees(id));
    ok(d.ok && G1.q === 1 && G1.a === G.a, 'E8b: drop s2: GBR once same amount', { G, G1, f0, f1: fees(id) });
  });
  /* E9: jaw counts both sessions */
  await blk(async () => {
    const J = s => { s.s = Object.assign({}, s.s); s.s.gbr = Object.assign({}, s.s.gbr || {}, { sel: [], jc: { U: '2', L: '' } }); };
    const id = await two2('آزمایشی وE نه', J, J); console.log('E9 inv', JSON.stringify(dump(live(id))), 'gbr', JSON.stringify(gsum(live(id))));
    const d = await h.call('manager', 'surgDrop', { id, n: 2, why: 'تکراری', by: 'مدیر تست', sendId: uuid() }); console.log('E9 drop', d.ok || d.error, JSON.stringify(gsum(live(id))));
  });
  /* E10: GBR extra units gn: in both sessions (3 and 3), then s2 drop; then 3 vs 2 */
  await blk(async () => {
    const id = await two2('آزمایشی وE ده', s => G5(s, 3), s => G5(s, 3)); const G = gsum(live(id)); console.log('E10 inv', JSON.stringify(dump(live(id))), JSON.stringify(G));
    const d = await h.call('manager', 'surgDrop', { id, n: 2, why: 'تکراری', by: 'مدیر تست', sendId: uuid() }); const G1 = gsum(live(id)); console.log('E10 drop', d.ok || d.error, JSON.stringify(G1));
    ok(G1.q === 3 && G1.a === G.a, 'E10: gn:3 twice then drop: 3 units same amount', { G, G1 });
  });
  await blk(async () => {
    const id = await two2('آزمایشی وE یازده', s => G5(s, 2), s => G5(s, 4)); const G = gsum(live(id)); console.log('E11 inv', JSON.stringify(dump(live(id))), JSON.stringify(G));
    const a = live(id).find(v => v.by === 'خودکار'); const e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), note: 'فرم' });
    const F = live(id).find(v => v.by !== 'خودکار'); const vr = await fv(F.id); const G1 = gsum(live(id)); console.log('E11 void', JSON.stringify(vr), JSON.stringify(dump(live(id))));
    ok(e.ok && vr.ok && G1.q === G.q && G1.a === G.a, 'E11: gn 2 vs 4 across sessions; form + void: same GBR', { G, G1 });
  });
} finally { await h.stop(); }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
