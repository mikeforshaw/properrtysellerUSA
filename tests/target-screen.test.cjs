const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const assert=require('node:assert/strict');
const test=require('node:test');
const app=readFileSync(require('node:path').join(__dirname,'../public/app.js'),'utf8').replace(/start\(\);\s*$/,'');
test('investor offers require a signed price, reviewed value and a positive fee within budget',()=>{
 const run=code=>runInNewContext(code,ctx);
 const p={id:'example'},ctx={p};
 run(app+"\nnotes.example={priceBasis:'entered',valueBasis:'reviewed',rights:true,title:true,permission:true,expires:'2099-01-01',price:10000.10,value:50000,fee:100.20,costs:10,limit:10110.30}");
 assert.ok(!run('ready(p)'));
 run("notes.example.priceBasis='contract'");assert.ok(run('ready(p)'));
 run('notes.example.limit-=0.01');assert.ok(!run('ready(p)'));
 run('notes.example.fee=0');assert.ok(!run('ready(p)'));
 run("notes.example.fee=100;notes.example.valueBasis='screen'");assert.ok(!run('ready(p)'));
});

const briefs=JSON.parse(readFileSync(require('node:path').join(__dirname,'../scripts/buyer-briefs.json'),'utf8'));
function screen(p,n,extra={}){
 const ctx={p,n,briefs,extra};
 return runInNewContext(app+'\ndata={briefs,qualification:extra};buyerScreen(p,n)',ctx);
}
test('property budget and published investor formula produce different fee ceilings',()=>{
 const p={id:'demo',source:'cleveland',city:'Cleveland',state:'OH',zip:'44120'};
 assert.equal(screen(p,{limit:70000,costs:0,price:50000}).spread,20000);
 assert.equal(screen(p,{limit:70000,costs:2000,price:50000}).spread,18000);
 assert.equal(screen(p,{limit:70000,price:50000}).spread,undefined);
 assert.equal(screen(p,{arv:135000,repairs:65000,price:27000}).spread,13300);
 assert.equal(screen(p,{arv:135000,repairs:65000,price:29500}).spread,10800);
 assert.equal(screen(p,{arv:135000,price:27000}).rank,1);
 assert.equal(screen(p,{value:135000,repairs:65000,price:27000}).spread,undefined);
 assert.equal(screen({...p,zip:'00000'},{arv:135000,repairs:0,price:27000}).rank,0);
});
test('rental brief enforces the actual criteria and never treats its cap as a bid',()=>{
 const p={id:'x',city:'Memphis',state:'TN',zip:'38114'},q={catalog:{x:{available:true,use:'HOUSE'}}};
 const n={price:50000,arv:190000,beds:3,rent:1500};
 assert.equal(screen(p,n,q).rank,2);assert.equal(screen(p,n,q).spread,undefined);
 assert.equal(screen(p,{price:50000},q).rank,1);
 for(const change of [{price:100000},{arv:160000},{rent:1100},{beds:2}])assert.equal(screen(p,{...n,...change},q).rank,0);
 q.catalog.x.use='VCNT LOT';assert.equal(screen(p,n,q).rank,0);
});

function health(p,reviewData,qualExtra={}){
 const notesArg={};
 if(reviewData)notesArg[p.id]=reviewData;
 const ctx={p,notesArg,briefs:[],qualExtra};
 return runInNewContext(app+'\ndata={briefs,sources:{},qualification:qualExtra};notes=notesArg;markupHealth(p)',ctx);
}
test('markupHealth returns healthy when reviewed fee room meets the threshold',()=>{
 // price $50k, reviewed as-is value $80k → fee room $30k ≥ min($5000, 10%×$50k=$5000) → healthy
 const p={id:'mh1'};
 assert.equal(health(p,{price:50000,value:80000,valueBasis:'reviewed'}),'healthy');
});
test('markupHealth returns thin when fee room is positive but below threshold',()=>{
 // price $50000, reviewed value $51000 → fee room $1000 < threshold $5000 → thin
 const p={id:'mh2'};
 assert.equal(health(p,{price:50000,value:51000,valueBasis:'reviewed'}),'thin');
});
