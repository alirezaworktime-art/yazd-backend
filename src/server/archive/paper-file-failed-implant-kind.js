/* ---- m29 (owner, 2026-11-14): paper files («پرونده‌ی جا مانده») — (1) treatment «فیلد شدن ایمپلنت» (kind 'ifail': date, doctor, teeth, free) with «کاشت مجدد N ماه بعد»:
   a reception task (book / reimp) on that date; (2) sub-stages «معاینه» and «پیگیری» as the patient's next step: a dated reception task (aexam / afup), the main
   treatment stage (plans.pros) is not touched; stored as data.arc.sub ---- */
try { ARC6_K.ifail = 1; if (typeof M1_ARC === 'object' && M1_ARC) M1_ARC.ifail = 'فیلد شدن ایمپلنت'; } catch (e) { }
const m29Tooth = t => (({ UR: '1', UL: '2', LL: '3', LR: '4' })[String(t).slice(0, 2)] || '') + String(t).slice(2);
const M29_SUB = { exam: ['aexam', 'معاینه'], fup: ['afup', 'پیگیری'] };
/* (1) lines: merged into a6Lines (archive/124-m2) */


