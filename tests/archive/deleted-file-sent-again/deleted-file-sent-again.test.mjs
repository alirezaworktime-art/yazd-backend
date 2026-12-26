// deleted-file-sent-again.test.mjs (server): a new paper file that the manager fully deleted is not created again when its page sends the same
// «new file» request once more (same newId); the copy in the 30-day trash can still be restored with everything recorded on it.
// Fake data only. Run: node scripts/run-test.mjs <this file>
import { start, uuid } from '../../harness/audit/A.mjs';
const h = await start(); let bad = 0; const J = (x, n = 400) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const day = n => new Date(Date.parse(h.today()) + n * 864e5).toISOString().slice(0, 10), M = 1e6;
const paid = id => h.sql(`select coalesce(sum(amount),0) s from pays where plan='${id}' and st='ok'`)[0].s;
try {
  const newId = 'arc-' + uuid();
  const body = { id: '', newId, by: 'منشی', ackDup: 1, ackFile: 1, arc: { v6: 1, name: 'نمونه ارسال دوباره', phone: '09130001122', nid: '', age: '40', city: 'یزد', doc: 'دکتر نمونه', pfile: '',
    lines: [{ id: 'l' + uuid().slice(0, 10), k: 'crw', day: day(-300), doc: 'دکتر نمونه', teeth: [], n: 1, price: 10 * M }],
    pays: [{ id: 'p' + uuid().slice(0, 12), amount: 4 * M, day: day(-20), meth: 'cash', note: '' }, { id: 'p' + uuid().slice(0, 12), amount: 1 * M, day: day(-10), meth: 'cash', note: '' }], disc: {}, settled: false, rem: '' } };
  const a = await h.call('staff', 'fxArc', Object.assign({}, body, { sendId: uuid() })); ok(a.ok && a.id === newId, 'new paper file saved under the id of its page', a);
  const p = await h.call('staff', 'payAdd', { id: newId, pid: 'pp' + uuid().slice(0, 10), pay: { kind: 'cash', part: 's', amount: 1 * M, by: 'منشی', note: '' }, sendId: uuid() }); ok(p.ok, 'a later payment of 1,000,000', p);
  ok(paid(newId) === 6 * M, 'paid 6,000,000 before the delete', paid(newId));
  const d = await h.call('manager', 'm1Rep', { op: 'ptDel', id: newId, by: 'مدیر' }); ok(d.ok && d.trash, 'manager deletes the file', d);
  const again = await h.call('staff', 'fxArc', Object.assign({}, body, { sendId: uuid() }));
  ok(again.ok === false && again.gone === 1, 'the same new-file request (same newId) is refused: the manager deleted this file', again);
  ok(h.sql(`select count(*) n from plans where id='${newId}'`)[0].n === 0 && h.sql(`select count(*) n from pays where plan='${newId}'`)[0].n === 0, 'nothing of the file is written back');
  const r = await h.call('manager', 'm1Rep', { op: 'ptRest', tid: d.trash, by: 'مدیر' }); ok(r.ok, 'the deleted copy is restored', r);
  ok(paid(newId) === 6 * M, 'restored with all 6,000,000 paid', paid(newId));
  const edit = await h.call('staff', 'fxArc', Object.assign({}, body, { sendId: uuid() })); ok(edit.ok && edit.id === newId, 'after the restore the same request edits that file again, as before', edit);
  ok(h.sql(`select count(*) n from plans where name='نمونه ارسال دوباره'`)[0].n === 1, 'still one file');
  const other = await h.call('staff', 'fxArc', Object.assign({}, body, { newId: 'arc-' + uuid(), sendId: uuid(), arc: Object.assign({}, body.arc, { name: 'نمونه پرونده دیگر', phone: '09130001133', pays: [] }) })); ok(other.ok, 'another new paper file is saved as before', other);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 500)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
