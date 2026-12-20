// voids-drops-edits-a.test.mjs: audit2 money — verifier round 4 (2026-12-14): voids, drops, edits, preview forms and GBR counts with «یک دندان، یک ردیف» / «مبلغ ثبت‌شده‌ی قبلی». Fake patients only.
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
try {
  /* E1: D1 dup UR6 in two real sessions; in-place form; void with the right params */
  await blk(async () => {
    const id = await two('آزمایشی وE یک', tooth6);
    const A0 = live(id); const u0 = qa(u6(id)), t0 = tot(id); console.log('E1 auto', JSON.stringify(dump(A0)));
    const a = A0.find(v => v.by === 'خودکار'); const e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), note: 'فرم روز' }); console.log('E1 save', e.ok || e.error);
    const F = live(id).find(v => v.by !== 'خودکار'); console.log('E1 form', JSON.stringify(dump(live(id))));
    const vr = await fv(F.id); console.log('E1 void', JSON.stringify(vr));
    const u1 = qa(u6(id)); console.log('E1 after', JSON.stringify(dump(live(id))));
    ok(vr.ok && u0[0] === 1 && u1[0] === 1 && u1[1] === u0[1] && tot(id) === t0, 'E1: void in-place day form after D1: UR6 once at recorded amount, total same', { u0, u1, t0, t1: tot(id), vr });
  });
  /* E2: separate form holding only UR6 line (kept occurrence), then void */
  await blk(async () => {
    const id = await two('آزمایشی وE دو', tooth6);
    const u0 = qa(u6(id)), t0 = tot(id); const a = live(id).find(v => v.by === 'خودکار');
    const e = await accSave({ day: a.day, plan: id, lines: lnQ(u6(id)), note: 'فرم UR6' }); console.log('E2 save', e.ok || e.error, JSON.stringify(dump(live(id))));
    const tF = tot(id); const F = live(id).find(v => v.by !== 'خودکار'); const vr = await fv(F.id); console.log('E2 void', JSON.stringify(vr), JSON.stringify(dump(live(id))));
    const u1 = qa(u6(id));
    ok(vr.ok && u1[0] === 1 && u1[1] === u0[1] && tot(id) === t0 && tF === t0, 'E2: separate UR6 form voided: UR6 back once', { u0, u1, t0, tF, t1: tot(id) });
  });
  /* E3: manager drops session 2 (holding dup UR6), no form */
  await blk(async () => {
    const id = await two('آزمایشی وE سه', tooth6); const u0 = qa(u6(id)), t0 = tot(id); console.log('E3 before', JSON.stringify(dump(live(id))));
    const d = await h.call('manager', 'surgDrop', { id, n: 2, why: 'تکراری', by: 'مدیر تست', sendId: uuid() }); console.log('E3 drop', JSON.stringify(d).slice(0,300));
    const u1 = qa(u6(id)); console.log('E3 after', JSON.stringify(dump(live(id))), JSON.stringify(units(id).filter(u=>/UR6/.test(u.wk))));
    ok(d.ok && u1[0] === 1 && u1[1] === u0[1] && tot(id) === t0, 'E3: surgDrop of s2 (dup UR6): UR6 once same amount', { u0, u1, t0, t1: tot(id) });
  });
  /* E4: form holds UR6 line; then drop s2 */
  await blk(async () => {
    const id = await two('آزمایشی وE چهار', tooth6); const u0 = qa(u6(id)), t0 = tot(id); const a = live(id).find(v => v.by === 'خودکار');
    console.log('E4 wk UR6', JSON.stringify(u6(id).map(l=>l.wk)));
    const e = await accSave({ day: a.day, plan: id, lines: lnQ(u6(id)), note: 'فرم UR6' }); console.log('E4 save', e.ok || e.error);
    const d = await h.call('manager', 'surgDrop', { id, n: 2, why: 'تکراری', by: 'مدیر تست', sendId: uuid() }); console.log('E4 drop', JSON.stringify(d).slice(0,200));
    const u1 = qa(u6(id)); console.log('E4 after', JSON.stringify(dump(live(id))));
    ok(d.ok && u1[0] === 1 && u1[1] === u0[1] && tot(id) === t0, 'E4: form holds UR6, surgDrop s2: UR6 once', { u0, u1, t0, t1: tot(id) });
    /* then void the form */
    const F = live(id).find(v => v.by !== 'خودکار'); if (F) { const vr = await fv(F.id); const u2 = qa(u6(id)); console.log('E4 void', JSON.stringify(vr), JSON.stringify(dump(live(id))));
      ok(vr.ok && u2[0] === 1 && u2[1] === u0[1] && tot(id) === t0, 'E4b: then void form: UR6 once', { u2, t2: tot(id), t0 }); }
  });
  /* E5: surgery assistant edits s2 removing UR6 while a form holds the UR6 line */
  await blk(async () => {
    const id = await two('آزمایشی وE پنج', tooth6); const u0 = qa(u6(id)), t0 = tot(id); const a = live(id).find(v => v.by === 'خودکار');
    const e = await accSave({ day: a.day, plan: id, lines: lnQ(u6(id)), note: 'فرم UR6' }); console.log('E5 save', e.ok || e.error);
    const S = sesOf(id); const s2 = JSON.parse(JSON.stringify(S.sessions[1])); s2.imp = {};
    const r = await h.call('surgery', 'surgEdit', { id, n: 2, session: s2, actual: S.actual, planned: S.planned, finish: true, by: 'دستیار', sendId: uuid() }); console.log('E5 edit', JSON.stringify(r).slice(0,300));
    const u1 = qa(u6(id)); console.log('E5 after', JSON.stringify(dump(live(id))));
    ok(r.ok && u1[0] === 1 && u1[1] === u0[1] && tot(id) === t0, 'E5: surgEdit s2 drops UR6, form held it: UR6 once', { u0, u1, t0, t1: tot(id) });
  });
  /* E6: D2 restore then td1Reshare */
  await blk(async () => {
    const id = await mk('آزمایشی وE شش'); await h.must('surgery', 'surgSave', surgQ(id)); const u0 = qa(u6(id)), t0 = tot(id);
    let sg = sesOf(id); const keep = sg.sessions[0].imp.UR6; delete sg.sessions[0].imp.UR6; putSurg(id, sg); await trig(id); console.log('E6 removed', JSON.stringify(qa(u6(id))));
    setBp(id, 'ko', '20,000,000');
    sg = sesOf(id); sg.sessions[0].imp.UR6 = keep; putSurg(id, sg); await trig(id); const u1 = qa(u6(id));
    ok(u1[0] === 1 && u1[1] === u0[1], 'E6a: D2 UR6 back at recorded', { u0, u1 });
    const dr = await h.call('manager', 'td1Reshare', { op: 'dry', by: 'مدیر' }); console.log('E6 dry', JSON.stringify(dr));
    const rr = await h.call('manager', 'td1Reshare', { op: 'run', by: 'مدیر' }); const u2 = qa(u6(id)); console.log('E6 run', JSON.stringify(rr), JSON.stringify(u2), tot(id), t0);
    const pS = (await h.call('accountant', 'finSuggest', { id, day: h.today() })).lines.filter(l => /UR6$/.test(String(l.why||''))).map(l=>[l.qty,l.price,l.tp]); console.log('E6 suggest', JSON.stringify(pS));
    ok(u2[0] === 1, 'E6b: reshare keeps UR6 once (amount ' + u2[1] + ' vs recorded ' + u0[1] + ')', { u2 });
    const ma = await h.call('manager', 'm43Apply', {}); const u3 = qa(u6(id)); console.log('E6 m43', JSON.stringify(ma).slice(0,200), JSON.stringify(u3));
    ok(u3[0] === 1, 'E6c: m43Apply keeps UR6 once', { u3 });
  });
} finally { await h.stop(); }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
