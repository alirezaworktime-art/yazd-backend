// referral-after-any-payment.ui.test.mjs (page, 390 and 1366): a patient who has paid anything goes to the surgery cartable without a question; one who has paid nothing gets the sheet
// that asks why; after the surgery the discharge asks why the debt stays. SHOTS=<folder> keeps the pictures.
// Run: node scripts/run-test.mjs tests/plans/referral-after-any-payment/referral-after-any-payment.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
let bad = 0; const PE = [], W = ms => new Promise(r => setTimeout(r, ms)), ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const h = await A.start(), OLD = REC.queueAdd[0].req.id;
const plan = async (name, amount) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); if (amount) await h.must('staff', 'payAdd', { id, pay: { kind: 'cash', part: 's', amount, by: 'م' }, sendId: uuid() }); return id; };
const sent = id => h.sql(`select queue from plans where id='${id}'`)[0].queue === 'surgery';
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, width) => { const c = await br.newContext({ viewport: { width, height: 800 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p; };
const send = (p, action, body) => p.evaluate(([a, b]) => { window._r = null; api(a, b).then(r => { window._r = { ok: 1, r }; }, e => { window._r = { e: e.message }; }); }, [action, body]);
const sheets = p => p.evaluate(() => ['q9Sh', 'fx3AckSheet'].filter(i => { const s = document.getElementById(i); return s && !s.hidden; }));
const fits = (p, id) => p.evaluate(id => { const n = document.querySelector('#' + id + ' .in'); return n.scrollWidth <= n.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1; }, id);
const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
try {
  for (const w of [390, 1366]) {
    const n0 = 'بیمار بی‌پرداخت ' + w, a = await plan(n0), b = await plan('بیمار پیش‌پرداخت ' + w, 1000000), c = await plan('بیمار مشاور ' + w), d = await plan('بیمار مشاور دو ' + w, 1000000), p = await login('staff', w);
    await p.evaluate(id => { const t = document.createElement('button'); t.dataset.tosurg = id; document.body.appendChild(t); t.click(); t.remove(); }, b); await W(2000); let L = await sheets(p); ok(sent(b) && !L.length, w + ' reception, something paid: referred without a sheet', L);
    await send(p, 'toSurgery', { id: a }); await W(2000); L = await sheets(p); const t = await p.evaluate(() => (document.getElementById('q9Sh') || {}).innerText || '');
    ok(!sent(a) && L.join() === 'q9Sh' && /بدون هیچ پرداخت/.test(t) && /هنوز هیچ پولی ثبت نشده/.test(t) && !/بدون تعیین تکلیف مالی/.test(t), w + ' reception, nothing paid: the sheet says so and asks why', { L, t }); ok(await fits(p, 'q9Sh'), w + ' the sheet fits'); await shot(p, 'referral-nothing-paid-' + w);
    await p.click('#q9Go'); await W(200); ok(!sent(a) && /توضیح/.test(await p.innerText('#q9Msg')), w + ' the reason is required'); await p.fill('#q9Note', 'با تأیید مدیر آزمون'); await p.click('#q9Go'); await W(2000); ok(sent(a) && !(await sheets(p)).length, w + ' with the reason he is referred');
    // the discharge after the surgery asks for the debt
    { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(b)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q); }
    h.sql(`update plans set data=json_set(data,'$.h.file','88${w}') where id='${b}'`); h.sql(`insert into rxlog (id,plan,at,by) values ('rx-${uuid().slice(0, 6)}','${b}','${new Date().toISOString()}','x')`);
    await send(p, 'discharge', { id: b, care: true, note: '', by: 'م' }); await W(1500); const t2 = await p.evaluate(() => (document.getElementById('fx3AckSheet') || {}).innerText || ''); ok((await sheets(p)).join() === 'fx3AckSheet' && /ترخیص/.test(t2) && /تومان/.test(t2), w + ' discharge with a debt: the sheet asks why', t2); await shot(p, 'discharge-debt-' + w);
    await p.fill('#fx3AckR', 'هفته‌ی بعد می‌پردازد'); await p.click('#fx3AckGo'); await W(1500); ok(await p.evaluate(() => !!(window._r && window._r.ok)), w + ' discharged with the reason', await p.evaluate(() => window._r)); await p.context().close();
    // consultant
    const m = await login('consultant', w); await send(m, 'toSurgery', { id: d }); await W(1800); ok(sent(d) && !(await sheets(m)).length, w + ' consultant, something paid: referred without a sheet', await sheets(m));
    await m.evaluate(id => openFile(id, 'x', 'pay'), d); await W(2000); ok(!await m.$('[data-pl10allow]'), w + ' something paid: no permission button, none is needed'); await m.evaluate(id => openFile(id, 'x', 'pay'), c); await W(2000); ok(/بدون هیچ پرداخت/.test(await m.innerText('[data-pl10allow]').catch(() => '')), w + ' nothing paid: the consultant can still give the permission');
    await m.evaluate(() => { document.getElementById('pfSheet').hidden = true; }); await send(m, 'toSurgery', { id: c }); await W(1800); const t3 = await m.evaluate(() => (document.getElementById('fx3AckSheet') || {}).innerText || ''); ok(!sent(c) && /هیچ پولی نداده/.test(t3) && await fits(m, 'fx3AckSheet'), w + ' consultant, nothing paid: asked why', t3); await shot(m, 'referral-consultant-' + w); await m.context().close();
  }
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 1200)); bad++; }
ok(!PE.length, 'no page errors', PE); await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
