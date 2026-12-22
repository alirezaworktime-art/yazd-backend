/* ---- M3: the collected cheque goes into the bank account of its payee ---- */
/* FX7_PACC: payee → its active account (also by a name the account had before, unless it now has the name of another payee); FX7_PNAME: every account that has or had that name, active or not */
let FX7_PACC = {}, FX7_PNAME = {}, FX7_LOCK = '';
/* d: the live voucher of the cheque. Its account stays while it is an account of the same payee (a corrected amount after the account was renamed or deactivated) */
const fx7PchqAcc = (p, sd, d) => { const c = String(d && d.sig || '').split('|'); if (c[0] === 'ok' && p.payee && (FX7_PNAME[p.payee] || []).includes(c[2])) return c[2]; const a = p && p.payee && FX7_PACC[p.payee]; return a && (Number(p.cver) > 0 || !(FX7_LOCK && sd <= FX7_LOCK)) ? a : ''; };
const fx7PchqSig = (p, sd, d) => { const a = fx7PchqAcc(p, sd, d); return a ? '|' + a : ''; };
/* the day a cheque was cashed or bounced: its own column (cday, written with the status), a row from before it: the last change of the row */
const chqStDay = p => p.cday || tehranDay(p.upd) || tehranDay(p.at);
/* cver: how many corrections changed the amount or payee of a cashed / bounced cheque; its voucher is then written again */
const chqVerSig = p => Number(p.cver) > 0 ? '|v' + p.cver : '';
/* a collected cheque stays on the account it was posted to: same status, day and correction → the voucher is kept, whatever changed since in the bank accounts or the closed period */
const pchqKeep = (d, p, sd) => String(d.sig).startsWith(p.st + '|' + sd) && ((/\|v\d+$/.exec(String(d.sig)) || [''])[0] === chqVerSig(p));
/* the receipt voucher (sig chq|amount|due|no|bank[|e<day>]) of a closed period stays while the amount and the day of the cheque are the same */
const rcvChqSame = (d, amount, day) => { const g = String(d.sig).split('|'), e = /\|e(\d{4}-\d\d-\d\d)$/.exec(String(d.sig)); return !!FX7_LOCK && d.day <= FX7_LOCK && g[0] === 'chq' && Number(g[1]) === amount && (e ? e[1] : d.day) === day; };
/* finSync: this M3 part (FX7_PACC / FX7_PNAME / FX7_LOCK loaded before the sync) is inside the single definition (prosthesis/042) */

