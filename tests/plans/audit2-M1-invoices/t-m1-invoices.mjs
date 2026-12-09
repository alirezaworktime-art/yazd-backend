// t-m1-invoices: audit2 money group M1 (invoices) — report items #1 (raw 11), #2 (raw 29), #3 (raw 28), #4 (raw 37). Fake patients only.
//  #1 the surgery login gets the plan without the money keys: the server works out actual / planned / difference from the full stored plan (a whole
//     plan done = no difference, also with a general discount; a partial surgery = the full-record count); reception's settlement counts again
//  #2 a person's invoice of the day is never touched and the later work of that day goes on a separate automatic invoice (nothing lost, nothing twice)
//  #3 a stage move (uncovery appointment done → «impr») is not billed; the real prosthesis session is billed once; an older untyped session keeps its lines
//  #4 reception / consultant edit only today's automatic invoice of the same patient; prices come from the tariff / recorded line; totals in the change log
//  review: a system-priced service (guide / pk4 / re-implant) is never free-priced; lines a person removed are not billed again; a person's form made after
//     the automatic invoice reduces it at once; part of a fixed-total pk4 line keeps its share only; days before this release keep the old rules; reception's
//     recount is taken only for an estimate and within the hidden amounts; history / change log hold the stored surgery cost; net in the change log
//  money R1: #1/#7 a changed brand group is not billed twice; #2 voiding a person's form bills the day's work again; #10 a past day work is deleted only by
//     the accountant; #11 the consultant's global discount stays a total discount in the doctors' report after reception saves the automatic invoice
//  money round 2 (R1): (a) a person's line whose service changed and a removed cover line never let another tooth go unbilled (the reviewer's case,
//     also without the line's tooth text); (b) voiding a person's form RESTORES the automatic invoice it reduced / voided / replaced with its recorded
//     amounts and doctor shares (a later tariff change is not used); an automatic invoice voided by hand is not rebuilt (the answer counts the works left);
//     (c) gdT: the consultant's global discount is stored on the invoice; pk1 counts only it (not a person's extra discount); the doctors' report ignores
//     text appended to the note
//  money round 3 (R1 verifier): (a) a removed cover line of a deleted tooth never covers a new tooth; (b) the hand-void check is per invoice; a form
//     with no record (saved before the session, or its automatic invoice saved in place by another person) bills its works again on void; a restore
//     never changes a line still on the automatic invoice; the void message in تومان (net)
//  money round 4 (R3 verifier): (a) a cover row deleted and typed again as a plain row still covers its implant after the tooth is corrected;
//     (b) a partly covered day work of qty 2 comes back whole at its recorded amount and share after a tariff change
//  money round 6 (R5 verifier): a line of an in-place form typed with a tooth number that was no work when saved (rt) stays the retyped row: a later
//     implant on that number is billed on the automatic invoice (with a warning), also after the form is saved again and with the service changed;
//     a line typed ahead with no deleted cover row holds that implant; «پیشنهاد» for a recorded work is not marked
//  money R2: #8 Excel sheet «2» counts the balance before the day and the day's payments once per patient per day (two invoices of one day)
// Run: node scripts/run-test.mjs tests/plans/audit2-M1-invoices/t-m1-invoices.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const blk = async f => { try { await f(); } catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)); } };
const OLD = REC.queueAdd[0].req.id;
const mk = async (name, conf) => { const id = await h.add(name); await h.plan(id, name); if (conf) await conf(id); else await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const surgQ = (id, finish = true) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = finish; return q };
const SG = id => { const o = h.sql(`select settle, total, surg from plans where id='${id}'`)[0]; return Object.assign({ settle: o.settle, total: o.total }, JSON.parse(o.surg || '{}')) };
const inv = id => h.sql(`select id, no, day, st, by, total, net, lines from fin_inv where plan='${id}' order by no`).map(v => Object.assign(v, { lines: JSON.parse(v.lines) }));
const svc = n => h.sql(`select id, name, price from fin_svc where name='${n}'`)[0];
const clinic = () => h.sql(`select id from fin_payee where kind='clinic' limit 1`)[0].id;
const docP = () => h.sql(`select id from fin_payee where kind='doctor' limit 1`)[0].id;
const sum = L => L.reduce((a, v) => a + (Number(v.total) || 0), 0);
let br;
try {
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const login = async (role, vw = 1400, vh = 900, dark = false) => { const cx = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: dark ? 'dark' : 'light' }); await cx.route(/googleapis|gstatic/, r => r.abort()); const p = await cx.newPage(); p.on('pageerror', x => PE.push(x.message.slice(0, 200))); p.on('dialog', d => d.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return { cx, p } };
  const shot = (p, n) => p.screenshot({ path: (process.env.SHOTS || process.env.TEMP || '/tmp') + '/m1-' + n + '.png' });
  const cons = await login('consultant'), surg = await login('surgery'), staff = await login('staff');
  /* the surgery tablet's own numbers (as surgCommit) for a session of the given teeth of the plan; and the full-record count of the consultant page */
  const tab = (id, teeth) => surg.p.evaluate(async ([id, teeth]) => { const j = await api('queue', { ver: '', qh: '' }); const x = (j.items || []).find(i => i.id === id); const rec = fromDoc(id, x.data);
    const st = sessionStart(rec.s, []); const imp = {}; Object.keys(st.R.imp.sel).forEach(k => { if (!st.R.imp.sel[k]) return; if (teeth && !teeth.includes(k)) { st.R.imp.sel[k] = false; return; } imp[k] = { b: 'IZEN', g: rec.brand, d: '4', l: '10', ht: 'heal', rs: 'new' }; });
    const ses = { s: secDoc(st.R), imp }; const a0 = surgActual(rec, [ses]); const on = typeof discOn === 'function' && discOn(rec);
    return { pay: x.data.pay || null, planned: planTotal(rec), actual: on ? a0 - discAmt(rec, a0) : a0, cq: on ? discPct(rec) : 0, ses }; }, [id, teeth || null]);
  const full = (id, sessions) => cons.p.evaluate(async ([id, sessions]) => { const j = await api('get', { id }); const r = fromDoc(id, j.data || {}); const a0 = surgActual(r, sessions); return { planned: planTotal(r), actual: (typeof discOn === 'function' && discOn(r)) ? a0 - discAmt(r, a0) : a0 }; }, [id, sessions]);
  const save = async (id, t, finish = true) => { const q = surgQ(id, finish); q.session.s = t.ses.s; q.session.imp = t.ses.imp; q.actual = t.actual; q.planned = t.planned; q.cq = t.cq; return h.call('surgery', 'surgSave', q) };

  /* ================= #1 surgery cost from the full stored plan ================= */
  await blk(async () => {
    const id = await mk('آزمایشی جراحی کامل'); const r = await h.call('surgery', 'surgSave', surgQ(id)); const s = SG(id);
    ok(r.ok && s.planned === 51000000 && s.actual === 51000000 && s.diff === 0 && s.settle !== 'pending', '#1 recorded tablet session (50,000,000 / 50,000,000 without the uncover fee): no false difference, total 51,000,000', [r.ok, s.planned, s.actual, s.diff, s.settle]);
    const g = await h.call('surgery', 'get', { id }); ok(g && g.ok && !(g.data && g.data.pay && ('unc' in g.data.pay || 'gdv' in g.data.pay || 'cash' in g.data.pay)), '#1 the surgery login still gets no money keys', g && g.data && g.data.pay);
    ok(r && r.actual === undefined, 'review: the surgery login\'s answer carries no stored amount', r);
    const au = h.sql(`select info from audit where action='surgSave' and target='${id}' order by at desc limit 1`)[0], ai = au ? JSON.parse(au.info) : {};
    const ev = h.sql(`select detail from events where plan='${id}' and kind='surgSave'`).map(v => v.detail).join(' / ');
    ok(ai.actual === 51000000 && ai.est === 1 && /51,000,000/.test(ev) && /برآورد/.test(ev) && !/50,000,000/.test(ev), 'review: change log and patient history hold the stored cost 51,000,000 (estimate)', [ai, ev]);
  });
  await blk(async () => {
    const name = 'آزمایشی تخفیف کلی'; const id = await mk(name, async id => { const q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action;
      Object.assign(q.record.data.pay, { gdv: '3,000,000', gdm: 'a', gdw: 'c', gdwhy: 'تخفیف آزمون' });
      q.record.total = await cons.p.evaluate(d => planTotal(fromDoc('x', d)), q.record.data); q.record.data.updatedAt = new Date(Date.now() + h.off() * 864e5).toISOString(); q.next = 'book'; q.sendId = uuid(); await h.must('consultant', 'queueOpen', { id });
      q.record.data._v = h.sql(`select json_extract(data,'$.updatedAt') v from plans where id='${id}'`)[0].v; await h.must('consultant', 'confirm', q); });
    const t = await tab(id); const r = await save(id, t); const s = SG(id);
    ok(r.ok && s.total === 48000000 && t.planned !== s.total && s.diff === 0 && s.actual === 48000000 && s.settle !== 'pending', '#1 general discount 3,000,000: the tablet planned ' + t.planned + ' but the server records no difference', [t.planned, t.actual, s.total, s.actual, s.diff, s.settle]);
  });
  let pidPart = '';
  await blk(async () => {
    const id = pidPart = await mk('آزمایشی جراحی ناقص'); const t = await tab(id, ['UR6']); const r = await save(id, t); const s = SG(id), f = await full(id, s.sessions);
    ok(r.ok && f.planned === s.total && s.actual === f.actual && s.diff === f.actual - s.total && s.diff < 0 && s.settle === 'pending' && s.est === 1, '#1 one of two implants placed: the server amount = the full-record count (uncover fee of the missing implant off too)', [t.actual, t.planned, s.actual, f, s.diff, s.settle, s.est]);
    /* reception settles from its own page: the amount is counted again from the full record */
    h.sql(`update plans set surg=json_set(surg,'$.actual',${t.actual},'$.diff',${t.actual - s.total}) where id='${id}'`); /* as an older tablet record left it */
    const sd = await staff.p.evaluate(async id => { try { return await api('settleDone', { id, pays: [], refund: null, note: 'آزمون تسویه', by: 'منشی' }) } catch (e) { return { err: e.message } } }, id);
    const s2 = SG(id); ok(sd && sd.ok && s2.actual === f.actual && s2.settledDiff === f.actual - s.total && s2.settle === 'done' && !s2.est, '#1 reception\'s settlement counts the surgery cost again from the full record', [sd, s2.actual, s2.settledDiff, s2.settle]);
    ok(h.sql(`select count(*) n from events where plan='${id}' and kind='fx5ac'`)[0].n === 1, '#1 the recount is in the patient history');
  });
  await blk(async () => { /* review: a forged reception amount is not taken */
    const id = await mk('آزمایشی تسویه ساختگی'); const t = await tab(id, ['UR6']); await save(id, t); const s = SG(id);
    const sd = await h.call('staff', 'settleDone', { id, actual: 0, pays: [], refund: null, note: 'آزمون', by: 'منشی' }); const s2 = SG(id);
    ok(s.settle === 'pending' && sd.ok && s2.actual === s.actual && s2.settledDiff === s.diff && h.sql(`select count(*) n from events where plan='${id}' and kind='fx5ac'`)[0].n === 0, 'review: reception\'s forged amount 0 is not taken; the stored cost stays', [sd, s.actual, s2.actual, s2.settledDiff, s.diff]);
  });

  /* ================= #2 a person's invoice and the automatic one ================= */
  let pidTwo = '';
  await blk(async () => {
    const id = pidTwo = await mk('آزمایشی صورتحساب منشی'); const ct = svc('CT scan') || h.sql(`select id, name, price from fin_svc where rule='clinic' limit 1`)[0];
    const m = await h.call('staff', 'finInvSave', { by: 'منشی', inv: { day: h.today(), plan: id, lines: [{ svc: ct.id, qty: 1, payee: clinic(), init: clinic() }], pays: [] } }); ok(m.ok, '#2 reception saves its own invoice of today first', m);
    const man0 = inv(id)[0]; await h.must('surgery', 'surgSave', surgQ(id)); const L = inv(id), man = L.find(v => v.id === man0.id), au = L.filter(v => v.by === 'خودکار' && v.st === 'ok');
    ok(man && man.total === man0.total && JSON.stringify(man.lines) === JSON.stringify(man0.lines) && man.by === 'منشی', '#2 the person\'s invoice is not touched', man);
    ok(au.length === 1 && au[0].total === 15000000 && au[0].lines.length === 3 && !au[0].lines.some(l => l.svc === ct.id), '#2 the surgery of the same day is on a separate automatic invoice (3 lines, 15,000,000)', au.map(v => [v.total, v.lines.map(l => l.name)]));
    /* the accountant corrects that automatic invoice (it becomes a person's invoice); later work of the day goes on a new automatic one, once */
    const a = au[0]; const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: a.lines.map(l => ({ svc: l.svc, payee: l.payee, qty: l.qty, price: l.price, init: l.init, fee0: l.fee0, why: l.why })), discC: 0, discD: 0, parts: 0, pays: [], note: 'اصلاح حسابدار' } });
    const before = inv(id).filter(v => v.st === 'ok'); ok(e.ok && before.every(v => v.by !== 'خودکار'), '#2 accountant\'s correction: no automatic invoice left that day', before.map(v => v.by));
    const g2 = svc('GBR 2'); let w = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: g2.id, qty: 1, doc: docP(), by: 'منشی' });
    let after = inv(id).filter(v => v.st === 'ok'), na = after.filter(v => v.by === 'خودکار');
    ok(w.ok && na.length === 1 && na[0].lines.length === 1 && na[0].lines[0].svc === g2.id && na[0].total === g2.price, '#2 a day work after the corrections goes on its own automatic invoice', na.map(v => v.lines.map(l => l.name)));
    ok(before.every(b => { const x = after.find(v => v.id === b.id); return x && x.total === b.total && JSON.stringify(x.lines) === JSON.stringify(b.lines) }), '#2 the corrected invoices stay as they were');
    w = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: g2.id, qty: 1, doc: docP(), by: 'منشی' }); after = inv(id).filter(v => v.st === 'ok'); na = after.filter(v => v.by === 'خودکار');
    ok(w.ok && na.length === 1 && na[0].total === 2 * g2.price && sum(after) === sum(before) + 2 * g2.price, '#2 a second day work joins the same automatic invoice; nothing billed twice', [na.length, na.map(v => v.total), sum(after), sum(before)]);
  });
  await blk(async () => { /* control: a day without a person's invoice is as before */
    const id = await mk('آزمایشی صورتحساب شاهد'); await h.must('surgery', 'surgSave', surgQ(id)); const L = inv(id);
    ok(L.length === 1 && L[0].by === 'خودکار' && L[0].total === 15000000, '#2 control: one automatic invoice of 15,000,000', L.map(v => [v.by, v.total]));
  });
  const lnQ = L => L.map(l => ({ svc: l.svc, payee: l.payee, qty: l.qty, price: l.price, init: l.init, fee0: l.fee0, why: l.why, ref: l.ref }));
  await blk(async () => { /* review: a line the accountant removed from the automatic invoice is not billed again by later work */
    const id = await mk('آزمایشی حذف ردیف'); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0], ext = a.lines.find(l => l.name === 'EXT IMPLANT');
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(a.lines.filter(l => l !== ext)), discC: 0, discD: 0, parts: 0, pays: [], note: 'بدون کشیدن' } });
    const g2 = svc('GBR 2'); const w = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: g2.id, qty: 1, doc: docP(), by: 'منشی' }); const L = inv(id).filter(v => v.st === 'ok'), na = L.filter(v => v.by === 'خودکار');
    ok(e.ok && w.ok && !!ext && na.length === 1 && na[0].lines.length === 1 && na[0].lines[0].svc === g2.id && !L.flatMap(v => v.lines).some(l => l.name === 'EXT IMPLANT') && sum(L) === 10000000 + g2.price, 'review: the removed line stays removed; only the new day work is billed', L.map(v => [v.by, v.total, v.lines.map(l => l.name)]));
  });
  await blk(async () => { /* review: a person's new form after the automatic invoice reduces it at once */
    const id = await mk('آزمایشی فرم بعد از خودکار'); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0];
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: '', day: a.day, plan: id, lines: lnQ(a.lines).map(l => Object.assign(l, { ref: undefined })), discC: 0, discD: 0, parts: 0, pays: [], note: 'فرم دستی' } });
    const L = inv(id), live = L.filter(v => v.st === 'ok');
    ok(e.ok && live.length === 1 && live[0].by !== 'خودکار' && sum(live) === 15000000 && L.find(v => v.id === a.id).st === 'void', 'review: the automatic invoice is voided; each line is billed once (15,000,000)', L.map(v => [v.by, v.st, v.total]));
  });
  await blk(async () => { /* review: a day before this release keeps the old rule (a person's form stops the automatic invoice) */
    const k0 = h.sql(`select v from kv where k='m1from'`)[0]; ok(k0 && /^\d{4}-\d\d-\d\d$/.test(k0.v), 'review: the release day is kept (kv m1from)', k0);
    h.sql(`update kv set v='2099-01-01' where k='m1from'`);
    try { const id = await mk('آزمایشی روز قدیم'), ct = svc('CT scan') || h.sql(`select id from fin_svc where rule='clinic' limit 1`)[0];
      const m = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { day: h.today(), plan: id, lines: [{ svc: ct.id, qty: 1, payee: clinic(), init: clinic() }], pays: [] } });
      await h.must('surgery', 'surgSave', surgQ(id)); const L = inv(id).filter(v => v.st === 'ok');
      ok(m.ok && L.length === 1 && L[0].by !== 'خودکار', 'review: old day — no separate automatic invoice is written beside the person\'s form', L.map(v => [v.by, v.total])); }
    finally { h.sql(`update kv set v='${k0.v}' where k='m1from'`); }
  });

  /* ================= audit2 money R1 ================= */
  await blk(async () => { /* R1 #1/#7: an implant on a person's form whose brand group changes later is not billed again */
    const id = await mk('آزمایشی تغییر گروه برند'); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0];
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), discC: 100000, discD: 0, parts: 0, pays: [], note: 'تخفیف حسابدار' } });
    const sg = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg), ses = sg.sessions[sg.sessions.length - 1], k = Object.keys(ses.imp)[0], g0 = ses.imp[k].g;
    ses.imp[k].g = g0 === 'sw' ? 'it' : 'sw'; h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}' where id='${id}'`);
    const fs = await h.call('accountant', 'finSuggest', { id, day: h.today() }), nl = fs.lines.find(l => new RegExp('دندان ' + k + '$').test(l.why || '')), ol = a.lines.find(l => new RegExp('دندان ' + k + '$').test(l.why || ''));
    ok(e.ok && nl && ol && nl.svc !== ol.svc, 'R1 #1 setup: tooth ' + k + ' now suggests another service than the person\'s form holds', [e, nl && nl.name, ol && ol.name]);
    const g2 = svc('GBR 2'); const w = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: g2.id, qty: 1, doc: docP(), by: 'منشی' });
    const L = inv(id).filter(v => v.st === 'ok'), na = L.filter(v => v.by === 'خودکار'), T = L.flatMap(v => v.lines).filter(l => new RegExp('دندان ' + k + '$').test(l.why || ''));
    ok(w.ok && na.length === 1 && na[0].lines.length === 1 && na[0].lines[0].svc === g2.id && T.length === 1 && sum(L) === 15000000 + g2.price, 'R1 #1/#7: the tooth stays billed once (on the person\'s form); only the new day work goes on the automatic invoice', L.map(v => [v.by, v.total, v.lines.map(l => l.name)]));
  });
  await blk(async () => { /* R1 #2: voiding the person's form puts the day's work back on the automatic invoice */
    const id = await mk('آزمایشی ابطال فرم دستی'); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0];
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: '', day: a.day, plan: id, lines: lnQ(a.lines).map(l => Object.assign(l, { ref: undefined })), discC: 0, discD: 0, parts: 0, pays: [], note: 'فرم دستی' } });
    const H = inv(id).find(v => v.id === e.id); ok(e.ok && H && inv(id).find(v => v.id === a.id).st === 'void', 'R1 #2 setup: the person\'s form voided the automatic invoice');
    const vd = await h.call('accountant', 'finInvVoid', { iid: e.id, note: 'تکراری', by: 'حسابدار تست' }); const L = inv(id).filter(v => v.st === 'ok');
    ok(vd.ok && vd.auto && L.length === 1 && L[0].by === 'خودکار' && L[0].id === vd.auto && sum(L) === 15000000 && L[0].lines.length === a.lines.length, 'R1 #2: after the void the work is billed again on the automatic invoice (15,000,000)', [vd, L.map(v => [v.by, v.total])]);
    const doc = h.sql(`select doc from fin_inv where id='${vd.auto}'`)[0].doc, dl = doc ? h.sql(`select count(*) n from fin_doc where id='${doc}' and st<>'void'`)[0].n : 0;
    ok(dl === 1, 'R1 #2: the new automatic invoice has its live voucher', doc);
    /* voiding an automatic invoice itself does not rebuild it */
    const v2 = await h.call('accountant', 'finInvVoid', { iid: vd.auto, note: 'آزمون', by: 'حسابدار تست' }); ok(v2.ok && !v2.auto && inv(id).filter(v => v.st === 'ok').length === 0, 'R1 #2: voiding the automatic invoice itself is not undone', v2);
  });
  await blk(async () => { /* R1 #2: a day before this release keeps the old rule (no rebuild) */
    const k0 = h.sql(`select v from kv where k='m1from'`)[0].v;
    try { const id = await mk('آزمایشی ابطال روز قدیم'), ct = svc('CT scan') || h.sql(`select id from fin_svc where rule='clinic' limit 1`)[0];
      const m = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { day: h.today(), plan: id, lines: [{ svc: ct.id, qty: 1, payee: clinic(), init: clinic() }], pays: [] } });
      h.sql(`update kv set v='2099-01-01' where k='m1from'`);
      const vd = await h.call('accountant', 'finInvVoid', { iid: m.id, note: 'آزمون', by: 'حسابدار تست' });
      ok(m.ok && vd.ok && !vd.auto && inv(id).filter(v => v.st === 'ok').length === 0, 'R1 #2: old day — the void does not write an automatic invoice', [vd, inv(id).map(v => [v.by, v.st])]); }
    finally { h.sql(`update kv set v='${k0}' where k='m1from'`); }
  });
  await blk(async () => { /* R1 #10: a day work of another day is deleted only by the accountant */
    const id = await mk('آزمایشی حذف کار روز گذشته'), g2 = svc('GBR 2'); const w = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: g2.id, qty: 1, doc: docP(), by: 'منشی' });
    const wid = w.works[0].id, d0 = h.today(), t0 = sum(inv(id).filter(v => v.st === 'ok')); await h.travel(3);
    try { for (const role of ['staff', 'consultant', 'surgery']) { const r = await h.call(role, 'finXlWork', { op: 'del', plan: id, id: wid, by: role });
        ok(r.ok === false && h.sql(`select del from xl_work where id='${wid}'`)[0].del === 0 && sum(inv(id).filter(v => v.st === 'ok')) === t0, 'R1 #10: ' + role + ' cannot delete a work of 3 days ago', r); }
      const r = await h.call('accountant', 'finXlWork', { op: 'del', plan: id, id: wid, day: d0, by: 'حسابدار تست' }); const L = inv(id).filter(v => v.st === 'ok' && v.day === d0);
      ok(r.ok && h.sql(`select del from xl_work where id='${wid}'`)[0].del === 1 && !L.flatMap(v => v.lines).some(l => l.svc === g2.id), 'R1 #10: the accountant still can', [r, L.map(v => v.lines.map(l => l.name))]); }
    finally { await h.travel(-3); }
    const w2 = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: g2.id, qty: 1, doc: docP(), by: 'منشی' }), r2 = await h.call('staff', 'finXlWork', { op: 'del', plan: id, id: w2.works.find(x => x.svc === g2.id).id, by: 'منشی' });
    ok(r2.ok, 'R1 #10: reception still deletes today\'s work', r2);
  });
  await blk(async () => { /* R1 #11: the consultant's global discount (w=t) stays a total discount in the doctors' report when reception saves the automatic invoice */
    const name = 'آزمایشی تخفیف کلی مشترک'; const id = await mk(name, async id => { const q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action;
      Object.assign(q.record.data.pay, { gdv: '3,000,000', gdm: 'a', gdw: 't', gdAmt: 3000000, gdwhy: 'تخفیف آزمون' });
      q.record.total = await cons.p.evaluate(d => planTotal(fromDoc('x', d)), q.record.data); q.record.data.updatedAt = new Date(Date.now() + h.off() * 864e5).toISOString(); q.next = 'book'; q.sendId = uuid(); await h.must('consultant', 'queueOpen', { id });
      q.record.data._v = h.sql(`select json_extract(data,'$.updatedAt') v from plans where id='${id}'`)[0].v; await h.must('consultant', 'confirm', q); });
    await h.must('surgery', 'surgSave', surgQ(id)); const a = h.sql(`select id, day, lines, discC, discD, note, by from fin_inv where plan='${id}' and st='ok'`)[0];
    const rows = async () => ((await h.call('manager', 'm1Rep', { op: 'drRep', from: h.today(), to: h.today() })).rows || []).filter(r => r.plan === id);
    const R0 = await rows(), ded0 = R0.reduce((s, r) => s + r.ded, 0), pay0 = R0.reduce((s, r) => s + r.pay, 0);
    ok(a && a.by === 'خودکار' && /تخفیف کلی مشاور/.test(a.note) && a.discC + a.discD > 0 && R0.some(r => r.dT > 0), 'R1 #11 setup: the automatic invoice carries the global discount as a total discount', [a && a.by, a && a.discC, a && a.discD, R0.map(r => [r.dT, r.ded])]);
    const s1 = await h.call('staff', 'finInvSave', { by: 'منشی', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(JSON.parse(a.lines)), discC: a.discC, discD: a.discD, parts: 0, pays: [], note: a.note } });
    const R1 = await rows(), b = h.sql(`select by, discC, discD from fin_inv where id='${a.id}'`)[0];
    ok(s1.ok && b.by === 'منشی' && R1.reduce((s, r) => s + r.ded, 0) === ded0 && R1.reduce((s, r) => s + r.pay, 0) === pay0 && R1.reduce((s, r) => s + r.dT, 0) === a.discC + a.discD, 'R1 #11: reception saves the automatic invoice unchanged — the doctor\'s deduction and payable stay the same', [b, ded0, pay0, R1.map(r => [r.dT, r.dC, r.dD, r.ded, r.pay])]);
    const tot = h.sql(`select total from fin_inv where id='${a.id}'`)[0].total, x = Math.floor(tot * 0.04);
    const s2 = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(JSON.parse(a.lines)), discC: a.discC + x, discD: a.discD, parts: 0, pays: [], note: a.note } });
    const R2 = await rows();
    ok(s2.ok && R2.reduce((s, r) => s + r.ded, 0) === ded0 && R2.reduce((s, r) => s + r.dC, 0) === x && R2.reduce((s, r) => s + r.dT, 0) === a.discC + a.discD, 'R1 #11: a further clinic discount (accountant) is the clinic\'s own; the global discount stays a total discount; the doctor\'s deduction is unchanged', [s2, x, R2.map(r => [r.dT, r.dC, r.dD, r.ded])]);
  });

  /* ================= audit2 money round 2 (R1 fixes) ================= */
  const live = id => inv(id).filter(v => v.st === 'ok'), sesOf = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg);
  const putSurg = (id, sg) => h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}' where id='${id}'`);
  const toothLines = (L, k) => L.flatMap(v => v.lines).filter(l => new RegExp('دندان ' + k + '$').test(l.why || ''));
  const otherSvc = async (id, k) => { /* the implant service of tooth k after a brand-group change (learned from the suggestion, the session put back) */
    const sg = sesOf(id), ses = sg.sessions[sg.sessions.length - 1], g0 = ses.imp[k].g; ses.imp[k].g = g0 === 'sw' ? 'it' : 'sw'; putSurg(id, sg);
    const fs = await h.call('accountant', 'finSuggest', { id, day: h.today() }); const nl = fs.lines.find(l => new RegExp('دندان ' + k + '$').test(l.why || ''));
    ses.imp[k].g = g0; putSurg(id, sg); return { svc: nl && nl.svc, g: g0 === 'sw' ? 'it' : 'sw' }; };
  const reviewerCase = async (name, keepWhy, extra) => {
    const id = await mk(name); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0], ks = Object.keys(sesOf(id).sessions.slice(-1)[0].imp), k = ks[0];
    const o = await otherSvc(id, k), L = lnQ(a.lines).map(l => new RegExp('دندان ' + k + '$').test(l.why || '') ? Object.assign(l, { svc: o.svc, price: '', ref: undefined }, keepWhy ? {} : { why: '' }) : l);
    if (extra) L.push({ svc: o.svc, payee: L[0].payee, qty: 1, init: L[0].init, fee0: 0, why: 'افزوده‌ی حسابدار' });
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: extra ? lnQ(a.lines).concat([L[L.length - 1]]) : L, discC: 0, discD: 0, parts: 0, pays: [], note: 'تغییر خدمت' } });
    /* the session's tooth k is corrected to that group and a new implant of that group is added the same day */
    const sg = sesOf(id), ses = sg.sessions[sg.sessions.length - 1]; ses.imp[k].g = o.g; const k3 = ['LL6', 'LR6', 'UL7', 'LL7'].find(t => !ks.includes(t)); ses.imp[k3] = Object.assign({}, ses.imp[k]); putSurg(id, sg);
    const fs = await h.call('accountant', 'finSuggest', { id, day: h.today() }), n3 = fs.lines.find(l => new RegExp('دندان ' + k3 + '$').test(l.why || ''));
    const g2 = svc('GBR 2'); const w = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: g2.id, qty: 1, doc: docP(), by: 'منشی' });
    const V = live(id), na = V.filter(v => v.by === 'خودکار'), imps = V.flatMap(v => v.lines).filter(l => /دندان /.test(l.why || '') || l.svc === o.svc).length;
    return { id, e, w, n3, o, k, k3, V, na, g2, imps, works: fs.lines.filter(l => /دندان /.test(l.why || '')).length };
  };
  await blk(async () => { /* (a) the reviewer's case: the person changed tooth k's line to another group; later tooth k is corrected to it and tooth k3 of that group is added */
    const r = await reviewerCase('آزمایشی گروه دیگر و دندان تازه', true);
    ok(r.e.ok && r.w.ok && r.n3 && r.n3.svc === r.o.svc, 'round2 (a) setup: the new tooth ' + r.k3 + ' is suggested with the changed group', [r.e, r.n3 && r.n3.name]);
    ok(r.na.length === 1 && r.na[0].lines.length === 2 && r.na[0].lines.some(l => l.svc === r.g2.id) && toothLines([r.na[0]], r.k3).length === 1 && toothLines(r.V, r.k).length === 1 && toothLines(r.V, r.k3).length === 1,
      'round2 (a): tooth ' + r.k3 + ' is billed on the automatic invoice; tooth ' + r.k + ' stays billed once (on the person\'s form)', r.V.map(v => [v.by, v.total, v.lines.map(l => l.name + ' ' + (l.why || '').slice(-10))]));
  });
  await blk(async () => { /* (a) the same without the tooth text on the person's line: still billed once each */
    const r = await reviewerCase('آزمایشی گروه دیگر بدون شماره دندان', false), I = r.V.flatMap(v => v.lines).filter(l => l.svc === r.o.svc);
    ok(r.e.ok && r.w.ok && r.na.length === 1 && toothLines([r.na[0]], r.k3).length === 1 && I.length === 2, 'round2 (a): without the tooth text the new tooth ' + r.k3 + ' is billed too (2 implants of the group, 2 lines)', r.V.map(v => [v.by, v.lines.map(l => l.name + ' ' + (l.why || '').slice(-10))]));
  });
  await blk(async () => { /* (a) the person kept tooth k and added a line of the other group by hand: the corrected tooth and the new one are both held by the form */
    const r = await reviewerCase('آزمایشی ردیف افزوده', true, true);
    ok(r.e.ok && r.w.ok && r.na.length === 1 && r.na[0].lines.length === 1 && r.na[0].lines[0].svc === r.g2.id, 'round2 (a): the form\'s own line of tooth ' + r.k + ' and its added line hold the two implants; only the day work is on the automatic invoice', r.V.map(v => [v.by, v.lines.map(l => l.name + ' ' + (l.why || '').slice(-10))]));
  });
  const bump = () => { h.sql(`update fin_svc set price=price+7000000 where price>0`); h.sql(`update fin_fee set amount=amount+1000000 where amount>0`); };
  const unbump = () => { h.sql(`update fin_svc set price=price-7000000 where price>7000000`); h.sql(`update fin_fee set amount=amount-1000000 where amount>1000000`); };
  const shape = v => JSON.stringify(v.lines.map(l => [l.svc, l.payee, l.qty, l.amt, l.fee, l.feeNet]));
  await blk(async () => { /* (b) a separate form voided the automatic invoice; the tariff and the doctor share go up; voiding the form restores the automatic invoice as recorded */
    h.sql(`insert or ignore into fin_fee (svc, payee, amount) select s.id, p.id, 1234000 from fin_svc s, fin_payee p where p.kind<>'clinic' and s.price>0`); /* a doctor share on every line (removed after) */
    try {
    const id = await mk('آزمایشی بازگرداندن خودکار'); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0], a0 = h.sql(`select total, fees, net from fin_inv where id='${a.id}'`)[0];
    ok(a0.fees > 0, 'round2 (b) setup: the automatic invoice has doctor shares', a0);
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: '', day: a.day, plan: id, lines: lnQ(a.lines).map(l => Object.assign(l, { ref: undefined })), discC: 0, discD: 0, parts: 0, pays: [], note: 'فرم دستی' } });
    const m = JSON.parse(h.sql(`select m1a from fin_inv where id='${a.id}'`)[0].m1a || 'null');
    ok(e.ok && inv(id).find(v => v.id === a.id).st === 'void' && m && m.xv === 1 && m.by.includes(e.id) && m.lines.length === a.lines.length, 'round2 (b) setup: the automatic invoice was voided by xlAuto because of the form (m1a: by, xv, recorded lines)', m);
    bump(); let vd;
    try { vd = await h.call('accountant', 'finInvVoid', { iid: e.id, note: 'تکراری', by: 'حسابدار تست' }); } finally { unbump(); }
    const V = live(id), b = V[0], b0 = b ? h.sql(`select total, fees, net from fin_inv where id='${b.id}'`)[0] : {};
    ok(vd.ok && vd.auto && V.length === 1 && b.by === 'خودکار' && b0.total === a0.total && b0.fees === a0.fees && b0.net === a0.net && shape(b) === shape(a) && vd.autoTotal === a0.total,
      'round2 (b): voiding the form restores the automatic invoice with its recorded amounts and doctor shares (not the raised tariff): ' + a0.total, [vd, a0, b0, b && shape(b), shape(a)]);
    const doc = h.sql(`select doc from fin_inv where id='${b.id}'`)[0].doc; ok(doc && h.sql(`select count(*) n from fin_doc where id='${doc}' and st<>'void'`)[0].n === 1, 'round2 (b): the restored invoice has its live voucher');
    } finally { h.sql(`delete from fin_fee where amount in (1234000, 2234000)`); }
  });
  await blk(async () => { /* (b) a form that replaced the automatic invoice in place: voiding it restores the automatic invoice as recorded */
    const id = await mk('آزمایشی بازگرداندن جایگزین'); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0], a0 = h.sql(`select total, fees from fin_inv where id='${a.id}'`)[0];
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(a.lines), discC: 500000, discD: 0, parts: 0, pays: [], note: 'تخفیف حسابدار' } });
    const m = JSON.parse(h.sql(`select m1a from fin_inv where id='${a.id}'`)[0].m1a || 'null');
    bump(); let vd; try { vd = await h.call('accountant', 'finInvVoid', { iid: a.id, note: 'اشتباه', by: 'حسابدار تست' }); } finally { unbump(); }
    const V = live(id), b = V[0], b0 = b ? h.sql(`select total, fees, discC from fin_inv where id='${b.id}'`)[0] : {};
    ok(e.ok && m && m.self === 1 && vd.ok && vd.auto && V.length === 1 && b.by === 'خودکار' && b.id !== a.id && b0.total === a0.total && b0.fees === a0.fees && b0.discC === 0 && shape(b) === shape(a),
      'round2 (b): the replaced automatic invoice comes back with its recorded lines (' + a0.total + '), the person\'s discount does not', [m && m.self, vd, a0, b0]);
  });
  await blk(async () => { /* (b) a form that only reduced the automatic invoice: voiding it puts the recorded lines back on the same automatic invoice */
    const id = await mk('آزمایشی بازگرداندن کاهش'); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0], a0 = h.sql(`select total, fees from fin_inv where id='${a.id}'`)[0], one = a.lines.find(l => /دندان /.test(l.why || ''));
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: '', day: a.day, plan: id, lines: lnQ([one]), discC: 0, discD: 0, parts: 0, pays: [], note: 'یک ایمپلنت' } });
    const r = inv(id).find(v => v.id === a.id); ok(e.ok && r.st === 'ok' && r.lines.length === a.lines.length - 1, 'round2 (b) setup: the form reduced the automatic invoice', r.lines.map(l => l.name));
    bump(); let vd; try { vd = await h.call('accountant', 'finInvVoid', { iid: e.id, note: 'تکراری', by: 'حسابدار تست' }); } finally { unbump(); }
    const V = live(id), b = V[0], b0 = b ? h.sql(`select total, fees from fin_inv where id='${b.id}'`)[0] : {};
    ok(vd.ok && vd.auto === a.id && V.length === 1 && b0.total === a0.total && b0.fees === a0.fees && vd.autoWas === a0.total - one.amt && vd.autoTotal === a0.total, 'round2 (b): the same automatic invoice gets the line back at its recorded amount (' + a0.total + ')', [vd, a0, b0]);
  });
  await blk(async () => { /* (b) the accountant voided the automatic invoice by hand and kept a separate form for other items: voiding that form rebuilds nothing */
    const id = await mk('آزمایشی ابطال دستی خودکار'); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0], ct = svc('CT scan') || h.sql(`select id from fin_svc where rule='clinic' limit 1`)[0];
    const m = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { day: h.today(), plan: id, lines: [{ svc: ct.id, qty: 1, payee: clinic(), init: clinic() }], pays: [] } });
    const v1 = await h.call('accountant', 'finInvVoid', { iid: a.id, note: 'عمداً', by: 'حسابدار تست' });
    const vd = await h.call('accountant', 'finInvVoid', { iid: m.id, note: 'آزمون', by: 'حسابدار تست' });
    ok(m.ok && v1.ok && vd.ok && !vd.auto && live(id).length === 0 && vd.left === a.lines.reduce((s, l) => s + Number(l.qty), 0), 'round2 (b): the automatic invoice voided by hand is not rebuilt; the answer counts the works no invoice holds', [vd, live(id).map(v => [v.by, v.total])]);
  });
  await blk(async () => { /* (c) gdT: pk1 counts only the consultant's global discount an invoice holds, not a person's extra discount; the report ignores appended note text */
    const name = 'آزمایشی تخفیف کلی ساخت‌یافته'; const id = await mk(name, async id => { const q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action;
      Object.assign(q.record.data.pay, { gdv: '10,000,000', gdm: 'a', gdw: 't', gdAmt: 10000000, gdwhy: 'تخفیف آزمون' });
      q.record.total = await cons.p.evaluate(d => planTotal(fromDoc('x', d)), q.record.data); q.record.data.updatedAt = new Date(Date.now() + h.off() * 864e5).toISOString(); q.next = 'book'; q.sendId = uuid(); await h.must('consultant', 'queueOpen', { id });
      q.record.data._v = h.sql(`select json_extract(data,'$.updatedAt') v from plans where id='${id}'`)[0].v; await h.must('consultant', 'confirm', q); });
    /* an earlier day: an invoice that kept 4,000,000 of the global discount, plus 1,000,000 of the accountant's own */
    const d1 = h.sql(`select date('${h.today()}','-3 day') d`)[0].d, gl = JSON.stringify([{ svc: svc('CT scan') ? svc('CT scan').id : 'x', qty: 1, amt: 20000000, fee: 0 }]);
    h.sql(`insert into fin_inv (id, no, day, plan, pname, pfile, lines, total, discC, discD, parts, net, fees, note, by, st, gdT) values ('ivgdT1', 99001, '${d1}', '${id}', '${name}', '', '${gl}', 20000000, 5000000, 0, 0, 15000000, 0, 'ثبت خودکار از کارهای روز · تخفیف کلی مشاور (تخفیف آزمون): 4000000 بیمار گفت: 2', 'حسابدار تست', 'ok', 4000000)`);
    await h.must('surgery', 'surgSave', surgQ(id)); const a = h.sql(`select id, day, discC, discD, gdT, note, by from fin_inv where plan='${id}' and st='ok' and by='خودکار'`)[0];
    ok(a && a.discC + a.discD === 6000000 && a.gdT === 6000000, 'round2 (c): the later automatic invoice gets what is left of 10,000,000 after the 4,000,000 held (6,000,000), not after the person\'s extra 1,000,000; gdT stored', a);
    h.sql(`update fin_inv set gdT=NULL where id='ivgdT1'`); const s0 = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: svc('GBR 2').id, qty: 1, doc: docP(), by: 'منشی' }); /* the automatic invoice is written again (pk1 counts again) */
    const a2 = h.sql(`select discC, discD, gdT, by from fin_inv where id='${a.id}'`)[0];
    ok(s0.ok && a2.by === 'خودکار' && a2.discC + a2.discD === 5000000 && a2.gdT === 5000000, 'round2 (c): an older invoice without gdT keeps the old count (its whole discount 5,000,000)', [s0.ok, a2]);
    h.sql(`update fin_inv set gdT=4000000 where id='ivgdT1'`); h.sql(`update fin_inv set st='void' where id='ivgdT1'`);
    /* a person saves the automatic invoice with text appended right after the tag: gdT is kept, the report is unchanged */
    const rows = async () => ((await h.call('manager', 'm1Rep', { op: 'drRep', from: h.today(), to: h.today() })).rows || []).filter(r => r.plan === id);
    const b = h.sql(`select id, day, lines, discC, discD, note, gdT from fin_inv where id='${a.id}'`)[0], R0 = await rows(), ded0 = R0.reduce((s, r) => s + r.ded, 0);
    const s1 = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: b.day, plan: id, lines: lnQ(JSON.parse(b.lines)), discC: b.discC, discD: b.discD, parts: 0, pays: [], note: b.note + ' بیمار گفت: 2', gdT: 1 } });
    const c = h.sql(`select gdT, by from fin_inv where id='${a.id}'`)[0], R1 = await rows();
    ok(s1.ok && c.gdT === b.gdT && c.by === 'حسابدار تست' && R1.reduce((s, r) => s + r.ded, 0) === ded0 && R1.reduce((s, r) => s + r.dT, 0) === b.discC + b.discD && R1.reduce((s, r) => s + r.dC + r.dD, 0) === 0,
      'round2 (c): appended note text (and a gdT sent by the page) change nothing: the stored global discount stays a total discount', [b.gdT, c, ded0, R1.map(r => [r.dT, r.dC, r.dD, r.ded])]);
  });

  /* ================= audit2 money round 3 (R1 verifier) ================= */
  const toothOf = l => (/دندان (\S+)$/.exec(String(l && l.why || '')) || [])[1];
  const amtOf = id => h.sql(`select total, net, fees from fin_inv where id='${id}'`)[0];
  await blk(async () => { /* R3 (a): a removed cover line of a tooth that no longer exists never covers another tooth of the same service */
    const id = await mk('آزمایشی ردیف حذف‌شده و دندان تازه'); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0], ks = Object.keys(sesOf(id).sessions.slice(-1)[0].imp), [k1, k2] = ks;
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(a.lines).filter(l => toothOf(l) !== k1), discC: 0, discD: 0, parts: 0, pays: [], note: 'بدون دندان ' + k1 } });
    /* later that day the work of tooth k1 is deleted and a new implant of the same group is recorded on k3 */
    const sg = sesOf(id), ses = sg.sessions[sg.sessions.length - 1], k3 = ['LL6', 'LR6', 'UL7', 'LL7'].find(t => !ks.includes(t)); ses.imp[k3] = Object.assign({}, ses.imp[k1]); delete ses.imp[k1]; putSurg(id, sg);
    const w = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: svc('GBR 2').id, qty: 1, doc: docP(), by: 'منشی' });
    const V = live(id), na = V.filter(v => v.by === 'خودکار');
    ok(e.ok && w.ok && k2 && toothLines(V, k1).length === 0 && toothLines(V, k2).length === 1 && na.length === 1 && toothLines(na, k3).length === 1 && toothLines(V, k3).length === 1,
      'R3 (a): tooth ' + k1 + ' removed by the person then deleted; the new implant ' + k3 + ' of the same group is billed on the automatic invoice (2 implants placed, 2 billed)', V.map(v => [v.by, v.lines.map(l => l.name + ' ' + (l.why || '').slice(-10))]));
  });
  await blk(async () => { /* R3 (b): the hand check is per invoice — A1 voided by hand, A2 written later the same day and reduced by form F: voiding F restores A2 */
    const id = await mk('آزمایشی ابطال دستی و خودکار تازه'); await h.must('surgery', 'surgSave', surgQ(id)); const a1 = inv(id)[0];
    const v1 = await h.call('accountant', 'finInvVoid', { iid: a1.id, note: 'عمداً', by: 'حسابدار تست' });
    const w = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: svc('GBR 2').id, qty: 1, doc: docP(), by: 'منشی' });
    const a2 = live(id).find(v => v.by === 'خودکار'), a20 = a2 ? amtOf(a2.id) : {}, one = a2 && a2.lines.find(l => toothOf(l));
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: '', day: a1.day, plan: id, lines: lnQ([one]), discC: 0, discD: 0, parts: 0, pays: [], note: 'یک ایمپلنت' } });
    const r = inv(id).find(v => a2 && v.id === a2.id);
    const vd = await h.call('accountant', 'finInvVoid', { iid: e.id, note: 'تکراری', by: 'حسابدار تست' }), V = live(id), b = a2 ? amtOf(a2.id) : {};
    ok(v1.ok && w.ok && a2 && a2.id !== a1.id && e.ok && r.st === 'ok' && r.lines.length === a2.lines.length - 1, 'R3 (b) setup: A1 voided by hand, A2 written later and reduced by the form', [v1, w.ok, a2 && a2.lines.length, r && r.lines.length]);
    ok(vd.ok && vd.auto === a2.id && !vd.left && V.length === 1 && b.total === a20.total && toothLines(V, toothOf(one)).length === 1, 'R3 (b): A2 (voided by nobody) gets the form\'s implant back; the earlier hand void of A1 does not stop it', [vd, a20, b, V.map(v => [v.by, v.total])]);
  });
  await blk(async () => { /* R3 (b): a form saved before the session (no automatic invoice was ever written): voiding it bills the works on an automatic invoice */
    const id0 = await mk('آزمایشی الگوی فرم پیش از جلسه'); await h.must('surgery', 'surgSave', surgQ(id0)); const a0 = inv(id0)[0];
    const id = await mk('آزمایشی فرم پیش از جلسه');
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: '', day: h.today(), plan: id, lines: lnQ(a0.lines).map(l => Object.assign(l, { ref: undefined })), discC: 0, discD: 0, parts: 0, pays: [], note: 'فرم پیش از جلسه' } });
    await h.must('surgery', 'surgSave', surgQ(id)); const n0 = live(id).filter(v => v.by === 'خودکار').length;
    const vd = await h.call('accountant', 'finInvVoid', { iid: e.id, note: 'تکراری', by: 'حسابدار تست' }), V = live(id), b = V.find(v => v.by === 'خودکار');
    ok(e.ok && n0 === 0 && vd.ok && vd.auto && b && b.id === vd.auto && b.lines.reduce((s, l) => s + l.qty, 0) === a0.lines.reduce((s, l) => s + l.qty, 0) && !vd.left && V.length === 1,
      'R3 (b): the form held every work (no automatic invoice); voiding it bills them on an automatic invoice (nothing left unbilled)', [n0, vd, V.map(v => [v.by, v.total, v.lines.length])]);
  });
  await blk(async () => { /* R3 (b): form F reduced A, person G then saved A in place: voiding F bills F's work again at A's recorded amount */
    const id = await mk('آزمایشی فرم دوم روی خودکار'); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0], one = a.lines.find(l => toothOf(l)), k = toothOf(one);
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: '', day: a.day, plan: id, lines: lnQ([one]), discC: 0, discD: 0, parts: 0, pays: [], note: 'یک ایمپلنت' } });
    const r = inv(id).find(v => v.id === a.id);
    const g = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست ۲', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(r.lines), discC: 0, discD: 0, parts: 0, pays: [], note: 'ذخیره‌ی دستی' } });
    bump(); let vd; try { vd = await h.call('accountant', 'finInvVoid', { iid: e.id, note: 'تکراری', by: 'حسابدار تست' }); } finally { unbump(); }
    const V = live(id), na = V.filter(v => v.by === 'خودکار'), L = toothLines(na, k);
    ok(e.ok && r.lines.length === a.lines.length - 1 && g.ok && vd.ok && vd.auto && !vd.left && na.length === 1 && L.length === 1 && L[0].amt === one.amt && L[0].fee === one.fee && toothLines(V, k).length === 1 && V.length === 2,
      'R3 (b): G holds A in place; voiding F puts F\'s implant on an automatic invoice at its recorded amount ' + one.amt + ' (not the raised tariff)', [vd, V.map(v => [v.by, v.total, v.lines.map(l => [l.name, l.amt, (l.why || '').slice(-8)])])]);
  });
  await blk(async () => { /* R3 (b): a restore never changes a line that stayed on the automatic invoice (re-priced after the record) */
    const id = await mk('آزمایشی بازگرداندن پس از تعرفه‌ی تازه'); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0], T = a.lines.filter(l => toothOf(l)), [t1, t2] = T;
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: '', day: a.day, plan: id, lines: lnQ([t2]), discC: 0, discD: 0, parts: 0, pays: [], note: 'یک ایمپلنت' } });
    bump(); let m; try { m = await h.call('manager', 'm43Apply', { after: '' }); } finally { unbump(); }
    const r = inv(id).find(v => v.id === a.id), r1 = toothLines([r], toothOf(t1))[0];
    ok(e.ok && m.ok && T.length === 2 && r1 && r1.amt !== t1.amt, 'R3 (b) setup: the automatic invoice was re-priced after the form took ' + toothOf(t2), [m, t1.amt, r1 && r1.amt]);
    const vd = await h.call('accountant', 'finInvVoid', { iid: e.id, note: 'تکراری', by: 'حسابدار تست' }), b = inv(id).find(v => v.id === a.id), b1 = toothLines([b], toothOf(t1))[0], b2 = toothLines([b], toothOf(t2))[0];
    ok(vd.ok && vd.auto === a.id && b1 && b1.amt === r1.amt && b1.fee === r1.fee && b2 && b2.amt === t2.amt && b2.fee === t2.fee && vd.autoTotal === amtOf(a.id).net,
      'R3 (b): ' + toothOf(t1) + ' keeps its live amount ' + (r1 && r1.amt) + '; ' + toothOf(t2) + ' comes back at its recorded ' + t2.amt + '; the answer gives the net «قابل پرداخت»', [vd, r1, b1, t2.amt, b2]);
  });
  /* ================= audit2 money round 4 (R3 verifier) ================= */
  await blk(async () => { /* R4 (a): a cover row deleted and typed again as a plain row of the same service still bills that implant after its tooth is corrected */
    const id = await mk('آزمایشی ردیف دوباره‌نوشته'); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0], ks = Object.keys(sesOf(id).sessions.slice(-1)[0].imp), [k1, k2] = ks;
    const t1 = a.lines.find(l => toothOf(l) === k1), plain = Object.assign(lnQ([t1])[0], { why: 'ایمپلنت', ref: undefined });
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(a.lines).filter(l => toothOf(l) !== k1).concat([plain]), discC: 0, discD: 0, parts: 0, pays: [], note: 'ردیف دوباره' } });
    const sg = sesOf(id), ses = sg.sessions[sg.sessions.length - 1], k3 = ['LL6', 'LR6', 'UL7', 'LL7'].find(t => !ks.includes(t)); ses.imp[k3] = Object.assign({}, ses.imp[k1]); delete ses.imp[k1]; putSurg(id, sg);
    const w = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: svc('GBR 2').id, qty: 1, doc: docP(), by: 'منشی' });
    const V = live(id), na = V.filter(v => v.by === 'خودکار'), n = V.flatMap(v => v.lines).filter(l => l.svc === t1.svc).reduce((s, l) => s + l.qty, 0), n0 = a.lines.filter(l => l.svc === t1.svc).reduce((s, l) => s + l.qty, 0);
    ok(e.ok && w.ok && k2 && na.length === 1 && toothLines(na, k3).length === 0 && toothLines(V, k2).length === 1 && n === n0,
      'R4 (a): tooth ' + k1 + ' typed again as a plain row, then corrected to ' + k3 + ': the form still bills it, the automatic invoice does not bill it again (' + n0 + ' placed, ' + n + ' billed)', V.map(v => [v.by, v.lines.map(l => l.name + ' ' + l.qty + ' ' + (l.why || '').slice(-10))]));
  });
  await blk(async () => { /* R4 (b): a day work of qty 2, partly covered by a form, comes back whole at its recorded amount and share after a tariff change */
    const id = await mk('آزمایشی کار روز دوتایی'), g2 = svc('GBR 2'); const w = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: g2.id, qty: 2, doc: docP(), by: 'منشی' });
    const a = live(id).find(v => v.by === 'خودکار'), w0 = a && a.lines.find(l => l.svc === g2.id && l.qty === 2), a0 = a ? amtOf(a.id) : {};
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: '', day: a.day, plan: id, lines: [{ svc: g2.id, payee: w0.payee, qty: 1, init: w0.init }], discC: 0, discD: 0, parts: 0, pays: [], note: 'یکی' } });
    const r = inv(id).find(v => v.id === a.id), r1 = r && r.lines.find(l => l.svc === g2.id);
    ok(w.ok && w0 && e.ok && r.st === 'ok' && r1 && r1.qty === 1, 'R4 (b) setup: the form took 1 of the day work\'s 2', [w.ok, w0, e, r1]);
    bump(); let vd; try { vd = await h.call('accountant', 'finInvVoid', { iid: e.id, note: 'تکراری', by: 'حسابدار تست' }); } finally { unbump(); }
    const b = inv(id).find(v => v.id === a.id), b1 = b && b.lines.filter(l => l.svc === g2.id);
    ok(vd.ok && vd.auto === a.id && b.st === 'ok' && b1.length === 1 && b1[0].qty === 2 && b1[0].amt === w0.amt && b1[0].fee === w0.fee && amtOf(a.id).total === a0.total && live(id).length === 1,
      'R4 (b): voiding the form gives the day work back whole at its recorded ' + (w0 && w0.amt) + ' and share ' + (w0 && w0.fee) + ' (not the new tariff)', [vd, w0, b1, a0, amtOf(a.id)]);
  });
  /* ================= audit2 money round 5 (R4 verifier): the cover pool of a person's in-place form ================= */
  const nSvc = (V, sv) => V.flatMap(v => v.lines).filter(l => l.svc === sv).reduce((s, l) => s + l.qty, 0);
  const sayV = V => V.map(v => [v.by, v.lines.map(l => l.name + ' ' + l.qty + ' ' + (l.why || '').slice(-10))]);
  /* an implant of the same group as tooth kFrom recorded later on tooth kTo, then any later xlAuto (a day work) */
  const addTooth = async (id, kFrom, kTo) => { const sg = sesOf(id), ses = sg.sessions[sg.sessions.length - 1]; ses.imp[kTo] = Object.assign({}, ses.imp[kFrom]); putSurg(id, sg);
    return h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: svc('GBR 2').id, qty: 1, doc: docP(), by: 'منشی' }); };
  const free = ks => ['LL6', 'LR6', 'UL7', 'LL7', 'UR7', 'LR7'].filter(t => !ks.includes(t));
  const r5setup = async name => { const id = await mk(name); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0], ks = Object.keys(sesOf(id).sessions.slice(-1)[0].imp), [k1, k2] = ks;
    const t1 = a.lines.find(l => toothOf(l) === k1); return { id, a, ks, k1, k2, t1 }; };
  await blk(async () => { /* R5 (a): a deleted cover row of a current tooth never takes the line «پیشنهاد» added for another tooth */
    const { id, a, ks, k1, k2, t1 } = await r5setup('آزمایشی پیشنهاد دندان تازه'), [k3] = free(ks);
    const e1 = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(a.lines).filter(l => toothOf(l) !== k1), discC: 0, discD: 0, parts: 0, pays: [], note: 'بدون دندان ' + k1 } });
    const w1 = await addTooth(id, k1, k3), B = live(id).find(v => v.by === 'خودکار'), l3 = B && toothLines([B], k3)[0];
    ok(e1.ok && w1.ok && l3, 'R5 (a) setup: ' + k1 + ' deleted on the form on purpose; the later ' + k3 + ' is on the automatic invoice', sayV(live(id)));
    const F = inv(id).find(v => v.id === a.id);
    const e2 = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(F.lines).concat(lnQ([l3])), discC: 0, discD: 0, parts: 0, pays: [], note: 'پیشنهاد ' + k3 } });
    const w2 = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: svc('GBR 2').id, qty: 1, doc: docP(), by: 'منشی' }), V = live(id);
    ok(e2.ok && w2.ok && toothLines(V, k3).length === 1 && toothLines(V, k1).length === 0 && toothLines(V, k2).length === 1 && nSvc(V, t1.svc) === 2,
      'R5 (a): ' + k3 + ' added to the form by «پیشنهاد» is billed once (the form), not again on the automatic invoice; ' + k1 + ' stays free (deleted on purpose)', sayV(V));
  });
  await blk(async () => { /* R5 (a): a line typed with a tooth number that is no work (a corrected tooth) is the retyped row: a later implant is still billed */
    const { id, a, ks, k1, t1 } = await r5setup('آزمایشی شماره دندان اصلاح‌شده'), [k3, k4] = free(ks);
    const fix = Object.assign(lnQ([t1])[0], { why: String(t1.why).replace(new RegExp('دندان ' + k1 + '$'), 'دندان ' + k3) });
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(a.lines).filter(l => toothOf(l) !== k1).concat([fix]), discC: 0, discD: 0, parts: 0, pays: [], note: k1 + ' → ' + k3 } });
    const w = await addTooth(id, k1, k4), V = live(id), na = V.filter(v => v.by === 'خودکار');
    ok(e.ok && w.ok && toothOf(fix) === k3 && toothLines(na, k4).length === 1 && nSvc(V, t1.svc) === 3,
      'R5 (a): ' + k1 + ' retyped as ' + k3 + ' (no such work) stands for ' + k1 + '; the later ' + k4 + ' is billed on the automatic invoice (3 placed, ' + nSvc(V, t1.svc) + ' billed)', sayV(V));
  });
  await blk(async () => { /* R5 (a): a plain row is never netted into a cover row whose work another form already bills */
    const { id, a, ks, k1, k2, t1 } = await r5setup('آزمایشی دو فرم و ردیف ساده'), [k3] = free(ks), plain = Object.assign(lnQ([t1])[0], { why: 'ایمپلنت', ref: undefined });
    const e1 = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(a.lines).filter(l => toothOf(l) !== k1).concat([plain]), discC: 0, discD: 0, parts: 0, pays: [], note: 'ردیف ساده' } });
    const e2 = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست ۲', inv: { id: '', day: a.day, plan: id, lines: lnQ([t1]), discC: 0, discD: 0, parts: 0, pays: [], note: 'فرم دوم ' + k1 } });
    const w = await addTooth(id, k1, k3), V = live(id), na = V.filter(v => v.by === 'خودکار');
    ok(e1.ok && e2.ok && w.ok && toothLines(na, k3).length === 0 && toothLines(V, k1).length === 1 && toothLines(V, k2).length === 1 && nSvc(V, t1.svc) === 3,
      'R5 (a): ' + k1 + ' is billed by the second form, so the first form\'s plain row covers the later ' + k3 + ' (3 placed, ' + nSvc(V, t1.svc) + ' billed, none twice)', sayV(V));
  });
  await blk(async () => { /* R5 (a): a line of a current tooth whose service the person changed stands for that tooth */
    const { id, a, ks, k1, t1 } = await r5setup('آزمایشی خدمت عوض‌شده دندان تازه'), [k3] = free(ks);
    const e1 = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(a.lines).filter(l => toothOf(l) !== k1), discC: 0, discD: 0, parts: 0, pays: [], note: 'بدون دندان ' + k1 } });
    const w1 = await addTooth(id, k1, k3), B = live(id).find(v => v.by === 'خودکار'), l3 = B && toothLines([B], k3)[0];
    const used = new Set(live(id).flatMap(v => v.lines).map(l => l.svc).concat([svc('GBR 2').id])), s2 = h.sql("select id from fin_svc where price>0 order by id").map(r => r.id).find(x => !used.has(x));
    const F = inv(id).find(v => v.id === a.id), x3 = Object.assign(lnQ([l3])[0], { svc: s2, price: '' });
    const e2 = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(F.lines).concat([x3]), discC: 0, discD: 0, parts: 0, pays: [], note: 'خدمت دیگر ' + k3 } });
    const V = live(id), na = V.filter(v => v.by === 'خودکار');
    ok(e1.ok && w1.ok && l3 && s2 && e2.ok && toothLines(na, k3).length === 0 && toothLines(V, k3).length === 1 && nSvc(na, s2) === 0,
      'R5 (a): ' + k3 + ' put on the form with another service is that tooth\'s line: not billed again on the automatic invoice', sayV(V));
  });
  await blk(async () => { /* R5 (a): quantity 2 — one unit kept with its identity, one typed again as a plain row; a later day work is still billed */
    const id = await mk('آزمایشی دوتایی با ردیف ساده'), g2 = svc('GBR 2'); const w = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: g2.id, qty: 2, doc: docP(), by: 'منشی' });
    const a = live(id).find(v => v.by === 'خودکار'), w0 = a && a.lines.find(l => l.svc === g2.id && l.qty === 2);
    const L = lnQ(a.lines).map(l => l.ref === w0.ref ? Object.assign(l, { qty: 1 }) : l).concat([{ svc: g2.id, payee: w0.payee, qty: 1, init: w0.init }]);
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: L, discC: 0, discD: 0, parts: 0, pays: [], note: 'یکی دوباره' } });
    const w2 = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: g2.id, qty: 1, doc: docP(), by: 'منشی' }), V = live(id), na = V.filter(v => v.by === 'خودکار');
    ok(w.ok && w0 && e.ok && w2.ok && nSvc(na, g2.id) === 1 && nSvc(V, g2.id) === 3, 'R5 (a): the day work of 2 is still billed 2 by the form; the later day work is billed once on the automatic invoice (3 done, ' + nSvc(V, g2.id) + ' billed)', sayV(V));
  });
  /* ================= audit2 money round 6 (R5 verifier): a line typed with a tooth number that was no work when the form was saved ================= */
  const tIds = L => L.flatMap(v => v.lines).map(l => (/\| دندان (\S+)/.exec(String(l.why || '')) || [])[1]).filter(Boolean);
  const nTooth = (L, k) => tIds(L).filter(t => t === k).length, RTW = /هشدار: همین شماره در فرم دستی/;
  const rtOf = iid => { try { return JSON.parse(h.sql(`select rt from fin_inv where id='${iid}'`)[0].rt || 'null'); } catch (e) { return 'no rt column'; } };
  const r6retype = async (name, svcTo) => { const S = await r5setup(name), [k3, k4] = free(S.ks);
    const fix = Object.assign(lnQ([S.t1])[0], { why: String(S.t1.why).replace(new RegExp('دندان ' + S.k1 + '$'), 'دندان ' + k3) }, svcTo ? { svc: svcTo, price: '' } : {});
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: S.a.id, day: S.a.day, plan: S.id, lines: lnQ(S.a.lines).filter(l => toothOf(l) !== S.k1).concat([fix]), discC: 0, discD: 0, parts: 0, pays: [], note: S.k1 + ' → ' + k3 } });
    return Object.assign(S, { k3, k4, fix, e, F0: inv(S.id).find(v => v.id === S.a.id) }); };
  await blk(async () => { /* R6: tooth k1 retyped as k3 (no work then); later the same day an implant is recorded on k3 itself */
    const S = await r6retype('آزمایشی شماره اصلاح‌شده و همان دندان'), { id, a, k1, k2, k3, t1 } = S, V0 = live(id);
    ok(S.e.ok && JSON.stringify(rtOf(a.id)) === JSON.stringify(['t:' + k3]) && nSvc(V0, t1.svc) === 2 && V0.length === 1, 'R6 setup: ' + k1 + ' retyped as ' + k3 + ' is marked as typed before such a work (rt); 2 placed, 2 billed', [rtOf(a.id), sayV(V0)]);
    const w = await addTooth(id, k1, k3), V = live(id), na = V.filter(v => v.by === 'خودکار'), F = inv(id).find(v => v.id === a.id);
    ok(w.ok && nSvc(V, t1.svc) === 3 && na.length === 1 && nTooth(na, k3) === 1 && nTooth(V, k2) === 1 && JSON.stringify(F.lines) === JSON.stringify(S.F0.lines),
      'R6: the later implant on ' + k3 + ' is billed on the automatic invoice; the retyped row still bills ' + k1 + ' (3 placed, ' + nSvc(V, t1.svc) + ' billed, none free)', sayV(V));
    const l3 = na[0] && na[0].lines.find(l => (/\| دندان (\S+)/.exec(l.why || '') || [])[1] === k3);
    ok(l3 && RTW.test(l3.why) && !na[0].lines.filter(l => l !== l3).some(l => RTW.test(l.why || '')), 'R6: that automatic line carries the warning (the form shows the same number)', l3 && l3.why);
    /* the person saves the form again unchanged (after the implant): the line keeps its meaning */
    const e2 = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(F.lines), discC: 0, discD: 0, parts: 0, pays: [], note: 'ذخیره‌ی دوباره' } });
    const w2 = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: svc('GBR 2').id, qty: 1, doc: docP(), by: 'منشی' }), V2 = live(id), na2 = V2.filter(v => v.by === 'خودکار');
    ok(e2.ok && w2.ok && JSON.stringify(rtOf(a.id)) === JSON.stringify(['t:' + k3]) && nSvc(V2, t1.svc) === 3 && nTooth(na2, k3) === 1, 'R6: saving the form again after the implant changes nothing (rt kept; still 3 billed)', [rtOf(a.id), sayV(V2)]);
  });
  await blk(async () => { /* R6: the same with the line's service changed too (another brand group): the later implant on k3 is still billed */
    const S0 = await r5setup('آزمایشی الگوی خدمت دیگر'), used = new Set(S0.a.lines.map(l => l.svc).concat([svc('GBR 2').id]));
    const s2 = h.sql("select id from fin_svc where price>0 and rule<>'clinic' order by id").map(r => r.id).find(x => !used.has(x)) || h.sql("select id from fin_svc where price>0 order by id").map(r => r.id).find(x => !used.has(x));
    const S = await r6retype('آزمایشی شماره و خدمت اصلاح‌شده', s2), { id, k1, k3, t1 } = S;
    const w = await addTooth(id, k1, k3), V = live(id), na = V.filter(v => v.by === 'خودکار');
    ok(S.e.ok && s2 && w.ok && na.length === 1 && nTooth(na, k3) === 1 && nSvc(V, t1.svc) + nSvc(V, s2) === 3, 'R6: ' + k1 + ' retyped as ' + k3 + ' with another service; the later ' + k3 + ' is billed (3 placed, ' + (nSvc(V, t1.svc) + nSvc(V, s2)) + ' billed)', [S.e, sayV(V)]);
  });
  await blk(async () => { /* R6: a line typed ahead for a tooth that is no work yet (no cover row deleted) stands for that implant once it is recorded */
    const { id, a, ks, k1, t1 } = await r5setup('آزمایشی ردیف پیش از کار'), [k3] = free(ks), pre = Object.assign(lnQ([t1])[0], { why: String(t1.why).replace(new RegExp('دندان ' + k1 + '$'), 'دندان ' + k3), ref: undefined });
    const e = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(a.lines).concat([pre]), discC: 0, discD: 0, parts: 0, pays: [], note: 'پیش از کار ' + k3 } });
    const w = await addTooth(id, k1, k3), V = live(id), na = V.filter(v => v.by === 'خودکار');
    ok(e.ok && w.ok && nSvc(V, t1.svc) === 3 && nTooth(na, k3) === 0 && nTooth(V, k3) === 1 && !V.flatMap(v => v.lines).some(l => RTW.test(l.why || '')), 'R6: the form\'s line typed ahead holds the implant ' + k3 + ' once it is recorded (3 placed, ' + nSvc(V, t1.svc) + ' billed, no warning)', sayV(V));
  });
  await blk(async () => { /* R6: «پیشنهاد» after the work exists is no retyped row (rt empty): R5's reading stays */
    const { id, a, ks, k1 } = await r5setup('آزمایشی پیشنهاد پس از کار'), [k3] = free(ks);
    const e1 = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(a.lines).filter(l => toothOf(l) !== k1), discC: 0, discD: 0, parts: 0, pays: [], note: 'بدون دندان ' + k1 } });
    const w1 = await addTooth(id, k1, k3), l3 = toothLines(live(id).filter(v => v.by === 'خودکار'), k3)[0], F = inv(id).find(v => v.id === a.id);
    const e2 = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: id, lines: lnQ(F.lines).concat(lnQ([l3])), discC: 0, discD: 0, parts: 0, pays: [], note: 'پیشنهاد ' + k3 } });
    ok(e1.ok && w1.ok && l3 && e2.ok && JSON.stringify(rtOf(a.id)) === '[]' && nTooth(live(id), k3) === 1 && nTooth(live(id), k1) === 0, 'R6: a line added by «پیشنهاد» for a recorded work is not marked; ' + k1 + ' stays free (deleted on purpose)', [rtOf(a.id), sayV(live(id))]);
  });
  { const fs = await import('node:fs'), P = (process.env.FRONTEND || '') + '/src/app/scripts/finance/panel.js', s = fs.existsSync(P) ? fs.readFileSync(P, 'utf8') : '', i = s.indexOf("api('finInvVoid'"), t = i < 0 ? '' : s.slice(i, i + 900);
    ok(t && /nf\(j\.autoTotal/.test(t) && /تومان/.test(t) && !/ریال/.test(t), 'R3: the void message shows the restored invoice in تومان, as the invoice list', t.slice(0, 300)); }

  /* ================= #4 reception / consultant edits ================= */
  await blk(async () => {
    const id = await mk('آزمایشی ویرایش صورتحساب'); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0]; const L = a.lines.map(l => ({ svc: l.svc, payee: l.payee, qty: l.qty, init: l.init, fee0: l.fee0, why: l.why }));
    let r = await h.call('consultant', 'finInvSave', { by: 'مشاور', inv: { id: a.id, day: a.day, plan: id, lines: L.map(l => Object.assign({}, l, { price: 1000, amtFix: 1000 })), discC: 0, discD: 0, parts: 0, pays: [], note: '' } });
    let b = inv(id)[0]; ok(r.ok && b.total === 15000000 && b.lines.every((l, i) => l.amt === a.lines[i].amt && l.price === a.lines[i].price), '#4 today\'s automatic invoice: the consultant\'s typed prices are not taken (recorded prices stay)', [r, b.total, b.lines.map(l => l.amt)]);
    const au = h.sql(`select info from audit where action='finInvSave' and role='consultant' order by at desc limit 1`)[0]; const ai = au ? JSON.parse(au.info) : {};
    ok(ai.total && ai.total.from === 15000000 && ai.total.to === 15000000 && ai.net && ai.net.from === 15000000 && ai.net.to === 15000000, '#4 change log has the total and net before and after', ai);

    const id2 = await mk('آزمایشی صورتحساب گذشته'); await h.must('surgery', 'surgSave', surgQ(id2)); const c = inv(id2)[0], C = c.lines.map(l => ({ svc: l.svc, payee: l.payee, qty: l.qty, init: l.init, fee0: l.fee0, why: l.why, price: 1000 }));
    /* today: reception adds a service with a tariff (typed price ignored) and a service without a tariff (typed amount taken) */
    const g2 = svc('GBR 2'), x3 = svc('خدمات 3');
    r = await h.call('staff', 'finInvSave', { by: 'منشی', inv: { id: '', day: h.today(), plan: '', pname: 'آزمایشی بیمار بیرونی', phone: '09130000009', lines: [{ svc: g2.id, payee: docP(), qty: 1, price: 1, amtFix: 1 }, { svc: x3.id, payee: docP(), qty: 1, price: 700000 }], pays: [] } });
    const xi = h.sql(`select by, total, lines from fin_inv where id='${r.id}'`)[0]; const xl = xi ? JSON.parse(xi.lines) : [];
    ok(r.ok && xl.find(l => l.svc === g2.id).amt === g2.price && xl.find(l => l.svc === x3.id).amt === 700000, '#4 a tariff line takes the tariff, a service without a tariff takes the typed amount', xl.map(l => [l.name, l.amt]));
    r = await h.call('staff', 'finInvSave', { by: 'خودکار', inv: { id: '', day: h.today(), plan: id2, lines: [{ svc: x3.id, payee: docP(), qty: 1, price: 5 }], pays: [] } });
    ok(r.ok && h.sql(`select by from fin_inv where id='${r.id}'`)[0].by !== 'خودکار', '#4 reception cannot write an invoice as «خودکار»');
    await h.travel(40);
    for (const role of ['staff', 'consultant']) { r = await h.call(role, 'finInvSave', { by: role, inv: { id: c.id, day: c.day, plan: id2, lines: C, discC: 0, discD: 0, parts: 0, pays: [], note: 'آزمون ' + role } });
      const n = inv(id2).find(v => v.id === c.id); ok(r.ok === false && n.total === c.total && n.by === 'خودکار', '#4 ' + role + ' cannot rewrite the automatic invoice of 40 days ago', [r, n.total, n.by]); }
    r = await h.call('staff', 'finInvSave', { by: 'منشی', inv: { id: '', day: c.day, plan: id2, lines: [{ svc: x3.id, payee: docP(), qty: 1, price: 5 }], pays: [] } });
    ok(r.ok === false, '#4 reception cannot add an invoice of a past day', r);
    r = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: c.id, day: c.day, plan: id2, lines: C, discC: 0, discD: 0, parts: 0, pays: [], note: 'اصلاح حسابدار' } });
    ok(r.ok && inv(id2).find(v => v.id === c.id).total === 3000, '#4 the accountant keeps the right to correct a past invoice', r);
    await h.travel(-40);
  });

  await blk(async () => { /* review: reception's discount on today's automatic invoice: at most the 5% cash discount */
    const id = await mk('آزمایشی تخفیف منشی'); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0], L = lnQ(a.lines);
    let r = await h.call('staff', 'finInvSave', { by: 'منشی', inv: { id: a.id, day: a.day, plan: id, lines: L, discC: 5000000, discD: 0, parts: 0, pays: [], note: '' } });
    ok(r.ok === false && inv(id)[0].net === 15000000, 'review: reception cannot give a discount above 5% cash', r);
    r = await h.call('staff', 'finInvSave', { by: 'منشی', inv: { id: a.id, day: a.day, plan: id, lines: L, discC: 750000, discD: 0, parts: 0, pays: [], note: '' } });
    ok(r.ok && inv(id).filter(v => v.st === 'ok').length === 1 && inv(id)[0].net === 14250000, 'review: reception can give the 5% cash discount (no second invoice)', [r, inv(id).map(v => [v.by, v.st, v.net])]);
  });
  await blk(async () => { /* review: the surgical guide (a system-priced service) is never free-priced */
    const name = 'آزمایشی گاید'; const id = await mk(name, async id => { const q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action;
      Object.assign(q.record.data.pay, { sgdj: 'U', sgda: '2,000,000' });
      q.record.total = await cons.p.evaluate(d => planTotal(fromDoc('x', d)), q.record.data); q.record.data.updatedAt = new Date(Date.now() + h.off() * 864e5).toISOString(); q.next = 'book'; q.sendId = uuid(); await h.must('consultant', 'queueOpen', { id });
      q.record.data._v = h.sql(`select json_extract(data,'$.updatedAt') v from plans where id='${id}'`)[0].v; await h.must('consultant', 'confirm', q); });
    await h.must('surgery', 'surgSave', surgQ(id)); const gl = inv(id)[0].lines.find(l => l.svc === 'svpk1sgd');
    ok(!!gl && gl.amt === 2000000, 'review: setup — the automatic invoice bills the guide 2,000,000', inv(id).map(v => v.lines.map(l => l.name + ' ' + l.amt)));
    const r = await h.call('staff', 'finInvSave', { by: 'منشی', inv: { id: '', day: h.today(), plan: id, lines: [{ svc: 'svpk1sgd', payee: docP(), qty: 1, price: 1000, amtFix: 1000 }], pays: [] } });
    const live = inv(id).filter(v => v.st === 'ok'), G = live.flatMap(v => v.lines).filter(l => l.svc === 'svpk1sgd'), mine = live.find(v => v.id === r.id);
    ok(r.ok && mine && mine.lines[0].amt === 2000000 && G.length === 1 && G[0].amt === 2000000, 'review: reception\'s guide at 1,000 is repriced 2,000,000 and billed once', [r, live.map(v => [v.by, v.lines.map(l => l.name + ' ' + l.amt)])]);
    const r2 = await h.call('staff', 'finInvSave', { by: 'منشی', inv: { id: '', day: h.today(), plan: pidTwo, lines: [{ svc: 'svpk1sgd', payee: docP(), qty: 1, price: 1000 }], pays: [] } });
    ok(r2.ok === false, 'review: a guide line without a guide that day is refused for reception', r2);
  });

  /* ================= #3 prosthesis billing only from real sessions ================= */
  await blk(async () => {
    const n = 'آزمایشی گزارش پروتز', id = await mk(n); await h.must('surgery', 'surgSave', surgQ(id)); await h.travel(90);
    await h.must('staff', 'apptSave', { appt: { plan: id, name: n, phone: '09131234567', day: h.today(), time: '10:00', dur: '30', kind: 'uncover', doc: 'دکتر سید مجتبی علویکیا', note: '', by: 'منشی', onl: '0' }, aid: '', task: '', sendId: uuid() });
    const ap = h.appts(id).find(a => a.kind === 'uncover'); await h.must('staff', 'apptSet', { aid: ap.id, st: 'done' });
    const pr = JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros); ok(pr.stage === 'impr' && pr.log.some(l => l.k === 'impr'), '#3 setup: the uncovery moved the stage to «impr»', pr.stage);
    const un = svc('آنکاوری'); await h.must('staff', 'finXlWork', { op: 'add', plan: id, svc: un.id, qty: 1, doc: docP(), by: 'منشی' });
    const d1 = inv(id).filter(v => v.day === h.today() && v.st === 'ok');
    ok(d1.length === 1 && d1[0].lines.some(l => l.svc === un.id) && !d1[0].lines.some(l => /قالبگیری|تحویل|امتحان رزین/.test(l.name)), '#3 uncovery day: only the uncovery is billed (no phantom impression)', d1.map(v => v.lines.map(l => l.name)));
    await h.travel(10);
    await h.must('surgery', 'prosSess', { id, work: 'impr', ty: 'impr', pt: { UR6: 'a' }, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' }, by: 'دکتر', sendId: uuid() });
    const d2 = inv(id).filter(v => v.day === h.today() && v.st === 'ok'), im = d2.flatMap(v => v.lines).filter(l => /^قالبگیری پایه$/.test(l.name));
    ok(im.length === 1 && im[0].qty === 1 && /#pk4/.test(im[0].why), '#3 the real impression session is billed once', d2.map(v => v.lines.map(l => l.name + ' ' + l.why)));
    const all = inv(id).filter(v => v.st === 'ok').flatMap(v => v.lines).filter(l => /قالبگیری/.test(l.name)); ok(all.length === 1, '#3 the impression is billed once over all days', all.length);
    /* an older prosthesis session without a type (before pk4) keeps its log-based lines */
    await h.travel(5); const p2 = JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros), now = new Date(Date.now() + h.off() * 864e5).toISOString();
    p2.sess = (p2.sess || []).concat([{ at: now, day: h.today(), by: 'دکتر', work: 'deliv', res: '', note: '' }]); p2.log = p2.log.concat([{ k: 'deliv', at: now, by: 'دکتر', note: 'جلسه‌ی پروتز: تحویل روکش' }]);
    h.sql(`update plans set pros='${JSON.stringify(p2).replace(/'/g, "''")}' where id='${id}'`);
    let fs = await h.call('accountant', 'finSuggest', { id, day: h.today() }); ok(fs.ok && fs.lines.some(l => /^تحویل پایه$/.test(l.name)), '#3 an untyped older session keeps its line', fs.lines && fs.lines.map(l => l.name));
    /* the same log row with no session that day is not billed */
    await h.travel(1); const p3 = JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros), now3 = new Date(Date.now() + h.off() * 864e5).toISOString();
    p3.log = p3.log.concat([{ k: 'deliv', at: now3, by: 'دکتر', note: 'مرحله‌ی بعد' }, { k: 'tryin', at: now3, by: 'دکتر', note: 'برگردانده شد' }]); h.sql(`update plans set pros='${JSON.stringify(p3).replace(/'/g, "''")}' where id='${id}'`);
    fs = await h.call('accountant', 'finSuggest', { id, day: h.today() }); ok(fs.ok && !fs.lines.some(l => /قالبگیری|تحویل|امتحان رزین/.test(l.name)), '#3 a stage move / undo with no session is not billed', fs.lines && fs.lines.map(l => l.name));
    const k0 = h.sql(`select v from kv where k='m1from'`)[0].v; h.sql(`update kv set v='2099-01-01' where k='m1from'`);
    try { fs = await h.call('accountant', 'finSuggest', { id, day: h.today() }); ok(fs.ok && fs.lines.some(l => /^تحویل پایه$/.test(l.name)), 'review: a day before this release keeps its log-based prosthesis lines', fs.lines && fs.lines.map(l => l.name)); }
    finally { h.sql(`update kv set v='${k0}' where k='m1from'`); }
    await h.travel(-106);
  });
  await blk(async () => { /* review: a person's form holding part of a typed pk4 session: the automatic line keeps only its share */
    const n = 'آزمایشی پروتز نیمه', id = await mk(n); await h.must('surgery', 'surgSave', surgQ(id)); await h.travel(100);
    try { const im = svc('قالبگیری پایه'); ok(!!im, 'review: setup — service «قالبگیری پایه»');
      const m = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { day: h.today(), plan: id, lines: [{ svc: im.id, qty: 1, payee: docP(), price: 2000000 }], pays: [] } });
      await h.must('surgery', 'prosSess', { id, work: 'impr', ty: 'impr', pt: { UR6: 'a', LR6: 'a' }, amt: 6000000, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' }, by: 'دکتر', sendId: uuid() });
      const L = inv(id).filter(v => v.day === h.today() && v.st === 'ok'), au = L.find(v => v.by === 'خودکار'), al = au ? au.lines.find(l => l.svc === im.id) : null;
      ok(m.ok && al && al.qty === 1 && al.amt === 3000000 && sum(L) === 2000000 + 3000000, 'review: 2 abutments for 6,000,000, the person\'s form holds 1 — the automatic line bills 1 for 3,000,000', L.map(v => [v.by, v.total, v.lines.map(l => l.name + ' ×' + l.qty + ' ' + l.amt)])); }
    finally { await h.travel(-100); }
  });

  await blk(async () => { /* R2 #8: Excel sheet «2» counts the balance before the day and the day's payments once per patient per day */
    const id = await mk('آزمایشی شیت دو دو صورتحساب'), id1 = await mk('آزمایشی شیت دو یک صورتحساب'), ct = svc('CT scan') || h.sql(`select id, name, price from fin_svc where rule='clinic' limit 1`)[0], g2 = svc('GBR 2');
    const party = pl => h.sql(`select party from fin_inv where plan='${pl}' and st='ok' limit 1`)[0].party;
    const led = (pl, d, op) => { const r = h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party='${party(pl)}' and day${op}'${d}'`)[0]; return Number(r.b) || 0 };
    await h.travel(1);
    try { const d1 = h.today();
      const m = await h.call('staff', 'finInvSave', { by: 'منشی', inv: { day: d1, plan: id, lines: [{ svc: ct.id, qty: 1, payee: clinic(), init: clinic() }], pays: [] } });
      await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 5000000, by: 'م', note: '' }, sendId: uuid() });
      const w = await h.call('staff', 'finXlWork', { op: 'add', plan: id, svc: g2.id, qty: 1, doc: docP(), by: 'منشی' });
      const w1 = await h.call('staff', 'finXlWork', { op: 'add', plan: id1, svc: g2.id, qty: 1, doc: docP(), by: 'منشی' });
      const L = inv(id).filter(v => v.st === 'ok' && v.day === d1), L1 = inv(id1).filter(v => v.st === 'ok' && v.day === d1);
      ok(m.ok && w.ok && w1.ok && L.length === 2 && L1.length === 1, 'R2 #8 setup: two invoices of one patient on one day (person form + automatic); one invoice of another', [m, w.ok, w1.ok, L.map(v => [v.by, v.total]), L1.length]);
      const x = await h.call('accountant', 'finXlSheet', { kind: 's2', from: d1, to: d1 }); const R = (x.rows || []).filter(r => r.plan === id), R1 = (x.rows || []).filter(r => r.plan === id1);
      const S = (A, k) => A.reduce((a, r) => a + (Number(r[k]) || 0), 0), withPrev = R.filter(r => r.prevD || r.prevC), withCash = R.filter(r => r.cash || r.chq);
      const p0 = led(id, d1, '<'), p1 = led(id, d1, '<=');
      ok(x.ok && p0 !== 0 && withPrev.length === 1 && S(R, 'prevD') - S(R, 'prevC') === p0, 'R2 #8: the balance before the day is on one row only and equals the ledger (' + p0 + ')', [p0, R.map(r => [r.inv, r.prevD, r.prevC])]);
      ok(withCash.length === 1 && S(R, 'cash') === 5000000, 'R2 #8: the payment of the day is on one row only (5,000,000)', R.map(r => [r.inv, r.cash, r.chq]));
      ok(S(R, 'rem') === p1, 'R2 #8: the summed «مانده نسیه» of the patient = the ledger at the end of the day (' + p1 + ')', [S(R, 'rem'), p1, R.map(r => [r.inv, r.total, r.prevD, r.prevC, r.cash, r.rem])]);
      const v1 = L1[0], q0 = led(id1, d1, '<'), q1 = led(id1, d1, '<='), r1 = R1.find(r => r.total !== undefined);
      ok(R1.length >= 1 && r1 && r1.prevD === (q0 > 0 ? q0 : 0) && r1.prevC === (q0 < 0 ? -q0 : 0) && r1.rem === v1.total + r1.prevD - r1.prevC - r1.cash - r1.chq && S(R1, 'rem') === q1, 'R2 #8 control: a single invoice keeps the old row (balance before the day, rem = ledger)', [q0, q1, R1]); }
    finally { await h.travel(-1); }
  });

  /* ================= page: the reception form (1400 / 375, light / dark) ================= */
  for (const [vw, vh, dark] of [[1400, 900, false], [375, 812, false], [1400, 900, true], [375, 812, true]]) { await blk(async () => {
    const tag = vw + (dark ? '-dark' : '-light'); const { cx, p } = await login('staff', vw, vh, dark);
    await p.evaluate(([i, d]) => xfOpenId(i, d), [pidTwo, h.today()]); await W(1500);
    const v = await p.evaluate(() => { const s = document.getElementById('fiSheet'); return { open: s && !s.hidden, t: s ? s.textContent : '', amtIn: s ? s.querySelectorAll('[data-fil="amt"]').length : -1 } });
    ok(v.open && /صورتحساب دارد/.test(v.t) && /\(خودکار\) باز شده/.test(v.t) && v.amtIn === 0, 'page ' + tag + ': reception opens the automatic invoice; the form says the day has other invoices; amounts of tariff / recorded lines are not typed', [v.open, v.amtIn, v.t.slice(0, 200)]);
    /* the form's wide tables scroll sideways inside the sheet at 375 px (as before this change); the new note itself must wrap inside the sheet */
    const nf = await p.evaluate(() => { const n = [...document.querySelectorAll('#fiSheet p.note')].find(x => /صورتحساب دارد/.test(x.textContent)), s = document.querySelector('#fiSheet .in'); if (!n || !s) return false; const a = n.getBoundingClientRect(), b = s.getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth + 1 && n.scrollWidth <= n.clientWidth + 1 && a.right <= b.right + 1 && a.left >= b.left - 1 });
    ok(nf, 'page ' + tag + ': no side scroll of the page; the note wraps inside the sheet'); await shot(p, 'xform-' + tag); await cx.close(); }); }
  ok(!PE.length, 'no page errors', PE);
  await cons.cx.close(); await surg.cx.close(); await staff.cx.close();
} catch (e2) { console.log('ERR', String(e2 && e2.stack || e2).slice(0, 900)); bad++ }
try { if (br) await br.close(); } catch (e) { }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
