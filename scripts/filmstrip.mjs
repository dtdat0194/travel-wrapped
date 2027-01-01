// Renders exact video frames into one contact sheet, using the dev server on port 5180.
// node scripts/filmstrip.mjs <seconds,...|auto> <out.jpg> [style] [ratio]     Negative seconds count from the end.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [,, times = 'auto', out = 'filmstrip.jpg', style = 'satellite', ratio = '9:16'] = process.argv;

const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1440,height:900}});
p.on('console',m=>{if(['error','warning'].includes(m.type())&&!/GPU stall|GL Driver/.test(m.text()))console.log(m.type(),m.text().slice(0,300))});p.on('pageerror',e=>console.log('PAGEERR',e.stack.slice(0,500)));
await p.goto('http://127.0.0.1:5180/');await p.waitForTimeout(2500);
await p.evaluate(async([style,ratio])=>{const {sampleTrip}=await import('/src/data/sample.ts');const t=sampleTrip();t.settings={...t.settings,mapStyle:style,ratio};window.__tripwrap.store.getState().loadSample(t)},[style,ratio]);
await p.waitForTimeout(6000);
// contact sheet through exporter stage
const info=await p.evaluate(async([times])=>{
 const ex=await import('/src/engine/export.ts');const {trip,routes}=window.__tripwrap.store.getState();
 const S=new ex.FilmStage(new (await import('/src/engine/scene.ts')).Scene(trip,routes),540);window.__S=S;await S.ready();
 const d=S.scene.timeline;let list=times==='auto'?Array.from({length:8},(_,i)=>d.duration*(i+.5)/8):times.split(',').map(x=>x.startsWith('-')?d.duration+ +x:+x);
 const cols=Math.min(list.length,S.canvas.width>S.canvas.height?3:8),rows=Math.ceil(list.length/cols),cw=S.canvas.width>S.canvas.height?640:(list.length>4?300:480),ch=cw*S.canvas.height/S.canvas.width;
 const c=document.createElement('canvas');c.id='cs';c.width=cols*cw;c.height=rows*ch;const x=c.getContext('2d');const ms=[];
 for(let i=0;i<list.length;i++){const t0=performance.now();await S.frame(list[i],undefined,4000);console.warn('f',i,performance.now()-t0|0);ms.push(Math.round(performance.now()-t0));x.drawImage(S.canvas,(i%cols)*cw,(i/cols|0)*ch,cw,ch);x.fillStyle='#0f0';x.font='14px sans-serif';x.fillText(list[i].toFixed(1),(i%cols)*cw+4,(i/cols|0)*ch+ch-6)}
 window.__png=c.toDataURL('image/jpeg',.88);return {dur:d.duration,routes:routes.map(r=>r&&[Math.round(r.km),r.direct,r.coords.length]),ms,inc:S.incomplete}},[times]);
console.log(JSON.stringify(info));
writeFileSync(out,Buffer.from((await p.evaluate(()=>window.__png)).split(',')[1],'base64'));
await b.close();
