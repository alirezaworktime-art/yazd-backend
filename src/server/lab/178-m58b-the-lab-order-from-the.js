/* ---------- m58b (owner, 2026-11-20): the lab order from the prosthesis card («سفارش لابراتوار») has no mandatory field.
   The page marks it with order.m58 = 1 (action labNew only). It is handled like the m47a work order (order.m47): no sheet fields, teeth or
   base-pontic map are required; an empty «ساخت برای» becomes the first step that fits the patient's route; empty teeth = the base-pontic map;
   a missing date = 10 days (labNew). Route rules (f7cForErr) stay for a chosen «ساخت برای». ---------- */
/* labNew: this layer is folded into its single definition (auth/009) */

