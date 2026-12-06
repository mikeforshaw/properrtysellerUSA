const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const assert=require('node:assert/strict');
const test=require('node:test');
const app=readFileSync(require('node:path').join(__dirname,'../public/app.js'),'utf8').replace(/start\(\);\s*$/,'');
test('a fresh browser screens active asking prices, labels the fallback and respects the inclusive threshold',()=>{
 const p={id:'sample'}, checked=new Date().toISOString().slice(0,10);
 const catalogue={ask:15000,assessment:30000,available:true,checked,url:'https://example.test/seller'};
 const ctx={p,catalogue,checked};
 const run=code=>runInNewContext(code,ctx);
 run(app+'\ndata={qualification:{catalog:{sample:catalogue},oh:{checked,rows:{}}}};');
 run('targetPercent=10');assert.equal(run('atTarget(p)'),false);
 run('targetPercent=50');assert.equal(run('atTarget(p)'),true);
 assert.equal(run('comparisonFor(p).basis'),'Tax-roll reference');
 run('targetPercent=100');assert.equal(run('targetSummary([p]).count'),1);
 assert.ok(!run('ready(p)'));
 run('catalogue.available=false');assert.equal(run('atTarget(p)'),false);
 run("catalogue.available=true; catalogue.checked='2000-01-01'");assert.equal(run('atTarget(p)'),false);
 run('catalogue.checked=checked;data.qualification.oh.rows.sample={estimate:10000}');assert.equal(run('atTarget(p)'),false);
 run("notes.sample={value:20000,valueBasis:'reviewed'}");assert.equal(run('comparisonFor(p).basis'),'Reviewed as-is');assert.equal(run('atTarget(p)'),true);
 run('delete catalogue.ask');assert.equal(run('atTarget(p)'),false);
});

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

test('editing the opportunities target applies the filter and synchronizes the review control',()=>{
 const checkbox={checked:false}, reviewInput={},renders=[];
 const stored=new Map(),ctx={document:{
  getElementById:id=>id==='target'?checkbox:{open:false},
  querySelectorAll:()=>[reviewInput]
 },localStorage:{setItem:(k,v)=>stored.set(k,v)},renders};
 const run=code=>runInNewContext(code,ctx);
 run(app+"\nview='leads';render=()=>renders.push(targetPercent);");
 run("updateTarget({valueAsNumber:25,closest:()=>true})");
 assert.equal(checkbox.checked,true);assert.equal(reviewInput.value,25);
 assert.deepEqual(renders,[25]);assert.equal(stored.get('propertyseller-target-percent-v1'),'25');
 run("updateTarget({valueAsNumber:101,closest:()=>true})");
 assert.deepEqual(renders,[25]);
});
