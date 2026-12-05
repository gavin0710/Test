"use strict";
function mountEarlyStudy(data){
 const model=EarlyResearch;
 if(data.earlySchema!==1)throw Error('Missing early-entry archive');
 const el=id=>document.getElementById(id);
 const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const signed=(v,n=2)=>v===null?'—':(v>0?'+':'')+v.toFixed(n);
 const move=v=>v===null?'—':signed(v)+'%';
 const rate=v=>v===null?'—':(v*100).toFixed(1)+'%';
 const periodName=id=>data.periods.find(p=>p.id===id)?.label||id;
 const planNames={standard:'等DIF上拐买1',combined:'低9先入，否则等买1'};
 const reasons=model.exitNames;
 const when=t=>esc(t.replace('T',' '));
 const point=p=>p?when(p[0])+'<span class="sub">'+p[1].toFixed(2)+'</span>':'—';
 const priceAt=(row,i)=>i===null?null:data.nineHistory[row.index][row.period][i];
 const signalPoint=(row,i)=>{const b=priceAt(row,i);return b?[b[0],b[4],i]:null;};
 function options(){
  return {index:el('index').value==='all'?'all':Number(el('index').value),scope:el('scope').value,
   cohort:el('research-cohort').value,trend:el('research-trend').value,higher:el('research-higher').value,
   resonance:el('research-resonance').value,minBars:Number(el('study-warmup').value)};
 }
 function resultText(row,plan){
  if(plan.result!==null)return move(plan.result);
  if(row.complete||row.failed&&!plan.entry&&!plan.signal)return '空仓';
  return plan.entry?'待退出':plan.signal?'待入场开盘':'未入场';
 }
 function status(row){
  if(row.terminal){
   const label=reasons[row.terminal.type];
   return row.complete?label:label+' · 待退出开盘';
  }
  return row.formed!==null?'买1形成 · 待退出':'底钝化 · 待确认';
 }
 let rows=[],page=0,current=null,version=0;
 function pairRow(label,kind,s){
  return '<tr data-pair="'+kind+'"><th scope="row">'+label+'</th><td><strong>'+rate(s.winRate)+'</strong><small>'+s.wins+' / '+s.trades+' 笔盈利</small></td><td><strong>'+move(s.mean)+'</strong></td></tr>';
 }
 function render(){
  const o=options(),period=el('research-period').value,all=model.evaluate(data,o);
  rows=all.filter(r=>r.period===period).sort((a,b)=>b.time.localeCompare(a.time)||a.index-b.index);
  const s=model.compare(rows);
  const verdict=el('early-verdict'),closed=s.count-s.pending;
  const change=AnalysisVerdict.compare(s.allStandard.perOpportunity,s.allCombined.perOpportunity,3);
  const allDaily=period==='D'&&o.index==='all'&&o.scope==='all'&&o.cohort==='all'&&o.trend==='all'&&o.higher==='all'&&o.resonance==='all'&&!o.minBars;
  if(allDaily){
   const ref=verdict.dataset,publicResult=AnalysisVerdict.compare(Number(ref.publishedBase),Number(ref.publishedAny),3);
   const archiveText=change.gap?'当前完整归档含发布前行情，按同一指标'+change.gap+'。':'当前完整归档暂无已结束机会。';
   AnalysisVerdict.show(verdict,publicResult.label,'公开发布后的四指数日线中，低9提前买比等买1的每次机会平均收益'+publicResult.gap+'（截至'+ref.through+'）。'+archiveText);
  }else if(!closed||(!s.allCombined.trades&&!s.allStandard.trades)){
   AnalysisVerdict.show(verdict,'待验证','当前筛选尚无已平仓交易可比较。');
  }else{
   AnalysisVerdict.show(verdict,change.label,'在当前筛选的'+closed+'次已结束底钝化中，低9提前买比等买1的每次机会平均收益'+change.gap+'，空仓记零。');
  }
  el('early-summary').textContent=s.paired+' 笔配对交易';
  el('early-paired').innerHTML=pairRow('等DIF上拐买1','standard',s.standard)+pairRow('低9提前买','combined',s.combined)+
   '<tr class="paired-change" data-pair="difference"><th scope="row">提前买的差值</th><td>'+signed(s.winDelta)+'</td><td>'+signed(s.meanDelta)+'</td></tr>';
  el('early-flips').textContent=s.paired?'差值单位为百分点。提前买后，'+s.gained+' 笔由持平或亏损转为盈利，'+s.lost+' 笔由盈利转为持平或亏损。':'当前条件下没有两种入场均已平仓的买1。';
  el('early-resolved').textContent=(s.count-s.pending)+' 次已结束 · '+s.pending+' 次未决';
  el('early-context').textContent=o.cohort==='all'?'从全部底钝化出发。低9先出现就提前买，其余机会沿用买1规则。':'只看钝化内先出现低9的机会，包括后来未形成买1的交易。';
  el('early-strategies').innerHTML=[['standard',s.allStandard],['combined',s.allCombined]].map(([k,v])=>
   '<tr data-strategy="'+k+'"><th scope="row">'+planNames[k]+'</th><td>'+v.wins+' / '+v.trades+'</td><td>'+rate(v.winRate)+'</td><td>'+move(v.mean)+'</td><td>'+move(v.perOpportunity)+'</td></tr>').join('');
  const x=s.extra;
  el('early-extra').textContent=x.trades?'提前买后未形成买1的 '+x.trades+' 笔已平仓交易中，'+x.wins+' 笔盈利、'+x.losses+' 笔亏损'+(x.flat?'、'+x.flat+' 笔持平':'')+'，平均每笔 '+move(x.mean)+'。':'当前条件下，提前买后未形成买1的已平仓交易为 0 笔。';
  const count=[o.scope!=='all',o.trend!=='all',o.higher!=='all',o.resonance!=='all',o.minBars>0].filter(Boolean).length;
  el('research-extra-count').textContent=count?' · '+count:'';
  el('early-periods').innerHTML=data.periods.map(p=>{
   const v=model.compare(all.filter(r=>r.period===p.id));
   return '<tr><th><button type="button" data-early-period="'+p.id+'">'+esc(p.label)+'</button></th><td>'+v.paired+'</td><td>'+rate(v.standard.winRate)+'</td><td>'+rate(v.combined.winRate)+'</td><td>'+signed(v.winDelta)+'</td><td>'+signed(v.meanDelta)+'</td></tr>';
  }).join('');
  page=0;renderRecords();renderExamples();
 }
 function renderRecords(){
  const pages=Math.max(1,Math.ceil(rows.length/10));
  page=Math.max(0,Math.min(page,pages-1));
  el('early-record-caption').textContent=rows.length+' 次底钝化，按日期倒序。';
  el('early-records').innerHTML=rows.slice(page*10,(page+1)*10).map(r=>{
   const p=r.plans;
   return '<tr><td>'+esc(data.indices[r.index])+'</td><td>'+point(signalPoint(r,r.watch))+'</td><td>'+point(signalPoint(r,r.nine))+'</td><td>'+status(r)+'</td><td>'+resultText(r,p.standard)+'</td><td>'+resultText(r,p.combined)+'</td><td>'+point(p.combined.exit)+'</td><td><button class="record-chart" type="button" data-early-case="'+esc(r.id)+'">看K线</button></td></tr>';
  }).join('')||'<tr><td class="empty" colspan="8">当前条件没有符合的机会</td></tr>';
  el('early-pagination').hidden=pages<2;el('early-prev').disabled=page===0;el('early-next').disabled=page+1>=pages;el('early-page').textContent=(page+1)+' / '+pages;
 }
 const categories=[
  ['paired','最近的配对买1',r=>r.paired],
  ['gained','提前买后转为盈利',r=>r.paired&&r.plans.standard.result<=0&&r.plans.combined.result>0],
  ['lost','提前买后失去盈利',r=>r.paired&&r.plans.standard.result>0&&r.plans.combined.result<=0],
  ['failed','提前后未形成买1',r=>r.failed&&r.plans.combined.exit],
  ['pending','最近的未决机会',r=>!r.complete],
  ['latest','最近一次底钝化',()=>true]
 ];
 function renderExamples(){
  const select=el('early-example-type'),last=select.value;
  const choices=categories.map(([key,title,test])=>({key,title,row:rows.find(test)}));
  select.innerHTML=choices.map(c=>'<option value="'+c.key+'"'+(c.row?'':' disabled')+'>'+c.title+'</option>').join('');
  const choice=choices.find(c=>c.key===last&&c.row)||choices.find(c=>c.row);
  select.disabled=!choice;if(choice)select.value=choice.key;
  showCase(choice?.row||null);
 }
 async function showCase(row){
  const serial=++version;current=row;
  const chart=el('early-chart'),download=el('early-download');
  chart.dataset.sample=row?.id||'';chart.dataset.ready='false';download.hidden=true;download.removeAttribute('href');el('early-zoom').disabled=!row;
  if(!row){el('early-case-title').textContent='当前筛选没有可复盘的样本。';chart.replaceChildren();el('early-case-plans').replaceChildren();chart.dataset.ready='true';return;}
  const label=[data.indices[row.index],periodName(row.period),row.time.replace('T',' '),status(row)].join(' · ');
  el('early-case-title').textContent=label;
  el('early-case-plans').innerHTML=Object.entries(row.plans).map(([k,p])=>{
   const name=k==='combined'&&row.nine!==null?'低9提前买':planNames[k];
   return '<tr data-case-plan="'+k+'"><th>'+name+'</th><td>'+point(p.signal)+'</td><td>'+point(p.entry)+'</td><td>'+point(p.exit)+'</td><td>'+resultText(row,p)+'</td></tr>';
  }).join('');
  chart.innerHTML=ResearchCharts.svg(data,row);
  try{
   const png=await ResearchCharts.png(chart.querySelector('svg'));
   if(version!==serial)return;
   const img=new Image();img.src=png;img.alt=label;img.width=1100;img.height=590;chart.replaceChildren(img);
   download.href=png;download.download='macd-low9-'+row.id.replace(/:/g,'-')+'.png';download.hidden=false;
  }catch(error){console.error('Research chart image unavailable',error);}
  if(version===serial)chart.dataset.ready='true';
 }
 const rules={...model.definition,filters:'条件在底钝化收盘时锁定；只看首次低9时，在低9收盘时锁定。MA60方向取底钝化前一根与五根前比较。',time:'分钟与周K线按归档标签展示，成交价取该根开盘价。'};
 const names={sample:'样本',entry:'入场',exit:'退出',cohort:'配对与整体',limits:'价格与资金',filters:'条件时点',time:'K线时间'};
 el('early-rules').innerHTML=Object.entries(rules).map(([k,v])=>'<div><dt>'+names[k]+'</dt><dd>'+esc(v)+'</dd></div>').join('');
 for(const id of ['index','scope','research-period','research-cohort','research-trend','research-higher','research-resonance','study-warmup'])el(id).addEventListener('change',render);
 el('early-example-type').addEventListener('change',renderExamples);
 el('early-periods').addEventListener('click',e=>{const b=e.target.closest('[data-early-period]');if(!b)return;el('research-period').value=b.dataset.earlyPeriod;el('research-period').dispatchEvent(new Event('change'));});
 el('early-records').addEventListener('click',e=>{
  const b=e.target.closest('[data-early-case]');if(!b)return;
  const select=el('early-example-type');if(!select.querySelector('[value="record"]'))select.add(new Option('逐条选中的样本','record'));
  select.value='record';showCase(rows.find(r=>r.id===b.dataset.earlyCase));el('early-case').scrollIntoView({block:'start'});
 });
 el('early-prev').addEventListener('click',()=>{page--;renderRecords();});el('early-next').addEventListener('click',()=>{page++;renderRecords();});
 el('early-zoom').addEventListener('click',()=>{if(current){el('research-dialog-chart').innerHTML=ResearchCharts.svg(data,current);el('research-dialog').showModal();}});
 el('research-dialog-close').addEventListener('click',()=>el('research-dialog').close());render();
}
