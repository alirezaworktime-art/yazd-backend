/* ---- fix7e (2026-11-04): walker rv5 on the fix7d chain — task undo, prosthesis-only flag on re-referral, reviving a lost patient's surgery booking, stock move count.
   No wrapper is left here: every part is inside the single definition of its function (queueReopen and confirm in prosthesis/042, apptSet in surgery/024, taskDone in
   appointments/130, invMove in 016). ---- */
const FX7E_BK = ['surg', 'tooth', 'soft'];
/* fix7e: undo of a done task (duplicate / surgery booking) — merged into taskDone (appointments/130) */
/* fix7e: «ارسال به پزشک» keeps «فقط پروتز» for a patient whose prosthesis case started without surgery here (the reception form does not re-tick it) */
/* queueReopen: this fix7e part is inside the single definition (prosthesis/042) */
/* fix7e: a cancelled / missed surgery appointment of a patient who left (lost / undecided) is not set back by hand */
/* apptSet: both fix7e parts (the refusal, and never two open tasks of the same kind) are inside the single definition (surgery/024) */
/* fix7e: the stock-move count check (invMove) is now inside invMove in inv2 (016) */
/* fix7e: the consultant confirms (again) a plan of a patient who is already in the surgery room — no surgery booking task / «surgery today» appointment */
/* confirm: this fix7e part is inside the single definition (prosthesis/042) */

