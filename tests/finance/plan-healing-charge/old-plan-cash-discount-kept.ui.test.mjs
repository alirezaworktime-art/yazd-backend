// old-plan-cash-discount-kept.ui.test.mjs (UI + server chain): td4 «هیلینگ تخفیف نقدی نگیرد» only for plans with the healing mark (imp.ip.hlc);
// owner «قدیمی‌ها همان مبلغ قبلی»: an agreed «فقط پایه» plan without the mark, 100% cash with a 2% discount (no rounding step involved), a session with
// 2 healings recorded by the td3 page (the healing inside the discount base): the page counts the same amount today, reception's file shows no
// «مبلغ ثبت‌شده‌ی روز جراحی … فرق دارد» warning, and the consultant's settlement leaves the recorded amount as it is (no recount).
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
try {
  const pc = await login('consultant');
  const nm = 'بیمار طرح قدیمی هیلینگ', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  setData(id, d => { d.h.iOnly = 1; d.pay.unc = ''; d.s.crw.sel = []; d.s.crw.price = ''; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); delete d.s.imp.ip.hlc; d.pay.cs = '100'; d.pay.disc = '2'; });
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action; const S = q.session;
  S.at = new Date(Date.now() + h.off() * 864e5).toISOString(); S.fu = []; S.st = {}; S.ucv = 1; S.rh = 0;
  S.imp.UR6 = Object.assign({}, S.imp.UR6, { ht: 'heal', rs: 'new' }); S.imp.LR6 = Object.assign({}, S.imp.LR6, { ht: 'heal', rs: 'new' }); S.hlk = ['UR6', 'LR6']; S.hl = 2;
  const pg = () => pc.evaluate(async ([id, ses]) => { const j = await api('get', { id }); const rec = fromDoc(id, j.data); const a0 = surgActual(rec, [ses]), pr = surgActual.pr;
    return { a0, pr, hl: surgActual.hl, net: surgeryNetAfterCashDiscount(rec, a0), td3: a0 - discAmt(rec, Math.max(0, a0 - pr)), planned: planTotal(rec), pct: discPct(rec) } }, [id, S]);
  let a = await pg(); h.sql(`update plans set total=${a.planned} where id='${id}'`); a = await pg();
  ok(a.hl === 0 /* none left out of the discount */ && a.pct === 2 && a.td3 !== a.a0 - Math.round((a.a0 - a.pr - 2000000) * a.pct / 100), 'setup: 2 healings, 2% cash discount', a);
  ok(a.net === a.td3, 'page: a plan without the healing mark keeps the td3 amount (healing inside the cash discount base)', a);
  Object.assign(q, { pm: 1, cq: a.pct, planned: a.planned, actual: a.td3, finish: true, sendId: uuid() });
  const r = await h.call('surgery', 'surgSave', q); ok(r && r.ok && sg(id).actual === a.td3, 'surgery day recorded with the td3 amount', { r, actual: sg(id).actual, td3: a.td3 });
  const w = await pc.evaluate(async id => { const j = await api('get', { id }); return buildSurgeryDifferenceHtml(j) }, id);
  ok(w.includes('rcmdiff') && !w.includes('rcmwarn'), 'reception: the difference is shown without the «فرق دارد» warning', w.slice(0, 600));
  let sent; pc.on('request', q => { try { const b = JSON.parse(q.postData() || ''); if (b.action === 'settleDone') sent = b } catch (e) { } });
  const s = await pc.evaluate(async id => { try { return await api('settleDone', { id, pays: [], by: 'مشاور', sendId: uuid() }) } catch (e) { return { err: e.message } } }, id);
ok(sent && sent.actual === a.td3 && sent.cnt === 2, 'settlement: this page says its amount knows the counts', sent);
  const g = sg(id); ok(s && s.ok && g.actual === a.td3 && !g.fx4ac, 'settlement: the recorded amount stays (no recount)', { s, actual: g.actual, fx4ac: g.fx4ac, td3: a.td3 });
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('ERR', e.stack); bad++ }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
