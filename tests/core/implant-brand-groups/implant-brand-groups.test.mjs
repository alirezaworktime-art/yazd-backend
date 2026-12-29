// implant-brand-groups.test.mjs (server): the consultant and the manager define brands, sizes and price groups (owner, 2026-12-29); other roles are refused; one change at a time
// with a check of the list on the screen; a whole settings save, also of an older page, never deletes a group, a brand, a size or a tariff; every change is in the change log.
// Run: WORKER=<bundle> node implant-brand-groups.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const list = async (role = 'consultant') => h.must(role, 'implantBrands', { op: 'list' }), group = (s, k) => s.groups.find(g => g.k === k), bp = s => s.prices.imp.bp, row = (s, b) => s.catalog.find(c => c.b === b);
const change = async (role, x) => { const { ver } = await list(role); return h.call(role, 'implantBrands', Object.assign({ ver }, x)) };
const BRAND = { g: 'g1', b: 'Alpha', sys: 'One', d: ['4.5', '۴', '3.6'], l: ['10', '8', '11٫5'], h: ['4.5×3'] };
try {
  let j = await list(), r; ok(j.settings.groups.length === 1 && j.settings.groups[0].k === 'g1' && j.settings.groups[0].n === 'مستقل' && !bp(j.settings).g1, '«مستقل» is there once, without a tariff', j.settings.groups);
  const five = JSON.stringify(['ir', 'ko', 'it', 'sw', 'rt'].map(k => bp(j.settings)[k]));
  for (const role of ['staff', 'doctor', 'surgery', 'inventory', 'lab', 'accountant']) { r = await h.call(role, 'implantBrands', { op: 'list' }); ok(r.ok === false, role + ': refused', r); r = await h.call(role, 'implantBrands', { op: 'saveGroup', n: 'ژاپنی', price: '1', ver: j.ver }); ok(r.ok === false && r.settings === undefined, role + ': no change', r) }
  /* groups */
  r = await change('consultant', { op: 'saveGroup', n: ' ژاپنی ', price: '۱۷٬۵۰۰٬۰۰۰' }); ok(r.ok && r.k === 'g2' && group(r.settings, 'g2').n === 'ژاپنی' && bp(r.settings).g2 === '17500000', 'the consultant adds a group with its tariff', r);
  ok(JSON.stringify(['ir', 'ko', 'it', 'sw', 'rt'].map(k => bp(r.settings)[k])) === five, 'the five groups keep their tariffs', bp(r.settings));
  for (const n of ['ژاپني', 'کره ای', 'سوییسی', 'ROOT', 'روت', 'مستقل', '', '12', 'x'.repeat(31), 'a|b']) { r = await change('manager', { op: 'saveGroup', n, price: '5' }); ok(r.ok === false && !r.stale, 'name refused: ' + n, r) }
  r = await change('manager', { op: 'saveGroup', k: 'g1', n: 'مستقل', price: '12000000' }); ok(r.ok && bp(r.settings).g1 === '12000000', 'the manager gives «مستقل» a tariff', r);
  r = await change('manager', { op: 'saveGroup', k: 'ko', n: 'نام دیگر', price: '14900000' }); ok(r.ok && bp(r.settings).ko === '14900000' && !group(r.settings, 'ko'), 'a built-in group: only its tariff', r); await change('manager', { op: 'saveGroup', k: 'ko', price: '14500000' });
  r = await change('manager', { op: 'saveGroup', k: 'ko', price: '' }); ok(r.ok === false, 'a built-in tariff is not emptied', r);
  /* services of the accounting */
  const svc = () => h.sql("select id, name, price from fin_svc where id like 'brand-%' order by id"); ok(JSON.stringify(svc()) === JSON.stringify([{ id: 'brand-g1', name: 'هزینه جراحی مستقل', price: 12000000 }, { id: 'brand-g2', name: 'هزینه جراحی ژاپنی', price: 17500000 }]), 'each priced group has its surgery service', svc());
  r = await change('manager', { op: 'saveGroup', k: 'g2', n: 'ژاپن', price: '17500000' }); ok(r.ok && svc()[1].name === 'هزینه جراحی ژاپن' && !group(r.settings, 'g2').svc, 'renamed before any use: the service follows', [svc(), r.settings.groups]);
  h.sql("insert into wk_unit (id,plan,day,wk,n,svc) values ('t','t','2026-01-01','t',1,'brand-g2')"); r = await change('manager', { op: 'saveGroup', k: 'g2', n: 'ژاپنی', price: '17500000' }); ok(r.ok && svc()[1].name === 'هزینه جراحی ژاپن' && group(r.settings, 'g2').svc === 'هزینه جراحی ژاپن' && group(r.settings, 'g2').n === 'ژاپنی', 'renamed after a use: the service keeps its name', [svc(), r.settings.groups]); h.sql("delete from wk_unit where id='t'");
  /* brands */
  r = await change('consultant', { op: 'saveBrand', x: BRAND }); ok(r.ok && JSON.stringify(row(r.settings, 'Alpha')) === JSON.stringify({ g: 'g1', b: 'Alpha', sys: 'One', d: ['3.6', '4', '4.5'], l: ['8', '10', '11.5'], h: ['4.5×3'] }), 'a brand with its sizes', r.settings && row(r.settings, 'Alpha'));
  for (const [m, x] of [['twice', BRAND], ['no name', { ...BRAND, b: '' }], ['no group', { ...BRAND, b: 'B', g: '' }], ['unknown group', { ...BRAND, b: 'B', g: 'g9' }], ['no diameter', { ...BRAND, b: 'B', d: [] }], ['wrong length', { ...BRAND, b: 'B', l: ['ده'] }]]) { r = await change('manager', { op: 'saveBrand', x }); ok(r.ok === false && !r.stale, 'brand refused: ' + m, r) }
  r = await change('manager', { op: 'saveBrand', was: { b: 'Alpha', sys: 'One' }, x: { ...BRAND, sys: 'Two', g: 'g2' } }); ok(r.ok && r.settings.catalog.length === 1 && row(r.settings, 'Alpha').sys === 'Two' && row(r.settings, 'Alpha').g === 'g2', 'a brand is edited in place', r.settings && r.settings.catalog);
h.sql("insert into inv_items (id,k,kind,b,sys,d,l,name,unit,min,qty,upd,act) values ('t1','fix|alpha|two|4|10','fix','Alpha','Two','4','10','','',0,3,'',1)");
  r = await change('manager', { op: 'saveBrand', was: { b: 'Alpha', sys: 'Two' }, x: { ...BRAND, sys: 'Three' } }); ok(r.ok === false && /انبار/.test(r.error), 'a brand with stock keeps its name', r);
  r = await change('manager', { op: 'off', b: 'Alpha', sys: 'Two', off: 1 }); ok(r.ok && row(r.settings, 'Alpha').off === 1, 'a brand is no longer offered', r); r = await change('manager', { op: 'off', k: 'g2', off: 1 }); ok(r.ok && group(r.settings, 'g2').off === 1, 'a group is no longer offered', r);
  r = await change('manager', { op: 'off', k: 'ko', off: 1 }); ok(r.ok === false, 'a built-in group stays', r);
  /* two people */
  const seen = await list('consultant'); r = await change('manager', { op: 'saveBrand', x: { ...BRAND, b: 'Beta', sys: '', g: 'ko' } }); ok(r.ok, 'the manager adds a brand meanwhile', r);
  r = await h.call('consultant', 'implantBrands', { op: 'saveBrand', x: { ...BRAND, b: 'Gamma' }, ver: seen.ver }); ok(r.ok === false && r.stale === 1 && row(r.settings, 'Beta') && !row(r.settings, 'Gamma') && r.ver, 'the older list is refused, the fresh one comes with the answer', r);
  r = await h.call('consultant', 'implantBrands', { op: 'saveBrand', x: { ...BRAND, b: 'Gamma' }, ver: r.ver }); ok(r.ok && row(r.settings, 'Beta') && row(r.settings, 'Gamma'), 'saved again: both are there', r);
  { const v = (await list()).ver, two = await Promise.all(['D1', 'D2'].map(b => h.call('manager', 'implantBrands', { op: 'saveBrand', x: { ...BRAND, b }, ver: v }))), s = (await list()).settings; ok(two.filter(x => x.ok).length === 1 && s.catalog.filter(c => /^D\d$/.test(c.b)).length === 1, 'at the same moment: one is saved, the other is asked again', two.map(x => x.error)) }
  /* whole settings saves */
  const before = (await list()).settings, same = (s, m) => ok(JSON.stringify([s.groups, s.catalog, Object.entries(bp(s)).filter(x => x[1]).sort()]) === JSON.stringify([before.groups, before.catalog, Object.entries(bp(before)).filter(x => x[1]).sort()]), m, [s.groups, s.catalog, bp(s)]);
  const old = { ir: bp(before).ir, ko: bp(before).ko, it: bp(before).it, sw: bp(before).sw, rt: bp(before).rt || '' };
  r = await h.call('consultant', 'settings', { settings: { clinic: 'کلینیک', prices: { ...before.prices, imp: { price: '', bp: old } }, catalog: [{ g: '', b: 'Alpha', sys: 'Two', d: ['4'], l: ['10'], h: [] }] } }); ok(bp(r.settings).g1 === '12000000' && bp(r.settings).g2 === '17500000', 'an older page saves its five tariffs: the added ones stay', bp(r.settings));
  ok(JSON.stringify([r.settings.groups, r.settings.catalog]) === JSON.stringify([before.groups, before.catalog]), 'and its short list deletes no group, brand or size', r.settings.catalog);
  r = await h.call('manager', 'settings', { settings: { prices: { imp: { price: '', bp: { ...old, g1: '' } } }, catalog: [], groups: [] } }); ok(bp(r.settings).g1 === '12000000' && r.settings.catalog.length === before.catalog.length && r.settings.groups.length === 2, 'empty lists delete nothing', r.settings.groups);
  r = await h.call('manager', 'settings', { settings: { prices: { imp: { price: '', bp: { g1: '12500000' } } } } }); ok(bp(r.settings).g1 === '12500000' && bp(r.settings).ko === old.ko, 'the tariff page changes the same tariff', bp(r.settings)); await h.call('manager', 'settings', { settings: { prices: { imp: { price: '', bp: { g1: '12000000' } } } } });
  same((await list()).settings, 'all as before');
  r = await h.call('consultant', 'settings', { settings: { catalog: [{ g: 'it', b: 'Delta', sys: 'X', d: ['4'], l: ['10'], h: [] }, { g: 'ko', b: 'Beta', sys: '', d: ['5'], l: ['10'], h: [] }] } }); ok(row(r.settings, 'Delta') && row(r.settings, 'Beta').d.includes('5') && row(r.settings, 'Beta').d.includes('4'), 'a brand and a size written on an older page are added', r.settings.catalog);
  /* the surgery sheet: the tariffs of the added groups only */
  r = await h.call('surgery', 'ping'); ok(JSON.stringify(r.settings.prices.imp) === JSON.stringify({ price: '', bp: { g1: '12000000', g2: '17500000' } }) && r.settings.groups.length === 2 && r.settings.catalog.length, 'the surgery sheet knows the groups and their tariffs', r.settings.prices);
  /* the change log and the backup */
  const log = h.sql("select role, info from audit where action='implantBrands' order by n").map(x => ({ role: x.role, note: JSON.parse(x.info || '{}').note || '' })); ok(log.length === 13, 'every change is in the change log', log.length); ok(log.some(x => x.role === 'consultant' && /ژاپنی.*ساخته شد/.test(x.note)) && log.some(x => /مستقل.*از خالی به/.test(x.note)) && log.every(x => x.note), 'with what it was and what it is', log);
  ok(JSON.parse(h.sql("select v from kv where k='settings'")[0].v).groups.length === 2, 'groups are stored in the settings row, which the backup takes');
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
