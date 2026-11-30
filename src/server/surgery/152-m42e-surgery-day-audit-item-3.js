/* ---------- m42e (surgery-day audit, item 3; 2026-11-17): the time of a surgery session came from the tablet clock, so a tablet with a wrong date put
   the session, its invoice and its accounting voucher on a wrong day. A session time in the future (more than 10 minutes) or older than 7 days is
   replaced by the server time; the tablet's value is kept in «clk». Sessions waiting in the tablet's offline queue (hours, a few days) keep their time. ---------- */
/* this is the m42e part of the single surgSave definition (surgery/024) */

