'use strict';
// מאחד את הקישורים האוטומטיים לזוגות ייחודיים (ביטוי→ערך) עם הקשר, לבדיקה.
// node ai-links/tools/pairs.js work/auto.json <מסכת.txt> work/pairs.tsv
// עמודות: מזהה, ביטוי, ערך, מספר הופעות, עמוד ראשון, הקשר ([הביטוי] מסומן)
const fs=require('fs');const [,,auto,txt,out]=process.argv;
const rows=JSON.parse(fs.readFileSync(auto,'utf8'));const lines=fs.readFileSync(txt,'utf8').split('\n');
const nn=s=>s.replace(/[\u0591-\u05C7]/g,'');const by=new Map();
rows.forEach((r,i)=>{const k=nn(r.surface)+'\t'+r.title;if(!by.has(k))by.set(k,{ids:[],first:r});by.get(k).ids.push(i);});
let o=[];let pid=0;for(const [k,v] of by){const r=v.first;const plain=nn(lines[r.line-1].replace(/<[^>]*>/g,''));
 const p=nn(lines[r.line-1].replace(/<[^>]*>/g,'').slice(0,r.start)).length;const sur=nn(r.surface);
 const ctx=plain.slice(Math.max(0,p-45),p)+'['+sur+']'+plain.slice(p+sur.length,p+sur.length+45);
 o.push(`${pid++}\t${k}\t${v.ids.length}\t${r.daf}\t${ctx.replace(/\s+/g,' ')}`);}
fs.writeFileSync(out,o.join('\n'));console.log(o.length);
