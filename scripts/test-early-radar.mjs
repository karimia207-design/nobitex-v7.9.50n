import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source=await readFile(path.join(root,'web/app.js'),'utf8');
function extract(name){
  const start=source.indexOf(`function ${name}(`);
  if(start<0)throw new Error(`Missing ${name}`);
  const tail=source.slice(start),next=tail.slice(1).search(/\nfunction\s+[A-Za-z_$][\w$]*\s*\(/);
  return tail.slice(0,next<0?tail.length:next+1);
}
const now=Date.now(),step5=300000,step15=900000;
const last5=Math.floor(now/step5)*step5-step5,last15=Math.floor(now/step15)*step15-step15;
const c5=Array.from({length:35},(_,i)=>({t:last5-(34-i)*step5,o:100,h:100.6,l:99.7,c:100.2,v:10}));
c5[c5.length-2]={...c5.at(-2),o:100.1,h:100.6,l:100,c:100.3,v:10};
c5[c5.length-1]={...c5.at(-1),o:100.2,h:101.2,l:100.1,c:101.05,v:25};
const c15=Array.from({length:35},(_,i)=>({t:last15-(34-i)*step15,o:100,h:100.8,l:99.8,c:100.3,v:30}));
const step3=180000,last3=Math.floor(now/step3)*step3-step3;
const c3=Array.from({length:40},(_,i)=>({t:last3-(39-i)*step3,o:100,h:100.3,l:99.7,c:100.1,v:10}));
c3[c3.length-1]={...c3.at(-1),o:100.1,h:101.2,l:100,c:101.05,v:22};
c15[c15.length-1]={...c15.at(-1),o:100.2,h:101.1,l:100.1,c:100.9,v:35};
const context=vm.createContext({
  TIMEFRAMES:{'3m':{seconds:180},'5m':{seconds:300},'15m':{seconds:900}},
  prefs:{maxSpread:.0036,minRR:2},
  window:{Signal39:{evaluate:()=>({rr:2.2})}},
  Number,Math,Array,Object,String,Map,Set,Date,
  dropOpenCandleStrict:(bars)=>bars,
  closedFrame:()=>true,
  rsiSeries:()=>Array(40).fill(54),
  candleReversal:()=>({score:62}),
  detectClosedMarketStructure:()=>({ready:false}),
  formatPrice:x=>String(x),levelPrice:x=>x,
  console
});
vm.runInContext(`const clampScore=${extract('clampScore').replace(/^function clampScore/,'function clampScore')};\n${extract('assessStrategyTrigger')}`,context);
const coin={bestAsk:101.1,bestBid:101,price:101.1};
const analysis={tfMap:{
  '15m':{ready:true,trendScore:49,reversalScore:50,candles:c15,metrics:{ema9:100.5,ema20:100,ema50:98,rsi:55,plusDI:23,minusDI:18}},
  '5m':{ready:true,candles:c5,metrics:{ema9:100.7,ema20:100.3,rsi:56}},
  '3m':{ready:true,candles:c3,metrics:{ema9:100,rsi:58}}
}};
const risk={spread:.001,rrNet:2.2,takeProfit:104,stopLoss:98};
const result=context.assessStrategyTrigger({id:'early',label:'رصد زودهنگام'},coin,analysis,risk);
if(result.ready!==true||result.technicalReady!==true||result.fresh5!==true||result.fresh15!==true)
  throw new Error(`Early radar did not reach the closed-candle trigger under valid conditions: ${JSON.stringify(result)}`);
const blocked=context.assessStrategyTrigger({id:'early',label:'رصد زودهنگام'},coin,analysis,{...risk,rrNet:1.2});
if(blocked.ready!==false||blocked.technicalReady!==true)
  throw new Error('Early radar bypassed the net R/R execution gate');
console.log('Early-radar trigger checks passed: 15m/5m/3m closed-candle context is evaluated; R/R remains a hard execution gate.');
