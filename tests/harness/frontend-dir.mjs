// The frontend checkout a test reads files from: FRONTEND if set, else the sibling folder named like this backend folder with
// "backend" → "frontend" (yazd-backend → yazd-frontend, a worktree td4x-backend → td4x-frontend), else ../yazd-frontend.
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url';
const BE = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '../..');
const twin = path.join(path.dirname(BE), path.basename(BE).replace(/backend/g, 'frontend'));
export const FE = process.env.FRONTEND ? path.resolve(process.env.FRONTEND) : (twin !== BE && fs.existsSync(path.join(twin, 'src/app'))) ? twin : path.resolve(BE, '../yazd-frontend');
