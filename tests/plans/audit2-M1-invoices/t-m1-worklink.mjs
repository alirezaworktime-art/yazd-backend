// t-m1-worklink: audit2 money W1 — the owner's final decision: every line of a person's invoice form is LINKED to one recorded work of that plan and day
// (wk), or to none (an extra service); nothing is guessed from line text. xlAuto bills exactly what no live form holds (linked quantity + free marks).
// Cases: in-place edit with the tooth changed through the list; free removal on purpose; removal back to the automatic invoice; a «پیشنهاد» line;
// a service change; qty>1 partly held; two forms; a work gone after the save (lasting warning, nothing moved); the server refuses a bad link, too many
// units and forged fields; void restores after these; a day before m1from unchanged. Page: the «کار» list and the removal question in RTL (1400 / 375,
// light / dark), no side scroll, nothing clipped. Fake patients only.
// Run: node scripts/run-test.mjs tests/plans/audit2-M1-invoices/t-m1-worklink.mjs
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
const sesOf = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg), putSurg = (id, sg) => h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}' where id='${id}'`);
const sum = L => L.reduce((a, v) => a + (Number(v.total) || 0), 0);
const lnQ = L => L.map(l => ({ svc: l.svc, payee: l.payee, qty: l.qty, price: l.price, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk }));
/* units billed per work over all live invoices of the plan (by link); units of lines without a link */
const units = V => { const u = {}; V.flatMap(v => v.lines).forEach(l => { const k = l.wk || '-'; u[k] = (u[k] || 0) + Number(l.qty) }); return u };
const sug = async id => (await h.call('accountant', 'finSuggest', { id, day: h.today() })).lines || [];
/* every current work billed exactly once over the plan's live invoices (+ free marks), nothing else linked */
const once = async id => { const S = await sug(id), V = live(id), u = units(V), fr = {}; V.forEach(v => (v.fr || []).forEach(z => { fr[z.wk] = (fr[z.wk] || 0) + Number(z.qty) }));
  const bad = S.filter(w => (u[w.wk] || 0) + (fr[w.wk] || 0) !== Number(w.qty)).map(w => [w.wkn, w.qty, u[w.wk] || 0, fr[w.wk] || 0]); return { ok: !bad.length, bad, u, fr } };
const accSave = (inv, by = 'حسابدار تست') => h.call('accountant', 'finInvSave', { by, inv: Object.assign({ discC: 0, discD: 0, parts: 0, pays: [], note: '' }, inv) });
const trig = id => h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: svc('GBR 2').id, qty: 1, doc: docP(), by: 'منشی' }); /* a later day work: xlAuto runs again */
let br;
try {
  /* a plan whose in-place form linked every work; then the session moves implant k1 to k3 and a day work is added (xlAuto runs) */
  const goneSetup = async name => { const id = await mk(name); await h.must('surgery', 'surgSave', surgQ(id)); const a = live(id)[0], ks = Object.keys(sesOf(id).sessions.slice(-1)[0].imp), [k1] = ks;
    const e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), note: 'اصلاح حسابدار' }), n0 = autoOf(id).length, o0 = await once(id);
    const F0 = live(id).find(v => v.id === a.id); const sg = sesOf(id), ses = sg.sessions[sg.sessions.length - 1], k3 = ['LL6', 'LR6', 'UL7', 'LL7'].find(t => !ks.includes(t));
    ses.imp[k3] = Object.assign({}, ses.imp[k1]); delete ses.imp[k1]; putSurg(id, sg); const w = await trig(id);
    return { id, a, k1, k3, e, n0, o0, F0, w }; };
  let pidPage = '';
  /* ===== A: in-place edit; the session changes later (tooth k1 → k3): lasting warning, nothing moved; the accountant picks k3 in the list ===== */
  await blk(async () => {
    const { id, a, k1, k3, e, n0, o0, F0, w } = await goneSetup('آزمایشی پیوند دندان عوض‌شده');
    ok(a.by === 'خودکار' && a.lines.every(l => l.wk && l.wkn) && a.lines.some(l => l.wk === 't:' + k1) && a.lines.some(l => /^s:/.test(l.wk)), 'W1 A setup: every automatic line carries its work link and label', a.lines.map(l => [l.wk, l.wkn]));
    ok(e.ok && n0 === 0 && o0.ok, 'W1 A: the in-place form holds every work; no automatic invoice', [e, o0]);
    const F = live(id).find(v => v.id === a.id), au = autoOf(id);
    ok(w.ok && F.wkw && F.wkw.length === 1 && new RegExp('دندان ' + k1).test(F.wkw[0]) && JSON.stringify(F.lines) === JSON.stringify(F0.lines) && F.total === F0.total && au.length === 1 && units(au)['t:' + k3] === 1 && F.lines.some(l => l.wk === 't:' + k1),
      'W1 A: the gone implant ' + k1 + ' gets a lasting warning naming it on the form; the form is not touched; the new ' + k3 + ' is billed on the automatic invoice', [F.wkw, units(au)]);
    const ls = await h.call('accountant', 'finInvList', { from: h.today(), to: h.today() }), li = (ls.items || []).find(v => v.id === a.id);
    ok(li && li.wkw && /دندان/.test(li.wkw), 'W1 A: the invoice list carries the warning', li && li.wkw);
    const bad1 = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(F.lines), note: 'دوباره' });
    ok(bad1.ok === false && new RegExp('دندان ' + k1).test(bad1.error || ''), 'W1 A: saving the form again with the gone link is refused with a Persian message naming the tooth', bad1);
    const L2 = lnQ(F.lines).map(l => l.wk === 't:' + k1 ? Object.assign(l, { wk: 't:' + k3 }) : l); /* the tooth changed through the list */
    const e2 = await accSave({ id: a.id, day: a.day, plan: id, lines: L2, note: 'دندان ' + k3 }), F2 = live(id).find(v => v.id === a.id), au2 = autoOf(id);
    ok(e2.ok && !F2.wkw && F2.lines.some(l => l.wk === 't:' + k3 && new RegExp('دندان ' + k3).test(l.wkn)) && au2.length === 1 && au2[0].lines.length === 1 && au2[0].lines[0].svc === svc('GBR 2').id && (await once(id)).ok,
      'W1 A: the line moved to ' + k3 + ' through the list — the warning is gone, ' + k3 + ' leaves the automatic invoice (only the day work stays); every work billed once', [e2, F2.wkw, au2.map(v => v.lines.map(l => l.name))]);
    const vd = await h.call('accountant', 'finInvVoid', { iid: a.id, note: 'آزمون', by: 'حسابدار تست' }), R = live(id);
    ok(vd.ok && R.length === 1 && R[0].by === 'خودکار' && (await once(id)).ok && !vd.left, 'W1 A: voiding the corrected form puts every current work on the automatic invoice once', [vd, R.map(v => [v.by, v.lines.map(l => l.wk)])]);
  });
  await blk(async () => { pidPage = (await goneSetup('آزمایشی صفحه‌ی پیوند کار')).id; });
  /* ===== B: free removal on purpose / C: removal back to the automatic invoice ===== */
  await blk(async () => {
    const id = await mk('آزمایشی حذف رایگان'); await h.must('surgery', 'surgSave', surgQ(id)); const a = live(id)[0], ext = a.lines.find(l => l.name === 'EXT IMPLANT');
    const e = await accSave({ id: a.id, day: a.day, plan: id, lines: lnQ(a.lines.filter(l => l !== ext)), fr: [{ wk: ext.wk, qty: ext.qty, wkn: 'جعلی' }], note: 'کشیدن رایگان' });
    const F = live(id).find(v => v.id === a.id), w = await trig(id), V = live(id), au = autoOf(id);
    ok(e.ok && F.fr && F.fr.length === 1 && F.fr[0].wk === ext.wk && F.fr[0].qty === ext.qty && F.fr[0].wkn !== 'جعلی' && !V.flatMap(v => v.lines).some(l => l.name === 'EXT IMPLANT') && au.length === 1 && au[0].lines.length === 1 && (await once(id)).ok,
      'W1 B: EXT removed as free stays free (structured mark with the server\'s label); only the later day work is on the automatic invoice', [F.fr, V.map(v => [v.by, v.lines.map(l => l.name)])]);
    const id2 = await mk('آزمایشی حذف برگشت خودکار'); await h.must('surgery', 'surgSave', surgQ(id2)); const b = live(id2)[0], ex2 = b.lines.find(l => l.name === 'EXT IMPLANT');
    const e2 = await accSave({ id: b.id, day: b.day, plan: id2, lines: lnQ(b.lines.filter(l => l !== ex2)), note: 'کشیدن به خودکار' }), V2 = live(id2), a2 = autoOf(id2);
    ok(e2.ok && a2.length === 1 && a2[0].lines.length === 1 && a2[0].lines[0].wk === ex2.wk && a2[0].total === ex2.amt && sum(V2) === sum([b]) && !V2.find(v => v.id === b.id).fr && (await once(id2)).ok,
      'W1 C: EXT removed without a free mark goes back to the automatic invoice at once (billed once, total unchanged)', V2.map(v => [v.by, v.total, v.lines.map(l => l.name)]));
    /* void restore: voiding the in-place form with the free mark brings the automatic invoice back with every recorded line (EXT too) */
    const vd = await h.call('accountant', 'finInvVoid', { iid: a.id, note: 'آزمون', by: 'حسابدار تست' }), R = live(id);
    ok(vd.ok && vd.auto && R.length === 1 && R[0].by === 'خودکار' && R[0].lines.some(l => l.name === 'EXT IMPLANT') && (await once(id)).ok && !vd.left, 'W1 B: voiding that form restores the automatic invoice; the free mark goes with the form (every work billed once)', [vd, R.map(v => [v.by, v.lines.map(l => l.name)])]);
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

  /* ===== page: the «کار» list, the warning and the removal question (RTL; 1400 / 375; light / dark) ===== */
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const login = async (role, vw, vh, dark) => { const cx = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: dark ? 'dark' : 'light' }); await cx.route(/googleapis|gstatic/, r => r.abort()); const p = await cx.newPage(); p.on('pageerror', x => PE.push(x.message.slice(0, 200))); p.on('dialog', d => d.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return { cx, p } };
  const shot = (p, n) => p.screenshot({ path: (process.env.SHOTS || process.env.TEMP || '/tmp') + '/w1-' + n + '.png' });
  const inside = (sel, box) => `(()=>{const b=document.querySelector('${box}').getBoundingClientRect();return [...document.querySelectorAll('${sel}')].filter(e=>e.offsetParent).every(e=>{const r=e.getBoundingClientRect();return r.right<=b.right+1&&r.left>=b.left-1})})()`;
  for (const [vw, vh, dark] of [[1400, 900, false], [375, 812, false], [1400, 900, true], [375, 812, true]]) { await blk(async () => {
    const tag = vw + (dark ? '-dark' : '-light'), { cx, p } = await login('accountant', vw, vh, dark);
    await p.evaluate(([i, d]) => xfOpenId(i, d), [pidPage, h.today()]); await W(1500);
    const v = await p.evaluate(() => { const s = document.getElementById('fiSheet'), S = [...s.querySelectorAll('select[data-fil="wk"]')], w = s.querySelector('.fiwkw');
      return { open: !s.hidden, n: S.length, rtl: S.every(x => getComputedStyle(x).direction === 'rtl'), opt0: S[0] ? S[0].options[0].textContent : '', gone: S.some(x => /دیگر نیست/.test(x.selectedOptions[0] ? x.selectedOptions[0].textContent : '')), warn: w ? w.textContent : '', faDigits: !/[0-9]/.test(S.map(x => [...x.options].map(o => o.textContent).join('')).join('').replace(/[A-Za-z]{2}\d/g, '')) } });
    ok(v.open && v.n >= 3 && v.rtl && /بدون کار/.test(v.opt0) && v.gone && /هشدار حسابداری/.test(v.warn) && /دندان/.test(v.warn) && v.faDigits, 'page ' + tag + ': each line has the RTL «کار» list (no work first), the gone work is selected and named, the red warning names the tooth, Persian digits', v);
    const fit = await p.evaluate(inside('#fiSheet .fiwk select', '#fiSheet .in')); const ns = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    ok(ns, 'page ' + tag + ': no side scroll of the page'); await shot(p, 'form-' + tag);
    /* the removal question */
    await p.evaluate(() => { const b = [...document.querySelectorAll('#fiSheet [data-fidel]')].find(x => { const l = FIN.inv.lines[+x.dataset.fidel]; return l && l.wk && fiW(l.wk) }); b.scrollIntoView({ block: 'center' }); b.click() }); await W(500);
    const q = await p.evaluate(() => { const s = document.getElementById('fiDelSh'), r = s && s.querySelector('.in').getBoundingClientRect(), B = s ? [...s.querySelectorAll('.fidelc .btn')] : [];
      return { open: s && !s.hidden, t: s ? s.textContent : '', dir: s ? getComputedStyle(s.querySelector('.in')).direction : '', inView: !!r && r.left >= -1 && r.right <= innerWidth + 1, nb: B.length, noClip: B.every(b => b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1), bin: B.every(b => { const x = b.getBoundingClientRect(); return x.left >= r.left - 1 && x.right <= r.right + 1 }) } });
    ok(q.open && /رایگان \(عمداً بدون هزینه\)/.test(q.t) && /برگشت به صورتحساب خودکار/.test(q.t) && q.dir === 'rtl' && q.inView && q.nb === 2 && q.noClip && q.bin, 'page ' + tag + ': removing a linked line asks in Persian with the two choices; the dialog is RTL, inside the screen, its buttons not clipped', q);
    await shot(p, 'ask-' + tag);
    await p.click('#fiDelFree'); await W(400);
    const fr = await p.evaluate(() => ({ n: (FIN.inv.fr || []).length, box: !!document.querySelector('#fiSheet .fifr'), t: (document.querySelector('#fiSheet .fifr') || {}).textContent || '' }));
    ok(fr.n === 1 && fr.box && /رایگان/.test(fr.t), 'page ' + tag + ': «رایگان» keeps a free mark shown on the form', fr);
    const fbx = await p.evaluate(inside('#fiSheet .fifrc', '#fiSheet .in')); ok(fbx && fit, 'page ' + tag + ': the list and the free marks stay inside the sheet', [fit, fbx]); await shot(p, 'free-' + tag);
    await p.click('#fiSheet [data-fifr="0"]'); await W(300); ok(await p.evaluate(() => !(FIN.inv.fr || []).length && !document.querySelector('#fiSheet .fifr')), 'page ' + tag + ': the free mark can be taken off again');
    await cx.close(); }); }
  ok(!PE.length, 'no page errors', PE);
} catch (e2) { console.log('ERR', String(e2 && e2.stack || e2).slice(0, 900)); bad++ }
try { if (br) await br.close(); } catch (e) { }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
