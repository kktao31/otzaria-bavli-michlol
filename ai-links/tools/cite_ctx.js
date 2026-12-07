'use strict';
const https=require('https'),fs=require('fs');
// מוציא מתוך הערכים את המשפט שלפני הציטוט — מה הערך אומר על המקום בגמרא.
// node ai-links/tools/cite_ctx.js work/cites.json work/cite_ctx.json <מסכת>
const MAS=process.argv[4]||'ברכות';
const cites=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
function get(params){const u='https://www.hamichlol.org.il/w/api.php?'+new URLSearchParams({format:'json',formatversion:'2',...params});
 return new Promise((res,rej)=>https.get(u,{headers:{'User-Agent':'bavli-michlol-build/0.1'}},r=>{let s='';r.on('data',d=>s+=d);r.on('end',()=>{try{res(JSON.parse(s))}catch(e){rej(new Error(s.slice(0,200)))}})}).on('error',rej));}
const titles=[...new Set(Object.values(cites).flat().map(x=>x.t))];
(async()=>{const src={};
for(let i=0;i<titles.length;i+=20){const j=await get({action:'query',prop:'revisions',rvprop:'content',rvslots:'main',titles:titles.slice(i,i+20).join('|')});
 if(!j.query){console.error(JSON.stringify(j).slice(0,300));continue;}for(const p of j.query.pages){if(p.revisions)src[p.title]=p.revisions[0].slots.main.content;}}
const rows=[];const tpls={};
for(const [t,w] of Object.entries(src)){
 const dafs=Object.keys(cites).sort((a,b)=>b.length-a.length).join('|');
 const re=new RegExp('\\{\\{([^{}|]+)\\|'+MAS+'\\|('+dafs+')(?=[|}])\\|?([^{}]*)\\}\\}','g');let m;
 while((m=re.exec(w))){const tpl=m[1].trim();tpls[tpl]=(tpls[tpl]||0)+1;
  if(!/בבלי|גמרא|תלמוד/.test(tpl))continue;
  let before=w.slice(Math.max(0,m.index-260),m.index);
  before=before.replace(/<ref[^>]*>[\s\S]*?(<\/ref>|$)/g,' ').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g,'$1').replace(/'''?/g,'').replace(/\{\{[^}]*\}\}/g,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
  const sent=before.split(/(?<=[.!?:])\s/).slice(-2).join(' ').slice(-200);
  rows.push({t,daf:m[2],amud:(m[3]||'').split('|')[0],ctx:sent.trim()});}}
fs.writeFileSync(process.argv[3],JSON.stringify(rows));
console.log('articles',Object.keys(src).length,'bavli cites',rows.length);console.log(Object.entries(tpls).sort((a,b)=>b[1]-a[1]).slice(0,12).map(x=>x.join(':')).join('  '));})().catch(e=>{console.error(e.message);process.exit(1)});
