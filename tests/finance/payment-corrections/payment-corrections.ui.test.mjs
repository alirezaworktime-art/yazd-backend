// payment-corrections.ui.test.mjs (page): patient file «پرداخت‌ها» — «اصلاح» of a payment with its reason and history, «باطل» with a reason (row kept),
// «انتقال بستانکاری» to another file and «برگرداندن انتقال», joint payment shares + the re-split question; joint sheet shares computed, not typed; 1280 and 390 screenshots.
// Run: WORKER=<bundle> node payment-corrections.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
let bad = 0; const PE = []; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const SHOT = process.env.SHOTS || '';
const h = await A.start(); const OLD = REC.queueAdd[0].req.id;
const body = (id, finish, f) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = !!finish; if (f) f(q); return q };
const pre = async (nm, appt = true) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); if (appt) { const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id) } return id };
const tot = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: 'نقد' }, sendId: uuid() });
const P = id => h.sql(`select * from pays where plan='${id}' order by id`);
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vw = { width: 1280, height: 900 }) => { const c = await br.newContext({ viewport: vw, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); return p };
const payTab = async (p, id) => { await p.evaluate(id => openFile(id, 'x', 'pay'), id); await W(2500); await p.evaluate(() => { const b = document.querySelector('#pfSheet [data-pft="pay"]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click() }); await W(800) };
const shot = async (p, n) => { if (SHOT) await p.screenshot({ path: SHOT + '/' + n + '.png', fullPage: false }) };
const wide = p => p.evaluate(() => { const o = []; document.querySelectorAll('#pfSheet *, #pcxSheet *, #pmvSheet *').forEach(e => { if (e.matches('.pbar *')) return; /* the path bar scrolls inside itself */ const r = e.getBoundingClientRect(); if (r.width && r.right > innerWidth + 2 && getComputedStyle(e).position !== 'fixed') o.push(e.tagName + '.' + e.className) }); return o.slice(0, 5) });
const clickT = (p, sel, txt) => p.evaluate(([s, t]) => { const b = [...document.querySelectorAll(s)].find(x => x.textContent.trim() === t && x.offsetParent); if (b) b.click(); return !!b }, [sel, txt]);
const askFill = async (p, v) => { await W(500); await p.fill('#uxAskSh [data-ak="0"]', v); await p.click('#uxAskOk'); await W(3000) };
try {
  const d = await pre('نمونه اصلاح صفحه', false); const p1 = await pay(d, 5000000); await pay(d, 1000000);
  const cA = await pre('نمونه بستانکار صفحه', false), cB = await pre('نمونه گیرنده صفحه', false); await pay(cA, tot(cA) + 3000000);
  const ja = await pre('نمونه مشترک صفحه الف'), jb = await pre('نمونه مشترک صفحه ب', false);
  const oweA = (await h.call('staff', 'rcmJoint', { op: 'bal', ids: [ja, jb] })).files[0].sOwe, jid = 'jid' + uuid().replace(/-/g, '').slice(0, 14);
  await h.must('staff', 'rcmJoint', { op: 'pay', ids: [ja, jb], jid, rows: [{ kind: 'cash', amount: oweA + 5000000 }], by: 'م', sendId: uuid() });
  await h.must('staff', 'toSurgery', { id: ja }); await h.must('surgery', 'surgSave', body(ja, true, q => { q.actual = tot(ja) + 2000000; q.session.oth = [{ t: 'سینوس لیفت', amt: '2000000' }] }));
  for (const vw of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) { const W0 = vw.width, p = await login('staff', vw);
    // ---- #7 correction
    await payTab(p, d);
    let s = await p.evaluate(() => ({ ed: document.querySelectorAll('#pfSheet [data-pcxed]').length, v: [...document.querySelectorAll('#pfSheet [data-pyst="del"]')].map(x => x.textContent.trim()) }));
    ok(s.ed >= 1 && s.v.every(x => x === 'باطل'), W0 + ' (7) every payment has «اصلاح»; «حذف» is now «باطل»', s);
    if (W0 === 1280) {
      await p.evaluate(id => document.querySelector(`[data-pcxed="${id}"]`).click(), p1.id); await W(800); await shot(p, 'edit-sheet-' + W0);
      ok((await wide(p)).length === 0, W0 + ' (7) the correction sheet fits the screen', await wide(p));
      await p.fill('#pcx_amount', '4500000'); await p.click('#pcxSave'); await W(600);
      s = await p.evaluate(() => $('pcxMsg').textContent); ok(/دلیل/.test(s) && Number(P(d).find(x => x.id === p1.id).amount) === 5000000, W0 + ' (7) without a reason it is not saved', s);
      await p.fill('#pcx_reason', 'مبلغ اشتباه تایپ شده بود'); await p.click('#pcxSave'); await W(3000);
      const r = P(d).find(x => x.id === p1.id); ok(Number(r.amount) === 4500000 && Number(r.ed) === 1, W0 + ' (7) saved: 4,500,000, marked corrected', r);
      await W(1500); s = await p.evaluate(() => { const d = document.querySelector('#pfSheet details.pcxh'); if (d) d.open = true; return { t: d ? d.innerText : '', mk: !!document.querySelector('#pfSheet .pcxmk') } });
      ok(/سابقه‌ی اصلاح/.test(s.t) && /مبلغ اشتباه تایپ شده بود/.test(s.t) && /۵٬۰۰۰٬۰۰۰/.test(s.t) && /۴٬۵۰۰٬۰۰۰/.test(s.t) && s.mk, W0 + ' (7) the history shows before / after / reason; the row says «اصلاح‌شده»', s);
      // «باطل» with a reason
      const other = P(d).find(x => x.id !== p1.id && x.st === 'ok');
      await p.evaluate(id => document.querySelector(`#pfSheet [data-pyst="del"][data-pid="${id}"]`).click(), other.id); await W(300); ok(await p.evaluate(() => document.querySelector('#uxAskSh .uxmsg').textContent.includes('به‌جای باطل کردن «اصلاح» را بزنید')), W0 + ' «باطل» says that a wrong amount is put right with «اصلاح»'); for (const [width, height] of [[390, 844], [1366, 900]]) { await p.setViewportSize({ width, height }); await W(300); await shot(p, 'void-' + width); } await p.setViewportSize(vw); await askFill(p, 'دو بار ثبت شده');
      const o2 = P(d).find(x => x.id === other.id); ok(o2 && o2.st === 'del', W0 + ' (7) «باطل»: the row stays with st del', o2);
      ok(h.sql(`select reason from pay_hist where pid='${other.id}' and act='del'`)[0].reason === 'باطل: دو بار ثبت شده', W0 + ' (7) the reason is in the payment history');
      await W(1200); s = await p.evaluate(() => [...document.querySelectorAll('#pfSheet details.pcxh summary')].map(x => x.textContent)); ok(s.some(x => /باطل‌شده/.test(x)), W0 + ' (7) voided payments are listed', s);
    }
    await p.evaluate(() => document.querySelectorAll('#pfSheet details.pcxh').forEach(d => d.open = true)); await p.evaluate(() => (document.querySelector('#pfSheet [data-pcxed]') || document.body).scrollIntoView({ block: 'start' })); await W(400); await shot(p, 'pay-tab-' + W0); await p.evaluate(() => (document.querySelector('#pfSheet details.pcxh') || document.body).scrollIntoView({ block: 'start' })); await W(300); await shot(p, 'pay-hist-' + W0);
    ok((await wide(p)).length === 0, W0 + ' (7) the payments tab fits the screen', await wide(p));
    // ---- #13 credit transfer
    await payTab(p, cA);
    s = await p.evaluate(() => !!document.querySelector('#pfSheet [data-pcxmv]')); await p.evaluate(() => document.querySelector('#pfSheet [data-pcxmv]')?.scrollIntoView({ block: 'center' })); await W(300); await shot(p, 'transfer-btn-' + W0); ok(s, W0 + ' (13) a creditor file has «انتقال بستانکاری»', s);
    if (W0 === 1280) {
      await p.evaluate(() => document.querySelector('#pfSheet [data-pcxmv]').click()); await W(600);
      await p.fill('#pmvQ', 'نمونه گیرنده صفحه'); await W(1500); await p.evaluate(id => document.querySelector(`[data-pmvpick="${id}"]`).click(), cB);
      await p.fill('#pmvAmt', '2000000'); await p.fill('#pmvNote', 'برای جراحی برادر'); await shot(p, 'transfer-sheet-' + W0);
      ok((await wide(p)).length === 0, W0 + ' (13) the transfer sheet fits the screen', await wide(p));
      await p.click('#pmvSave'); await W(3000);
      const t = P(cB).filter(x => x.kind === 'tr'); ok(t.length === 1 && Number(t[0].amount) === 2000000 && P(cA).some(x => x.kind === 'tr' && Number(x.amount) === -2000000), W0 + ' (13) two linked rows saved', t);
      await W(1200); s = await p.evaluate(() => document.querySelector('#pfSheet').innerText); ok(/انتقال به پرونده‌ی دیگر/.test(s) && /برگرداندن انتقال/.test(s), W0 + ' (13) the file shows the transfer and «برگرداندن انتقال»');
      await p.evaluate(() => document.querySelector('#pfSheet [data-pcxundo]').scrollIntoView({ block: 'center' })); await W(300); await shot(p, 'transfer-done-' + W0);
      await p.evaluate(() => document.querySelector('#pfSheet [data-pcxundo]').click()); await askFill(p, 'اشتباه بود');
      ok(P(cB).filter(x => x.kind === 'tr').every(x => x.st === 'del'), W0 + ' (13) undone: both rows void');
    }
    // ---- #10 joint payment and the re-split question
    await payTab(p, jb);
    s = await p.evaluate(() => { const a = document.querySelector('#pfSheet .pcxask'); return { box: (document.querySelector('#pfSheet .pcxj') || {}).innerText || '', ask: a ? a.innerText : '' } });
    ok(/نمونه مشترک صفحه الف/.test(s.box) && /پارت جراحی/.test(s.ask), W0 + ' (10) the second file lists the joint payment and asks to re-split', s);
    await p.evaluate(() => document.querySelector('#pfSheet .pcxask')?.scrollIntoView({ block: 'center' })); await shot(p, 'joint-ask-' + W0);
    ok((await wide(p)).length === 0, W0 + ' (10) fits the screen', await wide(p));
    if (W0 === 390) {
      const b0 = P(jb).filter(x => x.st !== 'del').reduce((x, y) => x + Number(y.amount), 0);
      await p.evaluate(() => document.querySelector('#pfSheet [data-jsy]').click()); await W(3000);
      const b1 = P(jb).filter(x => x.st !== 'del').reduce((x, y) => x + Number(y.amount), 0), mv = (P(ja).find(x => x.kind === 'tr') || {}).amount;
      ok(mv > 0 && b1 === b0 - mv, W0 + ' (10) yes: the difference moved from the second file to the first', { b0, b1, mv });
      await W(1200); s = await p.evaluate(() => !document.querySelector('#pfSheet .pcxask')); ok(s, W0 + ' (10) the question is gone');
    }
    await p.context().close() }
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
