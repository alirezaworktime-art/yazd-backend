// shared-form-gbr-a.test.mjs: audit2 money — verifier round 3 (2026-12-14): one form (or two) holding both sessions' GBR, a free mark, three sessions, the manager's correction — the tooth billed once. Fake patients only.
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
const Ggr = (s, sel) => { s.s.gbr = Object.assign({}, s.s.gbr || {}, { sel }); };
try {
  /* T1: two forms holding different sessions' GBR works; s1 then repeats s2's tooth */
  await blk(async () => {
    const id = await mk('آزمایشی وD یک'); const q = surgQ(id); Ggr(q.session, ['UR5']); await h.must('surgery', 'surgSave', q);
    const sg = sesOf(id); dup2(sg, (s1, s2) => Ggr(s2, ['UR6'])); putSurg(id, sg); await trig(id);
    let a = live(id).find(v => v.by === 'خودکار'); const G = gq([a]); console.log('T1 auto', JSON.stringify(dump(live(id))));
    const e1 = await accSave({ day: a.day, plan: id, lines: lnQ([G[0]]), note: 'F1' }); console.log('e1', e1.ok || e1.error);
    a = live(id).find(v => v.by === 'خودکار'); const G2 = gq([a]);
    const e2 = await accSave({ day: a.day, plan: id, lines: lnQ([G2[0]]), note: 'F2' }); console.log('e2', e2.ok || e2.error);
    const s0 = gsum(live(id)); console.log('T1 before', JSON.stringify(dump(live(id))), tot(id));
    const sg2 = sesOf(id); Ggr(sg2.sessions[sg2.sessions.length - 2], ['UR5', 'UR6']); putSurg(id, sg2); await trig(id);
    const s1 = gsum(live(id)); console.log('T1 after', JSON.stringify(dump(live(id))), tot(id));
    ok(s0.q === 2 && s1.q === 2 && s1.a === s0.a, 'T1: two forms hold s1/s2 GBR; s1 repeats UR6: GBR billed 2 units, same amount', { s0, s1 });
  });
  /* T2: a free mark on s2's GBR UR6; then s1 also records UR6 */
  await blk(async () => {
    const id = await mk('آزمایشی وD دو'); const q = surgQ(id); Ggr(q.session, ['UR5']); await h.must('surgery', 'surgSave', q);
    const sg = sesOf(id); dup2(sg, (s1, s2) => Ggr(s2, ['UR6'])); putSurg(id, sg); await trig(id);
    const a = live(id).find(v => v.by === 'خودکار'); const G = gq([a]); const g2 = G.find(l => l.wk !== G[0].wk) || G[1];
    const e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines.filter(l => l !== g2)), fr: [{ wk: g2.wk, qty: g2.qty }], note: 'رایگان' }); console.log('T2 e', e.ok || e.error);
    const s0 = gsum(live(id)); console.log('T2 before', JSON.stringify(dump(live(id))), tot(id), JSON.stringify(live(id).map(v => v.fr)));
    const sg2 = sesOf(id); Ggr(sg2.sessions[sg2.sessions.length - 2], ['UR5', 'UR6']); putSurg(id, sg2); await trig(id);
    const s1 = gsum(live(id)); console.log('T2 after', JSON.stringify(dump(live(id))), tot(id), JSON.stringify(live(id).map(v => v.fr)));
    ok(s1.q === s0.q && s1.a === s0.a, 'T2: free UR6 in s2, s1 repeats UR6: unchanged', { s0, s1 });
  });
  /* T3: three sessions UR6 implant; form holds s2 copy after s1's removed; then s1 re-adds; then s3 adds */
  await blk(async () => {
    const id = await mk('آزمایشی وD سه'); await h.must('surgery', 'surgSave', surgQ(id));
    let sg = sesOf(id); dup2(sg, (s1, s2) => { s2.imp = { UR6: JSON.parse(JSON.stringify(s1.imp.UR6)) }; }); putSurg(id, sg); await trig(id);
    const u0 = toothL(live(id), 'UR6').map(l => [l.wk, amtOf(l)]); console.log('T3 u0', u0, tot(id));
    setBp(id, 'ko', '20,000,000');
    sg = sesOf(id); delete sg.sessions[sg.sessions.length - 2].imp.UR6; putSurg(id, sg); await trig(id);
    const a = live(id).find(v => v.by === 'خودکار'); const e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), note: 'فرم' }); console.log('T3 e', e.ok || e.error, toothL(live(id), 'UR6').map(l => [l.wk, amtOf(l)]));
    sg = sesOf(id); const s1 = sg.sessions[sg.sessions.length - 2]; s1.imp.UR6 = JSON.parse(JSON.stringify(sg.sessions[sg.sessions.length - 1].imp.UR6)); dup2(sg, (x, s3) => { s3.imp = { UR6: JSON.parse(JSON.stringify(s1.imp.UR6)) }; }); putSurg(id, sg); await trig(id);
    const u1 = toothL(live(id), 'UR6'); console.log('T3 after', JSON.stringify(dump(live(id))), tot(id));
    ok(u1.length === 1 && amtOf(u1[0]) === u0[0][1], 'T3: UR6 in 3 sessions, held s2: billed once at recorded', { u1: u1.map(l => [l.wk, amtOf(l)]) });
  });
} finally { await h.stop(); }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
