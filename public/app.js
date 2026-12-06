'use strict';
const byId = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = v => Number.isFinite(v) ? v.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}) : 'Unknown';
const day = () => new Date().toISOString().slice(0,10);
const short = v => v ? v.slice(0,10) : 'unavailable';
const targetMoney=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD',minimumFractionDigits:Number.isInteger(n)?0:2,maximumFractionDigits:2});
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
 'Wholesale listing':'Confirm the full address, advertised price, repair scope, contract holder and permission for a further assignment.',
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
function matchQuality(p,b){
 // 'full': all criteria the brief specifies are met
 // 'partial': geography matches but a criterion field is unknown or borderline
 // 'none': a known criterion is clearly not met
 const c=parcelEvidence(p).catalog;
 const propType=c?sellerPropertyType(c):p.propertyType||'';
 // beds check
 if(b.beds){
  const propBeds=c?.beds||p.beds;
  if(propBeds>0&&propBeds<b.beds)return 'none';
  if(!(propBeds>0))return 'partial'; // unknown
 }
 // sqft check (b.sqftMin)
 if(b.sqftMin){
  const propSqft=c?.area||p.sqft;
  if(propSqft>0&&propSqft<b.sqftMin)return 'none';
  if(!(propSqft>0))return 'partial';
 }
 // year built check (b.yearMin)
 if(b.yearMin){
  const propYear=c?.year||p.year;
  if(propYear>0&&propYear<b.yearMin)return 'none';
  if(!(propYear>0))return 'partial';
 }
 return 'full';
}
function markupHealth(p){
 const n=review(p);
 let price=0,value=0;
 if(n.price>0&&n.value>0&&n.valueBasis!=='screen'){price=n.price;value=n.value;}
 else{
  const e=parcelEvidence(p);
  const c=e.catalog;
  const catalogAsk=currentAsk(c)?c.ask:0;
  const salesEst=draftValue(e)||0;
  price=catalogAsk||n.price||0;
  value=salesEst||n.value||0;
 }
 if(!(price>0&&value>0))return 'unknown';
 const fee=value-price; // gross fee room
 const threshold=Math.min(price*0.10,5000);
 if(fee>=threshold)return 'healthy';
 if(fee>0)return 'thin';
 return 'thin'; // zero or negative room
}
function factors(p){
 const m=matches(p),n=review(p),s=data.sources[p.source],score=[];
 const c=parcelEvidence(p).catalog;
 score.push([{'Land bank':10,'Trustee notice':20,'HUD REO':12,'Foreclosure flag':12}[p.route]||0,'source type']);
 if(['38109','38114'].includes(p.zip))score.push([20,'pilot ZIP']);
 // buyer geography with match quality
 const publishedBuyers=m.filter(b=>b.kind==='Published brief');
 if(publishedBuyers.length){
  const best=publishedBuyers.map(b=>matchQuality(p,b));
  if(best.some(q=>q==='full'))score.push([15,'published buyer geography']);
  else if(best.some(q=>q==='partial'))score.push([8,'partial buyer match']);
  // 'none' contributes 0
 }
 if(m.some(b=>b.kind==='Recorded buyer'))score.push([10,'recorded buyer geography']);
 if(s.status==='Retrieved' && Date.now()-Date.parse(s.success)<172800000)score.push([5,'recent retrieval']);
 if(reviewedNumbers(n))score.push([5,'documented price and value']);
 if(ready(p))score.push([20,'contract review complete']);
 // markup health bonus
 if(markupHealth(p)==='healthy')score.push([10,'healthy markup']);
 // penalties
 const propType=sellerPropertyType(c)||p.propertyType||'';
 if(propType==='Vacant lot'||propType==='Vacant land')score.push([-10,'vacant lot']);
 if(s.success&&Date.now()-Date.parse(s.success)>604800000)score.push([-5,'stale source']);
 if(!p.zip||p.zip.length<5)score.push([-5,'no ZIP']);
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
 const listing=p.source==='wholesale'&&data.sources.wholesale?.status==='Retrieved'&&recent(data.sources.wholesale.success);
 if(n.priceBasis==='asking'&&n.priceEvidence){
  delete n.price;delete n.priceEvidence;delete n.priceDate;
 }
 if(listing){
  if(!(n.price>0)){n.price=p.ask;n.priceBasis='asking';n.priceDate=short(data.sources.wholesale.success);n.priceEvidence=p.url;}
  for(const key of ['arv','repairs'])if(n[key]==null||n[key+'FromListing']){n[key]=p[key];n[key+'FromListing']=true;}
 }else{
  for(const key of ['arv','repairs'])if(n[key+'FromListing'])delete n[key];
 }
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
function sellerMailto(p){
 const subject='Property enquiry \u2013 '+p.address+', '+p.city+', '+p.state+' '+p.zip;
 const source=p.route||'your listing';
 const body='Hi,\n\nI came across your property at '+p.address+', '+p.city+', '+p.state+' '+p.zip+' (via '+source+') and I\u2019m interested in a quick cash purchase.\n\nI\u2019m a real estate buyer and wholesaler working in your area. Could you share your best price and ideal timeline for closing?\n\nI can move quickly and can work around your schedule. Please let me know if you\u2019d like to set up a brief call.\n\nBest regards,\nMichael\naccounts@galami.com';
 return 'mailto:accounts@galami.com?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);
}
function buyerMailto(p,buyer){
 const n=draftFor(p),s=buyerScreen(p);
 const ask=n.price>0?money(n.price):'price TBD';
 const fee=s.spread!=null&&s.spread>0?'\nEstimated assignment fee room: '+targetMoney(s.spread)+'.':'';
 const sourceUrl=p.url||'';
 const subject='Wholesale deal \u2013 '+p.address+', '+p.city+', '+p.state+' \u2013 asking '+ask;
 const body='Hi '+buyer.name+',\n\nI have a wholesale deal that may fit your criteria.\n\nAddress: '+p.address+', '+p.city+', '+p.state+' '+p.zip+'\nRoute: '+p.route+'\nAsking price: '+ask+fee+'\nSource: '+sourceUrl+'\n\nPlease confirm your current purchase criteria and availability before I proceed.\n\nBest regards,\nMichael\naccounts@galami.com';
 const to=buyer.email||'';
 return 'mailto:'+encodeURIComponent(to)+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);
}
function renderQualification(p){
 const {catalog:c,sales:t,oh}=parcelEvidence(p),source=data.sources[p.source];
 const ask=currentAsk(c),assess=c?.assessment||p.assessment;
 const lines=[];
 const investor=buyerScreen(p).buyer;
 if(investor)lines.push('<p>'+link(investor.url,investor.name)+' · '+esc(investor.note)+'</p>');
 // markup health badge
 const mh=markupHealth(p);
 if(mh==='healthy')lines.push('<p><span class="badge badge-green">🟢 Fee room OK</span></p>');
 else if(mh==='thin')lines.push('<p><span class="badge badge-amber">🟡 Fee room thin</span></p>');
 // partial buyer match note
 const partialBuyers=matches(p).filter(b=>b.kind==='Published brief'&&matchQuality(p,b)==='partial');
 if(partialBuyers.length)lines.push('<p class="partial-match">⚠ Partial match — confirm criteria: '+partialBuyers.map(b=>esc(b.name)).join(', ')+'</p>');
 if(c){
  lines.push('<p><b>'+esc(c.status||'Status unconfirmed')+'</b> · '+esc(c.use||'Use unreported')+' · '+link(c.url,'Seller parcel')+' · checked '+esc(c.checked)+'</p>');
  if(c.ask>0)lines.push('<p>'+ (ask?'Published seller asking price': 'Catalogue price on record')+' <b>'+money(c.ask)+'</b>'+(ask?'':' · availability or freshness needs confirmation')+'</p>');
 }
 if(p.source==='wholesale')lines.push('<p>'+link(p.url,'Marketplace listing')+' · Confirm current price and authority for a further assignment. The advertised after-repair value and repair estimate come from the listing publisher.</p>');
 if(p.otherAsk)lines.push('<p>The listing description also quotes <b>'+money(p.otherAsk)+'</b>. Confirm the contract price with the holder.</p>');
 if(!ask&&p.source!=='wholesale')lines.push('<p class="small">'+esc(p.route==='Trustee notice'?'The trustee notice gives an auction date. Obtain a price directly from the owner for a pre-auction purchase.':p.route==='HUD REO'?'Check the HUD listing with its case number for an active asking price.':'A current, available seller quote needs confirmation.')+'</p>');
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
 if(brief)lines.push('<p>Buyer seeks a purchase under <b>'+money(brief.max)+'</b> · '+link(brief.url,'Buyer criteria')+'. Confirm budget for this property separately.</p>');
 const sellerDraft='<div class="email-actions"><a class="secondary" href="'+esc(sellerMailto(p))+'">Draft seller email</a></div>';
 return '<section class="evidence-board"><h3>Address qualification</h3><div class="small">Matched record '+esc(p.id)+' · '+link(p.url,'Original source')+'</div>'+lines.join('')+sellerDraft+'</section>';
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
 ['Wholesale listing','Public marketplace listing with an advertised purchase price.'],
 ['Trustee notice','A trustee has advertised a sale date.'],
 ['Land bank','Publicly held parcels to check with the seller.'],
 ['HUD REO','HUD-owned homes to check for availability.'],
 ['Foreclosure flag','A parcel record that needs a court docket check.']
];
function comparisonFor(p){
 const e=parcelEvidence(p),c=e.catalog,n=draftFor(p);
 if(c&&!c.available&&!review(p).rights)return null;
 if(!(n.price>0))return null;
 if(n.value>0&&n.valueBasis!=='screen')return {price:n.price,value:n.value,basis:'Reviewed as-is'};
 const comp=draftValue(e);
 if(comp)return {price:n.price,value:comp,basis:'Comparable-sale estimate'};
 const tax=c?.assessment||p.assessment;
 if(tax>0)return {price:n.price,value:tax,basis:'Tax-roll reference',year:c?.year};
 return null;
}
function buyerScreen(p,n=draftFor(p)){
 const c=parcelEvidence(p).catalog;
 const missing=(label,need,buyer)=>({rank:1,label,need,buyer});
 const none={rank:0,label:'No priced buyer match'};
 if(c&&!c.available&&n.priceBasis!=='contract')return none;
 if(n.limit>0){
  if(!(n.price>0)||!Number.isFinite(n.costs))return missing('Buyer budget recorded','Enter seller price and buyer closing costs.');
  const spread=fromCents(cents(n.limit)-cents(n.price)-cents(n.costs));
  return {rank:spread>0?4:0,label:'Property-specific buyer budget',spread,ceiling:fromCents(cents(n.limit)-cents(n.costs))};
 }
 const house=c?c.use==='HOUSE':p.source==='cleveland'||p.propertyType==='Single-family';
 if(!house)return none;
 const buyer=(data.briefs||[]).find(b=>b.rule&&p.city===b.city&&p.state===b.state&&b.zips.includes(p.zip));
 if(!buyer)return none;
 if(buyer.rule==='flip'){
  const need=[];
  if(!(n.price>0))need.push('seller price');
  if(!(n.arv>0))need.push('after-repair value');
  if(!(Number.isFinite(n.repairs)&&n.repairs>=0))need.push('repair estimate');
  if(need.length)return missing('In buyer’s area','Still needed: '+need.join(', ')+'.',buyer);
  const ceiling=fromCents(Math.floor(cents(n.arv)*buyer.percent/100)-cents(n.repairs));
  const spread=fromCents(cents(ceiling)-cents(n.price));
  const lowerSpread=p.otherAsk&&n.priceBasis==='asking'&&n.price===p.ask?Math.min(spread,fromCents(cents(ceiling)-cents(p.otherAsk))):spread;
  return {rank:lowerSpread>0?3:spread>0?1:0,label:'Published buyer formula',ceiling,spread,lowerSpread,buyer};
 }
 const checks=[['price',v=>v<buyer.max,'price below '+money(buyer.max)],['beds',v=>Number.isInteger(v)&&v>=buyer.beds,'bedrooms'],
  ['arv',v=>v>=buyer.arvMin&&v<=buyer.arvMax,'after-repair value'],['rent',v=>v>=buyer.rentMin&&v<=buyer.rentMax,'monthly Section 8 rent']];
 const failed=checks.find(([key,accept])=>n[key]>0&&!accept(n[key]));
 if(failed)return {...none,label:'Outside buyer criteria',need:'Check '+failed[2]+'.',buyer};
 const gaps=checks.filter(([key])=>!(n[key]>0)).map(x=>x[2]);
 if(gaps.length)return missing('Partial rental criteria','Still needed: '+gaps.join(', ')+'.',buyer);
 return {rank:2,label:'Rental criteria fit',need:'Confirm the property-specific purchase budget including the fee.',buyer};
}
const cents=v=>Math.round(v*100);
const fromCents=v=>v/100;
function screenText(s){
 const name=s.buyer?s.buyer.name+' · ':'';
 if(s.spread!=null)return name+s.label+' · buyer price ceiling '+targetMoney(s.ceiling)+' · '+(s.spread>0?'gross fee room '+(s.lowerSpread!=null&&s.lowerSpread<s.spread?targetMoney(s.lowerSpread)+' to ':'')+targetMoney(s.spread):'no positive fee room')+'.';
 return name+s.label+(s.need?' · '+s.need:'');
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
 byId('search').value='';byId('market').value='';byId('route').value='';byId('target').value=filters.screen||'';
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
 const screens=active.map(p=>buyerScreen(p));
 const priced=screens.filter(x=>x.rank>=3).length;
 byId('results').innerHTML='<div class="overview-grid"><section class="sheet"><div class="sheethead"><h2>Records by market</h2><p>Select a market to see its property records.</p></div>'+(marketsHtml||'<p>No active records in this scan.</p>')+'<button class="sheetfooter" data-go="sources">See all monitored markets →</button></section>'+
 '<section class="sheet"><div class="sheethead"><h2>Upcoming trustee sales</h2><p>Advertised dates. Confirm the schedule with the trustee.</p></div>'+(calendar||'<p>No future sale dates in this scan.</p>')+'<button class="sheetfooter" data-go="leads" data-route="Trustee notice">View trustee notices →</button></section>'+
 '<section class="sheet"><div class="sheethead"><h2>What triggered each lead</h2><p>Each record links to the evidence behind it.</p></div>'+signals+'</section>'+
 '<section class="sheet focus"><h2>Assignment fee opportunities</h2><strong class="ratio" id="match-count">'+priced+'</strong><p>properties with positive gross fee room under a buyer’s published formula or a recorded buyer budget.</p><button class="primary" data-go="leads" data-screen="priced">View priced opportunities →</button><p><button class="sheetfooter" data-go="leads" data-screen="partial">Review incomplete buyer matches ('+screens.filter(x=>x.rank===1||x.rank===2).length+') →</button></p></section></div>';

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
 const screens=new Map(),scores=new Map(),mode=byId('target').value;
 if(!isBuyer){
  for(const p of rows)screens.set(p.id,buyerScreen(p));
  if(mode==='priced')rows=rows.filter(p=>screens.get(p.id).rank>=3);
  if(mode==='partial')rows=rows.filter(p=>[1,2].includes(screens.get(p.id).rank));
  rows.forEach(p=>scores.set(p.id,score(p)));
  rows.sort((a,b)=>{
   const first=screens.get(a.id),second=screens.get(b.id);
   return second.rank-first.rank||(second.lowerSpread??second.spread??0)-(first.lowerSpread??first.spread??0)||scores.get(b.id)-scores.get(a.id)||a.address.localeCompare(b.address);
  });
 }
 visible=rows;byId('more').hidden=rows.length<=limit;byId('export').disabled=!rows.length;
 const description={buyers:'Published criteria and observed acquisitions. Confirm current interest and funding.',ready:'Locally reviewed contracts with a current assignment right and a buyer budget covering the entered costs.',saved:'Your shortlist on this device.',leads:'Ranked by buyer budget, estimated fee room, then research priority.'};
 byId('info').textContent=rows.length.toLocaleString()+(rows.length===1?' result · ':' results · ')+(!isBuyer&&mode==='priced'?'Property-specific budgets first, then published-formula estimates. Gross fee room precedes your own expenses.':description[view]);
 if(!rows.length){byId('results').innerHTML='<div class="empty">'+({saved:'Open a property and choose “Save to shortlist”.',ready:'No reviewed contracts match. Open a property to record its price, value, buyer budget and verified contract rights.'}[view]||'No records meet these filters. Try another market or review the source coverage.')+'</div>';return;}
 if(isBuyer){byId('results').innerHTML='<div class="cards">'+rows.slice(0,limit).map(b=>'<article class="card"><small>'+esc(b.kind)+'</small><h3>'+esc(b.name)+'</h3><p>'+esc(b.city+', '+b.state)+'</p><p>'+esc(b.note||((b.count||0)+' parcels acquired across '+b.dates+' dates. Median recorded price '+money(b.median)+'. Latest acquisition '+b.latest+'.'))+'</p>'+link(b.url,'Buyer evidence')+'</article>').join('')+'</div>';return;}
 byId('results').innerHTML='<table><thead><tr><th>Property</th><th>Evidence</th><th>Price / value</th><th>Priority</th></tr></thead><tbody>'+rows.slice(0,limit).map(p=>{
 const n=draftFor(p),c=parcelEvidence(p).catalog,pair=comparisonFor(p);

 const display=pair?targetMoney(pair.price)+' / '+targetMoney(pair.value):(c&&!c.available?esc(c.status):n.price>0?'Price '+targetMoney(n.price):'Price unavailable');
 const basis=pair?'<small>'+esc(pair.basis)+(pair.year?' ('+esc(pair.year)+')':'')+' · '+(100*pair.price/pair.value).toFixed(2)+'%</small>':'';
 const hint=screenText(screens.get(p.id));
 const mhr=markupHealth(p);
 const mhBadge=mhr==='healthy'?'<span class="badge badge-green">🟢 Fee room OK</span>':mhr==='thin'?'<span class="badge badge-amber">🟡 Fee room thin</span>':'';
 return '<tr><td><button class="rowlink" data-property="'+esc(p.id)+'">'+esc(p.address)+'</button><small>'+esc([p.city+', '+p.state+' '+p.zip,sellerPropertyType(c)].filter(Boolean).join(' · '))+'</small></td><td><span class="tag">'+esc(p.route)+'</span>'+(p.auction?'<small>Advertised '+esc(p.auction)+'</small>':'')+'</td><td>'+display+basis+(hint?'<small>'+esc(hint)+'</small>':'')+(mhBadge?'<small>'+mhBadge+'</small>':'')+'</td><td class="score">'+scores.get(p.id)+'</td></tr>';}).join('')+'</tbody></table>';
}
function renderSources(){
 byId('more').hidden=true;byId('info').textContent='Last scan '+short(data.checked)+'. The publisher’s edition can predate retrieval.';
 byId('results').innerHTML='<div class="cards">'+Object.values(data.sources).map(s=>'<article class="card"><small>'+esc(s.status)+'</small><h3>'+esc(s.name)+'</h3><p>'+s.rows.length+' records · last successful scan '+esc(short(s.success))+' · publisher edition '+esc(short(s.edition))+'</p>'+(s.issue?'<p>'+esc(s.issue)+'. Retained evidence may be incomplete or out of date.</p>':'')+link(s.url,'Source')+'</article>').join('')+'</div><h3 class="sub">Market coverage</h3><div class="cards">'+coverage.map(([city,state,note,url])=>'<article class="card"><h3>'+esc(city+', '+state)+'</h3><p>'+esc(note)+'</p>'+link(url,'Market reference')+'</article>').join('')+'</div>';
}
const fields={arv:'After-repair value ($)',repairs:'Repair estimate ($)',beds:'Bedrooms',rent:'Supported monthly Section 8 rent ($)',price:'Seller / contract price ($)',value:'As-is value or screening estimate ($)',fee:'Proposed assignment fee ($)',costs:'Other buyer closing costs ($)',limit:'Confirmed buyer budget ($, optional for screening)'};
function openRecord(p){
 selected=p;const n=draftFor(p),s=data.sources[p.source],m=matches(p);
 byId('body').innerHTML='<h2 id="recordtitle">'+esc(p.address)+'</h2><p>'+esc(p.city+', '+p.state+' '+p.zip)+'</p>'+renderQualification(p)+'<div class="panel stack"><p><b>'+esc(p.route)+'</b> · '+esc(p.id)+'</p><p>'+esc(nextStep[p.route])+'</p><p>'+link(p.url,'Original record')+(refs[p.route]?' · '+link(...refs[p.route]):'')+'</p><p class="small">Last retrieved '+esc(short(s.success))+' · publisher edition '+esc(short(s.edition))+'. '+esc(p.auction?'Advertised sale '+p.auction+'. ':'')+esc(p.assessment?'Tax market value '+money(p.assessment)+'. ':'')+'</p></div><h3 class="sub">Why it ranks <span id="record-score">'+score(p)+'</span></h3><p class="small" id="record-factors">'+esc(scoreExplanation(p))+'</p><h3 class="sub">Potential buyers in this geography</h3><p class="small">'+(m.length?m.slice(0,8).map(b=>link(b.url,b.name)).join(' · '):'No matching buyer evidence yet.')+'</p>'+(m.length?'<div class="email-actions">'+m.slice(0,8).map(b=>'<a class="secondary" href="'+esc(buyerMailto(p,b))+'">Draft email to '+esc(b.name)+'</a>').join('')+'</div>':'')+'<h3 class="sub">Deal review</h3><p class="small">Enter amounts from your evidence. Use an as-is valuation and a buyer budget inclusive of your fee and buyer closing costs. Reviews stay in this browser.</p><form id="reviewForm"><p id="calc" aria-live="polite"></p><div class="panel grid">'+Object.entries(fields).map(([key,title])=>'<label>'+esc(title)+'<input type="number" step="0.01" min="'+(['fee','costs','repairs'].includes(key)?'0':'0.01')+'" name="'+key+'" value="'+esc(n[key]??'')+'"></label>').join('')+basisChoice('priceBasis','Price evidence',n.priceBasis||'entered',[['entered','Manually entered seller terms'],['asking','Published asking price'],['contract','Signed contract price']])+basisChoice('valueBasis','Valuation evidence',n.valueBasis||'reviewed',[['reviewed','Independently reviewed as-is value'],['screen','Preliminary comparable-sale estimate']])+'<label>Contract right expires on<input type="date" name="expires" value="'+esc(n.expires||'')+'"></label></div><label>Evidence reference or review notes<input style="width:100%" name="reference" maxlength="700" value="'+esc(n.reference||'')+'"></label><div class="checks">'+[['saved','Save to shortlist'],['rights','Signed purchase agreement permits assignment'],['title','Title, deadlines and seller payoff reviewed'],['permission','Required consents, disclosures and marketing rights confirmed']].map(([key,title])=>'<label><input type="checkbox" name="'+key+'" '+(n[key]?'checked':'')+'> '+esc(title)+'</label>').join('')+'</div><button class="primary">Save review</button><span id="formmsg" role="status"></span></form>';
 const f=byId('reviewForm');
 const evidenceNote=document.createElement('p');evidenceNote.className='small';
 evidenceNote.innerHTML=[n.priceEvidence?'Price source '+link(n.priceEvidence,short(n.priceDate)):'',n.valueEvidence?'Valuation source '+link(n.valueEvidence,short(n.valueDate)):''].filter(Boolean).join(' · ');
 f.prepend(evidenceNote);
 function calc(){
  const values=new FormData(f);
  const amount=k=>values.get(k)===''?NaN:Number(values.get(k));
  const price=amount('price');
  const live={...n,priceBasis:values.get('priceBasis')};
  for(const key of Object.keys(fields))live[key]=amount(key);
  const result=buyerScreen(p,live);
  const lines=[screenText(result)];
  if(result.lowerSpread!=null&&result.lowerSpread!==result.spread)lines.push('At the alternate advertised price of '+money(p.otherAsk)+', gross fee room is '+targetMoney(result.ceiling-p.otherAsk)+'.');
  if(result.spread!=null&&Number.isFinite(live.fee))lines.push('Room after your proposed fee '+targetMoney(result.spread-live.fee)+'.');
  const room=amount('limit')-price-amount('fee')-amount('costs');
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
 for(const k of ['arv','repairs'])if(n[k+'FromListing']&&next[k]===n[k])next[k+'FromListing']=true;
 notes[p.id]=next;
 try{localStorage.setItem('propertyseller-reviews-v1',JSON.stringify(notes));byId('formmsg').textContent=' Saved on this device.';}catch{byId('formmsg').textContent=' Browser storage unavailable. Changes last for this session.';}render();};
 if(!byId('detail').open)byId('detail').showModal();
}
function exportCsv(){
 let header,values;
 if(view==='buyers'){header=['Name','Market','Evidence type','Last recorded purchase','Source'];values=visible.map(b=>[b.name,market(b),b.kind,b.latest,b.url]);}
 else{header=['Address','City','State','ZIP','Evidence','Priority','Seller / contract price','Price basis','Reference value','Reference basis','After-repair value','Repairs','Buyer','Buyer criteria / budget status','Buyer price ceiling','Gross assignment fee room','Gross fee room at higher advertised price','Proposed assignment fee','Buyer closing costs','Confirmed budget','Assignment review','Source','Buyer criteria source'];values=visible.map(p=>{
  const n=draftFor(p),pair=comparisonFor(p),s=buyerScreen(p);
  return [p.address,p.city,p.state,p.zip,p.route,score(p),n.price,n.priceBasis,pair?.value??n.value,pair?.basis??n.valueBasis,n.arv,n.repairs,s.buyer?.name,screenText(s),s.ceiling,s.spread,s.lowerSpread,n.fee,n.costs,n.limit,ready(p)?'Reviewed':'Research only',p.url,s.buyer?.url];
 });}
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
 byId('filters').oninput=()=>{limit=30;render();};byId('more').onclick=()=>{limit+=30;render();};
 byId('results').onclick=e=>{const button=e.target.closest('[data-property]');if(button)openRecord(leads.find(p=>p.id===button.dataset.property));};
 byId('export').onclick=exportCsv;byId('close').onclick=()=>byId('detail').close();view=pageView();render();
 }catch(e){byId('info').hidden=false;byId('info').textContent='The research snapshot could not be loaded. Reload the hosted dashboard or open the standalone edition.';byId('stamp').textContent='Snapshot unavailable';}
}
start();
