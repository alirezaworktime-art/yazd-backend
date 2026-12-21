// anesthesia-instructions.ui.test.mjs (page + server): the plan PDF gets one extra page «اقدامات لازم جهت بیهوشی» when the plan has «بیهوشی عمومی» or «سدیشن»
// ticked (or the old anesthesia time), none without them or for a price quote; a placeholder Eitaa number is never printed; the manager's own text
// («متن بیهوشی» in settings, stored by the server) wins; the anesthesia consent form follows the same ticks. Screenshot of the page in OUT.
import { createRequire } from 'node:module'; import fs from 'node:fs';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss());
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3200); return p };
const data = A.REC.toConsult[0].req.record.data;
const check = p => p.evaluate(async d => { const o = {}; const mk = an => { const r = fromDoc('a1', JSON.parse(JSON.stringify(d))); const b = r.s.anes || {}; r.s.anes = Object.assign({}, b, { sel: b.sel || {}, isel: Object.assign({}, an.isel || {}), text: an.text || '', cnt: an.cnt || '' }); r.status = 'confirmed'; return r };
  const pages = async (r, meta) => (await buildPDF(r, meta || {})).previews;
  const none = mk({}), ga = mk({ isel: { 'ga:on': true } }), sd = mk({ isel: { 'sd:on': true } }), old = mk({ text: '۲ ساعت' }), oldc = mk({ cnt: '1' });
  o.print = [none, ga, sd, old, oldc].map(r => shouldPrintAnesthesiaInstructions(r, {})); o.quote = shouldPrintAnesthesiaInstructions(ga, { quote: 1 });
  const alt = mk({}); alt.sx = [{ anes: { sel: {}, isel: { 'sd:on': true } } }]; o.alt = shouldPrintAnesthesiaInstructions(alt, {});
  o.sed = [none, ga, sd, old].map(r => consentClauseKeys(r).includes('sed')); o.form = [ga, sd].map(r => consentFormKeys(r).includes('anes'));
  const P0 = await pages(none), P1 = await pages(ga), P2 = await pages(sd); o.n = [P0.length, P1.length, P2.length];
  { const f = shouldPrintAnesthesiaInstructions; shouldPrintAnesthesiaInstructions = () => false; const Q = await pages(ga); shouldPrintAnesthesiaInstructions = f;
    o.own = [P1.length, Q.length]; o.allShots = P1.slice(1) }
  o.text = anesthesiaInstructionText(); o.placeholder = o.text.includes('۰۹۱۲۰۰۰۰۰۰' + '۵') || o.text.includes('0912000000' + '5');
  o.blocks = anesthesiaInstructionBlocks().length; o.set = (document.getElementById('set_anes') || {}).value || '';
  return o }, data);
try {
  // ---- default text, consultant ----
  const p = await login('consultant'); const R = await check(p);
  ok(JSON.stringify(R.print) === '[false,true,true,true,true]' && R.quote === false && R.alt === true, 'printed for «بیهوشی عمومی», «سدیشن», the old anesthesia time and an alternative plan; not without them or for a quote', R.print);
  ok(R.n[1] === R.n[0] + 1 && R.n[2] === R.n[0] + 1, 'the PDF has exactly one more page with anesthesia or sedation', R.n);
  ok(R.own[0] === R.own[1] + 1, 'the extra page is the anesthesia instructions page itself', R.own);
  ok(JSON.stringify(R.sed) === '[false,true,true,true]' && R.form.every(Boolean), 'the anesthesia consent follows the ga / sd ticks too', { sed: R.sed, form: R.form });
  ok(/^موارد ذیل در پیام‌رسان ایتا/m.test(R.text) && /۱۰\) منتظر تماس ما/.test(R.text) && /مشاوره قلب و داخلی/.test(R.text) && R.blocks === 3, 'the default text is the clinic\'s paper note (10 items)', R.text.slice(0, 200));
  ok(!R.placeholder, 'the placeholder number is never printed', R.text.split('\n')[1]);
  ok(/۰۹[۰-۹]{9}|ارسال گردد:/.test(R.text.split('\n')[1]), 'the Eitaa line reads cleanly (real number, or no number while it is not set)', R.text.split('\n')[1]);
  if (process.env.OUT) R.allShots.forEach((u, i) => fs.writeFileSync(process.env.OUT + '/anes-pdf-' + i + '.jpg', Buffer.from(u.split(',')[1], 'base64')));
  // ---- the manager's own text wins (server keeps it) ----
  const m = await login('manager'); await m.evaluate(() => document.getElementById('tabSet').click()); await W(800);
  const setv = await m.evaluate(() => (document.getElementById('set_anes') || {}).value || '');
  ok(/اقدامات لازم جهت بیهوشی/.test(setv), 'settings show the default text in «متن بیهوشی»', setv.slice(0, 80));
  const own = 'دستور بیهوشی کلینیک:\nخط یک آزمایشی\nخط دو آزمایشی';
  const sv = await h.call('manager', 'settings', { settings: { anesText: own } }); ok(sv.ok !== false && sv.settings && sv.settings.anesText === own, 'the server stores «متن بیهوشی»', sv.settings && sv.settings.anesText);
  const sv2 = await h.call('manager', 'settings', { settings: { clinic: 'کلینیک آزمایشی' } }); ok(sv2.settings && sv2.settings.anesText === own, 'saving other settings keeps it', sv2.settings && sv2.settings.anesText);
  const p2 = await login('consultant'); const R2 = await check(p2);
  ok(R2.text === own && R2.own[0] === R2.own[1] + 1, 'the manager\'s text is printed instead of the default', R2.text);
  if (process.env.OUT) R2.allShots.forEach((u, i) => fs.writeFileSync(process.env.OUT + '/anes-pdf-own-' + i + '.jpg', Buffer.from(u.split(',')[1], 'base64')));
  const sv3 = await h.call('manager', 'settings', { settings: { anesText: '' } }); ok(sv3.settings && sv3.settings.anesText === '', 'an empty text goes back to the default');
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { console.log('ERR', e && e.stack || e); bad++ }
finally { try { await br.close() } catch (e) { } h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
