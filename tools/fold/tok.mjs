// fold.mjs — mechanical fold of simple frontend patch layers (impyar-frontend). See header of main().
const PUN = ['>>>=', '...', '===', '!==', '**=', '<<=', '>>=', '>>>', '&&=', '||=', '??=', '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**', '<<', '>>'];
const KWRE = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
const IDS = /[\p{ID_Start}$_]/u, IDC = /[\p{ID_Continue}$_‌‍]/u, BS = '\\';
function tokenize(s) {
  const T = []; let i = 0, line = 1, nl = false; const st = []; let prev = null;
  const push = (t, v, l, pos, extra) => { const o = { t, v, line: l, pos, depth: st.length, nl, ...extra }; T.push(o); nl = false; prev = o; return o; };
  const regexOK = () => { if (!prev) return true; if (prev.t === 'id') return KWRE.has(prev.v); if (prev.t === 'p') return !(prev.v === ')' || prev.v === ']' || prev.v === '}'); return false; };
  const tplBody = () => { let j = i; while (j < s.length) { const c = s[j]; if (c === BS) { j += 2; continue; } if (c === '\n') line++; if (c === '`') { i = j + 1; return 'end'; } if (c === '$' && s[j + 1] === '{') { i = j + 2; return 'expr'; } j++; } i = j; return 'end'; };
  while (i < s.length) {
    const c = s[i];
    if (c === '\n') { line++; nl = true; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r' || c === '﻿' || c === ' ') { i++; continue; }
    if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (c === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); const seg = s.slice(i, e < 0 ? s.length : e + 2); line += (seg.match(/\n/g) || []).length; if (/\n/.test(seg)) nl = true; i = e < 0 ? s.length : e + 2; continue; }
    if (c === '"' || c === "'") { const l = line; let j = i + 1; while (j < s.length && s[j] !== c) { if (s[j] === BS) j++; else if (s[j] === '\n') line++; j++; } push('str', s.slice(i + 1, j), l, i); i = j + 1; continue; }
    if (c === '`') { const l = line, a = i; i++; const r = tplBody(); push('tpl', s.slice(a, i), l, a); if (r === 'expr') st.push('tpl'); continue; }
    if (c === '/' && regexOK()) { const l = line; let j = i + 1, cls = false; while (j < s.length) { const d = s[j]; if (d === BS) { j += 2; continue; } if (d === '\n') break; if (cls) { if (d === ']') cls = false; } else if (d === '[') cls = true; else if (d === '/') break; j++; } j++; while (j < s.length && /[a-z]/i.test(s[j])) j++; push('re', s.slice(i, j), l, i); i = j; continue; }
    if (IDS.test(c) || c === BS) { const l = line; let j = i + 1; while (j < s.length && IDC.test(s[j])) j++; push('id', s.slice(i, j), l, i); i = j; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(s[i + 1]))) { let j = i + 1; while (j < s.length && /[0-9a-zA-Z_.]/.test(s[j])) j++; push('num', s.slice(i, j), line, i); i = j; continue; }
    if (c === '{' || c === '(' || c === '[') { push('p', c, line, i); st.push(c); i++; continue; }
    if (c === '}' || c === ')' || c === ']') { const top = st[st.length - 1]; if (c === '}' && top === 'tpl') { st.pop(); const a = i; i++; const r = tplBody(); push('tpl', s.slice(a, i), line, a, { cont: true }); if (r === 'expr') st.push('tpl'); continue; } st.pop(); push('p', c, line, i); i++; continue; }
    let m = null; for (const p of PUN) if (s.startsWith(p, i)) { m = p; break; }
    if (!m) m = c; push('p', m, line, i); i += m.length;
  }
  const ms = []; let bad = 0; for (let k = 0; k < T.length; k++) { const t = T[k]; if (t.t !== 'p') continue; if (t.v === '(' || t.v === '[' || t.v === '{') ms.push(k); else if (t.v === ')' || t.v === ']' || t.v === '}') { const o = ms.pop(); if (o != null) { T[o].match = k; T[k].open = o; if ({ ')': '(', ']': '[', '}': '{' }[t.v] !== T[o].v) bad++; } else bad++; } }
  T.unbalanced = bad + ms.length;
  return T;
}
const OPEN = new Set(['(', '[', '{']), CLOSE = new Set([')', ']', '}']);
const ASG = new Set(['=', '+=', '-=', '*=', '/=', '%=', '||=', '&&=', '??=', '**=', '<<=', '>>=', '>>>=', '&=', '|=', '^=']);
export { tokenize };
