// Offline regression: two WebViews share IndexedDB. No exchange, account or order API.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
import {IDBFactory} from 'fake-indexeddb';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const src=read('web/app.js');
const start=Date.parse('2026-12-19T20:02:00Z');
function fixture(){
  const indexedDB=new IDBFactory(),storage=new Map(),sent=[];
  let now=start;
  function view(serviceOwned){
    const window={addEventListener(){},NobitexNativeBridge:{isAndroid:true,serviceOwned,
      async notifyEntry(payload){sent.push(payload);return {status:'posted'}}}};
    const ctx=vm.createContext({window,indexedDB,navigator:{onLine:true},console,URL,AbortController,setTimeout,clearTimeout,
      Date:class extends Date{static now(){return now}},
      document:{hidden:false,addEventListener(){},getElementById:()=>({addEventListener(){},style:{}})},
      localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}});
    vm.runInContext(read('web/signal39.js'),ctx);
    vm.runInContext(src.slice(0,src.indexOf("if(document.readyState==='loading')"))+`\nwindow.run=code=>eval(code);})();`,ctx);
    const run=window.run;
    run(`scheduleRender=scheduleWsSync=eventLog=()=>{};marketHealthy=true;notif.enabled=true;prefs.costAssumptionsConfirmed=true;
      window.coin={symbol:'TEST',id:'test',nobitexSymbol:'TESTUSDT',bestAsk:100,bestBid:99.98,price:100,volume:2000000,quoteAt:Date.now(),priceAt:Date.now()};`);
    return run;
  }
  return {page:view(false),bg:view(true),advance:ms=>{now+=ms},sent};
}
const end=start-start%300000,key='TESTUSDT|5m';
function bars(ms=300000){
  return Array.from({length:120},(_,i)=>({t:end-(120-i)*ms,o:99,h:99.8,l:98.9,c:99.5,v:10}));
}
async function shared(){
  const f=fixture();
  for(const run of [f.page,f.bg]){
    await run('idbOpen()');assert.ok(run('idb'));
    run(`window.rec=${JSON.stringify({key,tf:'5m',sym:'TESTUSDT',fetchedAt:start-1000,candles:bars(),validation:{invalid:0,duplicates:0}})};`);
  }
  await f.page(`dbPut('candles',window.rec)`);
  return f;
}
const restore=`loadTimeframe(window.coin,'5m',0,false,true)`;
const push=`ingestLiveCandle('TESTUSDT','5m',{t:${end},o:99,h:102,l:97,c:101,v:20})`;
test('open WS updates do not hide the closed history on handoff',async()=>{
  const {page,bg,advance}=await shared();
  assert.ok((await bg(restore))?.ready);
  await page(push);
  assert.equal(page('care33.progress'),0);
  assert.equal((await bg(restore))?.candles.at(-1).t,end-300000);
  await page(push.replace('c:101','c:102'));
  advance(180001);
  await page(push.replace(String(end),String(end+300000)));
  const saved=await bg(`dbGet('candles',window.rec.key)`);
  assert.equal(saved.candles.at(-1).t,end);assert.equal(saved.candles.at(-1).c,102);
  assert.equal(saved.fetchedAt,start-1000); // a stream must not delay REST reconciliation
  assert.equal(page('care33.progress'),start+180001,'a new closed short bar must advance the watchdog');
  advance(6000);await page(push);
  assert.equal(page('care33.progress'),start+180001,'duplicate bars do not advance progress');
});
test('a dropped socket or missed interval never matures an abandoned WS update',async()=>{
  const {page,bg,advance}=await shared();
  await page(push);page('wsStop()');advance(180001);
  await page(push.replace(String(end),String(end+300000)));
  advance(600000);
  await page(push.replace(String(end),String(end+900000)));
  assert.equal((await bg(`dbGet('candles',window.rec.key)`)).candles.at(-1).t,end-300000);
  assert.equal(page('care33.progress'),0);
});
test('a delayed stream write cannot replace a newer REST fetch or retry',async()=>{
  const {page,bg,advance}=await shared();
  advance(180001);
  const late=`dbPut('candles',{...window.rec,streamAt:Date.now(),candles:[...window.rec.candles,{...window.rec.candles[0],t:${end}}]})`;
  await bg(`dbPut('candles',{...window.rec,networkError:'offline',retryAt:Date.now()+30000})`);
  assert.equal(await page(late),false);
  assert.equal((await bg(`dbGet('candles',window.rec.key)`)).networkError,'offline');
  await bg(`dbPut('candles',{...window.rec,fetchedAt:Date.now()})`);
  assert.equal(await page(late),false);
  assert.equal((await page(`dbGet('candles',window.rec.key)`)).fetchedAt,start+180001);
});
test('a provisional v44 tail cannot veto a newer REST correction or beat newer closed bars',async()=>{
  const {page,bg}=await shared();
  await page(`idbReq('candles','readwrite',o=>o.put({...window.rec,streamAt:Date.now(),candles:[...window.rec.candles,{...window.rec.candles[0],t:${end}}]}))`);
  await bg(`window.rec.fetchedAt=Date.now();window.rec.candles.at(-1).c=99.7;dbPut('candles',window.rec)`);
  await page(`dbPut('candles',window.rec)`);
  assert.equal((await page(restore))?.candles.at(-1).c,99.7);
  await page(`dbPut('candles',{...window.rec,candles:window.rec.candles.slice(0,-1),fetchedAt:Date.now()})`);
  assert.equal((await bg(restore))?.candles.at(-1).c,99.7);
});
test('zero coverage must not issue a stall alert in the Android history planner',()=>{
  const java=read('native/android/MarketMonitorService.java');
  const plan=java.slice(java.indexOf('private void plan33('),java.indexOf('private void independent33('));
  assert.ok(plan.includes('"usable"'));
  assert.doesNotMatch(plan,/showHealth\s*\(|stalled32\s*=/);
  assert.match(java,/now-pulse33<45000 && !stalled32 && !needsCoverage45/);
  assert.match(java,/now - pendingEngineSince < ENGINE_STALL[^;]*return;\s*showHealth\(true\)/);
  assert.match(java,/age > STALE_AFTER && !stale[^}]*showHealth\(true\)/);
});
test('closed synthetic candles → two quotes → durable signal → one Android bridge call',async()=>{
  const {page,advance,sent}=fixture();
  const series={};
  for(const [tf,ms] of Object.entries({'5m':300000,'15m':900000,'1h':3600000,'4h':14400000})){
    const a=series[tf]=bars(ms);
    a.forEach((b,i)=>{
      const c=99.42+(i-119)*.055+(i%2?.14:-.14);
      Object.assign(b,{o:c-.05,c,l:c-.22,h:c+.22,v:i===119?25:10});
    });
    if(tf==='4h'){a[80].h=112;a[109].l=97.6;}
    if(tf==='5m')Object.assign(a.at(-1),{o:99.3,c:100,h:100.1});
  }
  const minutes=series['5m'].flatMap((bar,i)=>[0,1,2].map(j=>({
    ...bar,t:end-(360-3*i-j)*60000,v:bar.v/3
  })));
  series['3m']=page(`aggregate3mFrom1m(${JSON.stringify(minutes)})`);
  assert.equal(series['3m'].length,120);
  page(`window.record={tfMap:Object.fromEntries(Object.entries(${JSON.stringify(series)}).map(([k,b])=>[k,{...analyzeTimeframe(b,k,'Nobitex'),fetchedAt:Date.now()}]))};
    const send=notifyEntryOpportunity;notifyEntryOpportunity=op=>window.delivery=send(op);`);
  const publish=()=>page(`publishOpportunity(window.coin,window.record,true)`);
  page('window.coin.volume=1');assert.equal(publish().executionEligible,false);
  page('window.coin.volume=2000000');const first=publish();
  assert.equal(first.candidateCount,1,JSON.stringify(first.reasons));
  advance(6001);assert.equal(publish().triggerReady,false);assert.equal(sent.length,0);
  page('window.coin.quoteAt=Date.now()');assert.equal(publish().triggerReady,true);
  assert.equal(await page('window.delivery'),'posted');
  await page('notifyEntryOpportunity(opportunityState.get(window.coin.id))');
  assert.equal(sent.length,1);assert.equal(sent[0].confirmed,true);assert.equal(sent[0].symbol,'TESTUSDT');
  const audit=await page('window.Signal39.report()');
  assert.equal(audit.signals.length,1);assert.equal(audit.events.at(-1).status,'posted');
});
