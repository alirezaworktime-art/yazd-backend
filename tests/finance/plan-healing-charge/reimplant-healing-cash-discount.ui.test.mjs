// reimplant-healing-cash-discount.ui.test.mjs (UI + server chain): td4 «هیلینگ تخفیف نقدی نگیرد» with the td3 re-implant rule — a healing on a
// re-implanted tooth is charged at half, so exactly that half (not the full tariff) stays out of the 5% cash discount base on the surgery day.
// A plan with «هزینه هیلینگ» ticked (hlc '1', tariff 10,000,000), 100% cash; one session: UR6 re-implant + LR6 new, both healings closed:
// charged 5,000,000 + 10,000,000 = 15,000,000; the page discount = the page's cash discount of (surgery part − 15,000,000); the amount saved is the page's;
// the automatic invoice keeps both healing lines («هیلینگ امانی» and «هیلینگ امانی · کاشت مجدد») out of its cash discount (cd), which equals the page's.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const { uuid, REC } = A; const OLD = REC.queueAdd[0].req.id;
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}');
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); return p };
const HP = 10000000;
const mk = async (nm, f) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); setData(id, f);
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const session = (id, nm) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action; q.cnt = 2; const S = q.session;
  S.at = new Date(Date.now() + h.off() * 864e5).toISOString(); S.fu = []; S.st = {}; S.ucv = 1; S.rh = 3; S.hlr = 1; S.hlm = 'd';
  S.imp.UR6 = Object.assign({}, S.imp.UR6, { rs: 'redo', ri: 1, rp: 0, ht: 'heal' }); S.imp.LR6 = Object.assign({}, S.imp.LR6, { ht: 'heal', rs: 'new' }); S.hlk = ['UR6', 'LR6']; S.hl = 2; return q };
try {
  const pc = await login('consultant');
  const nm = 'بیمار هیلینگ کاشت مجدد نقد', id = await mk(nm, d => { d.pay.unc = ''; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: String(HP), hlc: '1' }); d.s.ext.price = '800,000'; d.pay.cs = '100'; d.pay.disc = '5'; });
  const q = session(id, nm), charged = HP / 2 + HP;
  const a = await pc.evaluate(async ([id, ses, charged]) => { const j = await api('get', { id }); const rec = fromDoc(id, j.data); const a0 = surgActual(rec, [ses]); const pr = surgActual.pr, hl = surgActual.hl;
    return { a0, pr, hl, net: surgeryNetAfterCashDiscount(rec, a0), want: discAmt(rec, Math.max(0, a0 - pr - charged)), planned: planTotal(rec), pct: discPct(rec) } }, [id, q.session, charged]);
  ok(a.hl === charged, 'surgery day: the healing kept out of the cash discount is the healing charged (re-implanted tooth at half)', { hl: a.hl, want: charged });
  ok(a.a0 - a.net === a.want, 'surgery day: the cash discount comes off the surgery part less the charged healing only', a);
  Object.assign(q, { pm: 1, cq: a.pct, planned: a.planned, actual: a.net, finish: true, sendId: uuid() });
  const r = await h.call('surgery', 'surgSave', q); ok(r && r.ok && sg(id).actual === a.net, 'the server keeps the page amount', { r, actual: sg(id).actual, net: a.net });
  /* the automatic invoice: both healing lines (the re-implant one too) outside its cash discount, which equals the page's */
  await h.must('accountant', 'finSync', {});
  const inv = h.sql(`select lines, cd from fin_inv where plan='${id}' and st='ok'`), L = inv.flatMap(v => JSON.parse(v.lines || '[]')), cd = inv.map(v => JSON.parse(v.cd || 'null')).filter(Boolean);
  const hl = L.filter(l => l.cat === 's' && /^هیلینگ امانی/.test(l.name || '')).reduce((x, l) => x + Number(l.amt), 0);
  ok(hl === charged && L.some(l => /^هیلینگ امانی · کاشت مجدد/.test(l.name || '')), 'invoice: the healing lines (one at the re-implant half) = the healing charged', { hl, lines: L.map(l => [l.name, l.amt]) });
  const sb = L.filter(l => l.cat === 's' && !/^هیلینگ امانی/.test(l.name || '')).reduce((x, l) => x + Number(l.amt), 0), cdB = cd.reduce((x, v) => x + (Number(v.b) || 0), 0);
  ok(cd.length && sb > 0 && cdB === sb, 'invoice: its cash discount base is the surgery lines without any healing line', { cd, sb });
  const cdA = cd.reduce((x, v) => x + (Number(v.a) || 0), 0);
  ok(a.a0 - a.pr - a.hl === sb, 'surgery day: the page discount base (without the re-implanted tooth\'s crown, never charged) = the invoice base', { page: a.a0 - a.pr - a.hl, sb, a });
  ok(cdA === a.a0 - a.net, 'invoice: its cash discount equals the page discount', { cd, page: a.a0 - a.net });
  ok(!PE.length, 'no page errors', PE);
  /* td4 (owner: no rebuild of the past): a session recorded before the release (no ses.ci) keeps the old cash-discount base — its re-implant healing
     line discounted, as the code before did — when its automatic invoice is saved again (a day work outside the surgery services added) */
  { const sg = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg); sg.sessions.forEach(x => delete x.ci); h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}' where id='${id}'`);
    const rhA = L.filter(l => /^هیلینگ امانی · کاشت مجدد/.test(l.name || '')).reduce((x, l) => x + Number(l.amt), 0), iv = h.sql(`select day from fin_inv where plan='${id}' and st='ok' and by='خودکار'`)[0];
    const ws = h.sql(`select id from fin_svc where active=1 and (cat is null or cat<>'s') and (rule is null or rule<>'clinic')`)[0].id;
    await h.must('accountant', 'finXlWork', { op: 'add', plan: id, day: iv.day, svc: ws, qty: 1, doc: '', by: 'حسابدار' });
    const cd2 = h.sql(`select cd from fin_inv where plan='${id}' and st='ok'`).map(v => JSON.parse(v.cd || 'null')).filter(Boolean), b2 = cd2.reduce((x, v) => x + (Number(v.b) || 0), 0);
    ok(rhA > 0 && b2 === sb + rhA, 'old session: the cash discount base keeps its re-implant healing line, as billed before', { cd2, sb, rhA }); }
} catch (e) { console.log('ERR', e.stack); bad++ }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
