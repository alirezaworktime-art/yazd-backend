// money-forms-keep-data.ui.test.mjs (page + server): what the money forms of the page send and show.
//  A) the accountant's unchanged save of an automatic invoice (invoice list «ویرایش», Excel form, Excel form from the day's works) keeps the doctor (sp),
//     the clinic-income mark (ci) and the recorded share of a pontic line;
//  B) «تعیین تکلیف مالی» opened again: a cheque added after the first ones were registered is stored; pressing again after a lost answer is no second one;
//  C) «چک‌های این بیمار» (consultant): number, bank, kind and «در وجه» are asked and the cheques are stored;
//  D) a paper file with a new plan: what was paid for the paper course does not lower the cash asked for the new plan;
//  E) the instalment calculator starts from the opened patient's own remaining amount;
//  F) a percent with a decimal point stops the consultant's confirmation; a box that is hidden or was refilled by the page does not.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A; const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = []; const M = 1e6;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', acceptDownloads: true }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => { document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()); printHTML = () => { } }); return p };
const part = async (name, f) => { if (process.env.ONLY && !process.env.ONLY.includes(name[0])) return; try { await f() } catch (e) { bad++; console.log('ERR ' + name, String(e && e.stack || e).slice(0, 700)) } };
const plan = async (name, confirm = true) => { const id = await h.add(name); await h.plan(id, name); if (confirm) await h.confirm(id, name, 'book'); return id };
const chqs = id => h.sql(`select * from pays where plan='${id}' and kind='chq' and st<>'del' order by id`);
const PE1 = 'مریم بیرجندی', day = n => new Date(Date.parse(h.today()) + n * 864e5).toISOString().slice(0, 10);

await part('A', async () => {
  const pon = h.sql(`select id from fin_svc where name='پوینتیک'`)[0].id, alv = h.sql(`select id from fin_payee where name like '%علوی%'`)[0].id;
  h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${pon}','${alv}',400000)`);
  const surgery = async name => { const id = await plan(name), tot = Number(h.sql(`select total from plans where id='${id}'`)[0].total); await h.appt(id, name, 'surg', h.today(), h.tasks(id).find(t => t.kind === 'book').id);
    await h.must('consultant', 'payAdd', { id, pid: uuid(), pay: { kind: 'cash', part: 's', amount: tot, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
    const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(REC.queueAdd[0].req.id).join(id).split('رضا آزمایشی').join(name)); delete q.action; Object.assign(q, { sendId: uuid(), finish: true, planned: tot, actual: tot }); q.session.at = new Date().toISOString();
    q.session.s.pon = Object.assign({}, q.session.s.pon, { sel: ['UR4', 'UR5'] }); await h.must('surgery', 'surgSave', q); return id };
  const inv = id => h.sql(`select id, by, lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines).map(l => Object.assign({ iv: v.id, by: v.by }, l)));
  const P = id => inv(id).filter(l => l.svc === pon), sum = L => [L.reduce((a, l) => a + l.amt, 0), L.reduce((a, l) => a + l.fee, 0), L.reduce((a, l) => a + l.feeNet, 0)].join();
  const X = [await surgery('بیمار فرم یک'), await surgery('بیمار فرم دو'), await surgery('بیمار فرم سه')], p = await login('accountant');
  const shown = () => p.evaluate(s => FIN.inv.lines.filter(l => l.svc === s).reduce((a, l) => a + (l._fee || 0), 0), pon);
  for (const [i, tag] of [[0, 'invoice list'], [1, 'Excel form'], [2, 'Excel form from the works of the day']]) { const id = X[i], b = P(id), all = sum(inv(id));
    ok(b.length && b.every(l => l.sp === alv && l.ci) && b.reduce((a, l) => a + l.fee, 0) === 800000, tag + ': the automatic invoice has the pontics with the surgeon\'s share 800,000', b);
    if (i === 0) { await p.evaluate(() => { show('fin'); FIN.sec = 'inv'; return finRender() }); await W(1500); await p.evaluate(iv => document.querySelector(`[data-fied="${iv}"]`).click(), b[0].iv) }
    else { if (i === 2) h.sql(`update fin_inv set st='void' where plan='${id}'`); await p.evaluate(([id, d]) => xfOpenId(id, d), [id, h.today()]) }
    await W(1500); const f = await shown(); ok(f === 800000, tag + ': the form shows the share 800,000', f);
    await p.evaluate(() => document.getElementById('fiSave').click()); await W(2500);
    const a = P(id), msg = await p.evaluate(() => [...document.querySelectorAll('#fiSheet .msg')].map(x => x.textContent).join('|'));
    ok(a.length && a[0].by !== 'خودکار' && a.every(l => l.sp === alv && l.ci) && sum(a) === sum(b), tag + ': saved unchanged, the doctor, the mark and the share stay', { a, msg });
    ok(sum(inv(id)) === all, tag + ': amounts and shares of the whole invoice stay', [sum(inv(id)), all]) }
  await p.context().close() });

await part('B', async () => {
  const nm = 'بیمار چک اضافه', id = await plan(nm), cq = (i, a) => h.must('staff', 'payAdd', { id, pid: 'cq-' + id + '-s' + i, pay: { kind: 'chq', part: 's', amount: a, due: day(30 * (i + 1)), no: '8100' + i, bank: 'ملی', ctype: 'sayad', payee: PE1, by: 'منشی', note: 'از شرایط پرداخت طرح' } });
  for (let i = 0; i < 3; i++) await cq(i, 7 * M);
  const p = await login('staff'), open = async () => { await p.evaluate(async id => { try { delete PL10_GET[id] } catch (e) { } const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data || {})) }, id); await W(2500) };
  const add = async (no, a) => { await p.evaluate(() => { const i = $('pc_cash'); i.value = '0'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#pcList [data-m12add]').click() }); await W(300);
    await p.evaluate(([no, a, due]) => { const set = (s, v) => { const i = document.querySelector(s); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })) }; set('[data-m12a="0"]', String(a)); set('[data-m12d="0"]', jDay(due)); set('[data-pcno="0"]', no); document.querySelector('#pcSheet [data-pcct="sayad"]').click(); document.querySelector('#pcSheet [data-pcpe="مریم بیرجندی"]').click() }, [no, a, day(120)]); await W(300) };
  const save = async () => { await p.evaluate(() => document.getElementById('pcSave').click()); await W(700); const m = await p.evaluate(() => ($('pcMsg') || {}).textContent); await W(1500); return m };
  await open(); await add('81009', 5 * M);
  /* the first answer is lost after the server wrote it; the same press again */
  await p.evaluate(() => { const _a = api; let n = 0; window.__api = _a; api = async function (a) { const r = await _a.apply(this, arguments); if (a === 'payAdd' && !n++) throw new Error('قطع شد'); return r } });
  const m1 = await save(), n1 = chqs(id).filter(c => c.no === '81009').length; await p.evaluate(() => { api = window.__api });
  ok(n1 === 1, 'a cheque added later is stored', { m1, c: chqs(id) });
  const m2 = await save(), c = chqs(id); ok(c.length === 4 && c.filter(x => x.no === '81009' && x.amount === 5 * M && x.payee === PE1 && x.ctype === 'sayad').length === 1, 'pressed again after a lost answer: still one cheque, the first three untouched', { m2, c });
  await open(); await add('81010', 5 * M); const m3 = await save(); ok(chqs(id).length === 5, 'opened once more: another new cheque is stored too', { m3, c: chqs(id) });
  await p.context().close() });

await part('C', async () => {
  const nm = 'بیمار چک مشاور', id = await plan(nm), p = await login('consultant'); await p.evaluate(([id, nm]) => openFile(id, nm, 'pay'), [id, nm]); await W(2500);
  await p.evaluate(() => openChqPlan()); await W(400); const n = await p.evaluate(() => cqRows().length), reg = async () => { await p.evaluate(() => $('cqReg').click()); await W(1500); return p.evaluate(() => $('cqMsg').textContent) };
  await p.fill('[data-cqf="s"]', '1405/12/01'); let m = await reg(); ok(n > 0 && !chqs(id).length && /شماره/.test(m), 'without numbers: asked for, nothing stored', { n, m });
  const nos = await p.$$('#cqSheet [data-cqno]'); ok(nos.length === n, 'a number box for every new cheque', [nos.length, n]);
  for (let i = 0; i < nos.length; i++) await nos[i].fill('8200' + i);
  m = await reg(); ok(!chqs(id).length && /بانک/.test(m), 'without the bank: asked for', m); await p.selectOption('#cqBank', 'ملت').catch(() => { });
  m = await reg(); ok(!chqs(id).length && /نوع/.test(m), 'without the kind: asked for', m); await p.click('#cqSheet [data-cqct="sayad"]').catch(() => { });
  m = await reg(); ok(!chqs(id).length && /وجه/.test(m), 'without the payee: asked for', m); await p.click(`#cqSheet [data-cqpe="${PE1}"]`).catch(() => { });
   if (process.env.OUT) await p.screenshot({ path: process.env.OUT + '/cheques.png' });
  m = await reg(); const c = chqs(id); ok(c.length === n && c.every((x, i) => /^8200\d$/.test(x.no) && x.bank === 'ملت' && x.ctype === 'sayad' && x.payee === PE1) && new Set(c.map(x => x.no)).size === n, 'the cheques are stored with number, bank, kind and payee', { m, c });
  await W(1200); const again = await p.evaluate(() => cqRows().filter(x => !x.rec).length); ok(again === 0, 'the sheet then has no new cheque left', again);
  await p.context().close() });

await part('D', async () => {
  const AK = 'د. اکبر پور', nm = 'بیمار کاغذی طرح تازه', id = (await h.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, arc: { v6: 1, name: nm, phone: '09130000002', nid: '', age: '40', city: 'یزد', doc: AK, pfile: '', disc: {}, settled: false, rem: '', open: false,
    lines: [{ id: 'l' + uuid().slice(0, 10), k: 'imp', day: day(-200), doc: AK, teeth: ['UR5'], n: 1, price: 10 * M, imp: { UR5: { b: 'Root', d: '4', l: '10' } } }], pays: [{ id: 'p' + uuid().slice(0, 12), amount: 10 * M, day: day(-195), meth: 'cash', note: '' }] } })).id;
  await h.confirm(id, nm, 'book'); const p = await login('staff');
  const open = async () => { await p.evaluate(async id => { try { delete PL10_GET[id] } catch (e) { } const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data || {})) }, id); await W(2500); return p.evaluate(() => ({ cash: num($('pc_cash').value), rc: PC.rcash, chq: pcRows().reduce((a, x) => a + x.amount, 0), paidS: PC.paidS, part: PC.part, note: ($('pcPrev') || {}).textContent || '' })) };
  let s = await open(); ok(s.cash === 15 * M && s.rc === 15 * M && s.chq === 36 * M, 'paid only for the paper course: cash 15,000,000 + cheques 36,000,000 = the new plan', s);
  await p.evaluate(() => $('pcClose').click()); await h.must('consultant', 'payAdd', { id, pid: uuid(), pay: { kind: 'cash', part: 's', amount: 4 * M, by: 'م', note: '' }, sendId: uuid() });
  s = await open(); ok(s.cash === 11 * M && s.chq === 36 * M && s.paidS === 4 * M && !/۱۴/.test(s.note), '4,000,000 paid for the new plan: only that is taken off', s);
  await p.context().close() });

await part('E', async () => {
  const a = await plan('بیمار اقساط یک'), b = await plan('بیمار اقساط دو'); await h.must('consultant', 'payAdd', { id: b, pid: uuid(), pay: { kind: 'cash', part: 's', amount: 40 * M, by: 'م', note: '' }, sendId: uuid() });
  const p = await login('consultant'), open = async (id, n) => { await p.evaluate(([id, n]) => openFile(id, n, 'pay'), [id, n]); await W(2500); await p.click('[data-ux6pm="multi"]'); await W(300); return p.evaluate(() => ({ t: num(($('ic_total') || {}).value), pre: ($('ic_pre') || {}).value, bank: IC.bank, nos: Object.keys(IC.nos || {}).length, total: num(IC.total) })) };
  const s1 = await open(a, 'یک'); await p.evaluate(() => { const set = (id, v) => { const i = $(id); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })) }; set('ic_pre', '1000000'); set('ic_bank', 'ملی'); const n = document.querySelector('[data-icno="0"]'); n.value = '55'; n.dispatchEvent(new Event('input', { bubbles: true })) });
  const s2 = await open(b, 'دو'); ok(s1.t === 51 * M && s2.t === 11 * M && s2.total === 11 * M && !s2.pre && !s2.bank && !s2.nos, 'the second patient: 11,000,000 and empty fields', { s1, s2 });
  await p.context().close() });

await part('F', async () => {
  const nm = 'بیمار درصد اعشاری', id = await plan(nm, false), p = await login('consultant'); await p.evaluate(() => pollQ(true)); await W(2500); await p.evaluate(() => { show('queue'); renderQ() }); await W(400); await p.click(`[data-qopen="${id}"]`); await W(2200);
  const press = async () => { await p.click('#confirmBtn'); await W(500); return p.evaluate(() => { const o = !$('outSheet').hidden; if (o) $('outClose').click(); return o }) }, vis = () => p.evaluate(() => [...document.querySelectorAll('#payCard .fx7am')].filter(x => x.offsetParent).length);
  await p.click('[data-pl9pm="cash"]'); await W(300); await p.fill('#p_disc', '2.5'); ok(!(await press()), 'discount 2.5: «نتیجه‌ی مشاوره» does not open', '');
  ok(await p.evaluate(() => document.activeElement === $('p_disc') && $('p_disc').classList.contains('fx7bad')), 'the box is marked and focused');
  await p.fill('#p_disc', '۲/۵'); ok(!(await press()), 'discount ۲/۵: refused too'); await p.fill('#p_disc', '5'); ok(await press(), 'discount 5: goes on');
  await p.click('[data-pl9pm="inst"]'); await W(300); await p.fill('#p_cs', '33.5'); ok(!(await press()), 'cash percent 33.5: refused');
  await p.click('[data-pl9pm="cash"]'); await W(300); ok(await press(), 'switched to «نقد کامل»: the old mark of a hidden box does not stop it');
  await p.click('[data-pl9pm="inst"]'); await W(300); ok((await vis()) === 0 && await press(), 'back to instalments: the emptied box is not marked', await vis());
  await p.context().close() });

ok(!PE.length, 'no page errors', PE); await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
