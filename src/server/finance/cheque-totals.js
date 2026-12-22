/* queue0: this m12 layer is folded into queue0 (core/000), layer 5 */



/* td1 (owner, 2026-12-14): the prosthesis part is settled on the impression day — until the prosthesis visits start, «مغایرت» is measured on the
   surgery part only (its share of the plan total, as fx4Short, plus an open surgery cost difference); after that on the whole balance */
function td1ProsOn(o) { const pr = parse(o && o.pros, null); return !!(pr && typeof pr === 'object' && ((Array.isArray(pr.sess) && pr.sess.length) || (Array.isArray(pr.log) && pr.log.length) || pr.lastSess)); }
function td1M12Rest(o, b) { try { if (td1ProsOn(o)) return Number(b.rest) || 0; const d = parse(o.data, {}) || {}, pt = d.parts && typeof d.parts === 'object' ? d.parts : null, T = Math.max(0, Number(o.total) || 0);
  const pS = pt ? Math.max(0, Number(pt.S) || 0) : 0, pP = pt ? Math.max(0, Number(pt.P) || 0) : 0; if (!pt || !(pS + pP > 0) || !pP || !T) return Number(b.rest) || 0;
  const S = Math.round(pS * T / (pS + pP)), r = S + (Number(b.diff) || 0) - (Number(b.waived) || 0) - (Number(b.hlBack) || 0) - (Number(b.paid) || 0) - (Number(b.wait) || 0); return r < 0 ? Math.min(0, Number(b.rest) || 0) : r; /* paid ahead for the prosthesis is no «اضافه» */ } catch (e) { return Number(b.rest) || 0; } }
