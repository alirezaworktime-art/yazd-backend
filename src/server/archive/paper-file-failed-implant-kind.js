/* paper files: a failed implant with «کاشت مجدد N ماه بعد» makes a reception task (book / reimp) on that date; «معاینه» and «پیگیری» as the next step make a dated
   reception task (aexam / afup) and leave the treatment stage (plans.pros) alone; stored as data.arc.sub */
const m29Tooth = t => (({ UR: '1', UL: '2', LL: '3', LR: '4' })[String(t).slice(0, 2)] || '') + String(t).slice(2);
const M29_SUB = { exam: ['aexam', 'معاینه'], fup: ['afup', 'پیگیری'] };


