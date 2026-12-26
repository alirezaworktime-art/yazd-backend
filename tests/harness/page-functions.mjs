// page-functions.mjs: the page's own functions without a browser. The scripts of the page the test server answers run in one node context with a stand-in document, so a test
// counts with the formulas of the bundle under test (surgActual, calcPlanTotals, surgeryDayCounts, …). Nothing is drawn and no timer runs: what depends on the screen needs a browser test.
import vm from 'node:vm';
export async function pageFunctions(url) {
  const html = await (await fetch(url)).text(), nothing = () => { }, TEXT = ['value', 'textContent', 'innerHTML', 'innerText', 'className', 'id'], FLAG = ['hidden', 'checked', 'disabled'], local = {};
  const element = () => { const own = {}; return new Proxy(function () { }, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () { } : k in own ? own[k] : k === 'length' ? 0 : k === 'then' ? undefined : TEXT.includes(k) ? '' : FLAG.includes(k) ? false : element(),
    set: (t, k, v) => { own[k] = v; return true }, apply: () => element(), construct: () => element(), has: () => true }) };
  const store = o => ({ getItem: k => o[k] ?? null, setItem: (k, v) => { o[k] = String(v) }, removeItem: k => { delete o[k] } }), observer = class { observe() { } disconnect() { } };
  const g = { console: { log: nothing, info: nothing, warn: nothing, error: nothing }, setTimeout: () => 0, setInterval: () => 0, clearTimeout: nothing, clearInterval: nothing, requestAnimationFrame: () => 0, localStorage: store(local), sessionStorage: store({}), crypto: globalThis.crypto,
    URL, TextEncoder, TextDecoder, btoa, atob, fetch: () => new Promise(nothing), document: element(), navigator: { onLine: true, userAgent: 'node', language: 'fa' }, location: { href: url, search: '', hash: '', pathname: '/', origin: url, protocol: 'http:' }, history: { pushState: nothing, replaceState: nothing },
    addEventListener: nothing, removeEventListener: nothing, dispatchEvent: nothing, scrollTo: nothing, alert: nothing, matchMedia: () => ({ matches: false, addEventListener: nothing }), performance: { now: () => 0 }, Image: element(), MutationObserver: observer, IntersectionObserver: observer, ResizeObserver: observer,
    getComputedStyle: () => element(), Event: class { }, CustomEvent: class { }, HTMLElement: class { }, Node: class { }, Blob: class { }, FileReader: class { }, innerWidth: 1300, innerHeight: 900, screen: {} };
  g.window = g; g.self = g; g.globalThis = g; g.top = g; g.parent = g; const c = vm.createContext(g), errors = [];
  for (const m of html.matchAll(/<script(?![^>]*src=)([^>]*)>([\s\S]*?)<\/script>/g)) if (!/type="(?!text\/javascript|module)/.test(m[1])) try { vm.runInContext(m[2], c) } catch (e) { errors.push(String(e).slice(0, 200)) }
  /* run(source, args…): the source is a function expression evaluated in the page; its arguments and its answer go as JSON */
  const run = (f, ...a) => { const r = vm.runInContext(`JSON.stringify((${f})(...${JSON.stringify(a)}))`, c); return r === undefined ? undefined : JSON.parse(r) };
  /* runWith(source, f, args…): the same for an async function of the page that is given f, a function of the test (the request to the server) */
  const runWith = async (source, f, ...a) => { const r = await vm.runInContext(`(f, a) => (${source})(f, ...JSON.parse(a))`, c)(f, JSON.stringify(a)); return r === undefined ? undefined : JSON.parse(JSON.stringify(r)) };
  return { run, runWith, errors };
}
