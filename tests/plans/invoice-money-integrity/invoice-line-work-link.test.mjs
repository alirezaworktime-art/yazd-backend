// invoice-line-work-link.test.mjs: audit2 money W1 — the owner's final decision: every line of a person's invoice form is LINKED to one recorded work of that plan and day (td2: the extraction service is «نسج سخت 1»)
// (wk), or to none (an extra service); nothing is guessed from line text. xlAuto bills exactly what no live form holds (linked quantity + free marks).
// Cases: in-place edit with the tooth changed through the list; free removal on purpose; removal back to the automatic invoice; a «پیشنهاد» line;
// a service change; qty>1 partly held; two forms; a work gone after the save (lasting warning, nothing moved); the server refuses a bad link, too many
// units and forged fields; void restores after these; a day before m1from unchanged. Page: the «کار» list and the removal question in RTL (1400 / 375,
// light / dark), no side scroll, nothing clipped. Fake patients only.
// Run: node scripts/run-test.mjs tests/plans/invoice-money-integrity/invoice-line-work-link.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const blk = async f => { try { await f(); } catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); } };
const OLD = REC.queueAdd[0].req.id;
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const surgQ = id => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; return q };
const inv = id => h.sql(`select id, no, day, st, by, total, net, fees, lines, fr, wkw, cov, rt, m1a from fin_inv where plan='${id}' order by no`).map(v => Object.assign(v, { lines: JSON.parse(v.lines), fr: v.fr ? JSON.parse(v.fr) : null, wkw: v.wkw ? JSON.parse(v.wkw) : null }));
const live = id => inv(id).filter(v => v.st === 'ok'), autoOf = id => live(id).filter(v => v.by === 'خودکار');
const svc = n => h.sql(`select id, name, price from fin_svc where name='${n}'`)[0];
const docP = () => h.sql(`select id from fin_payee where kind='doctor' limit 1`)[0].id;
/* merge with td1 (owner, 2026-12-14): a unit without a «قلم پزشک» mark (st) is the surgeon's, whoever the section assistant is — these fixtures name the
   extraction's assistant (sa.ext), so every tooth of it without a mark of its own is marked for that assistant, as the page does with «قلم پزشک» */
const stFill = z => { const x = z && z.s && z.s.ext, w = z && z.sa && typeof z.sa === 'object' ? z.sa.ext : ''; if (!x || !w) return; const on = v => Array.isArray(v) ? v : Object.keys(v || {}).filter(k => v[k]);
  z.st = Object.assign({}, z.st || {}); z.st.ext = Object.assign(Object.fromEntries(on(x.sel).map(t => [t, w])), (z.st && z.st.ext) || {}); };
const sesOf = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg), putSurg = (id, sg) => { (sg.sessions || []).forEach(stFill); return h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}' where id='${id}'`); };
/* audit2 money W3: an implant's work id is its tooth and its session (t:16@key) */
const isT = (w, k) => String(w || '').startsWith('t:' + k + '@'), uT = (u, k) => Object.keys(u).filter(x => isT(x, k)).reduce((a, x) => a + u[x], 0);
const normN = v => String(v || '').replace(/\s+/g, '');
const sum = L => L.reduce((a, v) => a + (Number(v.total) || 0), 0);
const lnQ = L => L.map(l => ({ svc: l.svc, payee: l.payee, qty: l.qty, price: l.price, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk }));
/* units billed per work over all live invoices of the plan (by link); units of lines without a link */
const units = V => { const u = {}; V.flatMap(v => v.lines).forEach(l => { const k = l.wk || '-'; u[k] = (u[k] || 0) + Number(l.qty) }); return u };
const sug = async id => (await h.call('accountant', 'finSuggest', { id, day: h.today() })).lines || [];
/* every current work billed exactly once over the plan's live invoices (+ free marks), nothing else linked */
const once = async id => { const S = await sug(id), V = live(id), u = units(V), fr = {}; V.forEach(v => (v.fr || []).forEach(z => { fr[z.wk] = (fr[z.wk] || 0) + Number(z.qty) }));
  const bad = S.filter(w => (u[w.wk] || 0) + (fr[w.wk] || 0) !== Number(w.qty)).map(w => [w.wkn, w.qty, u[w.wk] || 0, fr[w.wk] || 0]); return { ok: !bad.length, bad, u, fr } };
/* audit2 money W23 (owner policy P1' «فقط دندان خودش»): a held unit stands only for its own tooth in its own work — one whose tooth that work no longer
   does is an orphan: its form keeps billing it and the tooth's new doer is billed separately, both warned (ORF). onceO: every work billed exactly once
   except n orphan units (billed more than done, never less) */
const ORF = /دندانش دیگر (در این کار )?انجام نشده/;
const onceO = async (id, n) => { const o = await once(id); return Object.assign(o, { ok: o.bad.every(b => b[2] + b[3] > b[1]) && o.bad.reduce((a, b) => a + b[2] + b[3] - b[1], 0) === n }); };
const accSave = (inv, by = 'حسابدار تست') => h.call('accountant', 'finInvSave', { by, inv: Object.assign({ discC: 0, discD: 0, parts: 0, pays: [], note: '' }, inv) });
const trig = id => h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: svc('GBR 2').id, qty: 1, doc: docP(), by: 'منشی' }); /* a later day work: xlAuto runs again */
let br;
try {
  /* a plan whose in-place form linked every work; then the session moves implant k1 to k3 and a day work is added (xlAuto runs) */
  const goneSetup = async name => { const id = await mk(name); await h.must('surgery', 'surgSave', surgQ(id)); const a = live(id)[0], ks = Object.keys(sesOf(id).sessions.slice(-1)[0].imp), [k1] = ks;
    const e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), note: 'اصلاح حسابدار' }), n0 = autoOf(id).length, o0 = await once(id);
    const F0 = live(id).find(v => v.id === a.id); const sg = sesOf(id), ses = sg.sessions[sg.sessions.length - 1], k3 = ['LL6', 'LR6', 'UL7', 'LL7'].find(t => !ks.includes(t));
    ses.imp[k3] = Object.assign({}, ses.imp[k1]); delete ses.imp[k1]; ses.s.imp.sel = ses.s.imp.sel.map(t => t === k1 ? k3 : t); /* the page moves the tooth on the chart too: its uncovery (td4) is counted from there */ putSurg(id, sg); const w = await trig(id);
    return { id, a, k1, k3, e, n0, o0, F0, w }; };
  let pidPage = '', pidW9 = '', W9E = null, pidW10 = '', W10E = null, pidW11 = '', W11E = null, pidW17 = '', W17E = null, pidW18 = [], pidW24 = '', W24E = null, pidW25 = '', W25E = null, pidW26 = '', W26E = null;
  const W27P = []; /* audit2 money W27: the page states of W27-4 */
  /* ===== A: in-place edit; the session changes later (tooth k1 → k3): lasting warning, nothing moved; the accountant picks k3 in the list ===== */
  await blk(async () => {
    const { id, a, k1, k3, e, n0, o0, F0, w } = await goneSetup('آزمایشی پیوند دندان عوض‌شده');
    ok(a.by === 'خودکار' && a.lines.every(l => l.wk && l.wkn) && a.lines.some(l => isT(l.wk, k1)) && a.lines.some(l => /^s:/.test(l.wk)), 'W1 A setup: every automatic line carries its work link and label', a.lines.map(l => [l.wk, l.wkn]));
    ok(e.ok && n0 === 0 && o0.ok, 'W1 A: the in-place form holds every work; no automatic invoice', [e, o0]);
    const F = live(id).find(v => v.id === a.id), au = autoOf(id);
    ok(w.ok && F.wkw && F.wkw.length === 1 && new RegExp('دندان ' + k1).test(F.wkw[0]) && JSON.stringify(F.lines) === JSON.stringify(F0.lines) && F.total === F0.total && au.length === 1 && uT(units(au), k3) === 1 && F.lines.some(l => isT(l.wk, k1)),
      'W1 A: the gone implant ' + k1 + ' gets a lasting warning naming it on the form; the form is not touched; the new ' + k3 + ' is billed on the automatic invoice', [F.wkw, units(au)]);
    const ls = await h.call('accountant', 'finInvList', { from: h.today(), to: h.today() }), li = (ls.items || []).find(v => v.id === a.id);
    ok(li && li.wkw && /دندان/.test(li.wkw), 'W1 A: the invoice list carries the warning', li && li.wkw);
    const bad1 = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(F.lines), note: 'دوباره' });
    ok(bad1.ok === false && new RegExp('دندان ' + k1).test(bad1.error || ''), 'W1 A: saving the form again with the gone link is refused with a Persian message naming the tooth', bad1);
    const L2 = lnQ(F.lines).map(l => isT(l.wk, k1) ? Object.assign(l, { wk: l.wk.replace('t:' + k1 + '@', 't:' + k3 + '@') }) : l); /* the tooth changed through the list */
    const e2 = await accSave({ id: a.id, day: a.day, plan: id, lines: L2, note: 'دندان ' + k3 }), F2 = live(id).find(v => v.id === a.id), au2 = autoOf(id);
    ok(e2.ok && !F2.wkw && F2.lines.some(l => isT(l.wk, k3) && new RegExp('دندان ' + k3).test(l.wkn)) && au2.length === 1 && au2[0].lines.length === 1 && au2[0].lines[0].svc === svc('GBR 2').id && (await once(id)).ok,
      'W1 A: the line moved to ' + k3 + ' through the list — the warning is gone, ' + k3 + ' leaves the automatic invoice (only the day work stays); every work billed once', [e2, F2.wkw, au2.map(v => v.lines.map(l => l.name))]);
    const vd = await h.call('accountant', 'finInvVoid', { iid: a.id, note: 'آزمون', by: 'حسابدار تست' }), R = live(id);
    ok(vd.ok && R.length === 1 && R[0].by === 'خودکار' && (await once(id)).ok && !vd.left, 'W1 A: voiding the corrected form puts every current work on the automatic invoice once', [vd, R.map(v => [v.by, v.lines.map(l => l.wk)])]);
  });
  await blk(async () => { pidPage = (await goneSetup('آزمایشی صفحه‌ی پیوند کار')).id; });
  /* ===== B: free removal on purpose / C: removal back to the automatic invoice ===== */
  await blk(async () => {
    const id = await mk('آزمایشی حذف رایگان'); await h.must('surgery', 'surgSave', surgQ(id)); const a = live(id)[0], ext = a.lines.find(l => l.name === 'نسج سخت 1');
    const e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines.filter(l => l !== ext)), fr: [{ wk: ext.wk, qty: ext.qty, wkn: 'جعلی' }], note: 'کشیدن رایگان' });
    const F = live(id).find(v => v.id === a.id), w = await trig(id), V = live(id), au = autoOf(id);
    ok(e.ok && F.fr && F.fr.length === 1 && F.fr[0].wk === ext.wk && F.fr[0].qty === ext.qty && F.fr[0].wkn !== 'جعلی' && !V.flatMap(v => v.lines).some(l => l.name === 'نسج سخت 1') && au.length === 1 && au[0].lines.length === 1 && (await once(id)).ok,
      'W1 B: EXT removed as free stays free (structured mark with the server\'s label); only the later day work is on the automatic invoice', [F.fr, V.map(v => [v.by, v.lines.map(l => l.name)])]);
    const id2 = await mk('آزمایشی حذف برگشت خودکار'); await h.must('surgery', 'surgSave', surgQ(id2)); const b = live(id2)[0], ex2 = b.lines.find(l => l.name === 'نسج سخت 1');
    const e2 = await accSave({ id: b.id, day: b.day, plan: id2, lines: lnQ(b.lines.filter(l => l !== ex2)), note: 'کشیدن به خودکار' }), V2 = live(id2), a2 = autoOf(id2);
    ok(e2.ok && a2.length === 1 && a2[0].lines.length === 1 && a2[0].lines[0].wk === ex2.wk && a2[0].total === ex2.amt && sum(V2) === sum([b]) && !V2.find(v => v.id === b.id).fr && (await once(id2)).ok,
      'W1 C: EXT removed without a free mark goes back to the automatic invoice at once (billed once, total unchanged)', V2.map(v => [v.by, v.total, v.lines.map(l => l.name)]));
    /* void restore: voiding the in-place form with the free mark brings the automatic invoice back with every recorded line (EXT too) */
    const vd = await h.call('accountant', 'finInvVoid', { iid: a.id, note: 'آزمون', by: 'حسابدار تست' }), R = live(id);
    ok(vd.ok && vd.auto && R.length === 1 && R[0].by === 'خودکار' && R[0].lines.some(l => l.name === 'نسج سخت 1') && (await once(id)).ok && !vd.left, 'W1 B: voiding that form restores the automatic invoice; the free mark goes with the form (every work billed once)', [vd, R.map(v => [v.by, v.lines.map(l => l.name)])]);
  });
  /* ===== D: «پیشنهاد» line on a new form / E: service change on a linked line ===== */
  await blk(async () => {
    const id = await mk('آزمایشی پیشنهاد و تغییر خدمت'); await h.must('surgery', 'surgSave', surgQ(id)); const a = live(id)[0], S = await sug(id), one = S.find(l => /^t:/.test(l.wk));
    const sw = svc('هزینه جراحی سویسی') || svc('هزینه جراحی ایتالیایی'), L = [Object.assign(lnQ([one])[0], { svc: sw.id, price: '' })];
    const e = await accSave({ id: '', day: a.day, plan: id, lines: L, note: 'یک ایمپلنت با خدمت دیگر' }), V = live(id), F = V.find(v => v.id === e.id), au = autoOf(id);
    ok(e.ok && F && F.lines[0].svc === sw.id && F.lines[0].wk === one.wk && F.lines[0].wkn === one.wkn && au.length === 1 && au[0].id === a.id && !au[0].lines.some(l => l.wk === one.wk) && (await once(id)).ok,
      'W1 D/E: a «پیشنهاد» line linked to ' + one.wkn + ' with its service changed still stands for that work; the automatic invoice drops exactly it', V.map(v => [v.by, v.lines.map(l => [l.name, l.wk])]));
  });
  /* ===== F: qty>1 partly held; two forms; too many units refused; void restores ===== */
  await blk(async () => {
    const id = await mk('آزمایشی کار سه‌تایی'), g2 = svc('GBR 2'); const w = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: g2.id, qty: 3, doc: docP(), by: 'منشی' });
    const a = autoOf(id)[0], w0 = a.lines.find(l => l.svc === g2.id), ln = q => [{ svc: g2.id, payee: w0.payee, qty: q, init: w0.init, wk: w0.wk }];
    const e1 = await accSave({ id: '', day: a.day, plan: id, lines: ln(2), note: 'دو تا' }), r1 = autoOf(id);
    ok(w.ok && w0.qty === 3 && e1.ok && r1.length === 1 && r1[0].lines[0].qty === 1 && (await once(id)).ok, 'W1 F: a form linking 2 of the day work\'s 3 leaves 1 on the automatic invoice', r1.map(v => v.lines.map(l => [l.name, l.qty])));
    const e2 = await accSave({ id: '', day: a.day, plan: id, lines: ln(1), note: 'یکی' }, 'حسابدار دوم'), r2 = autoOf(id);
    ok(e2.ok && r2.length === 0 && (await once(id)).ok, 'W1 F: a second form linking the last unit: the automatic invoice is voided (two forms hold 2 + 1)', live(id).map(v => [v.by, v.lines.map(l => l.qty)]));
    const e3 = await accSave({ id: '', day: a.day, plan: id, lines: ln(1), note: 'اضافه' });
    ok(e3.ok === false && /بیشتر/.test(e3.error || '') && /۰|0/.test(e3.error || ''), 'W1 F: a third form for the same work is refused (no unit free) with a Persian message', e3);
    const e1b = await accSave({ id: e1.id, day: a.day, plan: id, lines: ln(3), note: 'سه تا' });
    ok(e1b.ok === false && /بیشتر/.test(e1b.error || ''), 'W1 F: raising the first form to 3 while the second holds 1 is refused', e1b);
    const vd = await h.call('accountant', 'finInvVoid', { iid: e2.id, note: 'تکراری', by: 'حسابدار تست' }), r3 = autoOf(id);
    ok(vd.ok && vd.auto && r3.length === 1 && r3[0].lines[0].qty === 1 && r3[0].lines[0].amt === w0.amt / 3 && (await once(id)).ok, 'W1 F: voiding the second form puts its unit back on the automatic invoice at the recorded price', [vd, r3.map(v => v.lines.map(l => [l.qty, l.amt]))]);
  });
  /* ===== H: the server refuses a bad link, a free mark of no work, and drops forged fields ===== */
  await blk(async () => {
    const id = await mk('آزمایشی پیوند جعلی'); await h.must('surgery', 'surgSave', surgQ(id)); const a = live(id)[0], one = a.lines.find(l => /^t:/.test(l.wk));
    const r1 = await accSave({ id: '', day: a.day, plan: id, lines: [Object.assign(lnQ([one])[0], { wk: 't:XX9' })] });
    const r2 = await accSave({ id: '', day: a.day, plan: id, lines: [], fr: [{ wk: 'w:nope', qty: 1 }], parts: 0 });
    const r3 = await accSave({ id: '', day: a.day, plan: id, lines: [Object.assign(lnQ([one])[0], { qty: 2 })] });
    ok(r1.ok === false && /XX9/.test(r1.error) && r2.ok === false && /رایگان/.test(r2.error) && r3.ok === false && /بیشتر/.test(r3.error) && live(id).length === 1 && live(id)[0].id === a.id,
      'W1 H: an unknown link, a free mark of no work and 2 units of a 1-unit implant are refused; nothing written', [r1, r2, r3]);
    const f = await h.call('accountant', 'finInvSave', { by: 'خودکار', inv: { id: '', day: a.day, plan: id, lines: [Object.assign(lnQ([one])[0], { wkn: 'برچسب جعلی', ref: 'w:forged' })], cov: '[{"svc":"x","id":"t:UR1","qty":9}]', m1a: '{"self":1,"lines":[]}', rt: '["t:UR1"]', wkw: '["x"]', gdT: 999, pays: [], discC: 0, discD: 0, parts: 0, note: '' } });
    const F = h.sql(`select by, cov, m1a, rt, wkw, gdT, lines from fin_inv where id='${f.id}'`)[0], FL = F ? JSON.parse(F.lines) : [];
    ok(f.ok && F.by !== 'خودکار' && F.cov === null && F.m1a === null && F.rt === null && F.wkw === null && (F.gdT === null || F.gdT === 0) && FL[0].wkn === one.wkn && !FL[0].ref && FL[0].wk === one.wk,
      'W1 H: «خودکار», cov, m1a, rt, wkw, gdT, a forged label and ref from the request are not stored', F);
  });
  /* ===== J: a day before m1from is unchanged (no links stored; a person's form stops the automatic invoice) ===== */
  await blk(async () => {
    const k0 = h.sql(`select v from kv where k='m1from'`)[0].v; h.sql(`update kv set v='2099-01-01' where k='m1from'`);
    try { const id = await mk('آزمایشی روز پیش از پیوند'), ct = svc('CT scan') || h.sql(`select id from fin_svc where rule='clinic' limit 1`)[0];
      const fs = await h.call('accountant', 'finSuggest', { id, day: h.today() });
      const m = await accSave({ id: '', day: h.today(), plan: id, lines: [{ svc: ct.id, qty: 1, payee: h.sql(`select id from fin_payee where kind='clinic' limit 1`)[0].id, init: docP(), wk: 'w:any' }], fr: [{ wk: 'w:any', qty: 1 }] });
      await h.must('surgery', 'surgSave', surgQ(id)); const V = live(id), M = V.find(v => v.id === m.id);
      ok(fs.ok && fs.wkOn === false && m.ok && V.length === 1 && M && !M.lines[0].wk && M.fr === null, 'W1 J: old day — no links, no free marks; the person\'s form stops the automatic invoice as before', [fs.wkOn, m, V.map(v => [v.by, v.lines.map(l => l.wk)])]); }
    finally { h.sql(`update kv set v='${k0}' where k='m1from'`); }
  });

  /* ================= round 2 (verifier findings) ================= */
  const docs = () => h.sql(`select id, name from fin_payee where kind='doctor' and active=1 order by name`);
  const nowAt = (ms = 0) => new Date(Date.now() + h.off() * 864e5 + ms).toISOString();
  /* R2-1: a retried new form (same sendId, first answer lost) is answered «already saved», never refused by its own quantity */
  await blk(async () => {
    const id = await mk('آزمایشی تکرار ارسال'); await h.must('surgery', 'surgSave', surgQ(id)); const S = await sug(id), one = S.find(l => /^t:/.test(l.wk)), sid = uuid();
    const q = { id: '', sendId: sid, day: h.today(), plan: id, lines: [Object.assign(lnQ([one])[0], { price: '' })], note: 'یک' };
    const r1 = await accSave(q), r2 = await accSave(q), V = live(id).filter(v => v.by !== 'خودکار');
    ok(r1.ok && r2.ok && r2.dup && r2.id === r1.id && V.length === 1 && (await once(id)).ok, 'W1 R2-1: the same sendId again is answered «already saved» (dup), one form, every work billed once', [r1, r2, V.length]);
  });
  /* R2-2: reception / the consultant may not set a free mark (a 100% discount); removing back to the automatic invoice is allowed */
  await blk(async () => {
    const id = await mk('آزمایشی رایگان منشی'); await h.must('surgery', 'surgSave', surgQ(id)); const a = live(id)[0], one = a.lines.find(l => /^t:/.test(l.wk)), rest = a.lines.filter(l => l !== one);
    const r1 = await h.call('staff', 'finInvSave', { by: 'منشی', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(rest), fr: [{ wk: one.wk, qty: 1 }], pays: [], discC: a.discC || 0, discD: a.discD || 0, parts: 0, note: '' } });
    const r1c = await h.call('consultant', 'finInvSave', { by: 'مشاور', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(rest), fr: [{ wk: one.wk, qty: 1 }], pays: [], discC: a.discC || 0, discD: a.discD || 0, parts: 0, note: '' } });
    ok(r1.ok === false && /فقط حسابدار/.test(r1.error || '') && r1c.ok === false && /فقط حسابدار/.test(r1c.error || '') && JSON.stringify(live(id).map(v => v.lines)) === JSON.stringify([a.lines]), 'W1 R2-2: a free mark from reception or the consultant is refused with a Persian message; nothing written', [r1, r1c]);
    const r2 = await h.call('staff', 'finInvSave', { by: 'منشی', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(rest), pays: [], discC: a.discC || 0, discD: a.discD || 0, parts: 0, note: '' } }), V = live(id), au = autoOf(id);
    ok(r2.ok && au.length === 1 && au[0].lines.length === 1 && au[0].lines[0].wk === one.wk && au[0].lines[0].amt === one.amt && sum(V) === sum([a]) && (await once(id)).ok, 'W1 R2-2: reception removing the line back to the automatic invoice: billed once at its recorded amount', V.map(v => [v.by, v.total, v.lines.map(l => [l.wk, l.amt])]));
  });
  /* R2-3: twin prosthesis sessions (same type and doctor, one day) have stable ids (their own session), not list positions; removing session 1 flags
     the form's link and never moves it to session 2 */
  await blk(async () => {
    const id = await mk('آزمایشی دو جلسه‌ی همسان'); await h.must('surgery', 'surgSave', surgQ(id)); await h.travel(100);
    try { const d = docs()[0], pr = JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || 'null') || { stage: 'heal', log: [] };
      pr.sess = (pr.sess || []).concat([{ at: nowAt(0), day: h.today(), by: d.name, work: 'fix', ty: 'fix', pt: {}, amt: 5000000 }, { at: nowAt(1500), day: h.today(), by: d.name, work: 'fix', ty: 'fix', pt: {}, amt: 3000000 }]);
      h.sql(`update plans set pros='${JSON.stringify(pr).replace(/'/g, "''")}' where id='${id}'`); await trig(id);
      const S = await sug(id), F2 = S.filter(l => l.name === 'اصلاحیه'), a1 = F2.find(l => /amt=5000000/.test(l.why)), a2 = F2.find(l => /amt=3000000/.test(l.why));
      ok(F2.length === 2 && a1 && a2 && a1.wk !== a2.wk && !/#/.test(a1.wk + a2.wk) && /@P/.test(a1.wk) && /@P/.test(a2.wk), 'W1 R2-3: two «اصلاحیه» sessions of one doctor get their own session ids (no #2 by position)', F2.map(l => [l.wk, l.why]));
      const m = await accSave({ id: '', day: h.today(), plan: id, lines: [{ svc: a1.svc, payee: a1.payee, qty: 1, price: 5000000, wk: a1.wk }], note: 'جلسه‌ی ۱' });
      const au0 = autoOf(id), l0 = au0.flatMap(v => v.lines).filter(l => l.name === 'اصلاحیه');
      ok(m.ok && l0.length === 1 && l0[0].wk === a2.wk && l0[0].amt === 3000000 && (await once(id)).ok, 'W1 R2-3: the form holds session 1; the automatic invoice bills session 2 (3,000,000)', l0.map(l => [l.wk, l.amt]));
      const p2 = JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros); p2.sess = p2.sess.filter(z => !(z.ty === 'fix' && z.amt === 5000000)); h.sql(`update plans set pros='${JSON.stringify(p2).replace(/'/g, "''")}' where id='${id}'`); await trig(id);
      const S2 = await sug(id), b2 = S2.find(l => l.name === 'اصلاحیه'), M = live(id).find(v => v.id === m.id), l1 = autoOf(id).flatMap(v => v.lines).filter(l => l.name === 'اصلاحیه');
      ok(b2 && b2.wk === a2.wk && M.wkw && M.wkw.length === 1 && /اصلاحیه/.test(M.wkw[0]) && l1.length === 1 && l1[0].wk === a2.wk && l1[0].amt === 3000000,
        'W1 R2-3: session 1 removed — session 2 keeps its id, the form\'s link is flagged (lasting warning), session 2 stays billed on the automatic invoice (3,000,000)', [b2 && b2.wk, M.wkw, l1.map(l => [l.wk, l.amt])]); }
    finally { await h.travel(-100); }
  });
  /* R2-4: correcting the surgery session's doctor keeps every work's id — the form's links still hold, nothing is billed twice */
  await blk(async () => {
    const id = await mk('آزمایشی پزشک عوض‌شده'); await h.must('surgery', 'surgSave', surgQ(id));
    { const g = sesOf(id), z = g.sessions[g.sessions.length - 1]; z.s = Object.assign({}, z.s, { gbr: { sel: ['UR5'] } }); putSurg(id, g); await trig(id); } /* a GBR by the session's surgeon */
    const a = autoOf(id)[0];
    const e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), note: 'اصلاح حسابدار' }), S0 = await sug(id);
    const sg = sesOf(id), ses = sg.sessions[sg.sessions.length - 1], sp = (S0.find(l => /^t:/.test(l.wk)) || {}).payee, cur = S0.find(l => /^s:/.test(l.wk) && l.payee && l.payee === sp), other = docs().find(d => d.id !== sp);
    ses.by = other.name; putSurg(id, sg); await trig(id);
    const S1 = await sug(id), F = live(id).find(v => v.id === a.id), au = autoOf(id);
    ok(e.ok && cur && S1.some(l => l.wk === cur.wk && l.payee !== cur.payee) && !F.wkw && au.length === 1 && au[0].lines.length === 1 && au[0].lines[0].svc === svc('GBR 2').id && (await once(id)).ok,
      'W1 R2-4: the session\'s doctor corrected — ' + (cur && cur.wkn) + ' keeps its id; the form still holds it (no warning, not billed again)', [cur && cur.wk, S1.map(l => [l.wk, l.payee]), F.wkw, au.map(v => v.lines.map(l => l.name))]);
  });
  /* R2-5: moving a linked form to another day is refused; moved without links, the old day's works go back on its automatic invoice at the recorded amounts */
  await blk(async () => {
    const id = await mk('آزمایشی تاریخ عوض‌شده'); await h.must('surgery', 'surgSave', surgQ(id)); const a = live(id)[0], d0 = a.day; await h.travel(1);
    try { const d1 = h.today();
      const e = await accSave({ id: a.id, day: d0, plan: id, lines: lnQ(a.lines), note: 'جای خودکار' }); const F = live(id).find(v => v.id === a.id);
      const r1 = await accSave({ id: a.id, day: d1, plan: id, lines: lnQ(F.lines), note: 'روز دیگر' });
      ok(e.ok && r1.ok === false && /تاریخ/.test(r1.error || '') && /بدون کار/.test(r1.error || '') && live(id).find(v => v.id === a.id).day === d0, 'W1 R2-5: a linked form moved to another day is refused (Persian message); nothing changed', r1);
      const r2 = await accSave({ id: a.id, day: d1, plan: id, lines: lnQ(F.lines).map(l => Object.assign(l, { wk: '' })), note: 'روز دیگر بدون پیوند' }), V = live(id), au = V.filter(v => v.by === 'خودکار' && v.day === d0);
      const A0 = Object.fromEntries(a.lines.map(l => [l.wk, l.amt])), okAmt = au.length === 1 && au[0].lines.length === a.lines.length && au[0].lines.every(l => A0[l.wk] === l.amt);
      ok(r2.ok && V.find(v => v.id === a.id).day === d1 && okAmt && au[0].total === a.total, 'W1 R2-5: moved without links — the old day\'s automatic invoice is rebuilt with every work at its recorded amount', [r2, au.map(v => [v.total, v.lines.map(l => [l.wk, l.amt])]), a.total]); }
    finally { await h.travel(-1); }
  });
  /* R2-6: «back to the automatic invoice» after a tariff change keeps the recorded amount and doctor share (fa1-d), also for a lowered quantity */
  await blk(async () => {
    const id = await mk('آزمایشی برگشت پس از تعرفه'); await h.must('surgery', 'surgSave', surgQ(id)); const a = live(id)[0], one = a.lines.find(l => /^t:/.test(l.wk));
    const e0 = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), note: 'جای خودکار' });
    h.sql(`update fin_svc set price=price+7000000 where price>0`); h.sql(`update fin_fee set amount=amount+1000000 where amount>0`);
    try { const F = live(id).find(v => v.id === a.id), e1 = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(F.lines.filter(l => l.wk !== one.wk)), note: 'برگشت' }), au = autoOf(id), al = au.length ? au[0].lines.find(l => l.wk === one.wk) : null;
      ok(e0.ok && e1.ok && al && al.amt === one.amt && al.price === one.price && al.fee === one.fee && (await once(id)).ok, 'W1 R2-6: the implant removed back to the automatic invoice after a tariff change keeps its recorded amount and doctor share', [one.amt, one.fee, al]);
      const id2 = await mk('آزمایشی کاهش تعداد'), g2 = svc('GBR 2'); await h.call('staff', 'finXlWork', { op: 'add', plan: id2, svc: g2.id, qty: 2, doc: docP(), by: 'منشی' }); const b = autoOf(id2)[0], w0 = b.lines[0];
      const f1 = await accSave({ id: b.id, day: b.day, plan: id2, lines: lnQ(b.lines), note: 'جای خودکار' }); h.sql(`update fin_svc set price=price+1000000 where id='${g2.id}'`);
      const f2 = await accSave({ id: b.id, day: b.day, plan: id2, lines: lnQ(b.lines).map(l => Object.assign(l, { qty: 1 })), note: 'یکی' }), a2 = autoOf(id2), x2 = a2.length ? a2[0].lines[0] : null;
      ok(f1.ok && f2.ok && x2 && x2.qty === 1 && x2.amt === Math.round(w0.amt / 2) && x2.price === w0.price && x2.fee === Math.round(w0.fee / 2) && (await once(id2)).ok, 'W1 R2-6: a linked quantity lowered 2 → 1: the unit back on the automatic invoice keeps the recorded unit price and its share', [w0, x2]); }
    finally { h.sql(`update fin_svc set price=price-7000000 where price>7000000`); h.sql(`update fin_fee set amount=amount-1000000 where amount>1000000`); h.sql(`update fin_svc set price=price-1000000 where id='${svc('GBR 2').id}'`); }
  });
  /* R2-7: reception editing the automatic invoice in place: each line keeps the recorded amount of its own work (two implants of one service and doctor) */
  await blk(async () => {
    const id = await mk('آزمایشی منشی دو ایمپلنت'); await h.must('surgery', 'surgSave', surgQ(id)); const a = live(id)[0], T = a.lines.filter(l => /^t:/.test(l.wk));
    const pairs = T.filter(x => T.some(y => y !== x && y.svc === x.svc && y.payee === x.payee)); ok(pairs.length >= 2, 'W1 R2-7 setup: two implants of one service and doctor', T.map(l => [l.wk, l.svc, l.payee]));
    const k1 = pairs[0], k2 = pairs[1], L = a.lines.map(l => l.wk === k1.wk ? Object.assign({}, l, { price: l.price + 1000, amt: l.amt + 1000 }) : l); h.sql(`update fin_inv set lines='${JSON.stringify(L).replace(/'/g, "''")}' where id='${a.id}'`); h.sql(`update wk_unit set amt=amt+1000 where plan='${id}' and wk='${k1.wk}'`); /* W8: the recorded amount is the unit ledger's (the automatic line and its units recorded together) */
    const r = await h.call('staff', 'finInvSave', { by: 'منشی', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(L.filter(l => l.wk !== k1.wk)), pays: [], discC: a.discC || 0, discD: a.discD || 0, parts: 0, note: '' } });
    const F = live(id).find(v => v.id === a.id), au = autoOf(id), f2 = F.lines.find(l => l.wk === k2.wk), x1 = au.length ? au[0].lines.find(l => l.wk === k1.wk) : null;
    ok(r.ok && f2 && f2.amt === k2.amt && x1 && x1.amt === k1.amt + 1000 && (await once(id)).ok, 'W1 R2-7: ' + k2.wkn + ' keeps its own recorded amount; ' + k1.wkn + ' goes back to the automatic invoice at its own recorded amount', [f2 && f2.amt, k2.amt, x1 && x1.amt, k1.amt + 1000]);
  });

  /* ===== W3: one id per recorded work — two sessions of one day are never merged; a doctor correction, a twin tooth or a removed session never renames
     the work of a session that is still there ===== */
  const twin = (z, ms, keep) => { const t = JSON.parse(JSON.stringify(z)), at = new Date(Date.parse(z.at || nowAt()) + ms).toISOString(); t.at = at; t.savedAt = at; t.n = (Number(z.n) || 1) + 1; t.imp = keep || {}; return t; };
  const KW = (S, n) => S.filter(l => l.name === n);
  /* W3-1: two sessions by one surgeon, each with GBR, a pontic, sedation and an extraction */
  await blk(async () => {
    const id = await mk('آزمایشی دو جلسه‌ی یک جراح'); await h.must('surgery', 'surgSave', surgQ(id)); const d0 = docs()[0];
    { const g = sesOf(id), z = g.sessions[g.sessions.length - 1]; z.s = Object.assign({}, z.s, { gbr: { sel: ['UR5'] }, pon: { sel: ['UR4'] } }); z.sa = d0.name; z.savedAt = z.savedAt || z.at;
      const z2 = twin(z, 60000); z2.s = Object.assign({}, z2.s, { gbr: { sel: ['UL5'] }, pon: { sel: ['UL4'] }, ext: Object.assign({}, z2.s.ext, { sel: ['LR8'] }) }); /* decision 2026-12-14: another tooth (the same tooth twice the same day is billed once) */ g.sessions.push(z2); putSurg(id, g); await trig(id); }
    const S = await sug(id), G = KW(S, 'GBR 1'), P = KW(S, 'پوینتیک'), D = KW(S, 'سدیشن 1'), X = KW(S, 'نسج سخت 1');
    ok(G.length === 2 && G.every(l => l.qty === 1) && G[0].wk !== G[1].wk && P.length === 2 && P[0].wk !== P[1].wk && D.length === 2 && D[0].wk !== D[1].wk && (X.length === 0 || X.length === 2 && X[0].wk !== X[1].wk) && !S.some(l => /#/.test(l.wk)),
      'W3-1: GBR, pontic, sedation and extraction of two sessions of one surgeon are each their own line and id (never merged into the first session)', S.map(l => [l.wk, l.qty, l.wkn]));
    ok(new Set(G.map(l => l.wkn)).size === 2 && G.some(l => /\(۲\)/.test(l.wkn)), 'W3-1: two works with the same label are told apart in the list («(۲)»)', G.map(l => l.wkn));
    const a = autoOf(id)[0], e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), note: 'جای خودکار' });
    ok(e.ok && !autoOf(id).length && (await once(id)).ok, 'W3-1: the in-place form links every work of both sessions; nothing on an automatic invoice', [e, autoOf(id).length]);
    const other = docs().find(x => normN(x.name) !== normN(sesOf(id).sessions[0].by || '') && x.id !== G[0].payee) || docs()[1];
    { const g = sesOf(id); g.sessions[g.sessions.length - 2].by = other.name; putSurg(id, g); await trig(id); } /* (a) session 1's doctor corrected (m42d keeps savedAt) */
    const S1 = await sug(id), F1 = live(id).find(v => v.id === a.id), au1 = autoOf(id);
    ok(S1.filter(l => G.some(g => g.wk === l.wk)).length === 2 && !F1.wkw && au1.every(v => v.lines.every(l => l.svc === svc('GBR 2').id)) && (await once(id)).ok,
      'W3-1 (a): session 1\'s doctor corrected — both GBR keep their ids; the form still holds both; no GBR billed again (no 3 units for 2 works)', [S1.map(l => [l.wk, l.payee]), F1.wkw, au1.map(v => v.lines.map(l => l.name))]);
    { const g = sesOf(id); g.sessions.splice(g.sessions.length - 2, 1); putSurg(id, g); await trig(id); } /* (b) session 1 removed */
    const S2 = await sug(id), F2 = live(id).find(v => v.id === a.id), au2 = autoOf(id), g2 = KW(S2, 'GBR 1');
    ok(g2.length === 1 && g2[0].wk === G[1].wk && F2.wkw && F2.wkw.length >= 1 && au2.every(v => v.lines.every(l => l.svc === svc('GBR 2').id)) && (await once(id)).ok,
      'W3-1 (b): session 1 removed — session 2\'s GBR keeps its id and stays held by the form (never billed again on the automatic invoice); only session 1\'s works are flagged', [g2.map(l => l.wk), F2.wkw, au2.map(v => v.lines.map(l => l.name))]);
  });
  /* W3-2: a twin tooth in a second session never renames the first session's implant (the form keeps holding it; its recorded amount never changes) */
  await blk(async () => {
    const id = await mk('آزمایشی دندان دوقلو'); await h.must('surgery', 'surgSave', surgQ(id)); const a = autoOf(id)[0], k = Object.keys(sesOf(id).sessions.slice(-1)[0].imp)[0], i1 = a.lines.find(l => isT(l.wk, k));
    const id2 = await mk('آزمایشی دندان دوقلو بی‌فرم'); await h.must('surgery', 'surgSave', surgQ(id2)); const b = autoOf(id2)[0], j1 = b.lines.find(l => isT(l.wk, k));
    const e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), note: 'جای خودکار' });
    h.sql(`update fin_svc set price=price+7000000 where price>0`); h.sql(`update fin_fee set amount=amount+1000000 where amount>0`);
    try {
      for (const p of [id, id2]) { const g = sesOf(p), z = g.sessions[g.sessions.length - 1]; z.savedAt = z.savedAt || z.at; const z2 = twin(z, 60000, { [k]: Object.assign({}, z.imp[k]) }); z2.s = {}; delete z2.sa; g.sessions.push(z2); putSurg(p, g); await trig(p); }
      const S = await sug(id), T = S.filter(l => isT(l.wk, k)), F = live(id).find(v => v.id === a.id), au = autoOf(id), ai = au.flatMap(v => v.lines).filter(l => isT(l.wk, k));
      ok(e.ok && T.length === 1 && T[0].wk === i1.wk && !F.wkw && ai.length === 0 && au.some(v => (v.wkw || []).some(t => /دوباره ثبت شده/.test(t))) && (await once(id)).ok,
        'W3-2 (owner decision 2026-12-14, one tooth one record): tooth ' + k + ' recorded again in session 2 the same day — one work (session 1\'s, still held by the form, no false «gone» warning), not billed again; the automatic invoice warns', [T.map(l => l.wk), i1.wk, F.wkw, ai.map(l => l.wk), au.map(v => v.wkw)]);
      const B = autoOf(id2)[0], x1 = B.lines.find(l => l.wk === j1.wk), x2 = B.lines.find(l => isT(l.wk, k) && l.wk !== j1.wk);
      ok(x1 && x1.amt === j1.amt && x1.price === j1.price && x1.fee === j1.fee && !x2,
        'W3-2 (fa1-d): the automatic invoice keeps session 1\'s implant ' + k + ' at its recorded amount and doctor share after a tariff change and a twin; the twin is not billed again (owner decision)', [j1 && [j1.amt, j1.fee], x1 && [x1.amt, x1.fee], x2 && x2.price]);
      { const g = sesOf(id2); g.sessions.pop(); putSurg(id2, g); await trig(id2); }
      const B2 = autoOf(id2)[0], y1 = B2.lines.find(l => l.wk === j1.wk);
      ok(y1 && y1.amt === j1.amt && y1.fee === j1.fee && B2.lines.filter(l => isT(l.wk, k)).length === 1, 'W3-2 (fa1-d): the twin removed — session 1\'s implant keeps its id, amount and share', y1 && [y1.wk, y1.amt, y1.fee]);
    } finally { h.sql(`update fin_svc set price=price-7000000 where price>7000000`); h.sql(`update fin_fee set amount=amount-1000000 where amount>1000000`); }
  });
  /* W3-3: the release day stays under the old rules (kv m1from = the day after the first run): a form saved that day without links is never read as
     «holds nothing», so a later automatic rebuild of that day bills nothing again */
  await blk(async () => {
    const k0 = h.sql(`select v from kv where k='m1from'`)[0].v; h.sql(`delete from kv where k='m1from'`);
    try { const id = await mk('آزمایشی روز انتشار'), tm = new Date(Date.now() + h.off() * 864e5 + 3.5 * 36e5 + 864e5).toISOString().slice(0, 10);
      await h.must('surgery', 'surgSave', surgQ(id)); const a = autoOf(id)[0], r = await h.call('accountant', 'finSuggest', { id, day: h.today() }); const kv = (h.sql(`select v from kv where k='m1from'`)[0] || {}).v;
      const e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines).map(l => Object.assign(l, { qty: l.qty })), note: 'پیش از انتشار' }); await trig(id); await trig(id);
      const V = live(id), F = V.find(v => v.id === a.id);
      ok(kv === tm && r.wkOn === false && e.ok && !autoOf(id).length && V.length === 1 && F.total === a.total && !F.lines.some(l => l.wk),
        'W3-3: the first run sets m1from to tomorrow; on the release day a person\'s form (no links) still stops the automatic invoice — nothing billed twice', [kv, tm, r.wkOn, V.map(v => [v.by, v.total])]); }
    finally { h.sql(`insert or replace into kv (k, v, t) values ('m1from', '${k0}', 0)`); }
  });

  /* ===== W4 (verifier round 4) ===== */
  /* W4-1: an extraction's work id is its session and its payee — never its teeth. A correction that adds a tooth keeps the id (only the new unit is
     billed); moving a tooth to another assistant makes that assistant's work new (billed once on the automatic invoice), the first keeps its id */
  await blk(async () => {
    const id = await mk('آزمایشی کشیدن دندان'); await h.must('surgery', 'surgSave', surgQ(id)); const [dA, dB] = docs();
    const setS = (ext, gbr, st) => { const g = sesOf(id), z = g.sessions[g.sessions.length - 1]; z.savedAt = z.savedAt || z.at; z.s = Object.assign({}, z.s, { ext: { sel: ext }, gbr: { sel: gbr } }); z.sa = { ext: dA.name }; if (st) z.st = { ext: st }; else delete z.st; putSurg(id, g); };
    setS(['UR8', 'UL8'], ['UR5']); await trig(id);
    const S = await sug(id), X = KW(S, 'نسج سخت 1'), G = KW(S, 'GBR 1');
    ok(X.length === 1 && X[0].qty === 2 && X[0].payee === dA.id && G.length === 1, 'W4-1: the session\'s two extractions are one work (EXT × 2, its assistant)', S.map(l => [l.wk, l.qty, l.payee]));
    const a = autoOf(id)[0], e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), note: 'جای خودکار' });
    ok(e.ok && !autoOf(id).length && (await once(id)).ok, 'W4-1: the in-place form links EXT × 2 and GBR × 1; nothing on an automatic invoice', [e, autoOf(id).length]);
    setS(['UR8', 'UL8', 'LR8'], ['UR5', 'UL5']); await trig(id); /* (a) a forgotten extraction and a second GBR added (savedAt kept) */
    const S1 = await sug(id), X1 = KW(S1, 'نسج سخت 1'), G1 = KW(S1, 'GBR 1'), F1 = live(id).find(v => v.id === a.id), u1 = units(live(id)), o1 = await once(id);
    ok(X1.length === 1 && X1[0].wk === X[0].wk && X1[0].qty === 3 && G1[0].wk === G[0].wk && !F1.wkw && u1[X[0].wk] === 3 && u1[G[0].wk] === 2 && o1.ok,
      'W4-1 (a): one extraction added — EXT keeps its id (like GBR); the form still holds 2, only the new 1 is billed on the automatic invoice (3 for 3, no false «gone» warning)', [X1.map(l => [l.wk, l.qty]), X[0].wk, F1.wkw, u1, o1.bad]);
    setS(['UR8', 'UL8', 'LR8'], ['UR5', 'UL5'], { UL8: dB.name }); await trig(id); /* (b) UL8 was done by another assistant */
    const S2 = await sug(id), X2 = KW(S2, 'نسج سخت 1'), F2 = live(id).find(v => v.id === a.id), o2 = await once(id), xa = X2.find(l => l.payee === dA.id), xb = X2.find(l => l.payee === dB.id);
    const ex = live(id).flatMap(v => v.lines).filter(l => l.svc === svc('نسج سخت 1').id).reduce((t, l) => t + Number(l.qty), 0);
    /* W23 (P1' «فقط دندان خودش»): the form's unit of UL8 stands only for A's UL8 — an orphan the form keeps billing (warned); B's UL8 is billed on the
       automatic invoice (W20: the form's unit covered B's UL8) */
    ok(xa && xb && xa.wk === X[0].wk && xa.qty === 2 && xb.qty === 1 && xb.wk !== xa.wk && F2.wkw && F2.wkw.some(t => ORF.test(t) && t.includes(xb.wkn)) && ex === 4 && JSON.stringify(o2.bad.map(b => [b[1], b[2]]).sort()) === '[[2,3]]',
      'W4-1 (b) / W23 P1\': one tooth moved to another assistant — the first assistant\'s work keeps its id; the form\'s unit of that tooth is an orphan (billed by the form, warned naming the new work), B is billed on the automatic invoice: 4 billed for 3 done, 1 orphan', [X2.map(l => [l.wk, l.qty, l.payee]), F2.wkw, ex, o2.bad]);
    setS(['UR8'], ['UR5', 'UL5']); await trig(id); /* (c) two extractions taken out again */
    const F3 = live(id).find(v => v.id === a.id), ex3 = autoOf(id).flatMap(v => v.lines).filter(l => l.svc === svc('نسج سخت 1').id).length;
    ok(F3.wkw && F3.wkw.some(t => /نسج سخت 1/.test(t) && /دندانش دیگر انجام نشده/.test(t) && /UL8/.test(t)) && ex3 === 0, 'W4-1 (c): extractions taken out — the form holding more than were done gets the lasting warning; nothing else billed', [F3.wkw, ex3]);
  });
  /* W4-2: a doctor's correction (m42d) that fails puts the old session back with its own save time — every work keeps its id; the form linked to the
     session still holds it (no false «gone» warning, nothing billed again) */
  await blk(async () => {
    const id = await mk('آزمایشی اصلاح ناموفق'); await h.must('surgery', 'surgSave', surgQ(id));
    const n = sesOf(id).sessions.length, s0 = sesOf(id).sessions[n - 1].savedAt, a = autoOf(id)[0], S0 = await sug(id);
    const e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), note: 'جای خودکار' }), t0 = live(id).find(v => v.id === a.id).total;
    ok(e.ok && !autoOf(id).length && s0, 'W4-2: the in-place form links every work of the session', [e, autoOf(id).length, s0]);
    /* the corrected session's write fails inside surgSave, after the delete step (a test-only database trigger refuses a session carrying the marker) */
    h.sql(`create trigger if not exists w4fail before update of surg on plans when new.surg like '%W4FAIL%' begin select raise(abort, 'w4 test'); end`);
    let r; try { const q = surgQ(id); q.session.by = 'W4FAIL ' + (q.session.by || ''); q.session.note = 'W4FAIL'; r = await h.call('surgery', 'surgEdit', Object.assign(q, { n })); }
    finally { h.sql(`drop trigger if exists w4fail`); }
    const s1 = sesOf(id).sessions[n - 1], F = live(id).find(v => v.id === a.id), S1 = await sug(id), o = await once(id);
    ok(r && r.ok === false && /جلسه‌ی قبلی بدون تغییر ماند/.test(r.error || ''), 'W4-2: the failed correction says the old session stayed', r);
    ok(s1 && s1.savedAt === s0 && S1.length === S0.length && S1.every(l => S0.some(x => x.wk === l.wk)) && !F.wkw && !autoOf(id).length && F.total === t0 && o.ok,
      'W4-2: the old session is back with its own save time — every work keeps its id; the form still holds all; nothing billed again', [s0, s1 && s1.savedAt, S1.map(l => l.wk), S0.map(l => l.wk), F.wkw, autoOf(id).map(v => v.lines.map(l => l.name)), o.bad]);
  });

  /* ===== W5 (verifier round 5) ===== */
  const extU = id => live(id).flatMap(v => v.lines).filter(l => l.svc === svc('نسج سخت 1').id).reduce((t, l) => t + Number(l.qty), 0); /* EXT units billed over the plan's live invoices */
  const extA = id => autoOf(id).flatMap(v => v.lines).filter(l => l.svc === svc('نسج سخت 1').id).reduce((t, l) => t + Number(l.qty), 0);
  const setX = (id, ext, who, st) => { const g = sesOf(id), z = g.sessions[g.sessions.length - 1]; z.savedAt = z.savedAt || z.at; z.s = Object.assign({}, z.s, { ext: { sel: ext } }); z.sa = { ext: who }; if (st) z.st = { ext: st }; else delete z.st; putSurg(id, g); };
  /* W5-1 (defect 1): an extraction's work id depends only on the session as recorded (the assistant's name as written), never on fin_payee — deactivating,
     renaming or adding a payee (syncSettingsToAccounting from the settings' assistant list) renames nothing: no false «gone» warning, nothing billed twice */
  await blk(async () => {
    const [dA] = docs(), nA = dA.name, UNK = 'دستیار آزمایشی پنجم';
    const id = await mk('آزمایشی شناسه‌ی کشیدن'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], nA); await trig(id);
    const id2 = await mk('آزمایشی دستیار بی‌نام'); await h.must('surgery', 'surgSave', surgQ(id2)); setX(id2, ['UR8'], UNK); await trig(id2);
    const S0 = await sug(id), S20 = await sug(id2), x0 = KW(S0, 'نسج سخت 1'), y0 = KW(S20, 'نسج سخت 1');
    for (const p of [id, id2]) { const a = autoOf(p)[0]; const e = await accSave({ id: a.id, day: a.day, plan: p, lines: lnQ(a.lines), note: 'جای خودکار' }); ok(e.ok && !autoOf(p).length, 'W5-1: the in-place form links every work (EXT too)', e); }
    ok(x0.length === 1 && x0[0].qty === 2 && x0[0].payee === dA.id && y0.length === 1 && y0[0].payee === '', 'W5-1 setup: EXT × 2 of a known assistant; EXT × 1 of a name no payee has', [x0, y0]);
    const chk = async (what) => { const S = await sug(id), S2 = await sug(id2), x = KW(S, 'نسج سخت 1'), y = KW(S2, 'نسج سخت 1'); await trig(id); await trig(id2);
      const F = live(id).find(v => v.by !== 'خودکار'), F2 = live(id2).find(v => v.by !== 'خودکار');
      ok(x.length === 1 && x[0].wk === x0[0].wk && y.length === 1 && y[0].wk === y0[0].wk && !F.wkw && !F2.wkw && extU(id) === 2 && extU(id2) === 1 && extA(id) === 0 && extA(id2) === 0,
        'W5-1: ' + what + ' — the extraction keeps its work id; the form still holds it (no «gone» warning); nothing billed twice', [x.map(l => [l.wk, l.payee]), x0[0].wk, y.map(l => l.wk), y0[0].wk, F.wkw, F2.wkw, extU(id), extU(id2)]); };
    try {
      h.sql(`update fin_payee set active=0 where id='${dA.id}'`); await chk('the assistant\'s payee deactivated');
      h.sql(`update fin_payee set active=1, name='${nA.replace(/'/g, "''")} (تغییر نام)' where id='${dA.id}'`); await chk('the assistant\'s payee renamed');
      h.sql(`update fin_payee set name='${nA.replace(/'/g, "''")}' where id='${dA.id}'`);
      h.sql(`insert into fin_payee (id,name,kind,ord,active) values ('pyw5a','${nA.replace(/'/g, "''")} دوم','doctor',250,1), ('pyw5b','${UNK}','doctor',251,1)`); await chk('payees added (one fuzzy-matching the assistant, one with the unknown name — as syncSettingsToAccounting adds from the settings list)');
      const cur = (await h.call('manager', 'settings', {})).settings || {}; let st = null;
      try { st = await h.call('manager', 'settings', { settings: Object.assign({}, cur, { assts: [].concat(Array.isArray(cur.assts) ? cur.assts : String(cur.assts || '').split(/\n+/).filter(Boolean), [UNK + ' ب']) }) });
        ok(st && st.ok && st.m14 && st.m14.payees >= 1 && h.sql(`select id from fin_payee where name='${UNK} ب'`).length === 1, 'W5-1: saving the settings with a new assistant name adds the payee (syncSettingsToAccounting)', st && st.m14);
        await chk('syncSettingsToAccounting added a payee from the assistant list of the settings'); }
      finally { await h.call('manager', 'settings', { settings: cur }); h.sql(`delete from fin_payee where name='${UNK} ب'`); }
    } finally { h.sql(`update fin_payee set active=1, name='${nA.replace(/'/g, "''")}' where id='${dA.id}'`); h.sql(`delete from fin_payee where id in ('pyw5a','pyw5b')`); }
  });
  /* W5-2 (defect 2; W23 P1' «فقط دندان خودش»): a same-day correction moves a held extraction tooth to another assistant — the form keeps its unit of
     that tooth (an orphan: billed by the form, untouched, a lasting warning naming the new work), the new doer is billed on the automatic invoice (W20:
     the form's unit covered B); move then add; move back (exactly the first state); fixed through the list */
  await blk(async () => {
    const [dA, dB] = docs(); const id = await mk('آزمایشی جابه‌جایی کشیدن'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], dA.name); await trig(id);
    const a = autoOf(id)[0], e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), note: 'جای خودکار' }), F0 = live(id).find(v => v.id === a.id), xA = KW(await sug(id), 'نسج سخت 1')[0];
    ok(e.ok && !autoOf(id).length && xA.qty === 2 && extU(id) === 2, 'W5-2 setup: the form holds EXT × 2 of assistant A', [e, xA]);
    setX(id, ['UR8', 'UL8'], dA.name, { UL8: dB.name }); await trig(id); /* (a) UL8 was done by B */
    const fs = await h.call('accountant', 'finSuggest', { id, day: h.today() }), X = KW(fs.lines, 'نسج سخت 1'), xa = X.find(l => l.payee === dA.id), xb = X.find(l => l.payee === dB.id), F = live(id).find(v => v.id === a.id);
    ok(xa && xb && xa.wk === xA.wk && xa.qty === 1 && xb.qty === 1 && extU(id) === 3 && extA(id) === 1 && F.total === F0.total && JSON.stringify(F.lines) === JSON.stringify(F0.lines)
      && F.wkw && F.wkw.length === 1 && ORF.test(F.wkw[0]) && F.wkw[0].includes(xb.wkn) && !(fs.wkHeld || []).some(z => z.cov) && (await onceO(id, 1)).ok,
      'W5-2 (a) / W23 P1\': one of two held teeth moved to assistant B — the form keeps its unit of that tooth (an orphan, untouched, a lasting warning naming B\'s work), B is billed on the automatic invoice: 3 billed for 2 done, nothing covered', [X.map(l => [l.wk, l.qty, l.wkn]), extU(id), extA(id), F.wkw, fs.wkHeld]);
    const n1 = await accSave({ id: '', day: h.today(), plan: id, lines: [Object.assign(lnQ([xb])[0], { price: '' })], note: 'دوباره B' });
    ok(n1.ok === true && extU(id) === 3 && extA(id) === 0, 'W5-2 (a) / W23: a new form linking B\'s free unit is accepted — it takes B\'s unit off the automatic invoice (never billed twice)', n1);
    const nv = await h.call('accountant', 'finInvVoid', { iid: n1.id, note: 'آزمون', by: 'حسابدار تست' }); await trig(id);
    ok(nv.ok && extU(id) === 3 && extA(id) === 1, 'W5-2 (a) / W23: that form voided — B\'s unit is back on the automatic invoice', nv);
    const s1 = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(F.lines), note: 'بدون اصلاح' });
    ok(s1.ok === true && extU(id) === 3 && live(id).find(v => v.id === a.id).total === F0.total, 'W5-2 (a) / W23: saving the form again unchanged (A × 2, one orphan) is accepted — no orphan added, nothing billed twice', s1);
    const ls = await h.call('accountant', 'finInvList', { from: h.today(), to: h.today() }), li = (ls.items || []).find(v => v.id === a.id);
    ok(li && li.wkw && ORF.test(li.wkw), 'W5-2 (a): the invoice list carries the warning', li && li.wkw);
    setX(id, ['UR8', 'UL8', 'LR8'], dA.name, { UL8: dB.name, LR8: dB.name }); await trig(id); /* (b) then a forgotten extraction by B added */
    const X2 = KW(await sug(id), 'نسج سخت 1'), F2 = live(id).find(v => v.id === a.id);
    ok(X2.length === 2 && extU(id) === 4 && extA(id) === 2 && F2.wkw && F2.wkw.length === 1 && ORF.test(F2.wkw[0]) && F2.total === F0.total && (await onceO(id, 1)).ok,
      'W5-2 (b) / W23: move then add — 3 done, 4 billed (the form\'s orphan unit of UL8; both of B\'s on the automatic invoice); the warning stays', [X2.map(l => [l.wk, l.qty]), extU(id), extA(id), F2.wkw]);
    setX(id, ['UR8', 'UL8'], dA.name, { UR8: dB.name, UL8: dB.name }); await trig(id); /* (c) both teeth were B's: A's work is gone, its 2 units cover B's 2 */
    const F3 = live(id).find(v => v.id === a.id);
    ok(extU(id) === 4 && extA(id) === 2 && F3.wkw && F3.wkw.filter(t => ORF.test(t)).length === 2, 'W5-2 (c) / W23: both teeth moved to B (A\'s work gone) — the form keeps both units (orphans, one warning each), B\'s 2 on the automatic invoice', [extU(id), extA(id), F3.wkw]);
    setX(id, ['UR8', 'UL8'], dA.name); await trig(id); /* (d) moved back */
    const F4 = live(id).find(v => v.id === a.id), X4 = KW(await sug(id), 'نسج سخت 1');
    ok(X4.length === 1 && X4[0].wk === xA.wk && extU(id) === 2 && extA(id) === 0 && !F4.wkw && F4.total === F0.total, 'W5-2 (d): moved back — A\'s work keeps its id, the form holds it, the warning is gone, 2 billed', [X4.map(l => l.wk), extU(id), F4.wkw]);
    setX(id, ['UR8', 'UL8'], dA.name, { UL8: dB.name }); await trig(id); /* (e) moved again, then the accountant fixes the line through the list */
    const X5 = KW(await sug(id), 'نسج سخت 1'), ya = X5.find(l => l.payee === dA.id), yb = X5.find(l => l.payee === dB.id), F5 = live(id).find(v => v.id === a.id);
    const L5 = lnQ(F5.lines).map(l => l.wk === ya.wk ? Object.assign(l, { qty: 1 }) : l).concat([Object.assign(lnQ([yb])[0], { price: '' })]);
    const s5 = await accSave({ id: a.id, day: a.day, plan: id, lines: L5, note: 'دستیار درست' }), G5 = live(id).find(v => v.id === a.id);
    ok(s5.ok && !G5.wkw && extU(id) === 2 && extA(id) === 0 && G5.lines.some(l => l.wk === yb.wk && l.payee === dB.id) && (await once(id)).ok, 'W5-2 (e): the accountant gives the extra unit to B\'s work in the list — no warning, every work billed once', [s5, G5.wkw, extU(id)]);
  });

  /* ===== W6 (verifier round 6): a work still on the AUTOMATIC invoice keeps its recorded payee, amount and doctor / assistant share when only the
     catalog changes (payee deactivated, renamed, a payee added that the recorded name now matches) — even after a tariff change; a lasting warning on
     the automatic invoice; a person corrected in the session is still priced as a changed work; a named sedation 2 stays a work ===== */
  await blk(async () => {
    const [dA, dB] = docs(), nA = dA.name, UNK = 'دستیار آزمایشی ششم', E = svc('نسج سخت 1'), S2 = svc('سدیشن 2'), pr0 = Number(E.price), s2p = S2 ? Number(S2.price) : 0;
    const XA = id => autoOf(id).flatMap(v => v.lines).filter(l => l.svc === E.id).map(l => ({ wk: l.wk, qty: l.qty, price: l.price, amt: l.amt, fee: l.fee, payee: l.payee }));
    const SA = id => S2 ? autoOf(id).flatMap(v => v.lines).filter(l => l.svc === S2.id).map(l => ({ wk: l.wk, qty: l.qty, price: l.price, amt: l.amt, fee: l.fee, payee: l.payee })) : [];
    const AW = id => (autoOf(id)[0] || {}).wkw || null;
    h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E.id}','${dA.id}',500000)`); if (S2) h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${S2.id}','${dA.id}',700000)`);
    const id = await mk('آزمایشی سهم ثبت‌شده'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], nA);
    if (S2) { const g = sesOf(id), z = g.sessions[g.sessions.length - 1]; z.sa2 = nA; putSurg(id, g); } await trig(id);
    const id2 = await mk('آزمایشی دستیار تازه'); await h.must('surgery', 'surgSave', surgQ(id2)); setX(id2, ['UR8'], UNK); await trig(id2);
    const x0 = XA(id), y0 = XA(id2), s0 = SA(id);
    ok(x0.length === 1 && x0[0].qty === 2 && x0[0].payee === dA.id && x0[0].fee === 1000000 && x0[0].amt === 2 * pr0 && y0.length === 1 && y0[0].fee === 0 && !AW(id) && !AW(id2) && (!S2 || (s0.length === 1 && s0[0].payee === dA.id && s0[0].fee === 700000)),
      'W6 setup: EXT × 2 of assistant A on the automatic invoice (share 1,000,000), EXT × 1 of a name no payee has (clinic, share 0), sedation 2 of A', [x0, y0, s0]);
    const chk = async (what, warn) => { await trig(id); await trig(id2); const x = XA(id), y = XA(id2), s = SA(id);
      ok(JSON.stringify(x) === JSON.stringify(x0) && JSON.stringify(y) === JSON.stringify(y0) && JSON.stringify(s) === JSON.stringify(s0) && (!warn || (AW(id) || AW(id2))) && (await once(id)).ok && (await once(id2)).ok,
        'W6: ' + what + ' — the lines on the automatic invoice keep their recorded payee, unit price, amount and share (nothing re-priced, nothing moved to the clinic, nothing lost)', [x, x0, y, y0, s, s0, AW(id), AW(id2)]); };
    try {
      h.sql(`update fin_svc set price=${pr0 * 2} where id='${E.id}'`); if (S2) h.sql(`update fin_svc set price=${s2p * 2} where id='${S2.id}'`); await chk('tariffs doubled (control)', false);
      ok(!AW(id) && !AW(id2), 'W6: a tariff change alone writes no warning', [AW(id), AW(id2)]);
      h.sql(`update fin_payee set active=0 where id='${dA.id}'`); await chk('A\'s payee deactivated after the tariff change', true);
      const w1 = AW(id); ok(w1 && w1.length >= 1 && w1.some(t => /بدون تغییر ماند/.test(t) && t.includes(nA)) && w1.some(t => t.includes(XA(id)[0] ? 'نسج سخت 1' : '-')), 'W6: the automatic invoice carries a lasting Persian warning naming the work and the kept payee', w1);
      const ls = await h.call('accountant', 'finInvList', { from: h.today(), to: h.today() }), li = (ls.items || []).find(v => v.id === autoOf(id)[0].id);
      ok(li && li.wkw && /بدون تغییر ماند/.test(li.wkw), 'W6: the invoice list carries that warning', li && li.wkw);
      h.sql(`update fin_payee set active=1, name='همکار با نام تازه' where id='${dA.id}'`); await chk('A\'s payee renamed', true);
      h.sql(`update fin_payee set name='${nA.replace(/'/g, "''")}' where id='${dA.id}'`); await trig(id);
      ok(!AW(id) && JSON.stringify(XA(id)) === JSON.stringify(x0), 'W6: the payee back as it was — the warning is gone, the recorded line unchanged', [AW(id), XA(id)]);
      h.sql(`insert into fin_payee (id,name,kind,ord,active) values ('pyw6b','${UNK}','doctor',252,1)`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E.id}','pyw6b',900000)`);
      await chk('a payee added with the unknown assistant\'s name (as syncSettingsToAccounting adds it)', true);
      ok((AW(id2) || []).some(t => /کلینیک/.test(t)), 'W6: the warning says the recorded payee (the clinic) was kept', AW(id2));
      /* a person corrected in the session (same work id, another recorded name) is a changed work: the new doctor and the new share, as before */
      const g = sesOf(id2), z = g.sessions[g.sessions.length - 1], k = Object.keys(z.imp || {})[0], i0 = autoOf(id2).flatMap(v => v.lines).find(l => /^t:/.test(l.wk || ''));
      h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${i0.svc}','${dB.id}',1234000)`); z.by = dB.name; putSurg(id2, g); await trig(id2);
      const i1 = autoOf(id2).flatMap(v => v.lines).find(l => l.wk === i0.wk);
      ok(k && i1 && i1.payee === dB.id && i1.fee === 1234000 && (await once(id2)).ok, 'W6: the surgeon corrected in the session (another recorded name, same work) — the implant goes to the new doctor with the new share', [i0 && [i0.wk, i0.payee, i0.fee], i1 && [i1.wk, i1.payee, i1.fee]]);
    } finally { h.sql(`update fin_svc set price=${pr0} where id='${E.id}'`); if (S2) h.sql(`update fin_svc set price=${s2p} where id='${S2.id}'`); h.sql(`update fin_payee set active=1, name='${nA.replace(/'/g, "''")}' where id='${dA.id}'`); h.sql(`delete from fin_payee where id='pyw6b'`); h.sql(`delete from fin_fee where payee='pyw6b'`); }
  });

  /* ===== W7 (verifier round 7): a recorded work never depends on the SERVICE catalog — deactivating, renaming or replacing a service row after the
     work was recorded loses nothing, re-prices nothing, bills nothing twice (a person's form gets no false «gone» warning) and leaves a lasting warning;
     a work whose service no row gives is named in a warning, never dropped silently; a unit added keeps the recorded units' amount and share (Q1);
     a deactivated payee's work never moves to another doctor through an older record of another person (Q4) ===== */
  let pidW7 = '';
  await blk(async () => {
    const [dA] = docs(), E = svc('نسج سخت 1'), KO = svc('هزینه جراحی کره ای'), IT = svc('هزینه جراحی ایتالیایی'), P = Number(E.price), nA = dA.name;
    const L7 = id => autoOf(id).flatMap(v => v.lines).filter(l => !/^w:/.test(l.wk || '')).map(l => ({ wk: l.wk, svc: l.svc, qty: l.qty, price: l.price, amt: l.amt, fee: l.fee, payee: l.payee })).sort((a, b) => a.wk < b.wk ? -1 : 1);
    const AW = id => (autoOf(id)[0] || {}).wkw || [];
    const kv0 = (h.sql(`select v from kv where k='wkcsvc'`)[0] || {}).v;
    h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E.id}','${dA.id}',500000)`);
    const id = await mk('آزمایشی کاتالوگ خدمات'); await h.must('surgery', 'surgSave', surgQ(id)); pidW7 = id;
    { const g = sesOf(id), z = g.sessions[g.sessions.length - 1], k = Object.keys(z.imp)[0]; z.imp[k].g = 'it'; putSurg(id, g); } /* one implant of the Italian brand row */
    setX(id, ['UR8', 'UL8'], nA); await trig(id);
    const id2 = await mk('آزمایشی کاتالوگ فرم'); await h.must('surgery', 'surgSave', surgQ(id2)); setX(id2, ['UR8'], nA); await trig(id2);
    const a2 = autoOf(id2)[0], e2 = await accSave({ id: a2.id, day: a2.day, plan: id2, lines: lnQ(a2.lines), note: 'جای خودکار' });
    const x0 = L7(id), ex0 = x0.find(l => l.svc === E.id), it0 = x0.filter(l => l.svc === IT.id), ko0 = x0.filter(l => l.svc === KO.id);
    ok(ex0 && ex0.qty === 2 && ex0.fee === 1000000 && it0.length === 1 && ko0.length >= 1 && !AW(id).length && e2.ok && !autoOf(id2).length,
      'W7-1 setup: EXT × 2 of assistant A (share 1,000,000), one Italian and Korean implants on the automatic invoice; a second plan whose form holds every work', [x0, AW(id), e2]);
    const chk = async (what, warn) => { await trig(id); await trig(id2); const x = L7(id), F2 = live(id2).find(v => v.id === a2.id), o1 = await once(id), o2 = await once(id2), w = AW(id);
      ok(JSON.stringify(x) === JSON.stringify(x0) && o1.ok && o2.ok && F2 && !F2.wkw && autoOf(id2).every(v => v.lines.every(l => /^w:/.test(l.wk || ''))) && (!warn || w.some(t => warn.test(t))),
        'W7-1: ' + what + ' — every recorded line keeps its service, amount and share (nothing lost, nothing re-priced), every work billed once, the person\'s form gets no false «gone» warning' + (warn ? ', the automatic invoice carries a lasting warning' : ''), [x, x0, o1.bad, o2.bad, F2 && F2.wkw, w]); };
    try {
      h.sql(`update fin_svc set active=0 where id='${KO.id}'`); await chk('the Korean implant row deactivated', /خدمت ثبت‌شده «هزینه جراحی کره ای» \(غیرفعال\)/);
      h.sql(`update fin_svc set active=1 where id='${KO.id}'`); await trig(id); ok(!AW(id).length && JSON.stringify(L7(id)) === JSON.stringify(x0), 'W7-1: the row active again — the warning is gone, nothing changed', AW(id));
      h.sql(`update fin_svc set active=0 where id='${IT.id}'`); await chk('the Italian brand row deactivated (the implant never falls back to the Korean row)', /ایتالیایی/);
      h.sql(`update fin_svc set active=1 where id='${IT.id}'`);
      h.sql(`update fin_svc set name='نسج سخت 1 (اصلاح)' where id='${E.id}'`); await chk('نسج سخت 1 renamed', /نسج سخت 1 \(اصلاح\)/);
      ok((await sug(id)).filter(l => l.svc === E.id).length === 1, 'W7-1: the page still gets the renamed extraction work', await sug(id));
      h.sql(`update fin_svc set name='نسج سخت 1' where id='${E.id}'`);
      /* replaced: the old row deactivated, a new row of the same name (another id, another tariff and share) */
      h.sql(`update fin_svc set active=0 where id='${E.id}'`); h.sql(`insert into fin_svc (id,name,cat,price,rule,ord,active) values ('svw7ext','نسج سخت 1','s',${P * 2},'doctor',${Number(E.ord) || 0},1)`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('svw7ext','${dA.id}',900000)`);
      await chk('نسج سخت 1 replaced by a new row of the same name', /نسج سخت 1/);
      const id3 = await mk('آزمایشی ردیف تازه‌ی خدمت'); await h.must('surgery', 'surgSave', surgQ(id3)); setX(id3, ['UR8'], nA); await trig(id3);
      const x3 = L7(id3).filter(l => l.svc === 'svw7ext' || l.svc === E.id);
      ok(x3.length === 1 && x3[0].svc === 'svw7ext' && x3[0].amt === P * 2 && x3[0].fee === 900000 && !AW(id3).some(t => /EXT|نسج سخت 1/.test(t)), 'W7-1: a work recorded after the replacement takes the new row (its tariff and share), no warning', [x3, AW(id3)]);
      h.sql(`delete from fin_fee where svc='svw7ext'`); h.sql(`delete from fin_svc where id='svw7ext'`); h.sql(`update fin_svc set active=1 where id='${E.id}'`); await trig(id);
      /* a work never recorded whose service no row gives (renamed, its code never seen): named in a lasting warning, never dropped silently */
      h.sql(`update fin_svc set name='EXT W7 تازه' where id='${E.id}'`); h.sql(`delete from kv where k='wkcsvc'`);
      const id4 = await mk('آزمایشی خدمت پیدا نشد'); await h.must('surgery', 'surgSave', surgQ(id4)); setX(id4, ['UR8'], nA); await trig(id4);
      const s4 = await h.call('accountant', 'finSuggest', { id: id4, day: h.today() }), w4 = AW(id4);
      ok((s4.wkMiss || []).length === 1 && s4.wkMiss[0].qty === 1 && !(s4.lines || []).some(l => !l.svc) && w4.some(t => /پیدا نشد/.test(t) && /نسج سخت 1/.test(t)) && JSON.stringify(L7(id)) === JSON.stringify(x0),
        'W7-1: an extraction recorded while no service row has its name — finSuggest names it (wkMiss), the automatic invoice carries a lasting warning; the recorded plan still keeps its line', [s4.wkMiss, w4, L7(id)]);
      h.sql(`update fin_svc set name='نسج سخت 1' where id='${E.id}'`); await trig(id4);
      ok(!AW(id4).length && L7(id4).some(l => l.svc === E.id && l.qty === 1), 'W7-1: the name back — the extraction is billed, the warning is gone', [AW(id4), L7(id4)]);
      /* the row renamed after its code was seen once: a new work takes that row (kv wkcsvc) with a warning */
      h.sql(`update fin_svc set name='EXT W7 تازه' where id='${E.id}'`);
      const id5 = await mk('آزمایشی خدمت با نام تازه'); await h.must('surgery', 'surgSave', surgQ(id5)); setX(id5, ['UR8'], nA); await trig(id5);
      ok(L7(id5).some(l => l.svc === E.id && l.qty === 1 && l.amt === P) && AW(id5).some(t => /با تعرفه و سهم همان ردیف/.test(t)), 'W7-1: a new work of a renamed service is billed with that row (the last row its code had) and a lasting warning', [L7(id5), AW(id5)]);
    } finally { h.sql(`update fin_svc set active=1 where id in ('${KO.id}','${IT.id}','${E.id}')`); h.sql(`update fin_svc set name='نسج سخت 1' where id='${E.id}'`); h.sql(`delete from fin_fee where svc='svw7ext'`); h.sql(`delete from fin_svc where id='svw7ext'`);
      if (kv0) h.sql(`insert or replace into kv (k,v,t) values ('wkcsvc','${String(kv0).replace(/'/g, "''")}',0)`); }
  });
  /* W7-2 (Q1, fa1-d): a unit added to a work still on the automatic invoice — the recorded unit keeps its amount and share, only the added one is priced
     with today's tariff and share; a W6-kept payee too */
  await blk(async () => {
    const [dA] = docs(), E = svc('نسج سخت 1'), P = Number(E.price), XA = id => autoOf(id).flatMap(v => v.lines).filter(l => l.svc === E.id).map(l => ({ wk: l.wk, qty: l.qty, amt: l.amt, fee: l.fee, payee: l.payee }));
    h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E.id}','${dA.id}',500000)`);
    const id = await mk('آزمایشی افزایش واحد'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8'], dA.name); await trig(id); const x0 = XA(id);
    try {
      h.sql(`update fin_svc set price=${P * 2} where id='${E.id}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E.id}','${dA.id}',900000)`); await trig(id);
      ok(JSON.stringify(XA(id)) === JSON.stringify(x0) && x0[0].amt === P && x0[0].fee === 500000, 'W7-2: tariff and share doubled — the recorded EXT × 1 unchanged (control)', [x0, XA(id)]);
      setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const x1 = XA(id);
      ok(x1.length === 1 && x1[0].wk === x0[0].wk && x1[0].qty === 2 && x1[0].amt === P + 2 * P && x1[0].fee === 500000 + 900000 && (await once(id)).ok,
        'W7-2: a forgotten tooth added — qty 2, the recorded unit keeps its amount and share, only the added unit at today\'s tariff and share (' + (3 * P) + ' / 1,400,000)', [x0, x1]);
      h.sql(`update fin_payee set active=0 where id='${dA.id}'`); setX(id, ['UR8', 'UL8', 'LR8'], dA.name); await trig(id); const x2 = XA(id);
      ok(x2.length === 1 && x2[0].qty === 3 && x2[0].payee === dA.id && x2[0].amt === 5 * P && x2[0].fee === 1400000 + 900000 && (AW => AW.some(t => /بدون تغییر ماند/.test(t)))((autoOf(id)[0] || {}).wkw || []),
        'W7-2: A deactivated (payee kept, W6) and a third tooth added — the two recorded units keep amount and share, only the third is priced new', x2);
    } finally { h.sql(`update fin_svc set price=${P} where id='${E.id}'`); h.sql(`update fin_payee set active=1 where id='${dA.id}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E.id}','${dA.id}',500000)`); }
  });
  /* W7-3 (Q4): surgeon X; a person's form takes the EXT (auto m1a holds X's implant line); the surgeon corrected to B; B deactivated — the implant keeps
     B and B's recorded share (never moved to X through the older record), with the W6 warning */
  await blk(async () => {
    const id = await mk('آزمایشی جراح اصلاح‌شده هفتم'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8'], docs()[0].name); await trig(id);
    const ext = (await sug(id)).find(l => l.name === 'نسج سخت 1'), imp0 = autoOf(id).flatMap(v => v.lines).find(l => /^t:/.test(l.wk || ''));
    const f = await accSave({ id: '', day: h.today(), plan: id, lines: lnQ([ext]).map(l => Object.assign(l, { price: '' })), note: 'فرم' });
    ok(f.ok && autoOf(id)[0] && autoOf(id)[0].m1a, 'W7-3 setup: a form holds the EXT; the automatic invoice keeps its record (m1a)', f);
    const X = imp0.payee, B = docs().find(d => d.id !== X), fb0 = h.sql(`select amount from fin_fee where svc='${imp0.svc}' and payee='${B.id}'`)[0]; h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${imp0.svc}','${B.id}',1234000)`);
    try {
      const g = sesOf(id), z = g.sessions[g.sessions.length - 1]; z.by = B.name; putSurg(id, g); await trig(id); const i1 = autoOf(id).flatMap(v => v.lines).find(l => l.wk === imp0.wk);
      h.sql(`update fin_payee set active=0 where id='${B.id}'`); await trig(id); const i2 = autoOf(id).flatMap(v => v.lines).find(l => l.wk === imp0.wk), w = (autoOf(id)[0] || {}).wkw || [];
      ok(i1 && i1.payee === B.id && i1.fee === 1234000 && i2 && i2.payee === B.id && i2.fee === 1234000 && i2.amt === i1.amt && w.some(t => /بدون تغییر ماند/.test(t) && t.includes(B.name)) && (await once(id)).ok,
        'W7-3: B deactivated — the implant keeps B, B\'s amount and share (not moved to X by the older record) and the lasting warning names B', [i1 && [i1.payee, i1.fee], i2 && [i2.payee, i2.fee], X, B.id, w]);
    } finally { h.sql(`update fin_payee set active=1 where id='${B.id}'`); h.sql(fb0 ? `update fin_fee set amount=${Number(fb0.amount) || 0} where svc='${imp0.svc}' and payee='${B.id}'` : `delete from fin_fee where svc='${imp0.svc}' and payee='${B.id}'`); }
  });

  /* ===== W8 (verifier round 8): the per-unit frozen price ledger (wk_unit) — every unit of a work keeps the amount and share it was first billed with
     through a grow, a shrink (LIFO: the last units go first, nothing averaged), a return to the automatic invoice (a form line removed or its linked
     quantity lowered) and a void restore, after tariff / share changes; a work never recorded on an ACTIVE service row is never billed automatically
     (production parity) but stays visible with a lasting warning; its recorded units keep their service and amount ===== */
  {
    const E = svc('نسج سخت 1'), P = Number(E.price), G2 = svc('GBR 2'), [dA] = docs();
    { const X0 = svc('EXT IMPLANT'); h.sql(`delete from fin_fee where svc='${E.id}'`); h.sql(`insert into fin_fee (svc,payee,amount) select '${E.id}', payee, amount from fin_fee where svc='${X0.id}'`); } /* td2: the extraction row keeps the shares these checks were written with */
    const XA = id => autoOf(id).flatMap(v => v.lines).filter(l => l.svc === E.id).map(l => ({ wk: l.wk, qty: l.qty, price: l.price, amt: l.amt, fee: l.fee, payee: l.payee }));
    const AW = id => (autoOf(id)[0] || {}).wkw || [];
    const TT = (k, f) => { h.sql(`update fin_svc set price=${P * k} where id='${E.id}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E.id}','${dA.id}',${f})`); };
    const T0 = () => { TT(1, 500000); h.sql(`update fin_svc set active=1 where id='${E.id}'`); };
    const U8 = (id, wk) => h.sql(`select n, amt, fee, svc from wk_unit where plan='${id}' and wk='${wk}' order by n`);
    /* W8-1 (verifier t-rel / t-adv8): EXT × 2 on the automatic invoice; a form takes 1 unit; tariff and share change; the unit comes back (the form
       saved without it «back to the automatic invoice», or the form voided) — the two units are billed exactly as recorded */
    await blk(async () => { T0();
      try { for (const mode of ['edit', 'void']) {
        const id = await mk('آزمایشی دفتر واحد ' + mode); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const x0 = XA(id);
        const ext = (await sug(id)).find(l => l.svc === E.id);
        const f = await accSave({ id: '', day: h.today(), plan: id, lines: [Object.assign(lnQ([ext])[0], { qty: 1, price: '' }), { svc: G2.id, payee: docP(), qty: 1, price: '', init: docP(), fee0: 0, why: 'خدمت اضافه' }], note: 'فرم' }); const x1 = XA(id);
        TT(2, 900000); await trig(id); const x1b = XA(id), F = live(id).find(v => v.id === f.id);
        const g = mode === 'edit' ? await accSave({ id: F.id, day: F.day, plan: id, lines: lnQ(F.lines).filter(l => l.svc !== E.id), note: 'برگشت به خودکار' }) : await h.call('accountant', 'finInvVoid', { iid: F.id, note: 'آزمون', by: 'حسابدار تست' });
        const x2 = XA(id);
        ok(f.ok && g.ok && x0.length === 1 && x0[0].qty === 2 && x0[0].amt === 2 * P && x0[0].fee === 1000000 && x1.length === 1 && x1[0].qty === 1 && x1[0].amt === P && x1[0].fee === 500000 && JSON.stringify(x1b) === JSON.stringify(x1)
          && x2.length === 1 && x2[0].qty === 2 && x2[0].amt === 2 * P && x2[0].price === P && x2[0].fee === 1000000 && x2[0].wk === x0[0].wk && (await once(id)).ok,
          'W8-1 ' + mode + ': the unit back on the automatic invoice after a tariff and share change — EXT × 2 at the recorded ' + 2 * P + ' / 1,000,000 (not today\'s tariff), billed once', { x0, x1, x1b, x2, f, g });
        T0(); } } finally { T0(); }
    });
    /* W8-2 (verifier t-adv8 defect 1) + grow / shrink / grow across two tariff changes: each unit keeps its own recorded amount and share, the last
       unit added goes first, nothing is averaged */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی رشد و کاهش'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8'], dA.name); await trig(id); const x0 = XA(id), wk = x0[0] && x0[0].wk;
        TT(2, 900000); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const x1 = XA(id);
        setX(id, ['UR8'], dA.name); await trig(id); const x2 = XA(id);
        ok(x0.length === 1 && x0[0].amt === P && x0[0].fee === 500000 && x1[0].qty === 2 && x1[0].amt === 3 * P && x1[0].fee === 1400000 && JSON.stringify(x2) === JSON.stringify(x0) && !AW(id).length,
          'W8-2: grow (old unit + today\'s) then shrink — the unit left is billed exactly as recorded (' + P + ' / 500,000), never an average', { x0, x1, x2, w: AW(id) });
        const u2 = U8(id, wk); ok(u2.length === 1 && u2[0].amt === P && u2[0].fee === 500000, 'W8-2: the ledger keeps one unit (the last one added was removed)', u2);
        TT(3, 1200000); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const x3 = XA(id);
        ok(x3[0].qty === 2 && x3[0].amt === P + 2 * P && x3[0].fee === 500000 + 900000 && x3[0].price === Math.round(3 * P / 2), 'W8-2 (owner decision 2026-12-14): grow again after a second tariff change — the removed unit comes back at its recorded ' + 2 * P + ' / 900,000, never today\'s', x3);
        setX(id, ['UR8', 'UL8', 'LR8'], dA.name); await trig(id); const x4 = XA(id);
        TT(2, 900000); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const x5 = XA(id), u5 = U8(id, wk);
        ok(x4[0].qty === 3 && x4[0].amt === 6 * P && x4[0].fee === 500000 + 900000 + 1200000 && x5[0].qty === 2 && x5[0].amt === 3 * P && x5[0].fee === 1400000 && u5.map(u => u.amt).join() === [P, 2 * P].join() && (await once(id)).ok,
          'W8-2: × 3 then back to × 2 under yet another tariff — units 1 and 2 keep ' + P + ' and ' + 2 * P + ' (shares 500,000 / 900,000)', { x4, x5, u5 });
      } finally { T0(); }
    });
    /* W8-3: a linked quantity lowered / raised after a tariff change — the forms hold a work's first units, the automatic invoice gets the rest at their
       recorded amounts */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی کاهش پیوند'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const x0 = XA(id);
        const ext = (await sug(id)).find(l => l.svc === E.id), f = await accSave({ id: '', day: h.today(), plan: id, lines: [Object.assign(lnQ([ext])[0], { qty: 2, price: '' })], note: 'هر دو' }); const xa = XA(id);
        TT(2, 900000); const F = live(id).find(v => v.id === f.id), fl = lnQ(F.lines)[0];
        const g1 = await accSave({ id: F.id, day: F.day, plan: id, lines: [Object.assign({}, fl, { qty: 1 })], note: 'یکی' }); const x1 = XA(id);
        const g2 = await accSave({ id: F.id, day: F.day, plan: id, lines: [{ svc: G2.id, payee: docP(), qty: 1, price: '', init: docP(), fee0: 0, why: 'خدمت اضافه' }], note: 'هیچ' }); const x2 = XA(id);
        const g3 = await accSave({ id: F.id, day: F.day, plan: id, lines: [Object.assign({}, fl, { qty: 2 })], note: 'دوباره هر دو' }); const x3 = XA(id);
        ok(f.ok && g1.ok && g2.ok && g3.ok && x0[0].qty === 2 && !xa.length && x1.length === 1 && x1[0].qty === 1 && x1[0].amt === P && x1[0].fee === 500000 && x2.length === 1 && x2[0].qty === 2 && x2[0].amt === 2 * P && x2[0].fee === 1000000 && !x3.length && (await once(id)).ok,
          'W8-3: the linked EXT lowered 2 → 1 → 0 → 2 after a tariff change — the units on the automatic invoice keep the recorded ' + P + ' / 500,000 each; billed once', { x0, xa, x1, x2, x3 });
      } finally { T0(); }
    });
    /* W8-4: a person's form that replaced the automatic invoice in place is voided after every tariff and share changed — the restored automatic
       invoice bills every work exactly as recorded */
    await blk(async () => { T0();
      const id = await mk('آزمایشی ابطال پس از تعرفه'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const a = autoOf(id)[0], L0 = a.lines.map(l => [l.wk, l.svc, l.payee, l.qty, l.price, l.amt, l.fee].join('|')).sort();
      const e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), note: 'جای خودکار' });
      h.sql(`update fin_svc set price=price+7000000 where price>0`); h.sql(`update fin_fee set amount=amount+1000000 where amount>0`);
      try { const vd = await h.call('accountant', 'finInvVoid', { iid: a.id, note: 'آزمون', by: 'حسابدار تست' }), R = autoOf(id), L1 = R.flatMap(v => v.lines).map(l => [l.wk, l.svc, l.payee, l.qty, l.price, l.amt, l.fee].join('|')).sort();
        ok(e.ok && vd.ok && R.length === 1 && JSON.stringify(L1) === JSON.stringify(L0) && (await once(id)).ok, 'W8-4: void restore after every tariff and share rose — every line back at its recorded price, amount and share', { L0, L1, vd });
      } finally { h.sql(`update fin_svc set price=price-7000000 where price>7000000`); h.sql(`update fin_fee set amount=amount-1000000 where amount>1000000`); T0(); }
    });
    /* W8-5 (verifier W7 wkSvcFix): a work recorded while its service row is INACTIVE is never billed automatically (production: only active rows) —
       it is named in finSuggest's wkMiss and the automatic invoice's lasting warning; an implant whose brand row is inactive is billed on the active
       Korean row (production's fallback) with a warning; the row active again — billed at today's tariff */
    await blk(async () => { T0(); const S2 = svc('سدیشن 2'), SW = svc('هزینه جراحی سویسی'), KO = svc('هزینه جراحی کره ای');
      try { h.sql(`update fin_svc set active=0 where id='${E.id}'`); if (S2) h.sql(`update fin_svc set active=0 where id='${S2.id}'`); if (SW) h.sql(`update fin_svc set active=0 where id='${SW.id}'`);
        const id = await mk('آزمایشی خدمت غیرفعال'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8'], dA.name);
        { const g = sesOf(id), z = g.sessions[g.sessions.length - 1], k = Object.keys(z.imp)[0]; z.imp[k].g = 'sw'; if (S2) z.sa2 = dA.name; putSurg(id, g); } await trig(id);
        const s = await h.call('accountant', 'finSuggest', { id, day: h.today() }), A = autoOf(id), AL = A.flatMap(v => v.lines), w = AW(id), imp = AL.filter(l => /^t:/.test(l.wk || ''));
        ok((s.wkMiss || []).some(m => /نسج سخت 1/.test(m.wkn) && m.qty === 1) && (!S2 || (s.wkMiss || []).some(m => /سدیشن 2/.test(m.wkn))) && !AL.some(l => l.svc === E.id || (S2 && l.svc === S2.id) || (SW && l.svc === SW.id))
          && w.some(t => /نسج سخت 1/.test(t) && /پیدا نشد/.test(t)) && imp.length >= 1 && imp.some(l => l.svc === KO.id) && w.some(t => /سویسی|کره/.test(t)) && !(s.lines || []).some(l => !l.svc),
          'W8-5: EXT / sedation 2 recorded while their rows are inactive — not billed, named in wkMiss and the lasting warning; the Swiss implant (inactive row) billed on the active Korean row with a warning', { miss: s.wkMiss, w, AL: AL.map(l => [l.name, l.qty, l.amt]) });
        TT(2, 900000); h.sql(`update fin_svc set active=1 where id='${E.id}'`); await trig(id); const x = XA(id);
        ok(x.length === 1 && x[0].qty === 1 && x[0].amt === 2 * P && x[0].fee === 900000 && !AW(id).some(t => /نسج سخت 1/.test(t)), 'W8-5: the EXT row active again — billed at today\'s tariff and share (nothing was recorded), the warning gone', { x, w: AW(id) });
      } finally { T0(); if (S2) h.sql(`update fin_svc set active=1 where id='${S2.id}'`); if (SW) h.sql(`update fin_svc set active=1 where id='${SW.id}'`); }
    });
    /* W8-6: units recorded, then the row deactivated — the recorded unit keeps its service and amount; a unit added while the row is inactive is never
       billed (warned); the row active again after a tariff change — the recorded unit at its recorded price, the added one at today's */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی غیرفعال پس از ثبت'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8'], dA.name); await trig(id); const x0 = XA(id);
        h.sql(`update fin_svc set active=0 where id='${E.id}'`); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const x1 = XA(id), w1 = AW(id);
        const s1 = await h.call('accountant', 'finSuggest', { id, day: h.today() }), vq = (s1.lines || []).find(l => l.svc === E.id);
        ok(JSON.stringify(x1) === JSON.stringify(x0) && x0[0].amt === P && w1.some(t => /نسج سخت 1/.test(t) && /هرگز ثبت نشده بود/.test(t) && /× ۱|EXT|نسج سخت 1/.test(t)) && w1.some(t => /بدون تغییر ماند/.test(t)) && vq && vq.qty === 2,
          'W8-6: the row deactivated and a tooth added — the recorded unit billed as recorded on its (inactive) service, the added unit not billed but in a lasting warning; the work still has 2 units for the forms', { x0, x1, w1 });
        TT(2, 900000); h.sql(`update fin_svc set active=1 where id='${E.id}'`); await trig(id); const x2 = XA(id);
        ok(x2.length === 1 && x2[0].qty === 2 && x2[0].amt === P + 2 * P && x2[0].fee === 500000 + 900000 && !AW(id).some(t => /هرگز ثبت نشده بود/.test(t)) && (await once(id)).ok,
          'W8-6: the row active again after a tariff change — the recorded unit at ' + P + ' / 500,000, the added unit at today\'s ' + 2 * P + ' / 900,000', { x2, w: AW(id) });
      } finally { T0(); }
    });
    /* ===== W9 (verifier round 9) ===== */
    /* W9-1 (verifier t-rep R1 / t-repl / t-adv9 T2): the service row is REPLACED (the old row deactivated, a new ACTIVE row of the same name added) and
       a tooth is added — the recorded unit keeps the old row, amount and share; the added unit is billed on the active row of the name at today's tariff
       and share (its own line), never left off the invoice with a false «never recorded» warning; a shrink removes the added unit; then the new row is
       deactivated and the old one active again (another tariff): the recorded units keep their own rows and amounts, a third tooth goes on the active row */
    const NID = 'svW9x' + uuid().slice(0, 6);
    const EX = id => autoOf(id).flatMap(v => v.lines).filter(l => l.svc === E.id || l.svc === NID).map(l => ({ svc: l.svc === E.id ? 'E' : 'N', qty: l.qty, amt: l.amt, fee: l.fee })).sort((a, b) => a.svc < b.svc ? -1 : 1);
    const XALL = id => live(id).flatMap(v => v.lines.filter(l => l.svc === E.id).map(l => ({ by: v.by, qty: l.qty, amt: l.amt, fee: l.fee })));
    const S9 = (id, wk) => U8(id, wk).map(u => [u.n, u.svc === E.id ? 'E' : u.svc === NID ? 'N' : u.svc, u.amt, u.fee].join(':')).join(' ');
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی ردیف جایگزین'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8'], dA.name); await trig(id); const x0 = XA(id), wk = x0[0] && x0[0].wk;
        const row = h.sql(`select * from fin_svc where id='${E.id}'`)[0], cols = Object.keys(row);
        h.sql(`insert into fin_svc (${cols.join(',')}) values (${cols.map(c => c === 'id' ? `'${NID}'` : c === 'price' ? 2 * P : c === 'active' ? 1 : row[c] === null ? 'null' : typeof row[c] === 'number' ? row[c] : `'${String(row[c]).replace(/'/g, "''")}'`).join(',')})`);
        h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${NID}','${dA.id}',900000)`); h.sql(`update fin_svc set active=0 where id='${E.id}'`);
        setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const x1 = EX(id), s1 = await h.call('accountant', 'finSuggest', { id, day: h.today() }), w1 = AW(id);
        ok(x0.length === 1 && x0[0].amt === P && JSON.stringify(x1) === JSON.stringify([{ svc: 'E', qty: 1, amt: P, fee: 500000 }, { svc: 'N', qty: 1, amt: 2 * P, fee: 900000 }]) && !(s1.wkMiss || []).length
          && !w1.some(t => /هرگز ثبت نشده بود/.test(t)) && w1.some(t => /بدون تغییر ماند/.test(t)) && S9(id, wk) === `1:E:${P}:500000 2:N:${2 * P}:900000` && (await once(id)).ok,
          'W9-1: replaced row + a tooth added — unit 1 stays on the old row at ' + P + ' / 500,000, unit 2 on the active replacement row at ' + 2 * P + ' / 900,000; no false «never recorded» warning; billed once', { x0, x1, miss: s1.wkMiss, w1, u: S9(id, wk) });
        setX(id, ['UR8'], dA.name); await trig(id); const x2 = EX(id);
        ok(JSON.stringify(x2) === JSON.stringify([{ svc: 'E', qty: 1, amt: P, fee: 500000 }]) && S9(id, wk) === `1:E:${P}:500000`, 'W9-1: shrink — the added unit (on the replacement row) goes, the recorded unit stays as recorded', { x2, u: S9(id, wk) });
        setX(id, ['UR8', 'UL8'], dA.name); await trig(id); h.sql(`update fin_svc set active=0 where id='${NID}'`); TT(3, 1200000); h.sql(`update fin_svc set active=1 where id='${E.id}'`);
        await trig(id); const x3 = EX(id); setX(id, ['UR8', 'UL8', 'LR8'], dA.name); await trig(id); const x4 = EX(id);
        ok(JSON.stringify(x3) === JSON.stringify([{ svc: 'E', qty: 1, amt: P, fee: 500000 }, { svc: 'N', qty: 1, amt: 2 * P, fee: 900000 }])
          && JSON.stringify(x4) === JSON.stringify([{ svc: 'E', qty: 2, amt: P + 3 * P, fee: 500000 + 1200000 }, { svc: 'N', qty: 1, amt: 2 * P, fee: 900000 }]) && (await once(id)).ok,
          'W9-1: the replacement row deactivated, the old row active again at another tariff — each recorded unit keeps its own row and amount; a third tooth on the active row at today\'s ' + 3 * P + ' / 1,200,000', { x3, x4, u: S9(id, wk) });
      } finally { h.sql(`delete from fin_svc where id='${NID}'`); h.sql(`delete from fin_fee where svc='${NID}'`); T0(); }
    });
    /* W9-2 (verifier t-rep R2 / t-adv9 T3; one rule): a work that left the day loses its recorded units like a shrink does (LIFO down to none) — EXT × 2
       recorded, the tariff and share changed, both teeth taken out and selected again: both are new units at today's tariff and share, the same as a
       tooth added back after a shrink to 1 (W8-2); the ledger keeps only a marker row (n = 0) */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی صفر و برگشت'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const x0 = XA(id), wk = x0[0] && x0[0].wk;
        TT(2, 900000); setX(id, [], dA.name); await trig(id); const x1 = XA(id), u1 = U8(id, wk); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const x2 = XA(id), u2 = U8(id, wk);
        ok(x0.length === 1 && x0[0].amt === 2 * P && !x1.length && u1.length === 1 && u1[0].n === 0 && !u1[0].svc && x2.length === 1 && x2[0].qty === 2 && x2[0].amt === 2 * P && x2[0].fee === 1000000
          && u2.filter(u => u.n >= 1).map(u => u.amt).join() === [P, P].join() && !h.sql(`select count(*) c from wk_rec where plan='${id}' and (k like '%|UR8' or k like '%|UL8')`)[0].c /* the fixture's LL7, taken out for good, keeps its record */ && (await once(id)).ok,
          'W9-2 (owner decision 2026-12-14): EXT × 2 → 0 → 2 after a tariff change — both units back at their recorded ' + P + ' / 500,000 (like 2 → 1 → 2); the kept records used once', { x0, x1, u1, x2, u2 });
      } finally { T0(); }
    });
    /* W9-3 (verifier t-adv9 T7, production parity): EXT × 2 recorded, all teeth taken out, the EXT row deactivated, EXT selected again — not billed
       automatically (no stale record steers it to the inactive row), named in wkMiss and the lasting warning; the row active again: today's tariff */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی صفر غیرفعال'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const x0 = XA(id);
        setX(id, [], dA.name); await trig(id); h.sql(`update fin_svc set active=0 where id='${E.id}'`); setX(id, ['UR8', 'UL8'], dA.name); await trig(id);
        const x1 = live(id).flatMap(v => v.lines).filter(l => /نسج سخت 1/.test(l.name)), s1 = await h.call('accountant', 'finSuggest', { id, day: h.today() }), w1 = AW(id);
        ok(x0.length === 1 && x0[0].qty === 2 && !x1.length && (s1.wkMiss || []).some(m => /نسج سخت 1/.test(m.wkn) && m.qty === 2) && w1.some(t => /نسج سخت 1/.test(t) && /هرگز ثبت نشده بود/.test(t)),
          'W9-3: EXT taken out, its row deactivated, selected again — not billed on the inactive row, listed in wkMiss and warned', { x0, x1, miss: s1.wkMiss, w1 });
        TT(2, 900000); h.sql(`update fin_svc set active=1 where id='${E.id}'`); await trig(id); const x2 = XA(id);
        ok(x2.length === 1 && x2[0].qty === 2 && x2[0].amt === 2 * P && x2[0].fee === 1000000 && !AW(id).some(t => /هرگز ثبت نشده بود/.test(t)) && (await once(id)).ok, 'W9-3 (owner decision 2026-12-14: «مبلغ ثبت‌شده‌ی قبلی») : the row active again — both teeth back at their recorded ' + P + ' / 500,000, the warning gone', { x2, w: AW(id) });
      } finally { T0(); }
    });
    /* W9-4 (verifier t-adv9 T1): after a tariff and share change a NEW person's form takes a recorded unit the way the page builds it (no price, no
       amount) — it keeps the unit's recorded amount and share (the work stays 2 × P / 1,000,000 in total); finSuggest gives the recorded units (wku);
       the form saved again from the list (its amount sent, no share) keeps the recorded share; a second form takes the other unit the same way; a typed
       price stays the person's own */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی فرم تازه پس از تعرفه'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const x0 = XA(id);
        TT(2, 900000); await trig(id); const ext = (await sug(id)).find(l => l.svc === E.id), sw = await h.call('staff', 'finSuggest', { id, day: h.today() }), ews = (sw.lines || []).find(l => l.svc === E.id);
        const mkL = (q, extra) => Object.assign({ svc: ext.svc, payee: ext.payee, init: ext.init, fee0: ext.fee0, price: ext.price, amtFix: ext.amtFix, qty: q, why: ext.why, wk: ext.wk }, extra || {});
        const f = await accSave({ id: '', day: h.today(), plan: id, lines: [mkL(1)], note: 'فرم' }), F = live(id).find(v => v.id === f.id), all1 = XALL(id);
        ok(f.ok && x0[0].amt === 2 * P && ext && Array.isArray(ext.wku) && ext.wku.map(u => u.a + '/' + u.f).join() === [P + '/500000', P + '/500000'].join() && ews && ews.wku && ews.wku.every(u => u.f === undefined)
          && F.lines[0].amt === P && F.lines[0].fee === 500000 && all1.reduce((a, l) => a + l.amt, 0) === 2 * P && all1.reduce((a, l) => a + l.fee, 0) === 1000000 && (await once(id)).ok,
          'W9-4: a new form takes 1 recorded EXT unit after the tariff doubled — ' + P + ' / 500,000 on the form, the work still ' + 2 * P + ' / 1,000,000 in total (finSuggest wku; no share for reception)', { x0, wku: ext && ext.wku, F: F && F.lines, all1 });
        const g = await accSave({ id: F.id, day: F.day, plan: id, lines: F.lines.map(l => ({ svc: l.svc, payee: l.payee, qty: l.qty, price: l.price, amtFix: l.amt, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk })), note: 'دوباره از فهرست' }), G = live(id).find(v => v.id === F.id);
        const f2 = await accSave({ id: '', day: h.today(), plan: id, lines: [mkL(1)], note: 'فرم دوم' }), F2 = live(id).find(v => v.id === f2.id), all2 = XALL(id);
        ok(g.ok && G.lines[0].amt === P && G.lines[0].fee === 500000 && f2.ok && F2.lines[0].amt === P && F2.lines[0].fee === 500000 && !XA(id).length && all2.reduce((a, l) => a + l.amt, 0) === 2 * P && all2.reduce((a, l) => a + l.fee, 0) === 1000000 && (await once(id)).ok,
          'W9-4: the form saved again from the list keeps ' + P + ' / 500,000 (no share from today\'s table); a second form takes unit 2 at its recorded ' + P + ' / 500,000; nothing left on the automatic invoice', { G: G.lines, F2: F2 && F2.lines, all2 });
        const t = await accSave({ id: F2.id, day: F2.day, plan: id, lines: [mkL(1, { price: 3 * P })], note: 'قیمت تایپی' }), T = live(id).find(v => v.id === F2.id);
        ok(t.ok && T.lines[0].amt === 3 * P && T.lines[0].fee === 500000, 'W9-4: a typed price stays the person\'s own (' + 3 * P + '), the unit\'s recorded share kept', T.lines);
      } finally { T0(); }
    });
    /* ===== W10 (verifier round 10): the unit ledger records WHO bills each unit (wk_unit.h) — no position shifts. Set-up used below: EXT × 1 recorded on
       the automatic invoice at P / 500,000; tariff and share doubled (2P / 900,000); a tooth added (unit 2 recorded at 2P / 900,000) ===== */
    const W10 = async name => { T0(); const id = await mk(name); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8'], dA.name); await trig(id);
      TT(2, 900000); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); return id; };
    const ext1 = async id => (await sug(id)).find(l => l.svc === E.id);
    const nL = (x, q, extra) => Object.assign({ svc: x.svc, payee: x.payee, init: x.init, fee0: x.fee0, price: x.price, amtFix: x.amtFix, qty: q, why: x.why, wk: x.wk }, extra || {});
    const tot = id => XALL(id).reduce((a, l) => [a[0] + l.amt, a[1] + l.fee], [0, 0]).join('/'), T3 = 3 * P + '/1400000';
    const reL = (F, q) => F.lines.map(l => ({ svc: l.svc, payee: l.payee, qty: l.svc === E.id ? q : l.qty, price: l.price, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk })); /* the list's edit form after a quantity change: the stored price, no amount */
    /* W10-1 (verifier rv10b V1 / V2, q3, t-adv10 A): form A takes unit 1 (P), form B unit 2 (2P); then the EARLIER form gives its unit back — voided
       (V1) or saved without its EXT line «back to the automatic invoice» (V2). Unit 1 returns to the automatic invoice at ITS recorded P / 500,000 and
       B keeps 2P / 900,000 — the work stays 3P / 1,400,000 (W9 billed it 4P / 1,800,000); B saved again from the list keeps its own share 900,000 */
    await blk(async () => { T0();
      try { for (const mode of ['void', 'edit']) {
        const id = await W10('آزمایشی فرم اول برمی‌گرداند ' + mode), t0 = tot(id), e = await ext1(id);
        const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'فرم الف' }), fb = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await ext1(id), 1)], note: 'فرم ب' });
        const FA = live(id).find(v => v.id === fa.id), FB = live(id).find(v => v.id === fb.id), t1 = tot(id);
        const r = mode === 'void' ? await h.call('accountant', 'finInvVoid', { iid: fa.id, note: 'آزمون', by: 'حسابدار تست' })
          : await accSave({ id: FA.id, day: FA.day, plan: id, lines: lnQ(FA.lines.filter(l => l.svc !== E.id)).concat([{ svc: svc('GBR 2').id, payee: docP(), qty: 1, why: '' }]), note: 'برگشت' });
        const t2 = tot(id), xa = XA(id), u = U8(id, e.wk), B1 = live(id).find(v => v.id === fb.id);
        const g = await accSave({ id: B1.id, day: B1.day, plan: id, lines: B1.lines.map(l => ({ svc: l.svc, payee: l.payee, qty: l.qty, price: l.price, amtFix: l.amt, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk })), note: 'دوباره از فهرست' });
        const B2 = live(id).find(v => v.id === fb.id), t3 = tot(id);
        ok(t0 === T3 && FA.lines[0].amt === P && FB.lines[0].amt === 2 * P && FB.lines[0].fee === 900000 && t1 === T3 && r.ok && t2 === T3 && xa.length === 1 && xa[0].amt === P && xa[0].fee === 500000
          && u.map(x => x.n + ':' + x.amt).join() === '1:' + P + ',2:' + 2 * P && g.ok && B2.lines[0].amt === 2 * P && B2.lines[0].fee === 900000 && t3 === T3 && (await once(id)).ok,
          'W10-1 ' + mode + ': the earlier form gives unit 1 back — the automatic invoice bills it at its recorded ' + P + ' / 500,000, the later form keeps ' + 2 * P + ' / 900,000 (also re-saved from the list); the work stays ' + T3, { t0, t1, r, t2, xa, u, B2: B2.lines, t3 });
        T0(); }
      } finally { T0(); }
    });
    /* W10-2 (verifier q1 Q1 / Q2, t-adv10 B): a quantity changed from the list's edit form / the Excel form (the stored unit price sent back, no amount)
       takes each unit's recorded amount — never the stored or averaged unit price × the new quantity; raised and lowered again the work stays 3P / 1,400,000 */
    await blk(async () => { T0();
      try { { const id = await W10('آزمایشی تعداد از فهرست ۱'), e = await ext1(id);
          const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'فرم' }), F = live(id).find(v => v.id === fa.id);
          const r1 = await accSave({ id: F.id, day: F.day, plan: id, lines: reL(F, 2), note: 'تعداد ۲' }), F2 = live(id).find(v => v.id === fa.id), t1 = tot(id), x1 = XA(id);
          const r2 = await accSave({ id: F2.id, day: F2.day, plan: id, lines: reL(F2, 1), note: 'تعداد ۱' }), F3 = live(id).find(v => v.id === fa.id), t2 = tot(id), x2 = XA(id);
          ok(r1.ok && F2.lines[0].amt === 3 * P && F2.lines[0].fee === 1400000 && t1 === T3 && !x1.length && r2.ok && F3.lines[0].amt === P && F3.lines[0].fee === 500000 && t2 === T3 && x2.length === 1 && x2[0].amt === 2 * P && x2[0].fee === 900000 && (await once(id)).ok,
            'W10-2 Q1: a form holding unit 1 raised 1 → 2 from the list bills ' + P + ' + ' + 2 * P + ' / 1,400,000 (not 2 × the stored ' + P + '); lowered 2 → 1 it gives unit 2 back to the automatic invoice at ' + 2 * P + ' / 900,000', { F2: F2.lines, t1, F3: F3.lines, t2, x2 }); }
        { const id = await W10('آزمایشی تعداد از فهرست ۲'), e = await ext1(id);
          const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 2)], note: 'فرم' }), F = live(id).find(v => v.id === fa.id);
          const r1 = await accSave({ id: F.id, day: F.day, plan: id, lines: reL(F, 1), note: 'تعداد ۱' }), F2 = live(id).find(v => v.id === fa.id), t1 = tot(id), x1 = XA(id);
          ok(F.lines[0].amt === 3 * P && r1.ok && F2.lines[0].amt === P && F2.lines[0].fee === 500000 && t1 === T3 && x1.length === 1 && x1[0].amt === 2 * P && (await once(id)).ok,
            'W10-2 Q2: a form holding both units (stored unit price ' + 1.5 * P + ', an average) lowered to 1 from the list keeps unit 1 at ' + P + ' / 500,000 — never ' + 1.5 * P + ' with unit 2 billed again; the work stays ' + T3, { F: F.lines, F2: F2.lines, t1, x1 }); }
        /* a typed price on a changed quantity is still the person's own */
        { const id = await W10('آزمایشی تعداد و قیمت تایپی'), e = await ext1(id);
          const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'فرم' }), F = live(id).find(v => v.id === fa.id);
          const r1 = await accSave({ id: F.id, day: F.day, plan: id, lines: reL(F, 2).map(l => Object.assign(l, { price: 4 * P })), note: 'تعداد ۲ تایپی' }), F2 = live(id).find(v => v.id === fa.id);
          ok(r1.ok && F2.lines[0].amt === 8 * P && F2.lines[0].fee === 1400000, 'W10-2: a price typed with the new quantity stays the person\'s own (' + 8 * P + '), the units\' recorded shares kept', F2.lines); }
      } finally { T0(); }
    });
    /* W10-3 (verifier: reception's in-place edit of the automatic invoice): the automatic invoice holds unit 1 (P) and unit 2 (2P), stored unit price
       1.5P; reception lowers the EXT quantity to 1 in place — its form keeps unit 1 at P, unit 2 goes on a new automatic invoice at 2P; 3P in total */
    await blk(async () => { T0();
      try { const id = await W10('آزمایشی پذیرش در جا'), a = autoOf(id)[0], el = a.lines.find(l => l.svc === E.id);
        const r = await h.call('staff', 'finInvSave', { by: 'منشی', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(a.lines).map(l => l.svc === E.id ? Object.assign(l, { qty: 1 }) : l), pays: [], discC: a.discC || 0, discD: a.discD || 0, parts: 0, note: '' } });
        const R = live(id).find(v => v.id === a.id), rl = R && R.lines.find(l => l.svc === E.id), t1 = tot(id), x1 = XA(id);
        ok(el.amt === 3 * P && el.price === 1.5 * P && r.ok && R.by !== 'خودکار' && rl.amt === P && rl.fee === 500000 && t1 === T3 && x1.length === 1 && x1[0].amt === 2 * P && x1[0].fee === 900000 && (await once(id)).ok,
          'W10-3: reception lowers the EXT of the automatic invoice in place 2 → 1 — its form keeps unit 1 at ' + P + ' / 500,000 (not the stored ' + 1.5 * P + '), unit 2 on the new automatic invoice at ' + 2 * P + '; ' + T3, { el, rl, t1, x1 });
      } finally { T0(); }
    });
    /* W10-4: grow / shrink / grow with two forms across tariff changes — A holds unit 1 (P), B unit 2 (2P); a third tooth after the tariff tripled (unit 3,
       3P on the automatic invoice); A voided: units 1 and 3 on the automatic invoice (P + 3P), B keeps 2P; the third tooth taken out — the LAST unit
       (3) goes, unit 1 stays at P; again a third tooth at the tariff ×4: 4P; units never averaged, each recorded share kept */
    await blk(async () => { T0();
      try { const id = await W10('آزمایشی دو فرم و سه تعرفه'); let e = await ext1(id);
        const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'الف' }); e = await ext1(id); const fb = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'ب' });
        TT(3, 1200000); setX(id, ['UR8', 'UL8', 'LR8'], dA.name); await trig(id); const t1 = tot(id);
        await h.call('accountant', 'finInvVoid', { iid: fa.id, note: 'آزمون', by: 'حسابدار تست' }); const t2 = tot(id), x2 = XA(id);
        setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const t3 = tot(id), x3 = XA(id), u3 = U8(id, e.wk);
        TT(4, 1500000); setX(id, ['UR8', 'UL8', 'LR8'], dA.name); await trig(id); const t4 = tot(id), x4 = XA(id);
        ok(t1 === 6 * P + '/2600000' && t2 === t1 && x2.length === 1 && x2[0].qty === 2 && x2[0].amt === 4 * P && x2[0].fee === 1700000 && t3 === T3 && x3[0].amt === P && x3[0].fee === 500000 && u3.map(x => x.n + ':' + x.amt).join() === '1:' + P + ',2:' + 2 * P
          && t4 === 6 * P + '/2600000' && x4[0].amt === 4 * P && (await once(id)).ok,
          'W10-4 (owner decision 2026-12-14: «مبلغ ثبت‌شده‌ی قبلی») : two forms, three tariffs — the earlier form voided brings unit 1 back at ' + P + ' beside unit 3 at ' + 3 * P + '; a shrink removes unit 3 (LIFO); grown again unit 3 comes back at its recorded ' + 3 * P, { t1, t2, x2, t3, x3, u3, t4, x4 });
      } finally { T0(); }
    });
    /* W10-5: a free mark keeps its own unit — A holds unit 1 (P); the accountant marks unit 2 (2P) free on A; then takes the mark off: unit 2 comes back
       to the automatic invoice at its recorded 2P / 900,000 (never today's tariff after a further change) */
    await blk(async () => { T0();
      try { const id = await W10('آزمایشی رایگان و دفتر'), e = await ext1(id);
        const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'الف' }), F = live(id).find(v => v.id === fa.id);
        const r1 = await accSave({ id: F.id, day: F.day, plan: id, lines: lnQ(F.lines).map(l => Object.assign(l, { amtFix: F.lines[0].amt })), fr: [{ wk: e.wk, qty: 1 }], note: 'رایگان' }), x1 = XA(id), t1 = tot(id);
        TT(3, 1200000); await trig(id); const F2 = live(id).find(v => v.id === fa.id);
        const r2 = await accSave({ id: F2.id, day: F2.day, plan: id, lines: lnQ(F2.lines).map(l => Object.assign(l, { amtFix: F2.lines[0].amt })), fr: [], note: 'بدون رایگان' }), x2 = XA(id), t2 = tot(id);
        ok(r1.ok && !x1.length && t1 === P + '/500000' && r2.ok && x2.length === 1 && x2[0].amt === 2 * P && x2[0].fee === 900000 && t2 === T3 && (await once(id)).ok,
          'W10-5: a unit marked free and unmarked after the tariff tripled comes back at its recorded ' + 2 * P + ' / 900,000', { x1, t1, x2, t2 });
      } finally { T0(); }
    });
    /* ===== W11 (verifier round 11: X1 / L / L2 / LF): every linked LINE of a person's form owns its units (wk_unit.h = form id + «#» + the line's key
       wkl) — a line removed «back to the automatic invoice» or marked free gives back exactly ITS units; the line that stays keeps its own unit, amount
       and share. «list»: the list's / Excel form's re-save without the key (matched by the work and the stored amount, never by line order); «page»: the
       key echoed back as the page does. W10 kept a form's LOWEST units and handed them out in line order (20,000,000 for a 15,000,000 work) ===== */
    const reK = (F, keep) => F.lines.map(l => ({ svc: l.svc, payee: l.payee, qty: l.qty, price: l.price, amtFix: l.amt, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk, wkl: keep ? l.wkl : undefined }));
    const U10 = (id, wk) => h.sql(`select n, amt, fee, h from wk_unit where plan='${id}' and wk='${wk}' order by n`);
    const ix1 = F => F.lines.findIndex(l => l.svc === E.id), Fx = (id, fid) => live(id).find(v => v.id === fid), ln2 = F => F.lines.filter(l => l.svc === E.id).map(l => l.amt + '/' + l.fee).join();
    /* W11-1 X1 / L2: one line takes unit 1 (P); the tariff and share double and the work grows; the form re-saved with a second line for the new unit
       (2P / 900,000); then line 1 removed «back to the automatic invoice» — unit 1 goes back at P / 500,000, line 2 keeps 2P / 900,000 */
    await blk(async () => { T0();
      try { for (const mode of ['list', 'page']) { T0(); const id = await mk('آزمایشی دو ردیف یک کار ' + mode); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8'], dA.name); await trig(id); let e = await ext1(id);
        const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'یک ردیف' }); TT(2, 900000); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); e = await ext1(id);
        let F = Fx(id, fa.id); const r1 = await accSave({ id: F.id, day: F.day, plan: id, lines: reK(F, mode === 'page').concat([nL(e, 1)]), note: 'ردیف دوم' }); F = Fx(id, fa.id); const t1 = tot(id), f1 = ln2(F);
        const i = ix1(F), r2 = await accSave({ id: F.id, day: F.day, plan: id, lines: reK(F, mode === 'page').filter((l, j) => j !== i), note: 'ردیف اول به خودکار' }); const F2 = Fx(id, fa.id), t2 = tot(id), x2 = XA(id), u2 = U8(id, e.wk);
        ok(r1.ok && f1 === P + '/500000,' + 2 * P + '/900000' && t1 === T3 && r2.ok && ln2(F2) === 2 * P + '/900000' && x2.length === 1 && x2[0].amt === P && x2[0].fee === 500000 && t2 === T3 && (await once(id)).ok,
          'W11-1 ' + mode + ': line 1 (unit 1, ' + P + ' / 500,000) of two lines of one work back to the automatic invoice — it bills unit 1 at its recorded amount, line 2 keeps ' + 2 * P + ' / 900,000; the work stays ' + T3, { f1, t1, F2: ln2(F2), x2, t2, u2 }); }
      } finally { T0(); }
    });
    /* W11-2 L: a new form with both lines at once (unit 1 P, unit 2 2P); line 1 removed from the list — the same */
    await blk(async () => { T0();
      try { const id = await W10('آزمایشی دو ردیف از اول'), e = await ext1(id);
        const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1), nL(e, 1)], note: 'دو ردیف' }); const F = Fx(id, fa.id), t1 = tot(id), f1 = ln2(F), i = ix1(F);
        const r = await accSave({ id: F.id, day: F.day, plan: id, lines: reK(F).filter((l, j) => j !== i), note: 'ردیف اول به خودکار' }); const F2 = Fx(id, fa.id), t2 = tot(id), x2 = XA(id);
        ok(fa.ok && f1 === P + '/500000,' + 2 * P + '/900000' && t1 === T3 && r.ok && ln2(F2) === 2 * P + '/900000' && x2.length === 1 && x2[0].amt === P && x2[0].fee === 500000 && t2 === T3 && (await once(id)).ok,
          'W11-2 L: a new form\'s line 1 of two back to the automatic invoice — the work stays ' + T3 + ' (W10: 20,000,000)', { f1, t1, F2: ln2(F2), x2, t2 });
      } finally { T0(); }
    });
    /* W11-3 LF: the same form, line 1 marked free instead — the free mark takes unit 1, line 2 keeps unit 2 at 2P / 900,000 (W10: its share fell to 500,000) */
    await blk(async () => { T0();
      try { const id = await W10('آزمایشی ردیف اول رایگان'), e = await ext1(id);
        const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1), nL(e, 1)], note: 'دو ردیف' }); const F = Fx(id, fa.id), i = ix1(F);
        const r = await accSave({ id: F.id, day: F.day, plan: id, lines: reK(F).filter((l, j) => j !== i), fr: [{ wk: e.wk, qty: 1 }], note: 'ردیف اول رایگان' }); const F2 = Fx(id, fa.id), t2 = tot(id), u2 = U10(id, e.wk);
        ok(r.ok && ln2(F2) === 2 * P + '/900000' && !XA(id).length && t2 === 2 * P + '/900000' && u2.find(u => u.n === 1).h === 'f:' + fa.id && u2.find(u => u.n === 2).h.startsWith(fa.id + '#') && (await once(id)).ok,
          'W11-3 LF: line 1 (unit 1) marked free — line 2 keeps unit 2 at ' + 2 * P + ' / 900,000, unit 1 is the free one', { F2: ln2(F2), t2, u2 });
      } finally { T0(); }
    });
    /* W11-4: a quantity changed from the list / Excel form on the FIRST of two lines of one work (stored price sent back, no amount): line 1 keeps unit 1
       and takes the free unit 3 (recorded on the automatic invoice at 3P / 1,200,000) — amount AND share from the ledger (P + 3P / 1,700,000); line 2
       keeps unit 2 at 2P / 900,000; lowered again, unit 3 goes back at 3P / 1,200,000 (W10 moved line 2 onto unit 3's share) */
    await blk(async () => { T0();
      try { const id = await W10('آزمایشی تعداد ردیف اول از دو'), e = await ext1(id);
        const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1), nL(e, 1)], note: 'دو ردیف' }); TT(3, 1200000); setX(id, ['UR8', 'UL8', 'LR8'], dA.name); await trig(id); const t0 = tot(id);
        let F = Fx(id, fa.id); const i = ix1(F), q = (F, n) => F.lines.map((l, j) => ({ svc: l.svc, payee: l.payee, qty: j === i ? n : l.qty, price: l.price, amtFix: j === i ? undefined : l.amt, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk }));
        const r1 = await accSave({ id: F.id, day: F.day, plan: id, lines: q(F, 2), note: 'تعداد ۲' }); F = Fx(id, fa.id); const f1 = ln2(F), t1 = tot(id), x1 = XA(id);
        const r2 = await accSave({ id: F.id, day: F.day, plan: id, lines: q(F, 1), note: 'تعداد ۱' }); const F2 = Fx(id, fa.id), f2 = ln2(F2), t2 = tot(id), x2 = XA(id);
        ok(t0 === 6 * P + '/2600000' && r1.ok && f1 === 4 * P + '/1700000,' + 2 * P + '/900000' && !x1.length && t1 === t0 && r2.ok && f2 === P + '/500000,' + 2 * P + '/900000' && x2.length === 1 && x2[0].amt === 3 * P && x2[0].fee === 1200000 && t2 === t0 && (await once(id)).ok,
          'W11-4: line 1 of two raised 1 → 2 from the list bills ' + P + ' + ' + 3 * P + ' / 1,700,000, line 2 keeps ' + 2 * P + ' / 900,000; lowered again unit 3 goes back at ' + 3 * P + ' / 1,200,000', { t0, f1, t1, x1, f2, t2, x2 });
      } finally { T0(); }
    });
    /* W11-5: the earlier form voided, then a line of the later form removed — A holds unit 1 (P), B holds unit 2 (2P, line 1) and unit 3 (3P, line 2);
       A voided (unit 1 back at P); B's line 1 removed «back to the automatic invoice»: units 1 and 2 on it at P + 2P / 1,400,000, B keeps 3P / 1,200,000 */
    await blk(async () => { T0();
      try { const id = await W10('آزمایشی فرم اول باطل و ردیف'); let e = await ext1(id);
        const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'الف' }); TT(3, 1200000); setX(id, ['UR8', 'UL8', 'LR8'], dA.name); await trig(id); e = await ext1(id);
        const fb = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1), nL(e, 1)], note: 'ب' }); const B = Fx(id, fb.id), b0 = ln2(B), t0 = tot(id);
        const rv = await h.call('accountant', 'finInvVoid', { iid: fa.id, note: 'آزمون', by: 'حسابدار تست' }), t1 = tot(id), x1 = XA(id), B1 = Fx(id, fb.id), i = ix1(B1);
        const r = await accSave({ id: B1.id, day: B1.day, plan: id, lines: reK(B1).filter((l, j) => j !== i), note: 'ردیف اول به خودکار' }); const B2 = Fx(id, fb.id), t2 = tot(id), x2 = XA(id);
        ok(b0 === 2 * P + '/900000,' + 3 * P + '/1200000' && t0 === 6 * P + '/2600000' && rv.ok && t1 === t0 && x1.length === 1 && x1[0].amt === P && r.ok && ln2(B2) === 3 * P + '/1200000' && x2.reduce((a, l) => a + l.amt, 0) === 3 * P && x2.reduce((a, l) => a + l.fee, 0) === 1400000 && t2 === t0 && (await once(id)).ok,
          'W11-5: the earlier form voided, then line 1 of the later form back to the automatic invoice — the automatic invoice bills units 1 + 2 at ' + 3 * P + ' / 1,400,000, the later form keeps ' + 3 * P + ' / 1,200,000; the work stays ' + 6 * P, { b0, t0, t1, x1, B2: ln2(B2), x2, t2 });
      } finally { T0(); }
    });
    /* ===== W12 (verifier round 11, D2): an assistant correction undone. The نسج سخت 1 of an assistant is a work whose id names the person, so
       correcting the session's assistant A → B makes A's work leave the day; W9 deleted its units and A's unit came back at today's tariff ===== */
    const dB = docs().find(x => x.id !== dA.id), UW = id => h.sql(`select wk, n, amt, fee from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1 order by wk, n`).map(u => u.n + ':' + u.amt + ':' + u.fee);
    const xAll = id => live(id).map(v => v.by + ':' + v.lines.filter(l => l.svc === E.id).map(l => [l.qty, l.amt, l.fee, l.payee === dA.id ? 'A' : l.payee === dB.id ? 'B' : l.payee].join(',')).join(';')).join(' | ');
    /* W12-1 (D2): form takes unit 1 (P / 500,000), the automatic invoice unit 2 (2P / 900,000); tariff and A's share rise (3P / 1,300,000); the
       assistant corrected to B and back to A — the work is back at its recorded 3P / 1,400,000 (W11: 4P / 1,800,000, no warning) */
    await blk(async () => { T0();
      try { const id = await W10('آزمایشی دستیار عوض و برگشت'), e = await ext1(id);
        const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'یک' }); const t0 = tot(id);
        TT(3, 1300000); await trig(id); const ta = tot(id);
        setX(id, ['UR8', 'UL8'], dB.name); await trig(id); const x1 = xAll(id);
        setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const t2 = tot(id), x2 = xAll(id), xa = XA(id), u2 = U8(id, e.wk);
        ok(fa.ok && t0 === T3 && ta === T3 && t2 === T3 && xa.length === 1 && xa[0].qty === 1 && xa[0].amt === 2 * P && xa[0].fee === 900000 && u2.filter(u => u.n >= 1).map(u => u.n + ':' + u.amt + ':' + u.fee).join() === '1:' + P + ':500000,2:' + 2 * P + ':900000' && (await once(id)).ok,
          'W12-1 D2: assistant A → B → A after a tariff and share rise — the automatic invoice bills unit 2 at its recorded ' + 2 * P + ' / 900,000 again, the work stays ' + T3, { t0, ta, x1, t2, x2, u2 });
      } finally { T0(); }
    });
    /* W12-2: one tooth of two corrected to assistant B and back — A's unit 2 is parked while B holds the tooth and comes back at its recorded 2P / 900,000 */
    await blk(async () => { T0();
      try { const id = await W10('آزمایشی یک دندان دستیار دیگر'), e = await ext1(id); TT(3, 1300000); await trig(id); const t0 = tot(id);
        setX(id, ['UR8', 'UL8'], dA.name, { UL8: dB.name }); await trig(id); const x1 = xAll(id), a1 = XALL(id).filter(l => l.amt === P && l.fee === 500000).length;
        setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const t2 = tot(id), x2 = xAll(id), u2 = U8(id, e.wk);
        ok(t0 === T3 && a1 === 1 && t2 === T3 && u2.map(u => u.n + ':' + u.amt + ':' + u.fee).join() === '1:' + P + ':500000,2:' + 2 * P + ':900000' && (await once(id)).ok,
          'W12-2: tooth UL8 corrected to B and back to A — A\'s unit 2 back at its recorded ' + 2 * P + ' / 900,000, the work stays ' + T3, { t0, x1, t2, x2, u2 });
      } finally { T0(); }
    });
    /* W12-3 (guard, W9 rule kept): two assistants on one session; A's own tooth REMOVED (B gains nothing) and added again after a tariff rise — a new
       unit at today's 2P / 900,000; B's unit untouched */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی دو دستیار حذف'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], dA.name, { UL8: dB.name }); await trig(id); const x0 = xAll(id);
        TT(2, 900000); setX(id, ['UL8'], dA.name, { UL8: dB.name }); await trig(id); const x1 = xAll(id);
        setX(id, ['UR8', 'UL8'], dA.name, { UL8: dB.name }); await trig(id); const x2 = xAll(id), L = XALL(id), la = L.filter(l => l.fee === 900000), lb = L.filter(l => l.fee !== 900000);
        ok(L.length === 2 && L.every(l => l.amt === P) && L.some(l => l.fee === 500000) && (await once(id)).ok,
          'W12-3 (owner decision 2026-12-14: «مبلغ ثبت‌شده‌ی قبلی») : a tooth of A removed while B keeps his — added again it comes back at its recorded ' + P + ' / 500,000, B keeps ' + P, { x0, x1, x2 });
      } finally { T0(); }
    });
    /* W12-4 (guard): A → B, then every tooth removed, then added again for A — nothing parked survives a day without the work: today's 3P / 1,300,000 each */
    await blk(async () => { T0();
      try { const id = await W10('آزمایشی دستیار عوض و حذف'); TT(3, 1300000); await trig(id);
        setX(id, ['UR8', 'UL8'], dB.name); await trig(id); setX(id, [], dA.name); await trig(id); const w1 = UW(id), a1 = autoOf(id).length;
        setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const t2 = tot(id), x2 = xAll(id);
        ok(!w1.length && t2 === 3 * P + '/1400000' && (await once(id)).ok, 'W12-4 (owner decision 2026-12-14: «مبلغ ثبت‌شده‌ی قبلی») : assistant corrected, then the work removed and done again — both units back at their recorded amounts and shares (' + 3 * P + ' / 1,400,000)', { w1, a1, t2, x2 });
      } finally { T0(); }
    });
    /* ===== W13 (verifier round 12): a unit moves between assistants only when its TOOTH moved; a corrected person keeps the patient's recorded amount ===== */
    const AWa = id => (autoOf(id)[0] || {}).wkw || [], corW = id => AWa(id).some(t => /در جلسه عوض شده/.test(t) && /مبلغ ثبت‌شده‌ی بیمار بدون تغییر ماند/.test(t));
    /* W13-1 (P2): A on UR8 and B on UL8 at P; tariff and A's share rise; in ONE save A's UR8 removed and B gets a NEW tooth LR8; then UR8 again for A
       — today's 2P / 900,000 (W12 parked A's unit and gave back P / 500,000 with no warning); the same steps in two saves give the same */
    const p2 = async (name, two) => { const id = await mk(name); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], dA.name, { UL8: dB.name }); await trig(id); const x0 = xAll(id);
      TT(2, 900000); if (two) { setX(id, ['UL8'], dA.name, { UL8: dB.name }); await trig(id); } setX(id, ['UL8', 'LR8'], dA.name, { UL8: dB.name, LR8: dB.name }); await trig(id); const x1 = xAll(id);
      setX(id, ['UR8', 'UL8', 'LR8'], dA.name, { UL8: dB.name, LR8: dB.name }); await trig(id); return { id, x0, x1, x2: xAll(id), L: XALL(id) }; };
    await blk(async () => { T0();
      try { const a = await p2('آزمایشی دندان دیگر یک ذخیره'); T0(); const b = await p2('آزمایشی دندان دیگر دو ذخیره', true);
        const la = a.L.filter(l => l.fee === 500000 && l.amt === P).length === 1 && !a.L.some(l => l.fee === 900000); /* owner decision 2026-12-14: back at its record */
        ok(la && tot(a.id) === tot(b.id) && a.x2 === b.x2 && (await once(a.id)).ok && (await once(b.id)).ok,
          'W13-1 P2 (owner decision 2026-12-14: «مبلغ ثبت‌شده‌ی قبلی») : A\'s tooth removed in the same save that gives B a NEW tooth — done again it comes back at its recorded ' + P + ' / 500,000, exactly as in two saves', { a: [a.x0, a.x1, a.x2], b: [b.x0, b.x1, b.x2] });
      } finally { T0(); }
    });
    /* W13-2 (R1): B does both teeth at P (share 0); tariff and A's share rise (3P / 1,300,000); the assistant corrected B → A — the patient still pays
       2P (A's share today's 1,300,000 each, warned); undone A → B — exactly the first invoice again, no warning */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی اصلاح یک‌طرفه'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], dB.name); await trig(id); const x0 = xAll(id), t0 = tot(id);
        TT(3, 1300000); await trig(id); const ta = tot(id);
        setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const x1 = xAll(id), t1 = tot(id), w1 = corW(id);
        await trig(id); const t1b = tot(id), w1b = corW(id);
        setX(id, ['UR8', 'UL8'], dB.name); await trig(id); const x2 = xAll(id), w2 = corW(id);
        ok(t0 === 2 * P + '/0' && ta === t0 && t1 === 2 * P + '/2600000' && x1 === 'خودکار:2,' + 2 * P + ',2600000,A' && w1 && t1b === t1 && w1b && x2 === x0 && !w2 && (await once(id)).ok,
          'W13-2 R1: assistant B → A after a tariff rise — the patient still pays ' + 2 * P + ' (A\'s share, lasting warning); back to B exactly as first billed', { x0, t0, ta, x1, t1, w1, t1b, x2, w2, aw: AWa(id) });
      } finally { T0(); }
    });
    /* W13-3: one tooth of B's two moved to A after a tariff rise, then a NEW tooth for A — the moved unit keeps P (A's share today, warned), the new tooth today's 3P / 1,300,000 */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی یک دندان منتقل'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], dB.name); await trig(id);
        TT(3, 1300000); setX(id, ['UR8', 'UL8'], dB.name, { UL8: dA.name }); await trig(id); const x1 = xAll(id), w1 = corW(id);
        setX(id, ['UR8', 'UL8', 'LL8'], dB.name, { UL8: dA.name, LL8: dA.name }); await trig(id); const x2 = xAll(id), L = XALL(id);
        ok(x1.replace(/^خودکار:/, '').split(';').sort().join(';') === ['1,' + P + ',0,B', '1,' + P + ',1300000,A'].sort().join(';') && w1 && tot(id) === 5 * P + '/2600000' && L.some(l => l.amt === 4 * P && l.fee === 2600000) && (await once(id)).ok,
          'W13-3: one tooth moved B → A keeps the patient\'s ' + P + ', a new tooth of A is today\'s ' + 3 * P, { x1, w1, x2 });
      } finally { T0(); }
    });
    /* W13-4: the surgeon corrected after a tariff rise (same work, another recorded name) — the implant keeps the patient's recorded amount, the new
       doctor's share, a lasting warning; corrected back — the first doctor's recorded share again, no warning */
    await blk(async () => { T0(); let i0, fb;
      try { const id = await mk('آزمایشی جراح اصلاح'); await h.must('surgery', 'surgSave', surgQ(id)); await trig(id);
        i0 = autoOf(id).flatMap(v => v.lines).find(l => /^t:/.test(l.wk || '')); const g0 = sesOf(id), z0 = g0.sessions[g0.sessions.length - 1], by0 = z0.by;
        fb = h.sql(`select amount from fin_fee where svc='${i0.svc}' and payee='${dB.id}'`)[0]; h.sql(`update fin_svc set price=${Number(i0.price) * 3} where id='${i0.svc}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${i0.svc}','${dB.id}',1234000)`);
        z0.by = dB.name; putSurg(id, g0); await trig(id); const i1 = autoOf(id).flatMap(v => v.lines).find(l => l.wk === i0.wk), w1 = corW(id);
        const g1 = sesOf(id); g1.sessions[g1.sessions.length - 1].by = by0; putSurg(id, g1); await trig(id); const i2 = autoOf(id).flatMap(v => v.lines).find(l => l.wk === i0.wk), w2 = corW(id);
        ok(i1 && i1.payee === dB.id && i1.amt === i0.amt && i1.fee === 1234000 * i1.qty && w1 && i2 && i2.payee === i0.payee && i2.amt === i0.amt && i2.fee === i0.fee && !w2 && (await once(id)).ok,
          'W13-4: the surgeon corrected after a tariff rise — the patient\'s recorded amount stays, the new doctor\'s share (warned); back — the first record exactly', [i0 && [i0.payee, i0.amt, i0.fee], i1 && [i1.payee, i1.amt, i1.fee], w1, i2 && [i2.payee, i2.amt, i2.fee], w2]);
      } finally { if (i0) { h.sql(`update fin_svc set price=${Number(i0.price)} where id='${i0.svc}'`); h.sql(fb ? `update fin_fee set amount=${fb.amount} where svc='${i0.svc}' and payee='${dB.id}'` : `delete from fin_fee where svc='${i0.svc}' and payee='${dB.id}'`); } T0(); }
    });
    /* ===== W14 (verifier round 13): every unit records ITS tooth (wk_unit.tt) and follows it; a unit a person's form holds never moves; one save ==
       any sequence of saves reaching the same state. Set-up W10: A does UR8 (unit 1, P / 500,000), then after a tariff and share rise UL8 (unit 2, 2P / 900,000) ===== */
    const fB0 = h.sql(`select amount from fin_fee where svc='${E.id}' and payee='${dB.id}'`)[0], TB = f => h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E.id}','${dB.id}',${f})`);
    const TB0 = () => fB0 ? TB(fB0.amount) : h.sql(`delete from fin_fee where svc='${E.id}' and payee='${dB.id}'`);
    const TTu = id => { try { return h.sql(`select wk, n, amt, tt from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1 order by wk, n`).map(u => u.tt + ':' + u.amt).sort().join(); } catch (e) { return 'no tt column'; } };
    const heldW = id => AWa(id).some(t => /در یک صورتحساب دستی نگه داشته شده/.test(t));
    /* W14-1 (verifier W13 S1–S3): UR8 corrected to B and UL8 removed — in ONE save, removed first, or moved first: always UR8's own unit (P) for B
       (W13: 10,000,000 in one save or move-first, 5,000,000 remove-first) */
    await blk(async () => { const R = [];
      try { for (const how of ['one', 'remove-first', 'move-first']) { const id = await W10('آزمایشی دندان خودش ' + how);
          if (how === 'remove-first') { setX(id, ['UR8'], dA.name); await trig(id); } if (how === 'move-first') { setX(id, ['UR8', 'UL8'], dA.name, { UR8: dB.name }); await trig(id); }
          setX(id, ['UR8'], dA.name, { UR8: dB.name }); await trig(id); R.push({ how, x: xAll(id), u: TTu(id), o: (await once(id)).ok }); T0(); }
        ok(R.every(r => r.x === R[0].x && r.u === R[0].u && r.o) && /^خودکار:1,5000000,\d+,B$/.test(R[0].x.replace(String(P), '5000000')) && R[0].u === 'UR8:' + P,
          'W14-1 (W13 S1–S3): UR8 to B and UL8 removed — one save, remove-first and move-first all bill UR8\'s own recorded unit ' + P + ' for B', R);
      } finally { T0(); }
    });
    /* W14-2 (W13 Q1 / Q2): the FIRST tooth UR8 moved to B — B takes UR8's unit (P), A keeps UL8's unit (2P / 900,000; W13: A P / 500,000, B 2P);
       then UR8 removed — A still 2P / 900,000 */
    await blk(async () => { T0();
      try { const id = await W10('آزمایشی دندان اول منتقل'); setX(id, ['UR8', 'UL8'], dA.name, { UR8: dB.name }); await trig(id); const x1 = xAll(id), u1 = TTu(id);
        setX(id, ['UL8'], dA.name); await trig(id); const x2 = xAll(id), u2 = TTu(id);
        ok(x1.replace(/^خودکار:/, '').split(';').sort().join(';') === ['1,' + P + ',0,B', '1,' + 2 * P + ',900000,A'].sort().join(';').replace(',0,B', ',' + ((fB0 && fB0.amount) || 0) + ',B') && u1 === ['UL8:' + 2 * P, 'UR8:' + P].sort().join() && x2 === 'خودکار:1,' + 2 * P + ',900000,A' && u2 === 'UL8:' + 2 * P && (await once(id)).ok,
          'W14-2 (Q1/Q2): UR8 to B takes UR8\'s ' + P + ', A keeps UL8 at ' + 2 * P + ' / 900,000; UR8 removed — A unchanged', { x1, u1, x2, u2 });
      } finally { T0(); }
    });
    /* W14-3 (W13 Q3): form fa holds unit 1, form fb unit 2 (2P / 900,000); fa voided (unit 1 back on the automatic invoice); UR8 moved to B — only the
       automatic invoice's UR8 unit (P) moves, fb keeps billing UL8's 2P / 900,000 (W13 moved fb's unit: 20,000,000) */
    await blk(async () => { T0();
      try { const id = await W10('آزمایشی فرم واحد ۲ و انتقال'); let e = await ext1(id);
        const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'الف' }); e = await ext1(id); const fb = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'ب' });
        const rv = await h.call('accountant', 'finInvVoid', { iid: fa.id, note: 'آزمون', by: 'حسابدار تست' }), B0 = ln2(Fx(id, fb.id)), t0 = tot(id);
        setX(id, ['UR8', 'UL8'], dA.name, { UR8: dB.name }); await trig(id); const x1 = xAll(id), B1 = ln2(Fx(id, fb.id)), xa = XA(id);
        ok(fa.ok && fb.ok && rv.ok && t0 === T3 && B0 === 2 * P + '/900000' && B1 === B0 && xa.length === 1 && xa[0].amt === P && xa[0].payee === dB.id && tot(id).split('/')[0] === String(3 * P) && (await once(id)).ok,
          'W14-3 (Q3): a form holds UL8\'s unit, UR8 moved to B — the patient still pays ' + 3 * P + ' (fb ' + 2 * P + ', B ' + P + ')', { t0, x1, B0, B1, xa });
      } finally { T0(); }
    });
    /* W14-4 (W13 S1 / S1b; W23 P1'): A's UR8 unit (P / 500,000) held by form fa; tariff 2P; B does UL8 (2P on the automatic invoice); UR8 corrected
       A → B — the held unit never moves and stands only for A's UR8: fa keeps billing it (an orphan, warned); W28 (one tooth, one record): B's UR8 is
       that tooth's record — P with B's share (W27: a new unit at today's 2P, so «void, then move» billed P and «move, then void» 2P): P + 2P + P; fa
       voided — A's unit is no longer held and A no longer does UR8: it goes (B's unit of UR8 stays): 2P + P (W20: B's UR8 covered by fa: P + 2P) */
    await blk(async () => { T0(); TB(100000);
      try { const id = await mk('آزمایشی واحد نگه‌داشته منتقل نمی‌شود'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8'], dA.name); await trig(id);
        const e = await ext1(id), fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'فرم الف' }), F0 = ln2(Fx(id, fa.id));
        TT(2, 900000); TB(300000); setX(id, ['UR8', 'UL8'], dA.name, { UL8: dB.name }); await trig(id); const t0 = tot(id);
        setX(id, ['UR8', 'UL8'], dB.name); await trig(id); const t1 = tot(id), F1 = ln2(Fx(id, fa.id)), x1 = xAll(id), w1 = heldW(id), wo1 = AWa(id).some(t => ORF.test(t)) && (Fx(id, fa.id).wkw || []).some(t => ORF.test(t));
        const vd = await h.call('accountant', 'finInvVoid', { iid: fa.id, note: 'آزمون', by: 'حسابدار تست' }); const t2 = tot(id), x2 = xAll(id), u2 = TTu(id), w2 = heldW(id);
        ok(fa.ok && t0.split('/')[0] === String(3 * P) && t1.split('/')[0] === String(4 * P) && F1 === F0 && F0 === P + '/500000' && x1 === 'خودکار:2,' + 3 * P + ',600000,B | حسابدار تست:1,' + P + ',500000,A' && wo1
          && vd.ok && t2.split('/')[0] === String(3 * P) && u2 === ['UL8:' + 2 * P, 'UR8:' + P].sort().join() && !w2 && !AWa(id).some(t => ORF.test(t)) && (await once(id)).ok,
          'W14-4 (S1/S1b) / W23 P1\': a held unit never moves and stands only for its own tooth — ' + 4 * P + ' while the form holds A\'s UR8 (orphan, warned; B\'s UR8 the tooth\'s record ' + P + '), ' + 3 * P + ' after it is voided', { t0, t1, F0, F1, x1, w1, wo1, t2, x2, u2, w2 });
      } finally { T0(); TB0(); }
    });
    /* W14-5 (W13 S2): A on UR8, B on UL8 at P (500,000 / 100,000); tariff 2P (900,000 / 300,000); UR8 A → B, B adds LR8, UR8 back to A — A's line is
       exactly his first record P / 500,000, B keeps P / 100,000 and LR8's 2P / 300,000 (W13: A 2P / 900,000) */
    await blk(async () => { T0(); TB(100000);
      try { const id = await mk('آزمایشی دندان برگشت پس از رشد'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], dA.name, { UL8: dB.name }); await trig(id);
        TT(2, 900000); TB(300000); setX(id, ['UR8', 'UL8'], dB.name); await trig(id); const x1 = xAll(id);
        setX(id, ['UR8', 'UL8', 'LR8'], dB.name); await trig(id); setX(id, ['UR8', 'UL8', 'LR8'], dB.name, { UR8: dA.name }); await trig(id); const x3 = xAll(id);
        const L = live(id).flatMap(v => v.lines.filter(l => l.svc === E.id)), la = L.filter(l => l.payee === dA.id), lb = L.filter(l => l.payee === dB.id);
        ok(la.length === 1 && la[0].amt === P && la[0].fee === 500000 && lb.reduce((a, l) => a + l.amt, 0) === 3 * P && lb.reduce((a, l) => a + l.fee, 0) === 400000 && !corW(id) && (await once(id)).ok,
          'W14-5 (S2): UR8 A → B, B grows, UR8 back to A — A\'s line is his first record ' + P + ' / 500,000, B ' + 3 * P + ' / 400,000, no warning left', { x1, x3 });
      } finally { T0(); TB0(); }
    });
    /* W14-6 (a form line links a work and a quantity, never a tooth): fa holds A's UR8 + UL8 (P each); tariff 2P; A adds LR8 (2P / 900,000 on the
       automatic invoice); UL8 given to B — W23 (P1' «فقط دندان خودش»): fa keeps its unit of UL8, which stands only for A's UL8 (an orphan: still
       billed by fa, a lasting warning naming B's work); W28 (one tooth, one record): B's UL8 is that tooth's record P with B's share on the automatic
       invoice (W27: a new unit at today's 2P; W20: fa's unit covered B: 4P);
       UL8 back to A — exactly the first state */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی فرم دو دندان'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const e = await ext1(id);
        const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 2)], note: 'دو' }); TT(2, 900000); setX(id, ['UR8', 'UL8', 'LR8'], dA.name); await trig(id); const x0 = xAll(id);
        setX(id, ['UR8', 'UL8', 'LR8'], dA.name, { UL8: dB.name }); await trig(id); const x1 = xAll(id), F1 = Fx(id, fa.id), w1 = heldW(id);
        setX(id, ['UR8', 'UL8', 'LR8'], dA.name); await trig(id); const x2 = xAll(id), F2 = Fx(id, fa.id);
        ok(fa.ok && x0 === 'خودکار:1,' + 2 * P + ',900000,A | حسابدار تست:2,' + 2 * P + ',1000000,A' && x1 === 'خودکار:1,' + 2 * P + ',900000,A;1,' + P + ',' + ((fB0 && fB0.amount) || 0) + ',B | حسابدار تست:2,' + 2 * P + ',1000000,A'
          && F1.wkw && F1.wkw.some(t => ORF.test(t) && /UL8/.test(t)) && x2 === x0 && !F2.wkw && (await once(id)).ok,
          'W14-6 / W23 P1\': a form holding A × 2 keeps its unit of the tooth that goes to B — an orphan (warned), B\'s UL8 billed at the tooth\'s record ' + P + ' — back to A exactly the first state', { x0, x1, w: F1.wkw, x2 });
      } finally { T0(); }
    });
    /* W14-7 (one save == two saves): from the W10 set-up the final state UR8 → B, UL8 stays A, LR8 new for B reached in one save, or UR8 first then LR8 */
    await blk(async () => { const R = [];
      try { for (const two of [false, true]) { const id = await W10('آزمایشی یک یا دو ذخیره ' + two); TT(3, 1300000);
          if (two) { setX(id, ['UR8', 'UL8'], dA.name, { UR8: dB.name }); await trig(id); } setX(id, ['UR8', 'UL8', 'LR8'], dA.name, { UR8: dB.name, LR8: dB.name }); await trig(id); R.push({ x: xAll(id), u: TTu(id), t: tot(id) }); T0(); }
        ok(R[0].x === R[1].x && R[0].u === R[1].u && R[0].u === ['LR8:' + 3 * P, 'UL8:' + 2 * P, 'UR8:' + P].sort().join(), 'W14-7: one save equals two saves (each tooth keeps its own recorded unit, the new tooth today\'s ' + 3 * P + ')', R);
      } finally { T0(); }
    });
    /* W14-8 (a row written before W14): its tooth is seeded once — the work's units in number order take the work's teeth in order (W13's list t) —
       and the rebuild that seeds changes no amount */
    await blk(async () => { T0();
      try { const id = await W10('آزمایشی دندان ردیف قدیمی'), t0 = tot(id), x0 = xAll(id); h.sql(`update wk_unit set tt=NULL, t='UL8,UR8' where plan='${id}' and svc='${E.id}'`);
        await trig(id); const u1 = h.sql(`select n, tt from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1 order by n`).map(u => u.n + ':' + u.tt).join();
        ok(u1 === '1:UL8,2:UR8' && tot(id) === t0 && xAll(id) === x0 && (await once(id)).ok, 'W14-8: a ledger row without its tooth is seeded once in number order (unit 1 → UL8, unit 2 → UR8), nothing re-priced', { u1, t0, x0 });
      } finally { T0(); }
    });
    /* ===== W15 (verifier round 14): the units of all per-tooth works are placed together, never one work after another; a corrected tooth number is
       not a new unit; a tooth moved to a person whose work has no active row keeps its recorded unit ===== */
    const sum2 = id => tot(id).split('/')[0], neverW = id => AWa(id).some(t => /هرگز ثبت نشده بود/.test(t));
    /* W15-1 (verifier SW-A / SW-B): A does UR8, B does UL8, both at P (500,000 / 100,000); a person's form holds A's or B's unit; tariff 2P (900,000 /
       300,000); the session corrected so A does UL8 and B UR8 — nothing new was done: the patient's 2P and the shares never change, whichever form holds
       which unit (W14: form on B — A re-billed at 2P / 900,000, 15,000,000; it depended on the order of the work ids).
       W23 (P1' «فقط دندان خودش»): the held unit stands only for its own tooth — an orphan once its person no longer does it (still billed by the form,
       warned); the other person's unheld unit follows its tooth with its recorded P (the new person's share); the held person's old tooth, now done by
       the other person, has no unheld recorded unit — W28 (one tooth, one record): it is that tooth's record, the held unit's P with the doer's share
       (W27: new at today's 2P). Hold A: P + P + P / 500,000 + 900,000 + 300,000; hold B: P + P + P / 100,000 + 300,000 + 900,000 (W20: the held unit
       covered the other's tooth, 2P) — and a rebuild changes nothing */
    await blk(async () => { const R = [];
      try { for (const hold of ['A', 'B']) { T0(); TB(100000); const id = await mk('آزمایشی جابه‌جایی دو دستیار ' + hold); await h.must('surgery', 'surgSave', surgQ(id));
          setX(id, ['UR8', 'UL8'], dA.name, { UL8: dB.name }); await trig(id); const who = hold === 'A' ? dA : dB, e = (await sug(id)).find(l => l.svc === E.id && l.payee === who.id);
          const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'ف' }), F0 = ln2(Fx(id, fa.id)); TT(2, 900000); TB(300000); await trig(id); const t0 = tot(id), x0 = xAll(id);
          setX(id, ['UR8', 'UL8'], dA.name, { UR8: dB.name }); await trig(id); const t1 = tot(id), x1 = xAll(id), u1 = TTu(id), F1 = ln2(Fx(id, fa.id)); await trig(id);
          const fw = (Fx(id, fa.id).wkw || []).some(t => ORF.test(t)) && AWa(id).some(t => ORF.test(t));
          R.push({ hold, ok: fa.ok && t0 === 2 * P + '/600000' && t1 === 3 * P + (hold === 'A' ? '/1700000' : '/1300000') && F1 === F0 && fw
            && u1 === (hold === 'A' ? ['UL8:' + P, 'UR8:' + P, 'UR8:' + P] : ['UL8:' + P, 'UL8:' + P, 'UR8:' + P]).sort().join() && xAll(id) === x1 && (await onceO(id, 1)).ok, t0, x0, t1, x1, u1, F0, F1, fw }); T0(); TB0(); }
        ok(R.length === 2 && R.every(r => r.ok), 'W15-1 / W23 P1\': A and B swap teeth while a form holds either unit — the held unit stays its own tooth\'s (orphan, warned), the other\'s recorded unit follows its tooth (P, the new person\'s share), the held person\'s old tooth is billed at its record ' + P + ' (W28)', R);
      } finally { T0(); TB0(); }
    });
    /* W15-2 (verifier R1 / R2): a tooth number corrected for the SAME assistant after a tariff rise is not a new unit — the recorded amount and share stay,
       no warning (W14: the old tooth's unit removed, the new one billed at 2P / 900,000); a tooth truly added later is today's; removed in one save and
       added in a later one it is a W9 removal (today's tariff, as before) */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی اصلاح شماره دندان تک'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8'], dA.name); await trig(id); const t0 = tot(id);
        TT(2, 900000); setX(id, ['UL8'], dA.name); await trig(id); const t1 = tot(id), u1 = TTu(id), w1 = AWa(id);
        setX(id, ['UL8', 'LL8'], dA.name); await trig(id); const t2 = tot(id), u2 = TTu(id);
        const id2 = await mk('آزمایشی اصلاح شماره دندان دو'); T0(); await h.must('surgery', 'surgSave', surgQ(id2)); setX(id2, ['UR8', 'UL8'], dA.name); await trig(id2); const s0 = tot(id2);
        TT(2, 900000); setX(id2, ['UR8', 'LL8'], dA.name); await trig(id2); const s1 = tot(id2), v1 = TTu(id2), w2 = AWa(id2);
        const id3 = await mk('آزمایشی حذف و افزودن دو ذخیره'); T0(); await h.must('surgery', 'surgSave', surgQ(id3)); setX(id3, ['UR8', 'UL8'], dA.name); await trig(id3);
        TT(2, 900000); setX(id3, ['UR8'], dA.name); await trig(id3); setX(id3, ['UR8', 'LL8'], dA.name); await trig(id3); const r1 = tot(id3), v3 = TTu(id3);
        ok(t0 === P + '/500000' && t1 === 2 * P + '/900000' && u1 === 'UL8:' + 2 * P && !w1.length && t2 === 4 * P + '/1800000' && u2 === ['LL8:' + 2 * P, 'UL8:' + 2 * P].sort().join()
          && s0 === 2 * P + '/1000000' && s1 === 3 * P + '/1400000' && v1 === ['LL8:' + 2 * P, 'UR8:' + P].sort().join() && !w2.length && r1 === 3 * P + '/1400000' && v3 === ['LL8:' + 2 * P, 'UR8:' + P].sort().join() && (await once(id)).ok && (await once(id2)).ok,
          'W15-2 / W20 P3: a tooth number changed is that tooth removed and another done — today\'s ' + 2 * P + ' in one save as in two (a unit is the record of its tooth); the tooth kept keeps ' + P, { t0, t1, u1, w1, t2, u2, s0, s1, v1, w2, r1, v3 });
      } finally { T0(); }
    });
    /* W15-3 (verifier D1 / R3 / D6; design point 2): نسج سخت 1 recorded for A, then the service deactivated, then the tooth given to B (whose work was
       never recorded and has no active row) — the recorded unit follows its tooth to B on its recorded (inactive) service: still billed at P, B's share,
       the «recorded service deactivated» warning, never the false «never recorded» one; stable on a second rebuild; reactivated at 2P — B keeps the
       recorded P, a tooth added after that is today's 2P (W14: the unit was deleted — nothing billed, then B billed at today's 2P) */
    await blk(async () => { T0(); TB(100000);
      try { const id = await mk('آزمایشی غیرفعال و دندان به دیگری'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8'], dA.name); await trig(id); const x0 = xAll(id);
        h.sql(`update fin_svc set active=0 where id='${E.id}'`); setX(id, ['UR8'], dA.name, { UR8: dB.name }); await trig(id); const x1 = xAll(id), u1 = TTu(id), w1 = AWa(id); await trig(id); const x1b = xAll(id);
        h.sql(`update fin_svc set active=1 where id='${E.id}'`); TT(2, 900000); TB(300000); await trig(id); const x2 = xAll(id);
        setX(id, ['UR8', 'LL8'], dB.name); await trig(id); const x3 = xAll(id), u3 = TTu(id);
        ok(x0 === 'خودکار:1,' + P + ',500000,A' && x1 === 'خودکار:1,' + P + ',100000,B' && u1 === 'UR8:' + P && !neverW(id) && w1.some(t => /غیرفعال/.test(t) && /بدون تغییر ماند/.test(t)) && x1b === x1
          && x2 === 'خودکار:1,' + P + ',100000,B' && x3 === 'خودکار:2,' + 3 * P + ',400000,B' && u3 === ['LL8:' + 2 * P, 'UR8:' + P].sort().join() && (await once(id)).ok,
          'W15-3 (D1): a recorded tooth given to B while the service is inactive keeps billing ' + P + ' (B\'s share, no «never recorded»), and after reactivation; a new tooth is today\'s', { x0, x1, u1, w1, x1b, x2, x3, u3 });
      } finally { T0(); TB0(); }
    });
    await blk(async () => { T0(); TB(100000);
      try { const id = await mk('آزمایشی غیرفعال دو دندان'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); const t0 = tot(id);
        h.sql(`update fin_svc set active=0 where id='${E.id}'`); await trig(id); const ta = tot(id); setX(id, ['UR8', 'UL8'], dA.name, { UR8: dB.name }); await trig(id); const t1 = tot(id), x1 = xAll(id), w1 = AWa(id);
        h.sql(`update fin_svc set active=1 where id='${E.id}'`); TT(2, 900000); await trig(id); const t2 = tot(id), x2 = xAll(id);
        const id2 = await mk('آزمایشی غیرفعال رشد و انتقال'); T0(); await h.must('surgery', 'surgSave', surgQ(id2)); setX(id2, ['UR8'], dA.name); await trig(id2); h.sql(`update fin_svc set active=0 where id='${E.id}'`);
        setX(id2, ['UR8', 'UL8'], dA.name); await trig(id2); const y1 = xAll(id2), n1 = neverW(id2); setX(id2, ['UR8', 'UL8'], dA.name, { UR8: dB.name }); await trig(id2); const y2 = xAll(id2), n2 = neverW(id2); await trig(id2); const y2b = xAll(id2);
        TT(2, 900000); h.sql(`update fin_svc set active=1 where id='${E.id}'`); await trig(id2); const y3 = xAll(id2), s3 = sum2(id2);
        ok(t0 === 2 * P + '/1000000' && ta === t0 && t1 === 2 * P + '/600000' && !neverW(id) && t2 === t1 && x2 === x1
          && y1 === 'خودکار:1,' + P + ',500000,A' && n1 && y2 === 'خودکار:1,' + P + ',100000,B' && n2 && y2b === y2 && s3 === String(3 * P) && !neverW(id2) && (await once(id)).ok && (await once(id2)).ok,
          'W15-3 (R3/D6): deactivated, one of two teeth given to B — the patient keeps ' + 2 * P + ' through reactivation; a tooth added while inactive is never billed (warned) and after reactivation today\'s', { t0, ta, t1, x1, w1, t2, x2, y1, n1, y2, n2, y2b, y3, s3 });
      } finally { T0(); TB0(); }
    });
    /* ===== W16 (verifier round 15): steps (3) and (4) of W15 are one placement (a corrected tooth and a tooth that follows to a sibling are placed
       together); the cover of a held unit's tooth goes to the sibling that does that tooth ===== */
    const dC = docs().filter(x => x.id !== dA.id && x.id !== dB.id)[0], NM3 = p => p === dA.id ? 'A' : p === dB.id ? 'B' : dC && p === dC.id ? 'C' : p;
    const fC0 = dC ? h.sql(`select amount from fin_fee where svc='${E.id}' and payee='${dC.id}'`)[0] : null, TC = f => h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E.id}','${dC.id}',${f})`);
    const TC0 = () => { if (dC) fC0 ? TC(fC0.amount) : h.sql(`delete from fin_fee where svc='${E.id}' and payee='${dC.id}'`); };
    const xA3 = id => live(id).map(v => v.by + ':' + v.lines.filter(l => l.svc === E.id).map(l => [l.qty, l.amt, l.fee, NM3(l.payee)].join(',')).join(';')).join(' | ');
    const UT3 = id => h.sql(`select n, amt, fee, tt, payee from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1`).map(u => NM3(u.payee) + ':' + u.tt + ':' + u.amt + ':' + u.fee).sort().join();
    /* W16-1 (verifier P1): A does UR8 and B does UL8, both at P (500,000 / 100,000); tariff 2P (900,000 / 300,000); ONE save makes A do UL8 and B LL8 —
       each assistant still does one tooth, nothing new was done: the patient keeps 2P and the shares 600,000, no warning; the same end state in two saves
       (B UL8 → LL8, then A UR8 → UL8) gives exactly the same invoices and units (W15: B's unit moved to A, A's deleted, LL8 billed anew: 15,000,000 / 1,200,000) */
    await blk(async () => { const R = [];
      try { for (const two of [false, true]) { T0(); TB(100000); const id = await mk('آزمایشی دو اصلاح یک ذخیره ' + two); await h.must('surgery', 'surgSave', surgQ(id));
          setX(id, ['UR8', 'UL8'], dA.name, { UL8: dB.name }); await trig(id); const t0 = tot(id); TT(2, 900000); TB(300000); await trig(id);
          if (two) { setX(id, ['UR8', 'LL8'], dA.name, { LL8: dB.name }); await trig(id); }
          setX(id, ['UL8', 'LL8'], dA.name, { LL8: dB.name }); await trig(id); const t1 = tot(id), x1 = xA3(id), u1 = UT3(id), w1 = AWa(id); await trig(id);
          R.push({ two, t0, t1, x1, u1, w1, st: xA3(id) === x1, o: (await once(id)).ok }); T0(); TB0(); }
        ok(R.every(r => r.t0 === 2 * P + '/600000' && r.st && r.o) && R[1].w1.some(t => /عوض شده/.test(t)) && R[0].w1.some(t => /عوض شده/.test(t)) && R[0].t1 === 3 * P + '/1200000' && R[0].u1 === ['A:UL8:' + P + ':900000', 'B:LL8:' + 2 * P + ':300000'].sort().join()
          && R[1].t1 === R[0].t1 && R[1].u1 === R[0].u1, /* owner decision 2026-12-14: in two saves UL8 keeps its record too — one save == two saves */
          'W16-1 / W20 P3: B\'s UL8 unit follows UL8 to A (' + P + ', A\'s share), LL8 is new (' + 2 * P + '); in two saves UL8 is first removed and comes back at its record (owner decision 2026-12-14)', R);
      } finally { T0(); TB0(); }
    });
    /* W16-2 (verifier CV / fuzz seed 7): three assistants of one session, A UR8, B UL8, C LR8, each at P (500,000 / 100,000 / 200,000); a person's form
       holds one of them × 1; tariff 2P; the held person's tooth is given to another assistant (he does nothing now). Nothing new was done: the patient
       keeps 3P, every recorded unit keeps P, the cover stands for the tooth the held unit was recorded for (W15: given to the sibling that is not first in
       key order — A's own recorded unit dropped off and the tooth was billed anew at 2P: 20,000,000). Then a new form linking each other assistant's work
       × 1 is accepted (its free unit is its own), and the patient still owes 3P.
       W23 (P1' «فقط دندان خودش»): the held unit stands only for its own tooth — an orphan (billed by its form, warned); W28 (one tooth, one record): the
       tooth's new doer bills that tooth's record — the held unit's P with his share — on the automatic invoice: 3P + P (W27: new at today's 2P); nothing
       is covered (no wkHeld cov); every other recorded unit keeps P;
       new forms linking each other assistant's work × 1 are accepted and change nothing */
    await blk(async () => { const R = []; if (!dC) throw new Error('W16-2 needs a third doctor');
      try { const W3 = [['A', dA], ['B', dB], ['C', dC]], T = { A: 'UR8', B: 'UL8', C: 'LR8' };
        for (const [hn, hd] of W3) for (const [tn, td] of W3) { if (tn === hn) continue; T0(); TB(100000); TC(200000);
          const id = await mk('آزمایشی پوشش دندان ' + hn + tn); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8', 'LR8'], dA.name, { UL8: dB.name, LR8: dC.name }); await trig(id);
          const e = (await sug(id)).find(l => l.svc === E.id && l.payee === hd.id), f = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'ف' });
          TT(2, 900000); TB(300000); TC(400000); await trig(id); const t0 = tot(id).split('/')[0];
          const st = {}; for (const [n, d] of W3) { const who = n === hn ? td : d; if (who !== dA) st[T[n]] = who.name; } setX(id, ['UR8', 'UL8', 'LR8'], dA.name, Object.keys(st).length ? st : null); await trig(id);
          const t1 = tot(id).split('/')[0], x1 = xA3(id), u1 = UT3(id), allP = h.sql(`select amt from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1`).map(u => Number(u.amt)).sort((a, b) => a - b).join() === [P, P, P, P].join(); await trig(id);
          const orf = (live(id).find(v => v.id === f.id).wkw || []).some(t => ORF.test(t) && t.includes(T[hn])) && AWa(id).some(t => ORF.test(t));
          const SG = await h.call('accountant', 'finSuggest', { id, day: h.today() }), S = SG.lines || [], tw = (S.find(l => l.svc === E.id && l.payee === td.id) || {}).wk, HC = (SG.wkHeld || []).filter(z => z.cov), G = []; for (const [n, d] of W3) { if (n === hn) continue; const z = S.find(l => l.svc === E.id && l.payee === d.id); if (z) G.push(await accSave({ id: '', day: h.today(), plan: id, lines: [nL(z, 1)], note: 'گ ' + n })); }
          const t2 = tot(id).split('/')[0];
          R.push({ c: hn + tn, ok: f.ok && t0 === String(3 * P) && t1 === String(4 * P) && allP && orf && xA3(id) !== '' && !HC.length && !!tw && G.length === 2 && G.every(g => g.ok) && t2 === t1, t0, hc: HC.map(z => z.wk === tw), t1, x1, u1, allP, orf, g: G.map(g => g.ok || g.error), t2 }); T0(); TB0(); TC0(); }
        ok(R.length === 6 && R.every(r => r.ok), 'W16-2 (CV) / W23 P1\': a held unit\'s tooth given to either other assistant — the held unit an orphan (warned, ' + P + '), the tooth billed for its doer at its record (' + P + ', W28), nothing covered, every other unit its recorded ' + P + ', the other assistants\' works stay linkable', R);
      } finally { T0(); TB0(); TC0(); }
    });
    /* ===== W17 (verifier round 16): finInvSave prices a person's form on the ledger as the save will leave it (placeUnitsByTooth, the placement xlAuto runs) and a
       recorded unit keeps its amount whoever the line pays (getRecordedUnitPricing); the cover of a held unit is read only from the units the OTHER forms hold ===== */
    const UH = (id, d) => h.sql(`select n, tt, h from wk_unit where plan='${id}' and svc='${E.id}' and payee='${d.id}' and n >= 1 order by n`);
    const amt = id => Number(tot(id).split('/')[0]);
    const exOf = async (id, d) => (await sug(id)).find(l => l.svc === E.id && l.payee === d.id);
    const stL = F => F.lines.map(l => ({ svc: l.svc, payee: l.payee, qty: l.qty, price: l.price, amtFix: l.amt, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk, wkl: l.wkl }));
    const fx = (id, fid) => (live(id).find(v => v.id === fid) || { lines: [] }).lines.filter(l => l.svc === E.id).map(l => [l.qty, l.amt, l.fee, NM3(l.payee)].join(',')).join(';');
    /* W17-1 (verifier D1): A does UR8 (and UL8 when two) at P / 500,000; a form F links A × 1 (holds one recorded unit); tariff 2P, B's share 300,000;
       F's tooth is corrected to B in the session — F still holds A's unit (warned). The accountant relinks F's line to B (copied from finSuggest).
       The unit is the SAME tooth, recorded at P: F bills B at P with B's share 300,000, the ledger row of that unit says exactly that, the patient's
       amount is unchanged, a list re-save keeps it, and a void of F puts B's unit back on the automatic invoice at P (W16: F billed 2P = 10,000,000
       while the ledger said P). Variant pay=A: the relinked line still pays A (a line's payee is the person's choice) — the amount stays P, the share is
       A's own recorded share of this unit (pf: 500,000), never today's table.
       W23 (P1' «فقط دندان خودش»): F's held unit stands only for A's tooth — once B does it, F's unit is an orphan (warned); W28 (one tooth, one record):
       B's tooth is billed on the automatic invoice at that tooth's record — P with B's share 300,000 (W27: a new unit at today's 2P). Relinking F's line to
       B's work takes B's free recorded unit (P; the share B's recorded 300,000, or for a line paying A his own recorded share of this tooth: 500,000); F's
       old unit (no longer held, its tooth no longer A's, B already has the record) goes: the patient's total drops by exactly the orphan P; a list re-save
       keeps it; a void puts B's unit back on the automatic invoice at P / 300,000 */
    await blk(async () => { const R = [];
      try { for (const [two, pay] of [[false, 'B'], [true, 'B'], [false, 'A']]) { T0(); TB(100000); const id = await mk('آزمایشی پیوند دوباره ' + two + pay); await h.must('surgery', 'surgSave', surgQ(id));
          const TE = two ? ['UR8', 'UL8'] : ['UR8']; setX(id, TE, dA.name); await trig(id);
          const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'ف' }); TT(2, 900000); TB(300000); await trig(id);
          const tooth = UH(id, dA).find(u => String(u.h || '').startsWith(F.id)).tt; setX(id, TE, dA.name, { [tooth]: dB.name }); await trig(id); const a1 = amt(id), w1 = ((live(id).find(v => v.id === F.id) || {}).wkw || []).some(t => ORF.test(t));
          const S1 = await exOf(id, dB), wkf = (S1.wkf || []).map(u => [u.a, u.f, u.inv === F.id]);
          const r = await accSave({ id: F.id, day: h.today(), plan: id, lines: [nL(S1, 1, pay === 'A' ? { payee: dA.id, init: dA.id } : {})], note: 'اصلاح' }); await trig(id);
          const a2 = amt(id), f2 = fx(id, F.id), u2 = h.sql(`select amt, fee, h from wk_unit where plan='${id}' and svc='${E.id}' and payee='${dB.id}' and n >= 1 and h like '${F.id}%'`), o2 = (await once(id)).ok;
          const FS = live(id).find(v => v.id === F.id), r3 = await accSave({ id: F.id, no: FS.no, day: h.today(), plan: id, lines: stL(FS), note: 'دوباره' }); await trig(id); const a3 = amt(id), f3 = fx(id, F.id);
          const r4 = await h.call('accountant', 'finInvVoid', { iid: F.id, note: 'آزمون', by: 'حسابدار تست' }); await trig(id); const a4 = amt(id), x4 = xA3(id);
          const fe = pay === 'A' ? 500000 : 300000;
          R.push({ two, pay, ok: r.ok && a1 === (two ? 3 : 2) * P && w1 && a2 === a1 - P && f2 === '1,' + P + ',' + fe + ',' + pay && u2.length === 1 && Number(u2[0].amt) === P && Number(u2[0].fee) === 300000 && o2 && r3.ok && a3 === a2 && f3 === f2 && r4.ok && a4 === a2 && x4.includes('1,' + P + ',300000,B')
            && !wkf.length, a1, w1, a2, f2, u2, a3, f3, a4, x4, wkf, r: r.ok || r.error }); T0(); TB0(); }
        ok(R.every(r => r.ok), 'W17-1 (D1) / W23 P1\': a form\'s held unit whose tooth B now does is an orphan (B billed at the tooth\'s record ' + P + ', W28); relinked to B the line takes B\'s recorded ' + P + ' and the orphan ' + P + ' goes; invoice and ledger agree, list re-save and void keep it', R);
      } finally { T0(); TB0(); }
    });
    /* W17-2 (verifier D2): A does UR8 and UL8 at P; form F1 holds one unit, F2 the other; (tariff 2P when tar); UR8 goes to B and UL8 to C. Each form's
       unit stands for its own tooth: a form may be relinked only to the person who does ITS tooth (the other is refused with a hint naming the right one),
       the patient keeps 2P either way; finSuggest shows each cover on the form whose unit stands for it (W16: F1's own unit was counted as F2's,
       F1 could link B and the patient went to 15,000,000).
       W23 (P1' «فقط دندان خودش»): each form's unit stands only for A's own tooth — both are orphans (warned); W28 (one tooth, one record): B's and C's
       teeth are billed on the automatic invoice at their records — the held units' P with B's / C's share (W27: new units at today's tariff, tar: 2P);
       nothing is covered. Any form may take any free recorded unit (B's or C's): relinking a form to
       either person drops exactly its orphan P; once both forms are relinked no orphan and no warning is left and the patient pays B's + C's units */
    await blk(async () => { const R = []; if (!dC) throw new Error('W17-2 needs a third doctor');
      try { for (const tar of [false, true]) for (const which of [0, 1]) { T0(); TB(100000); TC(200000); const id = await mk('آزمایشی دو فرم دو دندان ' + tar + which); await h.must('surgery', 'surgSave', surgQ(id));
          setX(id, ['UR8', 'UL8'], dA.name); await trig(id);
          const F1 = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'ف۱' }), F2 = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'ف۲' });
          if (tar) { TT(2, 900000); TB(300000); TC(400000); await trig(id); }
          setX(id, ['UR8', 'UL8'], dA.name, { UR8: dB.name, UL8: dC.name }); await trig(id); const a1 = amt(id);
          const FF = [F1, F2][which], tt = UH(id, dA).find(u => String(u.h || '').startsWith(FF.id)).tt, right = tt === 'UR8' ? dB : dC, wrong = tt === 'UR8' ? dC : dB;
          const SG = await h.call('accountant', 'finSuggest', { id, day: h.today() }), wkOf = d => (SG.lines.find(l => l.svc === E.id && l.payee === d.id) || {}).wk;
          const cov = (SG.wkHeld || []).filter(z => z.cov).map(z => [z.inv, z.wk]), covOk = cov.length === 2 && cov.some(c => c[0] === FF.id && c[1] === wkOf(right)) && cov.some(c => c[0] !== FF.id && c[1] === wkOf(wrong));
          const rw = await accSave({ id: FF.id, day: h.today(), plan: id, lines: [nL(await exOf(id, wrong), 1)], note: 'غلط' }), a2 = amt(id);
          const rr = await accSave({ id: FF.id, day: h.today(), plan: id, lines: [nL(await exOf(id, right), 1)], note: 'درست' }); await trig(id); const a3 = amt(id), o3 = (await once(id)).ok; /* o3: the other form still links A (gone, warned) — shown only */
          const OF = [F1, F2][1 - which], ro = await accSave({ id: OF.id, day: h.today(), plan: id, lines: [nL(await exOf(id, wrong), 1)], note: 'درست ۲' }); await trig(id); const a4 = amt(id), o4 = (await once(id)).ok, w4 = AWa(id).filter(t => /صورتحساب دستی/.test(t)).length; /* only the W13 «person corrected» notice stays (amount unchanged), no held-unit warning */
          const q = P, wo = AWa(id).some(t => ORF.test(t)); /* W28: each tooth's record, at either tariff */
          R.push({ tar, which, ok: rw.ok === true && a1 === 2 * P + 2 * q && a2 === a1 - P && rr.ok && a3 === a2 && !cov.length && ro.ok && a4 === 2 * q && o4 && !w4 && !wo, tt, cov: covOk, o3, ro: ro.ok || ro.error, a4, o4, w4: AWa(id), rn: (SG.lines.find(l => l.wk === wkOf(right)) || {}).wkn, rw: rw.ok || rw.error, rr: rr.ok || rr.error, a1, a2, a3, x3: xA3(id) }); T0(); TB0(); TC0(); }
        ok(R.length === 4 && R.every(r => r.ok), 'W17-2 (D2) / W23 P1\': two forms each holding one moved tooth — both orphans, B and C billed at their teeth\'s records (W28); each form may take either free unit, each relink drops exactly its orphan ' + P + ', nothing covered, no warning left', R);
      } finally { T0(); TB0(); TC0(); }
    });
    /* ===== W18 (verifier round 17) ===== */
    const apply3 = (id, M) => { const T = Object.keys(M).sort(), st = {}; T.forEach(t => { if (M[t] !== 'A') st[t] = ({ B: dB, C: dC })[M[t]].name; }); setX(id, T, dA.name, Object.keys(st).length ? st : null); };
    /* W18-1 (verifier C2): A does UR8 at P / 500,000; C's share is 200,000. A form links A's work × 1 but pays C (a person's choice) — the first billing of
       that recorded unit for C records C's share (pf); fin_fee for C raised to 400,000 (+ tariff 2P, with or without a rebuild before), a list re-save
       (stored lines, no feeFix) keeps 1 / P / 200,000 / C (W17: 400,000 — the doctor share of a past invoice changed silently); a void puts A's unit
       back on the automatic invoice at P / 500,000 */
    await blk(async () => { const R = []; if (!dC) throw new Error('W18-1 needs a third doctor');
      try { for (const tg of [true, false]) { T0(); TB(100000); TC(200000); const id = await mk('آزمایشی سهم نفر سوم ' + tg); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8'], dA.name); await trig(id);
          const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1, { payee: dC.id, init: dC.id })], note: 'ف C' }); await trig(id); const f1 = fx(id, F.id), a1 = tot(id);
          const pf = h.sql(`select pf from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1`).map(u => (JSON.parse(u.pf || '{}').f || {})[dC.id]);
          TC(400000); TT(2, 900000); if (tg) await trig(id);
          const FS = live(id).find(v => v.id === F.id), r2 = await accSave({ id: F.id, no: FS.no, day: h.today(), plan: id, lines: stL(FS), note: 'دوباره' }); await trig(id); const f2 = fx(id, F.id), a2 = tot(id);
          const r3 = await h.call('accountant', 'finInvVoid', { iid: F.id, note: 'آزمون', by: 'حسابدار تست' }); await trig(id); const x3 = xA3(id);
          R.push({ tg, ok: F.ok && f1 === '1,' + P + ',200000,C' && pf.length === 1 && pf[0] === 200000 && r2.ok && f2 === f1 && a2 === a1 && a1 === P + '/200000' && r3.ok && x3 === 'خودکار:1,' + P + ',500000,A', f1, pf, f2, a1, a2, x3 }); T0(); TB0(); TC0(); }
        ok(R.every(r => r.ok), 'W18-1 (C2): a recorded unit billed on a form line for another person records that person\'s share the first time — a list re-save after his share rose keeps 200,000 (not 400,000); void gives A his own unit back', R);
      } finally { T0(); TB0(); TC0(); }
    });
    /* W18-2 (verifier Q1, server): A's work holds two recorded units in a form F (eq: UR8 + UL8 at P / 500,000; swap: UL8 at P / 500,000, then UR8 at
       2P / 900,000); tariff 2P, B's share 300,000; UL8 is given to B (F still holds A × 2, warned). F is edited the natural way: A's line 2 → 1 (keeps its
       key) + a new line linked to B's work × 1. The line keeps its lowest unit, the released unit follows UL8 to B with ITS recorded amount: eq → A P + B
       P, swap → the kept unit 1 (P) takes UR8 and unit 2 (2P) carries UL8 to B → A P + B 2P; the patient's total never changes, the ledger agrees.
       W23 (P1' «فقط دندان خودش»): once B does UL8, F's unit of UL8 is an orphan (still billed by F, warned); W28 (one tooth, one record): B's UL8 is
       billed on the automatic invoice at that tooth's record — the orphan's P with B's share 300,000 (W27: a new unit at today's 2P). Lowering A's line
       to 1 keeps the unit of the tooth A still does (UR8) and releases the orphan — it goes (its tooth is B's, B has the record); the new line for B
       takes B's recorded P / 300,000: the total drops by exactly the orphan */
    const q1Set = async (kind, nm) => { T0(); TB(100000); const id = await mk(nm); await h.must('surgery', 'surgSave', surgQ(id));
      if (kind === 'eq') { setX(id, ['UR8', 'UL8'], dA.name); await trig(id); } else { setX(id, ['UL8'], dA.name); await trig(id); TT(2, 900000); setX(id, ['UL8', 'UR8'], dA.name); await trig(id); }
      const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 2)], note: 'ف' }); TT(2, 900000); TB(300000); await trig(id);
      setX(id, ['UR8', 'UL8'], dA.name, { UL8: dB.name }); await trig(id); return { id, F }; };
    const Q1X = { eq: { a: P, b: P, t: 3 * P, t1: 2 * P, fa: 500000 }, swap: { a: 2 * P, b: P, t: 4 * P, t1: 3 * P, fa: 900000 } }; /* W20: the line keeps the unit of the tooth its work still does (UR8), UL8's unit goes with UL8 */
    await blk(async () => { const R = [];
      try { for (const kind of ['eq', 'swap']) { const { id, F } = await q1Set(kind, 'آزمایشی کم کردن ' + kind), t0 = amt(id), S = await exOf(id, dB);
          const FS = live(id).find(v => v.id === F.id), L = stL(FS); L[0].qty = 1; L[0].amtFix = undefined; L.push(nL(S, 1));
          const r = await accSave({ id: F.id, no: FS.no, day: h.today(), plan: id, lines: L, note: 'کم' }); await trig(id); const f1 = fx(id, F.id), t1 = amt(id), X = Q1X[kind];
          const lu = h.sql(`select sum(amt) s from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1 and h like '${F.id}%'`)[0].s, o = (await once(id)).ok;
          R.push({ kind, ok: r.ok && t0 === X.t && t1 === X.t1 && f1 === '1,' + X.a + ',' + X.fa + ',A;1,' + X.b + ',300000,B' && Number(lu) === X.a + X.b && o, t0, t1, f1, lu, r: r.ok || r.error }); T0(); TB0(); }
        ok(R.every(r => r.ok), 'W18-2 (Q1) / W23 P1\': a form line lowered 2 → 1 keeps the unit of the tooth its work still does and drops its orphan; the line for B takes B\'s recorded unit (the tooth\'s record ' + P + ', W28); the total drops by exactly the orphan', R);
      } finally { T0(); TB0(); }
    });
    /* W18-3 (verifier CV2): EXT tariff P. A does UR8, B UL8 (both P); a form holds B's unit; tariff 2P; C gets UL7 (2P on the automatic invoice); UL8 is
       removed from B — nobody does it. B's held unit covers the sibling whose recorded unit has ITS amount (A's P), never C's 2P line: the patient keeps
       P + 2P = 3P (W17: C's 2P line dropped, 2P). Paths: one save; UL8 removed first then UL7 added (C is a new tooth at 2P: +2P, not +P); UL7 added
       first then UL8 removed; no UL7 (P); the order of A and C swapped (UR8 = C at P, UL7 = A at 2P). The automatic invoice names the line the held unit
       stands for and its amount. Every fix gives 3P: relink to C, relink to A, void. dif: no sibling at the held amount (only C at 2P) — C is never covered,
       every recorded line stays billed, the form and the automatic invoice say why (both amounts; C recorded first, then UL8 removed) */
    await blk(async () => { const R = []; if (!dC) throw new Error('W18-3 needs a third doctor');
      try { for (const path of ['one', 'rm-first', 'add-first', 'no-add', 'swap', 'fixC', 'fixA', 'void', 'dif']) { T0(); TB(100000); TC(200000); const id = await mk('آزمایشی پوشش مبلغ ' + path); await h.must('surgery', 'surgSave', surgQ(id));
          const X = path === 'swap' ? 'C' : 'A', Y = path === 'swap' ? 'A' : 'C', base = path === 'dif' ? { UL8: 'B' } : { UR8: X, UL8: 'B' }, fin = Object.assign({}, base); delete fin.UL8;
          apply3(id, base); await trig(id);
          const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dB), 1)], note: 'ف' }); TT(2, 900000); TB(300000); TC(400000); await trig(id); let mid = null;
          if (path === 'rm-first') { apply3(id, fin); await trig(id); mid = amt(id); }
          if (path === 'add-first' || path === 'dif') { apply3(id, Object.assign({}, base, { UL7: Y })); await trig(id); mid = amt(id); }
          if (path !== 'no-add') fin.UL7 = Y; apply3(id, fin); await trig(id);
          const t1 = amt(id), w1 = AWa(id), FW = (live(id).find(v => v.id === F.id) || {}).wkw || [], SG = await h.call('accountant', 'finSuggest', { id, day: h.today() }), cov = (SG.wkHeld || []).filter(z => z.cov).map(z => z.wk);
          const wkO = who => (SG.lines.find(l => l.svc === E.id && NM3(l.payee) === who) || {}), aOf = who => (autoOf(id)[0] || { lines: [] }).lines.filter(l => l.svc === E.id && NM3(l.payee) === who).map(l => l.amt);
          let t2 = t1, fr = null; const aY = aOf(Y).join(), aC = aOf('C').join();
          if (path === 'fixC' || path === 'fixA') { const r = await accSave({ id: F.id, day: h.today(), plan: id, lines: [nL(wkO(path === 'fixC' ? 'C' : 'A'), 1)], note: 'اصلاح' }); await trig(id); fr = r.ok || r.error; t2 = amt(id); }
          if (path === 'void') { const r = await h.call('accountant', 'finInvVoid', { iid: F.id, note: 'آزمون', by: 'حسابدار تست' }); await trig(id); fr = r.ok || r.error; t2 = amt(id); }
          /* W20 (P1 / P2): B's held unit of UL8 (nobody does it) covers nobody — the form keeps billing it (+P), the form and the automatic invoice say so; every fix gives 3P */
          const p2 = FW.some(t => /دندانش دیگر انجام نشده/.test(t)) && w1.some(t => /دندانش دیگر انجام نشده/.test(t));
          const okp = path === 'no-add' ? t1 === 2 * P && !cov.length && p2
            : path === 'dif' ? t1 === 3 * P && !cov.length && aC === String(2 * P) && p2
            : (['fixC', 'fixA', 'void'].includes(path) ? t2 === 3 * P : t2 === 4 * P) && t1 === 4 * P && aY === String(2 * P) && !cov.length && p2 && (fr === null || fr === true)
              && (path !== 'rm-first' || mid === 2 * P) && (path !== 'add-first' || mid === 4 * P);
          R.push({ path, ok: F.ok && okp, mid, t1, t2, fr, cov: cov.length, x: xA3(id), w1: w1.length, fw: FW.length }); T0(); TB0(); TC0(); }
        ok(R.length === 9 && R.every(r => r.ok), 'W18-3 / W20 P2: a held unit whose tooth nobody does covers nobody — the form keeps billing it (' + 4 * P + ' on every path, the same in one save or several), warned on the form and the automatic invoice; every fix gives ' + 3 * P, R.filter(r => !r.ok));
      } finally { T0(); TB0(); TC0(); }
    });
    /* W19-1 (verifier round 18: CV2 not closed — the recorded-amount rule on every cover path). EXT tariff P; then 2P, C's new tooth recorded at 2P on
       the automatic invoice. rx1: A UR8, B UL8 (P), one form A x1 + B x1, then UR8 -> C and UL8 removed (A's held unit covers C's UR8 by pref, a NEW unit;
       W18 then compared B's held P with that new unit and dropped C's recorded 2P UL7: 2P). pref: B UR8 + UL8, a form B x2, same end (W18: 2P). gen: A UR8 +
       UL8, B LL8 (P); F1 A x2; UL8 -> B; F2 B x1; C LR8 (2P); LL8 removed — A's held UL8 unit's pref (B) has no free unit, the generic cover took C's 2P
       line (W18: 3P). Now no path ever covers a sibling whose recorded unit has another amount: C's 2P line stays on the automatic invoice, the form and
       the automatic invoice say why with both amounts (rx1 / pref 4P, the same as the control path without the pref cover; gen 5P — A's form, a frozen
       person's invoice, keeps its unit: the owner's «dif» policy), and a rebuild changes nothing.
       W23 (P1' «فقط دندان خودش»): no held unit ever covers another tooth — each held unit whose tooth its work no longer does is an orphan billed by its
       form (warned), every done tooth is billed on its own at its recorded / today's price — W28 (one tooth, one record): C's UR8 is that tooth's record,
       the orphan's P with C's share (W27: today's 2P): rx1 / pref P + P + C's P + 2P = 5P; ctl P + P + 2P = 4P; gen F1 2P + F2 P + B's recorded UL8 P +
       C's 2P = 6P */
    await blk(async () => { const R = []; if (!dC) throw new Error('W19-1 needs a third doctor');
      try { for (const path of ['rx1', 'ctl', 'pref', 'gen']) { T0(); TB(100000); TC(200000); const id = await mk('آزمایشی پوشش ترتیب ' + path); await h.must('surgery', 'surgSave', surgQ(id)); let fA = null;
          if (path === 'rx1' || path === 'ctl') { apply3(id, { UR8: 'A', UL8: 'B' }); await trig(id); fA = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1), nL(await exOf(id, dB), 1)], note: 'ف' }); await trig(id);
            TT(2, 900000); TB(300000); TC(400000); apply3(id, { UR8: 'A', UL8: 'B', UL7: 'C' }); await trig(id); apply3(id, path === 'rx1' ? { UR8: 'C', UL7: 'C' } : { UR8: 'A', UL7: 'C' }); await trig(id); }
          if (path === 'pref') { apply3(id, { UR8: 'B', UL8: 'B' }); await trig(id); fA = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dB), 2)], note: 'ف' }); await trig(id);
            TT(2, 900000); TB(300000); TC(400000); apply3(id, { UR8: 'B', UL8: 'B', UL7: 'C' }); await trig(id); apply3(id, { UR8: 'C', UL7: 'C' }); await trig(id); }
          if (path === 'gen') { apply3(id, { UR8: 'A', UL8: 'A', LL8: 'B' }); await trig(id); fA = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 2)], note: 'F1' }); await trig(id);
            apply3(id, { UR8: 'A', UL8: 'B', LL8: 'B' }); await trig(id); const f2 = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dB), 1)], note: 'F2' }); await trig(id); if (!f2.ok) throw new Error('F2 ' + f2.error);
            TT(2, 900000); TB(300000); TC(400000); apply3(id, { UR8: 'A', UL8: 'B', LL8: 'B', LR8: 'C' }); await trig(id); apply3(id, { UR8: 'A', UL8: 'B', LR8: 'C' }); await trig(id); }
          const t1 = amt(id), w1 = AWa(id), FW = (live(id).find(v => v.id === fA.id) || {}).wkw || [], aC = (autoOf(id)[0] || { lines: [] }).lines.filter(l => l.svc === E.id && NM3(l.payee) === 'C').map(l => l.amt).join(), x1 = xA3(id);
          await trig(id); const t2 = amt(id), SG = await h.call('accountant', 'finSuggest', { id, day: h.today() });
          const want = path === 'ctl' ? 4 * P : path === 'gen' ? 6 * P : 5 * P, dif = w1.some(t => /فرق دارد/.test(t) && t.includes((x => x.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]))(String(2 * P).replace(/\B(?=(\d{3})+(?!\d))/g, '٬'))));
          R.push({ path, ok: !!fA.ok && t1 === want && t2 === t1 && xA3(id) === x1 && aC === String((path === 'rx1' || path === 'pref' ? 3 : 2) * P) && w1.some(t => ORF.test(t)) && FW.some(t => ORF.test(t)) && !(SG.wkHeld || []).some(z => z.cov) && !!SG.ok, t1, t2, aC, dif, fw: FW.length, x1 }); T0(); TB0(); TC0(); }
        ok(R.length === 4 && R.every(r => r.ok), 'W19-1 / W23 P1\': a held unit never covers another tooth (rx1 / pref ' + 5 * P + ', ctl ' + 4 * P + ', gen ' + 6 * P + '), each orphan billed by its form and warned; C\'s recorded 2P lines stay billed', R.filter(r => !r.ok));
      } finally { T0(); TB0(); TC0(); }
    });
    /* ===== W20 (owner policy P1–P7, «پیش‌فرض پیشنهادی، با دستور ادامه‌ی مالک»): a recorded unit is the record of its tooth; a person's form keeps
       its units (their tooth never rewritten); an extra held unit covers only the sibling that does exactly its tooth (P1) or nobody — then its form keeps
       billing it, warned on the form and the automatic invoice (P2); the money depends only on the final state (P3) ===== */
    const J = JSON.stringify, faN = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '٬').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]), P2W = /دندانش دیگر انجام نشده/, fW = (id, fid) => (live(id).find(v => v.id === fid) || {}).wkw || [];
    /* W20-1 (verifier round 19 (i)/(ii)): A does UR8 + UL8, B LL8 (P); F1 A × 2; UL8 → B; F2 B × 1; tariff 2P; LL8 removed and C LR8 added — in ONE save or
       C first then LL8 removed: the same invoices and units (W19: 15,000,000 vs 25,000,000 — the hp cover depended on the order); F2's unit of LL8 (nobody
       does it) is billed by F2, warned on F2 and the automatic invoice; C's LR8 is on the automatic invoice at 2P.
       W23 (P1' «فقط دندان خودش»): F1's unit of UL8 is an orphan too (B does UL8 with his own recorded unit P on the automatic invoice; W20: F1's unit
       covered it): F1 2P + F2 P + B's UL8 P + C's LR8 2P = 6P, the same in one save or two, F1 warned as well */
    await blk(async () => { const R = []; if (!dC) throw new Error('W20-1 needs a third doctor');
      try { for (const two of [false, true]) { T0(); TB(100000); TC(200000); const id = await mk('آزمایشی ترتیب بازبین ' + two); await h.must('surgery', 'surgSave', surgQ(id));
          apply3(id, { UR8: 'A', UL8: 'A', LL8: 'B' }); await trig(id); const f1 = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 2)], note: 'F1' }); await trig(id);
          apply3(id, { UR8: 'A', UL8: 'B', LL8: 'B' }); await trig(id); const f2 = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dB), 1)], note: 'F2' }); await trig(id);
          TT(2, 900000); if (two) { apply3(id, { UR8: 'A', UL8: 'B', LL8: 'B', LR8: 'C' }); await trig(id); }
          apply3(id, { UR8: 'A', UL8: 'B', LR8: 'C' }); await trig(id); const t1 = tot(id), x1 = xA3(id), u1 = UT3(id); await trig(id);
          const aC = (autoOf(id)[0] || { lines: [] }).lines.filter(l => l.svc === E.id && NM3(l.payee) === 'C').map(l => l.amt).join();
          R.push({ two, f: !!(f1.ok && f2.ok), t1, x1, u1, aC, st: xA3(id) === x1 && tot(id) === t1, w2: fW(id, f2.id).some(t => P2W.test(t) && /LL8/.test(t)), w1f: fW(id, f1.id), wa: AWa(id).some(t => P2W.test(t) && t.includes(faN(P))) }); T0(); TB0(); TC0(); }
        ok(R.every(r => r.f && r.st && r.w2 && r.wa && r.w1f.some(t => ORF.test(t) && /UL8/.test(t)) && r.aC === String(2 * P) && r.t1.split('/')[0] === String(6 * P)) && R[0].x1 === R[1].x1 && R[0].u1 === R[1].u1 && R[0].t1 === R[1].t1,
          'W20-1 (P2/P3) / W23 P1\': one save == two saves (' + 6 * P + '), each held unit of a tooth its work no longer does is billed by its form, warned on the form and the automatic invoice', R);
      } finally { T0(); TB0(); TC0(); }
    });
    /* W20-2 (P3, permanent seeded property test): random sessions (teeth UR8 UL8 LL8 LR8 UR7, assistants A B C), forms holding some units, a tariff rise,
       then the final state reached in ONE save or through random intermediate saves (a tooth done at the start and at the end is never taken out on the way:
       W9 — a tooth taken out and done again later is a new tooth at today's tariff) — the invoices (amount, share, person, by form) and the ledger (person,
       amount, share, holder) are identical, and every done tooth is billed */
    const rng = sd => () => { sd |= 0; sd = sd + 0x6D2B79F5 | 0; let t = Math.imul(sd ^ sd >>> 15, 1 | sd); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const TS5 = ['UR8', 'UL8', 'LL8', 'LR8', 'UR7'], PS3 = ['A', 'B', 'C'], PD3 = () => ({ A: dA, B: dB, C: dC });
    const genS = seed => { const r = rng(seed), pick = a => a[Math.floor(r() * a.length)], S0 = {}; TS5.forEach(t => { if (r() < 0.6) S0[t] = pick(PS3); }); if (!Object.keys(S0).length) S0.UR8 = 'A';
      const cnt = p => Object.values(S0).filter(x => x === p).length, forms = PS3.filter(p => cnt(p) && r() < 0.6).map(p => ({ p, q: 1 + Math.floor(r() * cnt(p)) })); if (!forms.length) forms.push({ p: S0[Object.keys(S0)[0]], q: 1 });
      const S1 = {}; TS5.forEach(t => { if (S0[t]) { if (r() < 0.75) S1[t] = pick(PS3); } else if (r() < 0.35) S1[t] = pick(PS3); }); if (!Object.keys(S1).length) S1[Object.keys(S0)[0]] = pick(PS3);
      const mids = [], nm = 1 + Math.floor(r() * 2); for (let i = 0; i < nm; i++) { const M = {}; TS5.forEach(t => { const a = S0[t], b = S1[t]; if (a && b) M[t] = pick(PS3); else if ((a || b) && r() < 0.5) M[t] = pick(PS3); }); if (!Object.keys(M).length) Object.assign(M, S1); mids.push(M); }
      return { S0, forms, S1, mids }; };
    const snapS = (id, FN) => { const fn = x => FN[x] || (x === 'a' || x === 'c' ? x : 'x');
      const inv = live(id).map(v => (v.by === 'خودکار' ? 'AUTO' : FN[v.id] || '?') + ':' + v.lines.filter(l => l.svc === E.id).map(l => [l.qty, l.amt, l.fee, NM3(l.payee)].join(',')).sort().join(';')).sort().join(' | ');
      const lg = h.sql(`select amt, fee, h, payee from wk_unit where plan='${id}' and svc='${E.id}' and n>=1`).map(u => [NM3(u.payee), u.amt, u.fee, fn(String(u.h || '').replace(/^f:/, '').split('#')[0])].join(':')).sort().join(' ');
      const bq = live(id).flatMap(v => v.lines).filter(l => l.svc === E.id).reduce((a, l) => a + Number(l.qty), 0); return { inv, lg, bq }; };
    const runS = async (sc, multi, tag) => { T0(); TB(100000); TC(200000); const id = await mk('آزمایشی ترتیب تصادفی ' + tag); await h.must('surgery', 'surgSave', surgQ(id)); apply3(id, sc.S0); await trig(id); const FN = {};
      for (const fm of sc.forms) { const e = await exOf(id, PD3()[fm.p]), r = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, fm.q)], note: 'F' + fm.p }); if (!r.ok) throw new Error('form ' + fm.p + ' ' + r.error); FN[r.id] = 'F' + fm.p; await trig(id); }
      TT(2, 900000); TB(300000); TC(400000); if (multi) for (const M of sc.mids) { apply3(id, M); await trig(id); }
      apply3(id, sc.S1); await trig(id); await trig(id); return Object.assign(snapS(id, FN), { done: Object.keys(sc.S1).length }); };
    await blk(async () => { const R = []; if (!dC) throw new Error('W20-2 needs a third doctor');
      try { for (const seed of [2, 3, 4, 7, 8, 11, 18, 25]) { const sc = genS(seed), a = await runS(sc, false, seed + 'a'), b = await runS(sc, true, seed + 'b');
          R.push({ seed, ok: a.inv === b.inv && a.lg === b.lg && a.bq >= a.done, sc, a, b }); T0(); TB0(); TC0(); }
        ok(R.every(r => r.ok), 'W20-2 (P3 property, 8 seeds): one save == several saves — identical invoices, shares and ledger; every done tooth billed', R.filter(r => !r.ok));
      } finally { T0(); TB0(); TC0(); }
    });
    /* W20-3 (P2): A does UR8 + UL8 (P); F A × 2; UL8 taken out (nobody does it) — F keeps billing 2P, warned; a list re-save of F unchanged is accepted (it
       keeps the extra unit, adds none); F lowered to A × 1 is accepted (P, the warning gone); raising it again to A × 2 (a NEW unit of a tooth nobody does) is refused */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی واحد بی‌دندان'); await h.must('surgery', 'surgSave', surgQ(id)); apply3(id, { UR8: 'A', UL8: 'A' }); await trig(id);
        const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 2)], note: 'F' }); await trig(id); apply3(id, { UR8: 'A' }); await trig(id);
        const t0 = amt(id), w0 = fW(id, F.id).some(t => P2W.test(t)), wa0 = AWa(id).some(t => P2W.test(t)) || !autoOf(id).length;
        const F1 = live(id).find(v => v.id === F.id), r1 = await accSave({ id: F.id, no: F1.no, day: h.today(), plan: id, lines: stL(F1), note: 'دوباره' }); await trig(id); const t1 = amt(id);
        const F2 = live(id).find(v => v.id === F.id), L2 = stL(F2); L2[0].qty = 1; L2[0].amtFix = undefined; const r2 = await accSave({ id: F.id, no: F2.no, day: h.today(), plan: id, lines: L2, note: 'کم' }); await trig(id);
        const t2 = amt(id), w2 = fW(id, F.id).some(t => P2W.test(t)), F3 = live(id).find(v => v.id === F.id), L3 = stL(F3); L3[0].qty = 2; L3[0].amtFix = undefined;
        const r3 = await accSave({ id: F.id, no: F3.no, day: h.today(), plan: id, lines: L3, note: 'زیاد' }); await trig(id);
        ok(F.ok && t0 === 2 * P && w0 && wa0 && r1.ok && t1 === 2 * P && r2.ok && t2 === P && !w2 && r3.ok === false && amt(id) === P && (await once(id)).ok,
          'W20-3 (P2): a held unit of a tooth nobody does stays billed by its form (warned); a re-save keeping it is accepted, lowering it is accepted, adding a new one is refused', { t0, w0, wa0, r1: r1.ok || r1.error, t1, r2: r2.ok || r2.error, t2, w2, r3: r3.ok || r3.error });
      } finally { T0(); }
    });
    /* W20-4 (P4): A does UR8 (P, recorded); tariff 2P; A also does UL8 (not yet recorded); a form A × 2 with a TYPED price 3P — the ledger records UL8 at
       today's 2P (never the typed 3P); after a void the automatic invoice bills the ledger: P + 2P */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی مبلغ تایپی واحد تازه'); await h.must('surgery', 'surgSave', surgQ(id)); apply3(id, { UR8: 'A' }); await trig(id); TT(2, 900000); apply3(id, { UR8: 'A', UL8: 'A' });
        const e = await exOf(id, dA), F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 2, { price: 3 * P, amtFix: undefined })], note: 'تایپی' }); await trig(id);
        const lu = h.sql(`select amt from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1 order by amt`).map(u => u.amt).join();
        const v = await h.call('accountant', 'finInvVoid', { iid: F.id, note: 'آزمون', by: 'حسابدار تست' }); await trig(id);
        ok(F.ok && lu === [P, 2 * P].join() && v.ok && amt(id) === 3 * P, 'W20-4 (P4): a typed amount on a form line never becomes the recorded amount of a new unit (today\'s ' + 2 * P + '); after a void the automatic invoice bills ' + 3 * P, { F: F.ok || F.error, lu, a: amt(id) });
      } finally { T0(); }
    });
    /* W20-5 (P5): a form line A × 1 with a TYPED share 300,000; A's share in the table rises to 900,000; a list / Excel re-save of the unchanged line (no
       feeFix sent) keeps the amount and the share 300,000 exactly (before W20: today's table, 900,000) */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی سهم تایپی'); await h.must('surgery', 'surgSave', surgQ(id)); apply3(id, { UR8: 'A' }); await trig(id);
        const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1, { feeFix: 300000 })], note: 'سهم' }); await trig(id); const f0 = fx(id, F.id);
        TT(1, 900000); const FS = live(id).find(v => v.id === F.id), r = await accSave({ id: F.id, no: FS.no, day: h.today(), plan: id, lines: stL(FS), note: 'دوباره' }); await trig(id); const f1 = fx(id, F.id);
        ok(F.ok && f0 === '1,' + P + ',300000,A' && r.ok && f1 === f0, 'W20-5 (P5): a list re-save of an unchanged line keeps its amount and share (300,000), whatever the table says now', { f0, f1, r: r.ok || r.error });
      } finally { T0(); }
    });
    /* W20-6 (P6): the implant UR6's brand is Korean; a form holds its line; the session changes the brand to Italian — the form line is not changed, the form,
       the automatic invoice and finSuggest (wkSvcW) say so (old → new, the difference); re-saving the line with the work's new service clears it */
    await blk(async () => {
      try { const setB = (id, t, g, b) => { const gg = sesOf(id), z = gg.sessions[gg.sessions.length - 1]; z.savedAt = z.savedAt || z.at; z.imp[t] = Object.assign({}, z.imp[t], { g, b }); putSurg(id, gg); };
        const id = await mk('آزمایشی برند عوض'); await h.must('surgery', 'surgSave', surgQ(id)); setB(id, 'UR6', 'ko', 'IZEN'); await trig(id);
        const e = (await sug(id)).find(l => l.wk && /UR6/.test(l.wk)), F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'F' }); await trig(id); const L0 = J(live(id).find(v => v.id === F.id).lines);
        setB(id, 'UR6', 'it', 'Megagen'); await trig(id); const e1 = (await sug(id)).find(l => l.wk && /UR6/.test(l.wk)), SG = await h.call('accountant', 'finSuggest', { id, day: h.today() });
        const L1 = J(live(id).find(v => v.id === F.id).lines), w1 = fW(id, F.id).some(t => /خدمتِ این کار در جلسه/.test(t)), wa = AWa(id).some(t => /خدمتِ این کار در جلسه/.test(t)), ws = (SG.wkSvcW || []).some(z => z.inv === F.id);
        const FS = live(id).find(v => v.id === F.id), r = await accSave({ id: F.id, no: FS.no, day: h.today(), plan: id, lines: [Object.assign(nL(e1, 1), { wkl: FS.lines[0].wkl })], note: 'برند' }); await trig(id);
        const SG2 = await h.call('accountant', 'finSuggest', { id, day: h.today() }), w2 = fW(id, F.id).some(t => /خدمتِ این کار در جلسه/.test(t)) || (SG2.wkSvcW || []).length;
        ok(F.ok && e1 && e1.svc !== e.svc && L1 === L0 && w1 && wa && ws && r.ok && !w2, 'W20-6 (P6): a held implant whose brand changed — the line unchanged, warned on the form, the automatic invoice and finSuggest; cleared by re-saving with the new service', { w1, wa, ws, r: r.ok || r.error, w2, s0: e && e.svc, s1: e1 && e1.svc });
      } finally { }
    });
    /* ===== W21 (verifier round 20) ===== */
    /* W21-1 (P3): A does UR8 (P / 500,000); F holds A × 1; tariff 2P / 900,000; final state A does UL8 only — in ONE save, through {UR8, UL8}, or with UL8 first
       given to B: F's held unit stands for UL8 (the tooth of A's latest unheld unit, which goes) — 5,000,000 / 500,000 every way, no warning, the same
       invoices (W20: 15,000,000 / 1,400,000 through {UR8, UL8}); W22: through {UR8, UL8} the ledger also KEEPS UL8's recorded unit (2P / 900,000), set aside
       while F stands for it, so a later void bills that recorded amount (W22-1..3). And A ending with UL8 + LL8, through either tooth first: the same money (P + 2P).
       W23 (P1' «فقط دندان خودش», replaces W21 / W22): F's unit stands only for UR8 — an orphan (billed by F, warned); UL8 is billed on the automatic
       invoice at its recorded 2P / 900,000 (through {UR8, UL8}; via B it follows its tooth back to A with its recorded 2P and A's share 900,000) or new
       at today's 2P (one save): P + 2P / 1,400,000 every way, the same invoices and ledger; with UL8 + LL8: P + 2P + 2P / 2,300,000 every way */
    await blk(async () => { const R = [];
      try { for (const [path, fin] of [['one', { UL8: 'A' }], ['two', { UL8: 'A' }], ['sib', { UL8: 'A' }], ['one', { UL8: 'A', LL8: 'A' }], ['ul', { UL8: 'A', LL8: 'A' }], ['ll', { UL8: 'A', LL8: 'A' }]]) {
          T0(); TB(100000); const id = await mk('آزمایشی ترتیب دندان یدکی ' + path + Object.keys(fin).length); await h.must('surgery', 'surgSave', surgQ(id));
          apply3(id, { UR8: 'A' }); await trig(id); const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }); await trig(id);
          TT(2, 900000); TB(300000);
          if (path === 'two') { apply3(id, { UR8: 'A', UL8: 'A' }); await trig(id); } if (path === 'sib') { apply3(id, { UR8: 'A', UL8: 'B' }); await trig(id); }
          if (path === 'ul') { apply3(id, { UR8: 'A', UL8: 'A' }); await trig(id); } if (path === 'll') { apply3(id, { UR8: 'A', LL8: 'A' }); await trig(id); }
          apply3(id, fin); await trig(id); await trig(id);
          R.push({ path, n: Object.keys(fin).length, F: F.ok || F.error, t: tot(id), x: xA3(id), u: h.sql(`select amt, fee, payee from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1`).map(u => NM3(u.payee) + ':' + u.amt + ':' + u.fee).sort().join(),
            w: fW(id, F.id).filter(t => ORF.test(t)).length + AWa(id).filter(t => ORF.test(t)).length, once: (await onceO(id, 1)).ok }); T0(); TB0(); }
        const one = R.filter(r => r.n === 1), two = R.filter(r => r.n === 2);
        ok(R.every(r => r.F === true && r.w === 2 && r.once) && one.every(r => r.t === 3 * P + '/1400000' && r.x === one[0].x && r.u === one[0].u) && one[0].u === ['A:' + P + ':500000', 'A:' + 2 * P + ':900000'].sort().join()
          && two.every(r => r.t === 5 * P + '/2300000' && r.x === two[0].x && r.u === two[0].u),
          'W21-1 (P3) / W23 P1\': F\'s unit stays UR8\'s (orphan, warned) — one save == two saves == via a sibling (' + 3 * P + '), and A with two teeth either way (' + 5 * P + ')', R);
      } finally { T0(); TB0(); }
    });
    /* W21-2 (P2 amount): A does UR8 + UL8 (P); F A × 2 with a TYPED price 3P (30,000,000); UL8 taken out — the form and the automatic invoice say the patient
       pays 15,000,000 too much (what F's line bills for that unit), not the ledger's 5,000,000; lowering F to A × 1 removes exactly that. Untyped control: P */
    await blk(async () => { const R = {};
      try { for (const ty of [true, false]) { T0(); const id = await mk('آزمایشی مبلغ هشدار یتیم ' + ty); await h.must('surgery', 'surgSave', surgQ(id)); apply3(id, { UR8: 'A', UL8: 'A' }); await trig(id);
          const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 2, ty ? { price: 3 * P, amtFix: undefined } : {})], note: 'F' }); await trig(id);
          apply3(id, { UR8: 'A' }); await trig(id); const a0 = amt(id), ex = ty ? 3 * P : P, has = t => P2W.test(t) && t.includes(faN(ex) + ' تومان بیشتر');
          const wf = fW(id, F.id).some(has), wa = AWa(id).some(has) || false, FS = live(id).find(v => v.id === F.id), L = stL(FS); L[0].qty = 1; L[0].amtFix = undefined; if (!ty) L[0].price = undefined;
          const r = await accSave({ id: F.id, no: FS.no, day: h.today(), plan: id, lines: L, note: 'کم' }); await trig(id);
          R[ty ? 'typed' : 'plain'] = { F: F.ok || F.error, a0, wf, wa, aw: AWa(id), r: r.ok || r.error, drop: a0 - amt(id), ex }; }
        ok(Object.values(R).every(z => z.F === true && z.wf && z.r === true && z.drop === z.ex) && R.typed.a0 === 6 * P && R.plain.a0 === 2 * P,
          'W21-2 (P2): the warning states what the form line bills for the extra unit (typed 3P: ' + 3 * P + '; plain: ' + P + '), and lowering the line removes exactly that', R);
      } finally { T0(); }
    });
    /* W21-3 (finInvSave, verifier round 20 M1): A does UR8 + UL8 (P); F A × 1 holds one tooth's unit, the automatic invoice the other; that tooth (F's) is taken
       out — F's unit now stands for the remaining tooth (the automatic invoice's unit goes): P in all, no warning; raising F to A × 2 asks for a unit no tooth
       is done for — refused, the message counting this form's unit (1 of 1 free, the form held 1 before).
       W23 (P1' «فقط دندان خودش»; fixes the W20 «too strict» finInvSave check): F's unit stays its own tooth's — an orphan (billed by F, warned), the
       remaining tooth on the automatic invoice: 2P. Raising F to A × 2 takes the free done tooth while keeping the orphan — the number of F's orphans
       does not grow: accepted (the automatic invoice gives that unit up, still 2P, the orphan still warned). Raising it to A × 3 asks for a unit no
       tooth is done for — refused, the message counting the free units */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی بازبین م۱ ثابت'); await h.must('surgery', 'surgSave', surgQ(id)); apply3(id, { UR8: 'A', UL8: 'A' }); await trig(id);
        const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }); await trig(id);
        const ht = (h.sql(`select tt, h from wk_unit where plan='${id}' and svc='${E.id}' and n>=1`).find(u => String(u.h || '').startsWith(F.id)) || {}).tt, other = ht === 'UR8' ? 'UL8' : 'UR8';
        apply3(id, { [other]: 'A' }); await trig(id); const a0 = amt(id), w0 = fW(id, F.id).concat(AWa(id)).filter(t => ORF.test(t)).length, fx0 = fx(id, F.id);
        const F1 = live(id).find(v => v.id === F.id), L = stL(F1); L[0].qty = 2; L[0].amtFix = undefined;
        const r = await accSave({ id: F.id, no: F1.no, day: h.today(), plan: id, lines: L, note: 'raise' }); await trig(id);
        const a1 = amt(id), fx1 = fx(id, F.id), na = autoOf(id).flatMap(v => v.lines).filter(l => l.svc === E.id).length, w1 = fW(id, F.id).some(t => ORF.test(t)), o1 = (await onceO(id, 1)).ok;
        const F2 = live(id).find(v => v.id === F.id), L3 = stL(F2); L3[0].qty = 3; L3[0].amtFix = undefined;
        const r3 = await accSave({ id: F.id, no: F2.no, day: h.today(), plan: id, lines: L3, note: 'raise 3' }); await trig(id);
        ok(F.ok && a0 === 2 * P && w0 === 2 && fx0 === '1,' + P + ',500000,A' && r.ok === true && a1 === 2 * P && fx1 === '2,' + 2 * P + ',1000000,A' && !na && w1 && o1
          && r3.ok === false && /بیشتر از تعداد آزاد|دندانش دیگر در این کار انجام نشده/.test(r3.error) && amt(id) === 2 * P && fx(id, F.id) === fx1,
          'W21-3 / W23: the form\'s held unit stays its own tooth\'s (orphan, warned, 2P in all); raising it to take the free done tooth is accepted (the orphan kept, still 2P); raising it beyond is refused', { a0, w0, fx0, r: r.ok || r.error, a1, fx1, na, w1, o1, r3: r3.ok || r3.error });
      } finally { T0(); }
    });
    /* ===== W22 (verifier round 21): the unheld unit a held unit stands in for (W21 step 3) is only set aside for that rebuild, never deleted from the
       ledger — so a later void, a line back to automatic or the tooth done again bill its recorded amount, whatever the order of the saves ===== */
    const vdF = async (id, F) => { const r = await h.call('accountant', 'finInvVoid', { iid: F.id, note: 'آزمون', by: 'حسابدار تست' }); await trig(id); return r && (r.ok || r.error); };
    const st22 = (id, F) => ({ t: tot(id), x: xA3(id), u: UT3(id), w: (F ? fW(id, F.id) : []).concat(AWa(id)).filter(t => ORF.test(t)).length });
    /* W23 (P1' «فقط دندان خودش», replaces the W21 / W22 «stand for / set aside»): F's unit stays its own tooth's — an orphan while its tooth is not
       done (billed by F, warned); every done tooth is billed on its own at its recorded amount; nothing is set aside, so the ledger and the money are the
       same whatever the order, and a void of F removes exactly the orphan */
    /* W22-1 (rv21 t-x): A does UL8 (P / 500,000); F holds A × 1; tariff 2P / 900,000; A does UL8 + UR8 (UR8 recorded 2P / 900,000); tariff 3P / 1,300,000;
       final state A does UR8 only and F voided — UL8 out first then the void, or the void first: both 2P / 900,000 (W21: 3P / 1,300,000 after the first order) */
    await blk(async () => { const R = {};
      try { for (const ord of ['shrinkFirst', 'voidFirst']) { T0(); const id = await mk('آزمایشی کنار گذاشتن ' + ord); await h.must('surgery', 'surgSave', surgQ(id));
          apply3(id, { UL8: 'A' }); await trig(id); const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }); await trig(id);
          TT(2, 900000); apply3(id, { UL8: 'A', UR8: 'A' }); await trig(id); const s1 = st22(id, F); TT(3, 1300000); let mid, v;
          if (ord === 'shrinkFirst') { apply3(id, { UR8: 'A' }); await trig(id); mid = st22(id, F); v = await vdF(id, F); }
          else { v = await vdF(id, F); mid = st22(id); apply3(id, { UR8: 'A' }); await trig(id); }
          await trig(id); R[ord] = { F: F.ok || F.error, v, s1, mid, fin: st22(id), once: (await once(id)).ok }; }
        ok(Object.values(R).every(z => z.F === true && z.v === true && z.s1.t === 3 * P + '/1400000' && z.fin.t === 2 * P + '/900000' && !z.fin.w && z.once) && R.shrinkFirst.fin.u === R.voidFirst.fin.u
          && R.shrinkFirst.mid.t === 3 * P + '/1400000' && R.shrinkFirst.mid.w === 2,
          'W22-1 (P3) / W23: UR8 keeps its recorded ' + 2 * P + ' / 900,000 while F\'s unit of UL8 is an orphan (' + 3 * P + ', warned) and after the void — the same in either order', R);
      } finally { T0(); }
    });
    /* W22-2 (rv21 t-r): A does UR8 (P); F holds A × 1; tariff 2P / 900,000; A does UR8 + UL8 (UL8 recorded 2P / 900,000). alpha: A does UL8 (F stands for it; UL8's
       recorded unit stays in the ledger), tariff 3P, F voided; beta: F voided first, then UL8; gamma: no form — all 2P / 900,000 and the same ledger. direct
       (UL8 never recorded: A goes UR8 → UL8 in one save) stays today's tariff 3P / 1,300,000 (a tooth with no recorded unit) */
    await blk(async () => { const R = {};
      try { for (const path of ['alpha', 'beta', 'gamma', 'direct']) { T0(); const id = await mk('آزمایشی کنار گذاشتن ' + path); await h.must('surgery', 'surgSave', surgQ(id));
          apply3(id, { UR8: 'A' }); await trig(id); let F = null; if (path !== 'gamma') { F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }); await trig(id); }
          TT(2, 900000); const s = {}; if (path !== 'direct') { apply3(id, { UR8: 'A', UL8: 'A' }); await trig(id); }
          if (path === 'beta') s.v = await vdF(id, F);
          apply3(id, { UL8: 'A' }); await trig(id); s.ul8 = st22(id, F); s.led = UT3(id); TT(3, 1300000); await trig(id);
          if (path === 'alpha' || path === 'direct') s.v = await vdF(id, F);
          R[path] = Object.assign(s, { fin: st22(id), once: (await once(id)).ok }); }
        ok(['alpha', 'beta', 'gamma', 'direct'].every(k => R[k].fin.t === 2 * P + '/900000' && R[k].fin.u === R.gamma.fin.u && R[k].once && !R[k].fin.w)
          && ['alpha', 'direct'].every(k => R[k].ul8.t === 3 * P + '/1400000' && R[k].ul8.w === 2 && R[k].led === R.alpha.led) && R.alpha.led.includes('A:UL8:' + 2 * P + ':900000'),
          'W22-2 (P3 / void restore) / W23: alpha == beta == gamma == direct (' + 2 * P + ' / 900,000: UL8 recorded at ' + 2 * P + ' whichever way it was reached; F\'s orphan ' + P + ' until the void)', R);
      } finally { T0(); }
    });
    /* W22-3 (rv21 t-a X1 / X4b): A does UR8 (P); F holds A × 1; tariff 2P; A does UR8 + UL8 (UL8 2P / 900,000); tariff 3P. transient: A does UL8 only, then
       UR8 + UL8 again — UL8 keeps 2P / 900,000 (total 3P / 1,400,000, as without the brief removal); a void after either: the same; X4b: the void right after
       A does UL8 only bills UL8's recorded 2P / 900,000 (W21: 3P / 1,300,000) */
    await blk(async () => { const R = {};
      try { for (const tr of [false, true]) { T0(); const id = await mk('آزمایشی کنار گذاشتن موقت ' + tr); await h.must('surgery', 'surgSave', surgQ(id));
          apply3(id, { UR8: 'A' }); await trig(id); const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }); await trig(id);
          TT(2, 900000); apply3(id, { UR8: 'A', UL8: 'A' }); await trig(id); TT(3, 1300000); let s2 = null; if (tr) { apply3(id, { UL8: 'A' }); await trig(id); s2 = st22(id, F); }
          apply3(id, { UR8: 'A', UL8: 'A' }); await trig(id); await trig(id); const fin = st22(id, F), v = await vdF(id, F);
          R[tr ? 'transient' : 'direct'] = { F: F.ok || F.error, s2, fin, v, void: st22(id), once: (await once(id)).ok }; }
        { T0(); const id = await mk('آزمایشی کنار گذاشتن ابطال'); await h.must('surgery', 'surgSave', surgQ(id));
          apply3(id, { UR8: 'A' }); await trig(id); const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }); await trig(id);
          TT(2, 900000); apply3(id, { UR8: 'A', UL8: 'A' }); await trig(id); TT(3, 1300000); apply3(id, { UL8: 'A' }); await trig(id); const s2 = st22(id, F);
          const v = await vdF(id, F); R.x4b = { s2, v, fin: st22(id), once: (await once(id)).ok }; }
        const T = 3 * P + '/1400000';
        ok(R.direct.fin.t === T && R.transient.fin.t === T && R.transient.fin.u === R.direct.fin.u && R.direct.void.t === T && R.transient.void.t === T && !R.transient.fin.w
          && R.transient.s2.t === T && R.transient.s2.w === 2 && R.x4b.s2.t === T && R.x4b.s2.w === 2 && R.x4b.fin.t === 2 * P + '/900000' && R.x4b.v === true && ['direct', 'transient', 'x4b'].every(k => R[k].once),
          'W22-3 / W23: a brief removal of F\'s tooth leaves UL8 at its recorded ' + 2 * P + ' (F\'s orphan warned, total ' + 3 * P + '); a void right after bills UL8\'s recorded ' + 2 * P + ' / 900,000', R);
      } finally { T0(); }
    });
    /* ===== W23 (owner policy P1' «فقط دندان خودش», decided 2026-12-11): a unit a person's form line or free mark holds stands ONLY for its own recorded
       tooth in its own work — never for another tooth, never for a sibling's tooth, never sets aside or displaces another recorded unit ===== */
    /* W23-1 (verifier round 22: rv22 t-z / t-s / s3 — each failed on W22, the money depended on the save path). z: A UR8 (P / 500,000), F A × 1; tariff
       2P / 900,000, A adds UL8; tariff 3P / 1,300,000, A adds LL8; final A does UL8 + LL8 — directly, or with UL8 first given to B and back: F's orphan P +
       UL8's recorded 2P + LL8's recorded 3P (6P / 2,700,000) both ways (W22: 15,000,000 vs 20,000,000). s: A UR8, F A × 1; tariff 2P (B 300,000); A adds
       UL8 (two) or B does UL8 (sib); A does UL8 only; tariff 3P; F voided — UL8's recorded 2P / 900,000 both ways (W22 sib: B's unit lost, 3P). s3: the same
       with UL8 first A's, tariff 3P before B takes UL8 (viaB) or not (direct) — 2P / 900,000 both ways (W22 viaB: 3P). The ledger is the same on each pair */
    await blk(async () => { const R = {};
      try { for (const path of ['z-direct', 'z-move', 's-two', 's-sib', 's3-direct', 's3-viaB']) { T0(); TB(path[0] === 'z' ? 300000 : 100000); const id = await mk('آزمایشی دندان خودش ' + path); await h.must('surgery', 'surgSave', surgQ(id));
          apply3(id, { UR8: 'A' }); await trig(id); const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }); await trig(id); let v = null, mid = null;
          if (path[0] === 'z') { TT(2, 900000); apply3(id, { UR8: 'A', UL8: 'A' }); await trig(id); TT(3, 1300000); apply3(id, { UR8: 'A', UL8: 'A', LL8: 'A' }); await trig(id);
            if (path === 'z-move') { apply3(id, { UR8: 'A', UL8: 'B', LL8: 'A' }); await trig(id); mid = st22(id, F); apply3(id, { UR8: 'A', UL8: 'A', LL8: 'A' }); await trig(id); }
            apply3(id, { UL8: 'A', LL8: 'A' }); await trig(id); await trig(id); }
          if (path[0] === 's' && path[1] === '-') { TT(2, 900000); TB(300000); apply3(id, path === 's-two' ? { UR8: 'A', UL8: 'A' } : { UR8: 'A', UL8: 'B' }); await trig(id); mid = st22(id, F);
            apply3(id, { UL8: 'A' }); await trig(id); TT(3, 1300000); TB(700000); v = await vdF(id, F); }
          if (path[1] === '3') { TT(2, 900000); TB(300000); apply3(id, { UR8: 'A', UL8: 'A' }); await trig(id); TT(3, 1300000); TB(700000);
            if (path === 's3-viaB') { apply3(id, { UR8: 'A', UL8: 'B' }); await trig(id); mid = st22(id, F); }
            apply3(id, { UL8: 'A' }); await trig(id); v = await vdF(id, F); }
          R[path] = { F: F.ok || F.error, v, mid, fin: st22(id, F.ok && path[0] === 'z' ? F : null), led: UT3(id), once: path[0] === 'z' ? (await onceO(id, 1)).ok : (await once(id)).ok }; T0(); TB0(); }
        const eq = (a, b) => R[a].fin.t === R[b].fin.t && R[a].fin.x === R[b].fin.x && R[a].led === R[b].led;
        ok(Object.values(R).every(z => z.F === true && z.once && (z.v === null || z.v === true)) && eq('z-direct', 'z-move') && R['z-direct'].fin.t === 6 * P + '/2700000' && R['z-direct'].fin.w === 2
          && eq('s-two', 's-sib') && R['s-two'].fin.t === 2 * P + '/900000' && eq('s3-direct', 's3-viaB') && R['s3-direct'].fin.t === 2 * P + '/900000' && !R['s-two'].fin.w && !R['s3-direct'].fin.w,
          'W23-1 (rv22 t-z / t-s / s3): the same final state gives the same money and ledger whichever way it was reached (z ' + 6 * P + ', s / s3 ' + 2 * P + ' / 900,000)', R);
      } finally { T0(); TB0(); }
    });
    /* W23-2 (P3, permanent seeded property test, same tariff throughout): random sessions as W20-2, forms with or without a TYPED price, at least one
       sibling round-trip (a held or unheld tooth given to another assistant and back), random intermediate states (tooth corrections, teeth taken out and
       done again, orphans created and repaired) and voids of some forms — in the multi-save path each void happens at a random point on the way, in the
       one-save path after the final state. The invoices (amount, share, person, by form), the ledger (person, amount, share, holder) and the orphan count are
       identical; every done tooth is billed */
    const genS2 = seed => { const r = rng(seed * 7919 + 13), pick = a => a[Math.floor(r() * a.length)], S0 = {}; TS5.forEach(t => { if (r() < 0.6) S0[t] = pick(PS3); }); if (!Object.keys(S0).length) S0.UR8 = 'A';
      const cnt = p => Object.values(S0).filter(x => x === p).length, forms = PS3.filter(p => cnt(p) && r() < 0.7).map(p => ({ p, q: 1 + Math.floor(r() * cnt(p)), ty: r() < 0.35 })); if (!forms.length) forms.push({ p: S0[Object.keys(S0)[0]], q: 1, ty: false });
      const S1 = {}; TS5.forEach(t => { if (S0[t]) { if (r() < 0.75) S1[t] = r() < 0.5 ? S0[t] : pick(PS3); } else if (r() < 0.35) S1[t] = pick(PS3); }); if (!Object.keys(S1).length) S1[Object.keys(S0)[0]] = S0[Object.keys(S0)[0]];
      const mids = [], nm = 2 + Math.floor(r() * 2); for (let i = 0; i < nm; i++) { const M = {}; TS5.forEach(t => { if (r() < 0.6) M[t] = pick(PS3); }); if (!Object.keys(M).length) Object.assign(M, S0); mids.push(M); }
      const both = TS5.filter(t => S0[t] && S1[t]); if (both.length) { const t = pick(both); S1[t] = S0[t]; mids[0][t] = PS3.filter(p => p !== S0[t])[Math.floor(r() * 2)]; mids[nm - 1][t] = S0[t]; }
      const voids = forms.map((f, i) => r() < 0.4 ? { i, at: Math.floor(r() * (nm + 1)) } : null).filter(Boolean); return { S0, forms, S1, mids, voids }; };
    const runS2 = async (sc, multi, tag) => { T0(); TB(100000); TC(200000); const id = await mk('آزمایشی ترتیب تصادفی ثابت ' + tag); await h.must('surgery', 'surgSave', surgQ(id)); apply3(id, sc.S0); await trig(id); const FN = {}, FI = [];
      for (const fm of sc.forms) { const e = await exOf(id, PD3()[fm.p]), r = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, fm.q, fm.ty ? { price: 3 * P, amtFix: undefined } : {})], note: 'F' + fm.p }); if (!r.ok) throw new Error('form ' + fm.p + ' ' + r.error); FN[r.id] = 'F' + fm.p; FI.push(r.id); await trig(id); }
      const vd = async at => { for (const z of sc.voids) if (at === null || z.at === at) { const r = await h.call('accountant', 'finInvVoid', { iid: FI[z.i], note: 'آزمون', by: 'حسابدار تست' }); if (!r.ok) throw new Error('void ' + r.error); await trig(id); } };
      if (multi) for (let i = 0; i < sc.mids.length; i++) { await vd(i); apply3(id, sc.mids[i]); await trig(id); }
      apply3(id, sc.S1); await trig(id); await vd(multi ? sc.mids.length : null); await trig(id);
      const o = await once(id); return Object.assign(snapS(id, FN), { done: Object.keys(sc.S1).length, orf: o.bad.reduce((a, b) => a + b[2] + b[3] - b[1], 0), under: o.bad.some(b => b[2] + b[3] < b[1]) }); };
    await blk(async () => { const R = []; if (!dC) throw new Error('W23-2 needs a third doctor');
      try { for (const seed of [1, 5, 6, 9, 12, 14, 21, 30]) { const sc = genS2(seed), a = await runS2(sc, false, seed + 'a'), b = await runS2(sc, true, seed + 'b');
          R.push({ seed, ok: a.inv === b.inv && a.lg === b.lg && a.orf === b.orf && !a.under && !b.under && a.bq >= a.done, sc, a, b }); T0(); TB0(); TC0(); }
        ok(R.every(r => r.ok), 'W23-2 (P3 property, same tariff, 8 seeds: round-trips, corrections, orphans, voids, typed prices): one save == several saves — identical invoices, shares, ledger and orphans; every done tooth billed', R.filter(r => !r.ok));
      } finally { T0(); TB0(); TC0(); }
    });
    /* W23-3 (requirement 2 with P1'): A UR8 (P); tariff 2P; the EXT service row deactivated; A also does UL8 — the new tooth is NOT billed (no active row),
       a lasting warning names it; UR8's recorded unit keeps P on the automatic invoice; reactivated — UL8 billed at today's 2P, UR8 still P */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی خدمت غیرفعال دندان خودش'); await h.must('surgery', 'surgSave', surgQ(id)); apply3(id, { UR8: 'A' }); await trig(id); TT(2, 900000);
        h.sql(`update fin_svc set active=0 where id='${E.id}'`); apply3(id, { UR8: 'A', UL8: 'A' }); await trig(id); const t1 = amt(id), u1 = UT3(id), w1 = AWa(id);
        h.sql(`update fin_svc set active=1 where id='${E.id}'`); await trig(id); const t2 = amt(id), u2 = UT3(id);
        ok(t1 === P && u1 === 'A:UR8:' + P + ':500000' && w1.length > 0 && t2 === 3 * P && u2 === ['A:UL8:' + 2 * P + ':900000', 'A:UR8:' + P + ':500000'].sort().join() && (await once(id)).ok,
          'W23-3: a deactivated service never bills a new tooth (warned), the recorded tooth keeps ' + P + '; reactivated — the new tooth today\'s ' + 2 * P, { t1, u1, w1, t2, u2 });
      } finally { h.sql(`update fin_svc set active=1 where id='${E.id}'`); T0(); }
    });
    /* ===== W24 (verifier round 23) ===== */
    /* W24-1 (rv23 s2 H1 vs H1b; P3 / one source of truth): A does EXT UR8 in session 1 (P / 500,000), form F holds A × 1; tariff 2P / 900,000.
       H1: a twin session 2 of the day — A does UR8 there too (the automatic invoice records it at 2P); session 1 then drops UR8, so F's held unit is that
       tooth (identity cover) and session 2's duplicate unit goes; tariff 3P / 1,300,000; F voided. H1b: session 2 only ever does UR8 (never recorded),
       same tariffs, F voided. H1b: session 2's UR8 = F's recorded unit P / 500,000 (W23 billed 10,000,000 / 900,000, re-seeded from the automatic
       invoice's old record because the cover left session 2 without a ledger row). W25 (rv24 D1, ledger rule «a unit is never deleted because of another
       unit»): in H1 session 2's UR8 has ITS OWN record (2P / 900,000, the tariffs differ between the paths, so the histories differ) — the cover only stops
       billing it while F's unit stands for the tooth; after the void it bills its own 2P / 900,000. W26 (rv25 defect 0): in H1b the cover RECORDS session 2's
       UR8 at today's 2P / 900,000 (W24 / W25: only a marker, so the same final state at the same tariff left two ledgers) — H1 and H1b have the same
       ledger after the cover and both bill 2P / 900,000 after the void. W27 (verifier round 26, H1b — W25 and production parity): the cover's record of
       session 2's UR8 is the record of the SAME (A + EXT, UR8) the form's unit is — its P / 500,000, not today's tariff — so after the void H1b bills
       P / 500,000 (W26: 2P / 900,000, the tooth re-priced although it was recorded once); the order «void, then the move» bills the same (W27-2). H1 had
       a second recording of the tooth at 2P (A did it twice at the raised tariff) and keeps it: the histories differ. W28 (one tooth, one record — P3): in
       H1 session 2's UR8 is NOT a second recording — the tooth is already recorded (F's unit), so session 2's unit is that record (P / 500,000, A's own
       share), never today's 2P; H1 and H1b are the same ledger and money at every step after the cover and bill P / 500,000 after the void */
    await blk(async () => { const R = {}, tw = (z, ms) => { const t = JSON.parse(JSON.stringify(z)), at = new Date(Date.parse(z.at) + ms).toISOString(); t.at = at; t.savedAt = at; t.n = (Number(z.n) || 1) + 1; t.imp = {}; return t; };
      const ses2 = (id, s1, s2) => { const g = sesOf(id), z = g.sessions[g.sessions.length - (g.sessions.length > 1 ? 2 : 1)]; z.savedAt = z.savedAt || z.at;
        z.s = Object.assign({}, z.s, { ext: { sel: s1 } }); z.sa = { ext: dA.name }; delete z.st;
        if (g.sessions.length < 2) g.sessions.push(tw(z, 60000)); const y = g.sessions[g.sessions.length - 1]; y.s = { ext: { sel: s2 } }; y.sa = { ext: dA.name }; delete y.st; putSurg(id, g); };
      const UTW = id => h.sql(`select amt, fee, tt, payee from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1`).map(u => NM3(u.payee) + ':' + u.tt + ':' + u.amt + ':' + u.fee).sort().join();
      try { for (const path of ['H1', 'H1b']) { T0(); const id = await mk('آزمایشی ر۲۴ ' + path); await h.must('surgery', 'surgSave', surgQ(id));
          apply3(id, { UR8: 'A' }); await trig(id); const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }); await trig(id);
          TT(2, 900000); let mid = null; if (path === 'H1') { ses2(id, ['UR8'], ['UR8']); await trig(id); mid = { t: tot(id), u: UTW(id) }; }
          ses2(id, [], ['UR8']); await trig(id); const s2 = { t: tot(id), u: UTW(id) }; TT(3, 1300000); await trig(id);
          const v = await vdF(id, F); await trig(id);
          const s2wk = h.sql(`select count(*) c from wk_unit where plan='${id}' and wk like '%@%' and n = 0`)[0].c;
          R[path] = { F: F.ok || F.error, mid, s2, v, fin: { t: tot(id), x: xA3(id), u: UTW(id) }, s2wk, once: (await once(id)).ok }; T0(); }
        ok(R.H1.F === true && R.H1b.F === true && R.H1.v === true && R.H1b.v === true && R.H1.once && R.H1b.once && R.H1.mid.t === P + '/500000' /* owner decision 2026-12-14: one tooth, one record — billed once while both sessions do it */
          && R.H1.s2.t === P + '/500000' && R.H1b.s2.t === P + '/500000'
          && R.H1.fin.t === P + '/500000' && R.H1.fin.u === 'A:UR8:' + P + ':500000' && R.H1b.fin.t === P + '/500000' && R.H1b.fin.u === 'A:UR8:' + P + ':500000' && R.H1b.s2.u === ['A:UR8:' + P + ':500000', 'A:UR8:' + P + ':500000'].join() && R.H1.s2.u === R.H1b.s2.u && R.H1.fin.x === R.H1b.fin.x,
          'W24-1 / W25 / W27 (rv23 H1 vs H1b, rv24 D1, verifier round 26 H1b): H1 — session 2\'s unit is the tooth\'s record (W28: ' + P + ' / 500,000, never today\'s 2P), never deleted by the cover, billed after the void; H1b — the cover records session 2\'s UR8 as the form unit\'s own record ' + P + ' / 500,000; H1 == H1b', R);
      } finally { T0(); }
    });
    /* ===== W25 (verifier round 24) ===== */
    /* W25-1 (rv24 s1 I1 / I1v; ledger rule): A does EXT UR8 in session 1 (P / 500,000), form F holds A × 1; tariff 2P / 900,000; session 2 of A also does
       UR8 — W28 (one tooth, one record): recorded as that tooth's record P / 500,000 (W25–W27: today's 2P / 900,000); session 1 drops UR8 — F's unit is
       that tooth (identity cover): session 2's unit is NOT billed but stays in the ledger with its own record. I1: tariff 3P / 1,300,000, session 1 does
       UR8 again — F bills P, session 2's UR8 its own P / 500,000 (W24: 3P / 1,300,000, the cover had deleted it; no warning). I1v: F voided in the middle
       state — session 2's UR8 bills its own P / 500,000 */
    await blk(async () => { const R = {}, tw = (z, ms) => { const t = JSON.parse(JSON.stringify(z)), at = new Date(Date.parse(z.at) + ms).toISOString(); t.at = at; t.savedAt = at; t.n = (Number(z.n) || 1) + 1; t.imp = {}; return t; };
      const ses2 = (id, s1, s2) => { const g = sesOf(id), z = g.sessions[g.sessions.length - (g.sessions.length > 1 ? 2 : 1)]; z.savedAt = z.savedAt || z.at;
        z.s = Object.assign({}, z.s, { ext: { sel: s1 } }); z.sa = { ext: dA.name }; delete z.st;
        if (g.sessions.length < 2) g.sessions.push(tw(z, 60000)); const y = g.sessions[g.sessions.length - 1]; y.s = { ext: { sel: s2 } }; y.sa = { ext: dA.name }; delete y.st; putSurg(id, g); };
      const UTW = id => h.sql(`select amt, fee, tt, payee from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1`).map(u => NM3(u.payee) + ':' + u.tt + ':' + u.amt + ':' + u.fee).sort().join();
      try { for (const path of ['I1', 'I1v']) { T0(); const id = await mk('آزمایشی ر۲۵ ' + path); await h.must('surgery', 'surgSave', surgQ(id));
          apply3(id, { UR8: 'A' }); await trig(id); const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }); await trig(id);
          TT(2, 900000); ses2(id, ['UR8'], ['UR8']); await trig(id); const s1 = { t: tot(id), x: xA3(id) };
          ses2(id, [], ['UR8']); await trig(id); const s2 = { t: tot(id), x: xA3(id), u: UTW(id) }; TT(3, 1300000); await trig(id);
          let v = null; if (path === 'I1') { ses2(id, ['UR8'], ['UR8']); await trig(id); } else v = await vdF(id, F);
          R[path] = { F: F.ok || F.error, s1, s2, v, fin: { t: tot(id), x: xA3(id), u: UTW(id), aw: AWa(id).length }, once: (await once(id)).ok }; T0(); }
        ok(R.I1.F === true && R.I1v.F === true && R.I1.once && R.I1v.once && R.I1.s1.t === P + '/500000' && R.I1.s2.t === P + '/500000' /* owner decision 2026-12-14 */
          && R.I1.s2.u === ['A:UR8:' + P + ':500000', 'A:UR8:' + P + ':500000'].join()
          && R.I1.fin.t === P + '/500000' && !R.I1.fin.x.includes('خودکار:1,') && R.I1.fin.x.includes('حسابدار تست:1,' + P + ',500000,A')
          && R.I1v.v === true && R.I1v.fin.t === P + '/500000' && R.I1v.fin.u === 'A:UR8:' + P + ':500000',
          'W25-1 (rv24 D1): the identity cover never deletes the covered unit — I1: tooth done again after a tariff change bills its own record ' + P + ' / 500,000 (+ F ' + P + '); I1v: after the void ' + P + ' / 500,000 (W28: one tooth, one record)', R);
      } finally { T0(); }
    });
    /* W25-2 (rv24 s3 I3; required design 2, production parity): A does EXT UR8 (P, recorded); form F bills A's work with ANOTHER active service (GBR 2);
       the EXT row is deactivated and A also does UL8 — the new tooth is NOT billed automatically on GBR 2 (W24: 10,500,000 on «GBR 2») nor on any row; the
       automatic invoice carries the lasting «never recorded» warning; EXT reactivated — UL8 billed at today's EXT tariff */
    await blk(async () => { T0();
      try { const id = await mk('آزمایشی ر۲۵ خدمت فرم'); await h.must('surgery', 'surgSave', surgQ(id)); apply3(id, { UR8: 'A' }); await trig(id);
        const ln = nL(await exOf(id, dA), 1); ln.svc = G2.id; ln.price = ''; delete ln.amtFix; const F = await accSave({ id: '', day: h.today(), plan: id, lines: [ln], note: 'F' }); await trig(id);
        const gA = id => autoOf(id).flatMap(v => v.lines).filter(l => l.svc === G2.id && l.wk === ln.wk).length, extA = id => autoOf(id).flatMap(v => v.lines).filter(l => l.svc === E.id).reduce((a, l) => a + Number(l.qty), 0);
        h.sql(`update fin_svc set active=0 where id='${E.id}'`); apply3(id, { UR8: 'A', UL8: 'A' }); await trig(id);
        const s1 = { g: gA(id), e: extA(id), w: AWa(id).filter(t => /هرگز ثبت نشده بود/.test(t)).length, tot: autoOf(id).reduce((a, v) => a + v.total, 0) };
        h.sql(`update fin_svc set active=1 where id='${E.id}'`); await trig(id); const s2 = { g: gA(id), e: extA(id), x: xA3(id), w: AWa(id).filter(t => /هرگز ثبت نشده بود/.test(t)).length };
        ok(F.ok === true && s1.g === 0 && s1.e === 0 && s1.w === 1 && s2.g === 0 && s2.e === 1 && s2.w === 0 && s2.x.includes('خودکار:1,' + P + ',500000,A') && (await once(id)).ok,
          'W25-2 (rv24 D2): a work no ACTIVE row of its own service resolves is never billed automatically on the service a person\'s form gave it (warned); reactivated — the new tooth at today\'s EXT tariff', { F: F.ok || F.error, s1, s2 });
      } finally { h.sql(`update fin_svc set active=1 where id='${E.id}'`); T0(); }
    });
    /* ===== W26 (verifier round 25) ===== */
    /* two sessions of the day: session 1 (the plan's first) and a twin session 2 — M1 / M2: {tooth: 'A' | 'B' | 'C'} (A the session's assistant) */
    const twS = (z, ms) => { const t = JSON.parse(JSON.stringify(z)), at = new Date(Date.parse(z.at) + ms).toISOString(); t.at = at; t.savedAt = at; t.n = (Number(z.n) || 1) + 1; t.imp = {}; return t; };
    const ses2M = (id, M1, M2) => { const g = sesOf(id), z = g.sessions[g.sessions.length - (g.sessions.length > 1 ? 2 : 1)]; z.savedAt = z.savedAt || z.at; if (g.sessions.length < 2) g.sessions.push(twS(z, 60000));
      [[z, M1], [g.sessions[g.sessions.length - 1], M2]].forEach(([y, M]) => { const T = Object.keys(M || {}).sort(), st = {}; T.forEach(t => { if (M[t] !== 'A') st[t] = ({ B: dB, C: dC })[M[t]].name; });
        y.s = Object.assign({}, y === z ? z.s : {}, { ext: { sel: T } }); y.sa = { ext: dA.name }; if (Object.keys(st).length) y.st = { ext: st }; else delete y.st; }); putSurg(id, g); };
    const s2A = (id, t1, t2) => ses2M(id, Object.fromEntries(t1.map(t => [t, 'A'])), Object.fromEntries(t2.map(t => [t, 'A'])));
    /* the ledger of EXT units: person, tooth, amount, share, who bills it (a form by its name in FN, «c» the cover, «a» the automatic invoice) + marker rows */
    const LGW = (id, FN) => h.sql(`select amt, fee, tt, payee, h from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1`).map(u => { const x = String(u.h || '').replace(/^f:/, '').split('#')[0]; return [NM3(u.payee), u.tt, u.amt, u.fee, (FN || {})[x] || (x === 'a' || x === 'c' ? x : 'x')].join(':'); }).sort().join(' ')
      + ' | m0:' + h.sql(`select count(*) c from wk_unit where plan='${id}' and wk like 's:%@%' and n = 0`)[0].c;
    /* W26-1 (rv25 x1, defect 0 — P3 with the ledger rule): tariff P / 500,000 throughout; A does EXT UR8 in session 1, form F holds A × 1. X (one save):
       session 1 drops UR8 and session 2 of A does it. Y (several saves): session 2 also does UR8 (the automatic invoice records it at P), then session 1
       drops UR8. The same final state: the same invoices AND the same ledger — session 2's UR8 is recorded on both paths (X: recorded by the cover at
       today's P, not billed while F's unit stands for the tooth; W25: a marker only, so a later identical step billed different money). Then tariff
       2P / 900,000 and session 1 does UR8 again (the same step on both paths): session 2's UR8 bills its own recorded P / 500,000 on both — 2P / 1,000,000 */
    await blk(async () => { const R = {};
      try { for (const path of ['X', 'Y']) { T0(); const id = await mk('آزمایشی پوشش هویت ' + path); await h.must('surgery', 'surgSave', surgQ(id));
          apply3(id, { UR8: 'A' }); await trig(id); const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }), FN = { [F.id]: 'F' }; await trig(id);
          if (path === 'Y') { s2A(id, ['UR8'], ['UR8']); await trig(id); }
          s2A(id, [], ['UR8']); await trig(id); await trig(id); const s2 = { t: tot(id), x: xA3(id), u: LGW(id, FN) };
          TT(2, 900000); s2A(id, ['UR8'], ['UR8']); await trig(id); await trig(id); const s3 = { t: tot(id), x: xA3(id), u: LGW(id, FN), once: (await once(id)).ok };
          R[path] = { F: F.ok || F.error, s2, s3 }; T0(); }
        ok(R.X.F === true && R.Y.F === true && R.X.s2.t === R.Y.s2.t && R.X.s2.x === R.Y.s2.x && R.X.s2.u === R.Y.s2.u && R.X.s2.t === P + '/500000'
          && R.X.s2.u.startsWith(['A:UR8:' + P + ':500000:F', 'A:UR8:' + P + ':500000:c'].sort().join(' ') + ' |')
          && R.X.s3.t === R.Y.s3.t && R.X.s3.x === R.Y.s3.x && R.X.s3.u === R.Y.s3.u && R.X.s3.t === P + '/500000' && R.X.s3.once && R.Y.s3.once, /* owner decision 2026-12-14: session 1 doing UR8 again the same day is the same record — billed once */
          'W26-1 (rv25 defect 0, P3): one save == several saves through the identity cover — the same invoices and ledger (session 2\'s UR8 recorded at ' + P + ' on both paths, not billed while covered); after a tariff change and session 1 doing UR8 again both bill it once (' + P + ' / 500,000)', R);
      } finally { T0(); }
    });
    /* W26-2 (rv25 me/s, defect 1): A does EXT UR8 in session 1 (P), form F holds it; tariff 2P / 900,000; session 2 of A also does UR8 (W28, one tooth, one
       record: recorded as that tooth's record P / 500,000 — W26 / W27: today's 2P); session 1
       drops UR8 (F's unit stands for it — identity cover; session 2's UR8 kept, not billed); tariff 3P / 1,300,000, session 2 also does UL8 (billed at 3P).
       A NEW form G with one unit of session 2's work takes UL8 (3P / 1,300,000) — never the covered UR8 (W25: G took UR8 at 2P, the cover moved to UL8 and
       UL8 was billed by nobody until the next rebuild flipped F into an orphan). The money stays 4P / 1,800,000 through every rebuild; finSuggest marks the
       covered unit reserved (v) */
    await blk(async () => { const S = [];
      try { T0(); const id = await mk('آزمایشی پوشش هویت فرم تازه'); await h.must('surgery', 'surgSave', surgQ(id));
        apply3(id, { UR8: 'A' }); await trig(id); const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }), FN = { [F.id]: 'F' }; await trig(id);
        TT(2, 900000); s2A(id, ['UR8'], ['UR8']); await trig(id); s2A(id, [], ['UR8']); await trig(id); TT(3, 1300000); s2A(id, [], ['UR8', 'UL8']); await trig(id);
        const st = () => ({ t: tot(id), x: xA3(id), u: LGW(id, FN) }); S.push(st());
        const ex = await exOf(id, dA), rv = (ex.wku || []).filter(u => u.v).map(u => u.t + ':' + u.a).join(), G = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(ex, 1)], note: 'G' }); FN[G.id] = 'G';
        const gl = (live(id).find(v => v.id === G.id) || { lines: [] }).lines.filter(l => l.svc === E.id).map(l => [l.qty, l.amt, l.fee].join(',')).join(';');
        S.push(st()); await trig(id); S.push(st()); await trig(id); S.push(st()); const o = await once(id);
        const LW = ['A:UL8:' + 3 * P + ':1300000:G', 'A:UR8:' + P + ':500000:c', 'A:UR8:' + P + ':500000:F'].sort().join(' ');
        ok(G.ok === true && rv === 'UR8:' + P && gl === '1,' + 3 * P + ',1300000' && S[0].t === 4 * P + '/1800000' && S.slice(1).every(s => s.t === 4 * P + '/1800000' && s.x === S[1].x && s.u === S[1].u)
          && S[1].u.startsWith(LW + ' |') && /خودکار: \|/.test(S[1].x + ' |') && o.u[ex.wk] === 1,
          'W26-2 (rv25 defect 1): a new form line on the covering work takes the other done tooth UL8 (' + 3 * P + ' / 1,300,000), never the covered UR8; ' + 4 * P + ' / 1,800,000 stable over every rebuild', { G: G.ok || G.error, rv, gl, S, o });
      } finally { T0(); }
    });
    /* W26-3 (P3, permanent seeded property test with the identity cover): two sessions of the day (teeth UR8 UL8 LL8 each; A the assistant, B some teeth),
       forms holding units of either session at tariff P, a tariff rise, then the final state reached in ONE save or through random intermediate saves (in
       order, and in reverse order) — a (session, tooth) done at the start and at the end is never taken out on the way (W9); then a NEW form line on a
       work of the final state. Invoices, shares and the ledger (with who bills each unit, «c» included; marker rows n = 0 carry no money and may differ)
       are identical on every path, every done tooth billed. It found (W26) that an UNHELD unit moved across sessions (W23 identity) composed with a move
       within a session gave other money on several saves than on one — an unheld unit now follows its tooth only within its session */
    const TS3 = ['UR8', 'UL8', 'LL8'];
    const genW = seed => { const r = rng(seed), pick = a => a[Math.floor(r() * a.length)], S0 = [{}, {}];
      TS3.forEach(t => { if (r() < 0.65) S0[0][t] = pick(['A', 'A', 'B']); if (r() < 0.45) S0[1][t] = pick(['A', 'A', 'B']); }); if (!Object.keys(S0[0]).length) S0[0].UR8 = 'A';
      const ws = []; [0, 1].forEach(s => ['A', 'B'].forEach(p => { const T = TS3.filter(t => S0[s][t] === p); if (T.length) ws.push({ s, p, t: T[0], n: T.length }); }));
      const forms = ws.filter(() => r() < 0.6).map(w => ({ s: w.s, p: w.p, t: w.t, q: 1 + Math.floor(r() * w.n) })); if (!forms.length) forms.push(Object.assign({ q: 1 }, ws[0]));
      const S1 = [{}, {}]; [0, 1].forEach(s => TS3.forEach(t => { if (S0[s][t]) { if (r() < 0.6) S1[s][t] = pick(['A', 'A', 'B']); } else if (r() < 0.5) S1[s][t] = pick(['A', 'A', 'B']); }));
      if (!Object.keys(S1[0]).length && !Object.keys(S1[1]).length) S1[1].UR8 = 'A';
      /* W27: each tooth of an intermediate save is in its start state, its final state, or its start state with the person changed in some session (the
         corrected person) — a tooth is never done by more or fewer sessions on the way than at both ends (that records a new unit at the raised tariff or
         deletes a recorded one: a different history, as W24-1 H1 vs H1b), but persons and sessions change in every combination and order */
      const mids = [], nm = 1 + Math.floor(r() * 3), sw = p => p === 'A' ? 'B' : 'A'; for (let i = 0; i < nm; i++) { const M = [{}, {}]; TS3.forEach(t => { const c = r(), D = c < 0.35 ? 0 : c < 0.7 ? 1 : 2;
          [0, 1].forEach(s => { const a = S0[s][t], b = S1[s][t]; if (D === 0 && a) M[s][t] = a; else if (D === 1 && b) M[s][t] = b; else if (D === 2 && a) M[s][t] = r() < 0.6 ? sw(a) : a; }); }); mids.push(M); }
      const gw = [], gs = []; [0, 1].forEach(s => ['A', 'B'].forEach(p => { const T = TS3.filter(t => S1[s][t] === p), T0s = TS3.filter(t => S0[s][t] === p); if (T.length) gw.push({ s, p, t: T[0] }); if (T0s.length) gs.push({ s, p, t: T0s[0] }); }));
      /* W27 (verifier round 26): the new form line G is saved at the end (after the final state) or at the start (before every move — a line on a work whose
         tooth later becomes the cover's) */
      const gT = r() < 0.5 && gs.length ? 'start' : 'end', G = gT === 'start' ? (r() < 0.85 ? pick(gs) : null) : gw.length && r() < 0.8 ? pick(gw) : null;
      return { S0, forms, S1, mids, G, gT }; };
    const wkH6 = v => { const x = String(v === undefined || v === null ? '' : v); let k = 5381; for (let i = 0; i < x.length; i++) k = ((k * 33) ^ x.charCodeAt(i)) >>> 0; return k.toString(36); };
    const exS = async (id, s, p) => { const z = sesOf(id).sessions[s], key = '@S' + wkH6(z.savedAt || z.at) + '.'; return (await sug(id)).find(l => l.svc === E.id && l.payee === ({ A: dA, B: dB })[p].id && String(l.wk).includes(key)); };
    const runW = async (sc, mode, tag) => { T0(); TB(100000); const id = await mk('آزمایشی ترتیب پوشش هویت ' + tag); await h.must('surgery', 'surgSave', surgQ(id)); ses2M(id, sc.S0[0], sc.S0[1]); await trig(id); const FN = {};
      for (const fm of sc.forms) { const x = await exS(id, fm.s, fm.p); if (!x) { if (!TS3.filter(t => sc.S0[fm.s][t] === fm.p).every(t => sc.S0[1 - fm.s][t])) throw new Error('form ' + JSON.stringify(fm)); continue; } /* owner decision 2026-12-14: only skipped when every tooth of that work is the other session's record the same day */
        const rr = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(x, Math.min(fm.q, Number(x.qty) || 1))] /* one tooth, one record: the work may have fewer teeth */, note: 'F' + fm.s + fm.p }); if (!rr.ok) throw new Error('form ' + rr.error); FN[rr.id] = 'F' + fm.s + fm.p; await trig(id); }
      let g = null; const mkG = async () => { const x = await exS(id, sc.G.s, sc.G.p); const rr = x ? await accSave({ id: '', day: h.today(), plan: id, lines: [nL(x, 1)], note: 'G' }) : { error: 'no work' }; g = rr.ok ? 'ok' : String(rr.error).slice(0, 40); if (rr.ok) FN[rr.id] = 'G'; await trig(id); await trig(id); };
      if (sc.G && sc.gT === 'start') await mkG();
      TT(2, 900000); TB(300000); const M = mode === 'one' ? [] : mode === 'rev' ? sc.mids.slice().reverse() : sc.mids; for (const m of M) { ses2M(id, m[0], m[1]); await trig(id); }
      ses2M(id, sc.S1[0], sc.S1[1]); await trig(id); await trig(id);
      if (sc.G && sc.gT !== 'start') await mkG();
      const sn = snapS(id, FN); return Object.assign(sn, { g, lg2: LGW(id, FN), c: h.sql(`select count(*) c from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1 and h='c'`)[0].c, done: new Set(Object.keys(sc.S1[0]).concat(Object.keys(sc.S1[1]))).size /* one tooth, one record */ }); };
    await blk(async () => { const R = []; let cov = 0, gs = 0, gst = 0;
      try { for (const seed of [2, 4, 5, 9, 13, 14, 15, 19, 21, 24, 25, 28, 46, 54, 3, 6, 7, 8, 11, 12, 16, 17, 18, 20, 22, 23]) { const sc = genW(seed) /* + 6 seeds (owner decision 2026-12-14 drops some start-state forms: keep 2 with G saved before every move) */, a = await runW(sc, 'one', seed + 'a'), b = await runW(sc, 'seq', seed + 'b'), c = await runW(sc, 'rev', seed + 'c');
          const nm0 = x => x.lg2.split(' | m0:')[0], same = x => x.inv === a.inv && x.lg === a.lg && nm0(x) === nm0(a) && x.g === a.g; /* marker rows (n = 0, no money) may differ: a work that existed on the way keeps one */ cov += a.c > 0 ? 1 : 0; gs += a.g === 'ok' ? 1 : 0; gst += a.g === 'ok' && sc.gT === 'start' ? 1 : 0;
          R.push({ seed, ok: same(b) && same(c) && a.bq >= a.done, sc, a, b, c }); T0(); TB0(); }
        if (R.some(r => !r.ok)) console.log('W26-3 detail', JSON.stringify(R.filter(r => !r.ok)));
        ok(R.every(r => r.ok), 'W26-3 / W27 (P3 property with the identity cover, ' + R.length + ' seeds × 3 orders, ' + cov + ' with a covered unit, ' + gs + ' with a new form line, ' + gst + ' of them saved before every move): one save == several saves in order == in reverse — identical invoices, shares and ledger; every done tooth billed', R.filter(r => !r.ok));
        ok(cov >= 2 && gs >= 3 && gst >= 2, 'W26-3 / W27: the seeds exercise the identity cover and a new form line saved after and before the moves', { cov, gs, gst });
      } finally { T0(); TB0(); }
    });
    /* ===== W27 (verifier round 26) ===== */
    /* W27-1 (verifier round 26: s1 / s2 / a2 — P3 by the order of a new form vs the identity cover): A does EXT LL6 in session 1, form F holds A × 1;
       session 2 of A does LL6 and UR8; a new form G holds one unit of session 2's work; session 1 drops LL6 (F's unit is LL6 — the identity cover).
       pre: G saved while session 1 still did LL6 (G took session 2's LL6 unit); post: G saved after the drop. One tariff: the same invoices and ledger
       (W26: pre 15,000,000 / 1,500,000, F an orphan) — the line saved before the cover gives the covered unit up and takes UR8. Two tariffs (2P / 900,000
       before session 2's UR8): the same ledger; G's own stored line is what the accountant saved (P on pre — the tooth it billed then is F's now — 2P on
       post; a person's form is never rewritten), so pre carries a lasting warning with the exact difference (5,000,000 less), an unchanged re-save keeps
       it (P5), and once the accountant clears G's price and saves both paths bill 3P / 1,400,000 with the same ledger */
    await blk(async () => { const R = {}, LWn = id => AWa(id).filter(t => /قیمت ردیف را پاک و دوباره ذخیره کنید/.test(t));
      try { for (const k of [1, 2]) for (const path of ['pre', 'post']) { T0(); TB(100000); const id = await mk('آزمایشی ر۲۷ ترتیب ' + k + path); await h.must('surgery', 'surgSave', surgQ(id));
          s2A(id, ['LL6'], []); await trig(id);
          const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exS(id, 0, 'A'), 1)], note: 'F' }), FN = { [F.id]: 'F' }; await trig(id);
          s2A(id, ['LL6'], ['LL6']); await trig(id); if (k === 2) TT(2, 900000); s2A(id, ['LL6'], ['LL6', 'UR8']); await trig(id);
          let G = null; const mkG = async () => { const r = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exS(id, 1, 'A'), 1)], note: 'G' }); if (r.ok) { FN[r.id] = 'G'; G = r; } await trig(id); };
          if (path === 'pre') await mkG();
          s2A(id, [], ['LL6', 'UR8']); await trig(id); await trig(id);
          if (path === 'post') await mkG();
          const st = () => ({ t: tot(id), x: xA3(id), u: LGW(id, FN), lw: LWn(id).length, l5: LWn(id).some(t => /۵٬۰۰۰٬۰۰۰ تومان کمتر/.test(t)) }), s0 = st();
          const Gv = () => live(id).find(v => v.id === G.id), rs = async L => { const v = Gv(); const r = await accSave({ id: v.id, day: v.day, plan: id, lines: L(stL(v)), note: 'G' }); await trig(id); return r.ok || r.error; };
          const r1 = await rs(L => L), s1 = st(), r2 = await rs(L => L.map(l => Object.assign(l, { price: '', amtFix: undefined }))), s2 = st();
          R[k + path] = { G: !!G, s0, r1, s1, r2, s2 }; T0(); TB0(); }
        const a = R['1pre'], b = R['1post'], c = R['2pre'], d = R['2post'];
        ok(a.G && b.G && a.s0.t === 2 * P + '/1000000' && a.s0.t === b.s0.t && a.s0.x === b.s0.x && a.s0.u === b.s0.u && a.s0.lw === 0 && b.s0.lw === 0
          && a.s0.u.startsWith(['A:LL6:' + P + ':500000:F', 'A:LL6:' + P + ':500000:c', 'A:UR8:' + P + ':500000:G'].sort().join(' ') + ' |') && a.s2.t === a.s0.t && b.s2.t === b.s0.t && a.s2.u === b.s2.u,
          'W27-1 (verifier round 26, one tariff): G saved before or after the identity cover — the same invoices and ledger (' + 2 * P + ' / 1,000,000; G bills UR8, the cover LL6); re-saves change nothing', { a, b });
        ok(c.G && d.G && c.s0.u === d.s0.u && d.s0.t === 3 * P + '/1400000' && c.s0.t === d.s0.t && c.s0.x === d.s0.x && c.s0.lw === 0 && d.s0.lw === 0 /* owner decision 2026-12-14: LL6 of session 2 is the same record while session 1 does it, so G takes UR8 on both orders */
          && c.r1 === true && c.s1.t === c.s0.t && c.s1.lw === 0 && c.r2 === true && c.s2.t === d.s0.t && c.s2.x === d.s0.x && c.s2.u === d.s0.u && c.s2.lw === 0 && d.s2.t === d.s0.t && d.s2.u === d.s0.u,
          'W27-1 (verifier round 26, two tariffs; owner decision 2026-12-14): the same invoices and ledger on both orders (' + 3 * P + ' / 1,400,000), no warning; re-saves change nothing', { c, d });
      } finally { T0(); TB0(); }
    });
    /* W27-5 (P3 when the identity cover ENDS): W27-1's pre path, then session 1 does LL6 again — the cover ends and G, saved before it arose, takes back
       the unit it owned (session 2's LL6; its replacement UR8 notes it, pf.lx) — the same invoices and ledger as G saved once at that final state, at one
       tariff and at two (W27 before this: G kept UR8 — at two tariffs 2P under a line stored at P) */
    await blk(async () => { const R = {};
      try { for (const k of [1, 2]) for (const path of ['pre', 'fin']) { T0(); TB(100000); const id = await mk('آزمایشی ر۲۷ پایان پوشش ' + k + path); await h.must('surgery', 'surgSave', surgQ(id));
          s2A(id, ['LL6'], []); await trig(id);
          const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exS(id, 0, 'A'), 1)], note: 'F' }), FN = { [F.id]: 'F' }; await trig(id);
          s2A(id, ['LL6'], ['LL6']); await trig(id); if (k === 2) TT(2, 900000); s2A(id, ['LL6'], ['LL6', 'UR8']); await trig(id);
          let G = null; const mkG = async () => { const r = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exS(id, 1, 'A'), 1)], note: 'G' }); if (r.ok) { FN[r.id] = 'G'; G = r; } await trig(id); };
          if (path === 'pre') { await mkG(); s2A(id, [], ['LL6', 'UR8']); await trig(id); await trig(id); s2A(id, ['LL6'], ['LL6', 'UR8']); await trig(id); await trig(id); }
          else await mkG();
          R[k + path] = { G: !!G, t: tot(id), x: xA3(id), u: LGW(id, FN), w: AWa(id).length }; T0(); TB0(); }
        ok([1, 2].every(k => R[k + 'pre'].G && R[k + 'fin'].G && R[k + 'pre'].t === R[k + 'fin'].t && R[k + 'pre'].x === R[k + 'fin'].x && R[k + 'pre'].u === R[k + 'fin'].u && R[k + 'pre'].w === 1 && R[k + 'fin'].w === 1) /* the one-tooth-one-record warning (LL6 in both sessions) */
          && R['1fin'].t === 2 * P + '/1000000' && R['2fin'].t === 3 * P + '/1400000' && R['2pre'].u.startsWith(['A:LL6:' + P + ':500000:F', 'A:UR8:' + 2 * P + ':900000:G'].sort().join(' ') + ' |'), /* owner decision 2026-12-14: LL6 done in both sessions is billed once */
          'W27-5 (the identity cover ends): G saved before the cover takes its own unit back — the same invoices and ledger as G saved at the final state (one and two tariffs)', R);
      } finally { T0(); TB0(); }
    });
    /* W27-2 (verifier round 26 V6 / V1 / H1b — production and W25 parity; an UNHELD recorded unit is the record of its (person + service, tooth) and goes
       with it to the same person's other session row of the day): V6 — A does EXT UR8 and UL8 in session 1 at P / 500,000, no form; tariff 2P / 900,000;
       session 1 keeps UR8 and session 2 of A does UL8: still 10,000,000 / 1,000,000 (W26: 15,000,000 / 1,400,000, silently); V1 — only the share changes
       (900,000) and UR8 moves to session 2: the recorded 500,000 stays; H1b — F holds UR8 at P, tariff 2P, UR8 moves to session 2 and F is voided: P /
       500,000 — in both orders (void then move, move then void) */
    await blk(async () => { const R = {};
      try { T0(); { const id = await mk('آزمایشی ر۲۷ و۶'); await h.must('surgery', 'surgSave', surgQ(id)); apply3(id, { UR8: 'A', UL8: 'A' }); await trig(id); const a = tot(id);
          TT(2, 900000); s2A(id, ['UR8'], ['UL8']); await trig(id); await trig(id); R.V6 = { a, b: tot(id), u: LGW(id, {}), w: AWa(id).length }; } T0();
        { const id = await mk('آزمایشی ر۲۷ و۱'); await h.must('surgery', 'surgSave', surgQ(id)); apply3(id, { UR8: 'A' }); await trig(id);
          TT(1, 900000); s2A(id, [], ['UR8']); await trig(id); await trig(id); R.V1 = { b: tot(id), u: LGW(id, {}) }; } T0();
        for (const o of ['mv', 'void']) { const id = await mk('آزمایشی ر۲۷ ح۱ب ' + o); await h.must('surgery', 'surgSave', surgQ(id)); apply3(id, { UR8: 'A' }); await trig(id);
          const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }); await trig(id); TT(2, 900000); let v = null;
          if (o === 'mv') { s2A(id, [], ['UR8']); await trig(id); await trig(id); v = await vdF(id, F); } else { v = await vdF(id, F); s2A(id, [], ['UR8']); await trig(id); await trig(id); }
          await trig(id); R['H1b' + o] = { F: F.ok || F.error, v, t: tot(id), u: LGW(id, {}).split(' | ')[0], o: (await once(id)).ok }; T0(); }
        ok(R.V6.a === 2 * P + '/1000000' && R.V6.b === 2 * P + '/1000000' && R.V6.w === 0 && R.V1.b === P + '/500000' && R.H1bmv.v === true && R.H1bvoid.v === true
          && R.H1bmv.t === P + '/500000' && R.H1bvoid.t === P + '/500000' && R.H1bmv.u === R.H1bvoid.u && R.H1bmv.o && R.H1bvoid.o,
          'W27-2 (verifier round 26, production parity): a recorded unit no form holds keeps its amount and share when its tooth moves to the same person\'s other session row (V6 ' + 2 * P + ' / 1,000,000, V1 500,000); H1b ' + P + ' / 500,000 in both orders', R);
      } finally { T0(); }
    });
    /* W27-3 / W28-2 (P3 for the moves the W26 property test found — a person AND a session changed; verifier round 27 o1 / D): tariff 2P / 900,000 (B 300,000)
       after A's EXT UR8 was recorded in session 1 at P / 500,000, no form. W28: the record of a tooth is (service code, tooth) — an unheld unit goes to its
       origin work, else the same person's other session, else another person of its origin session, else ANY other work of that service that does the tooth
       (W27 deleted it there: B in session 2 was new at 2P, and «A s1 → B s2 → A s1» billed the unchanged tooth again at 2P / 900,000). So every path bills the
       record P with the doer's share: c1 / c2 B s2 (P / 300,000), c3 A s2 and c4 back to A s1 (P / 500,000), and the verifier's d paths through B s2 —
       d1 → A s2, d2 → B s1 (P / 300,000), d3 → A s1 (unchanged: P / 500,000); every path of one end state shows the same notices (a path ending at B
       shows only the W13 «person changed, the patient's amount kept» notice; at A none) */
    await blk(async () => { const R = {};
      const run = async (tag, steps) => { T0(); TB(100000); const id = await mk('آزمایشی ر۲۷ ترکیب ' + tag); await h.must('surgery', 'surgSave', surgQ(id)); apply3(id, { UR8: 'A' }); await trig(id);
        TT(2, 900000); TB(300000); for (const [m1, m2] of steps) { ses2M(id, m1, m2); await trig(id); } await trig(id); const r = { t: tot(id), u: LGW(id, {}).split(' | ')[0], w: AWa(id).length }; T0(); TB0(); return r; };
      try { const A1 = { UR8: 'A' }, B1 = { UR8: 'B' }, N = {};
        R.c1 = [await run('1a', [[N, B1]]), await run('1b', [[B1, N], [N, B1]])];
        R.c2 = [await run('2a', [[N, B1]]), await run('2b', [[N, A1], [N, B1]])];
        R.c3 = [await run('3a', [[N, A1]]), await run('3b', [[B1, N], [N, A1]])];
        R.c4 = [await run('4a', [[A1, N]]), await run('4b', [[N, A1], [A1, N]]), await run('4c', [[B1, N], [A1, N]])];
        R.d1 = [await run('d1a', [[N, A1]]), await run('d1b', [[N, B1], [N, A1]])];
        R.d2 = [await run('d2a', [[B1, N]]), await run('d2b', [[N, B1], [B1, N]])];
        R.d3 = [await run('d3a', [[A1, N]]), await run('d3b', [[N, B1], [A1, N]])];
        const W = { c1: P + '/300000', c2: P + '/300000', c3: P + '/500000', c4: P + '/500000', d1: P + '/500000', d2: P + '/300000', d3: P + '/500000' };
        ok(Object.keys(W).every(k => R[k].every(x => x.t === W[k] && x.u === R[k][0].u && x.w === R[k][0].w)) && ['c3', 'c4', 'd1', 'd3'].every(k => R[k][0].w === 0) && R.c3[0].u === 'A:UR8:' + P + ':500000:a' && R.c1[0].u === 'B:UR8:' + P + ':300000:a',
          'W27-3 / W28-2 (P3 for person + session moves at two tariffs): each composed path == the single save — the tooth\'s record ' + P + ' with the doer\'s share (B 300,000, A 500,000), never today\'s ' + 2 * P, R);
      } finally { T0(); TB0(); }
    });
    /* ===== W28 (verifier round 27) ===== */
    /* the ledger's pf (origin k, shares f, lx) with the plan's own session keys named by their place (s0 / s1), deep-sorted — so two plans compare */
    const pfN = id => { const S = {}; (sesOf(id).sessions || []).forEach((z, i) => { S['@S' + wkH6(z.savedAt || z.at)] = '@s' + i; }); const srt = v => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((o, k) => (o[k] = srt(v[k]), o), {}) : v;
      return h.sql(`select pf from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1`).map(x => { let s = JSON.stringify(srt(x.pf ? JSON.parse(x.pf) : {})); Object.keys(S).forEach(k => { s = s.split(k).join(S[k]); }); return s; }).sort().join(' '); };
    const lxN = id => h.sql(`select count(*) c from wk_unit where plan='${id}' and pf like '%"lx"%'`)[0].c;
    /* W28-1 (verifier round 27 a2 / o3 / V3b — money, W27 regression, no warning): A does EXT LL6 in session 1 (P / 500,000), form F holds it; session 2 of A
       does LL6; tariff 2P / 900,000; session 2 also does UR8 (2P). post: session 1 drops LL6 (identity cover), a NEW form G takes one unit of session 2's
       work — UR8, the only free one (2P / 900,000) — then the cover ends: session 1 does LL6 again (redo) or F is voided (void). fin: the same final state,
       G saved last. W27 marked G's UR8 as standing in for the covered LL6 (pf.lx — the hand-out without the cover would have offered LL6 to G), so when the
       cover ended G took LL6 while its stored line still billed UR8, and the automatic invoice billed UR8 again: redo 25,000,000 / 2,300,000, void
       20,000,000 / 1,800,000, no warning. Now G owns only what it held (P1': its own recorded tooth UR8, still done) — redo 4P / 1,900,000 and void
       3P / 1,400,000 on both paths, no lx left, no lasting warning, an unchanged re-save of G changes nothing. (fin's G takes the lowest recorded unit LL6:
       the line holds another tooth than post's — the same money; which unit a saved line holds is part of its record) */
    await blk(async () => { const R = {};
      try { for (const end of ['redo', 'void']) for (const path of ['post', 'fin']) { T0(); TB(100000); const id = await mk('آزمایشی ر۲۸ پس از پوشش ' + end + path); await h.must('surgery', 'surgSave', surgQ(id));
          s2A(id, ['LL6'], []); await trig(id);
          const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exS(id, 0, 'A'), 1)], note: 'F' }), FN = { [F.id]: 'F' }; await trig(id);
          s2A(id, ['LL6'], ['LL6']); await trig(id); TT(2, 900000); s2A(id, ['LL6'], ['LL6', 'UR8']); await trig(id);
          let G = null; const mkG = async () => { const r = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exS(id, 1, 'A'), 1)], note: 'G' }); if (r.ok) { FN[r.id] = 'G'; G = r; } await trig(id); };
          const finish = async () => { if (end === 'redo') s2A(id, ['LL6'], ['LL6', 'UR8']); else await vdF(id, F); await trig(id); await trig(id); };
          if (path === 'post') { s2A(id, [], ['LL6', 'UR8']); await trig(id); await trig(id); await mkG(); await finish(); }
          else if (end === 'redo') await mkG(); else { await vdF(id, F); s2A(id, [], ['LL6', 'UR8']); await trig(id); await trig(id); await mkG(); }
          const Gv = () => live(id).find(v => v.id === G.id), gl = () => (Gv() || { lines: [] }).lines.filter(l => l.svc === E.id).map(l => [l.qty, l.amt, l.fee].join(',')).join(';');
          const s = { t: tot(id), u: LGW(id, FN), gl: gl(), lx: lxN(id), w: AWa(id).length, gw: (Gv() || {}).wkw || null, o: (await once(id)).ok };
          const v = Gv(), rr = G ? await accSave({ id: v.id, day: v.day, plan: id, lines: stL(v), note: 'G' }) : { error: 'no G' }; await trig(id);
          R[end + path] = Object.assign(s, { G: !!G, rs: rr.ok || rr.error, t2: tot(id), u2: LGW(id, FN) }); T0(); TB0(); }
        const ok1 = (k, t) => R[k].G && R[k].t === t && R[k].lx === 0 && R[k].w === (/^redo/.test(k) ? 1 : 0) /* redo: the one-tooth-one-record warning */ && !R[k].gw && R[k].o && R[k].rs === true && R[k].t2 === R[k].t && R[k].u2 === R[k].u;
        ok(ok1('redopost', 3 * P + '/1400000') && ok1('redofin', 3 * P + '/1400000') && ok1('voidpost', 3 * P + '/1400000') && ok1('voidfin', 3 * P + '/1400000') && R.redopost.u === R.redofin.u && R.voidpost.t === R.voidfin.t /* owner decision 2026-12-14: the redo of LL6 the same day is the same record — billed once */
          && R.redopost.gl === '1,' + 2 * P + ',900000' && R.voidpost.gl === '1,' + 2 * P + ',900000' && R.redopost.u.includes('A:UR8:' + 2 * P + ':900000:G') && R.voidpost.u.includes('A:UR8:' + 2 * P + ':900000:G')
          && R.redopost.u.includes('A:LL6:' + P + ':500000:F') && R.voidpost.u.includes('A:LL6:' + P + ':500000:a'),
          'W28-1 (verifier round 27 a2 / o3 / V3b): a line saved during the identity cover keeps its own unit when the cover ends — redo and void ' + 3 * P + ' / 1,400,000 as G saved at the final state (LL6 once); no stand-in link; a re-save changes nothing', R);
      } finally { T0(); TB0(); }
    });
    /* W28-3 (one tooth, one record — P3 by the order of a move and a void; verifier round 27 o4): A's EXT UR8 recorded in session 1 (P / 500,000), form F
       holds it; tariff 2P / 900,000 (B 300,000); then UR8 goes to B in session 1 (s1B), to B in session 2 (s2B) or to A in session 2 (s2A, H1b) and F is voided —
       «move, then void» (mv) and «void, then move» (void). The same final state: the same money, ledger and hidden record (pf: origin, shares) — P with the
       doer's share (W27: s1B mv 2P — the doer's unit was new at today's tariff while F's held unit kept the record; s2B and s2A: the origin hidden in pf
       differed, so the same next save billed other money). Then the same next save on both (s1B → A in session 2; s2B and s2A → B in session 1): the same */
    await blk(async () => { const R = {};
      try { for (const sc of ['s1B', 's2B', 's2A']) for (const o of ['mv', 'void']) { T0(); TB(100000); const id = await mk('آزمایشی ر۲۸ ترتیب ابطال ' + sc + o); await h.must('surgery', 'surgSave', surgQ(id)); apply3(id, { UR8: 'A' }); await trig(id);
          const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }); await trig(id); TT(2, 900000); TB(300000);
          const mv = async () => { if (sc === 's1B') ses2M(id, { UR8: 'B' }, {}); else ses2M(id, {}, { UR8: sc === 's2B' ? 'B' : 'A' }); await trig(id); await trig(id); };
          let v = null; if (o === 'mv') { await mv(); v = await vdF(id, F); } else { v = await vdF(id, F); await mv(); }
          await trig(id); const m = { t: tot(id), u: LGW(id, {}).split(' | ')[0], pf: pfN(id), w: AWa(id).length, o: (await once(id)).ok };
          if (sc === 's1B') ses2M(id, {}, { UR8: 'A' }); else ses2M(id, { UR8: 'B' }, {}); await trig(id); await trig(id);
          R[sc + o] = { F: F.ok || F.error, v, m, t: tot(id), u: LGW(id, {}).split(' | ')[0], pf: pfN(id), o: (await once(id)).ok }; T0(); TB0(); }
        const same = s => R[s + 'mv'].m.t === R[s + 'void'].m.t && R[s + 'mv'].m.u === R[s + 'void'].m.u && R[s + 'mv'].m.pf === R[s + 'void'].m.pf && R[s + 'mv'].t === R[s + 'void'].t && R[s + 'mv'].u === R[s + 'void'].u && R[s + 'mv'].pf === R[s + 'void'].pf
          && [R[s + 'mv'], R[s + 'void']].every(x => x.F === true && x.v === true && x.m.w === R[s + 'mv'].m.w && x.m.o && x.o) && R.s2Amv.m.w === 0; /* B: only the W13 «person changed» notice, the same on both */
        ok(same('s1B') && same('s2B') && same('s2A') && R.s1Bmv.m.t === P + '/300000' && R.s2Bmv.m.t === P + '/300000' && R.s2Amv.m.t === P + '/500000' && R.s1Bmv.t === P + '/500000' && R.s2Bmv.t === P + '/300000' && R.s2Amv.t === P + '/300000',
          'W28-3 (one tooth, one record): «move, then void the form» == «void, then move» — the same money, ledger and hidden record (P with the doer\'s share), and the same next save bills the same', R);
      } finally { T0(); TB0(); }
    });
    /* W28-4 (one tooth, one record — P3 when two works do the same tooth on the way): A's EXT UR8 recorded in session 1 (P / 500,000), with or without a form
       F holding it; tariff 2P / 900,000 (B 300,000). m: «session 2 also does UR8, then session 1 drops it» == the direct move; b: «session 1 drops UR8 (moved
       to session 2), then does it again» == «both sessions do it» at once; x: the same with B in session 2. Every path bills the tooth's record P (W27 recorded
       session 2's unit at today's 2P on one path and moved the record on the other: m 10,000,000 / 900,000 vs 5,000,000 / 500,000, b with F 15,000,000 vs
       10,000,000, x 20,000,000 vs 15,000,000) */
    await blk(async () => { const R = {};
      const run = async (tag, f, steps) => { T0(); TB(100000); const id = await mk('آزمایشی ر۲۸ دو کار یک دندان ' + tag); await h.must('surgery', 'surgSave', surgQ(id)); apply3(id, { UR8: 'A' }); await trig(id);
        if (f) { await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }); await trig(id); }
        TT(2, 900000); TB(300000); for (const [m1, m2] of steps) { ses2M(id, m1, m2); await trig(id); } await trig(id); const r = { t: tot(id), u: LGW(id, {}).split(' | ')[0], o: (await once(id)).ok }; T0(); TB0(); return r; };
      try { const A1 = { UR8: 'A' }, B1 = { UR8: 'B' }, N = {};
        for (const f of [0, 1]) {
          R['m' + f] = [await run('m' + f + 'a', f, [[N, A1]]), await run('m' + f + 'b', f, [[A1, A1], [N, A1]])];
          R['b' + f] = [await run('b' + f + 'a', f, [[A1, A1]]), await run('b' + f + 'b', f, [[N, A1], [A1, A1]])];
          R['x' + f] = [await run('x' + f + 'a', f, [[A1, B1]]), await run('x' + f + 'b', f, [[N, B1], [A1, B1]])]; }
        const W = { m0: P + '/500000', b0: P + '/500000', x0: P + '/500000', m1: P + '/500000', b1: P + '/500000', x1: P + '/500000' }; /* owner decision 2026-12-14: billed once on every path */
        ok(Object.keys(W).every(k => R[k].every(x => x.t === W[k] && x.u === R[k][0].u && (k === 'm1' ? !x.o && x.u.includes(':c') : x.o))), /* m1: F's unit is the identity cover of session 2's UR8 — billed once, on F, not per work */
          'W28-4 (one tooth, one record): two works doing the same tooth on the way — every path bills the tooth\'s record ' + P + ' (with and without a form holding it)', R);
      } finally { T0(); TB0(); }
    });
    /* W28-5 (P3, permanent seeded property test with the identity cover, a new form line and cross-session moves): W26-3's two sessions, plus (1) an
       intermediate save may move a tooth done in one session at the start to the OTHER session with either person (a person AND a session changed in one
       save — verifier round 27 o1 / D); (2) often a tooth A does in session 1 at the start is A's in session 2 at the end (the identity cover, a form of session
       1's A holding units); (3) the new form line G is saved before every move (start), in a fixed covered state Sg reached by every path before the rest
       (mid — the cover ends or changes after G was saved: verifier round 27 a2), or at the end. one save == several saves in order == in reverse */
    /* seed 35 left out on purpose: its save sequence leaves a recorded tooth done by NO work in a middle save (UL8 / LL8 of A's session 2 dropped, then
       done again after the tariff change) — the record of a tooth nobody does is not kept (W8 rule: a removed tooth is gone), so «one save» and «several
       saves» differ there by the doer's share (500,000 vs today's 900,000). Owner decision pending (see the W28 report) */
    const W28S = [1, 2, 5, 6, 9, 10, 13, 15, 19, 22, 28, 29, 35, 39, 44, 59, 60]; /* 35 back (owner decision 2026-12-14: a tooth nobody does in a middle save keeps its record) */ /* 28 in its place: G saved during the cover */
    const genW2 = seed => { const r = rng(seed * 104729 + 7), pick = a => a[Math.floor(r() * a.length)], S0 = [{}, {}], S1 = [{}, {}];
      TS3.forEach(t => { if (r() < 0.6) S0[0][t] = pick(['A', 'A', 'B']); if (r() < 0.4) S0[1][t] = pick(['A', 'A', 'B']); });
      [0, 1].forEach(s => TS3.forEach(t => { if (S0[s][t]) { if (r() < 0.7) S1[s][t] = r() < 0.7 ? S0[s][t] : pick(['A', 'B']); } else if (r() < 0.35) S1[s][t] = pick(['A', 'A', 'B']); }));
      const ct = r() < 0.65 ? pick(TS3) : null; if (ct) { S0[0][ct] = 'A'; delete S0[1][ct]; delete S1[0][ct]; S1[1][ct] = 'A'; }
      if (!Object.keys(S0[0]).length) S0[0].UR8 = 'A'; if (!Object.keys(S1[0]).length && !Object.keys(S1[1]).length) S1[1].UR8 = 'A';
      const ws = []; [0, 1].forEach(s => ['A', 'B'].forEach(p => { const T = TS3.filter(t => S0[s][t] === p); if (T.length) ws.push({ s, p, n: T.length }); }));
      const forms = ws.filter(w => (ct && w.s === 0 && w.p === 'A') || r() < 0.5).map(w => ({ s: w.s, p: w.p, q: 1 + Math.floor(r() * w.n) }));
      const one = (A, s) => [0, 1].filter(x => A[x][s]).length, mid = () => { const M = [{}, {}]; TS3.forEach(t => { const c = r(), D = c < 0.3 ? 0 : c < 0.55 ? 1 : c < 0.75 ? 2 : 3;
          [0, 1].forEach(s => { const a = S0[s][t], b = S1[s][t]; if (D === 0 && a) M[s][t] = a; else if (D === 1 && b) M[s][t] = b; else if (D === 2 && a) M[s][t] = r() < 0.6 ? (a === 'A' ? 'B' : 'A') : a; });
          if (D === 3) { const s = [0, 1].find(x => S0[x][t]); if (s !== undefined && one(S0, t) === 1) M[1 - s][t] = pick(['A', 'B']); } }); return M; };
      const mids = []; for (let i = 0, nm = 1 + Math.floor(r() * 3); i < nm; i++) mids.push(mid());
      const Sg = ct ? [Object.assign({}, S0[0]), Object.assign({}, S0[1])] : mid(); if (ct) { delete Sg[0][ct]; Sg[1][ct] = 'A'; }
      const c = r(), gT = c < 0.3 ? 'start' : c < 0.7 ? 'mid' : 'end', GS = gT === 'start' ? S0 : gT === 'mid' ? Sg : S1, gw = [];
      [0, 1].forEach(s => ['A', 'B'].forEach(p => { if (TS3.some(t => GS[s][t] === p)) gw.push({ s, p }); })); const G = gw.length && r() < 0.85 ? (ct && gT === 'mid' && gw.some(g => g.s === 1 && g.p === 'A') && r() < 0.6 ? { s: 1, p: 'A' } : pick(gw)) : null;
      return { S0, forms, S1, mids, Sg, G, gT, ct }; };
    const runW2 = async (sc, mode, tag) => { T0(); TB(100000); const id = await mk('آزمایشی ر۲۸ ترتیب ' + tag); await h.must('surgery', 'surgSave', surgQ(id)); ses2M(id, sc.S0[0], sc.S0[1]); await trig(id); const FN = {};
      for (const fm of sc.forms) { const x = await exS(id, fm.s, fm.p); if (!x) { if (!TS3.filter(t => sc.S0[fm.s][t] === fm.p).every(t => sc.S0[1 - fm.s][t])) throw new Error('form ' + JSON.stringify(fm)); continue; } /* owner decision 2026-12-14: only skipped when every tooth of that work is the other session's record the same day */
        const rr = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(x, Math.min(fm.q, Number(x.qty) || 1))] /* one tooth, one record: the work may have fewer teeth */, note: 'F' + fm.s + fm.p }); if (!rr.ok) throw new Error('form ' + rr.error); FN[rr.id] = 'F' + fm.s + fm.p; await trig(id); }
      let g = null, cv = 0; const mkG = async () => { const x = await exS(id, sc.G.s, sc.G.p); const rr = x ? await accSave({ id: '', day: h.today(), plan: id, lines: [nL(x, 1)], note: 'G' }) : { error: 'no work' }; g = rr.ok ? 'ok' : String(rr.error).slice(0, 40); if (rr.ok) FN[rr.id] = 'G'; await trig(id); await trig(id); };
      if (sc.G && sc.gT === 'start') await mkG();
      TT(2, 900000); TB(300000);
      if (sc.gT === 'mid') { ses2M(id, sc.Sg[0], sc.Sg[1]); await trig(id); await trig(id); cv = h.sql(`select count(*) c from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1 and h='c'`)[0].c; if (sc.G) await mkG(); }
      const M = mode === 'one' ? [] : mode === 'rev' ? sc.mids.slice().reverse() : sc.mids; for (const m of M) { ses2M(id, m[0], m[1]); await trig(id); }
      ses2M(id, sc.S1[0], sc.S1[1]); await trig(id); await trig(id);
      if (sc.G && sc.gT === 'end') await mkG();
      const sn = snapS(id, FN); return Object.assign(sn, { g, cv, t: tot(id), lg2: LGW(id, FN), pf: pfN(id), c: h.sql(`select count(*) c from wk_unit where plan='${id}' and svc='${E.id}' and n >= 1 and h='c'`)[0].c, done: new Set(Object.keys(sc.S1[0]).concat(Object.keys(sc.S1[1]))).size /* one tooth, one record */ }); };
    await blk(async () => { const R = []; let cov = 0, gm = 0, gst = 0, gen = 0, x3 = 0;
      try { for (const seed of W28S) { const sc = genW2(seed), a = await runW2(sc, 'one', seed + 'a'), b = await runW2(sc, 'seq', seed + 'b'), c = await runW2(sc, 'rev', seed + 'c');
          const nm0 = x => x.lg2.split(' | m0:')[0], same = x => x.inv === a.inv && x.lg === a.lg && nm0(x) === nm0(a) && x.g === a.g && x.t === a.t && x.pf === a.pf;
          cov += a.c > 0 || a.cv > 0 ? 1 : 0; gm += a.g === 'ok' && sc.gT === 'mid' && a.cv > 0 ? 1 : 0; gst += a.g === 'ok' && sc.gT === 'start' ? 1 : 0; gen += a.g === 'ok' && sc.gT === 'end' ? 1 : 0;
          x3 += sc.mids.some(M => TS3.some(t => [0, 1].some(s => M[s][t] && !sc.S0[s][t] && !sc.S1[s][t]))) ? 1 : 0;
          R.push({ seed, ok: same(b) && same(c) && a.bq >= a.done, sc, a, b, c }); T0(); TB0(); }
        if (R.some(r => !r.ok)) console.log('W28-5 detail', JSON.stringify(R.filter(r => !r.ok)));
        ok(R.every(r => r.ok), 'W28-5 (P3 property: identity cover, new form line before / during / after the cover, a person AND a session changed in one save; ' + R.length + ' seeds × 3 orders): one save == several saves in order == in reverse — identical invoices, shares, ledger and hidden record; every done tooth billed', R.filter(r => !r.ok).map(r => r.seed));
        ok(cov >= 4 && gm >= 2 && gst >= 1 && gen >= 1 && x3 >= 3, 'W28-5: the seeds exercise the identity cover, G saved during it, before and after every move, and cross-session moves', { cov, gm, gst, gen, x3 });
      } finally { T0(); TB0(); }
    });
    /* page set-up for W27-4 (verifier round 26 V8): A does EXT UR8 in session 1 (P), form F holds it; tariff 2P / 900,000; session 2 of A also does UR8
       (W28, one tooth, one record: recorded as the tooth's record P / 500,000 — W27: 2P), session 1 drops UR8 (F's unit stands for it); tariff 3P / 1,300,000 and session 2 also does UL8 — and the variant with the tariffs 3P
       then 2P. F's line is then relinked on the page to session 2's work (the gone-work warning asks for it) */
    for (const dn of [0, 1]) await blk(async () => { T0(); const id = await mk('آزمایشی صفحه‌ی ر۲۷ ' + dn); await h.must('surgery', 'surgSave', surgQ(id));
      apply3(id, { UR8: 'A' }); await trig(id); const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }); await trig(id);
      const [t1, f1, t2, f2] = dn ? [3, 1300000, 2, 900000] : [2, 900000, 3, 1300000]; TT(t1, f1); s2A(id, ['UR8'], ['UR8']); await trig(id); s2A(id, [], ['UR8']); await trig(id); TT(t2, f2); s2A(id, [], ['UR8', 'UL8']); await trig(id);
      W27P.push({ id, f: F.id, wk2: (await exOf(id, dA)).wk, E: E.id, P, dA: dA.id }); T0(); });
    /* page set-up for W26-4: W26-2's state before G — a new form's line on session 2's work must take UL8 (3P / 1,300,000), never the covered UR8 */
    await blk(async () => { T0(); const id = await mk('آزمایشی صفحه‌ی پوشش هویت'); await h.must('surgery', 'surgSave', surgQ(id));
      apply3(id, { UR8: 'A' }); await trig(id); await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'F' }); await trig(id);
      TT(2, 900000); s2A(id, ['UR8'], ['UR8']); await trig(id); s2A(id, [], ['UR8']); await trig(id); TT(3, 1300000); s2A(id, [], ['UR8', 'UL8']); await trig(id);
      pidW26 = id; W26E = { E: E.id, P, dA: dA.id, wk: (await exOf(id, dA)).wk }; T0(); });
    /* page set-up for W18-4: W18-2's two states before F is edited */
    await blk(async () => { pidW18 = []; for (const kind of ['eq', 'swap']) { const { id, F } = await q1Set(kind, 'آزمایشی صفحه‌ی کم کردن ' + kind); pidW18.push({ kind, id, f: F.id, wkB: (await exOf(id, dB)).wk, E: E.id, P, dA: dA.id, dB: dB.id, X: Q1X[kind] }); T0(); TB0(); } });
    /* page set-up for W17-3: W17-1's state before the relink (two = false) — F holds A's unit of UR8 (P), UR8 now B's, tariff 2P / B 300,000 */
    await blk(async () => { T0(); TB(100000); const id = await mk('آزمایشی صفحه‌ی پیوند دوباره'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8'], dA.name); await trig(id);
      const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1)], note: 'ف' }); TT(2, 900000); TB(300000); await trig(id); setX(id, ['UR8'], dA.name, { UR8: dB.name }); await trig(id);
      pidW17 = id; W17E = { E: E.id, P, dA: dA.id, dB: dB.id, f: F.id, wkB: (await exOf(id, dB)).wk }; });
    /* page set-up for W24-2: W17-3's state, but F's line has a TYPED price (7,000,000 for A's unit recorded at P by the automatic invoice) */
    await blk(async () => { T0(); TB(100000); const id = await mk('آزمایشی صفحه‌ی پیوند با قیمت تایپی'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8'], dA.name); await trig(id);
      const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1, { price: 7000000, amtFix: undefined })], note: 'ف' }); TT(2, 900000); TB(300000); await trig(id); setX(id, ['UR8'], dA.name, { UR8: dB.name }); await trig(id);
      pidW24 = id; W24E = { E: E.id, P, dA: dA.id, dB: dB.id, f: F.id, fok: F.ok || F.error, wkB: (await exOf(id, dB)).wk }; T0(); TB0(); });
    /* page set-up for W25-3: W24-2's state, but F's line has a TYPED AMOUNT (4,000,000 in «مبلغ», no typed price; the unit's recorded amount is P) */
    await blk(async () => { T0(); TB(100000); const id = await mk('آزمایشی صفحه‌ی پیوند با مبلغ تایپی'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8'], dA.name); await trig(id);
      const F = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(await exOf(id, dA), 1, { price: undefined, amtFix: 4000000 })], note: 'ف' }); TT(2, 900000); TB(300000); await trig(id); setX(id, ['UR8'], dA.name, { UR8: dB.name }); await trig(id);
      const F0 = (live(id).find(v => v.id === F.id) || { lines: [] }).lines.find(l => l.svc === E.id) || {};
      pidW25 = id; W25E = { E: E.id, P, dA: dA.id, dB: dB.id, f: F.id, fok: F.ok || F.error, f0: [F0.price, F0.amt], wkB: (await exOf(id, dB)).wk }; T0(); TB0(); });
    /* page set-up for W11-6: one form, two lines of one work (unit 1 P, unit 2 2P) */
    await blk(async () => { const id = await W10('آزمایشی صفحه‌ی دو ردیف'), e = await ext1(id); const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1), nL(e, 1)], note: 'دو ردیف' }); T0(); pidW11 = id; W11E = { E: E.id, P, dA: dA.id, fa: fa.id }; });
    /* page set-up for W10-6: A holds unit 1 (P), B unit 2 (2P); A voided — unit 1 is back on the automatic invoice */
    await blk(async () => { T0(); const id = await W10('آزمایشی صفحه‌ی دفتر واحد ۱۰'); let e = await ext1(id);
      const fa = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'الف' }); e = await ext1(id); const fb = await accSave({ id: '', day: h.today(), plan: id, lines: [nL(e, 1)], note: 'ب' });
      await h.call('accountant', 'finInvVoid', { iid: fa.id, note: 'آزمون', by: 'حسابدار تست' }); T0(); pidW10 = id; W10E = { E: E.id, P, dA: dA.id, fb: fb.id }; });
    /* page set-up for W9-5: EXT × 2 recorded at P, then the tariff doubled — a new form must show the recorded amount and share */
    await blk(async () => { T0(); const id = await mk('آزمایشی صفحه‌ی دفتر واحد'); await h.must('surgery', 'surgSave', surgQ(id)); setX(id, ['UR8', 'UL8'], dA.name); await trig(id); pidW9 = id; W9E = { E: E.id, P, dA: dA.id }; });
  }
  /* ===== page: the «کار» list, the warning and the removal question (RTL; 1400 / 375; light / dark) ===== */
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const login = async (role, vw, vh, dark) => { const cx = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: dark ? 'dark' : 'light' }); await cx.route(/googleapis|gstatic/, r => r.abort()); const p = await cx.newPage(); p.on('pageerror', x => PE.push(x.message.slice(0, 200))); p.on('dialog', d => d.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return { cx, p } };
  const shot = (p, n) => p.screenshot({ path: (process.env.SHOTS || process.env.TEMP || '/tmp') + '/w1-' + n + '.png' });
  const inside = (sel, box) => `(()=>{const b=document.querySelector('${box}').getBoundingClientRect();return [...document.querySelectorAll('${sel}')].filter(e=>e.offsetParent).every(e=>{const r=e.getBoundingClientRect();return r.right<=b.right+1&&r.left>=b.left-1})})()`;
  for (const [vw, vh, dark] of [[1400, 900, false], [375, 812, false], [1400, 900, true], [375, 812, true]]) { await blk(async () => {
    const tag = vw + (dark ? '-dark' : '-light'), { cx, p } = await login('accountant', vw, vh, dark);
    await p.evaluate(([i, d]) => openExcelEntryForm(i, d), [pidPage, h.today()]); await W(1500);
    const v = await p.evaluate(() => { const s = document.getElementById('fiSheet'), S = [...s.querySelectorAll('select[data-fil="wk"]')], w = s.querySelector('.fiwkw');
      return { open: !s.hidden, n: S.length, rtl: S.every(x => getComputedStyle(x).direction === 'rtl'), opt0: S[0] ? S[0].options[0].textContent : '', gone: S.some(x => /دیگر نیست/.test(x.selectedOptions[0] ? x.selectedOptions[0].textContent : '')), warn: w ? w.textContent : '', faDigits: !/[0-9]/.test(S.map(x => [...x.options].map(o => o.textContent).join('')).join('').replace(/[A-Za-z]{2}\d/g, '')) } });
    ok(v.open && v.n >= 3 && v.rtl && /بدون کار/.test(v.opt0) && v.gone && /هشدار حسابداری/.test(v.warn) && /دندان/.test(v.warn) && v.faDigits, 'page ' + tag + ': each line has the RTL «کار» list (no work first), the gone work is selected and named, the red warning names the tooth, Persian digits', v);
    const fit = await p.evaluate(inside('#fiSheet .fiwk select', '#fiSheet .in')); const ns = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    ok(ns, 'page ' + tag + ': no side scroll of the page'); await shot(p, 'form-' + tag);
    /* the removal question */
    await p.evaluate(() => { const b = [...document.querySelectorAll('#fiSheet [data-fidel]')].find(x => { const l = financeState.inv.lines[+x.dataset.fidel]; return l && l.wk && findInvoiceWork(l.wk) }); b.scrollIntoView({ block: 'center' }); b.click() }); await W(500);
    const q = await p.evaluate(() => { const s = document.getElementById('fiDelSh'), r = s && s.querySelector('.in').getBoundingClientRect(), B = s ? [...s.querySelectorAll('.fidelc .btn')] : [];
      return { open: s && !s.hidden, t: s ? s.textContent : '', dir: s ? getComputedStyle(s.querySelector('.in')).direction : '', inView: !!r && r.left >= -1 && r.right <= innerWidth + 1, nb: B.length, noClip: B.every(b => b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1), bin: B.every(b => { const x = b.getBoundingClientRect(); return x.left >= r.left - 1 && x.right <= r.right + 1 }) } });
    ok(q.open && /رایگان \(عمداً بدون هزینه\)/.test(q.t) && /برگشت به صورتحساب خودکار/.test(q.t) && q.dir === 'rtl' && q.inView && q.nb === 2 && q.noClip && q.bin, 'page ' + tag + ': removing a linked line asks in Persian with the two choices; the dialog is RTL, inside the screen, its buttons not clipped', q);
    await shot(p, 'ask-' + tag);
    await p.click('#fiDelFree'); await W(400);
    const fr = await p.evaluate(() => ({ n: (financeState.inv.fr || []).length, box: !!document.querySelector('#fiSheet .fifr'), t: (document.querySelector('#fiSheet .fifr') || {}).textContent || '' }));
    ok(fr.n === 1 && fr.box && /رایگان/.test(fr.t), 'page ' + tag + ': «رایگان» keeps a free mark shown on the form', fr);
    const fbx = await p.evaluate(inside('#fiSheet .fifrc', '#fiSheet .in')); ok(fbx && fit, 'page ' + tag + ': the list and the free marks stay inside the sheet', [fit, fbx]); await shot(p, 'free-' + tag);
    await p.click('#fiSheet [data-fifr="0"]'); await W(300); ok(await p.evaluate(() => !(financeState.inv.fr || []).length && !document.querySelector('#fiSheet .fifr')), 'page ' + tag + ': the free mark can be taken off again');
    await cx.close(); }); }
  /* W27-4 (page, verifier round 26 V8): F's line relinked on the page to session 2's work, whose UR8 has its own record — the page shows exactly what the
     server saves (W26: the page priced F's released session-1 unit P / 500,000, which the server never moves there, and saved 2P / 900,000). W28 (one
     tooth, one record): session 2's own record of UR8 is the tooth's record P / 500,000 — the page shows that and the server saves exactly that */
  for (const V of W27P) await blk(async () => { const { id, f, wk2, E, P } = V;
    const { cx, p } = await login('accountant', 1400, 900, false);
    const b = await p.evaluate(async ([d, iid, E, wkB]) => { const j = await api('finInvList', { from: d, to: d }); financeState.invItems = j.items; const bt = document.createElement('button'); bt.dataset.fied = iid; document.body.append(bt); bt.click(); bt.remove(); await new Promise(r => setTimeout(r, 1500));
      const i = financeState.inv.lines.findIndex(l => l.svc === E), sel = document.querySelector(`#fiSheet select[data-fil="wk"][data-i="${i}"]`); if (!sel) return { nosel: true };
      sel.value = wkB; sel.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 300)); renderInvoiceForm(); const l = financeState.inv.lines[i];
      const r0 = { wk: l.wk === wkB, amt: l._amt, fee: l._fee }; document.getElementById('fiSave').click(); await new Promise(r => setTimeout(r, 2500)); return r0; }, [h.today(), f, E, wk2]);
    const sv = (live(id).find(v => v.id === f) || { lines: [] }).lines.filter(l => l.svc === E).map(l => [l.qty, l.amt, l.fee].join(','));
    b.sv = sv; ok(b.wk && sv.length === 1 && sv[0] === '1,' + b.amt + ',' + b.fee && b.amt === P && b.fee === 500000,
      'page W27-4 (V8): a line relinked to the covering work whose tooth has its own record shows that record (' + P + ' / 500,000, W28) — the server saves exactly that', b);
    await cx.close(); });
  /* W26-4 (page, rv25 defect 1): W26-2's state at 3P / 1,300,000 — a new form with one line on session 2's work shows UL8's 3P / 1,300,000 (the covered UR8
     is reserved: wku v), and the page's own save stores exactly that */
  if (pidW26) await blk(async () => { const { P, E, dA, wk } = W26E; h.sql(`update fin_svc set price=${3 * P} where id='${E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dA}',1300000)`);
    try { const { cx, p } = await login('accountant', 1400, 900, false);
      await p.evaluate(([i, d]) => openInvoiceForm({ plan: i, day: d }), [pidW26, h.today()]); await W(2000);
      const b = await p.evaluate(async ([E, dA, wk]) => { financeState.inv.lines = [{ svc: E, payee: dA, init: dA, qty: 1, wk }]; renderInvoiceForm(); await new Promise(r => setTimeout(r, 300)); const l = financeState.inv.lines[0], r0 = { amt: l._amt, fee: l._fee };
        document.getElementById('fiSave').click(); await new Promise(r => setTimeout(r, 2500)); return r0; }, [E, dA, wk]);
      const sv = live(pidW26).filter(v => v.by !== 'خودکار').flatMap(v => v.lines).filter(l => l.svc === E && l.wk === wk).map(l => [l.qty, l.amt, l.fee].join(','));
      b.sv = sv; ok(b.amt === 3 * P && b.fee === 1300000 && sv.length === 1 && sv[0] === '1,' + 3 * P + ',1300000' && live(pidW26).flatMap(v => v.lines).filter(l => l.svc === E).reduce((a, l) => a + l.amt, 0) === 4 * P,
        'page W26-4: a new form line on the covering work shows UL8\'s ' + 3 * P + ' / 1,300,000 (never the covered UR8) — the server saves exactly that', b);
      await cx.close(); } finally { h.sql(`update fin_svc set price=${P} where id='${E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dA}',500000)`); }
  });
  /* W9-5 (page): a new form after the tariff and share doubled shows a recorded EXT unit with its recorded amount and share —
     exactly what the server saves (W9-4); a typed price is shown as typed */
  if (pidW9) await blk(async () => { const { P } = W9E; h.sql(`update fin_svc set price=${2 * P} where id='${W9E.E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${W9E.E}','${W9E.dA}',900000)`);
    try { const { cx, p } = await login('accountant', 1400, 900, false);
      await p.evaluate(([i, d]) => openInvoiceForm({ plan: i, day: d }), [pidW9, h.today()]); await W(2000);
      const a = await p.evaluate(E => { const i = financeState.inv.lines.findIndex(l => l.svc === E), l = financeState.inv.lines[i]; const tr = i >= 0 ? document.querySelectorAll('#fiSheet .fiT tbody tr')[i] : null;
        return { n: i, amt: l && l._amt, fee: l && l._fee, cell: tr ? tr.querySelectorAll('td.num')[0].textContent : '', price: tr ? tr.querySelector('[data-fil="price"]').value : '' }; }, W9E.E);
      const nf = n => Number(n).toLocaleString('fa-IR'), dg = s => String(s).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[^\d]/g, '');
      ok(a.n >= 0 && a.amt === 2 * P && a.fee === 1000000 && dg(a.cell) === String(2 * P) && dg(a.price) === String(P), 'page W9-5: a new form shows EXT × 2 at the recorded ' + 2 * P + ' (unit price ' + P + ') and share 1,000,000 — not today\'s tariff', a);
      await cx.close(); } finally { h.sql(`update fin_svc set price=${P} where id='${W9E.E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${W9E.E}','${W9E.dA}',500000)`); }
  });
  /* W10-6 (page): A voided, B holds unit 2 (2P) — a new form takes the free unit 1 and shows its recorded P / 500,000 (W9's positions showed 2P); B
     opened from the invoice list and raised to 2 shows P + 2P / 1,400,000 and sends no price (the server prices the units from the ledger) */
  if (pidW10) await blk(async () => { const { P, E, dA, fb } = W10E; h.sql(`update fin_svc set price=${2 * P} where id='${E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dA}',900000)`);
    try { const { cx, p } = await login('accountant', 1400, 900, false);
      await p.evaluate(([i, d]) => openInvoiceForm({ plan: i, day: d }), [pidW10, h.today()]); await W(2000);
      const a = await p.evaluate(E => { const l = financeState.inv.lines.find(l => l.svc === E); return l ? { qty: Number(l.qty), amt: l._amt, fee: l._fee } : null; }, E);
      await p.evaluate(() => { const s = document.getElementById('fiSheet'); if (s) s.hidden = true; });
      const b = await p.evaluate(async ([d, iid, E]) => { const j = await api('finInvList', { from: d, to: d }); financeState.invItems = j.items; const bt = document.createElement('button'); bt.dataset.fied = iid; document.body.append(bt); bt.click(); bt.remove(); await new Promise(r => setTimeout(r, 1500));
        const i = financeState.inv.lines.findIndex(l => l.svc === E), q = document.querySelector(`#fiSheet [data-fil="qty"][data-i="${i}"]`), l0 = financeState.inv.lines[i], before = { amt: l0._amt, fee: l0._fee };
        q.value = '2'; q.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 300)); const l = financeState.inv.lines[i], tr = document.querySelector(`#fiSheet [data-fidel="${i}"]`).closest('tr');
        const keep = api; let sent = null; api = (a1, b1) => a1 === 'finInvSave' ? (sent = b1, Promise.reject(new Error('آزمون'))) : keep(a1, b1); document.getElementById('fiSave').click(); await new Promise(r => setTimeout(r, 400)); api = keep;
        const sl = sent && sent.inv.lines.find(x => x.svc === E); return { before, amt: l._amt, fee: l._fee, cell: tr.querySelectorAll('td.num')[0].textContent, price: sl ? sl.price : 'x', amtFix: sl ? sl.amtFix : 'x' }; }, [h.today(), fb, E]);
      const dg = s => String(s).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[^\d]/g, '');
      ok(a && a.qty === 1 && a.amt === P && a.fee === 500000, 'page W10-6: after the earlier form was voided a new form takes the free unit 1 at its recorded ' + P + ' / 500,000 (not unit 2\'s ' + 2 * P + ')', a);
      ok(b.before.amt === 2 * P && b.before.fee === 900000 && b.amt === 3 * P && b.fee === 1400000 && dg(b.cell) === String(3 * P) && (b.price === undefined || b.price === '' || b.price === null) && (b.amtFix === undefined || b.amtFix === null),
        'page W10-6: the later form raised 1 → 2 from the list shows ' + P + ' + ' + 2 * P + ' / 1,400,000 and sends no stored price', b);
      await cx.close(); } finally { h.sql(`update fin_svc set price=${P} where id='${E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dA}',500000)`); }
  });
  /* W11-6 (page): a form with two lines of one work (unit 1 P / 500,000, unit 2 2P / 900,000) opened from the invoice list — line 1 removed, the line
     that stays still shows ITS unit 2P / 900,000 (W10: 500,000), and the save sends each line's own key (wkl) back */
  if (pidW11) await blk(async () => { const { P, E, dA, fa } = W11E; h.sql(`update fin_svc set price=${2 * P} where id='${E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dA}',900000)`);
    try { const { cx, p } = await login('accountant', 1400, 900, false), F = live(pidW11).find(v => v.id === fa), K = F.lines.filter(l => l.svc === E).map(l => l.wkl);
      const b = await p.evaluate(async ([d, iid, E]) => { const j = await api('finInvList', { from: d, to: d }); financeState.invItems = j.items; const bt = document.createElement('button'); bt.dataset.fied = iid; document.body.append(bt); bt.click(); bt.remove(); await new Promise(r => setTimeout(r, 1500));
        const L = () => financeState.inv.lines.filter(l => l.svc === E).map(l => l._amt + '/' + l._fee), before = L(), keep = api; let sent = null;
        api = (a1, b1) => a1 === 'finInvSave' ? (sent = b1, Promise.reject(new Error('آزمون'))) : keep(a1, b1); document.getElementById('fiSave').click(); await new Promise(r => setTimeout(r, 400)); const k0 = sent && sent.inv.lines.filter(x => x.svc === E).map(x => x.wkl);
        financeState.inv.lines.splice(financeState.inv.lines.findIndex(l => l.svc === E), 1); renderInvoiceForm(); const after = L(); sent = null; document.getElementById('fiSave').click(); await new Promise(r => setTimeout(r, 400)); api = keep;
        const k1 = sent && sent.inv.lines.filter(x => x.svc === E).map(x => x.wkl); const i = financeState.inv.lines.findIndex(l => l.svc === E), tr = document.querySelector(`#fiSheet [data-fidel="${i}"]`).closest('tr');
        return { before, after, k0, k1, cell: tr.querySelectorAll('td.num')[0].textContent }; }, [h.today(), fa, E]);
      const dg = s => String(s).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[^\d]/g, '');
      ok(b.before.join() === P + '/500000,' + 2 * P + '/900000' && b.after.join() === 2 * P + '/900000' && dg(b.cell) === String(2 * P) && K.every(Boolean) && JSON.stringify(b.k0) === JSON.stringify(K) && JSON.stringify(b.k1) === JSON.stringify([K[1]]),
        'page W11-6: line 1 of two removed from the list\'s edit form — the line that stays shows its own ' + 2 * P + ' / 900,000 and every save sends the line keys back', { b, K });
      await cx.close(); } finally { h.sql(`update fin_svc set price=${P} where id='${E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dA}',500000)`); }
  });
  /* W17-3 (page, verifier D1): form F holds A's recorded unit of UR8 (P / 500,000); UR8 is now B's (tariff 2P, B's share 300,000). F opened from the
     invoice list, its line relinked to B's work in the «کار» list: the line now pays B and shows the unit's recorded P with B's share 300,000 — the
     amount and share the server saves (W16: A's share at today's 900,000, the follow unit unknown to the page); the save sends B.
     W23 (P1' «فقط دندان خودش»): F's unit is UR8-of-A's (an orphan); B's UR8 is B's own recorded unit (W28, one tooth, one record: the tooth's record
     P / 300,000 — W27: 2P — billed on the automatic invoice) — the relinked line takes it: the page shows P / 300,000 and the page's own save stores
     exactly that */
  if (pidW17) await blk(async () => { const { P, E, dA, dB, f, wkB } = W17E, fb0 = h.sql(`select amount from fin_fee where svc='${E}' and payee='${dB}'`)[0]; h.sql(`update fin_svc set price=${2 * P} where id='${E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dA}',900000)`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dB}',300000)`);
    try { const { cx, p } = await login('accountant', 1400, 900, false);
      const b = await p.evaluate(async ([d, iid, E, wkB]) => { const j = await api('finInvList', { from: d, to: d }); financeState.invItems = j.items; const bt = document.createElement('button'); bt.dataset.fied = iid; document.body.append(bt); bt.click(); bt.remove(); await new Promise(r => setTimeout(r, 1500));
        const i = financeState.inv.lines.findIndex(l => l.svc === E), sel = document.querySelector(`#fiSheet select[data-fil="wk"][data-i="${i}"]`); if (!sel) return { nosel: true };
        sel.value = wkB; sel.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 300)); renderInvoiceForm(); const l = financeState.inv.lines[i];
        const keep = api; let sent = null; api = (a1, b1) => { if (a1 === 'finInvSave') sent = b1; return keep(a1, b1); }; const r0 = { wk: l.wk === wkB, payee: l.payee, amt: l._amt, fee: l._fee }; document.getElementById('fiSave').click(); await new Promise(r => setTimeout(r, 2500)); api = keep;
        const s = sent && sent.inv.lines.find(x => x.svc === E); return Object.assign(r0, { sp: s && s.payee, swk: s && s.wk === wkB }); }, [h.today(), f, E, wkB]);
      const sv = ((live(pidW17).find(v => v.id === f) || { lines: [] }).lines.find(l => l.svc === E) || {});
      b.dA = dA; b.dB = dB; b.sv = [sv.payee, sv.amt, sv.fee]; ok(b.wk && b.payee === dB && b.amt === P && b.fee === 300000 && b.sp === dB && b.swk && sv.payee === dB && sv.amt === b.amt && sv.fee === b.fee, 'page W17-3 / W23: a held unit\'s line relinked to the assistant who now does its tooth pays him and shows his recorded ' + P + ' / 300,000 (W28) — exactly what the server saves', b);
      await cx.close(); } finally { h.sql(`update fin_svc set price=${P} where id='${E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dA}',500000)`); fb0 ? h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dB}',${fb0.amount})`) : h.sql(`delete from fin_fee where svc='${E}' and payee='${dB}'`); }
  });
  /* W24-2 (page, verifier round 23): a line with a TYPED price (7,000,000; the unit's recorded amount is P) relinked to B's work keeps the typed price —
     the page shows 7,000,000 and the page's own save stores exactly what the page showed (W23 dropped it silently). W17-3 above: a stored price that was
     only the old link's recorded amount is re-priced from the new work's record (with a notice) */
  if (pidW24) await blk(async () => { const { P, E, dA, dB, f, fok, wkB } = W24E, fb0 = h.sql(`select amount from fin_fee where svc='${E}' and payee='${dB}'`)[0]; h.sql(`update fin_svc set price=${2 * P} where id='${E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dA}',900000)`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dB}',300000)`);
    try { const { cx, p } = await login('accountant', 1400, 900, false);
      const b = await p.evaluate(async ([d, iid, E, wkB]) => { const j = await api('finInvList', { from: d, to: d }); financeState.invItems = j.items; const bt = document.createElement('button'); bt.dataset.fied = iid; document.body.append(bt); bt.click(); bt.remove(); await new Promise(r => setTimeout(r, 1500));
        const i = financeState.inv.lines.findIndex(l => l.svc === E), sel = document.querySelector(`#fiSheet select[data-fil="wk"][data-i="${i}"]`); if (!sel) return { nosel: true };
        sel.value = wkB; sel.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 300)); renderInvoiceForm(); const l = financeState.inv.lines[i];
        const keep = api; let sent = null; api = (a1, b1) => { if (a1 === 'finInvSave') sent = b1; return keep(a1, b1); }; const r0 = { wk: l.wk === wkB, payee: l.payee, price: l.price, amt: l._amt, fee: l._fee }; document.getElementById('fiSave').click(); await new Promise(r => setTimeout(r, 2500)); api = keep;
        const s = sent && sent.inv.lines.find(x => x.svc === E); return Object.assign(r0, { sp: s && s.payee, sprice: s && s.price, swk: s && s.wk === wkB }); }, [h.today(), f, E, wkB]);
      const sv = ((live(pidW24).find(v => v.id === f) || { lines: [] }).lines.find(l => l.svc === E) || {});
      b.fok = fok; b.sv = [sv.payee, sv.amt, sv.fee]; ok(fok === true && b.wk && b.payee === dB && Number(b.price) === 7000000 && b.amt === 7000000 && b.sp === dB && b.swk && Number(b.sprice) === 7000000 && sv.payee === dB && sv.amt === b.amt && sv.fee === b.fee,
        'page W24-2: a line with a typed price (7,000,000) relinked to B\'s work keeps the typed price — the page shows 7,000,000 / ' + b.fee + ' and the server saves exactly that', b);
      await cx.close(); } finally { h.sql(`update fin_svc set price=${P} where id='${E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dA}',500000)`); fb0 ? h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dB}',${fb0.amount})`) : h.sql(`delete from fin_fee where svc='${E}' and payee='${dB}'`); }
  });
  /* W25-3 (page, verifier round 24): a saved line with a TYPED AMOUNT (4,000,000 typed in «مبلغ»; its stored price is the recorded P) relinked to B's work
     keeps the typed amount — the page shows 4,000,000 and its own save stores exactly that (W24 deleted the typed amount on every relink: the line silently
     became price × quantity = P) */
  if (pidW25) await blk(async () => { const { P, E, dA, dB, f, fok, f0, wkB } = W25E, fb0 = h.sql(`select amount from fin_fee where svc='${E}' and payee='${dB}'`)[0]; h.sql(`update fin_svc set price=${2 * P} where id='${E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dA}',900000)`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dB}',300000)`);
    try { const { cx, p } = await login('accountant', 1400, 900, false);
      const b = await p.evaluate(async ([d, iid, E, wkB]) => { const j = await api('finInvList', { from: d, to: d }); financeState.invItems = j.items; const bt = document.createElement('button'); bt.dataset.fied = iid; document.body.append(bt); bt.click(); bt.remove(); await new Promise(r => setTimeout(r, 1500));
        const i = financeState.inv.lines.findIndex(l => l.svc === E), sel = document.querySelector(`#fiSheet select[data-fil="wk"][data-i="${i}"]`); if (!sel) return { nosel: true };
        sel.value = wkB; sel.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 300)); renderInvoiceForm(); const l = financeState.inv.lines[i];
        const keep = api; let sent = null; api = (a1, b1) => { if (a1 === 'finInvSave') sent = b1; return keep(a1, b1); }; const r0 = { wk: l.wk === wkB, payee: l.payee, amtFix: l.amtFix, amt: l._amt, fee: l._fee, tot: financeState.inv._total }; document.getElementById('fiSave').click(); await new Promise(r => setTimeout(r, 2500)); api = keep;
        const s = sent && sent.inv.lines.find(x => x.svc === E); return Object.assign(r0, { sp: s && s.payee, samt: s && s.amtFix, swk: s && s.wk === wkB }); }, [h.today(), f, E, wkB]);
      const sv = ((live(pidW25).find(v => v.id === f) || { lines: [] }).lines.find(l => l.svc === E) || {});
      b.fok = fok; b.f0 = f0; b.sv = [sv.payee, sv.amt, sv.fee]; ok(fok === true && Number(f0[1]) === 4000000 && Number(f0[0]) === P && b.wk && b.payee === dB && b.amt === 4000000 && Number(b.samt) === 4000000 && b.sp === dB && b.swk && sv.payee === dB && sv.amt === 4000000 && sv.fee === b.fee,
        'page W25-3: a line with a typed amount (4,000,000, stored price ' + P + ') relinked to B\'s work keeps the typed amount — the page shows 4,000,000 and the server saves exactly that', b);
      await cx.close(); } finally { h.sql(`update fin_svc set price=${P} where id='${E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dA}',500000)`); fb0 ? h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dB}',${fb0.amount})`) : h.sql(`delete from fin_fee where svc='${E}' and payee='${dB}'`); }
  });
  /* W18-4 (page, verifier Q1): W18-2's form F opened from the invoice list, A's line lowered 2 → 1 (it keeps its key) and a new line linked to B's work
     × 1 — the page shows the B line at the recorded amount the server saves (W28: the tooth's record P on both — W27 swap: 2P; the tariff is 3P by now — W17 showed today's 3P), and after the
     page's own save the invoice holds exactly what the page showed */
  for (const Q of pidW18) await blk(async () => { const { kind, id, f, wkB, E, P, dA, dB, X } = Q, fb0 = h.sql(`select amount from fin_fee where svc='${E}' and payee='${dB}'`)[0];
    h.sql(`update fin_svc set price=${3 * P} where id='${E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dA}',900000)`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dB}',300000)`);
    try { const { cx, p } = await login('accountant', 1400, 900, false);
      const b = await p.evaluate(async ([d, iid, E, wkB, dB]) => { const j = await api('finInvList', { from: d, to: d }); financeState.invItems = j.items; const bt = document.createElement('button'); bt.dataset.fied = iid; document.body.append(bt); bt.click(); bt.remove(); await new Promise(r => setTimeout(r, 1500));
        const i = financeState.inv.lines.findIndex(l => l.svc === E), q = document.querySelector(`#fiSheet [data-fil="qty"][data-i="${i}"]`); if (!q) return { noq: true };
        q.value = '1'; q.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 300)); readInvoiceForm();
        financeState.inv.lines.push({ svc: E, payee: dB, init: dB, qty: 1, wk: wkB }); renderInvoiceForm(); await new Promise(r => setTimeout(r, 300));
        const L = financeState.inv.lines.filter(l => l.svc === E).map(l => ({ p: l.payee, amt: l._amt, fee: l._fee })); document.getElementById('fiSave').click(); await new Promise(r => setTimeout(r, 2500));
        return { L, open: !document.getElementById('fiSheet').hidden }; }, [h.today(), f, E, wkB, dB]);
      const sv = (live(id).find(v => v.id === f) || { lines: [] }).lines.filter(l => l.svc === E).map(l => ({ p: l.payee, amt: l.amt, fee: l.fee })), sh = (b.L || []).map(x => ({ p: x.p, amt: x.amt, fee: x.fee }));
      const want = [{ p: dA, amt: X.a, fee: X.fa }, { p: dB, amt: X.b, fee: 300000 }];
      ok(JSON.stringify(sh) === JSON.stringify(want) && JSON.stringify(sv) === JSON.stringify(want), 'page W18-4 (' + kind + ') / W23: a held line lowered 2 → 1 + a line for B — the page shows B at his recorded ' + X.b + ' / 300,000 and the server saves exactly what the page showed', { b, sv, want });
      await cx.close(); } finally { h.sql(`update fin_svc set price=${P} where id='${E}'`); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dA}',500000)`); fb0 ? h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${E}','${dB}',${fb0.amount})`) : h.sql(`delete from fin_fee where svc='${E}' and payee='${dB}'`); }
  });
  /* round 2 page: a saved form opened for editing keeps its links and free marks even when «ذخیره» is pressed before the day's works have loaded
     (the save sends what is stored), and the removal question is asked in that window too */
  await blk(async () => { const { cx, p } = await login('accountant', 1400, 900, false);
    const F = live(pidPage).find(v => v.by !== 'خودکار'), wl = F.lines.find(l => l.wk);
    const r = await p.evaluate(async ([F, wl]) => { const keep = api; window.__w1 = null;
      api = (a, b) => a === 'finSuggest' ? new Promise(() => { }) : a === 'finInvSave' ? (window.__w1 = b, Promise.reject(new Error('آزمون'))) : keep(a, b); /* the works never load */
      openInvoiceForm({ id: F.id, day: F.day, plan: F.plan, pname: F.pname, nid: '', phone: '', pfile: '', note: 'یادداشت', discC: 0, discD: 0, parts: 0, lines: F.lines.map(l => ({ svc: l.svc, payee: l.payee, qty: l.qty, price: l.price, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk, wkn: l.wkn })), fr: [{ wk: wl.wk, qty: 1, wkn: wl.wkn }], wkw: [] });
      await new Promise(r => setTimeout(r, 200)); const wkOn = financeState.inv.wkOn; document.getElementById('fiSave').click(); await new Promise(r => setTimeout(r, 300));
      const sent = window.__w1 && window.__w1.inv, i = financeState.inv.lines.findIndex(l => l.wk); document.querySelector(`#fiSheet [data-fidel="${i}"]`).click(); await new Promise(r => setTimeout(r, 300));
      const q = document.getElementById('fiDelSh'), asked = !!q && !q.hidden; if (asked) document.getElementById('fiDelNo').click(); api = keep;
      return { wkOn, n: sent ? sent.lines.filter(l => l.wk).length : -1, all: F.lines.filter(l => l.wk).length, fr: sent ? sent.fr : null, asked, kept: financeState.inv.lines.length === F.lines.length } }, [F, wl]);
    ok(r.wkOn === false && r.n === r.all && r.n > 0 && r.fr && r.fr.length === 1 && r.fr[0].wk === wl.wk && r.asked && r.kept, 'page R2: saving before the works load sends every stored link and the free mark; removing a linked line still asks', r);
    await cx.close(); });
  for (const [vw, vh] of [[1400, 900], [375, 812]]) await blk(async () => { const { cx, p } = await login('staff', vw, vh, false);
    await p.evaluate(([i, d]) => openExcelEntryForm(i, d), [pidPage, h.today()]); await W(1500);
    await p.evaluate(() => { const b = [...document.querySelectorAll('#fiSheet [data-fidel]')].find(x => { const l = financeState.inv.lines[+x.dataset.fidel]; return l && l.wk && findInvoiceWork(l.wk) }); b.scrollIntoView({ block: 'center' }); b.click() }); await W(500);
    const q = await p.evaluate(() => { const s = document.getElementById('fiDelSh'), r = s && s.querySelector('.in').getBoundingClientRect(), B = s ? [...s.querySelectorAll('.fidelc .btn')] : [], c = s && s.querySelector('.fidelc');
      return { open: s && !s.hidden, free: !!document.getElementById('fiDelFree'), note: s ? (s.querySelector('.note') || {}).textContent || '' : '', dir: s ? getComputedStyle(s.querySelector('.in')).direction : '', nb: B.length, full: B.length === 1 && Math.abs(B[0].getBoundingClientRect().width - c.getBoundingClientRect().width) < 2, inView: !!r && r.left >= -1 && r.right <= innerWidth + 1, noClip: B.every(b => b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1) } });
    ok(q.open && !q.free && /فقط حسابدار/.test(q.note) && q.dir === 'rtl' && q.nb === 1 && q.full && q.inView && q.noClip, 'page R2 reception ' + vw + ': the removal question offers only «برگشت به صورتحساب خودکار» (full width), says free is the accountant\'s, RTL, not clipped', q);
    await shot(p, 'ask-staff-' + vw); await cx.close(); });
  /* W7 page: a kept automatic line whose payee (W6) and service (W7) are no longer active — the edit form opened from the invoice list and the Excel
     form show both in their own lists, marked «(غیرفعال)» (never an empty «— پزشک —»), every line stays visible, and saving keeps the payee and the
     recorded amount; RTL, no side scroll, at 1400 and 375 */
  await blk(async () => { if (!pidW7) throw new Error('W7 plan missing'); const [dA] = docs(), KO = svc('هزینه جراحی کره ای'), E = svc('نسج سخت 1');
    h.sql(`update fin_payee set active=0 where id='${dA.id}'`); h.sql(`update fin_svc set active=0 where id='${KO.id}'`); await trig(pidW7);
    try { const a = autoOf(pidW7)[0], xe = a && a.lines.find(l => l.svc === E.id), xk = a && a.lines.find(l => l.svc === KO.id);
      ok(xe && xe.payee === dA.id && xk && (a.wkw || []).length >= 2, 'W7 page setup: the automatic invoice keeps A (inactive) on the EXT line and the inactive Korean row, with warnings', [xe, xk, a && a.wkw]);
      for (const [vw, vh] of [[1400, 900], [375, 812]]) { const { cx, p } = await login('accountant', vw, vh, false);
        const r = await p.evaluate(async ([id, d, eid, kid]) => { const j = await api('finInvList', { from: d, to: d }); financeState.invItems = j.items; const iv = j.items.find(v => v.plan === id && v.by === 'خودکار' && v.st === 'ok');
          const b = document.createElement('button'); b.dataset.fied = iv.id; document.body.append(b); b.click(); b.remove(); await new Promise(r => setTimeout(r, 1500));
          const s = document.getElementById('fiSheet'), L = financeState.inv.lines, ie = L.findIndex(l => l.svc === eid), ik = L.findIndex(l => l.svc === kid), tx = x => x && x.selectedOptions[0] ? x.selectedOptions[0].textContent : '';
          const sp = s.querySelector(`select[data-fil="payee"][data-i="${ie}"]`), ss = s.querySelector(`select[data-fil="svc"][data-i="${ik}"]`), tr = s.querySelector(`[data-fidel="${ie}"]`).closest('tr');
          const out = { open: !s.hidden, pay: tx(sp), svc: tx(ss), rtl: !!sp && getComputedStyle(sp).direction === 'rtl', amt: tr ? [...tr.querySelectorAll('td.num')].map(x => x.textContent)[0] : '', warn: (s.querySelector('.fiwkw') || {}).textContent || '', ns: document.documentElement.scrollWidth <= innerWidth + 1, rec: iv.lines[ie].amt };
          const keep = api; let sent = null; api = (a1, b1) => a1 === 'finInvSave' ? (sent = b1, Promise.reject(new Error('آزمون'))) : keep(a1, b1); document.getElementById('fiSave').click(); await new Promise(r => setTimeout(r, 400)); api = keep;
          out.sentPay = sent ? sent.inv.lines[ie].payee : null; out.sentAmt = sent ? sent.inv.lines[ie].amtFix : null; return out }, [pidW7, h.today(), E.id, KO.id]);
        ok(r.open && r.pay.includes(dA.name) && /غیرفعال/.test(r.pay) && /هزینه جراحی کره ای/.test(r.svc) && /غیرفعال/.test(r.svc) && r.rtl && r.ns && /هشدار حسابداری/.test(r.warn) && r.sentPay === dA.id && r.sentAmt === xe.amt,
          'W7 page ' + vw + ': the list\'s edit form shows the kept inactive payee «' + dA.name + ' (غیرفعال)» and the inactive service on their lines (RTL, no side scroll); saving sends that payee and the recorded amount', r);
        await shot(p, 'w7-edit-' + vw); await p.evaluate(() => { const s = document.getElementById('fiSheet'); if (s) s.hidden = true; });
        await p.evaluate(([i, d]) => openExcelEntryForm(i, d), [pidW7, h.today()]); await W(1500);
        const x = await p.evaluate(([eid, kid]) => { const s = document.getElementById('fiSheet'), L = financeState.inv.lines, ie = L.findIndex(l => l.svc === eid), ik = L.findIndex(l => l.svc === kid), tx = e => e && e.selectedOptions[0] ? e.selectedOptions[0].textContent : '';
          const sp = s.querySelector(`select[data-fil="payee"][data-i="${ie}"]`), kr = s.querySelector(`[data-fidel="${ik}"]`), del = new Set([...s.querySelectorAll('[data-fidel]')].map(b => b.dataset.fidel));
          return { pay: tx(sp), svc: kr ? kr.closest('tr').querySelector('td').textContent : '', all: L.every((l, i) => del.has(String(i))), ns: document.documentElement.scrollWidth <= innerWidth + 1 } }, [E.id, KO.id]);
        ok(x.pay.includes(dA.name) && /غیرفعال/.test(x.pay) && /غیرفعال/.test(x.svc) && x.all && x.ns, 'W7 page ' + vw + ': the Excel form shows the kept inactive payee and the inactive service, every line of the invoice visible, no side scroll', x);
        await shot(p, 'w7-xl-' + vw); await cx.close(); }
    } finally { h.sql(`update fin_payee set active=1 where id='${dA.id}'`); h.sql(`update fin_svc set active=1 where id='${KO.id}'`); }
  });
  ok(!PE.length, 'no page errors', PE);
} catch (e2) { console.log('ERR', String(e2 && e2.stack || e2).slice(0, 900)); bad++ }
try { if (br) await br.close(); } catch (e) { }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
