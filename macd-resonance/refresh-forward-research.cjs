"use strict";
const fs=require('node:fs'),path=require('node:path');
const model=require('./analysis-forward'),early=require('./analysis-early'),charts=require('./analysis-research-charts');
const {loadEngine}=require('./research-success');
const released=['1991-07-15','1995-01-23','2010-06-01','2020-07-23'];
const discovery='2026-11-30T17:13',source='d653f80af321962a690b443cb16895f23c21596c';

function append(journal,data,seen){
 if(journal.protocol!==model.protocol||journal.start!==model.start||JSON.stringify(journal.indices)!==JSON.stringify(data.indices))throw Error('Forward archive protocol or index order mismatch');
 if(!Number.isFinite(Date.parse(seen))||!Array.isArray(data.earlySamples)||data.earlySchema!==1)throw Error('Invalid archive or recording clock');
 for(const [index,s] of data.nineHistory.entries()){
  const bars=s.D,days=journal.days[index],after=days.at(-1)?.date||'';
  const known=Math.min(Date.parse(seen),Date.parse(data.asOf+':00+08:00'));
  const fresh=bars.filter(b=>b[0]>=model.start&&b[0]>after&&Date.parse(b[0]+'T15:00:00+08:00')<=known);
  if(!fresh.length)continue;
  const byDate=new Map(fresh.map(b=>[b[0],{date:b[0],open:b[1],seen,events:[]}]));
  const h=charts.indicators(bars).hist;
  for(const r of data.earlySamples){
   if(r.index!==index||r.period!=='D')continue;
   const watch=bars[r.watch][0];if(watch<model.start)continue;
   function event(i,type,extra={}){
    if(i===null||i===undefined)return;
    const day=byDate.get(bars[i][0]);if(day)day.events.push({watch,type,...extra});
   }
   event(r.watch,'watch');if(r.nine!==null)event(r.nine,'low9',{hist:[h[r.nine-1],h[r.nine]]});
   event(r.formed,'buy');
   const end=r.formed===null?r.resolution:r.exit;if(end)event(end.i,end.type);
  }
  days.push(...byDate.values());
 }
 // Repeated runs and older archive inputs must preserve the first recorded prices and signals.
 if(data.asOf>=journal.asOf){
  journal.asOf=data.asOf;
  journal.coverage=data.nineHistory.map((s,i)=>[journal.coverage[i]||'',s.D.at(-1)[0]].sort().at(-1));
 }
 return journal;
}
function historicalRows(data){
 const h=data.nineHistory.map(s=>charts.indicators(s.D).hist);
 return early.evaluate(data,{period:'D'}).map(r=>{
  const bars=data.nineHistory[r.index].D,i=r.nine,gate=i!==null&&model.shrinking(h[r.index][i-1],h[r.index][i]);
  const base=r.plans.standard.result,any=r.plans.combined.result;
  return {index:r.index,watch:r.time,nine:i===null?null:bars[i][0],gate,status:r.complete?'closed':'pending',r:{base,any,gate:gate?any:base}};
 });
}
function sincePublication(data){
 const engine=loadEngine(__dirname);
 const histories=data.nineHistory.map((s,i)=>s.D.filter(b=>b[0]>=released[i]));
 const series=histories.map(bars=>{
  const daily=bars.map(([t,o,h,l,c])=>({t,o,h,l,c}));
  return {D:{bars:daily,result:engine.calculate(daily)}};
 });
 // Higher-period filters are unused. Rebuild all daily EMA, watches, TD counts and independent exits from zero history.
 return {...data,nineHistory:histories.map(D=>({D})),earlySamples:early.buildRows(series,[{id:'D'}],engine)};
}
function audit(rows){
 const done=rows.filter(r=>r.status==='closed');
 const touches=done.filter(r=>r.gate).map(r=>({index:r.index,nine:r.nine,base:r.r.base,gate:r.r.gate,delta:r.r.gate-(r.r.base??0)}));
 const groups=new Map();
 for(const r of touches){
  const g=groups.get(r.nine)||{date:r.nine,sum:0,n:0};
  g.sum+=r.delta;g.n++;groups.set(r.nine,g);
 }
 const ranked=[...groups.values()].sort((a,b)=>b.sum-a.sum),largest=ranked[0],sum=touches.reduce((acc,r)=>acc+r.delta,0);
 const left=done.length-(largest?.n||0);
 return {summary:model.report(rows),touches,dates:groups.size,better:touches.filter(r=>r.delta>0).length,worse:touches.filter(r=>r.delta<0).length,
  largest:largest||null,delta:done.length?sum/done.length:null,withoutLargest:largest&&left?(sum-largest.sum)/left:null};
}
function reference(data){
 if(data.asOf!==discovery||data.nineHistory.some(s=>s.D.at(-1)[0]!=='2026-11-30'))throw Error('Reference requires the registered discovery snapshot');
 const original=historicalRows(data),published=historicalRows(sincePublication(data)),scopes={};
 for(const id of ['all',0,1,2,3]){
  const group=rows=>id==='all'?rows:rows.filter(r=>r.index===id);
  scopes[id]={archive:audit(group(original)),published:audit(group(published))};
 }
 return {through:'2026-11-30',source,released,scopes};
}
if(require.main===module){
 const root=__dirname,file=path.join(root,'analysis-forward-data.json'),data=JSON.parse(fs.readFileSync(path.join(root,'analysis-data.json'),'utf8'));
 let j;
 if(process.argv[2]==='--register'){
  if(fs.existsSync(file))throw Error('Forward archive already registered');
  const base=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
  j={protocol:model.protocol,start:model.start,asOf:'',indices:base.indices,coverage:['','','',''],days:[[],[],[],[]],reference:reference(base)};
 }else j=JSON.parse(fs.readFileSync(file,'utf8'));
 const body=JSON.stringify(append(j,data,new Date().toISOString()),null,2)+'\n';
 if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==body){
  const tmp=file+'.tmp';fs.writeFileSync(tmp,body);fs.renameSync(tmp,file);
 }
 console.log('FORWARD_ARCHIVE',j.asOf,j.days.map(ds=>ds.length).join('/'));
}
module.exports={append,reference,sincePublication,historicalRows};
