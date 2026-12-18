// fold.mjs — mechanical fold of SIMPLE frontend patch chains (impyar-frontend, classic scripts, one global scope).
// usage: node fold.mjs <frontend root> --report [--names a,b,c] [--exclude a,b]      eligibility only, writes nothing
//        node fold.mjs <frontend root> --apply  [--names a,b,c] [--exclude a,b] [--max N]
// Needs <root>/dist/redef-cur.json (node tools/redef.mjs --json dist/redef-cur.json --quiet) made from the CURRENT tree.
//
// A chain is eligible when ALL hold:
//   base   = 'function X(' or 'async function X(' declaration at depth 0 of its script, the only declaration of X;
//   layers = each later step is, at depth 0 of its script, either
//            WRAP:    '{ const A = X; X = [async] function (params) { body } [;] }'  (a bare block holding exactly that), A not
//                     re-declared inside body/params, the function expression anonymous;
//            REPLACE: 'X = [async] function (params) { body } [;]' as a whole statement;
//   no layer is inside a function (redef inFn), X has no eager binding / duplicate-declaration hazard, X is not a member-patch
//   target (X.p = ...), new names X__k are free.
// Result at the base's place (layers removed from their scripts; their comments stay where they were):
//   function X__0(...) { base }                       (only when the first layer wraps it)
//   /* layer 1: js/<file> */ function X__1(params) { body with A -> X__0 }
//   ...
//   /* layer n: js/<file> */ function X(params) { body with A -> X__(n-1) }   ← the last layer keeps the name X
// A REPLACE drops everything before it (dead at run time). Declarations are hoisted in the base script, so every version is
// available from the base script on; the only behaviour change possible is during page load BEFORE the last layer's script ran
// (the golden run loads the page in every role and records every error and request, so that window is covered by golden).
import fs from 'node:fs'; import path from 'node:path'; import { tokenize } from './tok.mjs';
const root = path.resolve(process.argv[2]); const mode = process.argv.includes('--apply') ? 'apply' : 'report';
const opt = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null };
const onlyNames = opt('--names') ? new Set(opt('--names').split(',')) : null, excl = new Set((opt('--exclude') || '').split(',').filter(Boolean));
const maxN = Number(opt('--max') || 1e9);
const R = JSON.parse(fs.readFileSync(path.join(root, 'dist/redef-cur.json'), 'utf8'));
// Yazd (2026-12-18): chain paths are relative to src/server/ (backend, src/server/order.json) or src/ (frontend, src/app/page.json)
const SRCDIR = fs.existsSync(path.join(root, 'src/server/order.json')) ? 'src/server' : 'src';
const src = {}, toks = {}; const S = f => (src[f] ??= fs.readFileSync(path.join(root, SRCDIR, f), 'utf8')); const T = f => (toks[f] ??= tokenize(S(f)));
// Yazd backend: one ES module, function declarations hoist bundle-wide, so a forward reference made from inside a function (request time) is
// not a hazard; only load-time forward references stay hazards
if (SRCDIR === 'src/server' && R.hazards && Array.isArray(R.hazards.forwardReferences)) R.hazards.forwardReferences = R.hazards.forwardReferences.filter(h => h.loadTime);
const allNames = new Set(R.chains.map(c => c.name));
const hazNames = new Set(); for (const [k, v] of Object.entries(R.hazards || {})) if (Array.isArray(v)) for (const h of v) { const n = h.name || h.of || (typeof h === 'string' ? h : null); if (n) hazNames.add(n); }
const hz = JSON.stringify(R.hazards || {});
const memberTargets = new Set(Object.keys(R.memberTargets || {}));
// names captured as a VALUE anywhere ('const|let|var Y = X' with nothing after X, or X passed / assigned as a value): such a capture may
// happen before the last layer ran (it would now get the final version) → not eligible
const captured = new Set(); { const files = [...new Set(R.chains.flatMap(c => c.steps.map(s => s.at.split(':')[0])))];
  for (const f of files) { const t = T(f); for (let k = 3; k < t.length; k++) { const x = t[k]; if (x.t !== 'id' || !allNames.has(x.v)) continue; const n = t[k + 1], p = t[k - 1];
    if (p && p.v === '=' && t[k - 3] && ['const', 'let', 'var'].includes(t[k - 3].v) && (!n || [';', ',', ')', '}'].includes(n.v) || n.nl)) {
      let q = k + 1; if (t[q] && t[q].v === ';') q++; if (t[q] && t[q].v === x.v && t[q + 1] && t[q + 1].v === '=') continue; // the wrap's own alias
      captured.add(x.v); } } } }
const tokAtLine = (f, line, pred) => { const t = T(f); for (let k = 0; k < t.length; k++) if (t[k].line === line && pred(t[k], k, t)) return k; return -1; };
const isFnExpr = (t, k) => { let a = k; const isAsync = t[a] && t[a].v === 'async'; if (isAsync) a++; if (!(t[a] && t[a].v === 'function')) return null; const p = t[a + 1]; if (!p || p.v !== '(' || p.match == null) return null; const b = t[p.match + 1]; if (!b || b.v !== '{' || b.match == null) return null; return { start: k, isAsync, pOpen: a + 1, pClose: p.match, bOpen: p.match + 1, bClose: b.match }; };
function base(c) {
  const s = c.steps[0]; if (s.kind !== 'DEF' || s.decl !== 'function' || s.inFn) return { why: 'base not a function declaration' };
  const [f, l] = s.at.split(':'); const t = T(f);
  const k = tokAtLine(f, +l, (x, k, t) => x.v === c.name && t[k - 1] && t[k - 1].v === 'function' && x.depth === 0); if (k < 0) return { why: 'base not at depth 0' };
  let st = k - 1; if (t[st - 1] && t[st - 1].v === 'async' && t[st - 1].line === t[st].line) st--;
  const p = t[k + 1]; if (!p || p.v !== '(') return { why: 'base parse' }; const b = t[p.match + 1]; if (!b || b.v !== '{') return { why: 'base parse' };
  return { f, k, start: t[st].pos, nameTok: t[k], end: t[b.match].pos + 1 };
}
function layer(c, s) {
  const [f, l] = s.at.split(':'); const t = T(f);
  const k = tokAtLine(f, +l, (x, k, t) => x.v === c.name && t[k + 1] && t[k + 1].v === '=' && !(t[k - 1] && (t[k - 1].v === '.' || t[k - 1].v === '?.')));
  if (k < 0) return { why: 'layer assignment not found on its line' };
  const fe = isFnExpr(t, k + 2); if (!fe) return { why: 'layer value is not an anonymous function expression' };
  let after = fe.bClose + 1; const semi = t[after] && t[after].v === ';'; if (semi) after++;
  if (s.kind === 'WRAP') {
    // { const A = X ; X = function ... } — tokens before k: '{' 'const' A '=' X [';']
    let j = k - 1; if (t[j] && t[j].v === ';') j--; if (!(t[j] && t[j].v === c.name && t[j - 1] && t[j - 1].v === '=' && t[j - 2] && t[j - 2].t === 'id' && t[j - 3] && t[j - 3].v === 'const')) return { why: 'wrap not in the simple block form' };
    if (!(t[j - 4] && t[j - 4].v === '{')) { // top level: 'const A = X;' then 'X = function ...' — A stays (a global other code may use) but now points at the previous version
      const A = t[j - 2].v, cs = j - 3; if (s.inFn || t[cs].depth !== 0 || t[k].depth !== 0) return { why: 'wrap not in the simple block form' };
      const pv = t[cs - 1]; if (pv && !(pv.v === ';' || pv.v === '}' || t[cs].nl)) return { why: 'wrap not in the simple block form' };
      for (let q = fe.pOpen; q <= fe.bClose; q++) if (t[q].t === 'id' && t[q].v === A && (q < fe.pClose || ['const', 'let', 'var', 'function', 'catch'].includes(t[q - 1] && t[q - 1].v))) return { why: 'alias re-declared inside' };
      return { f, kind: 'WRAP', A, fe, start: t[k].pos, endTok: after - 1, aliasTok: j };
    }
    const open = j - 4, A = t[j - 2].v; if (t[open].match !== after) return { why: 'block holds more than the wrap' };
    let st = open, en = after;
    if (s.inFn) { // only a statement IIFE holding exactly the wrap: (function(){ ... })(); | (function(){ ... }()); | (()=>{ ... })();
      const v = q => t[q] && t[q].v; let a = -1;
      if (v(open - 1) === ')' && v(open - 2) === '(' && v(open - 3) === 'function' && v(open - 4) === '(') a = open - 4;
      else if (v(open - 1) === '=>' && v(open - 2) === ')' && v(open - 3) === '(' && v(open - 4) === '(') a = open - 4;
      if (a < 0 || t[a].depth !== 0) return { why: 'layer inside a function' };
      let e = after + 1;
      if (v(e) === ')' && t[e].open === a && v(e + 1) === '(' && v(e + 2) === ')') e += 2;
      else if (v(e) === '(' && v(e + 1) === ')' && v(e + 2) === ')' && t[e + 2].open === a) e += 2;
      else return { why: 'layer inside a function' };
      if (v(e + 1) === ';') e++; const pv = t[a - 1]; if (pv && !(pv.v === ';' || pv.v === '}' || t[a].nl)) return { why: 'iife not a whole statement' };
      st = a; en = e;
    } else if (t[open].depth !== 0) return { why: 'block not at depth 0' };
    for (let q = fe.pOpen; q <= fe.bClose; q++) if (t[q].t === 'id' && t[q].v === A && (q < fe.pClose || ['const', 'let', 'var', 'function', 'catch'].includes(t[q - 1] && t[q - 1].v) || (t[q - 1] && t[q - 1].v === '(' && t[q - 2] && t[q - 2].v === 'catch'))) return { why: 'alias re-declared inside' };
    return { f, kind: 'WRAP', A, fe, start: t[st].pos, endTok: en };
  }
  if (s.kind === 'REPLACE') {
    if (s.inFn) return { why: 'layer inside a function' };
    if (t[k].depth !== 0) return { why: 'replace not at depth 0' }; const p = t[k - 1]; if (p && !(p.v === ';' || p.v === '}' || t[k].nl)) return { why: 'replace not a whole statement' };
    return { f, kind: 'REPLACE', fe, start: t[k].pos, endTok: after - 1 };
  }
  return { why: s.kind + ' step' };
}
const endPos = (f, kTok) => { const t = T(f); return t[kTok].pos + t[kTok].v.length; };
function plan(c) {
  if (c.len < 2) return { why: 'single' }; if (excl.has(c.name)) return { why: 'excluded' };
  if (memberTargets.has(c.name)) return { why: 'member-patch target' };
  if (captured.has(c.name)) return { why: 'captured as a value (const Y = X)' };
  if (new RegExp('"(name|of)":"' + c.name + '"').test(hz) || hz.includes(' ' + c.name + ' ') ) return { why: 'hazard' };
  for (let i = 0; i <= c.len; i++) if (allNames.has(c.name + '__' + i)) return { why: 'name clash' };
  const b = base(c); if (b.why) return b;
  const L = []; for (const s of c.steps.slice(1)) { const x = layer(c, s); if (x.why) return { why: x.why + ' @' + s.at }; x.at = s.at; L.push(x); }
  { let from = 0; L.forEach((x, i) => { if (x.kind === 'REPLACE') from = i + 1; }); if (L.slice(0, from).some(x => x.aliasTok != null)) return { why: 'top-level alias before a replace' }; }
  return { base: b, layers: L };
}
const res = { eligible: [], not: {} };
for (const c of R.chains) { if (c.len < 2) continue; if (onlyNames && !onlyNames.has(c.name)) continue; const p = plan(c); if (p.why) { (res.not[p.why.replace(/ @.*/, '')] ??= []).push(c.name + (p.why.includes('@') ? ' ' + p.why.slice(p.why.indexOf('@')) : '')); } else res.eligible.push({ c, p }); }
const redefs = res.eligible.reduce((s, x) => s + x.c.len - 1, 0);
console.log(`eligible ${res.eligible.length} chains (${redefs} re-definitions); not: ${Object.entries(res.not).map(([k, v]) => k + ' ' + v.length).join(', ')}`);
if (mode === 'report') { fs.writeFileSync(path.join(root, 'dist/fold-report.json'), JSON.stringify({ eligible: res.eligible.map(x => x.c.name), not: res.not }, null, 1)); process.exit(0); }

// ---- apply: collect edits per file (char ranges), then apply from the end
const edits = {}; const ed = (f, a, b, txt) => (edits[f] ??= []).push({ a, b, txt });
const fnText = (f, fe, name, A, prev) => { const s = S(f), t = T(f); let out = ''; let last = t[fe.pOpen].pos;
  // header
  const head = (fe.isAsync ? 'async ' : '') + 'function ' + name;
  // body with alias renamed (identifier tokens equal to A, not a property)
  for (let q = fe.pOpen; q <= fe.bClose; q++) { const x = t[q]; if (A && x.t === 'id' && x.v === A && !(t[q - 1] && (t[q - 1].v === '.' || t[q - 1].v === '?.'))) { out += s.slice(last, x.pos) + prev; last = x.pos + x.v.length; } }
  out += s.slice(last, t[fe.bClose].pos + 1); return head + out; };
let done = 0; const folded = [];
for (const { c, p } of res.eligible) {
  if (done >= maxN) break;
  // start after the last REPLACE
  let from = 0; p.layers.forEach((x, i) => { if (x.kind === 'REPLACE') from = i + 1; });
  const parts = []; let prev = null;
  if (from === 0) { const b = p.base; const s = S(b.f); prev = c.name + '__0'; parts.push(s.slice(b.start, b.nameTok.pos) + prev + s.slice(b.nameTok.pos + c.name.length, b.end)); }
  else parts.push('/* ' + c.name + ': earlier versions replaced by the layer below (dead at run time), folded away */');
  p.layers.forEach((x, i) => { const last = i === p.layers.length - 1, nm = last ? c.name : c.name + '__' + (i + 1);
    if (i + 1 < from) return; // dead layer before a replace
    const A = x.kind === 'WRAP' ? x.A : null; if (x.kind === 'WRAP' && !prev) throw new Error('wrap without previous ' + c.name);
    parts.push('/* ' + c.name + ' layer ' + (i + 1) + ' (was ' + x.at.split(':')[0] + ') */\n' + fnText(x.f, x.fe, nm, A, prev)); prev = nm; });
  const b = p.base; ed(b.f, b.start, b.end, parts.join('\n'));
  { let pv = from === 0 ? c.name + '__0' : null; p.layers.forEach((x, i) => { const nm = i === p.layers.length - 1 ? c.name : c.name + '__' + (i + 1);
      if (x.aliasTok != null) { const tk = T(x.f)[x.aliasTok]; ed(x.f, tk.pos, tk.pos + tk.v.length, pv); } pv = nm; }); }
  for (const x of p.layers) { const e = endPos(x.f, x.endTok); ed(x.f, x.start, e, ''); }
  folded.push(c.name); done++;
}
// overlapping edits check
for (const [f, E] of Object.entries(edits)) { E.sort((x, y) => x.a - y.a); for (let i = 1; i < E.length; i++) if (E[i].a < E[i - 1].b) { console.log('OVERLAP in ' + f + ' — aborting, nothing written'); process.exit(3); } }
for (const [f, E] of Object.entries(edits)) { let s = S(f); for (const e of [...E].sort((x, y) => y.a - x.a)) s = s.slice(0, e.a) + e.txt + s.slice(e.b); fs.writeFileSync(path.join(root, SRCDIR, f), s); }
fs.writeFileSync(path.join(root, 'dist/fold-applied.json'), JSON.stringify(folded));
console.log('applied ' + folded.length + ' chains in ' + Object.keys(edits).length + ' files');
