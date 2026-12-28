// starred-work-order.test.mjs: the lab's own new work for a patient with a file needs one option of «روکش دندانی / ایمپلنت», and the material for an implant work. Run: WORKER=<bundle> node starred-work-order.test.mjs
import * as A from '../../harness/audit/A.mjs';
const h = await A.start(); let bad = 0; const uuid = A.uuid;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ };
try {
  const id = await h.add('بیمار پرونده‌دار'), n = () => h.sql('select count(*) n from labs')[0].n;
  const mk = (order, pid = id) => h.call('lab', 'lab4New', { id: pid, name: 'نمونه', clinic: pid ? '' : 'کلینیک نمونه', lid: uuid(), sendId: uuid(), order: { for: 'tryin', teeth: ['UR6'], ...order } });
  const dt = lid => JSON.parse(h.sql(`select data from labs where id='${lid}'`)[0].data);
  let r = await mk({}); ok(!r.ok && /روکش دندانی/.test(r.error) && /ایمپلنت/.test(r.error), 'nothing chosen: refused, the message names both groups', r);
  r = await mk({ crown: ['چیز دیگر'] }); ok(!r.ok, 'an unknown option does not count', r);
  r = await mk({ implant: ['pmma'] }); ok(!r.ok && /مونولیتیک/.test(r.error) && /پرسلن/.test(r.error), 'an implant work without the material: refused', r);
  ok(n() === 0, 'a refused work leaves no order', n());
  r = await mk({ crown: ['PFM'] }); ok(r.ok && dt(r.id).crown === 'PFM' && dt(r.id).cmat === undefined, 'a tooth crown alone is enough, and it is stored', r);
  r = await mk({ implant: ['pmma'], cmat: ['پرسلن'] }); ok(r.ok && dt(r.id).implant === 'pmma' && dt(r.id).cmat[0] === 'پرسلن', 'an implant work with the material is stored', r);
  r = await mk({ crown: ['post'], implant: ['essix'], cmat: ['مونولیتیک'] }); ok(r.ok && dt(r.id).crown === 'post' && dt(r.id).implant === 'essix', 'both groups together are stored apart', r);
  r = await mk({}, ''); ok(r.ok, 'another clinic\'s patient: nothing is required', r);
} catch (e) { console.log('ERR', e && e.stack || e); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
