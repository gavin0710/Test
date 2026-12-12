'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const data=require('./analysis-holding-data.json'), {risk}=data;
const s=risk.second,{reports,signals,examples,opportunities:ops}=s;
const close=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
const byId=new Map(risk.trades.map(t=>[t.id,t]));
assert.deepEqual([ops.length,ops.filter(t=>t.first).length,ops.filter(t=>t.confirmed).length,Object.keys(s.tags).length],[59,36,27,22]);
assert.deepEqual([s.after,s.repeat,examples].map(obj=>Object.keys(obj).length),[41,76,76]);
assert(Object.keys(s.tags).every(id=>s.after[id]));
for(const [k,rep] of Object.entries(reports)){
  assert.equal(rep.earlier.end,'2020-07-22');assert.equal(rep.earlier.open,0);
  if(k!=='base')assert(rep.earlier.ret<reports.base.earlier.ret);
}
for(const k of ['repeat','after','only']){
  const a=reports[k].common;
  assert(a.ret>reports.base.common.ret&&a.omit.some(e=>e.ret<reports.base.common.ret));
}
assert.deepEqual(reports.after.common.primary,reports.only.common.primary);
assert.deepEqual([reports.repeat.common.buys,reports.repeat.full.buys,reports.after.full.buys],[9,34,18]);
assert.deepEqual([s.cohorts.selected.wins,s.cohorts.other.wins,s.cohorts.other.n,s.cohorts.exitDays],[15,54,100,18]);
assert.deepEqual([s.cohorts.trend.up.n,s.cohorts.trend.down.n,s.cohorts.failed.n,s.cohorts.later.n],[4,55,14,5]);
for(const o of ops){
  const t=byId.get(o.id);
  assert.equal(o.breach,t.tests.dif.date);
  for(const id of [o.first,o.confirmed].filter(Boolean)){
    const v=signals[id];
    assert(v.index===t.index&&v.watch>o.breach&&v.early.entry<t.exit);
    for(const p of [v.early,v.buy].filter(Boolean)){
      assert(p.entry>p.signal&&p.exit>p.entry);
      close(p.result,(p.out/p.price-1)*100);
    }
  }
  if(o.confirmed){
    const z=signals[o.confirmed];assert(z.buy.entry<t.exit);
    assert(s.tags[t.index+'-'+z.signal].includes(o.id));
  }
}
for(const [id,e] of Object.entries(examples)){
  const t=byId.get(id);assert(t&&s.repeat[id].length>0);
  for(const [side,day,fill] of [['buy',t.signal,e.entry],['sell',e.sellSignal,e.exit]]){
    const w=data.windows[e[side]],i=w.findIndex(b=>b[0]===day);
    assert(i>=0);assert.deepEqual(w[i+1].slice(0,2),fill);
  }
  close(t.result,100*(e.exit[1]/e.entry[1]-1));
}
for(const scope of ['common','full']){
  const controls={base:data.budgets[scope].full,half:data.budgets[scope].half,split:data.budgets[scope].split,
    dif:risk.reentry.reports.dif[scope],cut:risk.reentry.reports.half[scope]};
  for(const [k,ref] of Object.entries(controls)){
    const a=reports[k][scope];close(a.ret,ref.ret);close(a.dd,ref.maxDD??ref.dd);close(a.exposure,ref.exposure);
    if(ref.net!=null){close(a.net,ref.net);close(a.netDD,ref.netDD);}
  }
  for(const [key,v] of Object.entries(reports)){
    const a=v[scope];assert(a.net<a.ret&&a.exposure>=0&&a.exposure<=100);
    assert.equal(a.buys,a.primary.length);assert.equal(a.adds,a.actions.length);
    assert.equal(new Set(a.actions.map(t=>t.parent)).size,a.adds);
    if(key==='split')continue;
    for(const action of a.actions){
      const o=ops.find(t=>t.id===action.parent);
      assert.equal(action.id,key.endsWith('Buy')?o.confirmed:o.first);
    }
  }
  const lead=reports.only[scope];
  assert.equal(lead.buys,scope==='common'?5:17);
  assert(lead.primary.every(id=>id in s.tags)&&lead.ret>reports.base[scope].ret);
  assert(lead.omit.find(t=>t.id==='2-2023-12-21').ret<reports.base[scope].ret);
  const skip=lead.skipMarket[2];assert(skip.variant.ret<skip.base.ret);
}
assert.equal(reports.reserveBuy.pairs.loss.wins,7);
assert.equal(reports.cutBuy.pairs.loss.wins,2);
assert(reports.cutBuy.common.ret>reports.base.common.ret&&reports.cutBuy.common.net<reports.base.common.net);
assert.equal(reports.only.common.heldOnly.buys,4);close(reports.only.common.heldOnly.ret,0.806962747264417);
if(process.argv[2]){
  // Replay the exact decision-day prefix from scratch. No next-day price or future exit is visible.
  const raw=JSON.parse(fs.readFileSync(process.argv[2]));
  const engine=require('./research-success').loadEngine(__dirname);
  const releases=['1991-07-15','1995-01-23','2010-06-01','2020-07-23'];
  const tags={},after={},repeat={};
  let count=0;
  for(const [index,series] of raw.nineHistory.entries()){
    const bars=series.D.filter(b=>b[0]>=releases[index]).map(([t,o,h,l,c])=>({t,o,h,l,c}));
    const seen=new Set();
    const dates=risk.trades.filter(t=>t.index===index).map(t=>t.signal).sort();
    for(const date of dates){
      const i=bars.findIndex(b=>b.t===date),prefix=bars.slice(0,i+1);
      const out=engine.calculate(prefix);
      const buy=out.events.find(e=>e.type==='buy'&&e.i===i);
      assert(buy,'Buy not observable at close of '+date);
      const w=out.events.find(e=>e.type==='watchBuy'&&e.regionStart===buy.regionStart);
      assert(w);count++;
      for(const pos of out.positions.filter(t=>t.entryType==='buy'&&t.entryI<i)){
        const id=index+'-'+pos.entryT;
        if(pos.entryI<w.i)(repeat[index+'-'+date]??=[]).push(id);
        const c=out.cycles.find(c=>c.side==='bottom'&&c.firstI===pos.entryI);
        if(!c.closed||c.endedAt>=w.i)continue;
        if(!out.dif.slice(c.endedAt+1,w.i).some(v=>v<c.refDIF-1e-9))continue;
        (after[index+'-'+date]??=[]).push(id);
        if(seen.has(id))continue;
        seen.add(id);(tags[index+'-'+date]??=[]).push(id);
      }
    }
    for(const v of Object.values(signals).filter(q=>q.index===index)){
      const day=bars.findIndex(b=>b.t===v.watch);
      const out=engine.calculate(bars.slice(0,day+1));
      assert(out.events.some(e=>e.type==='watchBuy'&&e.i===day));
      for(const a of [v.early,v.buy].filter(Boolean)){
        const entry=bars.findIndex(b=>b.t===a.signal)+1;
        assert.equal(bars[entry].t,a.entry);close(bars[entry].o,a.price);
        const j=bars.findIndex(b=>b.t===a.exit);
        close(bars[j].o,a.out);
        const end=engine.calculate(bars.slice(0,j));
        if(v.buy)assert(end.trades.some(t=>t.entryT===v.signal&&t.exitI===j-1));
        else assert(end.events.some(e=>e.i===j-1&&e.type===v.type));
      }
    }
  }
  assert.deepEqual(tags,s.tags);assert.deepEqual(after,s.after);assert.deepEqual(repeat,s.repeat);assert.equal(count,125);
}
console.log('SECOND_STUDY_PASS 59 breaches, 27 links, 22 of 76 distinct repeat signals, 26 losses and three funded windows');
