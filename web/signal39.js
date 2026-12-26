// Same https://localhost origin in both Android WebViews. No account or order API.
(function(root){
'use strict';
let dbPromise;
function open(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
    const r=indexedDB.open('nobitex-entry-audit39',1);
    r.onupgradeneeded=()=>{
      r.result.createObjectStore('signals',{keyPath:'id'});
      r.result.createObjectStore('events',{autoIncrement:true});
    };
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('پایگاه داده در دسترس نیست'));
  }).catch(e=>{dbPromise=null;throw e});
  return dbPromise;
}
async function transaction(write,fn){
  const db=await open();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['signals','events'],write?'readwrite':'readonly',{durability:write?'strict':'default'});
    let result;
    tx.onabort=()=>reject(tx.error||Error('ثبت ناقص'));
    tx.oncomplete=()=>resolve(result());
    try{result=fn(tx.objectStore('signals'),tx.objectStore('events'))}catch(e){tx.abort();reject(e)}
  });
}
// add (not put) serializes competing foreground/background claims for one candle.
function claim(snapshot){
  return transaction(true,(s,e)=>{
    s.add(snapshot);e.add({id:snapshot.id,type:'persisted',at:Date.now()});return ()=>true;
  }).catch(err=>{if(err.name==='ConstraintError')return false;throw err});
}
function append(id,type,detail={}){
  return transaction(true,(_,e)=>{e.add({...detail,id,type,at:Date.now()});return ()=>true});
}
function report(){
  return transaction(false,(s,e)=>{const a=s.getAll(),b=e.getAll();return ()=>({signals:a.result.sort((x,y)=>y.at-x.at),events:b.result})});
}
// Also check display and clipboard precision. Fees on purchases reduce base units.
function evaluate(entry,target,stop,spread,p,display,copy){
  const buy=p.feeRate,sell=p.sellFeeRate,sl=p.slippageRate;
  if(![buy,sell,sl,spread].every(n=>Number.isFinite(n)&&n>=0&&n<1)||![entry,target,stop].every(Number.isFinite))return null;
  const sets=[x=>x,x=>Number(display(x).replace(/,/g,'')),x=>Number(copy(x))];
  let worst=null;
  for(const round of sets){
    const [a,b,c]=[entry,target,stop].map(round);
    if(!(b>a&&a>c&&c>0))return null;
    const cost=a*(1+sl)/(1-buy),mult=(1-sell)*(1-sl)*(1-spread/2);
    const reward=b*mult-cost,risk=cost-c*mult,rr=reward/risk;
    if(!(risk>0&&Number.isFinite(rr)))return null;
    if(!worst||rr<worst.rr)worst={rr,reward,risk};
  }
  return worst;
}
function snapshot(op,p,display,copy){
  const {coin,target,stopLoss:stop,triggerCandleAt:candle}=op;
  const symbol=coin.nobitexSymbol,at=Date.now(),ask=Number(coin.bestAsk),bid=Number(coin.bestBid);
  // The alert is authorized from the latest executable quote, not from a cached
  // analysis entry or a spread captured several seconds earlier.
  const liveSpread=ask>0&&bid>0&&ask>=bid?(ask-bid)/((ask+bid)/2):NaN;
  const entry=ask,calc=evaluate(entry,target,stop,liveSpread,p,display,copy);
  const capital=Number(p.capital),riskPct=Number(p.riskPct),buyFee=Number(p.feeRate),slippage=Number(p.slippageRate);
  const buyCost=entry*(1+slippage)/(1-buyFee);
  const riskBudget=capital*riskPct;
  const quantity=calc&&Number.isFinite(buyCost)&&buyCost>0&&Number.isFinite(riskBudget)&&riskBudget>0
    ?Math.min(riskBudget/calc.risk,capital/buyCost):0;
  const notional=quantity*buyCost,loss=calc?quantity*calc.risk:NaN;
  const stopDistance=entry>0?(entry-stop)/entry:Infinity;
  if(!calc||!p.costAssumptionsConfirmed||!op.triggerReady||op.state!=='ready'||!op.executionEligible||coin.marketClosed===true||
     !Number.isFinite(op.rrNet)||!(Math.min(op.rrNet,calc.rr)>=p.minRR)||!(liveSpread<=p.maxSpread)||
     !(Number(coin.volume)>=Number(p.minVolume))||!(entry>stop&&stop>0&&target>entry)||stopDistance>.08||
     !(Number.isFinite(capital)&&capital>0&&Number.isFinite(riskPct)&&riskPct>0&&riskPct<1&&quantity>0&&notional>0&&notional<=capital+1e-8&&loss<=riskBudget+1e-8)||
     !(coin.quoteAt>0&&at>=coin.quoteAt&&at-coin.quoteAt<=15000)||!Number.isSafeInteger(candle)||candle<=0||!/^[A-Z0-9_]{1,24}USDT$/.test(symbol))return null;
  const rounded=op.analysis?.mtf?.quality;
  return {id:symbol+':'+candle,symbol,at,candle,quoteAt:coin.quoteAt,bid,ask,volume:coin.volume,
    entry,target,stop,low:op.entryLow,high:op.entryHigh,spread:liveSpread,rrGross:(target-entry)/(entry-stop),rrNet:Math.min(op.rrNet,calc.rr),
    checkedRR:calc.rr,profitUSDT:calc.reward*quantity,lossUSDT:loss,quantity,notional,riskBudget,
    strategy:op.strategyId,reason:op.entryReason,quality:rounded??op.analysis?.quality?.score,
    snapshotId:op.analysis?.snapshotId,policy:{...p},owner:root.NobitexNativeBridge?.serviceOwned?'service':'page'};
}
function outcome(entry,quantity,buyFee,exit,sellFee){
  if(![entry,quantity,buyFee,exit,sellFee].every(Number.isFinite)||!(entry>0&&quantity>0&&exit>0&&buyFee>=0&&sellFee>=0))throw Error('ورودی نامعتبر');
  const pnl=(exit-entry)*quantity-buyFee-sellFee;
  if(!Number.isFinite(pnl))throw Error('مبلغ نامعتبر');return pnl;
}
root.Signal39=Object.freeze({claim,append,report,snapshot,evaluate,outcome});
})(window);
