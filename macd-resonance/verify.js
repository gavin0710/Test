#!/usr/bin/env node
"use strict";
const fs=require("fs"),vm=require("vm"),assert=require("node:assert/strict"),path=require("path");
const root=__dirname,html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const script=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert(script,"Dashboard script missing");new vm.Script(script,{filename:"dashboard.js"});
const cut=script.indexOf('byId("refresh").onclick=load;');assert(cut>0,"Engine isolation failed");
const sandbox={window:{},document:{},console};
vm.createContext(sandbox);
vm.runInContext(script.slice(0,cut)+";this.testApi={calculate,scanStructure,analyzeLifecycle,projectNext,projectionHTML,isFocusedProjection,resample,resampleHourly,completedPeriodBars,shNow,ema,localWave};",sandbox,{timeout:3000});
const {calculate,scanStructure,analyzeLifecycle,projectNext,resample,resampleHourly,completedPeriodBars,shNow,ema}=sandbox.testApi;
let assertions=0;
function ok(value,label){assert(value,label);assertions++}
function equal(actual,expected,label){assert.equal(actual,expected,label);assertions++}
function fake({gap=3,side="bottom",prices2,difs2,wickOnly=false}={}){
 const bottom=side==="bottom",c1=bottom?[100,99,98,97]:[100,101,102,103],
 c2=prices2||(bottom?[96,95.5,95]:[104,104.5,105]),
 d1=bottom?[-1,-2,-2.5,-2.2]:[1,2,2.5,2.2],
 d2=difs2||(bottom?[-1.8,-1.7,-1.6]:[1.8,1.7,1.6]);
 const prices=[...c1,...Array(gap).fill(100),...c2];
 const dif=[...d1,...Array.from({length:gap},(_,i)=>bottom?.2+i*.1:-.2-i*.1),...d2];
 const hist=[...Array(4).fill(bottom?-1:1),...Array(gap).fill(bottom?1:-1),...Array(c2.length).fill(bottom?-1:1)];
 const bars=prices.map((c,i)=>({t:"t"+String(i).padStart(3,"0"),o:c,c,h:c+(wickOnly&&i>=4+gap?10:.2),l:c-(wickOnly&&i>=4+gap?10:.2)}));
 return {bars,dif,hist,result:scanStructure(bars,dif,hist)}
}
const event=(f,type)=>f.result.events.find(e=>e.type===type);
for(const gap of [0,1,2]){
 const f=fake({gap});ok(!event(f,"watchBuy"),"Must reject "+gap+" non-green separators");
}
for(const gap of [3,4,6]){
 const f=fake({gap});ok(!!event(f,"watchBuy"),"Accept "+gap+" consecutive opposite columns");
 ok(!!event(f,"buy"),"DIF first upturn should buy with "+gap+" separators");
}
const top=fake({side:"top"});ok(!!event(top,"watchSell"),"Top divergence");ok(!!event(top,"sell"),"Top DIF downturn");
ok(!event(fake({prices2:[98,99,100]}),"watchBuy"),"No closing-price breakdown");
ok(!event(fake({prices2:[97,98,99]}),"watchBuy"),"Equal low close is not a breakdown");
ok(!event(fake({prices2:[99,99,99],wickOnly:true}),"watchBuy"),"Intrabar wick lows never count");
ok(!event(fake({difs2:[-2.8,-2.9,-3]}),"watchBuy"),"DIF new minimum invalid");
ok(!event(fake({difs2:[-2.5,-2.4,-2.3]}),"watchBuy"),"Equal DIF low invalid");
ok(!event(fake({side:"top",difs2:[2.5,2.4,2.3]}),"watchSell"),"Equal top DIF invalid");
const later=fake({prices2:[98,97,96],difs2:[-1.8,-1.9,-1.7]});
equal(event(later,"watchBuy").i,9,"Divergence only at actual closing breakdown");
equal(event(later,"buy").i,9,"DIF turn on arming bar is buy");
const watch=fake({difs2:[-1.5,-1.6,-1.7]});
equal(watch.result.state,"watchBuy","Pending bottom not a buy signal");
ok(!event(watch,"buy"),"No premature buy");
const invalid=fake({difs2:[-1.8,-2.3,-2.6]});
ok(!!event(invalid,"watchBuy"),"Early divergence appeared");
ok(!!event(invalid,"invalid"),"Later DIF breaks reference and invalidates watch");
equal(invalid.result.state,"neutral","Invalid watch not active");
const futureCross=fake({difs2:[-1.5,-1.6,-1.7]});
futureCross.bars.push({t:"t999",o:96,c:96,h:97,l:95});
futureCross.dif.push(-1.6);futureCross.hist.push(.2);
const crosses=scanStructure(futureCross.bars,futureCross.dif,futureCross.hist);
ok(crosses.events.some(e=>e.type==="buy"&&e.atCross),"First opposite-color bar may complete DIF first turn");
const noCross=fake({difs2:[-1.5,-1.6,-1.7]});
noCross.bars.push({t:"t999",o:96,c:96,h:97,l:95});
noCross.dif.push(-1.8);noCross.hist.push(.2);
const expired=scanStructure(noCross.bars,noCross.dif,noCross.hist);
ok(!expired.events.some(e=>e.type==="buy"),"Opposite bar without DIF turn must not buy");
ok(expired.events.some(e=>e.type==="expired"),"Expired region is auditable");
// Do not skip a nearer same-color region whose separator is too short:
const earlier=fake({gap:3,difs2:[-1.8,-1.9,-2]}),b3=earlier.bars.slice();
const dif3=earlier.dif.slice(),hist3=earlier.hist.slice();
for(let i=0;i<2;i++){b3.push({t:"m"+i,o:100,c:100,h:100,l:100});dif3.push(.2+i*.1);hist3.push(1)}
for(let i=0;i<3;i++){b3.push({t:"n"+i,o:90,c:90-i,h:100,l:80});dif3.push(-1.2-i*.1);hist3.push(-1)}
const nearest=scanStructure(b3,dif3,hist3);
ok(!nearest.events.some(e=>e.type==="watchBuy"&&e.regionStart===earlier.bars.length+2),"Never skip closest same-color region");
// Projection math precise: next DIF = (11/13) EMA12 - (25/27) EMA26 + (28/351) P
const e12=100,e26=102,current=-2,previous=-1.9,reference=-2.5;
const projection=projectNext({bars:[{c:99}],dif:[previous,current],dea:[-1.3,-1.3],ema12:[e12],ema26:[e26],
active:{mode:"watch",sign:-1,ref:{dif:reference}}});
ok(projection.turnPrice>projection.lossPrice,"Buying threshold above invalidation for bottom");
const testDIF=p=>projection.a+projection.k*p;
ok(Math.abs(testDIF(projection.turnPrice)-current)<1e-8,"Turn price inversion exact");
ok(Math.abs(testDIF(projection.lossPrice)-reference)<1e-8,"Invalidation inversion exact");
ok(Number.isFinite(projection.colorPrice),"Histogram color boundary computed");
const oldDIF=projectNext({bars:[{c:99}],dif:[-2.2,-2],dea:[-1.3],ema12:[100],ema26:[102],active:{mode:"watch",sign:-1,ref:{dif:-2.5}}});
equal(oldDIF.turnPrice,null,"Continued DIF ascent is not a new first turn");
const times=["09:45","10:00","10:15","10:30","10:45","11:00","11:15","11:30","13:15","13:30","13:45","14:00","14:15","14:30","14:45","15:00"];
const minute=times.map((t,i)=>({t:"2026-11-12T"+t,o:100+i,c:100+i+.4,h:101+i,l:99+i}));
equal(resample(minute,6).length,3,"90m non-overlapping buckets");
equal(resample(minute,6)[1].t,"2026-11-12T14:00","90m middle bar ends at 14:00");
const hourly=[minute[3],minute[7],minute[11],minute[15]];
equal(resampleHourly(hourly).length,2,"120m morning/afternoon buckets");
equal(resampleHourly(hourly)[0].t,"2026-11-12T11:30","120m morning close");
for(const missing of [0,1,5]){
 const partial=minute.filter((_,i)=>i!==missing);
 for(const size of [4,6,8]){
  const expected=Array.from(resample(minute,size).filter((_,i)=>i!==Math.floor(missing/size)),b=>b.t);
  assert.deepEqual(Array.from(resample(partial,size),b=>b.t),expected,"A missing slot drops only its own bucket");
 }
}
const irregular={...minute[0],t:"2026-11-12T09:46"};
equal(resample([irregular,...minute.slice(1)],6).length,2,"Off-grid timestamp cannot fill the 09:45 slot");
const completeAfternoon=resampleHourly(hourly.slice(1));
equal(completeAfternoon.length,1,"120m must never pair morning and afternoon hours");
equal(completeAfternoon[0].t,"2026-11-12T15:00","A missing morning hour does not discard the valid afternoon session");
equal(completeAfternoon[0].o,hourly[2].o,"120m afternoon open comes from the 14:00 hour");
const augmented=completedPeriodBars({"15":minute,"60":[{...hourly[0],c:100.01}]},"2026-11-12T15:01");
equal(augmented["60"].length,4,"Direct 60m delivery can extend or fill the archive without replacing its coverage");
equal(augmented["60"][0].c,100.01,"Verified direct 60m candle takes precedence for the same timestamp");
equal(augmented["120"].length,2,"Two hours from either source still close a session");
const unfinished=completedPeriodBars({"15":minute,"60":hourly},"2026-11-12T15:00");
equal(unfinished["15"].at(-1).t,"2026-11-12T14:45","Do not admit a source bar until after its label minute");
equal(unfinished["90"].at(-1).t,"2026-11-12T14:00","Ignore the unfinished final 60m bucket in the 90m view");
equal(unfinished["120"].at(-1).t,"2026-11-12T11:30","Ignore incomplete afternoon session");
const weeklyProbe=[{t:"2026-11-06"},{t:"2026-11-12"},{t:"2026-11-13"}];
equal(completedPeriodBars({"102":weeklyProbe},"2026-11-13T15:07").W.length,1,"The current Shanghai week remains open before the Friday close buffer");
equal(completedPeriodBars({"102":weeklyProbe},shNow(new Date("2026-11-13T07:08:00Z"))).W.at(-1).t,"2026-11-13","Friday weekly close is independent of the browser's timezone");
equal(completedPeriodBars({"102":weeklyProbe},shNow(new Date("2026-11-15T16:00:00Z"))).W.at(-1).t,"2026-11-13","A completed Friday bar stays completed on Shanghai Monday");
equal(ema(Array(70).fill(100),12).at(-1),100,"EMA constant input");
equal(calculate(Array.from({length:40},(_,i)=>({t:"t"+i,o:100,c:100,h:100,l:100}))),null,"Insufficient bars");
const simple=calculate(Array.from({length:110},(_,i)=>({t:"t"+i,o:100+i*.05,c:100+i*.05,h:101+i*.05,l:99+i*.05})));
ok(simple&&Number.isFinite(simple.dif.at(-1)),"MACD price calculation");
ok(simple.projection!==null,"Projection attached to each complete signal unit");
// Exercise the shared time slots with missing history and different first trade dates.
vm.runInContext(`
 const a=calculate(Array.from({length:100},(_,i)=>({t:"T"+String(i).padStart(3,"0"),o:100,c:100,h:100,l:100})));
 const b=calculate(a.bars.filter((_,i)=>i>=12&&i!==93));
 store={0:{D:a},1:{D:b}};
 visibleBars=15;
 this.marketLatest={range:chartWindow(),a:visible(0),b:visible(1)};
 marketEndByPeriod.set("D","T020");
 this.marketHistory={range:chartWindow(),b:visible(1)};
 marketEndByPeriod.clear();
 historyTimelines.clear();
 store={};
`,sandbox);
const {marketLatest,marketHistory}=sandbox;
equal(marketLatest.range.startT,"T085","Latest window contains 15 common time slots");
equal(marketLatest.a.bars.length,15,"Complete series fills every common time slot");
equal(marketLatest.b.bars.length,14,"Missing quote is never fabricated");
equal(marketLatest.b.slots[8],9,"A missing quote leaves its time slot open");
equal(marketHistory.range.endT,"T020","Historical end is selected by time");
equal(marketHistory.b.slots[0],6,"Later series starts at its actual position within the same window");
// Profit classification uses exactly one initial buy and its first matched exit/stop.
const winCalc=()=>{
 const parse=fs.readFileSync(path.join(root,"index.html"),"utf8").match(/<script>([\s\S]*?)<\/script>/)?.[1];
 const section=parse.slice(parse.indexOf("function tradeSummary("),parse.indexOf("function renderWinRates("));
 return vm.runInNewContext(section+";tradeSummary");
};
const winRate=winCalc();

// A shared latest time must identify indices whose completed minute bars lag behind it.
const freshness = vm.runInContext("(" + (() => {
 const elements = {};
 document.getElementById = id => elements[id] ||= {};
 const minuteSeries = t => ({"15": {bars: [{t}]}});
 store = {
  0: minuteSeries("2026-11-16T15:00"),
  1: minuteSeries("2026-11-16T15:00"),
  2: minuteSeries("2026-11-16T15:00"),
  3: minuteSeries("2026-11-13T15:00")
 };
 paintDataSource(0);
 const lagging = elements.updated.textContent;
 store[3] = minuteSeries("2026-11-16T15:00");
 paintDataSource(0);
 const current = elements.updated.textContent;
 store = {};
 paintDataSource(0);
 return {lagging, current, missing: elements.updated.textContent};
}).toString() + ")()", sandbox);
ok(freshness.lagging.includes("科创50未同步"),"Latest timestamp also identifies the lagging index");
ok(freshness.current.includes("2026-11-16 15:00")&&!freshness.current.includes("未同步"),"All four minute timestamps match");
equal(freshness.missing,"暂无已完成15分K线","Empty market feed does not present a timestamp");
const testTrades=[
 {entryClose:100,exitClose:105,exitType:"topSell"},
 {entryClose:100,exitClose:98,exitType:"stop"},
 {entryClose:100,exitClose:100,exitType:"topSell"}
];
const sample=winRate(testTrades);
equal(sample.completed,3,"Exactly three completed trades");
equal(sample.wins,1,"One positive return is successful");
equal(sample.losses,1,"One negative return is unsuccessful");
equal(sample.flats,1,"Breakeven is not a successful trade");
equal(sample.sellExits,2,"Top sell exit count distinct");
equal(sample.stopExits,1,"Stop exit included in success-rate denominator");
ok(Math.abs(sample.winRate-100/3)<1e-8,"Win rate = profitable exits / all completed exits");
equal(winRate([]).winRate,null,"No completed trades means missing win rate, not zero");
equal(winRate([{entryClose:0,exitClose:100,exitType:"topSell"}]).completed,0,"Invalid entry price excluded");
// Lifecycle tests: first turn is buy; later qualifying turns before three opposite-color
// columns are second and third structure, with a reference DIF break causing a stop.
function campaign({stop=false,top=false,breakAfterThree=false,closingAt=23}={}){
 const dif=Array(36).fill(-.8);
 [dif[9],dif[10],dif[11],dif[12],dif[13],dif[14],dif[15],dif[16],dif[17],dif[18]]=
 [-1.5,-1.4,-1.3,-1.5,-1.7,-1.6,-1.75,-1.85,-1.70,stop?-2.1:-1.65];
 const hist=Array(36).fill(-.5);
 if(breakAfterThree){
  hist[19]=1;hist[20]=1;hist[21]=1;dif[22]=-2.5;
 }
 const bars=dif.map((value,i)=>({t:"2026-01-"+String(1+Math.floor(i/4)).padStart(2,"0")+"T"+String(i).padStart(2,"0"),c:100+i*.1}));
 const events=[{type:"watchBuy",i:9,t:bars[9].t,regionStart:4,ref:{dif:-2,close:102}},
  {type:"buy",i:10,t:bars[10].t,regionStart:4,ref:{dif:-2,close:102}}];
 if(top)events.push({type:"sell",i:closingAt,t:bars[closingAt].t,regionStart:21,ref:{dif:3,close:103}});
 return analyzeLifecycle(bars,dif,hist,events);
}
const first=campaign();
equal(first.counts.watch,1,"One qualifying bottom divergence");
equal(first.counts.formed,1,"One first structure");
equal(first.counts.second,1,"Second DIF upturn");
equal(first.counts.third,1,"Third DIF upturn");
equal(first.counts.buy,3,"First, second, third buys all counted");
equal(first.counts.sell,0,"No invented top sell");
equal(first.counts.open,1,"Unpaired buy retained");
equal(first.trades.length,0,"No synthetic closing trade without sell/stop");
const st=campaign({stop:true});
equal(st.counts.failStop,1,"DIF breaking original reference before 3 opposite columns triggers stop");
equal(st.counts.stopExits,1,"Stop closes open position only once");
equal(st.counts.open,0,"Stopped position not considered pending");
equal(st.losses[0].i,18,"Stop event bar index auditable");
equal(st.losses[0].holdBars,8,"Stop duration in completed bars");
equal(st.trades[0].exitType,"stop","Stop exit never counted as top sell");
equal(st.counts.sellExits,0,"Stop excluded from matched top exits");
const sold=campaign({top:true});
equal(sold.counts.sell,1,"Top structure produces one sale signal");
equal(sold.counts.sellExits,1,"Bottom buy and same-timeframe top sell paired");
equal(sold.counts.stopExits,0,"Valid top exit not counted as stop");
equal(sold.counts.open,0,"Matched trade no longer pending");
equal(sold.trades[0].exitType,"topSell","Top exit tagged distinctly");

// A top-side DIF breakout after a PAIRed top exit is a linked correction buy,
// provided fewer than three consecutive non-red histogram columns elapsed.
function topCorrection({equal=false,tooLate=false,unpaired=false,secondExit=false,stopOnBar23=false,enableStop=false}={}){
 const n=40,bars=Array.from({length:n},(_,i)=>({t:"T"+String(i).padStart(3,"0"),o:100+i,c:100+i,h:101+i,l:99+i}));
 const dif=Array(n).fill(1),hist=Array(n).fill(1);
 dif[20]=2;dif[21]=2.35;dif[22]=equal?2.5:2.8;
 dif.fill(equal?2.4:2.9,23);
 if(stopOnBar23)dif[23]=2.5;
 const raw=[{type:"sell",i:20,t:bars[20].t,regionStart:18,ref:{dif:2.5,close:100}}];
 if(!unpaired)raw.unshift({type:"buy",i:10,t:bars[10].t,regionStart:8,ref:{dif:-2,close:90}});
 if(tooLate){hist[21]=-1;hist[22]=-1;hist[23]=-1;dif[22]=2.4;dif[23]=2.4;dif[24]=2.9}
 if(secondExit){raw.push({type:"sell",i:30,t:bars[30].t,regionStart:28,ref:{dif:3.3,close:120}})}
 return analyzeLifecycle(bars,dif,hist,raw,{enableCorrectionStop:enableStop});
}
const corrected=topCorrection();
equal(corrected.counts.correctionBuy,1,"Top DIF high breakout opens one linked correction buy");
equal(corrected.events.filter(e=>e.type==="correctionBuy").length,1,"Correction event appears once");
equal(corrected.trades.length,1,"Original top-sell leg closed normally");
equal(corrected.trades[0].exitType,"topSell","Correction requires actual completed top sale");
equal(corrected.position?.entryType,"correctionBuy","Correction stays open absent later sell");
equal(corrected.position?.campaignI,10,"Correction retains the original buy index");
equal(corrected.position?.originalEntryT,"T010","Original entry date preserved");
equal(corrected.position?.correctionCount,1,"Correction sequence is named");
equal(topCorrection({equal:true}).counts.correctionBuy,0,"DIF equal to reference high cannot trigger correction");
equal(topCorrection({tooLate:true}).counts.correctionBuy,0,"Three opposite histogram columns invalidate correction");
equal(topCorrection({unpaired:true}).counts.correctionBuy,0,"Unpaired top sell never opens phantom correction");

const noAutomaticStop=topCorrection({stopOnBar23:true});
equal(noAutomaticStop.counts.correctionStop,0,"Website trading rules do not execute unconfirmed correction stop proposals");
equal(noAutomaticStop.position?.entryType,"correctionBuy","Normal live strategy continues to hold without candidate stop execution");
ok(/const lifecycle=analyzeLifecycle\(bars,dif,hist,structure\.events,\{enableCorrectionStop:true\}\)/.test(script),"Correction stop flows into actual calculate rather than only simulated standalone analysis");
const stoppedCorrection=topCorrection({stopOnBar23:true,enableStop:true});
equal(stoppedCorrection.counts.correctionBuy,1,"Correction buy confirmed above previous top reference");
equal(stoppedCorrection.counts.correctionStop,1,"DIF touching reference high on next completed bar causes correction stop");
equal(stoppedCorrection.trades.length,2,"Original top exit and correction stop are separate audited legs");
equal(stoppedCorrection.trades[1].exitType,"correctionStop","Correction stop has dedicated exit category");
equal(stoppedCorrection.trades[1].exitI,23,"Stop is on first completed bar after correction entry");
equal(stoppedCorrection.trades[0].campaignI,stoppedCorrection.trades[1].campaignI,"Correction loss remains linked to same campaign");
equal(stoppedCorrection.position,null,"Stopped correction must not remain open");
equal(stoppedCorrection.counts.stopExits,1,"Correction stop contributes to stop exits");
equal(stoppedCorrection.events.filter(e=>e.type==="correctionStop").length,1,"No repeated stop for a closed correction");
equal(stoppedCorrection.counts.correctionBuy,1,"No automatic re-buy following stopped correction without new paired top sale");

const pending=topCorrection();
const expectedRef=pending.events.find(e=>e.type==="correctionBuy")?.refDIF;
ok(Number.isFinite(expectedRef),"Synthetic top correction has original DIF reference high");
const projectionCorrection=projectNext({bars:[{c:101}],dif:[1.2,1.9],dea:[1.2,1.4],
 ema12:[100],ema26:[102],cycles:[],position:null,
 correctionPending:{refDIF:2.5,originalEntryT:"T010",oppositeStreak:1}});
equal(projectionCorrection.mode,"correction","Unfinished linked top exit displays next-close correction condition");
ok(Math.abs((projectionCorrection.a+projectionCorrection.k*projectionCorrection.rebuyPrice)-2.5)<1e-8,
 "Correction trigger reverse-solves the original top area DIF high");
const soldAgain=topCorrection({secondExit:true});
equal(soldAgain.trades.length,2,"Rebuy and second top sell form two auditable legs");
equal(soldAgain.trades[0].campaignI,soldAgain.trades[1].campaignI,"Both legs link the same original buy");
equal(soldAgain.trades[1].entryType,"correctionBuy","Second leg identifies correction entry");
equal(soldAgain.counts.completed,2,"Completed correction counts as a leg, not an independent root campaign");
ok(html.includes('id="density-minus"')&&html.includes('id="density-plus"'),"K-line density +/- buttons present");
ok(html.includes('id="history-fold"')&&script.includes("collectHistoryEvents"),"Historical events remain available in the history log");
ok(!html.includes('id="quickfilter"')&&!html.includes('id="history-slider"'),"The chart toolbar has no duplicate filter or global slider row");
ok(html.split('id="methods"')[1]?.split("</details>")[0].includes("波浪分组成功率待验证"),"Methodology discloses the unvalidated wave grouping");
ok(html.includes("纠错买回"),"Correction event and linked trade report are visible");

const unpairedSell=analyzeLifecycle(
 Array.from({length:28},(_,i)=>({t:"t"+i,c:100})),Array(28).fill(2),Array(28).fill(1),
 [{type:"sell",i:20,t:"t20",regionStart:16,ref:{dif:3,close:100}}]);
equal(unpairedSell.counts.sell,1,"Raw top sell signal preserved");
equal(unpairedSell.counts.unpairedSells,1,"Unpaired sell flagged instead of phantom trade");
equal(unpairedSell.counts.sellExits,0,"No sell trade without prior buy");
const safe=campaign({breakAfterThree:true});
equal(safe.counts.failStop,0,"Three consecutive opposite colors terminate stop guard before later reference break");
equal(safe.counts.open,1,"No fabricated stop after campaign ended");
if(fs.existsSync(path.join(root,"data","latest.json"))){
 const snap=JSON.parse(fs.readFileSync(path.join(root,"data","latest.json"),"utf8"));
 ok(Array.isArray(snap.data)&&snap.data.length===4,"Four market indexes");
 for(const item of snap.data)for(const bars of Object.values(item)){
  ok(Array.isArray(bars)&&bars.length>=60,"Verified OHLC series");
  for(const b of bars)ok(Number.isFinite(b.c)&&Number.isFinite(b.o)&&b.h>=b.l,"OHLC integrity");
 }
}

const local=sandbox.testApi.localWave;
const barsForWaves=[10,11,12,13,12,11,10,9,8,9,10,11,12,11,10,9,8,9,10,11,12].map((p,i)=>({t:"T"+i,c:p,o:p,h:p+.1,l:p-.1}));
const waveData=local(barsForWaves);
ok(waveData.at[8].direction==="down","Last confirmed high at index 3 detected only after index 6");
ok(waveData.at[8].pivotAt===3,"Correct previous confirmed high pivot");
ok(waveData.at[11].direction==="up","Low at index 8 only confirms on index 11");
ok(waveData.at[10].direction==="down","No use of future right-hand bars before confirmation");
ok(waveData.at[15].direction==="down","New high at 12 becomes confirmed index 15");
ok(waveData.at[18].direction==="down","New low at 16 cannot confirm before index 19");
ok(waveData.at[19].direction==="up","New low at 16 confirms index 19");
ok(!html.includes('id="wave-entry-body"'),"Wave win-rate subgroup removed from main view for current optimization phase");
ok(html.includes('id="replay-confluence"'),"Historically synchronized four-index signal comparison is available");
ok(!html.includes('id="replay-tag"'),"User did not request a review tagging form");
ok(!html.includes('拟纠错止损')&&!html.includes('研究拟止损'),"No obsolete hypothetical stop text in official dashboard");
ok(script.includes('analyzeLifecycle(bars,dif,hist,structure.events,{enableCorrectionStop:true})'),"Production MACD analysis has correction stop explicitly enabled");
ok(html.includes('value="correctionStop"')&&html.includes('纠错止损'),"Historical replay has actual correction stop filter");
ok(html.includes('id="replay-confluence"'),"Four-chart historical resonance remains available");

// Independent ledger: new bottom has a new risk unit even when an older one remains open.
function overlappingLedger({breakNew=true,topExit=true}={}){
 const bars=Array.from({length:27},(_,i)=>({t:"T"+String(i).padStart(3,"0"),
  o:100+i*.3,c:100+i*.3,h:100+i*.3+.2,l:100+i*.3-.2}));
 const d=Array(27).fill(-1.2),h=Array(27).fill(-1);
 d[4]=-1.7;d[5]=-1.6;d[6]=-1.5;
 for(let i=6;i<12;i++)h[i]=1;
 d[12]=-1.4;d[13]=-1.55;d[14]=breakNew?-1.9:-1.6;
 d[17]=-4.0; // expired structure A must never re-arm its old DIF stop
 for(let i=18;i<27;i++)h[i]=1;
 const base=[
  {i:5,t:bars[5].t,type:"buy",regionStart:3,ref:{dif:-3,close:98}},
  {i:12,t:bars[12].t,type:"buy",regionStart:10,ref:{dif:breakNew?-1.7:-10,close:99}}
 ];
 if(topExit)base.push({i:20,t:bars[20].t,type:"sell",regionStart:18,ref:{dif:5,close:110}});
 return analyzeLifecycle(bars,d,h,base,{enableCorrectionStop:true});
}
const independent=overlappingLedger();
equal(independent.structureLedger.length,2,"Two bottom structures generate separate ledger entries");
equal(independent.trades.length,2,"Old and new positions have separately attributed exit");
const oldUnit=independent.trades.find(t=>t.structureId==="B:5");
const newUnit=independent.trades.find(t=>t.structureId==="B:12");
ok(!!oldUnit&&!!newUnit,"Each exit carries its own structure ID");
equal(newUnit.exitType,"stop","New bottom's DIF failure stops only its own structure");
equal(newUnit.exitI,14,"New bottom stops on its own reference violation bar");
equal(oldUnit.exitType,"topSell","Expired old unit survives until top sell");
equal(oldUnit.exitI,20,"Old unit isn't stopped by the new failure");
equal(independent.counts.failStop,1,"Only one independent structure stop");
equal(independent.counts.sellExits,1,"Only old unit is sold at top");
equal(independent.counts.open,0,"No phantom open units");
const overlapOpen=overlappingLedger({breakNew:false,topExit:false});
equal(overlapOpen.positions.length,2,"Two confirmed buys coexist in same index and timeframe");
ok(overlapOpen.positions.some(p=>p.structureId==="B:5")&&overlapOpen.positions.some(p=>p.structureId==="B:12"),
 "Coexisting positions carry distinct structure IDs");
const overlapTop=overlappingLedger({breakNew:false,topExit:true});
equal(overlapTop.trades.length,2,"One top signal closes both independent risk units");
equal(overlapTop.counts.sell,1,"Top signal counts once");
equal(overlapTop.counts.sellExits,2,"Two independent exit units counted");
equal(overlapTop.events.find(e=>e.type==="sell")?.matchedStructureIds?.length,2,
 "Top signal audits all exited units");
ok(overlapTop.trades.every(t=>t.exitType==="topSell"),"Both exits are real top-sell links");

// Projections are a focused visual aid, not a permanent dashboard footer.
// The underlying MACD trading/signal engine remains unchanged.
const {projectionHTML,isFocusedProjection}=sandbox.testApi;
for(const mode of ["none","candidate","signal","invalid","correction","correctionHolding"]){
 equal(isFocusedProjection({mode}),false,"No projection panel outside confirmed divergence: "+mode);
 equal(projectionHTML({projection:{mode}},"下一交易日"),"","Projection is hidden for "+mode);
}
equal(projectionHTML(null,"下一交易日"),"","Missing data does not generate filler projection");
for(const mode of ["watch","campaign"]){
 const proj={mode,direction:"bottom",lossPrice:90,turnPrice:101,nextStage:2,oppositeStreak:0};
 ok(isFocusedProjection(proj),"Confirmed divergence focus is display-eligible: "+mode);
 const panel=projectionHTML({projection:proj},"下一交易日");
 ok(panel.includes("下一交易日推演")&&panel.includes("失效")&&panel.includes("DIF买点"),
  "Focused projection displays actionable levels: "+mode);
}
ok(!script.includes("历史浏览中 · 下一根条件推演")&&!script.includes("历史共振对照 · 同周期同时间窗"),
 "Historical/replay projection placeholders have been removed");

async function verifyJsonp(){
 const jsonpCode=script.slice(script.indexOf("function jsonp("),script.indexOf("function tradingMinute("));
 const real=JSON.parse(fs.readFileSync(path.join(root,"data/latest.json"),"utf8")).data[0]["15"].slice(-80);
 const payload={data:{klines:real.map(b=>[b.t,b.o,b.c,b.h,b.l].join(","))}};
 function request(){
  const timers=new Map(),elements=[];
  const scope={setTimeout(fn){const id=timers.size+1;timers.set(id,fn);return id},clearTimeout(id){timers.delete(id)},
   document:{createElement(){return {remove(){elements.splice(elements.indexOf(this),1)}}},head:{appendChild(el){elements.push(el)}}}};
  scope.window=scope;vm.createContext(scope);vm.runInContext(jsonpCode,scope);
  const pending=vm.runInContext('jsonp("https://quotes.example.test/?klt=15")',scope);
  const element=elements[0],callback=new URL(element.src).searchParams.get("cb");
  return {scope,pending,element,callback,timers,elements,deliver(){vm.runInContext(callback+"("+JSON.stringify(payload)+")",scope)}};
 }
 const slow=request(),timedOut=assert.rejects(slow.pending,/超时/);
 [...slow.timers.values()][0]();await timedOut;
 // A fetched script may still execute after timeout; reproduce its actual JS call.
 assert.doesNotThrow(()=>slow.deliver(),"Late JSONP must not throw ReferenceError after the request times out");assertions++;
 slow.element.onload();
 equal(slow.elements.length,0,"Late script is removed after load");
 equal(typeof slow.scope[slow.callback],"undefined","Late callback is removed after load");
 const normal=request();normal.deliver();
 assert.deepEqual(JSON.parse(JSON.stringify(await normal.pending)),payload);assertions++;
 normal.element.onload();
 equal(normal.elements.length,0,"Successful script is removed after load");
 equal(typeof normal.scope[normal.callback],"undefined","Successful callback is removed");
 equal(normal.timers.size,0,"Successful request cancels its timeout");
 const failed=request(),rejected=assert.rejects(failed.pending,/访问受限/);
 failed.element.onerror();await rejected;
 equal(failed.elements.length,0,"Failed script is removed");
 equal(typeof failed.scope[failed.callback],"undefined","Failed callback is removed");
 const empty=request(),missing=assert.rejects(empty.pending,/无K线数据/);
 empty.element.onload();await missing;
 equal(empty.elements.length,0,"A loaded response without a callback is cleaned up");
}
verifyJsonp().then(()=>console.log("PASS:",assertions,"assertions: close-price divergence, 3 opposite bars, linked buy-sell trade, enabled correction stop, four-chart replay, late JSONP lifecycle"))
 .catch(error=>{console.error(error);process.exitCode=1});
