import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source=await readFile(path.join(root,'web/app.js'),'utf8');
const start=source.indexOf('function aggregate3mFrom1m(');
assert.ok(start>=0,'3m aggregation helper must exist');
const tail=source.slice(start),next=tail.slice(1).search(/\nfunction\s+[A-Za-z_$][\w$]*\s*\(/);
const fn=tail.slice(0,next<0?tail.length:next+1);
const context=vm.createContext({TIMEFRAMES:{'1m':{seconds:60}},Math,Array,Map,Date,
  dropOpenCandleStrict:(bars,key,asOf)=>bars.filter(b=>b.t+60000<=asOf)});
vm.runInContext(fn,context);
const base=Date.UTC(2026,11,26,10,0,0),minute=[];
for(let i=0;i<6;i++)minute.push({t:base+i*60000,o:100+i,h:101+i,l:99+i,c:100.5+i,v:10+i});
minute.push({t:base+6*60000,o:106,h:107,l:105,c:106.5,v:16});
const complete=context.aggregate3mFrom1m(minute,base+6*60000+30000);
assert.equal(complete.length,2,'two complete 3m candles should form from six contiguous closed 1m bars');
assert.deepEqual(JSON.parse(JSON.stringify(complete[0])),{t:base,o:100,h:103,l:99,c:102.5,v:33,tf:'3m'});
assert.deepEqual(JSON.parse(JSON.stringify(complete[1])),{t:base+180000,o:103,h:106,l:102,c:105.5,v:42,tf:'3m'});
const withGap=minute.filter(b=>b.t!==base+4*60000);
assert.equal(context.aggregate3mFrom1m(withGap,base+6*60000+30000).length,1,'incomplete group must be discarded rather than interpolated');
const deriveStart=source.indexOf('function derive3mBarsFromMinuteFrame(');
assert.ok(deriveStart>=0,'derived feed validator must exist');
const deriveTail=source.slice(deriveStart),deriveNext=deriveTail.slice(1).search(/\nfunction\s+[A-Za-z_$][\w$]*\s*\(/);
const deriveFn=deriveTail.slice(0,deriveNext<0?deriveTail.length:deriveNext+1);
vm.runInContext(deriveFn,context);
const validFrame={ready:true,stale:false,candles:minute,validation:{invalid:0,duplicates:0}};
assert.equal(context.derive3mBarsFromMinuteFrame(validFrame,base+6*60000+30000).length,2);
for(const badFrame of [
  {...validFrame,ready:false},
  {...validFrame,stale:true},
  {...validFrame,networkError:'offline'},
  {...validFrame,validation:{invalid:1,duplicates:0}},
  {...validFrame,validation:{invalid:0,duplicates:1}}
]) assert.equal(context.derive3mBarsFromMinuteFrame(badFrame,base+6*60000+30000).length,0,'invalid or stale 1m frame must not feed 3m');

assert.match(source,/resolution=\$\{TIMEFRAMES\[tfKey\]\.nobitex\}/);
assert.match(source,/TIMEFRAMES\[tfKey\]\.derived/,'derived 3m must not be requested directly from Nobitex');
assert.match(source,/public:candle-\$\{symbol\}-\$\{tf\}/);
console.log('3m aggregation passed: closed, aligned 1m bars aggregate; gaps and open bars are rejected; no unsupported 3m API request is made.');
