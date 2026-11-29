"use strict";
function mountEarlyStudy(data){
 const m=EarlyResearch,el=id=>document.getElementById(id),esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),move=v=>v===null?'—':(v>0?'+':'')+v.toFixed(2)+'%',pct=v=>v===null?'—':(v*100).toFixed(1)+'%',num=v=>v===null?'—':v.toFixed(1).replace(/\.0$/,'');
 if(data.earlySchema!==1)throw Error('Early-entry archive is not ready');
 const o=()=>({index:el('index').value==='all'?'all':Number(el('index').value),period:el('research-period').value,scope:el('scope').value,horizon:Number(el('research-horizon').value),cohort:el('research-cohort').value,trend:el('research-trend').value,higher:el('research-higher').value,resonance:el('research-resonance').value,minBars:Number(el('study-warmup').value)});
 const periodName=id=>data.periods.find(p=>p.id===id)?.label||id;
 const focusPlan=()=>el('research-cohort').value==='all'?'combined':'nine';
 const shownPlans=()=>focusPlan()==='combined'?['standard','combined','nine','watch']:['standard','nine','watch'];
 const change=v=>v===null?'—':(v>0?'+':'')+v.toFixed(2);
 const planName=kind=>{
  if(kind==='standard')return '等买1';
  if(kind==='nine')return focusPlan()==='combined'?'只等低9':'低9提前入场';
  return m.plans[kind];
 };
 const point=(p,open=false)=>p?esc(p[0].replace('T',' '))+'<span class="sub">'+(open?'开盘 ':'收盘 ')+p[1].toFixed(2)+'</span>':'—';
 const at=(row,i)=>i===null?null:[data.nineHistory[row.index][row.period][i][0],data.nineHistory[row.index][row.period][i][4],i];
 let rows=[],casePage=0,selectedId=null,current=null,version=0;
 const recordResult=p=>p.result===null?'待终点':p.entry?move(p.result):'空仓 0.00%';
 function metric(title,value,denominator,caption){
  return `<div class="entry-metric${denominator<20?' small':''}"><span>${title}</span><strong>${value}</strong>${caption?'<small>'+caption+'</small>':''}</div>`;
 }
 function render(){
  const options=o(),focus=focusPlan(),full=focus==='combined';
  rows=m.evaluate(data,options).sort((a,b)=>b.time.localeCompare(a.time)||a.index-b.index);
  const summaries=Object.fromEntries(shownPlans().map(kind=>[kind,m.summarize(rows,kind)]));
  const s=summaries[focus],early=summaries.nine,groups=m.entryBreakdown(rows);
  const all=m.observations(data,options);
  const formed=all.filter(r=>r.formed!==null).length;
  const failed=all.filter(r=>r.resolution&&r.resolution.type!=='buy').length;
  const hasNine=all.filter(r=>r.nine!==null).length;
  const activeFilters=[options.scope,options.trend,options.higher,options.resonance].filter(v=>v!=='all').length+Number(options.minBars>0);
  el('research-extra-count').textContent=activeFilters?'（'+activeFilters+'）':'';
  el('early-summary').textContent=s.evaluated+'例已到期 · '+s.pending+'例待评估';
  el('early-delta-label').textContent=full?'组合相对等买1的平均收益差':'低9相对等买1的平均收益差';
  el('early-delta').textContent=change(s.delta);
  el('early-focus-name').textContent=planName(focus);
  el('early-focus-return').textContent=move(s.mean);
  el('early-base-return').textContent=move(summaries.standard.mean);
  el('early-context').textContent=`信号次根开盘入场，统一计至${full?'底钝化':'首次低9'}后第${options.horizon}根收盘。空仓按0%计，指数收益未扣费用和滑点。`;
  el('early-flow').innerHTML=[['底钝化',all.length],['形成买1',formed],['失效或观察结束',failed],['仍在观察',all.length-formed-failed],['买1前出现低9',hasNine]]
   .map(([title,count])=>`<div><span>${title}</span><strong>${count}</strong></div>`).join('');
  el('early-metrics').innerHTML=
   metric('入场价格优势中位',move(s.priceEdge),s.paired,'低9与买1先后入场 '+s.paired+' 例')+
   metric('提前入场根数中位',s.lead===null?'—':num(s.lead)+' 根',s.paired,'')+
   metric('确认前不利波动中位',move(early.preMae),early.entered,full?'相对低9入场价':'提前入场 '+early.entered+' 例');
  el('early-reading').textContent=!s.evaluated?'当前条件暂无到期样本。':full
   ?`低9提前入场 ${early.entered} · 按买1入场 ${s.entered-early.entered} · 空仓 ${s.cash}`
   :`窗内形成买1 ${s.formed} · 失效或观察结束 ${s.failed} · 仍待形成 ${s.unresolved}`;
  el('early-strategies').innerHTML=shownPlans().map(kind=>{const v=summaries[kind];return `<tr data-strategy="${kind}" class="${kind===focus?'research-focus':''}"><th>${planName(kind)}${kind==='watch'&&!full?'<span class="sub">仅事后同批对照</span>':''}</th><td>${move(v.mean)}</td><td>${move(v.median)}</td><td>${pct(v.winRate)}<span class="sub">${v.wins}/${v.entered}</span></td><td>${v.cash} / ${v.pending}</td><td>${move(v.meanWin)} / ${move(v.meanLoss)}</td><td>${move(v.worst)}</td></tr>`;}).join('');
  el('early-exposure').textContent=`${planName(focus)}已退出 ${s.closed} 例，持有至终点 ${s.marked} 例。盈利率的分母为已入场且到期的机会。`;
  el('early-attribution').innerHTML=groups.filter(g=>g.count).map(g=>`<tr data-entry-group="${g.key}"><th>${g.label}</th><td>${g.count}</td><td>${change(g.mean)}</td><td>${change(g.contribution)}</td></tr>`).join('')||'<tr><td colspan="4" class="empty">暂无已到终点的样本</td></tr>';
  el('early-period-focus').textContent=full?'低9先入，否则等买1':'钝化＋低9';
  el('early-record-focus').textContent=full?'组合收益':'提前收益';
  el('early-periods').innerHTML=data.periods.map(p=>{const rs=m.evaluate(data,{...options,period:p.id}),s=m.summarize(rs,focus),a=m.summarize(rs,'standard'),b=m.summarize(rs,'watch');return `<tr class="${s.evaluated<20?'research-small':''}"><th><button type="button" data-early-period="${p.id}">${esc(p.label)}</button></th><td>${s.evaluated} / ${s.pending}</td><td>${move(a.mean)}</td><td>${move(s.mean)}</td><td>${move(b.mean)}</td><td>${change(s.delta)}</td><td>${s.formed} / ${s.failed}</td></tr>`;}).join('');
  selectedId=null;casePage=0;renderRecords();renderExamples();
 }
 function renderRecords(){
  const pages=Math.max(1,Math.ceil(rows.length/10));casePage=Math.max(0,Math.min(casePage,pages-1));
  el('early-record-caption').textContent=rows.length+' 个机会，按底钝化日期倒序。';
  el('early-records').innerHTML=rows.slice(casePage*10,(casePage+1)*10).map(r=>`<tr><td>${esc(data.indices[r.index])}</td><td>${point(at(r,r.watch))}</td><td>${r.nine!==null&&r.nine<=r.available?point(at(r,r.nine)):'窗内未触发'}</td><td>${r.formedInWindow!==null?'结构形成':r.resolutionInWindow?r.resolutionInWindow.type==='invalid'?'钝化失效':'观察结束':r.complete?'N窗内未形成':'尚在观察'}</td><td>${recordResult(r.plans.standard)}</td><td>${recordResult(r.plans[focusPlan()])}</td><td>${r.complete?change(m.difference(r,focusPlan())):'待终点'}</td><td><button class="record-chart" type="button" data-early-case="${r.id}">看K线</button></td></tr>`).join('')||'<tr><td class="empty" colspan="8">当前条件没有符合的机会</td></tr>';
  el('early-pagination').hidden=pages<2;el('early-prev').disabled=casePage===0;el('early-next').disabled=casePage+1>=pages;el('early-page').textContent=(casePage+1)+' / '+pages;
 }
 const categories=[['failed','最近钝化失效或结束',r=>r.resolutionInWindow&&r.resolutionInWindow.type!=='buy'&&r.plans.nine.entry],['better','最近提前买低且收益更高',r=>r.priceEdge>0&&r.delta>0],['expensive','最近提前反而买贵',r=>r.priceEdge!==null&&r.priceEdge<0],['risk','确认前浮亏最大',r=>r.plans.nine.entry],['latest','最近到期',r=>true]];
 function renderExamples(){
  const last=el('early-example-type').value,done=rows.filter(r=>r.complete);
  el('early-example-type').innerHTML=categories.map(([id,t,test])=>'<option value="'+id+'"'+(done.some(test)?'':' disabled')+'>'+t+'</option>').join('');
  const available=categories.filter(([, ,test])=>done.some(test));
  el('early-example-type').value=available.some(c=>c[0]===last)?last:available[0]?.[0]||'failed';
  if(selectedId){const r=rows.find(r=>r.id===selectedId);if(r){showCase(r);return;}}
  const category=categories.find(c=>c[0]===el('early-example-type').value),matches=done.filter(category?.[2]||(()=>true));
  if(category?.[0]==='risk')matches.sort((a,b)=>a.plans.nine.preMae-b.plans.nine.preMae||b.time.localeCompare(a.time));
  showCase(matches[0]||done[0]||rows[0]||null);
 }
 async function showCase(row){
  const serial=++version;current=row;el('early-chart').dataset.sample=row?.id||'';el('early-download').hidden=true;el('early-chart').dataset.ready='false';
  if(!row){el('early-case-title').textContent='当前筛选没有符合条件的样本。';el('early-chart').innerHTML='';el('early-case-plans').innerHTML='';el('early-zoom').disabled=true;el('early-chart').dataset.ready='true';return;}
  el('early-zoom').disabled=false;
  const names={up:'钝化前MA60上行',down:'钝化前MA60下行',flat:'均线走平',unknown:'趋势历史不足'};
  const watchDate=at(row,row.watch)[0].replace('T',' ');
  const status=row.confirmationMove===null?(row.complete?'窗内未形成买1':'尚未到期'):'买1当根涨跌 '+move(row.confirmationMove);
  const chartLabel=[data.indices[row.index],periodName(row.period),watchDate+' 底钝化'].join(' · ');
  el('early-case-title').textContent=names[row.trend]+' · '+status;
  el('early-case-plans').innerHTML=shownPlans().map(k=>{const p=row.plans[k];const source=k==='combined'&&p.signalKind?'<span class="sub">'+(p.signalKind==='nine'?'低9触发':'买1触发')+'</span>':'';return `<tr data-case-plan="${k}"><th>${planName(k)}${source}</th><td>${point(p.signal)}</td><td>${point(p.entry,true)}</td><td>${point(p.exit,p.closed)}<span class="sub">${esc(p.reason)}</span></td><td>${recordResult(p)}</td></tr>`;}).join('');
  const svg=ResearchCharts.svg(data,row);el('early-chart').innerHTML=svg;
  try{const png=await ResearchCharts.png(el('early-chart').querySelector('svg'));if(version!==serial)return;const image=new Image();image.src=png;image.alt=chartLabel+'。'+el('early-case-title').textContent;image.width=1100;image.height=590;el('early-chart').replaceChildren(image);el('early-download').href=png;el('early-download').download='macd-low9-'+row.id.replace(/:/g,'-')+'-N'+o().horizon+'.png';el('early-download').hidden=false;}catch(e){console.error('Research chart image unavailable',e);}if(serial===version)el('early-chart').dataset.ready='true';
 }
 el('early-rules').innerHTML=[
  ['样本','从第60根K线起识别底钝化。提前低9须在有效钝化内、首次买1之前出现。条件在所选起点收盘时锁定。'],
  ['入场','买1取底钝化后DIF首次上拐。组合取先出现的低9或买1，每段只入场一次。信号收盘确认，下一根开盘执行。分钟K线标注收盘时刻，周线标注该周K线日期。'],
  ['退出','买1前钝化失效或观察结束，在下一根开盘退出。买1后跟随该结构的止损或顶部卖点。窗口结束时仍持有，取终点收盘价。'],
  ['价差与波动','价格优势取买1开盘价除以提前开盘价再减1。确认前不利波动取提前入场后的最大跌幅，观察至买1确认、退出或窗口终点，以最早到达者为准。'],
  ['比较范围','从首次低9起算时，钝化即入仅作事后对照。各机会等权，同日指数和重叠窗口可能相关。未模拟ETF成交或组合资金约束。']
 ].map(([term,detail])=>`<div><dt>${term}</dt><dd>${detail}</dd></div>`).join('');
 for(const id of ['index','scope','research-period','research-horizon','research-cohort','research-trend','research-higher','research-resonance','study-warmup'])el(id).addEventListener('change',render);
 el('early-example-type').addEventListener('change',()=>{selectedId=null;renderExamples();});
 el('early-periods').addEventListener('click',e=>{const b=e.target.closest('[data-early-period]');if(!b)return;el('research-period').value=b.dataset.earlyPeriod;el('research-period').dispatchEvent(new Event('change'));});
 el('early-records').addEventListener('click',e=>{const b=e.target.closest('[data-early-case]');if(!b)return;selectedId=b.dataset.earlyCase;if(!el('early-example-type').querySelector('option[value=record]'))el('early-example-type').insertAdjacentHTML('beforeend','<option value="record">逐条选中的样本</option>');el('early-example-type').value='record';showCase(rows.find(r=>r.id===selectedId));el('early-case').scrollIntoView({block:'start'});});
 el('early-prev').addEventListener('click',()=>{casePage--;renderRecords();});el('early-next').addEventListener('click',()=>{casePage++;renderRecords();});
 el('early-zoom').addEventListener('click',()=>{if(!current)return;el('research-dialog-chart').innerHTML=ResearchCharts.svg(data,current);el('research-dialog').showModal();});el('research-dialog-close').addEventListener('click',()=>el('research-dialog').close());
 render();
}
