// t-m1-invoices: audit2 money group M1 (invoices) — report items #1 (raw 11), #2 (raw 29), #3 (raw 28), #4 (raw 37). Fake patients only.
//  #1 the surgery login gets the plan without the money keys: the server works out actual / planned / difference from the full stored plan (a whole
//     plan done = no difference, also with a general discount; a partial surgery = the full-record count); reception's settlement counts again
//  #2 a person's invoice of the day is never touched and the later work of that day goes on a separate automatic invoice (nothing lost, nothing twice)
//  #3 a stage move (uncovery appointment done → «impr») is not billed; the real prosthesis session is billed once; an older untyped session keeps its lines
//  #4 reception / consultant edit only today's automatic invoice of the same patient; prices come from the tariff / recorded line; totals in the change log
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

  /* ================= #4 reception / consultant edits ================= */
  await blk(async () => {
    const id = await mk('آزمایشی ویرایش صورتحساب'); await h.must('surgery', 'surgSave', surgQ(id)); const a = inv(id)[0]; const L = a.lines.map(l => ({ svc: l.svc, payee: l.payee, qty: l.qty, init: l.init, fee0: l.fee0, why: l.why }));
    let r = await h.call('consultant', 'finInvSave', { by: 'مشاور', inv: { id: a.id, day: a.day, plan: id, lines: L.map(l => Object.assign({}, l, { price: 1000, amtFix: 1000 })), discC: 0, discD: 0, parts: 0, pays: [], note: '' } });
    let b = inv(id)[0]; ok(r.ok && b.total === 15000000 && b.lines.every((l, i) => l.amt === a.lines[i].amt && l.price === a.lines[i].price), '#4 today\'s automatic invoice: the consultant\'s typed prices are not taken (recorded prices stay)', [r, b.total, b.lines.map(l => l.amt)]);
    const au = h.sql(`select info from audit where action='finInvSave' and role='consultant' order by at desc limit 1`)[0]; const ai = au ? JSON.parse(au.info) : {};
    ok(ai.total && ai.total.from === 15000000 && ai.total.to === 15000000, '#4 change log has the total before and after', ai);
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
    await h.travel(-106);
  });

  /* ================= page: the reception form (1400 / 375, light / dark) ================= */
  for (const [vw, vh, dark] of [[1400, 900, false], [375, 812, false], [1400, 900, true], [375, 812, true]]) { await blk(async () => {
    const tag = vw + (dark ? '-dark' : '-light'); const { cx, p } = await login('staff', vw, vh, dark);
    await p.evaluate(([i, d]) => xfOpenId(i, d), [pidTwo, h.today()]); await W(1500);
    const v = await p.evaluate(() => { const s = document.getElementById('fiSheet'); return { open: s && !s.hidden, t: s ? s.textContent : '', amtIn: s ? s.querySelectorAll('[data-fil="amt"]').length : -1 } });
    ok(v.open && /صورتحساب دارد/.test(v.t) && v.amtIn === 0, 'page ' + tag + ': the form says the day has another invoice; amounts of tariff / recorded lines are not typed by reception', [v.open, v.amtIn, v.t.slice(0, 200)]);
    /* the form's wide tables scroll sideways inside the sheet at 375 px (as before this change); the new note itself must wrap inside the sheet */
    const nf = await p.evaluate(() => { const n = [...document.querySelectorAll('#fiSheet p.note')].find(x => /صورتحساب دارد/.test(x.textContent)), s = document.querySelector('#fiSheet .in'); if (!n || !s) return false; const a = n.getBoundingClientRect(), b = s.getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth + 1 && n.scrollWidth <= n.clientWidth + 1 && a.right <= b.right + 1 && a.left >= b.left - 1 });
    ok(nf, 'page ' + tag + ': no side scroll of the page; the note wraps inside the sheet'); await shot(p, 'xform-' + tag); await cx.close(); }); }
  ok(!PE.length, 'no page errors', PE);
  await cons.cx.close(); await surg.cx.close(); await staff.cx.close();
} catch (e2) { console.log('ERR', String(e2 && e2.stack || e2).slice(0, 900)); bad++ }
try { if (br) await br.close(); } catch (e) { }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
