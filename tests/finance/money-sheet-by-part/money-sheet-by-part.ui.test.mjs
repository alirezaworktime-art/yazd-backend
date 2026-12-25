// money-sheet-by-part.ui.test.mjs (page + server): «تعیین تکلیف مالی» counts the money received for each part on that part: its cash first, then its own cheques from the
//  last one back. A surgery part paid in full in cash offers no surgery cheque and leaves the cash and cheques of the prosthesis part as the terms say;
//  only what is more than the whole part counts for the other part. In every view the sum asked for is the balance of the part(s).
// Run: WORKER=<bundle> node money-sheet-by-part.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A; const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [], M = 1e6;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss().catch(() => { }));
  await p.goto(h.url); await p.click('[data-lrole="staff"]'); await p.fill('#lg_pw', A.PW.staff); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  /* plan of 30,000,000 surgery (half in cash, 2 cheques) + 21,000,000 prosthesis (half in cash, 4 cheques) */
  const plan = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
    Object.assign(d.pay, { opt: '1', cs: '50', n1: '2', cp: '50', n3: '4', cash: '', rcv: '' }); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); return id };
  const pay = (id, amount, part) => h.must('staff', 'payAdd', { id, pid: uuid(), pay: { kind: 'cash', part, amount, by: 'منشی', note: '' }, sendId: uuid() });
  const terms = id => p.evaluate(async id => { const j = await api('get', { id }), c = calcCashAndCheques(fromDoc(id, j.data || {})), q = k => c.chq.filter(x => x.part === k).map(x => x.amount); return { s: { cash: c.cashS, chq: q('s') }, p: { cash: c.cashP, chq: q('p') } } }, id);
  const open = async id => { await p.evaluate(async id => { try { delete fetchedPlansById[id] } catch (e) { } const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data || {})) }, id); await W(2200) };
  const see = k => p.evaluate(k => { selectPaymentPart(k); return { cash: paymentSheet.rcash, box: parseNumber($('pc_cash').value), chq: listSheetCheques().map(x => x.amount) } }, k);
  const views = async id => { await open(id); return { s: await see('s'), p: await see('p'), b: await see('b') } };
  const is = (v, cash, chq) => v.cash === cash && v.box === cash && JSON.stringify(v.chq) === JSON.stringify(chq), sum = v => v.cash + v.chq.reduce((a, x) => a + x, 0);

  const a = await plan('بیمار اول'), t = await terms(a); ok(t.s.cash === 15 * M && t.s.chq.length === 2 && t.p.chq.length === 4 && t.p.cash > 0 && t.p.cash + t.p.chq.reduce((x, y) => x + y, 0) === 21 * M, 'the terms: cash and cheques of both parts', t);
  let v = await views(a); ok(is(v.s, t.s.cash, t.s.chq) && is(v.p, t.p.cash, t.p.chq) && sum(v.b) === 51 * M, 'nothing paid: as the terms', v);
  await pay(a, 15 * M, 's'); v = await views(a); ok(is(v.s, 0, t.s.chq) && is(v.p, t.p.cash, t.p.chq) && is(v.b, t.p.cash, t.s.chq.concat(t.p.chq)), 'the cash of the surgery part paid: its cheques and the whole prosthesis part are left', v);
  await pay(a, 15 * M, 's'); v = await views(a);
  ok(is(v.s, 0, []), 'the surgery part paid in full in cash: no cash and no cheque of it is asked for', v.s);
  ok(is(v.p, t.p.cash, t.p.chq), 'the prosthesis part is as the terms say', { v: v.p, t: t.p });
  ok(is(v.b, t.p.cash, t.p.chq), 'both parts: only the prosthesis part', v.b);
  /* part of the cheques in cash; more than the whole part */
  const b = await plan('بیمار دوم'), last = t.s.chq[1]; await pay(b, 15 * M + last + M, 's'); v = await views(b); ok(is(v.s, 0, [t.s.chq[0] - M]) && is(v.p, t.p.cash, t.p.chq), 'more than the cash of the part: off its own cheques, the last one first', v);
  await pay(b, 15 * M, 's'); const more = last + M; v = await views(b); ok(is(v.s, 0, []) && is(v.p, t.p.cash - more, t.p.chq) && is(v.b, t.p.cash - more, t.p.chq), 'more than the whole surgery part: the rest counts for the cash of the prosthesis part', { v, more });
  const bal = (await h.must('staff', 'get', { id: b })).bal; ok(sum(v.b) === bal.rest, 'the sum asked for is the balance', { v: v.b, bal });
  /* the prosthesis part paid first */
  const e = await plan('بیمار سوم'); await pay(e, 21 * M, 'p'); v = await views(e); ok(is(v.p, 0, []) && is(v.s, t.s.cash, t.s.chq), 'the prosthesis part paid in full: the surgery part is as the terms say', v);
  ok(!PE.length, 'no page error', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close().catch(() => { }); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
