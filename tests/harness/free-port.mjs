// free-port.mjs — a port nobody uses, given by the system: a random one was sometimes the port of a test running beside this one, which then answered for it
import net from 'node:net';
export const freePort = () => new Promise((ok, no) => { const s = net.createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
