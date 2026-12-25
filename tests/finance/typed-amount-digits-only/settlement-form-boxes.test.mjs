// settlement-form-boxes.test.mjs (page code in node, no browser): the cash and the cheques of the surgery-difference form («دریافت اختلاف حساب») take digits only.
// "1.5" is never its digits: not 15 toman in the sum, not 15 in what a new cheque row still has to cover, not in the cheque row, and «ثبت تسویه» sends nothing.
// The code is taken from the page the bundle serves. Run: WORKER=<bundle> node settlement-form-boxes.test.mjs
import vm from 'node:vm';
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href);
const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ };
try {
  const page = (await (await fetch(h.url)).text()).replace(/\r/g, '');
  const line = re => { const m = page.match(re); if (!m) throw new Error('not in the page: ' + re); return m[0] };
  const cut = (from, to) => { const i = page.indexOf(from), j = page.indexOf(to, i); if (i < 0 || j < 0) throw new Error('not in the page: ' + from); return page.slice(i, j + to.length) };
  // ---- a small page: the boxes by id or data- name, the listeners as the page registers them
  const LS = { window: [], document: [] }, listen = k => ({ addEventListener: (t, f) => LS[k].push([t, f]) }), sent = [], toasts = [];
  const el = (id, x = {}) => Object.assign({ id, value: '', dataset: {}, tagName: 'INPUT', attrs: {}, offsetParent: {}, textContent: '', className: '', hidden: false, focus() { }, scrollIntoView() { }, insertAdjacentElement() { },
    parentNode: { querySelector: () => null }, setAttribute(k, v) { this.attrs[k] = v }, removeAttribute(k) { delete this.attrs[k] },
    classList: { on: new Set(), toggle(c, v) { v ? this.on.add(c) : this.on.delete(c) }, contains(c) { return this.on.has(c) || (x.cls || []).includes(c) } },
    matches(sel) { return sel.split(',').some(s => s[0] === '#' ? s === '#' + this.id : /^\[data-(\w+)\]$/.test(s) && this.dataset[/^\[data-(\w+)\]$/.exec(s)[1]] !== undefined) },
    closest(sel) { return sel.includes('button') ? (this.tagName === 'BUTTON' ? (sel[0] === '#' && sel !== '#' + this.id ? null : this) : null) : sel.includes('.sheet') ? sheet : sel === '#' + this.id ? this : null } }, x);
  const cash = el('m50Cash', { value: '10,000,000' }), sum = el('m50Sum'), save = el('sdSettle', { tagName: 'BUTTON', cls: ['btn'] }), add = el('m50AddC', { tagName: 'BUTTON', cls: ['btn', 'ghost'] }), msg = el('sdMsg');
  let cheques = []; const wrap = el('m50Chq'); Object.defineProperty(wrap, 'innerHTML', { set(t) { cheques = [...t.matchAll(/data-m50ca="(\d+)" value="([^"]*)"/g)].map(m => el('', { value: m[2], dataset: { m50ca: m[1] } })) } });
  const all = { m50Cash: cash, m50Sum: sum, sdSettle: save, m50AddC: add, sdMsg: msg, m50Chq: wrap, m50ChqX: el('m50ChqX'), m50F: el('m50F'), sgDone: el('sgDone') };
  const sheet = { querySelector: () => null, querySelectorAll: s => [cash, ...cheques].filter(i => i.matches(s)) };
  const api = async (a, p) => { sent.push([a, JSON.parse(JSON.stringify(p))]); return { ok: true } };
  const ctx = vm.createContext({ window: listen('window'), document: Object.assign(listen('document'), { querySelectorAll: () => [], createElement: () => el('') }), $: id => all[id] || null, __onReady: f => f(), toast: t => toasts.push(t), api, console, setTimeout,
    showMoneyWordsHint() { }, planForm: null, discOn: () => false, getPaymentKindOfReader: () => 'cash', getCardReaderId: () => '', ROLE_LBL: {}, currentRole: 'staff', finishedSurgery: { rec: { id: 'f1' } }, currentPatientFile: null, pollQueue() { }, loadList() { }, settlementState: null, chequePrintSettings: { get: () => '', set() { } }, addJalaliMonths: d => d });
  all.viewList = { hidden: true };
  const code = [/^const toEnglishDigits=.*$/m, /^const parseNumber=.*$/m, /^const formatNumber=.*$/m, /^const fmtInput=.*$/m, /^const esc=.*$/m].map(line).concat(
    cut('const PERSIAN_NUMBER_FORMAT', ';'), "const parseJalaliDate=s=>/^\\d{4}-\\d\\d-\\d\\d$/.test(s)?s:'',formatJalaliDay=s=>s;", cut('const AMOUNT_INPUT_SELECTOR=', 'true)},true);'), cut('let surgeryDifferenceSettlement = null;', '} finally { t.disabled = false } }, true);'), '});');
  vm.runInContext(code.join('\n'), ctx);
  const S = x => vm.runInContext(x, ctx), fire = async (type, target) => { let stop = false; const e = { target, preventDefault() { }, stopImmediatePropagation() { stop = true } }; for (const k of ['window', 'document']) for (const [t, f] of LS[k]) if (t === type && !stop) await f(e); return stop };
  const type = (i, v) => { i.value = v; return fire('input', i) }, reset = () => { S("surgeryDifferenceSettlement = { d: 10000000, via: 'cash', acct: '', ctype: 'sayad', payee: 'نمونه', bank: 'ملی', chq: [] }; drawSettlementCheques()"); sent.length = 0 };
  const amounts = () => JSON.parse(S('JSON.stringify(surgeryDifferenceSettlement.chq.map(c => Number(c.amount) || 0))'));
  // ---- the cash
  reset(); await type(cash, '4,000,000'); ok(sum.textContent.includes('۴٬۰۰۰٬۰۰۰') || sum.textContent.includes('4,000,000'), 'a cash of 4,000,000 is in the sum', sum.textContent);
  await type(cash, '1.5'); ok(!/۱۵|15/.test(sum.textContent) && cash.classList.contains('fx7bad'), 'cash "1.5" is marked and is not 15 in the sum', { t: sum.textContent, c: [...cash.classList.on] });
  await fire('click', save); ok(sent.length === 0, '«ثبت تسویه» sends nothing while the cash is "1.5"', sent);
  await fire('click', add); ok(amounts()[0] === 10000000, 'a new cheque row covers the whole difference, not 15 toman less', amounts());
  // ---- a cheque
  reset(); await type(cash, '4,000,000'); await fire('click', add); ok(amounts()[0] === 6000000, 'with a cash of 4,000,000 the new cheque is 6,000,000', amounts());
  await type(cheques[0], '2.5'); ok(amounts()[0] === 0 && cheques[0].classList.contains('fx7bad'), 'cheque "2.5" is marked and is no amount', amounts());
  await fire('click', save); ok(sent.length === 0, '«ثبت تسویه» sends nothing while the cheque is "2.5"', sent);
  await fire('click', add); ok(amounts()[0] === 0 && amounts()[1] === 6000000 && !cheques[0].value, 'after the rows are drawn again the box is empty, not 25, and the next cheque is the whole rest', { a: amounts(), v: cheques.map(c => c.value) });
  // ---- digits are recorded as typed
  reset(); await type(cash, '4,000,000'); await fire('click', save); ok(sent.length === 1 && sent[0][0] === 'settleDone' && sent[0][1].pays.length === 1 && sent[0][1].pays[0].amount === 4000000, 'digits are sent as typed', sent);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
