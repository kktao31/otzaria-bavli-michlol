'use strict';
const https=require('https');process.env.NODE_TLS_REJECT_UNAUTHORIZED='1';
// ערכי מכלול שמצטטים את הדפים (חיפוש insource בתבנית המקור).
// node ai-links/tools/cites.js work/cites.json <מסכת> <דף> <דף> ...   (למשל: ברכות יב יג יד)
const MAS=process.argv[3];const dafs=process.argv.slice(4);
function get(params){const u='https://www.hamichlol.org.il/w/api.php?'+new URLSearchParams({format:'json',...params});
 return new Promise((res,rej)=>https.get(u,{headers:{'User-Agent':'bavli-michlol-build/0.1'}},r=>{let s='';r.on('data',d=>s+=d);r.on('end',()=>{try{res(JSON.parse(s))}catch(e){rej(new Error(s.slice(0,200)))}})}).on('error',rej));}
(async()=>{const out={};
for(const d of dafs){let off=0;out[d]=[];
 while(true){const j=await get({action:'query',list:'search',srlimit:'500',sroffset:String(off),srnamespace:'0',srprop:'snippet',srsearch:`insource:"${MAS}|${d}"`});
  const r=(j.query&&j.query.search)||[];for(const x of r)out[d].push({t:x.title,s:x.snippet.replace(/<[^>]+>/g,'').replace(/\s+/g,' ')});
  if(!j.continue||!r.length)break;off=j.continue.sroffset;}
 console.error(d,out[d].length);}
require('fs').writeFileSync(process.argv[2],JSON.stringify(out));})().catch(e=>{console.error(e.message);process.exit(1)});
