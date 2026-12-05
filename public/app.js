'use strict';
const byId = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = v => Number.isFinite(v) ? v.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}) : 'Unknown';
const day = () => new Date().toISOString().slice(0,10);
const short = v => v ? v.slice(0,10) : 'unavailable';
function link(url,label) {
  try {const u=new URL(url); if(u.protocol==='https:')return '<a rel="noopener noreferrer" target="_blank" href="'+esc(u.href)+'">'+esc(label)+' ↗</a>';} catch {}
  return esc(label);
}
const coverage=[
 ['Memphis','TN','Shelby County trustee notices, land-bank parcels and HUD. Pilot ZIPs 38109 and 38114.','https://public-sctn.epropertyplus.com/landmgmtpub/app/base/propertySearch'],
 ['Cleveland','OH','City foreclosure flags, recorded corporate acquisitions and HUD. Verify a filing with the county.','https://cuyahogacounty.gov/sheriff/civil/foreclosure-sales'],
 ['Birmingham','AL','HUD scan and a published buyer brief. County notices require a manual check.','https://www.alabamamessenger.com/about-us/'],
 ['Dallas–Fort Worth','TX','HUD scan in Dallas and Fort Worth. Regional buyer brief and county notices.','https://dallascounty.org/government/county-clerk/recording/foreclosures.php'],
 ['Toledo','OH','HUD scan and county sheriff sale reference.','https://lucascountysheriff.org/resources/sheriffs-sales'],
 ['Columbus','OH','HUD scan and county sheriff sale reference.','https://sheriff.franklincountyohio.gov/Services/Real-Estate-Sales'],
 ['St. Louis / Kansas City','MO','HUD scan inside the named Missouri cities. Additional legal notices require review.','https://www.mopublicnotices.com/'],
 ['Indianapolis','IN','HUD scan and county sheriff sale reference.','https://www.indy.gov/activity/sheriff-real-estate-sales']
];
const nextStep={
 'Land bank':'Check the official land-bank catalogue for availability, building condition, purchase process and resale terms.',
 'HUD REO':'Confirm current listing status, eligible bidders and contract restrictions with HUD or its listing broker.',
 'Trustee notice':'Confirm the case and sale date with the trustee. An advertised auction gives no purchase or assignment rights.',
 'Foreclosure flag':'Check the court docket, current owner and sale status. The city flag alone supplies no auction date.'
};
const refs={'Land bank':['https://public-sctn.epropertyplus.com/landmgmtpub/app/base/propertySearch','Land-bank catalogue'],'HUD REO':['https://www.hudhomestore.gov/','HUD listings'],'Foreclosure flag':['https://cuyahogacounty.gov/sheriff/civil/foreclosure-sales','County foreclosure sales']};
let data,leads=[],buyers=[],view='leads',limit=30,visible=[],selected;
let notes={};
try {notes=JSON.parse(localStorage.getItem('propertyseller-reviews-v1')||'{}')||{};} catch {}
const review = p => notes[p.id]||{};
function ready(p){
 const n=review(p);
 return n.rights && n.title && n.permission && n.expires>=day() && n.price>0 && n.value>0 && Number.isFinite(n.fee) && Number.isFinite(n.costs) && n.limit>0 && n.price+n.fee+n.costs<=n.limit;
}
function market(p){return ['Memphis','Cordova','Bartlett','Arlington','Collierville','Germantown','Millington','Lakeland','Eads'].includes(p.city)&&p.state==='TN'?'Memphis':(['Fort Worth','Dallas'].includes(p.city)&&p.state==='TX'?'Dallas–Fort Worth':p.city);}
function matches(p){return buyers.filter(b=>b.state===p.state && market(p)===market(b) && (!b.zips.length || b.zips.includes(p.zip)));}
function factors(p){
 const m=matches(p),n=review(p),s=data.sources[p.source],score=[];
 score.push([{'Land bank':10,'Trustee notice':20,'HUD REO':12,'Foreclosure flag':12}[p.route]||0,'source type']);
 if(['38109','38114'].includes(p.zip))score.push([20,'pilot ZIP']);
 if(m.some(b=>b.kind==='Published brief'))score.push([15,'published buyer geography']);
 if(m.some(b=>b.kind==='Recorded buyer'))score.push([10,'recorded buyer geography']);
 if(s.status==='Retrieved' && Date.now()-Date.parse(s.success)<172800000)score.push([5,'recent retrieval']);
 if(n.price>0 && n.value>0)score.push([n.price/n.value<=0.1?15:5,'documented price and value']);
 if(ready(p))score.push([20,'contract review complete']);
 return score;
}
function score(p){return factors(p).reduce((a,r)=>a+r[0],0);}
function stat(n,label){return '<div class="stat"><strong>'+n.toLocaleString()+'</strong><span>'+label+'</span></div>';}
function propertyCandidates(){return leads.filter(p=>!p.auction||p.auction>=day());}
function options(id,values,all){
 const select=byId(id),old=select.value;
 select.innerHTML='<option value="">'+esc(all)+'</option>'+[...new Set(values)].sort().map(v=>'<option>'+esc(v)+'</option>').join('');
 if(values.includes(old))select.value=old;
}
function render(){
 const active=propertyCandidates(),isBuyer=view==='buyers',isSources=view==='sources';
 byId('stats').innerHTML=stat(active.length,'Property records')+stat(buyers.length,'Investor prospects')+stat(active.filter(p=>review(p).saved).length,'Shortlisted')+stat(active.filter(ready).length,'Reviewed investor offers');
 document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===view)));
 byId('filters').hidden=isSources;byId('export').hidden=isSources;
 byId('routelabel').hidden=isBuyer;byId('targetlabel').hidden=isBuyer;
 if(isSources){renderSources();return;}
 options('market',(isBuyer?buyers:active).map(market),'All markets');
 options('route',active.map(p=>p.route),'All opportunity types');
 let rows=(isBuyer?buyers:active).filter(p=>(!byId('market').value||market(p)===byId('market').value));
 const q=byId('search').value.trim().toLowerCase();
 rows=rows.filter(p=>[p.name,p.address,p.city,p.state,p.zip,...(p.zips||[])].join(' ').toLowerCase().includes(q));
 if(!isBuyer)rows=rows.filter(p=>{
   const n=review(p);
   return (!byId('route').value||p.route===byId('route').value) && (view!=='saved'||n.saved) && (view!=='ready'||ready(p)) && (!byId('target').checked||(n.price>0 && n.value>0 && n.price/n.value<=0.1));
 });
 const scores=new Map();
 if(!isBuyer){rows.forEach(p=>scores.set(p.id,score(p)));rows.sort((a,b)=>scores.get(b.id)-scores.get(a.id)||a.address.localeCompare(b.address));}
 visible=rows;byId('more').hidden=rows.length<=limit;byId('export').disabled=!rows.length;
 const description={buyers:'Published criteria and observed acquisitions. Confirm current interest and funding.',ready:'Locally reviewed contracts with a current assignment right and a buyer budget covering the entered costs.',saved:'Your shortlist on this device.',leads:'Ranked by research relevance. Open a record for the score breakdown and next check.'};
 byId('info').textContent=rows.length.toLocaleString()+' results · '+description[view];
 if(!rows.length){byId('results').innerHTML='<div class="empty">'+({saved:'Open a property and choose “Save to shortlist”.',ready:'No reviewed contracts match. Open a property to record its price, value, buyer budget and verified contract rights.'}[view]||'No records meet these filters. Try another market or review the source coverage.')+'</div>';return;}
 if(isBuyer){byId('results').innerHTML='<div class="cards">'+rows.slice(0,limit).map(b=>'<article class="card"><small>'+esc(b.kind)+'</small><h3>'+esc(b.name)+'</h3><p>'+esc(b.city+', '+b.state)+'</p><p>'+esc(b.note||((b.count||0)+' parcels acquired across '+b.dates+' dates. Median recorded price '+money(b.median)+'. Latest acquisition '+b.latest+'.'))+'</p>'+link(b.url,'Buyer evidence')+'</article>').join('')+'</div>';return;}
 byId('results').innerHTML='<table><thead><tr><th>Property</th><th>Evidence</th><th>Price / value</th><th>Priority</th></tr></thead><tbody>'+rows.slice(0,limit).map(p=>{
 const n=review(p);return '<tr><td><button class="rowlink" data-property="'+esc(p.id)+'">'+esc(p.address)+'</button><small>'+esc(p.city+', '+p.state+' '+p.zip)+'</small></td><td><span class="tag">'+esc(p.route)+'</span>'+(p.auction?'<small>Advertised '+esc(p.auction)+'</small>':'')+'</td><td>'+(n.value>0&&n.price>0?(100*n.price/n.value).toFixed(1)+'%':'Unverified')+'</td><td class="score">'+scores.get(p.id)+'</td></tr>';}).join('')+'</tbody></table>';
}
function renderSources(){
 byId('more').hidden=true;byId('info').textContent='Last scan '+short(data.checked)+'. The publisher’s edition can predate retrieval.';
 byId('results').innerHTML='<div class="cards">'+Object.values(data.sources).map(s=>'<article class="card"><small>'+esc(s.status)+'</small><h3>'+esc(s.name)+'</h3><p>'+s.rows.length+' records · last successful scan '+esc(short(s.success))+' · publisher edition '+esc(short(s.edition))+'</p>'+(s.issue?'<p>'+esc(s.issue)+'. Retained evidence may be incomplete or out of date.</p>':'')+link(s.url,'Source')+'</article>').join('')+'</div><h3 class="sub">Market coverage</h3><div class="cards">'+coverage.map(([city,state,note,url])=>'<article class="card"><h3>'+esc(city+', '+state)+'</h3><p>'+esc(note)+'</p>'+link(url,'Market reference')+'</article>').join('')+'</div>';
}
const fields={price:'Seller / contract price ($)',value:'Supported as-is value ($)',fee:'Proposed assignment fee ($)',costs:'Other buyer closing costs ($)',limit:'Confirmed buyer purchase budget ($)'};
function openRecord(p){
 selected=p;const n=review(p),s=data.sources[p.source],m=matches(p);
 byId('body').innerHTML='<h2>'+esc(p.address)+'</h2><p>'+esc(p.city+', '+p.state+' '+p.zip)+'</p><div class="panel stack"><p><b>'+esc(p.route)+'</b> · '+esc(p.id)+'</p><p>'+esc(nextStep[p.route])+'</p><p>'+link(p.url,'Original record')+(refs[p.route]?' · '+link(...refs[p.route]):'')+'</p><p class="small">Last retrieved '+esc(short(s.success))+' · publisher edition '+esc(short(s.edition))+'. '+esc(p.auction?'Advertised sale '+p.auction+'. ':'')+esc(p.assessment?'Tax market value '+money(p.assessment)+'. ':'')+'</p></div><h3 class="sub">Why it ranks '+score(p)+'</h3><p class="small">'+esc(factors(p).map(([v,t])=>'+'+v+' '+t).join(' · '))+'</p><h3 class="sub">Potential buyers in this geography</h3><p class="small">'+(m.length?m.slice(0,8).map(b=>link(b.url,b.name)).join(' · '):'No matching buyer evidence yet.')+'</p><h3 class="sub">Deal review</h3><p class="small">Enter amounts from your evidence. Use an as-is valuation and a buyer budget inclusive of your fee and buyer closing costs. Reviews stay in this browser.</p><form id="reviewForm"><div class="panel grid">'+Object.entries(fields).map(([key,title])=>'<label>'+esc(title)+'<input type="number" step="0.01" min="'+(['fee','costs'].includes(key)?'0':'0.01')+'" name="'+key+'" value="'+esc(n[key]??'')+'"></label>').join('')+'<label>Contract right expires on<input type="date" name="expires" value="'+esc(n.expires||'')+'"></label></div><label>Evidence reference or review notes<input style="width:100%" name="reference" maxlength="700" value="'+esc(n.reference||'')+'"></label><div class="checks">'+[['saved','Save to shortlist'],['rights','Signed purchase agreement permits assignment'],['title','Title, deadlines and seller payoff reviewed'],['permission','Required consents, disclosures and marketing rights confirmed']].map(([key,title])=>'<label><input type="checkbox" name="'+key+'" '+(n[key]?'checked':'')+'> '+esc(title)+'</label>').join('')+'</div><p id="calc"></p><button class="primary">Save review</button><span id="formmsg" role="status"></span></form>';
 const f=byId('reviewForm');
 function calc(){const values=new FormData(f);const amount=k=>values.get(k)===''?NaN:Number(values.get(k));const pct=amount('price')/amount('value')*100;const room=amount('limit')-amount('price')-amount('fee')-amount('costs');byId('calc').textContent=(Number.isFinite(pct)?'Price / as-is value '+pct.toFixed(1)+'%. ':'')+(Number.isFinite(room)?'Remaining purchase budget '+money(room)+'.':'');}
 f.oninput=calc;calc();
 f.onsubmit=e=>{e.preventDefault();const values=new FormData(f),next={};Object.keys(fields).forEach(k=>{if(values.get(k)!=='')next[k]=Number(values.get(k));});['rights','title','permission','saved'].forEach(k=>next[k]=values.has(k));next.expires=values.get('expires');next.reference=values.get('reference').trim();notes[p.id]=next;
 try{localStorage.setItem('propertyseller-reviews-v1',JSON.stringify(notes));byId('formmsg').textContent=' Saved on this device.';}catch{byId('formmsg').textContent=' Browser storage unavailable. Changes last for this session.';}render();};
 if(!byId('detail').open)byId('detail').showModal();
}
function exportCsv(){
 let header,values;
 if(view==='buyers'){header=['Name','Market','Evidence type','Last recorded purchase','Source'];values=visible.map(b=>[b.name,market(b),b.kind,b.latest,b.url]);}
 else{header=['Address','City','State','ZIP','Evidence','Priority','Contract price','As-is value','Assignment fee','Buyer closing costs','Buyer budget','Assignment review','Source'];values=visible.map(p=>{const n=review(p);return [p.address,p.city,p.state,p.zip,p.route,score(p),n.price,n.value,n.fee,n.costs,n.limit,ready(p)?'Reviewed':'Research only',p.url];});}
 const cell=v=>{let s=String(v??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 const url=URL.createObjectURL(new Blob(['\ufeff'+[header,...values].map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='propertyseller-'+view+'-'+day()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function start(){
 try{const inline=byId('embedded');if(inline)data=JSON.parse(inline.textContent);else{const response=await fetch('data/snapshot.json',{cache:'no-cache'});if(!response.ok)throw Error('Snapshot unavailable');data=await response.json();}
 Object.entries(data.sources).forEach(([key,s])=>{if(key!=='investors')leads.push(...s.rows.map(p=>({...p,source:key})));});
 buyers=[...data.briefs,...data.sources.investors.rows];const problems=Object.values(data.sources).filter(s=>s.status!=='Retrieved').length;
 byId('stamp').textContent='Scan '+short(data.checked)+(problems?' · '+problems+' feeds need review':' · all feeds retrieved')+(Date.now()-Date.parse(data.checked)>172800000?' · snapshot overdue':'');
 document.querySelector('nav').onclick=e=>{if(!e.target.dataset.tab)return;view=e.target.dataset.tab;limit=30;byId('search').value='';byId('market').value='';byId('route').value='';byId('target').checked=false;render();};
 byId('filters').oninput=()=>{limit=30;render();};byId('more').onclick=()=>{limit+=30;render();};
 byId('results').onclick=e=>{const button=e.target.closest('[data-property]');if(button)openRecord(leads.find(p=>p.id===button.dataset.property));};
 byId('export').onclick=exportCsv;byId('close').onclick=()=>byId('detail').close();render();
 }catch(e){byId('info').textContent='The research snapshot could not be loaded. Reload the hosted dashboard or open the standalone edition.';byId('stamp').textContent='Snapshot unavailable';}
}
start();
