/* ---------- m47a (owner, 2026-11-17): prosthesis session — «ارسال کار برای لابراتوار» opens the work order with no mandatory field.
   The page marks such an order with order.m47 = 1. For that order: the sheet fields (implant / type / material), the teeth and the base-pontic map are not required,
   a missing «ساخت برای» becomes the first step that fits the patient's route, missing teeth come from the teeth of the session, a missing date = 10 days (labNew).
   Route rules (f7cForErr: paused, All-on-X temporary first, impression first) stay. Other order paths (reception, the lab's own order) are unchanged. ---------- */
/* l8OrdErr for an m47 order: merged into its definition (lab/082) */
/* f7cOrderErr for an m47 order: merged into its definition (fix7c, 066) */
/* prosSess: this layer is folded into its single definition (prosthesis/033) */
/* labNew: this layer is folded into its single definition (auth/009) */

