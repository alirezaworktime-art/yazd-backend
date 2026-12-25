// void-returns-resplit-part.ui.test.mjs (page): patient file «پرداخت‌ها» — «باطل» on the cash share of a joint payment that a re-split took a part from.
// The part goes back to its file with the share, and the message after the void says so with the amount (the other file changes too). 1280 and 390.
// Run: WORKER=<bundle> node void-returns-resplit-part.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
let bad = 0; const PE = []; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); const M = 1e6, OLD = REC.surgSave[0].req.id;
const file = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const total = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const paid = async id => (await h.must('consultant', 'get', { id })).bal.paid;
const surg = async (id, more) => { await h.must('consultant', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, 'x', 'surg', h.today(), tk.id);
  await h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون', by: 'م' }); const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = true;
  q.actual = total(id) + more; q.session.oth = [{ t: 'آزمون', amt: String(more) }]; return h.must('surgery', 'surgSave', q) };
/* two files with a joint cash payment of 40,000,000; the first file's surgery ends dearer and the question is answered yes → { a, b, jid, mv: the part moved to the first file } */
const pair = async (n, jid) => { const a = await file('اول ' + n), b = await file('دوم ' + n), need = (await h.must('staff', 'rcmJoint', { op: 'bal', ids: [a, b] })).files[0].sNeed;
  await h.must('staff', 'payAdd', { id: a, pid: 'p-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: need - 20 * M, by: 'م', note: '' }, sendId: uuid() });
  await h.must('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid, rows: [{ kind: 'cash', amount: 40 * M }], by: 'م' }); await surg(a, 6 * M);
  const mv = (((await h.must('staff', 'get', { id: a })).joint || []).find(x => x.jid === jid).ask || {}).move; await h.must('staff', 'rcmJoint', { op: 'resplit', jid, yes: 1, move: mv, by: 'م' });
  return { a, b, jid, mv, a0: await paid(a) } };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vw) => { const c = await br.newContext({ viewport: vw, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); return p };
const payTab = async (p, id) => { await p.evaluate(id => openFile(id, 'x', 'pay'), id); await W(2500); await p.evaluate(() => { const b = document.querySelector('#pfSheet [data-pft="pay"]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click() }); await W(800) };
try {
  const X = [await pair('عریض', 'voidpartjoint1'), await pair('باریک', 'voidpartjoint2')];
  ok(X.every(x => x.mv > 0), 'the re-split moved a part from the second file to the first', X.map(x => x.mv));
  for (const [i, vw] of [{ width: 1280, height: 900 }, { width: 390, height: 844 }].entries()) { const w = vw.width, x = X[i], p = await login('staff', vw);
    await payTab(p, x.b);
    await p.evaluate(id => document.querySelector(`#pfSheet [data-pyst="del"][data-pid="${id}"]`).click(), 'jt-' + x.jid + '-1b'); await W(500); await p.fill('#uxAskSh [data-ak="0"]', 'اشتباه ثبت شد'); await p.click('#uxAskOk'); await W(1500);
    const t = await p.evaluate(() => { const el = document.getElementById('toast'), r = el.getBoundingClientRect(); return { hidden: el.hidden, err: el.classList.contains('err'), t: toEnglishDigits(el.textContent).replace(/[,٬]/g, ''), out: r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1 || el.scrollWidth > el.clientWidth + 1 } });
    ok(!t.hidden && !t.err && /باطل شد/.test(t.t) && /تقسیم دوباره/.test(t.t) && t.t.includes(String(x.mv) + ' تومان'), w + ' the message after the void names the part that went back', t);
    ok(!t.out, w + ' the message fits the screen', t);
    await W(2500); const T = h.sql(`select st from pays where kind='tr' and grp like 'js-${x.jid}-%'`);
    ok(await paid(x.b) === 0 && await paid(x.a) === x.a0 - x.mv && T.length === 2 && T.every(r => r.st === 'del'), w + ' the second file is at zero, the first file without the part', { b: await paid(x.b), a: await paid(x.a), T });
    const tab = await p.evaluate(() => ({ voids: document.querySelectorAll('#pfSheet [data-pyst="del"]').length, got: [...document.querySelectorAll('#pfSheet .paysum .kpi')].filter(k => /دریافت‌شده/.test(k.textContent)).map(k => toEnglishDigits(k.querySelector('b').textContent).replace(/[^\d-]/g, '')), rows: [...document.querySelectorAll('#pfSheet .prow')].filter(r => r.offsetParent).map(r => r.textContent.replace(/\s+/g, ' ').slice(0, 90)) }));
    ok(tab.voids === 0 && tab.got.length === 1 && tab.got[0] === '0', w + ' the payments tab of the second file: received 0, nothing left to void', tab);
    await p.context().close(); }
  ok(PE.length === 0, 'no page error', PE);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
await br.close(); h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
