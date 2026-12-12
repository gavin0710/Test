'use strict';
// Counterfactual daily exits only. The original trade ledger, signals and forward study are read-only.
// Fix hypotheses before comparing them. Evaluate all independently, including the three still-open buys.
const rules=['base','dif','price','time','trail'];
const settings={sessions:20, armPct:10, givebackPct:50};
const pct=(p,c)=>100*(p/c-1);
const avg=list=>list.reduce((s,x)=>s+x,0)/list.length;

function scan(row,bars,engine) {
  const {signal,entry,exit,result}=row.plans.standard;
  const [date,cost,first]=entry;
  const cycle=engine.cycles.find(c=>c.side==='bottom'&&c.firstI===row.formed);
  if(!cycle || Math.abs(cycle.refDIF-row.refDif)>1e-9) throw Error('Structure mismatch: '+date);
  // End the search before an original sell decision, or before the last close without a next open.
  const limit=Math.min(row.terminal?.i??Infinity,bars.length-1);
  const end=cycle.closed&&cycle.endedAt<limit?cycle.endedAt:null;
  const floor=Math.min(...bars.slice(row.regionStart,row.formed+1).map(b=>b[3]));
  const trade={id:row.index+'-'+signal[0],index:row.index,signal:signal[0],entry:date,cost,
    exit:exit?.[0]??null,result,type:row.terminal?.type??null,release:end===null?null:bars[end][0],
    releaseReason:end===null?null:cycle.endReason,ref:row.refDif,floor,tests:{}};
  if(end===null) return trade;
  function take(key,i,level) {
    if(trade.tests[key])return;
    const [next,price]=bars[i+1];
    trade.tests[key]={date:bars[i][0],next,price,result:pct(price,cost),level};
  }
  let high=-Infinity;
  for(let i=first;i<limit;i++) {
    const close=bars[i][4];
    high=Math.max(high,close);
    if(i<=end)continue;
    if(engine.dif[i]<row.refDif-1e-9) take('dif',i,row.refDif);
    if(close<floor) take('price',i,floor);
    if(i===end+settings.sessions && close<cost) take('time',i,cost);
    const line=cost+(high-cost)*(1-settings.givebackPct/100);
    if(high*100>=cost*(100+settings.armPct) && close<=line) take('trail',i,line);
  }
  return trade;
}
function summarize(rows,key) {
  const closed=rows.filter(t=>t.exit);
  const net=t=>t.tests[key]?.result??t.result;
  const touched=closed.filter(t=>t.tests[key]);
  const values=closed.map(net);
  const losses=closed.filter(t=>t.type==='topSell'&&t.result<0);
  const winners=closed.filter(t=>t.result>0);
  const change=t=>net(t)-t.result;
  const better=t=>change(t)>1e-9,worse=t=>change(t)<-1e-9;
  const sumPerTrade=subset=>subset.reduce((s,t)=>s+change(t),0)/closed.length;
  return {
    n:closed.length, mean:avg(values), wins:values.filter(v=>v>0).length, worst:Math.min(...values),
    changed:touched.length, improved:touched.filter(better).length, worse:touched.filter(worse).length,
    saved:losses.filter(better).length, deepened:losses.filter(worse).length,
    recovered:losses.filter(t=>net(t)>0).length, flipped:winners.filter(t=>net(t)<0).length,
    cut:winners.filter(worse).length, lossImpact:sumPerTrade(losses), winnerImpact:sumPerTrade(winners),
    pendingActions:rows.filter(t=>!t.exit&&t.tests[key]).length
  };
}
// This is a retrospective label. It must never be read by scan() or used to initiate an order.
function afterBreak(trades,histories) {
  const paths=trades.filter(t=>t.exit&&t.tests.dif).map(t=>{
    const {date,next,price}=t.tests.dif, bars=histories[t.index];
    const first=bars.findIndex(b=>b[0]===next), last=bars.findIndex(b=>b[0]===t.exit);
    if(first<0||first>=last) throw Error('Missing post-break history for '+t.id);
    const low=Math.min(bars[last][1],...bars.slice(first,last).map(b=>b[3]));
    return {id:t.id,key:t.index+'-'+date,days:last-first,fromOpen:pct(bars[last][1],price),
      adverse:pct(low,price)};
  });
  const median=field=>{
    const a=paths.map(p=>p[field]).sort((a,b)=>a-b);
    return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2;
  };
  const unique=[...new Map(paths.map(p=>[p.key,p])).values()];
  const better=a=>a.filter(p=>p.fromOpen>0).length;
  return {paths,better:better(paths),events:unique.length,betterEvents:better(unique),
    medianDays:median('days'),medianAdverse:median('adverse'),worstAdverse:Math.min(...paths.map(p=>p.adverse))};
}

function evaluate(rows,histories,engines,budget,commonStart) {
  const trades=rows.filter(r=>r.plans.standard.entry).map(r=>scan(r,histories[r.index],engines[r.index]));
  const reports={};
  for(const key of rules) {
    // Keep all original buy signals. A freed sleeve may fund the next eligible buy, never a retroactive one.
    const ledger=trades.map(t=>({index:t.index,signal:t.signal,entry:t.entry,exit:t.tests[key]?.next??t.exit}));
    reports[key]={...summarize(trades,key),common:budget(histories,ledger,commonStart,'full'),
      full:budget(histories,ledger,histories[0][0][0],'full')};
  }
  return {settings,reports,trades,after:afterBreak(trades,histories),
    second:require('./research-second.cjs').build(rows,histories,trades,commonStart),
    reentry:require('./research-reentry.cjs').build(trades,histories,engines,commonStart)};
}
module.exports={evaluate,scan,summarize};
