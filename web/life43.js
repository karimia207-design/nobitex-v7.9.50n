'use strict';
// An observation journal, never an input to the admission engine.
(function(root){
const DAY=86400000,owners=['page','service'],key=owner=>'nb:life43:'+owner;
function bounds(op,p){
  const {target,stopLoss:stop,entryHigh,entryLow,entryReference:ask,spread,rrNet}=op;
  const rr=Math.max(2,p.minRR),sell=(1-p.sellFeeRate)*(1-p.slippageRate)*(1-spread/2),buy=(1+p.slippageRate)/(1-p.feeRate);
  const cap=Math.min(entryHigh,stop/.92,(target+rr*stop)*sell/((1+rr)*buy));
  if([cap,entryLow,rrNet,ask].every(Number.isFinite)&&target>ask&&ask>stop&&entryLow>0&&entryLow<=ask&&ask<=cap&&rrNet>=rr)return {low:entryLow,cap,rrNet};
}
function create(store,owner='page',close=()=>{}){
  let error=false,dirty=false;
  function load(o){try{
    const a=JSON.parse(store.getItem(key(o))||'[]');
    if(!Array.isArray(a))throw Error();
    return a.filter(r=>r&&typeof r.id==='string'&&Number.isFinite(r.start)&&Number.isFinite(r.last)&&Number.isFinite(r.until)).slice(-500);
  }catch{error=true;return []}}
  const rows=load(owner),open=new Map();
  function save(){if(!dirty)return;try{store.setItem(key(owner),JSON.stringify(rows));dirty=false;}catch{error=true;}}
  function finish(r,now,state,reason){
    r.end=Math.max(r.last,Math.min(now,r.until));r.detectedAt=now;r.state=state;r.reason=String(reason).slice(0,240);
    open.delete(r.symbol);dirty=true;try{close(r.id)}catch{}
  }
  for(const r of rows)if(!r.end)finish(r,r.last,'gap','راه‌اندازی مجدد؛ ادامهٔ مشاهده نامشخص');
  save();
  function sweep(now,ok=true){
    for(const r of open.values()){
      if(!ok||now<r.last)finish(r,now,'gap','وقفه در پایش یا اتصال');
      else if(now>r.until)finish(r,now,'stale','پایان تازگی مظنه یا کندل؛ بررسی مجدد لازم است');
    }
    save();
  }
  function observe(op,p,now,ok){
    const symbol=op.coin?.nobitexSymbol,q=op.coin?.quoteAt,c=op.triggerCandleAt,id=symbol+':'+c;
    let r=open.get(symbol);
    if(r&&(now<r.last||now>r.until)){finish(r,now,'gap','فاصلهٔ بین مشاهدات بیش از مهلت تازگی');r=null;}
    const fresh=q>0&&q<=now&&now-q<=15000&&c>0&&c+600000>now;
    const valid=ok&&fresh&&!op.coin?.marketClosed&&p.costAssumptionsConfirmed&&op.triggerReady===true&&op.executionEligible===true&&op.state==='ready';
    if(r&&(!valid||r.id!==id||op.target!==r.target||op.stopLoss!==r.stop)){
      const why=!ok?'وقفه در پایش یا اتصال':!fresh?'نیاز به دادهٔ تازه':op.coin.marketClosed?'بازار بسته':r.id!==id?'تغییر کندل':op.executionBlockers?.[0]||op.reasons?.[0]||op.pipelineStageLabel||'تغییر سطوح یا لغو تأیید';
      finish(r,now,!ok?'gap':!fresh?'stale':'expired',why);r=null;
    }
    if(valid&&symbol){
      if(!r){
        r={id,symbol,owner,start:now,entry:op.entryReference,target:op.target,stop:op.stopLoss,initialRR:op.rrNet,state:'observed'};
        if(rows.length>=500){const i=rows.findIndex(x=>x.end);if(i<0){error=true;return;}rows.splice(i,1);}
        rows.push(r);open.set(symbol,r);
      }
      if(q!==r.quoteAt){Object.assign(r,{last:now,quoteAt:q,until:Math.min(q+15000,c+600000-1),rrNet:op.rrNet,zone:bounds(op,p)});dirty=true;}
    }
    save();
  }
  function report(now){
    const all=[...rows,...load(owners.find(o=>o!==owner))].map(r=>{
      const stale=!r.end&&(now>r.until||now<r.last);
      return {...r,...(stale?{state:'stale',reason:'گزارش تازه نیست'}:{}),observedMs:Math.max(0,r.last-r.start)};
    }).sort((a,b)=>b.start-a.start);
    const recent=all.filter(r=>r.start<=now&&r.start>now-DAY),done=recent.filter(r=>r.state==='expired');
    return {at:now,error,unique24h:new Set(recent.map(r=>r.id)).size,episodes24h:recent.length,expired24h:done.length,
      meanObservedMs:done.length?done.reduce((s,r)=>s+r.observedMs,0)/done.length:null,rows:all};
  }
  return {observe,sweep,report};
}
function detail(op,p){const zone=bounds(op,p);return zone?[zone.low,zone.cap,zone.rrNet].join('|'):'';}
const api={create,bounds,detail};if(typeof module!=='undefined')module.exports=api;else root.Life43=api;
})(globalThis);
