// night clock (node --import, or imported first): shifts the wall clock by NIGHT_OFF ms. The offset is put in process.env once,
// so a child process (the test server) started with NODE_OPTIONS=--import=<this file> gets the very same clock as the test.
const d = Number(process.env.NIGHT_OFF) || 0;
if (d && !globalThis.__nightClock) { const RD = Date; globalThis.__nightClock = d;
  globalThis.Date = class extends RD { constructor(...a) { if (a.length === 0) super(RD.now() + d); else super(...a) } static now() { return RD.now() + d } }; }
