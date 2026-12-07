'use strict';
// קישורים אוטומטיים (המנוע של התוסף) לטווח שורות.
// node ai-links/tools/auto_links.js plugin/data <מסכת.txt> <משורה> <עד שורה> work/auto.json
const fs=require('fs'),path=require('path'),zlib=require('zlib');
const M=require(path.join(__dirname,'..','..','plugin','js','matcher.js'));
const [,,dataDir,txt,from,to,out]=process.argv;
function evalData(f){let c;new Function('MichlolData',fs.readFileSync(f,'utf8'))({index:b=>c=b,shard:(_n,b)=>c=b});return JSON.parse(zlib.gunzipSync(Buffer.from(c,'base64')).toString('utf8'));}
const index=evalData(path.join(dataDir,'index.js'));const m=new M.Matcher(index);
const lines=fs.readFileSync(txt,'utf8').split('\n');let daf='';const rows=[];
for(let i=+from-1;i<+to;i++){const L=lines[i];const h=L.match(/^<h2>(.*)<\/h2>/);if(h){daf=h[1];continue;}
 const plain=L.replace(/<[^>]*>/g,'');for(const x of m.findInText(plain)){rows.push({line:i+1,daf,surface:plain.slice(x.start,x.end),title:m.title(x.id),start:x.start,end:x.end});}}
fs.writeFileSync(out,JSON.stringify(rows,null,0));
const by={};for(const r of rows){const k=r.title;(by[k]=by[k]||{n:0,s:new Set(),first:r}).n++;by[k].s.add(r.surface.replace(/[\u0591-\u05C7]/g,''));}
console.log('links',rows.length,'distinct articles',Object.keys(by).length);
for(const [t,v] of Object.entries(by).sort((a,b)=>b[1].n-a[1].n))console.log(`${v.n}\t${t}\t${[...v.s].slice(0,4).join(',')}`);
