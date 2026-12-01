"use strict";
const ForwardStudy=(()=>{
 const protocol='daily-low9-contracting-histogram-v1';
 const start='2026-12-02';
 const plans=['base','any','gate'];
 const shrinking=(previous,current)=>Number.isFinite(previous)&&Number.isFinite(current)&&previous<current&&current<0;
 const openTime=date=>Date.parse(date+'T09:30:00+08:00');

 function opportunities(journal,index='all'){
  const rows=[];
  for(const [idx,days] of journal.days.entries()){
   if(index!=='all'&&idx!==index)continue;
   const watches=new Map();
   for(const [i,day] of days.entries()){
    const next=days[i+1];
    for(const event of day.events){
     if(event.type==='watch'){
      watches.set(event.watch,{index:idx,watch:event.watch,nine:null,buy:null,hist:null,gate:false,end:null,reason:null,late:false});
     }
     const row=watches.get(event.watch);
     if(!row)continue;
     // The first recording time is immutable. A missed decision is visible, never a timely trade.
     if(next&&Date.parse(day.seen)>=openTime(next.date))row.late=true;
     if(event.type==='low9'){row.nine=i;row.hist=event.hist;row.gate=shrinking(...event.hist);}
     else if(event.type==='buy')row.buy=i;
     else if(event.type!=='watch'){row.end=i;row.reason=event.type;}
    }
   }
   for(const row of watches.values()){
    const nextOpen=i=>i===null||!days[i+1]?null:days[i+1];
    const entry={base:nextOpen(row.buy),any:nextOpen(row.nine??row.buy),gate:nextOpen(row.gate?row.nine:row.buy)};
    const exit=nextOpen(row.end),hasTrade=row.nine!==null||row.buy!==null;
    const closed=row.end!==null&&(!hasTrade||!!exit);
    const prices=Object.fromEntries(plans.map(k=>[k,closed&&entry[k]&&exit?100*(exit.open/entry[k].open-1):null]));
    rows.push({...row,status:row.late?'late':closed?'closed':'pending',r:prices,
     nine:row.nine===null?null:days[row.nine].date,buy:row.buy===null?null:days[row.buy].date,
     terminal:row.end===null?null:days[row.end].date,entry,exit:hasTrade?exit:null});
   }
  }
  return rows.sort((a,b)=>b.watch.localeCompare(a.watch)||a.index-b.index);
 }
 function stats(rows,k){
  const values=rows.map(r=>r.r[k]).filter(Number.isFinite),total=values.reduce((a,b)=>a+b,0),wins=values.filter(x=>x>0).length;
  return {trades:values.length,wins,rate:values.length?wins/values.length:null,mean:values.length?total/values.length:null,
   opportunity:rows.length?total/rows.length:null};
 }
 function report(rows){
  const done=rows.filter(r=>r.status==='closed'),paired=done.filter(r=>r.gate&&r.r.base!==null&&r.r.gate!==null);
  return {total:rows.length,closed:done.length,late:rows.filter(r=>r.status==='late').length,pending:rows.filter(r=>r.status==='pending').length,
   triggers:rows.filter(r=>r.gate).length,plans:Object.fromEntries(plans.map(k=>[k,stats(done,k)])),
   paired:{n:paired.length,base:stats(paired,'base'),gate:stats(paired,'gate')}};
 }
 return {protocol,start,plans,shrinking,opportunities,report};
})();
if(typeof module==='object'&&module.exports)module.exports=ForwardStudy;
