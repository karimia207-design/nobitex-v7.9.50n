import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source=await readFile(path.join(root,'web/app.js'),'utf8');
const start=source.indexOf('function computeLiveOrderFlow(');assert.ok(start>=0);
const tail=source.slice(start),next=tail.slice(1).search(/\nfunction\s+[A-Za-z_$][\w$]*\s*\(/);
const fn=tail.slice(0,next<0?tail.length:next+1);
const now=1700000000000;
const live={tradeTape:new Map()};
const context=vm.createContext({Number,Math,Array,Object,String,Map,Date,live});
vm.runInContext(fn,context);
const coin={nobitexSymbol:'TESTUSDT',orderBook:{at:now-1000,imbalance:.3,bidDepthQuote:13000,askDepthQuote:7000}};
live.tradeTape.set('TESTUSDT',[
  {time:now-5000,price:10,volume:100,type:'buy'},
  {time:now-4000,price:10,volume:80,type:'buy'},
  {time:now-3000,price:10,volume:20,type:'sell'},
  {time:now-2000,price:10,volume:30,type:'buy'},
  {time:now-1000,price:10,volume:20,type:'sell'}
]);
const flow=context.computeLiveOrderFlow(coin,now);
assert.equal(flow.available,true);
assert.equal(flow.bookFresh,true);
assert.equal(flow.tradesFresh,true);
assert.ok(flow.buyShare>.5);
assert.ok(flow.score>0);
assert.ok(flow.adjustment>0&&flow.adjustment<=4);
const stale=context.computeLiveOrderFlow({nobitexSymbol:'STALEUSDT',orderBook:{at:now-60000,imbalance:.9}},now);
assert.equal(stale.available,false,'stale book snapshots must not be used as live flow evidence');
assert.equal(stale.adjustment,0,'missing/stale flow must not create artificial positive score');
const few={nobitexSymbol:'FEWUSDT',orderBook:{at:now-2000,imbalance:0}};
live.tradeTape.set('FEWUSDT',[{time:now-1000,price:1,volume:1,type:'buy'}]);
const insufficient=context.computeLiveOrderFlow(few,now);
assert.equal(insufficient.tradesFresh,false,'fewer than five trades are insufficient for an aggressor-share estimate');
assert.equal(insufficient.available,true,'a fresh orderbook can remain an independent data source');
console.log('Order-flow tests passed: fresh orderbook, quote-notional aggressor share, stale-source rejection and missing-data neutrality.');
