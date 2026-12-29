// settlement-surgery-part.ui.test.mjs (page + server): until the impression «تعیین تکلیف مالی» and «پرداخت مشترک» count the surgery part only (owner, 2026-12-27):
//  the summary, the cash choice (its text, its confirmation), the plain account under the cheques while typing, «علی‌الحساب پارت پروتز», the receipts opened from the sheet, a card of a patient with the surgeon.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A; const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [], M = 1e6, DLG = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 1500))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const c = await br.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => { DLG.push(d.message()); d.dismiss().catch(() => { }) });
await p.goto(h.url); await p.click('[data-lrole="staff"]'); await p.fill('#lg_pw', A.PW.staff); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
/* a plan of 275,000,000 surgery and 138,000,000 prosthesis: the implants with their own prices */
const S = 275 * M, P = 138 * M, plan = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.parts = { S, P }; Object.assign(d.pay, { opt: '1', cs: '50', cp: '50', n1: '3', n3: '2', disc: '', cash: '', exact: 1 }); if (d.s.ext) d.s.ext.sel = []; d.s.imp.bp[d.brand] = '137,000,000' /* + the uncovering of 500,000 each */; d.s.crw.price = '69,000,000'; d.fx6b = 1; h.sql(`update plans set total=${S + P}, data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); return id };
const day = n => new Date(Date.parse(h.today()) + n * 864e5).toISOString().slice(0, 10);
const pay = (id, amount, part = 's', x = {}) => h.must('staff', 'payAdd', { id, pid: uuid(), pay: { kind: 'cash', part, amount, by: 'منشی', note: '', ...x }, sendId: uuid() });
const get = id => h.must('staff', 'get', { id }), pays = id => h.sql(`select part, kind, amount, st, note from pays where plan='${id}' and st<>'del' order by amount`);
const open = async id => { await p.evaluate(async id => { try { delete fetchedPlansById[id] } catch (e) { } const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data || {})) }, id); await W(2500) };
const text = q => p.evaluate(q => { const e = document.querySelector(q); return e && !e.hidden ? e.innerText.replace(/\s+/g, ' ') : '' }, q);
const fa = n => n.toLocaleString('fa-IR'), has = (t, ...n) => n.every(x => t.includes(typeof x === 'number' ? fa(x) : x));
const type = (q, v) => p.evaluate(([q, v]) => { const e = document.querySelector(q); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })) }, [q, String(v)]);
/* no text or number cut and nothing wider than the screen, at both widths */
const fits = async (name, q) => { for (const w of [390, 1366]) { await p.setViewportSize({ width: w, height: 900 }); await W(250); const r = await p.evaluate(q => { const R = document.querySelector(q), L = []; R.querySelectorAll('*').forEach(e => { if (!e.offsetWidth || e.closest('.tblw') && e.tagName !== 'DIV') return; const b = e.getBoundingClientRect(); if (b.left < -1 || b.right > innerWidth + 1 || (e.scrollWidth > e.clientWidth + 3 && e.clientWidth && getComputedStyle(e).display !== 'inline' && !['SELECT', 'INPUT'].includes(e.tagName))) L.push(e.tagName + '#' + e.id + '.' + e.className + ' ' + e.scrollWidth + '>' + e.clientWidth) }); return L.slice(0, 6) }, q); ok(!r.length, `${name} at ${w}px: nothing cut`, r); if (process.env.OUT) { const el = await p.$(q); if (el) { await el.screenshot({ path: `${process.env.OUT}/${name}-${w}.png` }).catch(() => { }); if (await p.evaluate(q => { const e = document.querySelector(q + ' #m12Sum'); if (e && e.offsetWidth) { e.scrollIntoView({ block: 'center' }); return 1 } }, q.split(' ')[0])) await p.screenshot({ path: `${process.env.OUT}/${name}-end-${w}.png` }) } } } };
const step = async (name, f) => { try { await f() } catch (e) { bad++; console.log('ERR ' + name, String(e && e.stack || e).slice(0, 800)) } };
let a;
await step('account', async () => {
  a = await plan('بیمار نمونه الف'); await pay(a, 5 * M); await open(a);
  let t = await text('#rcmTop'); ok(has(t, S, 5 * M, 270 * M) && !has(t, S + P) && !has(t, P) && !/پروتز/.test(t), 'the summary: cost, received and left of the surgery part only', t);
  ok(!await p.$('#p4Mode'), 'reception has no «دریافت کامل / فقط بیعانه»');
  ok(await p.evaluate(() => $('pl11Pt').hidden && parseNumber($('pc_cash').value) + listSheetCheques().reduce((a, x) => a + x.amount, 0) === 270e6 && listSheetCheques().every(x => x.part === 's')), 'cash and cheques of the surgery part only', await p.evaluate(() => [$('pc_cash').value, listSheetCheques().map(x => [x.part, x.amount])]));
  await type('#pc_cash', 78 * M); await p.evaluate(() => { document.querySelectorAll('#pcList [data-m12a]').forEach((e, i) => { e.value = i ? '52200000' : '52000000'; e.dispatchEvent(new Event('input', { bubbles: true })) }) });
  const q = await p.evaluate(() => getChequeEditorState().L.map(x => x.amount)); t = await text('#m12Sum');
  const left = 275e6 - 5e6 - 78e6 - q.reduce((a, b) => a + b, 0); ok(q.length === 3 && left === 35.6e6 && has(t, S, 5 * M, 78 * M, 156400000, 35600000) && !/مبلغ چکی/.test(t) && !/پروتز/.test(t), 'the plain account under the cheques follows the typing: 275 - 5 - 78 - 156.4 = 35.6', { q, t });
  await fits('sheet', '#pcSheet .sheet, #pcSheet > *');
  await type('#pc_cash', 120 * M); t = await text('#m12Sum'); ok(has(t, 6400000) && /بیشتر از هزینه‌ی پارت جراحی/.test(t) && /علی‌الحساب پارت پروتز/.test(t), 'too much is said as clearly', t);
});
await step('advance', async () => {
  await type('#pc_cash', 78 * M); let t = await text('#pcPros'); ok(/علی‌الحساب پارت پروتز/.test(t) && !has(t, P), 'the prosthesis is one closed option', t);
  await p.click('#pcProsOn'); await W(400); t = await text('#pcPros'); ok(has(t, P), 'it shows the prosthesis amount', t);
  await type('#pc_pros', 200 * M); await p.evaluate(() => { document.querySelector('#pcPos [data-pcpos="cash"]').click(); $('pcSave').click() }); /* the cheques have no number yet: refused first by either */ await W(500); t = await text('#pcMsg'); ok(await p.evaluate(() => /بیشتر از مانده‌ی پارت پروتز/.test(prosthesisAdvanceError())) && t && pays(a).length === 1, 'more than the prosthesis part is refused, nothing recorded', t);
  await type('#pc_pros', 20 * M); t = await text('#m12Sum'); { const o = await text('#pcPros'); ok(has(t, 35600000) && !has(t, 118 * M) && has(o, P, 20 * M, 118 * M) && await p.evaluate(() => document.querySelectorAll('#pcSheet [data-account="p"]').length) === 1, 'two accounts, each its own and once; that of the prosthesis part follows the typing in its own box', { t, o }) } await fits('advance', '#pcSheet .sheet, #pcSheet > *');
  await p.evaluate(() => { getChequeEditorState().L = []; $('pcSave').click() }); await W(3500);
  const L = pays(a), b = (await get(a)).bal; ok(L.length === 3 && L.some(x => x.part === 'p' && x.amount === 20 * M && /علی‌الحساب پارت پروتز/.test(x.note)) && L.some(x => x.part === 's' && x.amount === 78 * M), 'recorded apart: 78 surgery, 20 prosthesis', L);
  ok(b.split.sGot === 83 * M && b.split.sRest === 192 * M && b.split.pGot === 20 * M && b.split.pRest === 118 * M, 'the server keeps the two parts apart', b.split);
  await open(a); t = await text('#rcmTop'); ok(has(t, 83 * M, 192 * M) && !has(t, 103 * M), 'prosthesis money is not shown as surgery money', t);
});
await step('receipts', async () => {
  await p.click('#rcmReceipts'); await W(1500); let t = await text('#srcSheet'); ok(has(t, 78 * M) && !has(t, 20 * M), 'the receipts start with the surgery part', t); await p.click('#srcSheet [data-prosmoney]'); await W(300); t = await text('#srcSheet'); ok(has(t, 78 * M, 20 * M) && await p.evaluate(() => { const r = $('srcSheet').querySelector('button').getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && !!e.closest('#srcSheet') }), 'the receipts open over the sheet, with their correction', t);
  await fits('receipts', '#srcSheet > *'); await p.evaluate(() => { $('srcSheet').hidden = true });
});
await step('cash choice', async () => {
  const b = await plan('بیمار نمونه ب'); await pay(b, 5 * M); await open(b); await p.evaluate(() => document.querySelector('#m50Pm [data-m50pm="cash"]').click()); await W(1200);
  const t = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')), m = (DLG.join(' ') + ' ' + t).replace(/\s+/g, ' ');
  ok(has(m, 13750000, 256250000), 'the cash choice: 275 less 5% less the deposit = 256,250,000', m.slice(-900));
  const ask = await text('#uxAskSh'); ok(ask && !/پروتز/.test(DLG.join(' ') + ask), 'and the prosthesis is not mentioned', { DLG, ask }); await p.click('#uxAskNo'); await W(300);
});
await step('joint', async () => {
  const d = await plan('بیمار نمونه ج'), e = await plan('بیمار نمونه د'); await pay(d, 5 * M); await pay(e, 10 * M, 'p'); await open(d);
  await p.click('#rcmJoin'); await W(800); await p.evaluate(async id => { jointPayment.b = { id, name: 'بیمار نمونه د' }; await loadJointPaymentBalances() }, e); await W(1500);
  const sh = 'rcmJSheet'; let t = await text('#' + sh); ok(has(t, S, 5 * M, 270 * M, 2 * S, 545 * M) && !has(t, S + P) && !has(t, 10 * M), 'joint: the surgery part of each file and their sums', t);
  await p.click('#rjProsOn'); await W(400); t = await text('#rjPros'); ok(has(t, P, 10 * M, 128 * M), 'joint: the prosthesis amounts in their own option', t); await fits('joint', '#' + sh + ' > *');
  const q = await h.call('staff', 'rcmJoint', { op: 'pay', ids: [d, e], jid: 'j' + uuid().replace(/-/g, '').slice(0, 12), rows: [], pros: [{ f: 1, amount: 28 * M, kind: 'cash' }], by: 'منشی' }); ok(q.ok && pays(e).some(x => x.part === 'p' && x.amount === 28 * M) && (await get(e)).bal.split.pRest === 100 * M && (await get(e)).bal.split.sRest === S, 'joint: prosthesis money alone, for the second file', q);
  const z = await h.call('staff', 'rcmJoint', { op: 'pay', ids: [d, e], jid: 'j' + uuid().replace(/-/g, '').slice(0, 12), rows: [], pros: [{ f: 1, amount: 101 * M, kind: 'cash' }], by: 'منشی' }); ok(!z.ok && /بیشتر از مانده‌ی پارت پروتز/.test(z.error), 'more than its part is refused', z);
  /* a joint cheque corrected from the settlement sheet of one file: the whole cheque, both files */
  const due = day(30), k = await h.call('staff', 'rcmJoint', { op: 'pay', ids: [d, e], jid: 'j' + uuid().replace(/-/g, '').slice(0, 12), rows: [{ kind: 'chq', amount: 300 * M, due, no: '880011', bank: 'ملت', ctype: 'sayad', payee: 'گیرنده نمونه', sh: [270 * M, 30 * M] }], by: 'منشی' }); ok(k.ok, 'a joint cheque of 300: 270 and 30', k);
  await p.click('#rjClose'); await open(d); ok(has(await text('#rcmTop'), S), 'the sheet of the first file'); await p.click('#rcmReceipts'); await W(1500);
  await p.click('#srcEdit'); await p.waitForSelector('#srcSave'); const B = await p.evaluate(() => { const b = [...document.querySelectorAll('#srcSheet .srced')].find(x => /سهم پرداخت مشترک/.test(x.textContent)), I = q => '#' + b.querySelector(q).id; return b ? { t: b.textContent, amount: I('[id^="pcx_amount"]'), v: b.querySelector('[id^="pcx_amount"]').value, a: I('[data-pcxshare="0"]'), b: I('[data-pcxshare="1"]'), no: I('[id^="pcx_no"]') } : null });
  ok(B && Number(B.v.replace(/\D/g, '')) === 300 * M, '«اصلاح» of the receipts from the settlement sheet: the joint cheque as one payment of both files', B); await fits('joint-correction', '#srcSheet > *');
  await type(B.b, 20 * M); await type(B.amount, 290 * M); await type(B.a, 270 * M); await type(B.no, '880022'); await type('#srcReason', 'مبلغ چک اشتباه بود'); await p.click('#srcSave'); await W(3500);
  const kd = pays(d).find(x => x.kind === 'chq'), ke = pays(e).find(x => x.kind === 'chq'), sp = (await get(e)).bal.split; ok(kd && ke && kd.amount === 270 * M && ke.amount === 20 * M && sp.sRest === 255 * M && h.sql(`select count(*) n from pays where no='880022' and st<>'del'`)[0].n === 2, 'both files corrected at once: 270 and 20', { kd, ke, sp, m: await text('#srcSheet') });
  await p.evaluate(() => { if ($('srcSheet')) $('srcSheet').hidden = true });
});
await step('with the surgeon', async () => {
  await h.appt(a, 'بیمار نمونه الف', 'surg', h.today(), (h.tasks(a).find(x => x.kind === 'book') || {}).id || '');
  const r = await h.call('staff', 'toSurgery', { id: a, note: 'x', why: 'x', reason: 'x' }), t = r.ok ? '' : r.error; if (!r.ok) h.sql(`update plans set queue='surgery' where id='${a}'`);
  h.sql(`update appts set st='done' where plan='${a}' and kind='surg'`);
  const x = await p.evaluate(async id => { const q = await api('queue', { ver: '', qh: '' }), v = q.appts.find(y => y.plan === id && y.kind === 'surg'); return { v, html: v ? apptCard(v) : '' } }, a);
  ok(/data-p4rest/.test(x.html), 'the card of a patient with the surgeon keeps «تعیین تکلیف مالی»', { t, html: x.html.slice(-900) });
  await open(a); const s = await text('#rcmTop'); ok(has(s, 83 * M, 192 * M) && await p.evaluate(() => { const b = $('rcmReceipts'); return !!b && b.offsetWidth > 0 }), 'its sheet: what is left of the surgery part, with the correction of what was received', s);
});
ok(!PE.length, 'no page errors', PE);
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
