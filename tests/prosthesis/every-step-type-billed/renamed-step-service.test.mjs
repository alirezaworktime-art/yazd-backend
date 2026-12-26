// renamed-step-service.test.mjs (server): the accountant gives the service of a prosthesis step a clearer name, a tariff and the doctor's share in the
// services list. The next session of that step is billed on that service: with an empty amount at its tariff, with a typed amount at that amount, the
// doctor's share kept, and no second service with the old name and no tariff is made. A typed amount over abutments and pontics is divided by the
// tariffs of the renamed services. The impression and the try-in are income of the clinic with the doctor's share apart, also under their new names, and a
// day counted again after the rename (another session the same day) keeps the shares it had.
// Fails on the code where the step got a new service with the old name and the tariff 0 (for a service that was there at the start also on 2.5.0), and on the
// code where the income of a renamed service went to the doctor and his share was lost.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id, pt = { LR6: 'a', UR6: 'a' }, ptp = { LR6: 'a', UR6: 'a', LR5: 'p' }, imp = { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' };
const CLINIC = h.sql("select id from fin_payee where kind='clinic'").map(p => p.id), lines = (id, day) => h.sql(`select lines from fin_inv where plan='${id}' and st='ok' and day='${day}'`).flatMap(v => JSON.parse(v.lines || '[]')).map(l => ({ n: l.name, svc: l.svc, q: Number(l.qty), amt: Number(l.amt), fee: Number(l.fee) || 0, who: l.sp || l.payee || '', clinic: l.ci === 1 && !!l.sp && CLINIC.includes(l.payee) }));
const books = id => Number(h.sql(`select coalesce(sum(l.dr),0)-coalesce(sum(l.cr),0) v from fin_line l where l.live=1 and l.acc='1106' and l.party like '%${id}%'`)[0].v);
const sess = async (id, x) => { const r = await h.call('surgery', 'prosSess', Object.assign({ id, pt, result: '', note: '', by: 'پزشک', sendId: uuid() }, x)); if (!r.ok) throw new Error(x.work + ' ' + J(r)); await h.call('accountant', 'accReport', {}) };
const service = name => h.sql(`select * from fin_svc where name='${name}'`)[0];
const edit = (s, x) => h.must('accountant', 'finCatSave', { t: 'svc', x: Object.assign({ id: s.id, name: s.name, cat: s.cat, price: s.price, rule: s.rule, ord: s.ord, active: true }, x) });
let seq = 0; const file = async map => { const name = 'بیمار ' + (++seq), id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(h.sql(`select total from plans where id='${id}'`)[0].total), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id, payAck: 'آزمون ارجاع' });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  const rx = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx.items[0].id], by: 'منشی' }); await h.call('staff', 'fxFile', { op: 'set', id, file: String(4200 + seq), by: 'منشی' }); await h.must('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون ترخیص' });
  await h.must('surgery', 'prosMap', { id, map, note: '', by: 'پزشک' }); await h.travel(1); await h.call('accountant', 'accReport', {}); return id };
const RENAMED = [['قالبگیری نایت‌گارد', 'نایت گارد', 1500000, 1, { work: 'ng', ty: 'ng' }], ['قالبگیری پایه', 'قالب‌گیری ایمپلنت', 600000, 2, { work: 'impr', ty: 'impr', imp }], ['امتحان رزین', 'امتحان رزین پیچ‌شونده', 800000, 1, { work: 'rscr', ty: 'rscr', result: 'ok' }]];
try {
  // ---- each step once, with the names of the start; then the accountant renames the three services
  const A = await file(ptp); for (const [, , , , x] of RENAMED) { await sess(A, x); await h.travel(1); } await sess(A, { work: 'impr', ty: 'impr', imp, pt: ptp });
  const docs = h.sql(`select id from fin_payee where kind<>'clinic'`).map(p => p.id), ID = {};
  for (const [was, name, price] of RENAMED) { const s = service(was); ID[name] = s.id; await edit(s, { name, price }); await h.must('accountant', 'finCatSave', { t: 'fees', x: { rows: docs.map(d => ({ svc: s.id, payee: d, amount: 200000 })) } }); }
  const count = () => h.sql('select count(*) n from fin_svc')[0].n, n0 = count(), B = await file(pt);
  for (const [was, name, price, q, x] of RENAMED) { const day = h.today(), k = books(B); await sess(B, x); const L = lines(B, day); ok(L.length === 1 && L[0].svc === ID[name] && L[0].amt === price * q && L[0].fee === 200000 * q && books(B) - k === price * q, `«${was}» renamed: an empty amount is ${price * q} on that service, with the doctor's share`, [L, books(B) - k]); ok(L[0].clinic === (x.ty !== 'ng'), `«${was}» renamed: ` + (x.ty === 'ng' ? "the doctor's income" : "the clinic's income, the share is the doctor's"), L); await h.travel(1); }
  { const day = h.today(), k = books(B); await sess(B, { work: 'ng', ty: 'ng', amt: 2000000 }); const L = lines(B, day); ok(L.length === 1 && L[0].svc === ID['نایت گارد'] && L[0].amt === 2000000 && L[0].fee === 200000 && books(B) - k === 2000000, 'a typed amount of 2,000,000 on the renamed service, with the share', [L, books(B) - k]); }
  ok(count() === n0 && !service('قالبگیری نایت‌گارد') && !service('قالبگیری پایه') && !service('امتحان رزین'), 'no second service with an old name', h.sql(`select id, name, price from fin_svc where price=0 and cat='p'`));
  // ---- the names change once more on a day that has an impression and a try-in; the day is counted again with a re-cement
  { await h.travel(1); const day = h.today(), shares = () => lines(B, day).map(l => [l.svc, l.amt, l.fee, l.clinic].join()).sort(), owed = () => Number(h.sql("select coalesce(sum(cr)-sum(dr),0) v from fin_line where live=1 and acc='2103'")[0].v); await sess(B, RENAMED[1][4]); await sess(B, RENAMED[2][4]); const a = shares(), o = owed();
    await edit(service('قالب‌گیری ایمپلنت'), { name: 'قالب ایمپلنت' }); await edit(service('امتحان رزین پیچ‌شونده'), { name: 'تست رزین' }); await sess(B, { work: 'cem', ty: 'cem', cem: 'gc' }); const b = shares(); ok(a.length === 2 && b.length === 3 && a.every(x => b.includes(x)) && /,400000,true/.test(a.join()) && owed() === o, 'the day is counted again after the names changed: the same amounts and shares', [a, b, o, owed()]);
    await edit(service('قالب ایمپلنت'), { name: 'قالب‌گیری ایمپلنت' }) }
  // ---- a typed amount over two abutments and a pontic: the ratio of the tariffs of today, the abutment service renamed
  { await h.travel(1); const s = service('قالبگیری پوینتیک'); await edit(s, { price: 300000 }); const day = h.today(); await sess(A, { work: 'impr', ty: 'impr', imp, pt: ptp, amt: 3000000 }); const L = lines(A, day);
    ok(L.length === 2 && L.some(l => l.svc === ID['قالب‌گیری ایمپلنت'] && l.amt === 2400000) && L.some(l => l.svc === s.id && l.amt === 600000), '3,000,000 over 2 x 600,000 and 1 x 300,000: 2,400,000 and 600,000', L) }
} catch (e) { console.log('ERR', e.stack); bad++; }
await h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
