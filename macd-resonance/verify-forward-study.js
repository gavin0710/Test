"use strict";
const assert=require('node:assert/strict'),m=require('./analysis-forward'),{append}=require('./refresh-forward-research.cjs');
const archive=require('./analysis-forward-data.json'),ref=archive.reference.scopes.all;
assert.equal(archive.protocol,m.protocol);assert.equal(archive.start,m.start);
assert.equal(ref.archive.summary.closed,235);assert.equal(ref.archive.touches.length,15);
assert.equal(ref.archive.summary.plans.gate.wins,73);assert.equal(ref.archive.largest.date,'1994-12-13');
assert.equal(ref.published.summary.closed,219);assert.equal(ref.published.summary.plans.gate.wins,69);
assert(ref.published.delta<0&&ref.archive.delta>0);
assert(!m.shrinking(-2,-2)&&!m.shrinking(-2,0)&&m.shrinking(-2,-1)&&!m.shrinking(-2,-3));
const watch='2026-12-02',ds=[watch,'2026-12-03','2026-12-04','2026-12-07','2026-12-08'];
function journal(pass=true){
 const events=[[{type:'watch',watch},{type:'low9',watch,hist:pass?[-2,-1]:[-1,-2]}],[{type:'buy',watch}],[],[{type:'stop',watch}],[]];
 const days=ds.map((date,i)=>({date,seen:date+'T09:00:00Z',open:[100,80,105,100,98][i],events:events[i]}));
 return {protocol:m.protocol,start:m.start,indices:['A'],days:[days],coverage:[''],asOf:''};
}
let j=journal(),r=m.opportunities(j)[0];
assert.equal(r.status,'closed');assert.equal(r.r.base,100*(98/105-1));assert.equal(r.r.gate,100*(98/80-1));
assert.equal(m.report([r]).paired.n,1);
const cut=structuredClone(j);cut.days[0].pop();r=m.opportunities(cut)[0];assert.equal(r.status,'pending');assert.equal(r.r.gate,null);
const fail=journal();fail.days[0][1].events=[{type:'invalid',watch}];fail.days[0][3].events=[];r=m.opportunities(fail)[0];assert.equal(r.r.base,null);assert.equal(r.r.gate,100*(105/80-1));assert.equal(m.report([r]).plans.base.opportunity,0);
const blocked=journal(false);r=m.opportunities(blocked)[0];assert.equal(r.r.base,r.r.gate);assert.notEqual(r.r.any,r.r.gate);
j.days[0][0].seen='2026-12-03T01:30:00Z';r=m.opportunities(j)[0];assert.equal(r.status,'late');assert.equal(m.report([r]).plans.gate.mean,null);
const fresh={...journal(),days:[[]]};const bars=[['2026-12-01',102,104,98,100],[watch,100,107,96,98],[ds[1],97,101,95,96]];
const data={indices:['A'],asOf:ds[1]+'T18:00',earlySchema:1,nineHistory:[{D:bars}],earlySamples:[{period:'D',index:0,watch:0,nine:1,formed:null,resolution:null,exit:null},{period:'D',index:0,watch:1,nine:2,formed:null,resolution:null,exit:null}]};
append(fresh,data,watch+'T07:00:00Z');assert.deepEqual(fresh.days[0].map(d=>d.date),[watch]);assert.deepEqual(fresh.days[0][0].events,[{watch,type:'watch'}]);
append(fresh,data,ds[1]+'T09:00Z');const original=JSON.stringify(fresh.days);bars[1][1]=555;data.earlySamples=[];
append(fresh,data,ds[1]+'T10:00Z');assert.equal(JSON.stringify(fresh.days),original);
for(const dates of archive.days){assert.equal(new Set(dates.map(d=>d.date)).size,dates.length);for(const d of dates)assert(d.date>=m.start);}
console.log('FORWARD_STUDY_PASS: registration cutoff, next opens, failed watches, late signals, frozen records and launch-date sensitivity');
