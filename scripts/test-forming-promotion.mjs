import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source=await readFile(path.join(root,'web/app.js'),'utf8');
function extract(name){const start=source.indexOf(`function ${name}(`);assert.ok(start>=0,`missing ${name}`);const tail=source.slice(start),next=tail.slice(1).search(/\nfunction\s+[A-Za-z_$][\w$]*\s*\(/);return tail.slice(0,next<0?tail.length:next+1);}
const guard=vm.createContext({Number,Math});
vm.runInContext(extract('formingModePromotionGuard'),guard);
const analysis={tfMap:{'1h':{trendScore:38,bearishReversalScore:40},'4h':{trendScore:32,bearishReversalScore:45}}};
assert.equal(guard.formingModePromotionGuard({id:'pullback'},analysis),true);
assert.equal(guard.formingModePromotionGuard({id:'recovery'},analysis),false,'recovery watch must never be promoted as an entry strategy');
assert.equal(guard.formingModePromotionGuard({id:'pullback'},{tfMap:{'1h':{trendScore:38,bearishReversalScore:90},'4h':{trendScore:32,bearishReversalScore:45}}}),false);

const now=Date.now();
const risk={entry:100,stopLoss:97,takeProfit:107,rrNet:2.2,spread:.001,integrity:{valid:true},positionSize:1,notional:100,riskAmount:3,support:98,ceiling:110};
const coin={quoteAt:now,marketClosed:false,bestAsk:100,bestBid:99.9,price:100,volume:200000};
const record={tfMap:{'1h':{trendScore:38},'4h':{trendScore:32},'15m':{ready:true,candles:[]},'5m':{ready:true,candles:[]}},risk,snapshotMeta:{dataCoherent:true}};
let techReady=true, riskAllowed=true, framesReady=true;
const context=vm.createContext({
  Date,Number,Math,Array,Object,String,Set,
  marketHealthy:true,prefs:{costAssumptionsConfirmed:true,capital:1000,minRR:2},
  finalizeRecord:(_c,r)=>r,computeDecision:()=>({risks:[],rows:[]}),
  computeOpportunityDiscovery:()=>({candidate:true,formingOnly:true,modes:[],formingModes:[{id:'pullback',label:'اصلاح و بازگشت',score:58,reason:'پولبک در حال شکل‌گیری'}],score:58,tradeabilityScore:80,rankingScore:62,tradeability:{score:80},support:98,resistance:110}),
  strategyContextDiagnostics:()=>({}),computeSurveillanceEligibility:()=>({eligible:true}),
  universalExecutionRiskFailures:()=>riskAllowed?[]:[{name:'R/R',ok:false,val:1.2,need:2}],
  formingModePromotionGuard:()=>true,closedFrame:()=>framesReady,
  assessStrategyTrigger:()=>({ready:techReady&&riskAllowed,technicalReady:techReady,reasons:techReady?[]:['منتظر ماشه'],fresh15:true,fresh5:true,context15:techReady,trigger5:techReady,entryZoneOk:techReady,volumeRatio:1.2,trend15:50,rsi15:55,rsi5:56,triggerLevel:100,entryLow:99.7,entryHigh:100.8,entryReference:100,setup:'پولبک تأییدشده',entryReason:'کندل بسته‌شده ۱۵m/۵m'}),
});
vm.runInContext(extract('computeEntryOpportunity'),context);
let op=context.computeEntryOpportunity(coin,record);
assert.equal(op.triggerReady,true,'forming setup should be promotable after strict 15m/5m technical confirmation and risk clearance');
assert.equal(op.promotedFromForming,true);
assert.equal(op.pipelineStage,'entry-confirmed');
techReady=false;op=context.computeEntryOpportunity(coin,record);
assert.equal(op.triggerReady,false,'no closed-candle trigger must not become entry');
assert.equal(op.formingOnly,true);
techReady=true;riskAllowed=false;op=context.computeEntryOpportunity(coin,record);
assert.equal(op.technicalTriggerReady,true);
assert.equal(op.triggerReady,false,'technical confirmation must not bypass economic/risk gates');
assert.equal(op.pipelineStage,'technical-confirmed-risk-blocked');
framesReady=false;op=context.computeEntryOpportunity(coin,record);
assert.equal(op.triggerReady,false);
assert.match(op.reasons.join(' '),/داده معتبر و بسته‌شده/);
assert.doesNotMatch(source,/if\(discovery\.formingOnly\)\s*\{\s*const mode=discovery\.formingModes/,'old observation-only early return must be removed');
console.log('Forming-promotion tests passed: forming candidate reaches 15m/5m trigger; no trigger, missing frames and economic risk failures still block entry.');
