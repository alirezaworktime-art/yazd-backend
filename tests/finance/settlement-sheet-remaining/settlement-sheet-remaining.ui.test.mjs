// settlement-sheet-remaining.ui.test.mjs (page + server): what «تعیین تکلیف مالی» still asks for, against the server's balance.
//  A) a bounced cheque is not money received: it is asked for again until it is replaced (cash or a new cheque); a bounced joint part is not cash received;
//  B) a refund paid to the patient is no longer money received; a payment typed after a full refund is stored;
//  C) a refund of a cost taken off the account (surgery cheaper than the plan, healing given back) is not asked for again;
//  D) a bounced cheque with the rest of the sheet: each part gets its own money, the cheque is replaced on its own part, the cash discount after surgery, never more than the balance.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A; const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [], M = 1e6;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss().catch(() => { }));
await p.goto(h.url); await p.click('[data-lrole="staff"]'); await p.fill('#lg_pw', A.PW.staff); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
const part = async (name, f) => { if (process.env.ONLY && !process.env.ONLY.includes(name[0])) return; try { await f() } catch (e) { bad++; console.log('ERR ' + name, String(e && e.stack || e).slice(0, 700)) } };
const plan = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await h.appt(id, name, 'impr', h.today()); return id }; /* the impression day: before it the sheet has the surgery part only (settlement-surgery-part) */
const day = n => new Date(Date.parse(h.today()) + n * 864e5).toISOString().slice(0, 10); let no = 9100;
const pay = (id, amount, part = 's', pid = uuid()) => h.must('staff', 'payAdd', { id, pid, pay: { kind: 'cash', part, amount, by: 'منشی', note: '' }, sendId: uuid() });
const chq = async (id, amount, part = 's') => { const pid = uuid(); await h.must('staff', 'payAdd', { id, pid, pay: { kind: 'chq', part, amount, due: day(30), no: String(no++), bank: 'ملی', ctype: 'sayad', payee: 'مریم بیرجندی', by: 'منشی', note: 'از شرایط پرداخت طرح' } }); return pid };
const bounce = pid => h.must('accountant', 'paySet', { pid, st: 'bounce' });
const refund = async (id, amount) => { await h.must('consultant', 'fx4Refund', { id, amount: String(amount), note: 'پرداخت اضافه', by: 'م', sendId: uuid() }); const r = h.sql(`select id from refunds where plan='${id}' and st='open'`)[0]; await h.must('accountant', 'refundPay', { rid: r.id, method: 'cash' }) };
const bal = async id => (await h.must('staff', 'get', { id })).bal;
const open = async id => { await p.evaluate(async id => { try { delete fetchedPlansById[id] } catch (e) { } const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data || {})) }, id); await W(2200) };
/* the sheet on one part: cash asked, cheques offered, its notes */
const see = k => p.evaluate(k => { selectPaymentPart(k); const q = listSheetCheques().reduce((a, x) => a + x.amount, 0); return { cash: paymentSheet.rcash, box: parseNumber($('pc_cash').value), chq: q, all: paymentSheet.rcash + q, note: $('pl11Note').textContent, prev: ($('pcPrev') || {}).textContent || '' } }, k);
const ask = async (id, k) => { await open(id); return see(k) };

await part('A', async () => {
  const id = await plan('بیمار چک برگشتی'); await pay(id, 15 * M); const q1 = await chq(id, 15 * M);
  let s = await ask(id, 's'); ok(s.all === 0 && /چک‌های جراحی قبلاً ثبت شده/.test(s.note), 'cash and cheque registered: nothing left of the surgery part', s);
  await bounce(q1); s = await ask(id, 's'); const b = await bal(id);
  ok(b.bounce === 15 * M && b.rest === 36 * M && s.all === 15 * M && s.box === s.cash, 'the cheque bounced: 15,000,000 of the surgery part is asked for', { s, b });
  ok(!/جراحی قبلاً ثبت شده/.test(s.note) && /برگشتی/.test(s.prev) && !/۱ چک \(/.test(s.prev), 'the bounced cheque is not shown as registered, and is named', s);
  const a = await see('b'); ok(a.all === 36 * M, 'both parts: 36,000,000, as the server\'s balance', { a, b });
  if (process.env.OUT) { await see('s'); await p.screenshot({ path: process.env.OUT + '/bounced.png' }) }
  /* paid in cash from the sheet: stored on the surgery part, nothing is asked for again */
  await see('b'); await p.evaluate(() => { const i = $('pc_cash'); i.value = '15000000'; i.dispatchEvent(new Event('input', { bubbles: true })); paymentSheet.via = 'cash'; paymentSheet.chq = []; $('pcSave').click() }); await W(2500);
  const P = h.sql(`select part, amount from pays where plan='${id}' and kind='cash' and st='ok'`); ok(P.length === 2 && P.every(x => x.part === 's' && x.amount === 15 * M), 'replaced by cash in the sheet: booked on the surgery part', P);
  s = await ask(id, 's'); ok(s.all === 0, 'replaced by cash: nothing left', s);

  const i2 = await plan('بیمار سه چک'); await pay(i2, 15 * M); const Q = [await chq(i2, 5 * M), await chq(i2, 5 * M), await chq(i2, 5 * M)]; await bounce(Q[1]);
  s = await ask(i2, 's'); ok(s.all === 5 * M && /جراحی قبلاً ثبت شده/.test(s.note), 'one cheque of three bounced: 5,000,000 is asked for', s);
  await chq(i2, 5 * M); s = await ask(i2, 's'); ok(s.all === 0, 'replaced by a new cheque: nothing left', s);

  const i3 = await plan('بیمار سهم مشترک'); await pay(i3, 2 * M);
  const tr = st => h.sql(`insert or replace into pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,grp,fol) values ('js-t-${i3}-b','${i3}','x','tr','s',${5 * M},'','','','${st}','${new Date().toISOString()}','م','','','','js-t','')`);
  tr('wait'); s = await ask(i3, 's'); ok(s.cash === 2 * M, 'a joint part of a cheque in hand still counts: 2,000,000 of the 9,000,000 cash left', s);
  tr('bounce'); s = await ask(i3, 's'); ok(s.cash === 7 * M, 'a joint part of a bounced cheque is not cash received: 7,000,000 left', s) });

await part('B', async () => {
  const id = await plan('بیمار استرداد'); await pay(id, 60 * M); await refund(id, 9 * M);
  const D = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data), bp = D.s.imp.bp, up = v => String(Number(String(v).replace(/\D/g, '')) + 9.5 * M).replace(/\B(?=(\d{3})+$)/g, ',');
  Object.keys(bp).forEach(k => bp[k] = up(bp[k])); D.parts = { S: 49 * M, P: 21 * M }; h.sql(`update plans set total=${70 * M}, data='${JSON.stringify(D).replace(/'/g, "''")}' where id='${id}'`);
  const b = await bal(id), a = await ask(id, 'b'), pd = await p.evaluate(() => [paymentSheet.paidS, paymentSheet.paidP]);
  ok(b.paid === 51 * M && b.rest === 19 * M && a.all === 19 * M && pd.join() === [49 * M, 2 * M].join() && pd.join() === [b.split.sGot, b.split.pGot].join(), '60 paid, 9 refunded, the plan now 70: 19,000,000 is asked for; the 2,000,000 above the surgery part is of the prosthesis part, as in the balance', { a, b, pd });
  const i2 = await plan('بیمار برگشت بیعانه'); await pay(i2, 5 * M, 's', 'pc-' + i2.slice(0, 36) + '-cash-s'); h.sql(`insert into refunds (id,plan,name,amount,note,st,by,at,paidAt,paidBy,method,upd) values ('rf-${i2}','${i2}','x',${5 * M},'انصراف','paid','م','${day(0)}','${day(0)}','م','cash','')`);
  let s = await ask(i2, 's'); ok(s.cash === 9 * M, 'the deposit was given back: the whole cash is asked for', s);
  await p.evaluate(() => { paymentSheet.via = 'cash'; paymentSheet.chq = []; $('pcSave').click() }); await W(2500); const P = h.sql(`select amount from pays where plan='${i2}' and st='ok' order by amount`);
  ok(P.map(x => x.amount).join() === [5 * M, 9 * M].join(), 'and the new payment is stored', P);
  const i3 = await plan('بیمار استرداد پروتز'); await pay(i3, 30 * M); await pay(i3, 30 * M, 'p'); await refund(i3, 9 * M); s = await ask(i3, 's'); const t = await see('p');
  ok(s.cash === 0 && t.cash === 0 && (await p.evaluate(() => [paymentSheet.paidS, paymentSheet.paidP].join())) === [30 * M, 21 * M].join(), 'the refund comes off the part paid too much', { s, t });
  const i4 = await plan('بیمار هفتاد درصد نقد'), D4 = JSON.parse(h.sql(`select data from plans where id='${i4}'`)[0].data); D4.pay.opt = '3'; h.sql(`update plans set data='${JSON.stringify(D4).replace(/'/g, "''")}' where id='${i4}'`);
  await pay(i4, 30 * M); await pay(i4, 30 * M, 'p'); await refund(i4, 9 * M); await open(i4); const o3 = await p.evaluate(() => [!!paymentSheet._o3, paymentSheet.paidS, paymentSheet.paidP].join());
  ok(o3 === ['true', 30 * M, 21 * M].join(), '«۷۰٪ نقد»: the same, against the whole price of each part', o3) });

await part('C', async () => {
  for (const [nm, sg] of [['بیمار جراحی ارزان‌تر', { diff: -9 * M }], ['بیمار عودت هیلینگ', { diff: 0, hlBack: 9 * M }]]) { const id = await plan(nm); await pay(id, 30 * M); await pay(id, 21 * M, 'p');
    h.sql(`update plans set surgN=1, queue='surgdone', surg='${JSON.stringify(Object.assign({ finished: 1, planned: 30 * M, actual: 30 * M + sg.diff, sessions: [{ n: 1, at: new Date().toISOString(), imp: {} }] }, sg))}' where id='${id}'`); await refund(id, 9 * M);
    const b = await bal(id), s = await ask(id, 's'), t = await see('p'); ok(b.rest === 0 && s.cash === 0 && t.cash === 0, nm + ': the account is settled, nothing is asked for', { b, s, t }) } });

await part('D', async () => {
  const surg = (id, sg) => h.sql(`update plans set surgN=1, queue='surgdone', surg='${JSON.stringify(Object.assign({ finished: 1, planned: 30 * M, actual: 30 * M, diff: 0, sessions: [{ n: 1, at: new Date().toISOString(), imp: {} }] }, sg))}' where id='${id}'`);
  /* both parts paid together: the surgery part gets what is left of it, the rest is the prosthesis part's */
  const id = await plan('بیمار هر دو پارت'); await pay(id, 15 * M); await bounce(await chq(id, 15 * M)); await ask(id, 'b'); await p.evaluate(() => { paymentSheet.via = 'cash'; paymentSheet.chq = []; $('pcSave').click() }); await W(2500);
  const P = h.sql(`select part, sum(amount) a from pays where plan='${id}' and kind='cash' and st='ok' group by part order by part`).map(x => x.part + x.a / M).join(); ok(P === 'p6,s30', 'both parts paid in cash: 30,000,000 on the surgery part and 6,000,000 on the prosthesis part', P);
  let s = await ask(id, 's'), t = await see('p'), b = await bal(id); ok(s.all === 0 && t.all === 15 * M && b.rest === 15 * M, 'then only the prosthesis cheque is left, as the balance', { s, t, b });
  /* a bounced prosthesis cheque replaced by a new cheque in the sheet */
  const i2 = await plan('بیمار چک پروتز'); await pay(i2, 30 * M); await pay(i2, 6 * M, 'p'); await bounce(await chq(i2, 15 * M, 'p')); t = await ask(i2, 'p'); ok(t.all === 15 * M, 'the prosthesis cheque bounced: 15,000,000 is asked for', t);
  await p.click('#pcList [data-m12add]'); await p.fill('#pcList [data-m12a]', '15000000'); await p.fill('#pcList [data-m12d]', await p.evaluate(d => formatJalaliDay(d), day(40))); await p.fill('#pcList .id1no', '778899'); await p.selectOption('#pcList [data-rcmct]', 'sayad'); await p.fill('#pc_cash', '0');
  await p.evaluate(() => { paymentSheet.payee = paymentSheet.payee || 'مریم بیرجندی'; $('pcSave').click() }); await W(2500); const Q = h.sql(`select part, amount from pays where plan='${i2}' and kind='chq' and st='wait'`); ok(Q.length === 1 && Q[0].part === 'p' && Q[0].amount === 15 * M, 'the new cheque is booked on the prosthesis part', { Q, m: await p.evaluate(() => ($('pcMsg') || {}).textContent) });
  t = await ask(i2, 'p'); ok(t.all === 0, 'and nothing is asked for again', t);
  /* «نقد جراحی با تخفیف» after the cheque bounced */
  const i3 = await plan('بیمار تخفیف بعد از برگشت'); await pay(i3, 15 * M); await bounce(await chq(i3, 15 * M)); surg(i3, {}); const r = await h.must('staff', 'm52SurgDisc', { id: i3, op: 'on' }); s = await ask(i3, 's'); ok(r.amt > 0 && s.all === 15 * M - r.amt, 'the cash discount is taken off what is asked for', { s, r });
  const i4 = await plan('بیمار دو چک برگشتی'); await pay(i4, 15 * M); const q1 = await chq(i4, 15 * M), q2 = await chq(i4, 21 * M, 'p'); surg(i4, { diff: -9 * M, actual: 21 * M }); await bounce(q1); await bounce(q2); b = await bal(i4); t = await ask(i4, 'b'); ok(b.rest === 27 * M && t.cash === 27 * M, 'both cheques bounced after a cheaper surgery: not more than the balance', { t, b });
  /* healing priced in the surgery cost and given back, then the plan rises: the refund is not money received */
  const i5 = await plan('بیمار هیلینگ و تغییر طرح'); await pay(i5, 39 * M); await pay(i5, 21 * M, 'p'); surg(i5, { diff: 9 * M, actual: 39 * M, hlBack: 9 * M }); await refund(i5, 9 * M); s = await ask(i5, 's'); t = await see('p'); ok(s.all + t.all === 0, 'healing of the surgery cost given back: settled', { s, t });
  const D = JSON.parse(h.sql(`select data from plans where id='${i5}'`)[0].data), bp = D.s.imp.bp; Object.keys(bp).forEach(k => bp[k] = String(Number(String(bp[k]).replace(/\D/g, '')) + 9.5 * M).replace(/\B(?=(\d{3})+$)/g, ',')); D.parts = { S: 49 * M, P: 21 * M }; h.sql(`update plans set total=${70 * M}, data='${JSON.stringify(D).replace(/'/g, "''")}' where id='${i5}'`);
  s = await ask(i5, 's'); t = await see('p'); b = await bal(i5); ok(b.rest === 19 * M && s.all + t.all === 19 * M, 'the plan is now 70: 19,000,000 is asked for', { s, t, b }) });

ok(!PE.length, 'no page errors', PE); await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
