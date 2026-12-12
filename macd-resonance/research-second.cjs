'use strict';
// Independent, post-protection daily research. One addition per original position.
// The live engine, daily ledger and forward registry are read only.
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const pct=(price,cost)=>100*(price/cost-1);
const methods=['base','dif','half','split','cut','reserveWatch','reserveBuy','cutWatch','cutBuy','only','after','repeat'];
const cuts=k=>k.startsWith('cut');
const reserve=k=>k==='half'||k==='split'||k.startsWith('reserve');

function plan(rows,bars,trades){
  const all=rows.map(r=>{
    const h=bars[r.index],point=i=>i==null||!h[i]?null:h[i][0];
    const signal=point(r.formed),watch=point(r.watch);
    const end=point(r.terminal?.i), exit=end?point(r.terminal.i+1):null;
    const outcome=i=>{
      if(i==null||!h[i+1])return null;
      const price=h[i+1][1],out=exit?h[r.terminal.i+1][1]:null;
      return {signal:point(i),entry:point(i+1),price,exit,out,result:exit?pct(out,price):null};
    };
    return {id:r.index+'-'+watch,index:r.index,watch,signal,type:r.terminal?.type||null,
      early:outcome(r.watch),buy:outcome(r.formed)};
  }).sort((a,b)=>a.watch.localeCompare(b.watch)||a.index-b.index);
  const opportunities=[];
  for(const t of trades){
    const hit=t.tests.dif;
    if(!hit)continue;
    const h=bars[t.index],j=h.findIndex(b=>b[0]===hit.date);
    const ma=i=>i>=59?avg(h.slice(i-59,i+1).map(b=>b[4])):null;
    const slope=j<64?null:ma(j)-ma(j-5);
    // Original position must exist when an extra leg can fill. Skip pre-break watches.
    const eligible=all.filter(v=>v.index===t.index&&v.watch>hit.date);
    const during=leg=>leg&&(!t.exit||leg.entry<t.exit);
    const first=eligible.find(v=>during(v.early));
    const next=eligible.find(v=>during(v.buy));
    const item={id:t.id,index:t.index,breach:hit.date,trend:slope==null?'unknown':slope>0?'up':slope<0?'down':'flat',
      first:first?.id??null,confirmed:next?.id??null,post:returnFromBreak(t,hit),
      original:t.result,protectedExit:hit.result};
    if(t.exit){
      const i=h.findIndex(b=>b[0]===t.exit);
      item.days=i-j-1;
      item.adverse=pct(Math.min(h[i][1],...h.slice(j+1,i).map(b=>b[3])),hit.price);
    }
    opportunities.push(item);
  }
  return {all,opportunities};
}
function returnFromBreak(t,hit){return t.exit?pct(100+t.result,100+hit.result):null;}

function simulate(histories,trades,all,start,method,fee=0,omit=null){
  // Events are evaluated chronologically. An earlier failed watch still consumes its one attempt.
  const daily=histories.map(h=>new Map(h.map(b=>[b[0],b])));
  const dates=[...new Set(histories.flatMap(h=>h.map(b=>b[0])).filter(d=>d>=start))].sort();
  const first=new Map(trades.filter(t=>t.signal>=start).map(t=>[t.index+'-'+t.entry,t]));
  const watch=method.endsWith('Watch');
  const setup=new Map(all.filter(v=>watch?v.early:v.buy).map(v=>[v.index+'-'+(watch?v.early:v.buy).entry,v]));
  const pools=histories.map(()=>({cash:.25,mark:0,units:[],spent:false}));
  const log=[];let peak=1,dd=0,book=1,gross=0;
  for(const date of dates){
    let nav=0,mark=0;
    for(const [index,p] of pools.entries()){
      const b=daily[index].get(date);
      if(b){
        const price=b[1],key=index+'-'+date;
        for(const u of p.units){
          const hit=u.root?.tests.dif;
          const broken=hit?.next===date,regular=u.exit===date;
          if(regular||broken&&(cuts(method)||method==='dif')){
            const fraction=regular||method==='dif'?1:.5;
            const qty=u.qty*fraction;
            p.cash+=qty*price*(1-fee);u.qty-=qty;
            log.push({id:u.id,date,type:regular?'exit':fraction===1?'stop':'reduce'});
          }
        }
        p.units=p.units.filter(u=>u.qty>0);
        const original=first.get(key);
        if(!p.units.length){
          p.spent=false;
          if(original){
            const cost=p.cash*(reserve(method) ? 0.5 : 1);
            p.cash-=cost;
            p.units.push({id:original.id,root:original,exit:original.exit,qty:cost/(price*(1+fee))});
            log.push({id:original.id,date,type:'buy'});
          }
        }else if(!p.spent&&p.units[0].root&&p.cash>0&&method!=='half'&&method!=='cut'){
          const root=p.units[0].root,hit=root.tests.dif,op=setup.get(key);
          if(op&&(method==='split'||hit&&op.watch>hit.date)){
            const leg=watch?op.early:op.buy;
            p.spent=true;
            if(root.id!==omit){
              p.units.push({id:op.id,root:null,exit:leg.exit,qty:p.cash/(price*(1+fee))});
              log.push({id:op.id,parent:root.id,type:'add',date});
              p.cash=0;
            }
          }
        }
        p.mark=b[4];
      }
      if(p.cash<0||p.units.some(u=>u.qty<=0)||p.units.length>2)throw Error('Funding mismatch');
      const held=p.units.reduce((s,u)=>s+u.qty*p.mark,0);
      mark+=held;nav+=held+p.cash;
    }
    book=nav;peak=Math.max(peak,nav);dd=Math.min(dd,pct(nav,peak));gross+=mark/nav;
  }
  return {start,end:dates.at(-1),ret:pct(book,1),dd,exposure:100*gross/dates.length,buys:log.filter(e=>e.type==='buy').length,
    adds:log.filter(e=>e.type==='add').length,open:pools.reduce((n,s)=>n+s.units.length,0),log};
}

// Identify a qualifying independent buy at its actual open without consulting later returns.
// A shadow record closes on its original sell. Only the earliest confirmed successor counts.
function tag(trades,all) {
  const visited=new Set(),maps={repeat:new Map(),after:new Map(),only:new Map()};
  const successors=all.filter(s=>s.buy).sort((a,b)=>a.buy.entry.localeCompare(b.buy.entry));
  for(const s of successors){
    const id=s.index+'-'+s.signal;
    // Each older signal remains on the observation list until its own exit.
    const repeat=trades.filter(t=>t.index===s.index&&t.signal<s.watch&&(!t.exit||t.exit>s.buy.entry));
    const after=repeat.filter(t=>t.tests.dif?.date<s.watch);
    const only=after.filter(t=>!visited.has(t.id));
    for(const t of only)visited.add(t.id);
    for(const [key,links] of Object.entries({repeat,after,only}))
      if(links.length)maps[key].set(id,links.map(t=>t.id));
  }
  return maps;
}
function stats(v) {
  return {n:v.length,wins:v.filter(x=>x>0).length,mean:avg(v)};
}
function cohorts(opportunities,signals,trades,tags) {
  const settled=trades.filter(t=>t.exit);
  const selected=settled.filter(t=>tags.has(t.id)),other=settled.filter(t=>!tags.has(t.id));
  const exclusions=[...new Set(selected.map(t=>t.exit))].map(exit=>avg(selected.filter(t=>t.exit!==exit).map(t=>t.result)));
  const group=opportunities.filter(o=>o.post!==null);
  const matched=group.filter(o=>o.first&&o.first===o.confirmed),failed=group.filter(o=>o.first&&o.first!==o.confirmed);
  const outcome=(o,buy)=>buy?signals[o.confirmed]?.buy?.result:signals[o.first]?.early?.result;
  const trend={};
  for(const key of ['up','down','all']){
    const g=key==='all'?group:group.filter(o=>o.trend===key);
    const unique=[...new Set(g.map(o=>o.index+'-'+o.breach))];
    trend[key]={...stats(g.map(o=>o.post)),events:unique.length,adverse:avg(g.map(o=>o.adverse)),
      watches:g.filter(o=>o.first).length,buys:g.filter(o=>o.confirmed).length,
      watchAvg:avg(g.map(o=>outcome(o,false)??0)),buyAvg:avg(g.map(o=>outcome(o,true)??0))};
  }
  return {selected:stats(selected.map(t=>t.result)),other:stats(other.map(t=>t.result)),exitDays:exclusions.length,
    excludeRange:[Math.min(...exclusions),Math.max(...exclusions)],trend,
    sameWatch:stats(matched.map(o=>outcome(o,false))),sameBuy:stats(matched.map(o=>outcome(o,true))),
    failed:stats(failed.map(o=>outcome(o,false))),later:stats(failed.filter(o=>o.confirmed).map(o=>outcome(o,true)))};
}
function independent(method,trades,byId,signals) {
  // Each original opportunity receives a separate unit of capital. Missing add = cash at zero.
  const done=trades.filter(t=>t.exit),loss=done.filter(t=>t.type==='topSell'&&t.result<0);
  function value(t){
    const o=byId.get(t.id);
    if(method==='base')return t.result;
    if(method==='dif')return o?.protectedExit??t.result;
    const extra=method.endsWith('Buy')?signals[o?.confirmed]?.buy?.result:method.endsWith('Watch')?signals[o?.first]?.early?.result:0;
    if(reserve(method))return (t.result+(extra??0))/2;
    if(!o)return t.result;
    return (t.result+o.protectedExit+(1+o.protectedExit/100)*(extra??0))/2;
  }
  return {...stats(done.map(value)),loss:{...stats(loss.map(value)),
    better:loss.filter(t=>value(t)>t.result+1e-9).length,worse:loss.filter(t=>value(t)<t.result-1e-9).length},
    flipped:done.filter(t=>t.result>0&&value(t)<=0).length,
    cut:done.filter(t=>t.result>0&&value(t)<t.result-1e-9).length};
}
function build(rows,histories,trades,commonStart){
  const {all,opportunities}=plan(rows,histories,trades),reports={},fee=.001;
  const ids=new Set(opportunities.flatMap(o=>[o.first,o.confirmed]).filter(Boolean));
  const sets=tag(trades,all),tags=sets.only,byId=new Map(opportunities.map(o=>[o.id,o]));
  const earlier=histories.map(bars=>bars.filter(b=>b[0]<commonStart));
  for(const k of methods){
    const portfolio=sets[k]?trades.filter(t=>sets[k].has(t.id)):trades;
    const report=reports[k]={};
    const prev=simulate(earlier,portfolio,all,histories[0][0][0],k);
    const paid=simulate(earlier,portfolio,all,histories[0][0][0],k,fee);
    report.earlier={end:prev.end,ret:prev.ret,dd:prev.dd,buys:prev.buys,adds:prev.adds,open:prev.open,net:paid.ret,netDD:paid.dd};
    for(const [scope,start] of [['common',commonStart],['full',histories[0][0][0]]]){
      const {log,...v}=simulate(histories,portfolio,all,start,k);
      const net=simulate(histories,portfolio,all,start,k,fee);
      const adds=log.filter(o=>o.type==='add');
      for(const a of adds)ids.add(a.id);
      const primary=log.filter(o=>o.type==='buy').map(o=>o.id);
      report[scope]={...v,net:net.ret,netDD:net.dd,actions:adds,primary};
      if(scope==='common'&&['reserveBuy','cutBuy','reserveWatch','cutWatch'].includes(k)){
        report[scope].omit=adds.map(a=>{
          const z=simulate(histories,portfolio,all,start,k,0,a.parent);
          return {parent:a.parent,ret:z.ret,dd:z.dd};
        });
      }
    }
  }
  // Robustness only: leave out each selected signal, or hold one market in cash in BOTH arms.
  // Do not alter the signal history that a discretionary observer could see.
  for(const [method,links] of Object.entries(sets))for(const scope of ['common','full']){
    const b=reports.base[scope],s=reports[method][scope],start=s.start;
    const picks=trades.filter(t=>links.has(t.id));
    const run=list=>{
      const {ret,dd,buys}=simulate(histories,list,all,start,'only');
      return {ret,dd,buys};
    };
    s.omit=s.primary.map(id=>({id,...run(picks.filter(t=>t.id!==id))}));
    s.skipMarket=histories.map((_,index)=>({
      index,base:run(trades.filter(t=>t.index!==index)),variant:run(picks.filter(t=>t.index!==index))
    }));
    // Track a separately running base account. Check only links to a filled base position.
    s.heldOnly=run(picks.filter(t=>links.get(t.id).some(id=>b.primary.includes(id))));
  }
  const signals=Object.fromEntries(all.filter(x=>ids.has(x.id)).map(x=>[x.id,x]));
  for(const [k,v] of Object.entries(reports))if(k!=='split'&&!sets[k])v.pairs=independent(k,trades,byId,signals);
  return {fee,opportunities,signals,reports,tags:Object.fromEntries(tags),after:Object.fromEntries(sets.after),repeat:Object.fromEntries(sets.repeat),cohorts:cohorts(opportunities,signals,trades,tags)};
}
module.exports={build,plan,simulate};
