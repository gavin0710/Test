"use strict";
function studyPriceExtensions(j){
 const starts=["1991-07-15","1995-01-23","2010-06-01","2020-07-23"],cutoff="2026-11-30",events=[],coverage=[];
 const names=["上证指数","深证成指","创业板指","科创50"];
 for(let a=0;a<4;a++){
  const b=j.data[a]["101"].filter(x=>x.t>=starts[a]&&x.t<=cutoff),n=b.length,close=b.map(x=>x.c),last={},ma={};
  if(b.some((x,i)=>![x.o,x.c,x.h,x.l].every(v=>Number.isFinite(v)&&v>0)||x.h<Math.max(x.o,x.c)||x.l>Math.min(x.o,x.c)||(i&&x.t<=b[i-1].t)))throw Error("bad OHLC");
  coverage.push({name:names[a],n,first:b[0].t,last:b[n-1].t});
  for(const w of [5,10,20,30,60,120,250]){let sum=0;ma[w]=close.map((x,i)=>{sum+=x;if(i>=w)sum-=close[i-w];return i>=w-1?sum/w:null})}
  const c=b.map(x=>Math.log(x.c)),o=b.map(x=>Math.log(x.o)),h=b.map(x=>Math.log(x.h)),l=b.map(x=>Math.log(x.l)),atr=c.map((x,i)=>{if(i<20)return null;let s=0;for(let k=i-19;k<=i;k++)s+=Math.max(h[k]-l[k],Math.abs(h[k]-c[k-1]),Math.abs(l[k]-c[k-1]));return s/20});
  const trend=t=>{if(t<60)return 0;let delta=ma[60][t]/ma[60][t-5]-1;return delta>.003?1:delta<-.003?-1:0};
  function outcome(t,d){if(t+d>=n)return null;let entry=o[t+1],R=2*atr[t];for(let k=t+1;k<=t+d;k++){let x=c[k]-entry;if(Math.abs(x)>=R)return Math.sign(x)}return 0}
  function add(tag,t,side,d=20){
   if(t+d>=n||last[tag]>=t)return;last[tag]=t+d;
   const dir=outcome(t,d),control=[];for(let off of [65,130,195,260,325,390]){let k=t-off;if(k>=60&&trend(k)===trend(t))control.push(outcome(k,d))}
   events.push({tag,index:a,date:b[t].t,side,dir,d,control});
  }
  for(let t=65;t<n-20;t++)for(const side of [1,-1]){
   const orient=side===1?"多头":"空头";
   const crossed=(x,y,k)=>side*(ma[x][k]-ma[y][k])>0&&side*(ma[x][k-1]-ma[y][k-1])<=0;
   const ordered=side*(ma[5][t]-ma[10][t])>0&&side*(ma[10][t]-ma[20][t])>0;
   const recent=[t-1,t-2,t-3,t-4,t-5].some(k=>side*(ma[5][k]-ma[10][k])<=0);
   const support=ordered&&recent&&side*(ma[10][t]-ma[10][t-3])>0&&side*(close[t]-ma[20][t])>0;
   if(support)add(side===1?"价托（价格代理）":"价压（价格代理）",t,side);
   if(side*(ma[5][t]-ma[10][t])>0&&side*(ma[10][t]-ma[10][t-3])>0&&side*(close[t]-ma[10][t])>0&&(side===1?b[t].l<=ma[10][t]*Math.exp(.25*atr[t]):b[t].h>=ma[10][t]*Math.exp(-.25*atr[t]))&&side*(c[t]-o[t])>0)add(side===1?"回踩MA10":"回抽MA10",t,side);
   const k=t-2,cannon=side*(c[k]-o[k])>.7*atr[k]&&side*(c[t-1]-o[t-1])<0&&side*(c[t]-o[t])>.5*atr[t]&&side*(c[k]-Math.log(ma[60][k]))>0&&side*(c[k-1]-Math.log(ma[60][k-1]))<=0&&side*(c[t]-(side===1?h[k]:l[k]))>0;
   if(cannon)add(side===1?"多方炮（价格代理）":"空方炮（价格代理）",t,side);
   if(cannon&&support)add(side===1?"价托+多方炮（价格代理）":"价压+空方炮（价格代理）",t,side);
   for(const g of [[5,10,30],[10,20,60],[20,120,250]]){
    const [x,y,z]=g;if(t<z+4)continue;
    if(side*(ma[x][t]-ma[y][t])>0&&crossed(y,z,t)&&g.every(w=>side*(ma[w][t]-ma[w][t-3])>0))add(orient+"三线开花 "+g.join("/"),t,side);
   }
  }
 }
 const groups={};
 for(const e of events){let g=groups[e.tag]??={tag:e.tag,n:0,up:0,down:0,unresolved:0,side:e.side,baseN:0,baseSum:0,lateN:0,lateWin:0};g.n++;g.up+=e.dir===1;g.down+=e.dir===-1;g.unresolved+=e.dir===0;if(e.control.length){g.baseN++;g.baseSum+=e.control.filter(x=>x===e.side).length/e.control.length}if(e.date>="2021-01-01"){g.lateN++;g.lateWin+=e.dir===e.side}}
 const rows=Object.values(groups);if(!rows.every(r=>r.n===r.up+r.down+r.unresolved))throw Error("bad counts");
 return {cutoff,coverage,rows,events};
}
if(require.main===module){const fs=require("fs");const path=require("path");const source=JSON.parse(fs.readFileSync(path.join(__dirname,"data/history-101.json"),"utf8"));console.log(JSON.stringify(studyPriceExtensions(source),null,2));}
module.exports=studyPriceExtensions;
