// paper-file.mjs: a paper file entered on the site, its old course done and paid in full (cost, in toman): a crown, or the implants of these teeth. A plan can be confirmed on it afterwards. Fake data only.
import { uuid } from './audit/A.mjs';
export async function paperFile(h, name, { cost = 10e6, implants = [] } = {}) {
  const day = n => new Date(Date.parse(h.today()) + n * 864e5).toISOString().slice(0, 10), id = p => p + uuid().slice(0, 10), n = implants.length;
  const line = { id: id('l'), day: day(-400), doc: 'دکتر نمونه', ...(n ? { k: 'imp', teeth: implants, n, price: cost / n, imp: Object.fromEntries(implants.map(k => [k, { b: 'IZEN', d: '4', l: '10' }])) } : { k: 'crw', teeth: [], n: 1, price: cost }) };
  const arc = { v6: 1, name, phone: '0913' + String(1000000 + Math.floor(Math.random() * 8999999)), nid: '', age: '40', city: 'یزد', doc: 'دکتر نمونه', pfile: '', lines: [line], pays: [{ id: id('p'), amount: cost, day: day(-30), meth: 'cash', note: '' }], disc: {}, settled: false, rem: '', open: true, type: 'fix', stage: 'impw' };
  const r = await h.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, sendId: uuid(), arc }); await new Promise(z => setTimeout(z, 5)); /* the plan is confirmed later than that */ return r.id;
}
