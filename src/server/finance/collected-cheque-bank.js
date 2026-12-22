/* ---- M3: the collected cheque goes into the bank account of its payee ---- */
let FX7_PACC = {}, FX7_LOCK = '';
const fx7PchqAcc = (p, sd) => { const a = p && p.payee && FX7_PACC[p.payee]; return a && (Number(p.cver) > 0 || !(FX7_LOCK && sd <= FX7_LOCK)) ? a : ''; };
const fx7PchqSig = (p, sd) => { const a = fx7PchqAcc(p, sd); return a ? '|' + a : ''; };
/* the day a cheque was cashed or bounced: its own column (cday, written with the status), a row from before it: the last change of the row */
const chqStDay = p => p.cday || tehranDay(p.upd) || tehranDay(p.at);
/* cver: how many corrections changed the amount or payee of a cashed / bounced cheque; its voucher is then written again */
const chqVerSig = p => Number(p.cver) > 0 ? '|v' + p.cver : '';
/* closing a period changes no voucher in it: same status, day and correction → the voucher stays on the account it was posted to */
const pchqKeep = (d, p, sd) => !!FX7_LOCK && sd <= FX7_LOCK && String(d.sig).startsWith(p.st + '|' + sd) && ((/\|v\d+$/.exec(String(d.sig)) || [''])[0] === chqVerSig(p));
/* the receipt voucher (sig chq|amount|due|no|bank[|e<day>]) of a closed period stays while the amount and the day of the cheque are the same */
const rcvChqSame = (d, amount, day) => { const g = String(d.sig).split('|'), e = /\|e(\d{4}-\d\d-\d\d)$/.exec(String(d.sig)); return !!FX7_LOCK && d.day <= FX7_LOCK && g[0] === 'chq' && Number(g[1]) === amount && (e ? e[1] : d.day) === day; };
/* finSync: this M3 part (FX7_PACC / FX7_LOCK loaded before the sync) is inside the single definition (prosthesis/042) */

