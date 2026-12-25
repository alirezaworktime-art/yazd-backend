// the served page's own scripts in node vm, without a browser: the functions that build tables, totals, Excel sheets and print pages run on real server answers.
// There is no document: an element is an object that keeps what is written to it (page.node(id).innerHTML). For clicks, layout and visibility use a .ui.test.mjs.
import vm from 'node:vm';
const nothing = new Proxy(function () { }, { get: (o, k) => k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () { } : k === 'then' ? undefined : k === 'length' ? 0 : k === 'width' ? 1 : nothing, set: () => true, apply: () => nothing, construct: () => nothing, has: () => true });
const element = () => { const st = { innerHTML: '', textContent: '', innerText: '', value: '', hidden: false, checked: false, dataset: {}, style: {}, children: [], length: 0 }; return new Proxy(function () { }, { get: (o, k) => k in st ? st[k] : nothing[k], set: (o, k, v) => { st[k] = v; return true }, has: () => true }) };
/* call(action, body) answers the page's requests → { run(code), json(code), node(id) } */
export async function openPageScripts(url, role, call) {
  const html = await (await fetch(url)).text(), scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)].filter(m => !/type=/.test(m[1]) || /javascript/.test(m[1])).map(m => m[2]);
  const nodes = {}, node = id => nodes[id] || (nodes[id] = element()), none = () => { }, store = () => { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v) }, removeItem: k => { delete m[k] } } }, Watcher = class { observe() { } disconnect() { } }, Plain = class { };
  const g = { console: { log: none, warn: none, error: none, info: none, debug: none }, localStorage: store(), sessionStorage: store(), navigator: { userAgent: 'node', onLine: true, language: 'fa' }, location: { href: url, hash: '', search: '', pathname: '/', origin: url, protocol: 'http:', reload: none, replace: none }, history: { pushState: none, replaceState: none, state: null },
    document: { getElementById: node, querySelector: () => null, querySelectorAll: () => [], createElement: element, addEventListener: none, removeEventListener: none, body: element(), documentElement: element(), head: element(), cookie: '', title: '', readyState: 'loading', hidden: false },
    addEventListener: none, removeEventListener: none, dispatchEvent: none, setTimeout: () => 0, clearTimeout: none, setInterval: () => 0, clearInterval: none, requestAnimationFrame: () => 0, matchMedia: () => ({ matches: false, addEventListener: none, addListener: none }), getComputedStyle: () => nothing, MutationObserver: Watcher, ResizeObserver: Watcher, IntersectionObserver: Watcher,
    fetch: async () => { throw new Error('no network') }, innerWidth: 1400, innerHeight: 900, scrollTo: none, alert: none, confirm: () => true, Image: Plain, HTMLElement: Plain, Element: Plain, Node: Plain, Event: Plain, CustomEvent: Plain, DOMParser: Plain, FileReader: Plain, Blob, URL, TextEncoder, TextDecoder, crypto, performance, atob, btoa, AbortController, structuredClone };
  g.window = g.self = g.globalThis = g.top = g.parent = g; g.__call = async (a, b) => JSON.stringify(await call(a, JSON.parse(b)));
  const ctx = vm.createContext(g); for (const s of scripts) { try { vm.runInContext(s, ctx) } catch (e) { /* the page's start needs a document; its functions are defined by then */ } }
  const run = s => vm.runInContext(s, ctx); run(`currentRole=${JSON.stringify(role)};api=async(a,b)=>{const j=JSON.parse(await __call(a,JSON.stringify(b||{})));if(!j||j.ok===false)throw new Error(j&&j.error);return j}`);
  return { run, json: s => JSON.parse(run(`JSON.stringify(${s})`)), node };
}
export const toNumber = t => { const s = String(t ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)), n = s.replace(/[^\d]/g, ''); return n ? (/^\s*\(/.test(s) ? -1 : 1) * Number(n) : null };
/* one table of a built html: { heading: «جمع» } of its foot, and the text of the whole block */
export function readTable(html, id) {
  const at = html.indexOf(`data-ft="${id}"`), end = html.indexOf('data-ft="', at + 9), s = at < 0 ? '' : html.slice(at, end < 0 ? undefined : end), cells = (part, tag) => [...((s.match(new RegExp(`<${part}>([\\s\\S]*?)</${part}>`)) || [])[1] || '').matchAll(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))].map(m => m[1].replace(/<[^>]*>/g, '').trim());
  const F = cells('tfoot', 'td'); return { foot: Object.fromEntries(cells('thead', 'th').map((k, i) => [k, toNumber(F[i])])), text: s.replace(/<[^>]*>/g, ' ') };
}
