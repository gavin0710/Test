/* Causal price experiment; it does not alter the live trading engine. */
"use strict";
const EarlyResearch=(()=>{
 const metrics=typeof module==='object'&&module.exports?require('./analysis-metrics.js'):SuccessAnalysis;
 const definition={
  sample:'从第60根起的首次底钝化建档。低9须出现在有效钝化内、DIF首次上拐买1之前，每段只取首次。',
  entry:'等买1取确认后的下一根开盘。加入低9后，有提前低9就按下一根开盘买入，否则仍等买1。每段只入场一次。',
  exit:'形成买1后，两种入场共用该买1独立结构首次止损或顶部卖点，均在下一根开盘退出。提前买后未形成买1，钝化失效或观察结束后下一根开盘退出。',
  cohort:'同一买1对照只含低9提前且两种入场均已按同一退出成交的机会。整体比较含未形成买1的提前交易。空仓只在每次机会均值中记零；未决机会不计入收益和胜率。',
  limits:'指数开盘价，按独立机会等权。未计ETF价差、手续费、滑点及组合资金约束。同日四指数信号和持仓区间可能重叠。'
 };
 function buildRows(series,periods,engine){
  const {higherPeriods,knownAt,latestKnown}=require('./analysis-patterns.js');
  const rows=[];
  for(const{id:period}of periods){
   const peers=series.map(s=>{const v=s[period];return {bars:v.bars,at:new Map(v.bars.map((b,i)=>[b.t,i])),buy:new Set((v.result?.events||[]).filter(e=>engine.BUY_EVENTS.has(e.type)).map(e=>e.i))};});
   for(let index=0;index<series.length;index++){
    const v=series[index][period],{bars,result}=v;if(!result)continue;const raw=engine.scanStructure(bars,result.dif,result.hist).events;
    const sums=[0];for(const b of bars)sums.push(sums.at(-1)+b.c);
    const ma=i=>i>=59?(sums[i+1]-sums[i-59])/60:null;
    const context=i=>{
     const hp=higherPeriods[period],higher=hp?series[index][hp]:null,h=higher?latestKnown(higher.bars,hp,knownAt(period,bars[i].t)):-1;
     let covered=0,matched=0;for(const p of peers){const at=p.at.get(bars[i].t);if(at===undefined||at<2||i<2||p.bars[at-1].t!==bars[i-1].t||p.bars[at-2].t!==bars[i-2].t)continue;covered++;if([at,at-1,at-2].some(j=>p.buy.has(j)))matched++;}
     return {higher:hp||null,higherAt:h>=0?higher.bars[h].t:null,higherUp:h>=1?higher.result.dif[h]>higher.result.dif[h-1]:null,covered,matched};
    };
    for(const w of raw.filter(e=>e.type==='watchBuy'&&e.i>=59)){
     const end=raw.find(e=>e.regionStart===w.regionStart&&e.i>=w.i&&['buy','invalid','expired'].includes(e.type));
     const stop=end?.type==='buy'?result.trades.find(t=>t.entryType==='buy'&&t.entryI===end.i):null;
     let nine=null;for(let i=w.i;i<(end?.i??bars.length);i++)if(result.nine[i]===-9&&result.nine[i-1]!==-9){nine=i;break;}
     const a=ma(w.i-1),b=ma(w.i-6),eps=Math.max(Math.abs(a||0),1)*1e-12;
     rows.push({index,period,id:period+':'+index+':'+w.i,watch:w.i,nine,formed:end?.type==='buy'?end.i:null,
      resolution:end?{i:end.i,type:end.type}:null,exit:stop?{i:stop.exitI,type:stop.exitType}:null,
      refDif:w.ref.dif,refClose:w.ref.close,regionStart:w.regionStart,trend:a===null||b===null?'unknown':a-b>eps?'up':a-b< -eps?'down':'flat',trendMa:[a,b],
      contextWatch:context(w.i),contextNine:nine!==null?context(nine):null});
    }
   }
  }
  return rows;
 }
 const median=values=>{const v=values.filter(Number.isFinite).sort((a,b)=>a-b),n=v.length;return n?(v[(n-1)>>1]+v[n>>1])/2:null;};
 const avg=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
 function observations(data,options={}){
  const {index='all',period='all',scope='all',minBars=0}=options;
  return (data.earlySamples||[]).flatMap(row=>{
   const bars=data.nineHistory[row.index][row.period],range=metrics.sampleRange(data,row.period,scope),w=bars[row.watch];
   if(!w||!range||metrics.day(w[0])<range.from||metrics.day(w[0])>range.to||row.watch+1<minBars||(index!=='all'&&index!==row.index)||(period!=='all'&&period!==row.period))return [];
   const visible=i=>i!==null&&i!==undefined&&bars[i]&&metrics.day(bars[i][0])<=range.to;
   return [{...row,time:w[0],contextNine:visible(row.nine)?row.contextNine:null,nine:visible(row.nine)?row.nine:null,formed:visible(row.formed)?row.formed:null,
    resolution:row.resolution&&visible(row.resolution.i)?row.resolution:null,exit:row.exit&&visible(row.exit.i)?row.exit:null,rangeEnd:range.to}];
  });
 }
 const exitNames={stop:'结构止损',topSell:'顶部卖点',invalid:'钝化失效',expired:'钝化观察结束'};
 function evaluate(data,options={}){
  const {cohort='all',trend='all',higher='all',resonance='all'}=options;
  const cutoffs=new Map();
  return observations(data,options).flatMap(row=>{
   if(cohort==='nine'&&row.nine===null)return [];
   const ctx=cohort==='nine'?row.contextNine:row.contextWatch;
   if(trend!=='all'&&row.trend!==trend||higher==='up'&&ctx?.higherUp!==true||
      resonance==='two'&&!(ctx?.covered===4&&ctx.matched>=2))return [];
   const bars=data.nineHistory[row.index][row.period];
   if(!cutoffs.has(bars))cutoffs.set(bars,bars.findLastIndex(b=>metrics.day(b[0])<=row.rangeEnd));
   const last=cutoffs.get(bars);
   const point=(i,field)=>i===null||i>last?null:[bars[i][0],bars[i][field],i];
   const failed=row.resolution!==null&&row.resolution.type!=='buy';
   const terminal=failed?row.resolution:row.exit;
   const cashOnly=failed&&row.nine===null;
   // An untraded setup is resolved on invalidation. A held position needs the following open.
   const end=terminal?terminal.i+(cashOnly?0:1):null;
   const complete=end!==null&&end<=last;
   function plan(signal){
    const entry=signal===null?null:point(signal+1,1);
    const exit=complete&&entry?point(end,1):null;
    return {signal:signal===null?null:point(signal,4),entry,exit,
     result:exit?100*(exit[1]/entry[1]-1):null};
   }
   const standard=plan(row.formed);
   const combined=row.nine===null?standard:plan(row.nine);
   return [{...row,complete,available:complete?end:last,terminal,failed,plans:{standard,combined},
    paired:complete&&row.nine!==null&&standard.exit!==null&&combined.exit!==null}];
  });
 }
 function summarize(rows,kind){
  const done=rows.filter(r=>r.complete);
  const returns=done.map(r=>r.plans[kind].result).filter(Number.isFinite);
  const wins=returns.filter(r=>r>0).length,losses=returns.filter(r=>r<0).length;
  const totalReturn=returns.reduce((sum,v)=>sum+v,0);
  return {trades:returns.length,wins,losses,flat:returns.length-wins-losses,
   winRate:returns.length?wins/returns.length:null,mean:avg(returns),
   perOpportunity:done.length?totalReturn/done.length:null,cash:done.length-returns.length};
 }
 function compare(rows){
  const paired=rows.filter(r=>r.paired),standard=summarize(paired,'standard'),combined=summarize(paired,'combined');
  const extra=rows.filter(r=>r.complete&&r.failed&&r.plans.combined.exit);
  const flip=(r,from,to)=>(r.plans.standard.result>0)===from&&(r.plans.combined.result>0)===to;
  return {count:rows.length,pending:rows.filter(r=>!r.complete).length,paired:paired.length,standard,combined,
   winDelta:paired.length?100*(combined.winRate-standard.winRate):null,
   meanDelta:paired.length?combined.mean-standard.mean:null,
   gained:paired.filter(r=>flip(r,false,true)).length,lost:paired.filter(r=>flip(r,true,false)).length,
   extra:summarize(extra,'combined'),allStandard:summarize(rows,'standard'),allCombined:summarize(rows,'combined')};
 }
 return {definition,exitNames,buildRows,observations,evaluate,summarize,compare,avg};
})();
if(typeof module==='object'&&module.exports)module.exports=EarlyResearch;
