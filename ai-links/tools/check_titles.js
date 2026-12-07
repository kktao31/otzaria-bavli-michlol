'use strict';const https=require('https');const titles=process.argv.slice(2).join(' ').split('|').map(s=>s.trim()).filter(Boolean);
function get(p){const u='https://www.hamichlol.org.il/w/api.php?'+new URLSearchParams({format:'json',formatversion:'2',...p});return new Promise((res,rej)=>https.get(u,{headers:{'User-Agent':'bavli-michlol-build/0.1'}},r=>{let s='';r.on('data',d=>s+=d);r.on('end',()=>res(JSON.parse(s)))}).on('error',rej));}
(async()=>{for(let i=0;i<titles.length;i+=25){const j=await get({action:'query',redirects:'1',prop:'pageprops',titles:titles.slice(i,i+25).join('|')});
 if(!j.query){console.log('ERR',JSON.stringify(j).slice(0,200));continue;}
 (j.query.redirects||[]).forEach(r=>console.log('REDIR',r.from,'->',r.to));
 for(const p of j.query.pages){if(p.missing)console.log('MISSING',p.title);else if(p.pageprops&&'disambiguation' in p.pageprops)console.log('DISAMBIG',p.title);}}})();
