// second-file-search.test.mjs (server): the second file of a joint payment and the target of a credit transfer are found by any number shown as the
// patient's file number (owner, 2026-12-26); a patient who cannot take part is listed with the reason. Run: WORKER=<bundle> node second-file-search.test.mjs
import { start } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const h = await start();
const phone = n => '0913000' + String(n).padStart(4, '0'); let np = 1;
const set = (id, o) => { const k = Object.entries(o).map(([k, v]) => `'$.h.${k}',${typeof v === 'number' ? v : `'${v}'`}`).join(','); h.sql(`update plans set data=json_set(data,${k}) where id='${id}'`) };
const added = async name => { const id = await h.add(name); set(id, { phone: phone(np++) }); return id };
const confirmed = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); set(id, { phone: phone(np++) }); return id };
try {
  const a = await confirmed('نمونه اول'), b = await confirmed('نمونه دوم'), c = await confirmed('علي‌رضا آزمون'), p = await confirmed('نمونه کاغذی'), n = await confirmed('نمونه بی‌شماره');
  const find = async (q, role = 'staff', me = a) => (await h.must(role, 'rcmJoint', { op: 'find', q, ids: [me, me] })).items, ids = L => L.map(x => x.id);
  // the number given on the page
  await h.must('staff', 'fxFile', { op: 'set', id: b, file: '۶۹۳۵', by: 'م' });
  for (const q of ['6935', '۶۹۳۵', '٦٩٣٥', ' 69 35 ', '6935‌', '06935']) { const L = await find(q); ok(L.length === 1 && L[0].id === b && L[0].file === '6935' && !L[0].no, 'the saved number finds the file: ' + JSON.stringify(q), L) }
  // stored in another shape
  for (const v of ['۶۹۳۵', ' 6935 ', '‏6935', 6935]) { set(b, { file: v }); const L = await find('6935'); ok(L.length === 1 && L[0].id === b, 'found when it is kept as ' + JSON.stringify(v), L) }
  // exact first, then a part of the number
  set(b, { file: '6935' }); set(c, { file: '16935' }); let L = await find('6935'); ok(ids(L).join() === [b, c].join(), 'the exact number first, then the numbers that contain it', L);
  L = await find('693'); ok(L.length === 2, 'a part of the number finds both', L);
  // the paper number, the number on an invoice, the number on a lab order
  set(p, { pfile: '4410' }); L = await find('4410'); ok(L.length === 1 && L[0].id === p && L[0].file === '4410' && !L[0].no, 'a file with only a paper number', L);
  set(p, { file: '5510' }); L = await find('4410'); ok(L.length === 1 && L[0].file === '5510' && /کاغذی: 4410/.test(L[0].note), 'a paper number that is not the site number: said in the row', L);
  await h.call('accountant', 'finInvList', {}); h.sql(`insert into fin_inv (id,no,day,plan,pfile,st) values ('t-inv',901,'${h.today()}','${n}','۷۷۰۱','ok')`); h.sql(`insert into fin_inv (id,no,day,plan,pfile,st) values ('t-inv2',902,'${h.today()}','${n}','7702','void')`);
  L = await find('7701'); ok(L.length === 1 && L[0].id === n && L[0].file === '' && /فاکتور/.test(L[0].note), 'the number written on the invoice of a file without a number', L);
  ok((await find('7702')).length === 0, 'the number of a void invoice is not used');
  h.sql(`insert into labs (id,plan,name,st,data) values ('t-lab','${n}','نمونه','new','{"file":"8801"}')`); L = await find('8801'); ok(L.length === 1 && L[0].id === n && /لابراتوار/.test(L[0].note), 'the number written on a lab order', L);
  // an earlier / later file of the same patient
  const l1 = await confirmed('نمونه دوره'); set(l1, { prev: b }); L = await find('6935'); ok(ids(L).join() === [b, l1, c].join() && /همین بیمار: 6935/.test(L[1].note) && !L[1].no, 'the later file of the same patient comes with the number of the earlier one', L);
  L = await find('6935', 'staff', b); ok(L[0].id === b && L[0].no === 'همین پرونده‌ی باز است', 'the number of the open file itself: said, not «not found»', L);
  { const nids = h.sql(`select id, nid, json_extract(data,'$.h.nid') hn from plans where id in ('${b}','${l1}')`), put = (id, a, z) => { h.sql(`update plans set nid='${a}' where id='${id}'`); set(id, { nid: z }) };
    put(b, '1111111111', '1111111111'); put(l1, '2222222222', '2222222222'); L = await find('6935'); ok(ids(L).join() === [b, c].join(), 'a linked file that carries another national id is not «the same patient»', L);
    put(l1, '1111111111', '1111111111'); L = await find('6935'); ok(ids(L).includes(l1), 'with the same national id it is', L); for (const r of nids) put(r.id, r.nid || '', r.hn || '') }
  // not payable: listed with the reason, after those who can be chosen
  const q0 = await added('نمونه منتظر'), d0 = await h.add('نمونه پیش‌نویس'), x0 = await confirmed('نمونه منصرف'); await h.plan(d0, 'نمونه پیش‌نویس'); set(d0, { phone: phone(np++) }); h.sql(`update plans set queue='lost' where id='${x0}'`);
  set(q0, { file: '3001' }); set(d0, { file: '3002' }); set(x0, { file: '3003' });
  for (const [q, id, no] of [['3001', q0, 'طرح درمان هنوز نوشته نشده'], ['3002', d0, 'طرح هنوز تأیید نشده'], ['3003', x0, 'بیمار انصراف داده است']]) { L = await find(q); ok(L.length === 1 && L[0].id === id && L[0].no === no, 'listed with the reason: ' + no, L) }
  L = await find('نمونه'); const first = L.findIndex(x => x.no); ok(first > 0 && L.slice(first).every(x => x.no) && !ids(L).includes(a), 'by name: those who can be chosen first, the open file is not in the list', L);
  const r = await h.call('staff', 'rcmJoint', { op: 'pay', ids: [a, d0], jid: 'jidSecond01', rows: [{ kind: 'cash', amount: 1000000 }], by: 'م' }); ok(r.ok === false && h.sql(`select count(*) c from pays where plan in ('${a}','${d0}')`)[0].c === 0, 'an unconfirmed file is still refused by the payment itself', r);
  // name in another spelling, national id, mobile
  for (const q of ['علی رضا', 'علیرضا آزمون', 'آزمون علی']) { L = await find(q); ok(L.length === 1 && L[0].id === c, 'by name: ' + q, L) }
  set(c, { phone: '09130007744' }); const nid = '4433221100'; h.sql(`update plans set nid='${nid}' where id='${c}'`); set(c, { nid }); L = await find(nid); ok(L.length === 1 && L[0].id === c, 'by national id', L);
  for (const q of ['09130007744', '+989130007744', '0913 000 7744', '7744']) { L = await find(q); ok(L.some(x => x.id === c), 'by mobile: ' + q, L) }
  ok(!/\d{6}/.test(JSON.stringify((await find(nid)).map(({ id, ...x }) => x))), 'no whole phone number or national id is sent');
  ok(!(await find('7744', 'manager')).some(x => x.id === c) && !(await find('443322110', 'manager')).length, 'the manager does not find him by a part of a number'); L = await find(nid, 'manager'); ok(L.length === 1 && L[0].id === c && L[0].phone === '', 'the manager finds him by the whole national id', L);
  L = await find('09130007744', 'manager'); ok(L.some(x => x.id === c) && L.every(x => x.phone === ''), 'the manager finds the patient and is shown no phone', L);
  ok((await find('%%')).length === 0 && (await find('__')).length === 0 && (await find('  ')).length === 0 && (await find('999999')).length === 0, 'signs, blanks and a number nobody has: nothing');
  // roles and the credit transfer
  ok((await h.call('surgery', 'rcmJoint', { op: 'find', q: '6935' })).ok === false && (await h.call('doctor', 'creditMove', { op: 'find', q: '6935' })).ok === false, 'other roles are still refused');
  L = (await h.must('accountant', 'creditMove', { op: 'find', q: '3002', ids: [a] })).items; ok(L.length === 1 && L[0].no, 'the credit transfer lists the same way', L);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
