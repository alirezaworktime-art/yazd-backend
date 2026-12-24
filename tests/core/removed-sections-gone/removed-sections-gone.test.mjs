// removed-sections-gone.test.mjs: «سایر کلینیک‌ها» and «تعامل لابراتوار و پزشک» are off the site (owner, 2026-11-30) and nothing else changed:
// no login, no action, no tile, no text of the two sections; the old rows stay in the database and in the backup / nightly copy;
// the tiles that took their icon from the removed code keep it.
// Run: node scripts/run-test.mjs tests/core/removed-sections-gone/removed-sections-gone.test.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
// a copy of the bundle with a test backup key and a test import key (the real ones are never read or printed)
const BK = 'rm1-backup-key', IK = 'rm1importkey';
{ let src = fs.readFileSync(process.env.WORKER, 'utf8');
  src = /const BACKUP_HASH='[0-9a-f]*';/.test(src) ? src.replace(/const BACKUP_HASH='[0-9a-f]*';/, `const BACKUP_HASH='${sha('ipk-bk|' + BK)}';`) : `const BACKUP_HASH='${sha('ipk-bk|' + BK)}';\n` + src;
  src = src.replace(/const IMPORT_KEY='[^']*';/, `const IMPORT_KEY='${IK}';`);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rm1-')), 'worker.mjs'); fs.writeFileSync(f, src); process.env.WORKER = f; }
const H = await import(new URL('../../harness/local-server/start.mjs', import.meta.url).href);
const h = await H.start(); let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 400))); if (!c) bad++ };
const W = ms => new Promise(r => setTimeout(r, ms));
const post = async body => (await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
let b;
try {
  // ---- 1) the old logins no longer open anything (an old database still holds their password rows)
  const OLDPW = { oclin: 'toclin1xx', lfdoc: 'lf|doctor|tlfdoc1', lflab: 'lf|lab|tlflab11', lfnazer: 'lf|nazer|tnazer11' };
  for (const [r, pw] of Object.entries(OLDPW)) h.sql(`INSERT OR REPLACE INTO kv (k, v, t) VALUES ('pw:${r}', '${sha('ipk|' + pw)}', 0)`);
  for (const [r, pw] of Object.entries(OLDPW)) { const j = await post({ action: 'ping', password: pw }); ok(j.ok === false && !j.role, `old login «${r}» is refused`, j) }
  let j = await post({ action: 'ping', password: H.PW.accountant }); ok(j.ok && j.role === 'accountant', 'accountant still logs in', j);
  j = await post({ action: 'ping', password: H.PW.manager }); ok(j.ok && j.role === 'manager', 'manager still logs in', j);

  // ---- 2) the actions are gone for every role
  for (const [role, action, body] of [['accountant', 'oc', { op: 'load' }], ['manager', 'oc', { op: 'load' }], ['manager', 'lf', { op: 'load' }], ['manager', 'lfPw', { who: 'lfdoc', pw: 'abcd1234' }], ['staff', 'oc', { op: 'pats' }], ['lab', 'lf', { op: 'load' }]]) {
    j = await h.call(role, action, body); ok(j && j.ok === false, `${role}: action «${action}» is refused`, j) }

  // ---- 3) the old rows stay: in the database, in the backup, and through the nightly copy (import)
  j = await post({ action: 'backup', key: 'wrong' }); ok(j.ok === false, 'backup with a wrong key is refused', j);
  j = await post({ action: 'backup', key: BK }); ok(j.ok && j.tables && Array.isArray(j.tables.oc_pay) && Array.isArray(j.tables.oc_plan) && Array.isArray(j.tables.lf_case), 'backup still carries the tables of the two sections', Object.keys(j.tables || {}));
  const T0 = Object.keys(j.tables).sort();
  for (const t of ['oc_clinic', 'oc_work', 'oc_pay', 'oc_pat', 'oc_ses', 'oc_pros', 'oc_plan', 'lf_case', 'lf_img']) ok(T0.includes(t), `backup has table ${t}`, T0);
  h.sql(`INSERT INTO oc_clinic (id, name, ord, active, svc, ob, obDay, upd, by) VALUES ('c1', 'کلینیک آزمایشی', 1, 1, '[]', 5000000, '2026-11-01', '2026-11-01T00:00:00.000Z', 't')`);
  h.sql(`INSERT INTO oc_work (id, clinic, day, patient, items, amount, note, at, by, upd, st) VALUES ('w1', 'c1', '2026-11-10', 'بیمار آزمایشی', '[]', 123456789, '', '2026-11-10T00:00:00.000Z', 't', '', 'ok')`);
  h.sql(`INSERT INTO oc_pay (id, clinic, day, kind, amount, due, no, bank, cst, note, at, by, upd, st) VALUES ('p1', 'c1', '2026-11-11', 'chq', 987654321, '2026-12-01', '4455', 'ملی', 'wait', '', '2026-11-11T00:00:00.000Z', 't', '', 'ok')`);
  h.sql(`INSERT INTO oc_plan (id, clinic, pat, s, note, at, by, upd, st) VALUES ('pl1', 'c1', 'x', '{}', 'یادداشت', '2026-11-11T00:00:00.000Z', 't', '', 'ok')`);
  h.sql(`INSERT INTO lf_case (id, no, st, at, upd, data) VALUES ('lf1', 1, 'lab', '2026-11-11T00:00:00.000Z', '2026-11-11T00:00:00.000Z', '{"patient":"بیمار آزمایشی"}')`);
  j = await post({ action: 'backup', key: BK });
  const one = (t, id) => (j.tables[t] || []).find(x => x.id === id);
  ok(one('oc_work', 'w1') && one('oc_work', 'w1').amount === 123456789, 'backup: the recorded work keeps its amount', one('oc_work', 'w1'));
  ok(one('oc_pay', 'p1') && one('oc_pay', 'p1').amount === 987654321 && one('oc_pay', 'p1').no === '4455', 'backup: the recorded payment (cheque) keeps amount and number', one('oc_pay', 'p1'));
  ok(one('oc_clinic', 'c1') && one('oc_clinic', 'c1').ob === 5000000, 'backup: the clinic keeps its opening balance', one('oc_clinic', 'c1'));
  ok(!!one('oc_plan', 'pl1') && !!one('lf_case', 'lf1'), 'backup: the plan and the lab-feedback case are there', [one('oc_plan', 'pl1'), one('lf_case', 'lf1')]);
  // the nightly copy: wipe + store what the backup holds, then one more row
  const B = j.tables;
  let r = await post({ action: 'import', key: IK, wipe: ['oc_clinic', 'oc_work', 'oc_pay', 'oc_plan', 'lf_case'], tables: { oc_clinic: B.oc_clinic, oc_work: B.oc_work, oc_plan: B.oc_plan, lf_case: B.lf_case,
    oc_pay: B.oc_pay.concat([{ id: 'p2', clinic: 'c1', day: '2026-11-12', kind: 'cash', amount: 1000, due: '', no: '', bank: '', cst: '', note: '', at: '2026-11-12T00:00:00.000Z', by: 't', upd: '', st: 'ok' }]) } });
  ok(r && r.ok, 'import (nightly copy) with the tables of the two sections is accepted', r);
  const sum = h.sql('SELECT count(*) n, sum(amount) s FROM oc_pay')[0]; ok(sum.n === 2 && sum.s === 987654321 + 1000, 'after the copy: both payments, the sum is exact', sum);
  ok(h.sql('SELECT amount FROM oc_work')[0].amount === 123456789 && h.sql('SELECT count(*) n FROM oc_plan')[0].n === 1 && h.sql('SELECT count(*) n FROM lf_case')[0].n === 1, 'after the copy: work, plan and case are still there', h.sql('SELECT * FROM oc_work'));
  r = await post({ action: 'import', key: IK, count: ['oc_pay', 'oc_work', 'oc_plan', 'lf_case', 'plans'] });
  ok(r && r.ok && r.counts && r.counts.oc_pay === 2 && r.counts.oc_work === 1 && r.counts.oc_plan === 1 && r.counts.lf_case === 1, 'the nightly count check still answers for these tables', r);

  // ---- 4) the page: no trace of the two sections
  const html = await (await fetch(h.url)).text();
  for (const w of ['data-lrole="oclin"', 'data-lrole="lf"', 'سایر کلینیک', 'تعامل لابراتوار', 'viewOc', 'ocRoot', 'lfRoot', 'viewLf', 'ua_ocpw', 'lfLogin', "api('oc'", "api('lf'"]) ok(!html.includes(w), `page has no «${w}»`);
  b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const PE = [];
  const open = async role => { const c = await b.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, x => x.abort());
    const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message)); p.on('dialog', d => d.dismiss()); await p.goto(h.url); await W(600);
    if (role) { await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', H.PW[role]); await p.click('#lgGo'); await W(2500); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())) }
    return p };
  const tiles = p => p.evaluate(() => [...document.querySelectorAll('#tiles button, .tiles button, [data-tile]')].filter(x => x.offsetParent).map(x => ({ t: x.textContent.replace(/\s+/g, ' ').trim(), d: (x.querySelector('svg path') || { getAttribute() { return '' } }).getAttribute('d') })));
  let p = await open('');
  const roles = await p.evaluate(() => [...document.querySelectorAll('[data-lrole]')].map(x => x.dataset.lrole));
  ok(roles.length >= 7 && !roles.includes('oclin') && !roles.includes('lf'), 'login page: the two login tiles are gone, the others are there', roles);
  ok(await p.evaluate(() => !document.getElementById('lf_user') && !document.getElementById('lfUserW')), 'login page: no «نام کاربری» field of the lab-feedback login');
  // an old session of a removed login (saved password in the browser) falls back to the login page without an error
  await p.evaluate(() => { try { localStorage.setItem('implantApi', JSON.stringify({ pw: 'toclin1xx' })) } catch (e) { } }); await p.reload(); await W(1500);
  ok(await p.evaluate(() => { const l = document.querySelector('[data-lrole]'); return !!l && !!l.offsetParent }), 'an old saved login of a removed section lands on the login page');
  await p.context().close();

  p = await open('accountant'); let T = await tiles(p);
  ok(T.length >= 3 && !T.some(x => /سایر کلینیک/.test(x.t)), 'accountant: no «سایر کلینیک‌ها» tile; the other tiles are there', T.map(x => x.t));
  ok(await p.evaluate(() => typeof OC === 'undefined' && typeof ocLoad === 'undefined' && typeof LF === 'undefined'), 'page: the code of the two sections is not loaded');
  await p.context().close();

  p = await open('manager'); T = await tiles(p);
  ok(T.length >= 3 && !T.some(x => /تعامل|ایرادهای لابراتوار/.test(x.t)), 'manager: no lab-feedback tiles; the other tiles are there', T.map(x => x.t));
  ok(await p.evaluate(() => !document.getElementById('ua_ocpw') && !document.querySelector('[data-rolepw="ocPw"]') && !document.querySelector('.lfpw') && !!document.querySelector('[data-rolepw="labPw"]') && !!document.querySelector('[data-rolepw="staffPw"]')),
    'manager › users: the shared passwords of the two sections are gone, the others stay');
  await p.context().close();

  // the icon that came from the removed code: «گزارش‌ها» (inventory, tile «rep») = the dashboard icon (the alias for a tile «pay» is kept too)
  p = await open('inventory'); const ic = await p.evaluate(() => ({ dash: TILE_ICON_PATHS.dash, chq: TILE_ICON_PATHS.chq, arch: TILE_ICON_PATHS.arch, rep: TILE_ICON_PATHS.rep, pay: TILE_ICON_PATHS.pay, d: (document.querySelector('#tiles [data-tile="rep"] svg path') || { getAttribute() { return '' } }).getAttribute('d') }));
  ok(!!ic.d && ic.d === ic.dash && ic.rep === ic.dash && ic.dash !== ic.arch, 'inventory: tile «گزارش‌ها» keeps its own icon', [ic.d === ic.dash, ic.rep === ic.dash]);
  ok(ic.pay === ic.chq && ic.chq !== ic.arch, 'the icon of a tile «pay» is still the cheque icon');
  await p.context().close();
  ok(PE.length === 0, 'no page error in any role', PE);
} catch (e) { console.log('FAIL exception ' + (e && e.stack || e)); bad++ }
finally { try { if (b) await b.close() } catch (e) { } h.stop() }
console.log(bad ? `removed-sections-gone.test.mjs: ${bad} FAILED` : 'removed-sections-gone.test.mjs: ALL OK'); process.exit(bad ? 1 : 0);
