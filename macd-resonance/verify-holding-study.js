"use strict";
const assert=require('node:assert/strict'),fs=require('node:fs');
const saved=require('./analysis-holding-data.json');
const {build,budget,completedWeeks}=require('./research-holding.cjs');
const near=(actual,want)=>assert.ok(Math.abs(actual-want)<1e-7,actual+' != '+want);
const s=saved.summary,g=saved.groups.all;
assert.deepEqual([saved.cases.length,s.closed,s.open,s.losses,s.stops,s.dates],[26,122,3,53,27,14]);
assert.equal(new Set(saved.cases.map(c=>c.id)).size,26);
const counts=[0,0,0,0];
for(const c of saved.cases){
  counts[c.index]++;
  for(const [side,date,fill] of [['buy',c.signal,c.entry],['sell',c.sellSignal,c.exit]]){
    const bars=saved.windows[c[side]],i=bars.findIndex(b=>b[0]===date);
    assert(i>=0);assert.equal(bars[i+1][0],fill[0]);near(bars[i+1][1],fill[1]);
    assert(bars.every(b=>b[2]>=b[3]&&b.slice(1).every(Number.isFinite)));
  }
  near(c.net,100*(c.exit[1]/c.entry[1]-1));assert(c.mae<=c.net&&c.mfe>=0);
}
assert.deepEqual(counts,[11,11,1,3]);
assert.equal(saved.cases[0].id,'0-2008-02-27');near(s.mean,-11.71732894590355);
assert.equal(s.medianDays,275);
assert.deepEqual([g.stops.original.wins,g.stops.daily.changed,g.stops.weekly.changed,g.stops.weekly.wins],[69,59,59,35]);
assert.equal(saved.decisions.length,g.stops.daily.changed);
assert.equal(saved.decisions.filter(d=>d.result>d.original).length,6);
assert(saved.decisions.every(d=>d.week<=d.date&&d.date<d.next&&d.next<d.exit));
assert.deepEqual([g.alert.watches,g.alert.alerts,g.alert.buys,g.alert.alertedBuys,g.alert.failures,g.alert.pending,g.alert.median],[222,45,125,30,15,0,2.5]);
for(const [k,n] of Object.entries({alerts:45,buys:125,alertedBuys:30}))
  assert.equal([0,1,2,3].reduce((a,i)=>a+saved.groups[i].alert[k],0),n);
for(const variants of Object.values(saved.budgets)){
  for(const p of Object.values(variants)){near(p.ret,p.sleeves.reduce((a,b)=>a+b,0)/4);assert(p.maxDD<0&&p.exposure>=0&&p.exposure<=100);}
  assert.equal(variants.half.trades,variants.full.trades);assert(variants.split.adds>0);
}
// A short week, a Friday decision, and following week: no Friday or weekend close may leak backwards.
const sample=['2024-01-04','2024-01-05','2024-01-09','2024-01-11','2024-01-15','2024-01-19','2024-01-20','2024-01-22'].map((d,i)=>[d,0,0,0,[12,10,24,20,6,4,110,22][i]]);
const weeks=completedWeeks(sample);
for(let i=0;i<sample.length;i++)assert.deepEqual(weeks[i],completedWeeks(sample.slice(0,i+1)).at(-1));
assert.deepEqual(weeks[4],{date:'2024-01-11',down:false});
assert.deepEqual(weeks[5],{date:'2024-01-19',down:true});
assert.deepEqual(weeks[7],{date:'2024-01-20',down:false});
// Independent tranche exits, proceeds recycled before same-open buys, third simultaneous signal skipped.
const days=['2026-01-01','2026-01-02','2026-01-05','2026-01-06','2026-01-07','2026-01-08','2026-01-09'];
const testBars=days.map((d,i)=>[d,...Array(4).fill([10,10,20,20,10,10,20][i])]);
const testTrades=[[1,4],[2,5],[3,5],[4,5],[5,null]].map(([e,x])=>({index:0,signal:days[e-1],entry:days[e],exit:x===null?null:days[x]}));
const mini=budget([testBars,[],[],[]],testTrades,days[0],'split');
near(mini.ret,3.125);assert.equal(mini.trades,3);assert.equal(mini.adds,1);assert.equal(mini.open,1);
if(process.argv[2]){
  const input=process.argv[2], again=build(input);assert.deepEqual(again,saved);
  const data=JSON.parse(fs.readFileSync(input)),releases=['1991-07-15','1995-01-23','2010-06-01','2020-07-23'];
  // Rebuild every triggered weekly DIF independently from the truncated price prefix.
  const {indicators}=require('./analysis-research-charts');
  for(const d of saved.decisions){
    const prefix=data.nineHistory[d.index].D.filter(b=>b[0]>=releases[d.index]&&b[0]<=d.date);
    const bins=new Map();
    const monday=date=>{const t=new Date(date+'T00:00:00Z');t.setUTCDate(t.getUTCDate()-(t.getUTCDay()+6)%7);return t.toISOString().slice(0,10);};
    for(const b of prefix)bins.set(monday(b[0]),b);
    const wd=new Date(d.date+'T00:00:00Z').getUTCDay();if(wd>=1&&wd<=4)bins.delete(monday(d.date));
    const completed=Array.from(bins.values()), dif=indicators(completed).dif;
    assert.equal(completed.at(-1)[0],d.week);assert.equal(dif.at(-1)<dif.at(-2),d.down);
    assert.deepEqual(completedWeeks(prefix).at(-1),{date:d.week,down:d.down});
  }
}
console.log('HOLDING_STUDY_PASS 26 paired buy/sell charts, 59 weekly decisions, funding and alert denominators');

// A rule must be evaluated on the entire paired sample. The 26 selected losses are a diagnostic only.
const {reports,settings,trades,after}=saved.risk;
const settled=trades.filter(t=>t.exit);
assert.deepEqual(settings,{sessions:20,armPct:10,givebackPct:50});
assert.deepEqual([trades.length,settled.length,new Set(trades.map(t=>t.id)).size],[125,122,125]);
assert.deepEqual(reports.base.common,saved.budgets.common.full);
assert.deepEqual(reports.base.full,saved.budgets.full.full);
assert.equal(settled.filter(t=>t.type==='stop'&&!t.release&&!Object.keys(t.tests).length).length,27);
for(const c of saved.cases){
  const t=settled.find(t=>t.id===c.id);
  assert(t.release&&t.release<t.exit);near(c.net,t.result);
  assert.equal(t.releaseReason,'3 opposite-color columns');
  assert.equal(c.alt?.date,t.tests.dif?.date);
}
for(const [key,wins,changed,savedLoss,deeper,flips] of [
  ['base',69,0,0,0,0],['dif',35,59,6,12,34],['price',18,77,18,8,51],['time',43,40,9,5,26],['trail',75,38,6,0,0]
]){
  const v=reports[key];
  assert.deepEqual([v.n,v.wins,v.changed,v.saved,v.deepened,v.flipped],[122,wins,changed,savedLoss,deeper,flips]);
  assert.equal(v.pendingActions,0);
  assert.equal(v.improved+v.worse,v.changed);
  near(v.lossImpact+v.winnerImpact,v.mean-reports.base.mean);
  const m=settled.map(t=>t.tests[key]?.result??t.result);
  near(v.mean,m.reduce((a,b)=>a+b,0)/m.length);
  for(const t of settled.filter(t=>t.tests[key])){
    const d=t.tests[key];
    assert(t.release<d.date&&d.date<d.next&&d.next<t.exit);
    near(d.result,(d.price/t.cost-1)*100);
  }
  for(const period of ['full','common']){
    const account=v[period],starting=reports.base[period];
    assert.equal(Math.sign(account.ret-starting.ret),key==='base'?0:key==='trail'&&period==='full'?1:-1);
    near(account.ret,account.sleeves.reduce((a,b)=>a+b,0)/4);
  }
}
assert.equal(reports.dif.cut,41);
near(reports.dif.mean,g.stops.daily.mean);
assert.deepEqual([after.paths.length,after.better,after.events,after.betterEvents,after.medianDays],[59,53,54,48,202]);
near(after.worstAdverse,-54.31200313929525);
if(process.argv[2]){
  const data=JSON.parse(fs.readFileSync(process.argv[2]));
  const releases=['1991-07-15','1995-01-23','2010-06-01','2020-07-23'];
  const {indicators}=require('./analysis-research-charts');
  const histories=data.nineHistory.map((s,i)=>s.D.filter(b=>b[0]>=releases[i]));
  // Reconstruct the first allowed decision independently. Verify every earlier close, the cooldown
  // and next open. Use the opening price only for the fill, never for the decision.
  for(const t of settled){
    const bars=histories[t.index], {dif,hist}=indicators(bars);
    const at=date=>bars.findIndex(b=>b[0]===date);
    const entry=at(t.entry),sale=at(t.exit),sig=at(t.signal);
    assert.equal(entry,sig+1);near(t.cost,bars[entry][1]);near(t.result,100*(bars[sale][1]/t.cost-1));
    let start=hist[sig]<-1e-9?sig:sig-1;
    while(start>0&&hist[start-1]<-1e-9)start--;
    near(t.floor,Math.min(...bars.slice(start,sig+1).map(b=>b[3])));
    if(t.type==='stop'){assert(dif[sale-1]<t.ref-1e-9);continue;}
    const end=at(t.release);
    const replaced=t.releaseReason==='new confirmed base structure';
    if(replaced){
      assert.equal(t.id,'1-2024-07-31');
      assert(trades.some(q=>q.index===t.index&&q.signal===t.release));
    }else assert(end>=entry+2&&t.releaseReason==='3 opposite-color columns');
    for(let i=entry;i<=end;i++){
      assert(dif[i]>=t.ref-1e-9);
      assert.equal(i>=entry+2&&hist.slice(i-2,i+1).every(v=>v>=-1e-9),i===end&&!replaced);
    }
    const candidates=Array.from({length:sale-2-end},(_,j)=>j+end+1);
    const rules={
      dif:i=>dif[i]<t.ref-1e-9,
      price:i=>bars[i][4]<t.floor,
      time:i=>i-end===20&&bars[i][4]<t.cost,
      trail:i=>{
        const best=Math.max(...bars.slice(entry,i+1).map(b=>b[4]))-t.cost;
        return best>=t.cost/10-1e-9 && bars[i][4]-t.cost<=best/2+1e-9;
      }
    };
    for(const [k,condition] of Object.entries(rules)){
      const i=candidates.find(condition),d=t.tests[k];
      if(i===undefined){assert(!d);continue;}
      assert.equal(bars[i][0],d.date);assert.equal(bars[i+1][0],d.next);near(bars[i+1][1],d.price);
    }
    if(t.tests.dif){
      const p=after.paths.find(p=>p.id===t.id),j=at(t.tests.dif.next);
      assert.equal(p.days,sale-j);
      near(p.fromOpen,100*(bars[sale][1]/bars[j][1]-1));
      near(p.adverse,100*(Math.min(bars[sale][1],...bars.slice(j,sale).map(b=>b[3]))/bars[j][1]-1));
    }
  }
}
console.log('RISK_STUDY_PASS 122 pairs, 27 original stops unchanged, 4 independent exits and 2 account windows');
require('./verify-reentry.cjs');
require('./verify-second.cjs');
