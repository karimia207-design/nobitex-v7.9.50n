'use strict';
// Read-only shadow plans. No execution/notification dependencies.
(function(root){
const minute=60000, key='nb:radar42:v1';
function plan(op,p,bars,atr){
  const c=op.coin, ask=+c.bestAsk, bid=+c.bestBid, r=op.analysis?.risk;
  if(!(ask>=bid&&bid>0&&atr>0&&bars.length>=30&&c.volume>=p.minVolume))return;
  const spread=2*(ask-bid)/(ask+bid);
  if(!Number.isFinite(spread))return;
  if(!(spread<=p.maxSpread))return;
  const last=bars.at(-1), level=Math.max(...bars.slice(-9,-1).map(x=>x.h));
  const early=last.c>last.o&&last.c>bars.at(-2).c&&Math.abs(last.c-level)<=atr*.6;
  if(!early&&!op.triggerContextReady&&!op.technicalTriggerReady&&!op.trigger5Ready)return;
  const ref=op.triggerLevel>0?op.triggerLevel:level;
  const low=op.entryLow>0?op.entryLow:ref*.997, high=op.entryHigh>0?op.entryHigh:ref*1.008;
  const stop=Math.min(...bars.slice(-5).map(x=>x.l))-.2*atr;
  if(!(stop>0&&ask>stop&&ref>stop&&ask>=low))return;
  // Confirmed 15m pivots with two closed bars on either side. Never skip a closer overhead cap.
  const targets=[];
  for(let i=2;i<bars.length-2;i++){
    const h=bars[i].h;
    if(h>ask&&bars.slice(i-2,i+3).every(x=>x.h<=h))targets.push({price:h-Math.max(.15*atr,h*.0015),source:'15m'});
  }
  if(r?.ceiling>ask)targets.push({price:r.takeProfit>ask?r.takeProfit:0,source:r.resistanceSource||'classic'});
  targets.sort((a,b)=>a.price-b.price);
  const base={symbol:c.nobitexSymbol,at:c.quoteAt,ask,bid,low,high,stop,early,bar:last.t,stage:op.pipelineStage||op.state,strategy:op.strategyId||null,classicRR:r?.rrNet??null,reason:String(op.executionBlockers?.[0]||op.reasons?.[0]||'خارج از مسیر اصلی').slice(0,200)};
  if(!targets.length)return {...base,status:'noTarget',radarReason:'مقاومت تأییدشده در دسترس نیست'};
  const {price:target,source}=targets[0];
  if(!Number.isFinite(target)||target<=ask)return {...base,status:'noTarget',source,radarReason:'هدف نزدیک پس از حاشیهٔ ایمنی بالاتر از عرضه نیست'};
  const buy=(1+p.slippageRate)/(1-p.feeRate), sell=(1-spread/2)*(1-p.slippageRate)*(1-(p.sellFeeRate??p.feeRate));
  const minRR=Math.max(2,p.minRR), cap=Math.min(high,stop/.92,(target+minRR*stop)*sell/((1+minRR)*buy));
  const risk=ask*buy-stop*sell, rr=(target*sell-ask*buy)/risk;
  if(![cap,risk,rr].every(Number.isFinite)||!(risk>0&&sell>0))return;
  const status=target<=ask||cap<low||low<=stop||bid<=stop?'weak':ask>cap?'late':'watch';
  const radarReason=status==='weak'?'بازه با هزینه‌ها یا حد ضرر سازگار نیست':status==='late'?'عرضه از سقف اقتصادی گذشته است':'فقط رصد فرضی';
  return {...base,target,source,cap,rr,minRR,buy,sell,spread,status,radarReason};
}
function update(row,c,op,now){
  const t=c?.quoteAt;
  if(now-row.last>90000||now<row.last)return 'gap';
  if(!c||t<=row.last||!(t<=now&&now-t<=15000&&c.bestBid>0&&c.bestAsk>=c.bestBid)||c.marketClosed)return;
  row.last=t;
  if(t-row.at>60*minute)return 'timeout';
  const bid=+c.bestBid;
  if(bid<=row.stop||bid>=row.target){
    row.exitBid=bid;
    // Observed bid already incorporates the exit spread.
    row.netPct=100*(bid*row.sell/(1-row.spread/2)/(row.ask*row.buy)-1);
    return bid<=row.stop?'stop':'target';
  }
  if(op?.triggerReady===true&&op.executionEligible===true&&op.state==='ready'&&op.snapshot40?.at===t&&op.snapshot40.ask===c.bestAsk&&op.snapshot40.bid===c.bestBid&&op.triggerCandleAt>0&&op.triggerCandleAt+600000>now)return 'confirmed';
}
function create(storage){
  let funnel={};
  let rows=[],live=[],error=false,checked=0,at=0;
  try{const saved=JSON.parse(storage.getItem(key)||'[]');if(Array.isArray(saved))rows=saved.filter(x=>x&&typeof x.symbol==='string'&&Number.isFinite(x.last)).slice(-500);}catch{error=true;}
  const rejectKey=key+':rejects';
  let rejected=[];
  try{const saved=JSON.parse(storage.getItem(rejectKey)||'[]');if(Array.isArray(saved))rejected=saved.filter(x=>x&&typeof x.symbol==='string').slice(-400);}catch{error=true;}
  rejected=rejected.map(x=>{
    if(x.status==='noTarget'||x.target>x.ask)return x;
    const {target,rr,cap,...rest}=x;return {...rest,status:'noTarget',radarReason:'هدف قدیمی نامعتبر؛ RR حذف شد'};
  });
  function scan(coins,states,p,frames,now){
    funnel={total:coins.length,noState:0,mainPath:0,closedOrStale:0,illiquid:0,spread:0,noFrame:0,noPlan:0,noTarget:0,weak:0,late:0,watch:0};
    at=now;checked=0;live=[];
    const bySymbol=new Map(coins.map(c=>[c.nobitexSymbol,c])),seen=new Set();
    let dirty=false;
    for(const row of rows){
      if(!row.outcome){
        const c=bySymbol.get(row.symbol),prev=row.last;
        const result=update(row,c,states.get(c?.id),now);
        if(result){row.outcome=result;row.end=now;dirty=true;}
        if(Math.floor(prev/minute)!==Math.floor(row.last/minute))dirty=true;
      }
      if(!row.outcome||now-row.at<60*minute)seen.add(row.symbol);
    }
    const known=new Set(rejected.map(x=>`${x.symbol}:${x.bar}:${x.status}`));
    let rejectDirty=false;
    for(const c of coins){
      const op=states.get(c.id);
      if(!op){funnel.noState++;continue;}
      if(op.triggerReady||op.triggerCandidateReady){funnel.mainPath++;continue;}
      if(c.marketClosed||!(c.quoteAt>0&&c.quoteAt<=now&&now-c.quoteAt<=15000)){funnel.closedOrStale++;continue;}
      if(!(c.volume>=p.minVolume&&c.bestAsk>=c.bestBid&&c.bestBid>0)){funnel.illiquid++;continue;}
      if(!(2*(c.bestAsk-c.bestBid)/(+c.bestAsk + +c.bestBid)<=p.maxSpread)){funnel.spread++;continue;}
      const frame=frames(op);if(!frame){funnel.noFrame++;continue;}
      checked++;
      const item=plan({...op,coin:c},p,frame.bars,frame.atr);if(!item){funnel.noPlan++;continue;}
      funnel[item.status]++;live.push(item);
      if(item.status!=='watch'){
        const id=`${item.symbol}:${item.bar}:${item.status}`;
        if(!known.has(id)){known.add(id);rejected.push(item);rejectDirty=true;}
        continue;
      }
      if(seen.has(item.symbol)||!p.costAssumptionsConfirmed)continue;
      if(rows.length>=500){const idx=rows.findIndex(x=>x.outcome);if(idx<0)continue;rows.splice(idx,1);}
      rows.push({...item,last:item.at});seen.add(item.symbol);dirty=true;
    }
    if(rejectDirty)rejected=rejected.slice(-400);
    if(dirty||rejectDirty)try{
      if(dirty||error)storage.setItem(key,JSON.stringify(rows));
      if(rejectDirty||error)storage.setItem(rejectKey,JSON.stringify(rejected));
      error=false;
    }catch{error=true;}
  }
  return {scan,report:()=>({version:'7.9.50',mode:'shadow-bid-samples',funnel,at,checked,error,live,rows,rejected})};
}
// Independent research paths. Only observed bids, never synthetic fills.
function research50(){
  const active=new Map(),previous=new Map(),seen=new Map(),history=[];
  const stats={startedAt:Date.now(),evaluations:0,technical:0,eligible:0,firstBlocks:{},paths:{},outcomes:{},noPlan:0,errors:0};
  const inc=(obj,k)=>obj[k]=(obj[k]||0)+1;
  function count(row){
    stats.evaluations++;
    if(row.technicalEntryTriggerDetected)stats.technical++;
    if(row.executionEligible)stats.eligible++;
    inc(stats.firstBlocks,row.firstBlockerCategory||'none');
  }
  function signals(b,r,old){
    if(b.length<23)return [];
    const [z,y,x]=b.slice(-3),base=b.slice(-23,-3),avg=base.reduce((s,k)=>s+k.v,0)/20;
    const high=Math.max(...base.map(k=>k.h)),mean=base.reduce((s,k)=>s+k.c,0)/20;
    const spike=avg>0&&x.v>=1.5*avg,up=x.c>y.c,turn=up&&y.c<=z.c;
    const improving=Number.isFinite(old)&&Number.isFinite(r.rrNet)&&r.rrNet>=old+.15;
    const near=r.support>0&&r.entry>=r.support&&r.entry-r.support<=.6*r.atr;
    const pressure=r.ceiling>r.entry&&r.ceiling-r.entry<=.5*r.atr;
    const paths=[];
    if(x.c>mean&&up&&y.c>z.c)paths.push('ادامه روند');
    if(z.c>mean&&y.c<z.c&&y.l<=mean*1.003&&x.c>mean&&up)paths.push('پولبک');
    if(y.c>high&&x.l<=high*1.003&&x.c>=high)paths.push('شکست و بازآزمایی');
    if(near&&turn)paths.push('بازگشت از حمایت');
    if(turn&&x.c>y.h&&y.c<mean)paths.push('تغییر روند اولیه');
    if(near)paths.push('نزدیک حمایت');
    if(pressure&&up)paths.push('فشار بر مقاومت');
    if(spike)paths.push('جهش حجم');
    if(turn)paths.push('چرخش مومنتوم');
    if(improving)paths.push('بهبود نسبت');
    return paths;
  }
  function tick(c,now){
    const w=active.get(c.nobitexSymbol);if(!w)return;
    const t=c.quoteAt,b=c.bestBid;
    if(now-w.last>90000)w.status='gap';
    else if(t>w.last&&t<=now&&b>0&&Number.isFinite(b)&&!c.marketClosed&&c.bestAsk>=b){
      if(t>w.at+1800000)w.status='timeout';
      else{
        w.last=t;w.bid=b;w.samples++;
        const pct=100*(b/w.ask-1);
        w.maxPct=Math.max(w.maxPct,pct);w.minPct=Math.min(w.minPct,pct);
        w.netPct=100*(b*w.exitFactor/w.cost-1);
        if(b<=w.stop)w.status='stop';else if(b>=w.target)w.status='target';
        else if(t===w.at+1800000)w.status='timeout';
      }
    }
    if(w.status!=='open'){
      active.delete(w.symbol);inc(stats.outcomes,w.status);history.push(w);
      if(history.length>2000)history.shift();
    }
  }
  function observe(c,b,r,p,reason,now){
    const symbol=c.nobitexSymbol,key=b.at(-1)?.t;
    if(!key||active.has(symbol)||seen.get(symbol)===key||!r||r.entry!==c.bestAsk)return;
    const paths=signals(b,r,previous.get(symbol));previous.set(symbol,r.rrNet);
    if(!paths.length)return;
    seen.set(symbol,key);paths.forEach(k=>inc(stats.paths,k));
    const ask=c.bestAsk,stop=r.stopLoss,target=r.takeProfit;
    const row={symbol,at:now,paths,reason,ask,stop,target,rr:r.rrNet,bar:key};
    if(!(stop>0&&stop<c.bestBid&&target>ask&&Number.isFinite(target))){
      stats.noPlan++;history.push({...row,status:'noPlan'});if(history.length>2000)history.shift();return;
    }
    const slip=p.slippageRate,fee=p.feeRate,sell=p.sellFeeRate??fee;
    if(![slip,fee,sell].every(v=>Number.isFinite(v)&&v>=0&&v<1))return;
    active.set(symbol,{...row,status:'open',last:now,samples:0,maxPct:0,minPct:0,netPct:null,
      cost:ask*(1+slip)/(1-fee),exitFactor:(1-sell)*(1-slip),fee,sell,slip});
  }
  return {count,observe,tick,signals,stats,report:()=>({stats,open:[...active.values()],history})};
}
const api={create,plan,update,research50};
if(typeof module!=='undefined')module.exports=api;else root.Radar42=api;
})(globalThis);
