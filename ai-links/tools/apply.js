'use strict';
// מחיל את ההחלטות (D=מחק, R <מזהה> <ערך>=החלף) על הקישורים האוטומטיים.
// node ai-links/tools/apply.js work/pairs.tsv ai-links/work/<מסכת>/decisions.txt work/auto.json work/reviewed.json work/<מסכת>.txt
const fs=require('fs');const [,,pairsF,decF,autoF,outF]=process.argv;
const pairs=fs.readFileSync(pairsF,'utf8').split('\n').filter(Boolean).map(l=>l.split('\t'));
const dec={};for(const l of fs.readFileSync(decF,'utf8').split('\n')){const m=l.match(/^(D|R) (.*)$/);if(!m)continue;
 if(m[1]==='D')m[2].trim().split(/\s+/).forEach(i=>dec[i]={d:1});else{const r=m[2].match(/^(\d+) (.*)$/);dec[r[1]]={r:r[2].trim()};}}
const nn=s=>s.replace(/[\u0591-\u05C7]/g,'');const key={};pairs.forEach(p=>key[p[1]+'\t'+p[2]]=p[0]);
const auto=JSON.parse(fs.readFileSync(autoF,'utf8'));let kept=0,dropped=0,repl=0;const out=[];
for(const r of auto){const id=key[nn(r.surface)+'\t'+r.title];const d=dec[id]||{};
 if(d.d){dropped++;out.push({...r,status:'removed'});continue;}
 if(d.r){repl++;out.push({...r,status:'replaced',from:r.title,title:d.r});continue;}
 kept++;out.push({...r,status:'kept'});}
fs.writeFileSync(outF,JSON.stringify(out));console.log({total:auto.length,kept,replaced:repl,removed:dropped});
// כלל הקשר: שם שהוא חלק משם ארוך יותר (X בר Y / בר X) — לא מקשרים.
const lines=fs.readFileSync(process.argv[6],'utf8').split('\n');let ctxDrop=0;
for(const r of out){if(r.status==='removed')continue;
 const plain=nn(lines[r.line-1].replace(/<[^>]*>/g,''));const pre=nn(lines[r.line-1].replace(/<[^>]*>/g,'').slice(0,r.start));const p=pre.length;const s=nn(r.surface);
 const after=plain.slice(p+s.length,p+s.length+14),before=plain.slice(Math.max(0,p-8),p);
 const isName=/^(ד|ל|ו|כ)?(רב|רבי|רבן|מר|שמואל|רבא|אביי|ריש)/.test(s)||/^ש?מואל$/.test(s);
 if(!isName)continue;
 if(r.title==='רבי שמעון בר יוחאי'&&/^ (בן|בר) יוח/.test(after))continue;
 if(/^ (בר|בן|ברבי|בריה)( |$)/.test(after)||/(בר|בן|בריה ד|ברבי) $/.test(before)||/^ אחוה/.test(after)){r.status='removed';r.reason='חלק משם ארוך יותר / אדם אחר';ctxDrop++;}}
fs.writeFileSync(outF,JSON.stringify(out));console.log('context-drops',ctxDrop,'final kept/replaced',out.filter(r=>r.status!=='removed').length);
