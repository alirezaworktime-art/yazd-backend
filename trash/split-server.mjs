// One-time split of src/server.js into feature folders (history; kept for reference). Cuts only at section headers that sit
// at the top level of the file (brace depth 0, outside strings/templates/comments/regexes), so no function is ever cut.
//   node tools/split-server.mjs            writes src/server/<feature>/<NNN>-<slug>.js + src/server/order.json, then checks
//                                          that the join is byte-identical to src/server.js
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url';
const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'src', 'server.js'), OUT = path.join(root, 'src', 'server');
const src = fs.readFileSync(SRC, 'utf8');

// brace depth at the start of every line (strings, templates with ${}, comments and regexes skipped)
function lineDepths(s) {
  const depthAt = [0]; let depth = 0, i = 0, prev = '', prevTok = ''; const tpl = [];
  const regexOk = () => !prev || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || ['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'yield', 'await'].includes(prevTok);
  const nl = () => depthAt.push(depth);
  while (i < s.length) {
    const c = s[i], d = s[i + 1];
    if (c === '\n') { nl(); i++; continue; }
    if (c === '/' && d === '/') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const e = s.indexOf('*/', i + 2); const end = e < 0 ? s.length : e + 2; for (let k = i; k < end; k++) if (s[k] === '\n') nl(); i = end; continue; }
    if (c === '"' || c === "'") { i++; while (i < s.length && s[i] !== c && s[i] !== '\n') { if (s[i] === '\\') i++; i++; } i++; prev = 'x'; prevTok = ''; continue; }
    if (c === '`' || (c === '}' && tpl.length && tpl[tpl.length - 1] === depth)) {
      if (c === '}') tpl.pop(); i++;
      while (i < s.length && s[i] !== '`') { if (s[i] === '\\') { i += 2; continue; } if (s[i] === '\n') nl(); if (s[i] === '$' && s[i + 1] === '{') { tpl.push(depth); i += 2; break; } i++; }
      if (s[i] === '`') i++; prev = 'x'; prevTok = ''; continue; }
    if (c === '/' && regexOk()) { i++; let cls = false; while (i < s.length && (s[i] !== '/' || cls) && s[i] !== '\n') { if (s[i] === '\\') i++; else if (s[i] === '[') cls = true; else if (s[i] === ']') cls = false; i++; } i++; while (/[a-z]/i.test(s[i] || '')) i++; prev = 'x'; prevTok = ''; continue; }
    if (c === '{' || c === '(' || c === '[') { if (c === '{') depth++; prev = c; prevTok = ''; i++; continue; }
    if (c === '}') { depth--; prev = c; prevTok = ''; i++; continue; }
    if (/[A-Za-z_$]/.test(c)) { let j = i; while (/[\w$]/.test(s[j] || '')) j++; prevTok = s.slice(i, j); prev = 'w'; i = j; continue; }
    if (!/\s/.test(c)) { prev = c; prevTok = ''; }
    i++;
  }
  return depthAt;
}
const lines = src.split('\n'), D = lineDepths(src);
if (D.length < lines.length) throw new Error('tokenizer lost lines');
const HDR = /^\/\* ?-{3,} ?(.*?)(?: ?-{3,} ?\*\/)?$|^\/\* ?-{3,}(.*)$/;
const cuts = [0];
lines.forEach((l, k) => { if (k > 0 && D[k] === 0 && /^\/\* ?-{3,}/.test(l)) cuts.push(k); });

const FEAT = [   // first matching rule wins; header text first, then the code of the part
  ['other-clinics', /\boc\d|سایر کلینیک|other clinic|oclin/i],
  ['lab', /\blab\d?\b|lab[A-Z]|hani|لابراتوار|\bl[2-9][A-Z]/],
  ['inventory', /\binv\d?\b|inventory|stock|انبار|kit|consign|pa9/i],
  ['finance', /\bfx\d|fix[5-9]|money|pay(ment|s)?\b|cheque|\bchq|invoice|payroll|refund|\bxl\d?\b|excel|settle|pos\b|card reader|catalog|deposit|dep1|o3s|\bfin\b|balance|fee|اکسل|بیعانه/i],
  ['prosthesis', /pros|psess|ponly|پروتز/i],
  ['surgery', /surg|implant|pa5|surgery day|جراحی|flow4/i],
  ['appointments', /appt|appointment|recall|نوبت/i],
  ['archive', /archive|paper file|\barc\d|بایگانی|کاغذی/i],
  ['reports', /report|mgr\d|dashboard|گزارش/i],
  ['auth', /password|sec\d|security|personal accounts|role|login|user/i],
  ['backup', /backup|import|export|nightly|sheet|apps script|restore/i],
  ['plans', /plan|consult|undecided|queue|intake|patient link|treatment|مشاور|طرح/i],
];
// reviewed by hand (part number → feature): the keyword rules above cannot tell these apart
const OVR = { 1: 'core', 6: 'finance', 7: 'prosthesis', 20: 'reports', 21: 'reports', 22: 'reports', 23: 'reports', 24: 'surgery', 25: 'plans',
  29: 'appointments', 30: 'appointments', 33: 'prosthesis', 42: 'prosthesis', 46: 'finance', 50: 'archive', 51: 'archive', 55: 'core', 56: 'prosthesis',
  60: 'archive', 64: 'plans', 65: 'surgery', 66: 'prosthesis', 78: 'finance', 82: 'lab', 92: 'lab', 99: 'plans', 101: 'plans', 102: 'core', 103: 'surgery',
  104: 'archive', 105: 'archive', 106: 'prosthesis', 107: 'plans', 109: 'archive', 110: 'archive', 111: 'archive', 113: 'archive', 114: 'archive',
  119: 'plans', 120: 'plans', 122: 'archive', 123: 'reports', 124: 'archive', 130: 'appointments', 133: 'plans', 145: 'finance', 147: 'appointments',
  158: 'surgery', 160: 'prosthesis', 176: 'plans' };
const slug = h => (h || 'part').toLowerCase().replace(/\(owner, [^)]*\)/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').split('-').filter(Boolean).slice(0, 6).join('-') || 'part';
const parts = [];
for (let n = 0; n < cuts.length; n++) {
  const a = cuts[n], b = n + 1 < cuts.length ? cuts[n + 1] : lines.length;
  let text = lines.slice(a, b).join('\n'); if (b < lines.length) text += '\n';
  const head = (lines[a].match(/^\/\* ?-{3,} ?(.*?)(?: ?-{3,})? ?(?:\*\/)?\s*$/) || [, ''])[1];
  let feat = n === 0 ? 'core' : (FEAT.find(([, re]) => re.test(head)) || [])[0];
  if (!feat) feat = (FEAT.map(([f, re]) => [f, (text.match(new RegExp(re.source, 'gi')) || []).length]).sort((x, y) => y[1] - x[1])[0] || [])[1] ? FEAT.map(([f, re]) => [f, (text.match(new RegExp(re.source, 'gi')) || []).length]).sort((x, y) => y[1] - x[1])[0][0] : 'core';
  if (OVR[n]) feat = OVR[n];
  parts.push({ feat, file: `${feat}/${String(n).padStart(3, '0')}-${slug(head)}.js`, text });
}
fs.rmSync(OUT, { recursive: true, force: true });
for (const p of parts) { fs.mkdirSync(path.join(OUT, path.dirname(p.file)), { recursive: true }); fs.writeFileSync(path.join(OUT, p.file), p.text); }
fs.writeFileSync(path.join(OUT, 'order.json'), JSON.stringify({ note: 'run order of the server code: the files are joined exactly in this order (node tools/build-server.mjs)', files: parts.map(p => p.file) }, null, 1) + '\n');
const joined = parts.map(p => p.text).join('');
console.log(`${parts.length} parts in ${new Set(parts.map(p => p.feat)).size} features; byte-identical: ${joined === src}`);
const by = {}; parts.forEach(p => { by[p.feat] = by[p.feat] || [0, 0]; by[p.feat][0]++; by[p.feat][1] += p.text.length; });
Object.entries(by).sort((x, y) => y[1][1] - x[1][1]).forEach(([f, [c, s]]) => console.log(`  ${f.padEnd(14)} ${String(c).padStart(3)} files ${(s / 1024).toFixed(0).padStart(5)} KB`));
if (joined !== src) process.exit(1);
