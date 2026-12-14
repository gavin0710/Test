#!/usr/bin/env node
"use strict";
const assert=require('node:assert/strict'),data=require('./analysis-data.json'),model=require('./analysis-early'),charts=require('./analysis-research-charts'),metrics=require('./analysis-metrics'),patterns=require('./analysis-patterns'),{readSeries}=require('./research-success');
const {series,engine}=readSeries(__dirname,data.asOf);
const visibleBar=(bars,to,i)=>i!==null&&!!bars[i]&&metrics.day(bars[i][0])<=to;
assert.equal(data.earlySchema,1);let watches=0,nines=0,prefixes=0,observations=0;
for(const{id:period}of data.periods)for(let index=0;index<4;index++){
 const v=series[index][period],raw=engine.scanStructure(v.bars,v.result.dif,v.result.hist).events;
 const rows=data.earlySamples.filter(r=>r.period===period&&r.index===index);assert.equal(rows.length,raw.filter(e=>e.type==='watchBuy'&&e.i>=59).length);
 const unique=new Set();
 for(const row of rows){
  watches++;assert(!unique.has(row.watch));unique.add(row.watch);
  const w=raw.find(e=>e.type==='watchBuy'&&e.i===row.watch);assert(w);assert.equal(row.refDif,w.ref.dif);assert.equal(row.refClose,w.ref.close);
  const end=raw.find(e=>e.regionStart===w.regionStart&&e.i>=w.i&&['buy','invalid','expired'].includes(e.type));assert.deepEqual(row.resolution,end?{i:end.i,type:end.type}:null);assert.equal(row.formed,end?.type==='buy'?end.i:null);
  let run=0,first=null;for(let i=4;i<(end?.i??v.bars.length);i++){run=v.bars[i].c<v.bars[i-4].c?run+1:0;if(run===9&&i>=w.i&&first===null)first=i;}
  assert.equal(row.nine,first,'First low9 must be inside an active watch and strictly before confirmation/failure');
  if(first!==null)nines++;
  const actual=row.formed===null?null:v.result.trades.find(t=>t.entryType==='buy'&&t.entryI===row.formed);assert.deepEqual(row.exit,actual?{i:actual.exitI,type:actual.exitType}:null,'Confirmed entries preserve their own structure exit');
  for(const[at,ctx]of [[row.watch,row.contextWatch],[row.nine,row.contextNine]])if(at!==null){
   const hp=patterns.higherPeriods[period],h=hp?patterns.latestKnown(series[index][hp].bars,hp,patterns.knownAt(period,v.bars[at].t)):-1;
   assert.equal(ctx.higherUp,h>=1?series[index][hp].result.dif[h]>series[index][hp].result.dif[h-1]:null);
   if(h>=0)assert(patterns.knownAt(hp,ctx.higherAt)<=patterns.knownAt(period,v.bars[at].t));
  }
 }
 const indicator=charts.indicators(data.nineHistory[index][period]);for(const key of ['dif','dea','hist'])for(let i=0;i<v.bars.length;i++)assert(Math.abs(indicator[key][i]-v.result[key][i])<1e-8,'Research chart indicators match the live engine exactly');
 // Recompute the event stream on genuine history prefixes, including low9 before a future confirmation.
 const anchors=[rows[0]?.watch,rows.find(r=>r.nine!==null)?.nine].filter(Number.isFinite);
 for(const anchor of anchors){
  const cut=Math.min(v.bars.length,anchor+2),prefixBars=v.bars.slice(0,cut),prefixResult=engine.calculate(prefixBars),copy=series.map(s=>({...s}));copy[index][period]={bars:prefixBars,result:prefixResult};
  const rebuilt=model.buildRows(copy,[{id:period}],engine).filter(r=>r.index===index),truncated={...data,nineHistory:data.nineHistory.map(s=>({...s}))};truncated.nineHistory[index][period]=data.nineHistory[index][period].slice(0,cut);
  for(const cohort of ['nine','all']){const a=model.evaluate(truncated,{period,index,cohort}),b=model.evaluate({...truncated,earlySamples:rebuilt},{period,index,cohort});
  assert.deepEqual(a.map(r=>[r.id,r.nine,r.formed,r.resolution,r.terminal,r.complete,r.available,r.plans]),b.map(r=>[r.id,r.nine,r.formed,r.resolution,r.terminal,r.complete,r.available,r.plans]),'Future bars cannot change earlier eligible signals or prices');prefixes++;}
 }
}
assert.equal(watches,data.earlySamples.length);
for(const scope of ['all','four','same'])for(const index of ['all',0,1,2,3])for(const cohort of ['all','nine']){
 const rows=model.evaluate(data,{scope,index,cohort});
 const expected={standard:[],combined:[]};
 let resolved=0,paired=0,gained=0,lost=0,extra=0;
 for(const r of rows){
  const bars=data.nineHistory[r.index][r.period];
  const events=data.earlySamples.find(e=>e.id===r.id);
  const range=metrics.sampleRange(data,r.period,scope);
  const visible=i=>visibleBar(bars,range.to,i);
  const first=visible(events.nine)?events.nine:null;
  const buy=visible(events.formed)?events.formed:null;
  if(cohort==='nine')assert.notEqual(first,null);
  const last=events.resolution?.type==='buy'?events.exit:events.resolution;
  const hasPosition=first!==null||buy!==null;
  const finished=!!last&&visible(last.i+(hasPosition?1:0));
  assert.equal(r.complete,finished);
  if(finished)resolved++;
  const returns={};
  for(const [k,signal] of Object.entries({standard:buy,combined:first??buy})){
   const plan=r.plans[k],entry=signal!==null&&visible(signal+1)?signal+1:null;
   assert.deepEqual(plan.entry,entry===null?null:[bars[entry][0],bars[entry][1],entry]);
   if(entry!==null&&finished){
    const i=last.i+1;
    assert.deepEqual(plan.exit,[bars[i][0],bars[i][1],i]);
    assert(i>=entry);
    returns[k]=100*(bars[i][1]/bars[entry][1]-1);
    expected[k].push(returns[k]);
   }else{returns[k]=null;assert.equal(plan.exit,null);}
   assert.equal(plan.result,returns[k]);
  }
  const shared=finished&&first!==null&&buy!==null;
  assert.equal(r.paired,shared);
  if(shared){
   paired++;assert.deepEqual(r.plans.standard.exit,r.plans.combined.exit);
   if(returns.standard<=0&&returns.combined>0)gained++;
   if(returns.standard>0&&returns.combined<=0)lost++;
  }else if(finished&&first!==null&&buy===null)extra++;
  observations++;
 }
 const s=model.compare(rows);
 assert.deepEqual([s.count-s.pending,s.paired,s.gained,s.lost,s.extra.trades],[resolved,paired,gained,lost,extra]);
 for(const [k,stats] of [['standard',s.allStandard],['combined',s.allCombined]]){
  const values=expected[k],total=values.reduce((a,b)=>a+b,0),wins=values.filter(v=>v>0).length;
  assert.deepEqual([stats.trades,stats.wins,stats.mean,stats.winRate,stats.perOpportunity],
   [values.length,wins,values.length?total/values.length:null,values.length?wins/values.length:null,resolved?total/resolved:null]);
 }
 if(paired)assert(Math.abs(s.winDelta-(gained-lost)*100/paired)<1e-10);
}
// A real exit on the newest archived bar must remain pending until its next open.
let pendingExitChecks=0;
for(const {id:period} of data.periods)for(let index=0;index<4;index++){
 const event=data.earlySamples.find(r=>r.period===period&&r.index===index&&r.exit&&r.formed!==null&&data.nineHistory[index][period][r.exit.i+1]);
 if(!event)continue;
 const source=data.nineHistory[index][period],exit=event.exit.i;
 for(const nextOpen of [false,true]){
  const prefix=source.slice(0,exit+1+(nextOpen?1:0));
  assert.equal(prefix.length,exit+1+(nextOpen?1:0),'The real sample includes the requested cutoff');
  const truncated={...data,earlySamples:[event],nineHistory:data.nineHistory.map((s,i)=>i===index?{...s,[period]:prefix}:s)};
  const result=model.evaluate(truncated,{scope:'all',period,index})[0];
  assert.equal(result.complete,visibleBar(prefix,metrics.day(data.asOf),exit+1),'Missing next open is false, not undefined');
  assert.equal(result.complete,nextOpen);
  assert.deepEqual(result.plans.standard.exit,nextOpen?[source[exit+1][0],source[exit+1][1],exit+1]:null);
  pendingExitChecks++;
 }
}
assert(pendingExitChecks>0);
const bars=Array.from({length:130},(_,i)=>[new Date(Date.UTC(2020,0,i+1)).toISOString().slice(0,10),100,125,75,110]);
const row={id:'fixture',index:0,period:'D',watch:70,nine:72,formed:75,resolution:{i:75,type:'buy'},exit:{i:120,type:'topSell'},trend:'up',contextWatch:{},contextNine:{}};
const span={period:'D',index:0,from:bars[0][0],to:bars.at(-1)[0]};
const fixture={asOf:bars.at(-1)[0]+'T18:00',coverage:[span],earlySamples:[row],nineHistory:[{D:bars}]};
const sample=()=>model.evaluate(fixture,{scope:'four'})[0];
bars[73][1]=90;bars[76][1]=105;
let result=sample();
assert(result.paired);assert.equal(result.available,121);assert.equal(result.plans.combined.exit[1],100);
assert.equal(model.compare([result]).gained,1);
span.to=bars[120][0];result=sample();assert(!result.complete&&!result.paired);assert.equal(result.plans.combined.result,null,'Exit signal at cutoff needs its next open');
span.to=bars[72][0];result=sample();assert.equal(result.nine,72);assert.equal(result.formed,null);assert.equal(result.plans.combined.entry,null);
span.to=bars[73][0];result=sample();assert.equal(result.plans.combined.entry[1],90);assert.equal(result.terminal,null);
span.to=bars.at(-1)[0];row.exit=null;result=sample();assert(!result.complete);assert.equal(result.plans.standard.exit,null);
row.formed=null;row.resolution={i:74,type:'invalid'};bars[75][1]=80;result=sample();
assert.equal(result.plans.combined.exit[1],80);assert.equal(result.plans.standard.result,null);
let totals=model.compare([result]);assert.equal(totals.allStandard.winRate,null);assert.equal(totals.allStandard.perOpportunity,0);assert.equal(totals.extra.losses,1);
span.to=bars[74][0];assert(!sample().complete);
row.nine=null;row.resolution.type='expired';result=sample();assert(result.complete);assert.equal(result.available,74);assert.equal(model.compare([result]).allCombined.cash,1);
span.to=bars.at(-1)[0];row.formed=70;row.resolution={i:70,type:'buy'};row.exit={i:71,type:'stop'};
result=sample();assert(!result.paired);assert.deepEqual(result.plans.combined,result.plans.standard);assert.equal(result.plans.standard.result,0);assert.equal(model.compare([result]).allStandard.winRate,0);
row.resolution=null;row.formed=null;row.exit=null;result=sample();assert(!result.complete);assert.equal(model.compare([result]).allStandard.perOpportunity,null);
assert.equal(model.compare([]).winDelta,null);assert.equal(model.compare([]).allCombined.mean,null);
console.log('EARLY_RESEARCH_PASS',JSON.stringify({watches,nines,prefixes,observations,pendingExitChecks,pairedExits:true,cashSeparately:true,noFuture:true}));

require('./verify-forward-study.js');
