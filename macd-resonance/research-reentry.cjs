'use strict';
// Only the first DIF breach after structural protection expires. No optimisation or signal feedback.
const keys=['base','dif','turn','recover','confirm','half'];
const hasReturn=k=>k==='turn'||k==='recover';
const eps=1e-9;
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const ret=(a,b)=>100*(a/b-1);

// Decisions are made after each close. Stop scanning at the original sell signal, which has priority.
// Fill prices are only used for execution. Each test gets one attempt per independent original buy.
function events(t,bars,dif) {
  const breach=t.tests.dif;
  if(!breach)return null;
  const at=bars.findIndex(b=>b[0]===breach.date);
  const end=t.exit?bars.findIndex(b=>b[0]===t.exit)-1:bars.length-1;
  if(at<0||at>=end||bars[at+1][0]!==breach.next||dif[at]>=t.ref-eps)throw Error('Invalid break '+t.id);
  const fill=i=>({signal:bars[i][0],date:bars[i+1][0],price:bars[i+1][1]});
  const plan={sold:fill(at),confirm:null,recover:null,turn:null};
  let uninterrupted=true;
  for(let i=at+1;i<end;i++){
    uninterrupted=uninterrupted&&dif[i]<t.ref-eps;
    if(i===at+2&&uninterrupted)plan.confirm=fill(i);
    if(!plan.turn&&dif[i]>dif[i-1]+eps&&dif[i-1]<=dif[i-2]+eps)plan.turn=fill(i);
    if(!plan.recover&&dif[i]>t.ref+eps)plan.recover=fill(i);
  }
  return plan;
}
function exitPlan(e,k){
  if(k==='base'||!e)return null;
  return k==='confirm'?e.confirm:e.sold;
}
function paired(t,e,k) {
  if(!t.exit)return null;
  const action=exitPlan(e,k);
  if(!action)return t.result;
  if(k==='half')return (ret(action.price,t.cost)+t.result)/2;
  if(hasReturn(k)&&e[k])return (100+t.result)*action.price/e[k].price-100;
  return ret(action.price,t.cost);
}
function compare(trades,byId,k) {
  const all=trades.filter(t=>t.exit);
  const value=t=>paired(t,byId[t.id],k);
  const values=all.map(value);
  const touched=all.filter(t=>exitPlan(byId[t.id],k));
  const bought=touched.filter(t=>hasReturn(k)&&byId[t.id][k]);
  const gain=t=>value(t)-t.result,good=t=>gain(t)>eps,bad=t=>gain(t)<-eps;
  const priorWins=all.filter(t=>t.result>0);
  const loss=all.filter(t=>t.type==='topSell'&&t.result<0);
  const affected=all.filter(t=>byId[t.id]);
  const byDate=new Map();
  for(const t of all)byDate.set(t.exit,(byDate.get(t.exit)||0)+gain(t));
  const dates=[...byDate.keys()];
  const dropDate=dates.map(d=>mean(all.filter(t=>t.exit!==d).map(gain)));
  return {n:all.length,wins:values.filter(v=>v>0).length,mean:mean(values),worst:Math.min(...values),
    acted:touched.length,bought:bought.length,cheaper:bought.filter(t=>byId[t.id][k].price<byId[t.id].sold.price).length,
    better:all.filter(good).length,worse:all.filter(bad).length,cut:priorWins.filter(bad).length,
    flipped:priorWins.filter(t=>value(t)<0).length,saved:loss.filter(good).length,deeper:loss.filter(bad).length,
    lossMean:mean(loss.map(value)),lossWon:loss.filter(t=>value(t)>0).length,
    restored:affected.filter(t=>t.result>0&&t.tests.dif.result<0&&value(t)>0).length,
    noOneExit:[Math.min(...dropDate),Math.max(...dropDate)]};
}

// Four self-financing sleeves. Closing orders execute first. When a new independent buy1 and an
// old re-entry compete for the same free cash, take the new signal and retire the pending re-entry.
// A half position blocks a new same-index buy. No netting across indices or assumed funding.
function account(histories,trades,byId,k,start,fee=0,observations=null) {
  const sessions=histories.map(h=>new Map(h.map(b=>[b[0],b])));
  const dates=[...new Set(histories.flatMap(h=>h.map(b=>b[0])).filter(d=>d>=start))].sort();
  const entries=histories.map(()=>new Map());
  for(const t of trades)if(t.signal>=start) {
    if(entries[t.index].has(t.entry))throw Error('Duplicate entry '+t.id);
    entries[t.index].set(t.entry,t);
  }
  const sleeves=histories.map(()=>({cash:.25,qty:0,mark:0,owner:null,waiting:null}));
  let peak=1,dd=0,book=1,invested=0,buys=0,sales=0,rebought=0,replaced=0;
  const log=[];
  for(const date of dates){
    let value=0,gross=0;
    for(const [i,s] of sleeves.entries()){
      const bar=sessions[i].get(date);
      if(bar){
        const open=bar[1];
        const order=(type,t)=>log.push({id:t.id,date,type});
        const buy=(t,again)=>{
          if(s.qty!==0||s.cash<=0)throw Error('Double funding');
          s.qty=s.cash/(open*(1+fee));s.cash=0;s.owner=t;s.waiting=null;
          if(again)rebought++;else buys++;
          order(again?'back':'buy',t);
        };
        if(s.owner){
          const t=s.owner,evt=byId[t.id];
          const regular=t.exit===date,early=exitPlan(evt,k)?.date===date;
          if(regular||early){
            const half=early&&!regular&&k==='half';
            const qty=half?s.qty/2:s.qty;
            s.cash+=qty*open*(1-fee);s.qty-=qty;
            order(regular?'regular':half?'reduce':'early',t);
            if(early&&!regular)sales++;
            if(!s.qty){s.owner=null;s.waiting=early&&!regular&&hasReturn(k)?t:null;}
          }
        }
        if(s.waiting?.exit===date)s.waiting=null;
        const next=entries[i].get(date);
        if(!s.qty&&next){
          if(s.waiting)replaced++;
          buy(next,false);
        }else if(s.waiting&&byId[s.waiting.id][k]?.date===date)buy(s.waiting,true);
        s.mark=bar[4];
      }
      if(s.cash<0||s.qty<0||!Number.isFinite(s.qty))throw Error('Invalid balance');
      gross+=s.qty*s.mark;value+=s.qty*s.mark+s.cash;
    }
    if(observations)observations.push([gross,value]);
    book=value;peak=Math.max(peak,book);dd=Math.min(dd,ret(book,peak));invested+=gross/book;
  }
  return {start,end:dates.at(-1),ret:ret(book,1),dd,exposure:100*invested/dates.length,
    buys,sales,rebought,replaced,open:sleeves.filter(s=>s.qty>0).length,
    sleeves:sleeves.map(s=>ret(s.cash+s.mark*s.qty,.25)),log};
}
// Ex-post exposure attribution only. Scale the original funded account once at inception,
// keep the rest in cash and match the half-rule's time-averaged daily invested fraction.
// The matched fraction uses the full sample. It is never passed into any trading decision.
function matchExposure(observations,target) {
  function mix(fraction) {
    let peak=1,dd=0,exposure=0,nav=1;
    for(const [invested,book] of observations) {
      nav=1-fraction+fraction*book;
      exposure+=fraction*invested/nav;
      peak=Math.max(peak,nav);dd=Math.min(dd,ret(nav,peak));
    }
    return {fraction,exposure:100*exposure/observations.length,ret:ret(nav,1),dd};
  }
  if(target<0||target>mix(1).exposure+eps)throw Error('Exposure cannot be matched without leverage');
  let bottom=0,top=1;
  for(let n=0;n<48;n++){
    const mid=(top+bottom)/2;
    if(mix(mid).exposure<target)bottom=mid;else top=mid;
  }
  return mix((top+bottom)/2);
}

function example(t,e,bars,v) {
  const i=bars.findIndex(b=>b[0]===e.sold.signal);
  const to=[e.sold,e.turn,e.recover,e.confirm].filter(Boolean).map(q=>bars.findIndex(b=>b[0]===q.date));
  const from=Math.max(0,i-12);
  const round=n=>Number(n.toFixed(6));
  return bars.slice(from,Math.max(...to)+8).map((b,j)=>[...b,round(v.dif[from+j]),round(v.dea[from+j]),round(v.hist[from+j])]);
}

function build(trades,histories,engines,commonStart) {
  const byId=Object.fromEntries(trades.filter(t=>t.tests.dif).map(t=>[t.id,events(t,histories[t.index],engines[t.index].dif)]));
  const reports={},fee=.001,original={common:[],full:[]};
  for(const k of keys){
    const s=reports[k]={pairs:compare(trades,byId,k)};
    for(const [scope,start] of [['common',commonStart],['full',histories[0][0][0]]]){
      const {log,...stats}=account(histories,trades,byId,k,start,0,k==='base'?original[scope]:null);
      const stress=account(histories,trades,byId,k,start,fee);
      s[scope]={...stats,net:stress.ret,netDD:stress.dd};
      if(scope==='common')s.orders=log;
    }
  }
  // Re-run each funded path from inception, reverting just one executed intervention to base.
  // Never delete the underlying entry or its return. This is an ex-post concentration check only.
  for(const [key,s] of Object.entries(reports)){
    s.revert=s.orders.filter(o=>o.type==='early'||o.type==='reduce').map(o=>{
      const a=account(histories,trades,{...byId,[o.id]:null},key,commonStart);
      return {id:o.id,ret:a.ret,dd:a.dd};
    });
  }
  for(const scope of ['common','full']){
    const half=reports.half[scope];
    half.matched=matchExposure(original[scope],half.exposure);
  }
  const windows={};
  for(const t of trades.filter(t=>byId[t.id])){
    const e=byId[t.id], index=t.index;
    e.returns=Object.fromEntries(keys.map(k=>[k,paired(t,e,k)]));
    // Neighbourhood is a chart only, never an input to a decision.
    e.window=index+'-'+e.sold.signal+'-'+(e.recover?.signal||'none');
    if(!windows[e.window])windows[e.window]=example(t,e,histories[index],engines[index]);
  }
  return {fee,byId,reports,windows};
}
module.exports={build,events,paired,account};
