'use strict';
const byId = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = v => Number.isFinite(v) ? v.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}) : 'Unknown';
const day = () => new Date().toISOString().slice(0,10);
const short = v => v ? v.slice(0,10) : 'unavailable';
const targetKey='propertyseller-target-percent-v1';
const defaultTarget=10;
let targetPercent=defaultTarget;
function validTarget(n){
 return Number.isFinite(n)&&n>=0.01&&n<=100&&Math.abs(n*100-Math.round(n*100))<0.000001;
}
try{
 const saved=Number(localStorage.getItem(targetKey));
 if(validTarget(saved))targetPercent=saved;
}catch{}
function targetFigures(price,value){
 const points=Math.round(targetPercent*100);
 const priceCents=Math.round(price*100),valueCents=Math.round(value*100);
 const ceiling=value>0?Math.floor(valueCents*points/10000)/100:null;
 const required=price>0?Math.ceil(priceCents*10000/points)/100:null;
 return {ceiling,required,gap:ceiling!==null&&price>0?(Math.round(ceiling*100)-priceCents)/100:null};
}
const targetMoney=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD',minimumFractionDigits:Number.isInteger(n)?0:2,maximumFractionDigits:2});
function targetControl(){
 return '<label class="target-edit">Target % of reference value <input data-target-percent type="number" inputmode="decimal" min="0.01" max="100" step="0.01" required value="'+targetPercent+'"></label>';
}
function updateTarget(input){
 const n=input.valueAsNumber;
 if(!validTarget(n))return;
 targetPercent=n;
 if(input.closest('#filter-target-control')){
  byId('target').checked=true;
  limit=30;
 }
 try{localStorage.setItem(targetKey,String(n));}catch{}
 document.querySelectorAll('[data-target-percent]').forEach(other=>{if(other!==input)other.value=n;});
 if(view==='overview'){
  const summary=targetSummary(propertyCandidates());
  byId('match-count').textContent=summary.count.toLocaleString();
  byId('match-basis').textContent=summary.detail;
  byId('match-pct').textContent=n+'%';
 }else render();
 if(byId('detail').open){
  byId('reviewForm').dispatchEvent(new Event('input'));
  byId('record-score').textContent=score(selected);
  byId('record-factors').textContent=scoreExplanation(selected);
 }
}
function scoreExplanation(p){
 return score(p)===0?'The seller does not currently list the parcel as available.':factors(p).map(([v,t])=>'+'+v+' '+t).join(' · ');
}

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
let data,leads=[],buyers=[],view='overview',limit=30,visible=[],selected;
let notes={};
try {notes=JSON.parse(localStorage.getItem('propertyseller-reviews-v1')||'{}')||{};} catch {}
const review = p => notes[p.id]||{};
function ready(p){
 const n=review(p);
 const cents=v=>Math.round(v*100);
 return n.priceBasis==='contract' && n.valueBasis==='reviewed' && n.rights && n.title && n.permission &&
  n.expires>=day() && [n.price,n.value,n.fee,n.limit].every(v=>Number.isFinite(v)&&v>0) &&
  Number.isFinite(n.costs) && n.costs>=0 && cents(n.price)+cents(n.fee)+cents(n.costs)<=cents(n.limit);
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
 if(reviewedNumbers(n))score.push([atTarget(p)?15:5,'documented price and value']);
 if(ready(p))score.push([20,'contract review complete']);
 return score;
}
function score(p){const c=parcelEvidence(p).catalog;if(c&&!c.available&&!review(p).rights)return 0;return factors(p).reduce((a,r)=>a+r[0],0);}
function parcelEvidence(p){
 const q=data.qualification||{};
 return {catalog:q.catalog?.[p.id],sales:q.oh?.rows?.[p.id],oh:q.oh||{}};
}
function recent(d,days=3){
 const age=Date.now()-Date.parse(d);
 return Number.isFinite(age)&&age>=-86400000&&age<days*86400000;
}
function sellerPropertyType(c){
 return ({'VCNT LOT':'Vacant lot','VCNT LAND':'Vacant land','HOUSE':'House','PUD ATTACHED':'Attached home'})[c?.use]||c?.use||'';
}
function currentAsk(c){return c?.available&&c.ask>0&&recent(c.checked);}
function draftValue(e){return e.sales?.estimate>0&&recent(e.oh.checked,7)?e.sales.estimate:null;}
function reviewedNumbers(n){return n.price>0&&n.value>0&&n.valueBasis!=='screen';}
function draftFor(p){
 const n={...review(p)},e=parcelEvidence(p);
 if(!(n.price>0)&&currentAsk(e.catalog)){n.price=e.catalog.ask;n.priceBasis='asking';n.priceEvidence=e.catalog.url;n.priceDate=e.catalog.checked;}
 if(n.valueBasis==='screen'&&n.valueEvidence){
  delete n.value;delete n.valueEvidence;delete n.valueDate;
 }
 if(!(n.value>0)&&draftValue(e)){n.value=e.sales.estimate;n.valueBasis='screen';n.valueEvidence=p.url;n.valueDate=e.oh.checked;}
 return n;
}
function evidenceSummary(p){
 const e=parcelEvidence(p),c=e.catalog;
 if(c&&!c.available)return c.status||'Seller availability unconfirmed';
 if(currentAsk(c))return 'Seller asks '+money(c.ask);
 if(draftValue(e))return 'Comparable sales · '+money(e.sales.estimate);
 if(p.assessment>0||c?.assessment>0)return 'Tax valuation available';
 return 'Primary record available';
}
function renderQualification(p){
 const {catalog:c,sales:t,oh}=parcelEvidence(p),source=data.sources[p.source];
 const ask=currentAsk(c),assess=c?.assessment||p.assessment;
 const lines=[];
 if(c){
  lines.push('<p><b>'+esc(c.status||'Status unconfirmed')+'</b> · '+esc(c.use||'Use unreported')+' · '+link(c.url,'Seller parcel')+' · checked '+esc(c.checked)+'</p>');
  if(c.ask>0)lines.push('<p>'+ (ask?'Published seller asking price': 'Catalogue price on record')+' <b>'+money(c.ask)+'</b>'+(ask?'':' · availability or freshness needs confirmation')+'</p>');
 }
 if(!ask)lines.push('<p class="small">'+esc(p.route==='Trustee notice'?'The trustee notice gives an auction date. Obtain a price directly from the owner for a pre-auction purchase.':p.route==='HUD REO'?'Check the HUD listing with its case number for an active asking price.':'A current, available seller quote needs confirmation.')+'</p>');
 if(assess>0)lines.push('<p>Tax-roll value <b>'+money(assess)+'</b> · '+(c?.year?esc(c.year):'parcel layer dated '+esc(short(source.edition)))+' · '+link(c?.url||p.url,'Valuation source')+'</p>');
 if(ask&&assess>0)lines.push('<p class="small">Asking price is '+(100*c.ask/assess).toFixed(1)+'% of the tax-roll value.</p>');
 if(t?.lastSale)lines.push('<p>Last recorded transfer <b>'+money(t.lastSale.amount)+'</b> · '+esc(t.lastSale.date)+' · '+link(p.url,'Transfer record')+'</p>');
 if(t?.comps?.length){
  const classified=t.comps.every(comp=>typeof comp[2]==='boolean');
  const same=t.comps.filter(comp=>comp[2]).length;
  const mix=classified?same+' on the same street · '+(t.comps.length-same)+' on nearby streets':t.comps.length+' nearby sales';
  lines.push('<h4>Local closed sales</h4><p>'+ (t.estimate?'Sales-based guide value <b>'+money(t.estimate)+'</b>':'Fewer than three qualifying sales. No guide value yet.')+'<br>'+esc(mix)+' · checked '+esc(oh.checked)+'</p>');
  lines.push('<p class="small">Single-family homes sold in the past year, within 0.75 miles and the same ZIP, within 20% of the living area and 25 years of the build date. Three qualifying same-street sales take priority over surrounding streets. The guide uses the median sale price per ft² × the subject’s '+esc(t.area.toLocaleString())+' ft². Check condition, renovations and sale terms before relying on it.</p>');
  lines.push('<details><summary>Inspect sale evidence ('+t.comps.length+')</summary>'+t.comps.map(([id,miles,sameStreet])=>{
   const s=oh.sales?.[id];return s?'<p>'+link(s.url,s.address)+'<br>'+ (classified?(sameStreet?'Same street':'Nearby street')+' · ':'')+esc(miles)+' mi · sold '+esc(s.date)+' for '+money(s.price)+'<br>'+esc(s.area.toLocaleString())+' ft² · built '+esc(s.year)+' · '+money(s.price/s.area)+'/ft²</p>':'';
  }).join('')+'</details>');
 }else{
  lines.push('<p class="small">No comparable sales are attached to this parcel. A sales-based guide value is unavailable.</p>');
  if(p.source==='landbank')lines.push('<p>'+link('https://www.assessor.shelbycountytn.gov/gis','Check qualified sales on the Shelby County assessor map')+'</p>');
 }
 const brief=matches(p).find(b=>b.kind==='Published brief'&&b.max>0);
 if(brief)lines.push('<p>Published buyer ceiling <b>'+money(brief.max)+'</b> · '+link(brief.url,'Buyer criteria')+'. Confirm budget for this property separately.</p>');
 return '<section class="evidence-board"><h3>Address qualification</h3><div class="small">Matched record '+esc(p.id)+' · '+link(p.url,'Original source')+'</div>'+lines.join('')+'</section>';
}
function basisChoice(name,label,value,options){
 return '<label>'+esc(label)+'<select name="'+name+'">'+options.map(([k,t])=>'<option value="'+k+'" '+(value===k?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
}
function renderQueue(active){
 byId('info').textContent='Search the monitored inventory by address, ZIP or city. Select a record to open its evidence and prefilled deal review.';
 const query=byId('search').value.toLowerCase().trim().split(/\s+/).filter(Boolean);
 const place=byId('market').value;
 const sorted=active.filter(p=>{
  const hay=[p.address,p.zip,p.city,p.state,p.id].join(' ').toLowerCase();
  return (!place||market(p)===place)&&query.every(w=>hay.includes(w));
 }).map(p=>{
  const e=parcelEvidence(p);
  const rank=currentAsk(e.catalog)?4:draftValue(e)?3:e.catalog&&!e.catalog.available?0:p.assessment?2:1;
  return {p,rank};
 }).sort((a,b)=>b.rank-a.rank||a.p.address.localeCompare(b.p.address));
 const issues=data.qualification?.issues||[];
 byId('more').hidden=sorted.length<=limit;
 byId('results').innerHTML=(issues.length?'<p class="panel">'+esc(issues.join(' · '))+'</p>':'')+'<p class="small">'+sorted.length.toLocaleString()+' matching records</p><div class="qrows">'+sorted.slice(0,limit).map(({p})=>'<button class="qrow" data-property="'+esc(p.id)+'"><span><strong>'+esc(p.address)+'</strong><small>'+esc(p.city+', '+p.state+' '+p.zip)+'</small></span><span>'+esc(evidenceSummary(p))+' →</span></button>').join('')+'</div>'+(sorted.length?'':'<p class="empty">No matching record in this scan. Try a street name or ZIP.</p>');
}

const sections = {
 qualify:['Qualification','Qualify an address','Find the seller’s terms, inspect the valuation evidence and complete a deal review.'],
 overview:['Overview','Market overview','Your property pipeline, buyer activity and upcoming sale dates.'],
 leads:['Opportunities','Property opportunities','Find a property, inspect its source and review potential buyers.'],
 buyers:['Investors','Investor directory','Compare published buyer criteria and recorded purchases in each market.'],
 saved:['Shortlist','Your shortlist','Properties saved for closer review on this device.'],
 ready:['Investor offers','Reviewed investor offers','Contracts you have reviewed for assignment rights, timing and buyer budget.'],
 sources:['Sources & markets','Sources and coverage','Check each feed’s last successful retrieval and what it covers.']
};
const routeHelp = [
 ['Trustee notice','A trustee has advertised a sale date.'],
 ['Land bank','Publicly held parcels to check with the seller.'],
 ['HUD REO','HUD-owned homes to check for availability.'],
 ['Foreclosure flag','A parcel record that needs a court docket check.']
];
function comparisonFor(p){
 const e=parcelEvidence(p),c=e.catalog,n=draftFor(p);
 if(c&&!c.available&&!review(p).rights)return null;
 if(n.priceBasis==='asking'&&n.priceEvidence){
  if(!currentAsk(c))return null;
  n.price=c.ask;
 }
 if(!(n.price>0))return null;
 if(n.value>0&&n.valueBasis!=='screen')return {price:n.price,value:n.value,basis:'Reviewed as-is'};
 const comp=draftValue(e);
 if(comp)return {price:n.price,value:comp,basis:'Comparable-sale estimate'};
 const tax=c?.assessment||p.assessment;
 if(tax>0)return {price:n.price,value:tax,basis:'Tax-roll reference',year:c?.year};
 return null;
}
function meetsTarget(pair){
 return Boolean(pair&&targetFigures(pair.price,pair.value).gap>=0);
}
function atTarget(p){return meetsTarget(comparisonFor(p));}
function targetSummary(active){
 let covered=0,vacant=0,lowest=Infinity;
 const byBasis={'Reviewed as-is':0,'Comparable-sale estimate':0,'Tax-roll reference':0};
 for(const p of active){
  const pair=comparisonFor(p);
  if(!pair)continue;
  covered++;
  lowest=Math.min(lowest,Math.ceil(Math.round(pair.price*100)*10000/Math.round(pair.value*100))/100);
  if(meetsTarget(pair)){
   byBasis[pair.basis]++;
   if(['VCNT LOT','VCNT LAND'].includes(parcelEvidence(p).catalog?.use))vacant++;
  }
 }
 const count=Object.values(byBasis).reduce((a,b)=>a+b,0);
 const breakdown=Object.entries(byBasis).filter(([,n])=>n).map(([basis,n])=>n.toLocaleString()+' '+basis.toLowerCase()).join(' · ');
 const detail=count?breakdown+(vacant?' · includes '+vacant+' vacant '+(vacant===1?'parcel':'parcels'):''):covered?'Lowest target that includes a property here is '+lowest+'%.':'No available record has both a usable price and valuation.';
 return {count,covered,detail};
}
function stat(n,label,detail,tab){
 return '<button class="stat" data-go="'+tab+'"><span>'+esc(label)+'</span><strong>'+n.toLocaleString()+'</strong><small>'+esc(detail)+'</small></button>';
}
function pageView(){
 try{
  const owner=window.parent!==window?window.parent:window;
  const name=owner.location.hash.slice(1);
  return Object.hasOwn(sections,name)?name:'overview';
 }catch{return 'overview';}
}
function navigate(tab,filters={}) {
 if(!Object.hasOwn(sections,tab))return;
 view=tab;limit=30;
 try{const owner=window.parent!==window?window.parent:window;owner.history.replaceState(null,'','#'+tab);}catch{}
 byId('search').value='';byId('market').value='';byId('route').value='';byId('target').checked=Boolean(filters.target);
 if(filters.market)options('market',[filters.market],'All markets');
 if(filters.route)options('route',[filters.route],'All opportunity types');
 byId('market').value=filters.market||'';byId('route').value=filters.route||'';
 render();
}
function renderOverview(active){
 const counts=new Map();
 for(const p of active)counts.set(market(p),(counts.get(market(p))||0)+1);
 const markets=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 const marketsHtml=markets.map(([place,n])=>
  '<button class="chart-row" data-go="leads" data-market="'+esc(place)+'"><span class="chart-name">'+esc(place)+'</span><span class="track" aria-hidden="true"><i class="fill" style="width:'+100*n/markets[0][1]+'%"></i></span><span class="count">'+n.toLocaleString()+'</span></button>').join('');
 const notices=active.filter(p=>p.auction).sort((a,b)=>a.auction.localeCompare(b.auction)||a.address.localeCompare(b.address));
 const calendar=notices.slice(0,3).map(p=>{
  const date=new Date(p.auction+'T12:00:00Z');
  return '<button class="notice" data-property="'+esc(p.id)+'"><time datetime="'+esc(p.auction)+'"><small>'+date.toLocaleDateString('en-US',{month:'short',timeZone:'UTC'})+'</small><b>'+date.getUTCDate()+'</b></time><span><strong>'+esc(p.address)+'</strong><small>'+esc(p.city+', '+p.state+' '+p.zip)+'</small></span><span class="arr" aria-hidden="true">→</span></button>';
 }).join('');
 const signals=routeHelp.map(([route,meaning])=>'<button class="signal" data-go="leads" data-route="'+esc(route)+'"><i aria-hidden="true"></i><span><strong>'+esc(route)+'</strong><small>'+esc(meaning)+'</small></span><span class="count">'+active.filter(p=>p.route===route).length.toLocaleString()+'</span></button>').join('');
 const summary=targetSummary(active);
 byId('results').innerHTML='<div class="overview-grid"><section class="sheet"><div class="sheethead"><h2>Records by market</h2><p>Select a market to see its property records.</p></div>'+(marketsHtml||'<p>No active records in this scan.</p>')+'<button class="sheetfooter" data-go="sources">See all monitored markets →</button></section>'+
 '<section class="sheet"><div class="sheethead"><h2>Upcoming trustee sales</h2><p>Advertised dates. Confirm the schedule with the trustee.</p></div>'+(calendar||'<p>No future sale dates in this scan.</p>')+'<button class="sheetfooter" data-go="leads" data-route="Trustee notice">View trustee notices →</button></section>'+
 '<section class="sheet"><div class="sheethead"><h2>What triggered each lead</h2><p>Each record links to the evidence behind it.</p></div>'+signals+'</section>'+
 '<section class="sheet focus"><h2>Your price target</h2>'+targetControl()+'<strong class="ratio" id="match-count">'+summary.count.toLocaleString()+'</strong><p>properties at or below <span id="match-pct">'+targetPercent+'%</span> of the reference value</p><p id="match-basis">'+esc(summary.detail)+'</p><h3>Screening coverage</h3><p>'+summary.covered.toLocaleString()+' of '+active.length.toLocaleString()+' records have a usable price and valuation. Tax-roll and comparable-sale matches need an as-is review.</p><button class="primary" data-go="leads" data-target="true">View target matches →</button> <button class="sheetfooter" data-go="qualify">Qualify an address →</button></section></div>';
}

function propertyCandidates(){return leads.filter(p=>!p.auction||p.auction>=day());}
function options(id,values,all){
 const select=byId(id),old=select.value;
 select.innerHTML='<option value="">'+esc(all)+'</option>'+[...new Set(values)].sort().map(v=>'<option>'+esc(v)+'</option>').join('');
 if(values.includes(old))select.value=old;
}
function render(){
 const active=propertyCandidates(),isBuyer=view==='buyers',isSources=view==='sources';
 const home=view==='overview';
 byId('filter-pct').textContent=targetPercent+'%';
 byId('filter-target-control').hidden=home||isBuyer||isSources||view==='qualify';
 const [crumb,title,subtitle]=sections[view];
 byId('crumb').textContent=crumb;byId('page-title').textContent=title;byId('subtitle').textContent=subtitle;
 document.title=title+' | PropertySeller USA';
 const recorded=buyers.filter(b=>b.kind==='Recorded buyer').length;
 byId('stats').innerHTML=stat(active.length,'Property records',new Set(active.map(market)).size+' markets with records','leads')+
   stat(buyers.length,'Investor prospects',recorded+' repeat buyers','buyers')+
   stat(active.filter(p=>review(p).saved).length,'Shortlisted','Saved on this device','saved')+
   stat(active.filter(ready).length,'Investor offers','Reviewed for assignment','ready');
 byId('stats').hidden=!home;
 document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===view)));
 byId('filters').hidden=home||isSources;byId('export').hidden=home||isSources||view==='qualify';byId('info').hidden=home;
 if(home){visible=[];byId('more').hidden=true;renderOverview(active);return;}
 byId('routelabel').hidden=isBuyer||view==='qualify';byId('targetlabel').hidden=isBuyer||view==='qualify';
 if(isSources){renderSources();return;}
 options('market',(isBuyer?buyers:active).map(market),'All markets');
 if(view==='qualify'){renderQueue(active);return;}
 options('route',active.map(p=>p.route),'All opportunity types');
 let rows=(isBuyer?buyers:active).filter(p=>(!byId('market').value||market(p)===byId('market').value));
 const q=byId('search').value.trim().toLowerCase();
 rows=rows.filter(p=>[p.name,p.address,p.city,p.state,p.zip,...(p.zips||[])].join(' ').toLowerCase().includes(q));
 if(!isBuyer)rows=rows.filter(p=>{
   const n=review(p);
   return (!byId('route').value||p.route===byId('route').value) && (view!=='saved'||n.saved) && (view!=='ready'||ready(p));
 });
 const filterTarget=!isBuyer&&byId('target').checked;
 const pool=rows;
 const ratios=new Map();
 if(filterTarget){
  rows=pool.filter(p=>{
   const pair=comparisonFor(p);
   if(!meetsTarget(pair))return false;
   ratios.set(p.id,pair.price/pair.value);
   return true;
  });
 }
 const scores=new Map();
 if(!isBuyer){
  rows.forEach(p=>scores.set(p.id,score(p)));
  rows.sort((a,b)=>(filterTarget?ratios.get(a.id)-ratios.get(b.id):0)||scores.get(b.id)-scores.get(a.id)||a.address.localeCompare(b.address));
 }
 visible=rows;byId('more').hidden=rows.length<=limit;byId('export').disabled=!rows.length;
 const description={buyers:'Published criteria and observed acquisitions. Confirm current interest and funding.',ready:'Locally reviewed contracts with a current assignment right and a buyer budget covering the entered costs.',saved:'Your shortlist on this device.',leads:'Ranked by research relevance. Open a record for the score breakdown and next check.'};
 byId('info').textContent=rows.length.toLocaleString()+' results · '+(!isBuyer&&byId('target').checked?'Lowest price as a percentage of reference value first. Each row shows the valuation source.':description[view]);
 if(!rows.length&&filterTarget&&pool.length){
  const summary=targetSummary(pool);
  byId('results').innerHTML='<div class="empty">'+esc(summary.covered?'No property in this selection meets '+targetPercent+'%. '+summary.detail:'No property in this selection has both a usable seller price and a reference value. Open a record to review its evidence.')+'</div>';
  return;
 }
 if(!rows.length){byId('results').innerHTML='<div class="empty">'+({saved:'Open a property and choose “Save to shortlist”.',ready:'No reviewed contracts match. Open a property to record its price, value, buyer budget and verified contract rights.'}[view]||'No records meet these filters. Try another market or review the source coverage.')+'</div>';return;}
 if(isBuyer){byId('results').innerHTML='<div class="cards">'+rows.slice(0,limit).map(b=>'<article class="card"><small>'+esc(b.kind)+'</small><h3>'+esc(b.name)+'</h3><p>'+esc(b.city+', '+b.state)+'</p><p>'+esc(b.note||((b.count||0)+' parcels acquired across '+b.dates+' dates. Median recorded price '+money(b.median)+'. Latest acquisition '+b.latest+'.'))+'</p>'+link(b.url,'Buyer evidence')+'</article>').join('')+'</div>';return;}
 byId('results').innerHTML='<table><thead><tr><th>Property</th><th>Evidence</th><th>Price / value</th><th>Priority</th></tr></thead><tbody>'+rows.slice(0,limit).map(p=>{
 const n=draftFor(p),c=parcelEvidence(p).catalog,pair=comparisonFor(p);
 const t=targetFigures(pair?.price??n.price,pair?.value??n.value);
 const display=pair?targetMoney(pair.price)+' / '+targetMoney(pair.value):(c&&!c.available?esc(c.status):n.price>0?'Price '+targetMoney(n.price):'Price unavailable');
 const basis=pair?'<small>'+esc(pair.basis)+(pair.year?' ('+esc(pair.year)+')':'')+' · '+(100*pair.price/pair.value).toFixed(2)+'%</small>':'';
 const hint=t.ceiling!==null?'Target ceiling '+targetMoney(t.ceiling):t.required!==null?'Needs as-is value of '+targetMoney(t.required):'';
 return '<tr><td><button class="rowlink" data-property="'+esc(p.id)+'">'+esc(p.address)+'</button><small>'+esc([p.city+', '+p.state+' '+p.zip,sellerPropertyType(c)].filter(Boolean).join(' · '))+'</small></td><td><span class="tag">'+esc(p.route)+'</span>'+(p.auction?'<small>Advertised '+esc(p.auction)+'</small>':'')+'</td><td>'+display+basis+(hint?'<small>'+esc(hint)+'</small>':'')+'</td><td class="score">'+scores.get(p.id)+'</td></tr>';}).join('')+'</tbody></table>';
}
function renderSources(){
 byId('more').hidden=true;byId('info').textContent='Last scan '+short(data.checked)+'. The publisher’s edition can predate retrieval.';
 byId('results').innerHTML='<div class="cards">'+Object.values(data.sources).map(s=>'<article class="card"><small>'+esc(s.status)+'</small><h3>'+esc(s.name)+'</h3><p>'+s.rows.length+' records · last successful scan '+esc(short(s.success))+' · publisher edition '+esc(short(s.edition))+'</p>'+(s.issue?'<p>'+esc(s.issue)+'. Retained evidence may be incomplete or out of date.</p>':'')+link(s.url,'Source')+'</article>').join('')+'</div><h3 class="sub">Market coverage</h3><div class="cards">'+coverage.map(([city,state,note,url])=>'<article class="card"><h3>'+esc(city+', '+state)+'</h3><p>'+esc(note)+'</p>'+link(url,'Market reference')+'</article>').join('')+'</div>';
}
const fields={price:'Seller / contract price ($)',value:'As-is value or screening estimate ($)',fee:'Proposed assignment fee ($)',costs:'Other buyer closing costs ($)',limit:'Confirmed buyer budget ($, optional for screening)'};
function openRecord(p){
 selected=p;const n=draftFor(p),s=data.sources[p.source],m=matches(p);
 byId('body').innerHTML='<h2 id="recordtitle">'+esc(p.address)+'</h2><p>'+esc(p.city+', '+p.state+' '+p.zip)+'</p>'+renderQualification(p)+'<div class="panel stack"><p><b>'+esc(p.route)+'</b> · '+esc(p.id)+'</p><p>'+esc(nextStep[p.route])+'</p><p>'+link(p.url,'Original record')+(refs[p.route]?' · '+link(...refs[p.route]):'')+'</p><p class="small">Last retrieved '+esc(short(s.success))+' · publisher edition '+esc(short(s.edition))+'. '+esc(p.auction?'Advertised sale '+p.auction+'. ':'')+esc(p.assessment?'Tax market value '+money(p.assessment)+'. ':'')+'</p></div><h3 class="sub">Why it ranks <span id="record-score">'+score(p)+'</span></h3><p class="small" id="record-factors">'+esc(scoreExplanation(p))+'</p><h3 class="sub">Potential buyers in this geography</h3><p class="small">'+(m.length?m.slice(0,8).map(b=>link(b.url,b.name)).join(' · '):'No matching buyer evidence yet.')+'</p><h3 class="sub">Deal review</h3><p class="small">Enter amounts from your evidence. Use an as-is valuation and a buyer budget inclusive of your fee and buyer closing costs. Reviews stay in this browser.</p><div class="record-target">'+targetControl()+'</div><form id="reviewForm"><p id="calc" aria-live="polite"></p><div class="panel grid">'+Object.entries(fields).map(([key,title])=>'<label>'+esc(title)+'<input type="number" step="0.01" min="'+(['fee','costs'].includes(key)?'0':'0.01')+'" name="'+key+'" value="'+esc(n[key]??'')+'"></label>').join('')+basisChoice('priceBasis','Price evidence',n.priceBasis||'entered',[['entered','Manually entered seller terms'],['asking','Published asking price'],['contract','Signed contract price']])+basisChoice('valueBasis','Valuation evidence',n.valueBasis||'reviewed',[['reviewed','Independently reviewed as-is value'],['screen','Preliminary comparable-sale estimate']])+'<label>Contract right expires on<input type="date" name="expires" value="'+esc(n.expires||'')+'"></label></div><label>Evidence reference or review notes<input style="width:100%" name="reference" maxlength="700" value="'+esc(n.reference||'')+'"></label><div class="checks">'+[['saved','Save to shortlist'],['rights','Signed purchase agreement permits assignment'],['title','Title, deadlines and seller payoff reviewed'],['permission','Required consents, disclosures and marketing rights confirmed']].map(([key,title])=>'<label><input type="checkbox" name="'+key+'" '+(n[key]?'checked':'')+'> '+esc(title)+'</label>').join('')+'</div><button class="primary">Save review</button><span id="formmsg" role="status"></span></form>';
 const f=byId('reviewForm');
 const evidenceNote=document.createElement('p');evidenceNote.className='small';
 evidenceNote.innerHTML=[n.priceEvidence?'Price source '+link(n.priceEvidence,short(n.priceDate)):'',n.valueEvidence?'Valuation source '+link(n.valueEvidence,short(n.valueDate)):''].filter(Boolean).join(' · ');
 f.prepend(evidenceNote);
 function calc(){
  const values=new FormData(f);
  const amount=k=>values.get(k)===''?NaN:Number(values.get(k));
  const price=amount('price'),value=amount('value');
  const {ceiling,required,gap}=targetFigures(price,value);
  const lines=[];
  if(ceiling!==null)lines.push(targetPercent+'% price ceiling '+targetMoney(ceiling)+(values.get('valueBasis')==='screen'?' (preliminary estimate)':'')+'.');
  if(required!==null)lines.push('Minimum as-is value needed at this price '+targetMoney(required)+'.');
  if(gap!==null){
   lines.push('Price is '+(100*price/value).toFixed(2)+'% of value.');
   lines.push(gap===0?'Price is exactly at target.':targetMoney(Math.abs(gap))+(gap<0?' above':' below')+' the target ceiling.');
  }
  const taxValue=parcelEvidence(p).catalog?.assessment||p.assessment;
  if(ceiling===null&&taxValue>0)lines.push('Tax-roll reference only: '+targetPercent+'% of '+money(taxValue)+' is '+targetMoney(targetFigures(null,taxValue).ceiling)+'. Use an independently supported as-is value to review this screening result.');
  const room=amount('limit')-price-amount('fee')-amount('costs');
  const maxFee=amount('limit')-price-amount('costs');
  if(Number.isFinite(maxFee))lines.push(maxFee>0?'Maximum assignment fee within this buyer budget '+targetMoney(maxFee)+'.':'This buyer budget leaves no room for a positive assignment fee.');
  if(Number.isFinite(room))lines.push('Remaining purchase budget '+targetMoney(room)+'.');
  byId('calc').textContent=lines.join(' ');
 }
 f.oninput=calc;calc();
 f.onsubmit=e=>{e.preventDefault();const values=new FormData(f),next={};Object.keys(fields).forEach(k=>{if(values.get(k)!=='')next[k]=Number(values.get(k));});['rights','title','permission','saved'].forEach(k=>next[k]=values.has(k));next.expires=values.get('expires');next.reference=values.get('reference').trim();
 next.priceBasis=values.get('priceBasis');next.valueBasis=values.get('valueBasis');
 for(const k of ['price','value']){
  if(next[k]===n[k]&&next[k+'Basis']===n[k+'Basis']&&n[k+'Evidence']){
   next[k+'Evidence']=n[k+'Evidence'];next[k+'Date']=n[k+'Date'];
  }
 }
 notes[p.id]=next;
 try{localStorage.setItem('propertyseller-reviews-v1',JSON.stringify(notes));byId('formmsg').textContent=' Saved on this device.';}catch{byId('formmsg').textContent=' Browser storage unavailable. Changes last for this session.';}render();};
 if(!byId('detail').open)byId('detail').showModal();
}
function exportCsv(){
 let header,values;
 if(view==='buyers'){header=['Name','Market','Evidence type','Last recorded purchase','Source'];values=visible.map(b=>[b.name,market(b),b.kind,b.latest,b.url]);}
 else{header=['Address','City','State','ZIP','Evidence','Priority','Seller / contract price','Price basis','As-is value / estimate','Value basis','Assignment fee','Buyer closing costs','Buyer budget','Target percent','Screen price','Screen reference value','Screen valuation basis','Target price ceiling','Minimum as-is value needed','Room below ceiling','Assignment review','Source','Seller property type'];values=visible.map(p=>{const n=draftFor(p),pair=comparisonFor(p);const t=targetFigures(pair?.price??n.price,pair?.value??n.value);return [p.address,p.city,p.state,p.zip,p.route,score(p),n.price,n.priceBasis,n.value,n.valueBasis,n.fee,n.costs,n.limit,targetPercent,pair?.price,pair?.value,pair?.basis,t.ceiling,t.required,t.gap,ready(p)?'Reviewed':'Research only',p.url,sellerPropertyType(parcelEvidence(p).catalog)];});}
 const cell=v=>{let s=String(v??'');if(typeof v!=='number'&&/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 const url=URL.createObjectURL(new Blob(['\ufeff'+[header,...values].map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='propertyseller-'+view+'-'+day()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function start(){
 try{const inline=byId('embedded');if(inline)data=JSON.parse(inline.textContent);else{
  const endpoints=location.hostname.endsWith('.vercel.app')?['https://raw.githubusercontent.com/mikeforshaw/properrtysellerUSA/main/public/data/snapshot.json','data/snapshot.json']:['data/snapshot.json'];
  for(const endpoint of endpoints){
   try{const response=await fetch(endpoint,{cache:'no-cache',signal:AbortSignal.timeout(10000)});if(!response.ok)continue;
    const candidate=await response.json();if(candidate.sources&&Array.isArray(candidate.briefs)){data=candidate;break;}
   }catch{}
  }
  if(!data)throw Error('Snapshot unavailable');
 }
 Object.entries(data.sources).forEach(([key,s])=>{if(key!=='investors')leads.push(...s.rows.map(p=>({...p,source:key})));});
 buyers=[...data.briefs,...data.sources.investors.rows];const problems=Object.values(data.sources).filter(s=>s.status!=='Retrieved').length;
 const qualificationIssues=data.qualification?.issues?.length||0;
 byId('stamp').textContent='Scan '+short(data.checked)+(qualificationIssues?' · '+qualificationIssues+' qualification issues':'')+(problems?' · '+problems+' feeds need review':' · all feeds retrieved')+(Date.now()-Date.parse(data.checked)>172800000?' · snapshot overdue':'');
 document.addEventListener('click',event=>{
  const button=event.target.closest('button[data-tab],button[data-go]');
  if(!button)return;
  navigate(button.dataset.tab||button.dataset.go,button.dataset);
  window.scrollTo(0,0);
 });
 byId('filter-target-control').innerHTML=targetControl();
 document.addEventListener('input',e=>{if(e.target.matches('[data-target-percent]'))updateTarget(e.target);});
 document.addEventListener('focusout',e=>{if(e.target.matches('[data-target-percent]')&&!validTarget(e.target.valueAsNumber))e.target.value=targetPercent;});
 byId('filters').oninput=e=>{if(!e.target.matches('[data-target-percent]')){limit=30;render();}};byId('more').onclick=()=>{limit+=30;render();};
 byId('results').onclick=e=>{const button=e.target.closest('[data-property]');if(button)openRecord(leads.find(p=>p.id===button.dataset.property));};
 byId('export').onclick=exportCsv;byId('close').onclick=()=>byId('detail').close();view=pageView();render();
 }catch(e){byId('info').hidden=false;byId('info').textContent='The research snapshot could not be loaded. Reload the hosted dashboard or open the standalone edition.';byId('stamp').textContent='Snapshot unavailable';}
}
start();
