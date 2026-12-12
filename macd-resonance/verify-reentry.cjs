'use strict';
const assert=require('node:assert/strict');
const {account}=require('./research-reentry.cjs');
const {risk}=require('./analysis-holding-data.json');
const {byId,reports,windows,fee}=risk.reentry;
const close=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' differs from '+b);
const paired=risk.trades.filter(t=>t.exit);
assert.equal(fee,.001);
assert.equal(paired.length,122);
assert.equal(Object.keys(byId).length,59);
for(const k of ['base','dif']){
  const v=reports[k],old=risk.reports[k];
  close(v.pairs.mean,old.mean);assert.equal(v.pairs.wins,old.wins);
  for(const s of ['common','full']){
    close(v[s].ret,old[s].ret);close(v[s].dd,old[s].maxDD);close(v[s].exposure,old[s].exposure);
    assert.equal(v[s].buys,old[s].trades);
  }
}
for(const [k,wins,acted,saved,deeper,flipped,orders,buys] of [
  ['dif',35,59,6,12,34,10,0],['recover',65,59,4,14,5,6,6],['turn',68,59,4,14,2,6,6],
  ['confirm',35,53,5,9,34,9,0],['half',55,59,6,12,14,6,0]
]){
  const v=reports[k],p=v.pairs;
  assert.deepEqual([p.wins,p.acted,p.saved,p.deeper,p.flipped,v.common.sales,v.common.rebought],
    [wins,acted,saved,deeper,flipped,orders,buys]);
  assert.equal(v.revert.length,orders);
  close(p.mean,paired.reduce((s,t)=>s+(byId[t.id]?.returns[k]??t.result),0)/122);
  assert(p.noOneExit[1]<0);
  for(const scope of ['common','full']){
    const a=v[scope];assert(a.net<a.ret&&a.open===3);
    close(a.ret,a.sleeves.reduce((s,n)=>s+n,0)/4);
  }
}
for(const t of risk.trades){
  const e=byId[t.id];
  if(!e){assert(!t.tests.dif);continue;}
  assert(t.exit&&t.type==='topSell'&&t.release<e.sold.signal);
  assert.equal(e.sold.date,t.tests.dif.next);
  close(e.returns.base,t.result);close(e.returns.dif,t.tests.dif.result);
  close(e.returns.half,(t.result+t.tests.dif.result)/2);
  close(e.returns.confirm,e.confirm?100*(e.confirm.price/t.cost-1):t.result);
  const w=windows[e.window];
  for(const leg of [e.sold,e.turn,e.recover,e.confirm].filter(Boolean)){
    const pos=w.findIndex(b=>b[0]===leg.signal);
    assert(pos>=0&&leg.date<t.exit);
    assert.equal(w[pos+1][0],leg.date);close(w[pos+1][1],leg.price);
  }
  for(const k of ['turn','recover']){
    assert(e[k].date>e.sold.date);
    const qty=e.sold.price/e[k].price,originalExit=t.cost*(1+t.result/100);
    close(e.returns[k],100*(qty*originalExit-t.cost)/t.cost);
  }
}
for(const [scope,expected,drawdown] of [['common',10.174871154902254,-26.810879671081757],['full',46.20700631521964,-37.6926518839333]]){
  const h=reports.half[scope],m=h.matched;
  close(m.exposure,h.exposure);close(m.ret,expected);close(m.dd,drawdown);
  close(m.ret,reports.base[scope].ret*m.fraction);
}
const r=reports.recover,base=reports.base.common;
assert.equal(r.orders.filter(o=>o.type==='back'&&byId[o.id].recover.price<byId[o.id].sold.price).length,1);
assert.equal(r.pairs.cheaper,16);assert.equal(reports.turn.pairs.cheaper,20);
assert.deepEqual(r.revert.filter(t=>t.ret<base.ret).map(t=>t.id),['1-2021-09-30']);
assert.equal(r.common.ret>base.ret&&r.common.net>base.net&&r.full.ret<reports.base.full.ret,true);
assert(reports.half.revert.every(t=>t.dd>base.dd));
assert.equal(reports.turn.pairs.restored,32);assert.equal(r.pairs.restored,29);
// In a funding collision the next independent buy wins, including a simultaneous old return.
const days=Array.from({length:8},(_,i)=>'2024-01-0'+(i+1));
const bars=[days.map((d,i)=>[d,...Array(4).fill([10,10,11,8,9,10,12,10][i])]),[],[],[]];
const before={id:'A',index:0,entry:days[1],signal:days[0],exit:days[6]};
const after={id:'B',index:0,entry:days[4],signal:days[3],exit:days[5]};
const tst={A:{sold:{date:days[2]},recover:{date:days[4]}}};
const sample=(k,trades=[before,after],fee=0)=>account(bars,trades,tst,k,days[0],fee);
const replace=sample('recover');
assert.deepEqual(replace.log.map(o=>[o.type,o.id]),[['buy','A'],['early','A'],['buy','B'],['regular','B']]);
assert.equal(replace.replaced,1);assert.equal(replace.rebought,0);
close(sample('half').ret,3.75);assert.equal(sample('half').buys,1);
close(sample('recover',[before],fee).ret,25*(11/10*12/9*((1-fee)/(1+fee))**2-1));
assert.equal(sample('recover',[{...before,exit:days[4]}]).rebought,0);
if(process.argv[2]){
  const {readFileSync}=require('node:fs'),{indicators}=require('./analysis-research-charts');
  const releases=['1991-07-15','1995-01-23','2010-06-01','2020-07-23'];
  const raw=JSON.parse(readFileSync(process.argv[2]));
  const histories=raw.nineHistory.map((h,i)=>h.D.filter(b=>b[0]>=releases[i]));
  for(const t of paired.filter(t=>byId[t.id])){
    const e=byId[t.id],h=histories[t.index],i=h.findIndex(b=>b[0]===e.sold.signal);
    // Recreate each decision using a prefix ending at the actual signal close.
    for(const k of ['turn','recover','confirm']){
      const last=e[k]?h.findIndex(b=>b[0]===e[k].signal):i+2;
      const prefix=h.slice(0,last+1),{dif}=indicators(prefix);
      const first=k==='confirm'?(dif.slice(i,i+3).length===3&&dif.slice(i,i+3).every(v=>v<t.ref-1e-9)?i+2:-1):
        dif.findIndex((v,j)=>j>i&&(k==='turn'?v>dif[j-1]+1e-9&&dif[j-1]<=dif[j-2]+1e-9:v>t.ref+1e-9));
      assert.equal(prefix[first]?.[0],e[k]?.signal);
      if(first>=0){assert.equal(h[first+1][0],e[k].date);close(h[first+1][1],e[k].price);}
    }
    const w=windows[e.window],{dif}=indicators(h);
    const start=h.findIndex(b=>b[0]===w[0][0]);
    for(const [j,b] of w.entries()){
      assert.deepEqual(b.slice(0,5),h[start+j]);
      assert(Math.abs(b[5]-dif[start+j])<1e-6);
    }
  }
}
console.log('REENTRY_PASS 122 pairs, 59 breaks, two re-entry rules, 3-close filter, half exits and funded sensitivity');
