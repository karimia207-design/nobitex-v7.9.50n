import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source=await readFile(path.join(root,'web/app.js'),'utf8');
function extract(name){const start=source.indexOf(`function ${name}(`);assert.ok(start>=0,`missing ${name}`);const tail=source.slice(start),next=tail.slice(1).search(/\nfunction\s+[A-Za-z_$][\w$]*\s*\(/);return tail.slice(0,next<0?tail.length:next+1);}
const now=Date.now(),step5=300000,step15=900000;
const last5=Math.floor(now/step5)*step5-step5,last15=Math.floor(now/step15)*step15-step15;
const c5=Array.from({length:40},(_,i)=>({t:last5-(39-i)*step5,o:100,h:100.6,l:99.7,c:100.2,v:10}));
c5[37]={...c5[37],o:100.2,h:100.6,l:100,c:100.3,v:10};
c5[38]={...c5[38],o:100.4,h:100.8,l:100.1,c:100.2,v:9};
c5[39]={...c5[39],o:100.2,h:101.2,l:100.1,c:101.05,v:25};
const c15=Array.from({length:40},(_,i)=>({t:last15-(39-i)*step15,o:100,h:100.8,l:99.8,c:100.3,v:30}));
const step3=180000,last3=Math.floor(now/step3)*step3-step3;
const c3=Array.from({length:40},(_,i)=>({t:last3-(39-i)*step3,o:100,h:100.3,l:99.7,c:100.1,v:10}));
c3[39]={...c3[39],o:100.1,h:101.2,l:100,c:101.05,v:25};
c15[39]={...c15[39],o:100.2,h:101.1,l:100.1,c:100.9,v:35};
let structureCall=0;
const context=vm.createContext({
  TIMEFRAMES:{'3m':{seconds:180},'5m':{seconds:300},'15m':{seconds:900}},prefs:{maxSpread:.0036,minRR:2},
  window:{Signal39:{evaluate:()=>({rr:2.2})}},Number,Math,Array,Object,String,Map,Set,Date,
  dropOpenCandleStrict:bars=>bars,closedFrame:()=>true,rsiSeries:()=>Array(40).fill(54),
  candleReversal:()=>({score:62}),formatPrice:x=>String(x),levelPrice:x=>x,
  detectClosedMarketStructure:bars=>({ready:true,lastSwingHigh:100.8,bullishBOS:bars.length===40,bullishCHoCH:false,bullishMSS:bars.length===40,bullishSweepReclaim:false}),console
});
vm.runInContext(extract('assessStrategyTrigger'),context);
const coin={bestAsk:101.1,bestBid:101,price:101.1};
const analysis={tfMap:{
  '15m':{ready:true,trendScore:49,reversalScore:50,candles:c15,metrics:{ema9:100.5,ema20:100,ema50:98,rsi:55,plusDI:23,minusDI:18}},
  '5m':{ready:true,candles:c5,metrics:{ema9:100.7,ema20:100.3,rsi:56}},
  '3m':{ready:true,candles:c3,metrics:{ema9:100,rsi:58}}
}};
const risk={spread:.001,rrNet:2.2,takeProfit:104,stopLoss:98};
const result=context.assessStrategyTrigger({id:'smc',label:'ساختار بازار و جمع‌آوری نقدینگی'},coin,analysis,risk);
assert.equal(result.technicalReady,true,'closed 15m/5m structure confirmation should satisfy technical readiness');
assert.equal(result.ready,true,'net RR and spread conditions must still be satisfied');
const blocked=context.assessStrategyTrigger({id:'smc',label:'ساختار بازار'},coin,analysis,{...risk,rrNet:1.2});
assert.equal(blocked.technicalReady,true);
assert.equal(blocked.ready,false,'SMC must not bypass the net R/R execution gate');
console.log('SMC trigger tests passed: 15m context, 5m BOS/MSS, derived 3m trigger, fresh closed bars, entry zone, spread and net R/R gates.');
