const assert=require('node:assert/strict');
const {create,plan,update,research50}=require('../web/radar42.js');
const p={feeRate:.0012,sellFeeRate:.0012,slippageRate:.0015,minRR:2,minVolume:10000,maxSpread:.0036,costAssumptionsConfirmed:true};
const coin={id:1,nobitexSymbol:'TESTUSDT',volume:20000,bestAsk:100,bestBid:99.95,quoteAt:1000000};
{
 const lab=research50(),r={entry:100,stopLoss:95,takeProfit:105,atr:2,support:99,rrNet:2};
 const b=Array.from({length:23},(_,t)=>({t,c:99,v:10,l:98,h:100}));
 const test=(z,y,x,path)=>{const a=b.map(k=>({...k}));[z,y,x].forEach((c,i)=>a[20+i].c=c);assert(lab.signals(a,r,1).includes(path));};
 test(99,100,101,'ادامه روند');test(101,99,100,'پولبک');test(99,101,100,'شکست و بازآزمایی');test(99,98,101,'بازگشت از حمایت');test(99,98,101,'تغییر روند اولیه');
 for(const [bid,status] of [[105,'target'],[94,'stop'],[99,'gap']]){
   const engine=research50();engine.observe(coin,b,r,p,'rejected',1000);
   engine.tick({...coin,bestBid:bid,bestAsk:bid+.1,quoteAt:2000},status==='gap'?92000:2000);
   const w=engine.report().history[0];assert.equal(w.status,status);
   if(status==='target')assert(w.netPct>0&&w.netPct<5);
 }
}
const bars=Array.from({length:50},(_,t)=>({t,o:99.3,c:99.5,h:t===10?106:100,l:99}));bars.at(-1).c=99.95;
const op={coin,analysis:{},reasons:['test']};const evaluate=()=>plan(op,p,bars,1);
const a=evaluate();assert.equal(a.status,'watch');assert.ok(a.cap<=a.high&&a.rr>=2);assert.equal(a.source,'15m');
assert.equal(plan(op,p,bars.slice(-30),1).status,'noTarget');
assert.equal(plan(op,{...p,minRR:10},bars,1).status,'weak');
assert.equal(plan(op,{...p,maxSpread:.00001},bars,1),undefined);
op.analysis.risk={ceiling:101,takeProfit:100.7};assert.equal(evaluate().status,'weak');delete op.analysis.risk;
op.analysis.risk={ceiling:100.1,takeProfit:0};
const invalid=evaluate();assert.equal(invalid.status,'noTarget');assert.ok(!('rr' in invalid)&&!('cap' in invalid)&&!('target' in invalid));
op.analysis.risk.takeProfit=coin.bestAsk;assert.equal(evaluate().status,'noTarget');delete op.analysis.risk;
const legacy=create({getItem:k=>k.endsWith(':rejects')?JSON.stringify([0,99,100,105].map(target=>({symbol:'TESTUSDT',target,ask:100,status:'weak',rr:-12,cap:80}))):null});
const rejects=legacy.report().rejected;assert.equal(rejects.filter(r=>r.status==='noTarget'&&r.rr===undefined&&r.cap===undefined).length,3);assert.equal(rejects[3].target,105);
const storage=new Map();storage.getItem=storage.get;storage.setItem=storage.set;
let engine=create(storage);const tick=()=>engine.scan([coin],new Map([[1,op]]),p,()=>({bars,atr:1}),coin.quoteAt);
coin.bestAsk=101;coin.bestBid=100.95;tick();tick();assert.equal(engine.report().rejected.length,1);assert.equal(engine.report().rejected[0].status,'late');assert.equal(engine.report().rows.length,0);
coin.bestAsk=100;coin.bestBid=99.95;op.triggerReady=true;tick();assert.equal(engine.report().rows.length,0);op.triggerReady=false;
tick();tick();engine=create(storage);assert.equal(engine.report().rows.length,1);
const row=engine.report().rows[0];assert.equal(update({...row},coin,op,row.last+91000),'gap');
coin.quoteAt+=5000;coin.bestBid=98;coin.bestAsk=98.05;assert.equal(update({...row},coin,op,coin.quoteAt),'stop');
coin.bestBid=106;coin.bestAsk=106.05;tick();assert.equal(row.outcome,'target');assert.ok(row.netPct>0&&row.netPct<6);assert.equal(a.target,row.target);
const funnel=engine.report().funnel;assert.equal(funnel.total,1);assert.equal(funnel.noTarget,1);assert.equal(Object.values(funnel).reduce((a,b)=>a+b,0),funnel.total*2);
console.log('Radar42: costs, cap, invalid/legacy targets, funnel, nearest level, rejection dedup, storage, target, stop, gap and separation passed');
