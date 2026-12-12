"use strict";
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {loadEngine} = require('./research-success');
const {sincePublication} = require('./refresh-forward-research.cjs');
const early = require('./analysis-early');

const source = 'd653f80af321962a690b443cb16895f23c21596c';
const blob = '15cbbd6b2494440b1e98b65d18e4972b09971040';
const commonStart = '2020-07-23';
const sum = a => a.reduce((v, n) => v+n, 0);
const mean = a => a.length ? sum(a)/a.length : null;
function median(a) {
  const sorted = [...a].sort((x,y) => x-y), n = sorted.length;
  return n ? (sorted[(n-1)>>1] + sorted[n>>1])/2 : null;
}
const pct = (end, start) => 100*(end/start-1);
const round = n => Number(n.toFixed(6));
const points = bars => bars.map(([t,o,h,l,c]) => ({t,o,h,l,c}));

// A Friday close becomes available that evening. A shortened week is confirmed by the next week.
// Group by calendar week using only the bars already observed on the decision date.
function completedWeeks(bars) {
  let monday=null, past=null, current=null;
  return bars.map(bar => {
    const date=new Date(bar[0]+'T00:00:00Z'), dow=(date.getUTCDay()+6)%7;
    const start=date.getTime()-86400000*dow;
    if(monday!==start){past=current;monday=start;}
    const close=bar[4];
    const fast=past ? past.fast*(1-2/13)+close*2/13 : close;
    const slow=past ? past.slow*(1-2/27)+close*2/27 : close;
    const dif=fast-slow;
    current={date:bar[0],fast,slow,dif,down:past ? dif<past.dif : null};
    const known=dow>=4 ? current : past;
    return known && known.down!==null ? {date:known.date,down:known.down} : null;
  });
}
function candidate(row, bars, result, weeks) {
  const c=result.cycles.find(c => c.side==='bottom' && c.firstI===row.formed);
  if (!c) throw Error('Missing buy1 structure '+row.id);
  if (!c.closed) return null;
  const {entry, exit}=row.plans.standard;
  const lastDecision=exit ? exit[2]-2 : bars.length-2;
  for (let i=Math.max(entry[2],c.endedAt+1); i<=lastDecision; i++) {
    if (result.dif[i] >= row.refDif-1e-9) continue;
    const w=weeks[i];
    return {date:bars[i][0], next:bars[i+1][0], price:bars[i+1][1], week:w?.date??null,
      down:w?.down??null, result:pct(bars[i+1][1],entry[1])};
  }
  return null;
}
function stopReport(trades,key) {
  const done=trades.filter(t => t.settled), rr=[], deltas=[];
  for (const t of done) {
    const take=t.alt && (key==='daily'||key==='weekly'&&t.alt.down);
    const ret=take ? t.alt.result : t.result;
    rr.push(ret);
    if(take) deltas.push(ret-t.result);
  }
  const good=deltas.filter(v => v>0), bad=deltas.filter(v => v<0);
  return {n:rr.length,wins:rr.filter(n=>n>0).length,mean:mean(rr),worst:Math.min(...rr),
    changed:deltas.length,improved:good.length,worse:bad.length,saved:sum(good),givenUp:Math.abs(sum(bad))};
}
function alertReport(rows) {
  const alerts=rows.filter(r=>r.nine!==null), buys=rows.filter(r=>r.formed!==null);
  const alertedBuys=alerts.filter(r=>r.formed!==null), lead=alertedBuys.map(r=>r.formed-r.nine);
  const failed=alerts.filter(r=>r.failed);
  return {watches:rows.length,alerts:alerts.length,buys:buys.length,alertedBuys:alertedBuys.length,
    failures:failed.length,pending:alerts.length-alertedBuys.length-failed.length,
    openWatch:rows.filter(r=>!r.resolution).length,median:median(lead),min:lead.length?Math.min(...lead):null,
    max:lead.length?Math.max(...lead):null, nextDay:lead.filter(n=>n===1).length,
    alertedClosed:alertedBuys.filter(r=>r.plans.standard.exit).length,alertedWins:alertedBuys.filter(r=>r.plans.standard.result>0).length,
    unalertedClosed:buys.filter(r=>r.nine===null && r.plans.standard.exit).length,
    unalertedWins:buys.filter(r=>r.nine===null && r.plans.standard.result>0).length};
}

// Four separately funded sleeves. At each open, process exits before the known prior-close signals.
// An independently purchased tranche always exits on its own original structure.
function budget(histories,trades,start,mode) {
  const dates=[...new Set(histories.flatMap(b=>b.map(r=>r[0])).filter(date=>date>=start))].sort();
  const markets=histories.map(b=>new Map(b.map(r=>[r[0],r])));
  const sessions=histories.map(()=>({cash:0.25,last:0,units:[],added:false,n:0,adds:0}));
  const at=new Map();
  for(const t of trades) if(t.signal>=start) {
    const key=t.index+'/'+t.entry; if(at.has(key))throw Error('Two first buys in one market at one open');
    at.set(key,t);
  }
  let peak=1,maxDD=0,last=1,exposure=0;
  for(const date of dates) {
    let invested=0,total=0;
    for(const [index,s] of sessions.entries()) {
      const b=markets[index].get(date);
      if(b) {
        for(const u of s.units) if(u.exit===date)s.cash+=u.qty*b[1];
        s.units=s.units.filter(u=>u.exit!==date);
        if(!s.units.length)s.added=false;
        const trade=at.get(index+'/'+date);
        if(trade && (!s.units.length || (mode==='split'&&!s.added))) {
          const adding=s.units.length>0;
          const spend=adding||mode==='full' ? s.cash : s.cash/2;
          if(spend<=0)throw Error('Invalid purchase');
          s.cash-=spend;s.units.push({qty:spend/b[1],exit:trade.exit});s.n++;
          if(adding){s.added=true;s.adds++;}
        }
        s.last=b[4];
      }
      const marked=sum(s.units.map(u=>u.qty*s.last));
      if(s.cash < -1e-10 || marked<0)throw Error('Invalid funded account');
      invested+=marked;total+=marked+s.cash;
    }
    last=total;peak=Math.max(peak,total);maxDD=Math.min(maxDD,pct(total,peak));exposure+=invested/total;
  }
  return {start,end:dates.at(-1),sessions:dates.length,ret:pct(last,1),maxDD,
    exposure:100*exposure/dates.length,trades:sum(sessions.map(s=>s.n)),adds:sum(sessions.map(s=>s.adds)),
    open:sum(sessions.map(s=>s.units.length)),sleeves:sessions.map(s=>pct(s.cash+sum(s.units.map(u=>u.qty*s.last)),0.25))};
}
function build(input) {
  const raw=fs.readFileSync(input);
  const sha=createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex');
  if(sha!==blob)throw Error('Use macd-resonance/analysis-data.json at Git commit '+source);
  const archive=JSON.parse(raw), pub=sincePublication(archive), rows=early.evaluate(pub,{period:'D'});
  const histories=pub.nineHistory.map(s=>s.D), engine=loadEngine(__dirname);
  const results=histories.map(b=>engine.calculate(points(b))), weeks=histories.map(completedWeeks);
  const windows={}, cases=[], trades=[];
  function window(index, signal) {
    const bars=histories[index], id=index+'-'+bars[signal][0];
    if(!windows[id]) {
      const v=results[index], from=Math.max(0,signal-26), end=Math.min(bars.length-1,signal+5);
      windows[id]=bars.slice(from,end+1).map((b,j)=>[...b,round(v.dif[from+j]),round(v.dea[from+j]),round(v.hist[from+j])]);
    }
    return id;
  }
  for(const r of rows) {
    const p=r.plans.standard;if(!p.entry)continue;
    const bars=histories[r.index], index=r.index, v=results[index];
    const signal=p.signal[0], id=index+'-'+signal;
    const alt=candidate(r,bars,v,weeks[index]);
    const trade={id,index,signal,entry:p.entry[0],exit:p.exit?.[0]??null,settled:!!p.exit,result:p.result,alt};
    trades.push(trade);
    if(!p.exit||r.terminal.type!=='topSell'||p.result>=0)continue;
    const a=p.entry[2],z=p.exit[2],held=bars.slice(a,z), cost=p.entry[1];
    cases.push({id,index,watch:bars[r.watch][0],nine:r.nine===null?null:bars[r.nine][0],
      buy:window(index,r.formed),sell:window(index,r.terminal.i),signal,sellSignal:bars[r.terminal.i][0],
      entry:p.entry.slice(0,2),exit:p.exit.slice(0,2),net:p.result,days:z-a,
      mfe:pct(Math.max(p.exit[1],...held.map(b=>b[2])),cost),mae:pct(Math.min(p.exit[1],...held.map(b=>b[3])),cost),alt});
  }
  cases.sort((a,b)=>a.net-b.net);
  const done=trades.filter(t=>t.settled),losses=done.filter(t=>t.result<0);
  const groups=Object.fromEntries(['all',0,1,2,3].map(index=>{
    const chosen=index==='all'?trades:trades.filter(t=>t.index===index);
    return [index,{stops:Object.fromEntries(['original','daily','weekly'].map(k=>[k,stopReport(chosen,k)])),
      alert:alertReport(index==='all'?rows:rows.filter(r=>r.index===index))}];
  }));
  const budgets={};
  for(const [period,start] of [['common',commonStart],['full',histories[0][0][0]]])
    budgets[period]=Object.fromEntries(['full','split','half'].map(mode=>[mode,budget(histories,trades,start,mode)]));
  const risk=require('./research-risk.cjs').evaluate(rows,histories,results,budget,commonStart);
  // Attach charts only after the account simulation and signal selection are final.
  const examples={};
  for(const r of rows){
    const p=r.plans.standard;
    if(!p.exit)continue;
    const id=r.index+'-'+p.signal[0];
    if(!risk.second.repeat[id])continue;
    examples[id]={buy:window(r.index,r.formed),sell:window(r.index,r.terminal.i),sellSignal:histories[r.index][r.terminal.i][0],
      watch:histories[r.index][r.watch][0],entry:p.entry.slice(0,2),exit:p.exit.slice(0,2)};
  }
  risk.second.examples=examples;
  return {version:1,source,blob,asOf:archive.asOf,indices:archive.indices,
    summary:{closed:done.length,open:trades.length-done.length,losses:losses.length,stops:losses.length-cases.length,
      mean:mean(cases.map(c=>c.net)),medianDays:median(cases.map(c=>c.days)),
      lossShare:100*sum(cases.map(c=>c.net))/sum(losses.map(t=>t.result)),dates:new Set(cases.map(c=>c.exit[0])).size,
      pendingWithSignal:trades.filter(t=>!t.settled&&t.alt).length},
    cases,windows,groups,budgets,
    risk,
    decisions:done.filter(t=>t.alt).map(t=>({index:t.index,entry:t.entry,exit:t.exit,
      original:t.result,...t.alt})).sort((a,b)=>a.date.localeCompare(b.date)||a.index-b.index)};
}
if(require.main===module) {
  if(!process.argv[2]) throw Error('Pass the pinned discovery archive as the first argument');
  const out=build(process.argv[2]);
  fs.writeFileSync(process.argv[3]||__dirname+'/analysis-holding-data.json',JSON.stringify(out)+'\n');
  console.log(JSON.stringify({summary:out.summary,groups:out.groups.all,budgets:out.budgets},null,2));
}
module.exports={build,budget,completedWeeks};
