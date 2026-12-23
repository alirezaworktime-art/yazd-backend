const PROS_ST = ['tmpd', 'tmpx', 'heal', 'impr', 'jig', 'lab', 'rabt', 'frame', 'bite', 'tryin', 'deliv', 'done', 'fail', 'pause'];

/* ---- pros2: prosthesis workflow v2 — work types, test outcomes (تأیید/اصلاح), lab remakes, implant failure, patient pause, repair after delivery ---- */
const PR2_TYPES = ['fix', 'aox', 'ovd', 'tmp1'];
/* the owner's order: impression → lab → resin → resin abutment → frame → final */
const PR2_PATH = { fix: ['heal', 'impr', 'lab', 'tryin', 'rabt', 'frame', 'deliv', 'done'], tmp1: ['tmpd', 'heal', 'impr', 'lab', 'tryin', 'rabt', 'frame', 'deliv', 'done'], aox: ['tmpx', 'heal', 'impr', 'jig', 'lab', 'frame', 'tryin', 'deliv', 'done'], ovd: ['heal', 'impr', 'lab', 'bite', 'lab', 'tryin', 'deliv', 'done'] };
const PR2_TEST = ['rabt', 'frame', 'jig', 'bite', 'tryin'];
const PR2_OPT = { fix: ['rabt', 'frame'], tmp1: ['rabt', 'frame'], aox: [], ovd: [] };
const PR2_AK = { tmpx: 'deliv', impr: 'impr', jig: 'tryin', rabt: 'rabt', frame: 'tryin', bite: 'tryin', tryin: 'tryin', deliv: 'deliv', repair: 'rpr', fail: 'rmv', reimp: 'surg' };
const PR2_APK = ['impr', 'tryin', 'rabt', 'deliv', 'rscr', 'rpr'];
const PR2_FOR = ['tryin', 'rabt', 'deliv', 'frame', 'bite', 'jig', 'abut', 'tmp'];
const PR2_REP = { screw: 'شل شدن پیچ', chip: 'پریدگی یا شکستگی', peri: 'التهاب اطراف ایمپلنت', other: 'سایر' };
const PR2_METH = { open: 'تری باز', closed: 'تری بسته', scan: 'اسکن دیجیتال' };
const PR2_TL = { fix: 'تک‌واحد و بریج', aox: 'All-on-X با موقت فوری', ovd: 'اوردنچر', tmp1: 'روکش موقت فوری تک‌واحد' };
const pr2Type = pr => PR2_TYPES.includes(pr && pr.type) ? pr.type : 'fix';
const pr2Path = t => PR2_PATH[PR2_TYPES.includes(t) ? t : 'fix'];
const pr2L = s => EV_PR[s] || s;
// the step after a stage on the path; a following «lab» carries what the lab builds next
// (optional steps skipped by default); after an approved (or skipped) test the next piece is always made by the lab
function pr2Next(t, st) {
  const P = pr2Path(t), i = P.indexOf(st); if (i < 0) return null;
  const n = P[i + 1]; let j;
  if (n === 'lab') { j = i + 2; while (j < P.length - 1 && (PR2_OPT[t] || []).includes(P[j])) j++; }
  else if (!PR2_TEST.includes(st) || n === 'done') return { st: n };
  else { j = i + 1; while (j < P.length - 1 && (P[j] === 'lab' || (F6_DEFSKIP[t] || []).includes(P[j]))) j++; }
  return { st: 'lab', for: P[j] };
}
function pr2TypeOf(o, ses) {
  const d = parse(o && o.data, {}) || {}, s = d.s || {}, on = k => { const v = s[k]; return !!(v && v.sel && Object.values(v.sel).some(Boolean)); };
  if (on('aox')) return 'aox'; if (on('ovd')) return 'ovd';
  const sg = parse(o && o.surg, null) || {};
  return (ses && ses.tmp) || (sg.sessions || []).some(x => x && x.tmp) ? 'tmp1' : 'fix';
}
function pr2Init(o, ses, ready, by, note) {
  const t = pr2TypeOf(o, ses), st = pr2Path(t)[0], at = nowIso();
  const N = { tmpx: 'پایان جراحی؛ موقت فوری All-on-X باید ظرف ۷۲ ساعت تحویل شود', tmpd: 'پایان جراحی؛ روکش موقت فوری تحویل شد' };
  return { type: t, stage: st, at, ready, log: [{ k: st, at, by: tcut(by, 60), note: N[st] || note }] };
}

const F6_DEFSKIP = { fix: ['frame'], tmp1: ['frame'], aox: [], ovd: [] };

/* ---------- temporary prosthesis — PMMA tooth by tooth, Essix and denture by jaw, each with its own tariff.
   Paper files: the treatments «روکش موقت Essix» (esx) and «روکش موقت دنچر» (dnt), counted by jaw (scan U / L / B like the surgical guide);
   in «مراحل پروتز» the PMMA steps carry teeth and the Essix step carries the jaw. Accounting: two services so the manager can set tariff and
   doctor share for each. ---------- */
const M43D_ES = 'روکش موقت Essix', M43D_DN = 'روکش موقت دنچر';
const M43D_J = ['U', 'L', 'B'];
