// node scripts/replay.mjs <old bundle> <new bundle> <out folder> <streams>: the tests of this branch on the old bundle, every request answered by the new bundle too; one log per test. REG_SHARD=2/6 as in reg-all.mjs
import fs from 'node:fs';import path from 'node:path';import url from 'node:url';import {spawn,execFileSync} from 'node:child_process';
const [O1,N1,D1,st]=process.argv.slice(2),OLD=path.resolve(O1),second=path.resolve(N1),out=path.resolve(D1),W=path.join(path.dirname(url.fileURLToPath(import.meta.url)),'..','tests'),mode='replay';const [part,parts]=(process.env.REG_SHARD||'1/1').split('/').map(Number);
fs.mkdirSync(out,{recursive:true});
let L=[...fs.readFileSync(W+'/reg-all.sh','utf8').replace(/\r/g,'').match(/^L=\((.*)\)\s*$/m)[1].matchAll(/"([^"]*)"/g)].map(x=>x[1].trim().split(/\s+/));
L=L.filter((e,i)=>i%parts===part-1);
const chrome=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(f=>fs.existsSync(f));
const shim=f=>url.pathToFileURL(W+'/'+f).href;let i=0,ok=0;const bad=[];const t0=Date.now();
await Promise.all(Array.from({length:+st},async()=>{while(i<L.length){const [k,dir,f]=L[i++];const log=path.join(out,f+'.jsonl');fs.rmSync(log,{force:true});
 await new Promise(r=>{let b='';const p=spawn(process.execPath,['--no-warnings','--import',shim('harness/same-day-shim.mjs'),...(k==='run'?['--import',shim('harness/lab-old-shim.mjs')]:[]),f],{cwd:W+'/'+dir,env:{...process.env,CHROME:process.env.CHROME||chrome,WORKER:OLD,OLD:W+'/clean/m41-clean.mjs',DUAL_ORIG:OLD,DUAL_WORKER:second,DUAL_LOG:log}});
 const t=setTimeout(()=>{try{p.kill('SIGKILL')}catch{}},1200000);p.stdout.on('data',d=>b+=d);p.stderr.on('data',d=>b+=d);
 p.on('close',()=>{clearTimeout(t);const g=/ALL OK/.test(b);g?ok++:bad.push(f+': '+b.split('\n').filter(l=>/FAIL|ERR|Error/.test(l)).slice(0,1).join('').slice(0,140));r()})})}}));
const AG=new Map();const agg=(j,f)=>{for(const [p,x,y] of [...j.sem,...(j.err?[['ERR',x0(j.err),'']]:[])]){const k=j.action+' | '+p;const o=AG.get(k)||{n:0,t:new Set(),e:[]};o.n++;o.t.add(f.replace('.jsonl',''));if(o.e.length<4&&!o.e.includes(x+' => '+y))o.e.push(x+' => '+y);AG.set(k,o)}};const x0=s=>s.slice(0,200);let req=0,srv=0,page=0,time=0,warn=0;const real=[];
for(const f of fs.readdirSync(out)){const p=path.join(out,f);if(f.endsWith('.count')){req+=JSON.parse(fs.readFileSync(p,'utf8')).requests;continue}
 for(const l of fs.readFileSync(p,'utf8').split('\n').filter(Boolean)){const j=JSON.parse(l);if(j.start)srv++;else if(j.warning)warn++;else if(j.timeOnly)time++;else if(j.sem){if(!j.sem.length&&!String(j.action).startsWith('GET /')){time++;continue}if(String(j.action).startsWith('GET /'))page++;else (real.push([f.replace('.jsonl',''),j.k,j.action,(j.err?'ERR '+j.err+' ; ':'')+j.sem.slice(0,6).map(x=>x.join(' => ')).join(' ; ')].join(' | ')),agg(j,f))}}}
fs.writeFileSync(out+'.txt',[`${mode}: tests ${L.length} ok ${ok} servers ${srv} requests ${req} page ${page} timeOnly ${time} warnings ${warn} real ${real.length} ${(Date.now()-t0)/1000|0}s`,...bad.map(x=>'BAD '+x),...real].join('\n'));console.log(fs.readFileSync(out+'.txt','utf8').slice(0,9000));

fs.writeFileSync(out+'-agg.txt',[...AG].sort((a,b)=>b[1].n-a[1].n).map(([k,o])=>o.n+' | '+k+' | '+[...o.t].slice(0,4).join(',')+(o.t.size>4?' +'+(o.t.size-4):'')+' | '+o.e.join('  ||  ')).join('\n'));