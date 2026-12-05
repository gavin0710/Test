"use strict";
function mountForwardStudy(data){
 const m=ForwardStudy,el=id=>document.getElementById(id);
 if(data.protocol!==m.protocol||data.start!==m.start||!data.reference?.scopes?.all||data.days?.length!==4)throw Error('Invalid forward archive');
 const fmt=(n,places=2)=>n===null?'—':(n>0?'+':'')+n.toFixed(places),move=n=>n===null?'—':fmt(n)+'%';
 const rate=n=>n===null?'—':(n*100).toFixed(1)+'%';
 const labels={base:'等DIF上拐买1',any:'有低9就提前买',gate:'低9且绿柱缩短'};
 const reason={stop:'结构止损',topSell:'顶部卖点',invalid:'钝化失效',expired:'钝化观察结束'};
 const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const picker=el('forward-index');
 data.indices.forEach((name,i)=>picker.add(new Option(name,String(i))));
 const selected=new URLSearchParams(location.search).get('index');
 if([...picker.options].some(o=>o.value===selected))picker.value=selected;
 let rows=[],page=0;
 function table(id,s){
  el(id).innerHTML=m.plans.map(k=>{
   const v=s.plans[k],diff=AnalysisVerdict.compare(s.plans.base.opportunity,v.opportunity,3);
   const comparable=s.closed>0&&(v.trades>0||s.plans.base.trades>0);
   const verdict=k==='base'?'现行策略':comparable?diff.label+(diff.label==='持平'?'':' · '+diff.gap):'待验证';
   return '<tr data-plan="'+k+'"><th scope="row">'+labels[k]+'</th><td>'+v.wins+' / '+v.trades+'</td><td>'+rate(v.rate)+'</td><td>'+move(v.mean)+'</td><td>'+(v.opportunity===null?'—':fmt(v.opportunity,3)+'%')+'</td><td>'+verdict+'</td></tr>';
  }).join('');
 }
 function history(){
  const mode=el('forward-history-scope').value,h=data.reference.scopes[picker.value][mode],s=h.summary;
  table('forward-history-results',s);
  const change=AnalysisVerdict.compare(s.plans.base.opportunity,s.plans.gate.opportunity,3);
  const historical=mode==='published'?'公开发布后的日线':'含发布前行情的完整归档';
  AnalysisVerdict.show(el('forward-history-verdict'),change.label,'在'+historical+'中，低9且绿柱缩短时提前买，每次机会平均收益比等买1'+change.gap+'。');
  el('forward-origin').textContent=(mode==='published'?'从各指数公开发布行情重新计算全部信号。':'使用完整归档，包含指数发布前的历史行情。')+s.closed+' 次已结束机会，'+h.touches.length+' 次筛选触发。';
  el('forward-impact').textContent=h.largest?h.better+' 次提前买改善收益，'+h.worse+' 次降低收益。剔除贡献最大的 '+h.largest.date+' 当天触发的机会后，差值为 '+fmt(h.withoutLargest,3)+' 个百分点。':'当前指数没有已结束的筛选触发。';
  el('forward-attribution').innerHTML=[...h.touches].sort((a,b)=>b.delta-a.delta).map(r=>'<tr><th>'+esc(data.indices[r.index])+'</th><td>'+esc(r.nine)+'</td><td>'+(r.base===null?'空仓':move(r.base))+'</td><td>'+move(r.gate)+'</td><td>'+fmt(r.delta)+'</td></tr>').join('')||'<tr><td colspan="5" class="empty">尚无已结束样本</td></tr>';
 }
 function records(){
  const pages=Math.max(1,Math.ceil(rows.length/12));page=Math.min(Math.max(page,0),pages-1);
  const value=(r,k)=>r.status==='late'?'—':r.r[k]!==null?move(r.r[k]):r.status==='closed'?'空仓':'—';
  el('forward-records').innerHTML=rows.slice(12*page,12*(page+1)).map(r=>{
   const state=r.status==='late'?'迟录':r.status==='closed'?(reason[r.reason]||'已结束'):r.terminal?'待退出开盘':r.buy?'买1已确认':r.nine&&r.gate?'低9提前信号':'待确认';
   return '<tr><th>'+esc(data.indices[r.index])+'<span class="sub">'+esc(r.watch)+'</span></th><td>'+(r.nine?esc(r.nine)+'<span class="sub">'+(r.gate?'缩短':'未满足')+' · '+r.hist.map(n=>n.toFixed(3)).join(' → ')+'</span>':'—')+'</td><td>'+esc(r.buy||'—')+'</td><td>'+(r.exit?esc(r.exit.date)+'<span class="sub">'+r.exit.open.toFixed(2)+'</span>':'—')+'</td><td>'+value(r,'base')+'</td><td>'+value(r,'gate')+'</td><td>'+state+'</td></tr>';
  }).join('')||'<tr><td colspan="7" class="empty">尚无登记后的新底钝化</td></tr>';
  el('forward-pager').hidden=pages<2;el('forward-page').textContent=(page+1)+' / '+pages;el('forward-prev').disabled=page===0;el('forward-next').disabled=page+1>=pages;
 }
 function render(){
  const index=picker.value==='all'?'all':Number(picker.value);
  rows=m.opportunities(data,index);const s=m.report(rows);
  el('forward-counts').innerHTML=[['新底钝化',s.total],['绿柱缩短触发',s.triggers],['已结束机会',s.closed],['未决',s.pending],['迟录',s.late]].map(([l,n])=>'<div><span>'+l+'</span><strong>'+n+'</strong></div>').join('');
  const dates=index==='all'?data.coverage:[data.coverage[index]],distinct=[...new Set(dates)].sort();
  el('asof').textContent='日线至 '+(distinct.length===1?distinct[0]:distinct[0]+' 至 '+distinct.at(-1))+'（北京）';
  const change=AnalysisVerdict.compare(s.plans.base.opportunity,s.plans.gate.opportunity,3);
  const acted=rows.filter(r=>r.status==='closed'&&r.gate&&r.entry.gate).length;
  if(!s.closed)AnalysisVerdict.show(el('forward-state'),'待验证','尚无已结束的前瞻机会，暂时无法判断提前买能否多赚。');
  else if(!acted)AnalysisVerdict.show(el('forward-state'),'待验证',s.closed+'次已结束机会均未触发绿柱筛选提前买，两套规则在这些机会上收益相同。');
  else AnalysisVerdict.show(el('forward-state'),change.label,'在已结束的'+s.closed+'次前瞻机会中，低9且绿柱缩短时提前买，每次机会平均收益比等买1'+change.gap+'。');
  table('forward-results',s);
  const p=s.paired;
  el('forward-pairs').textContent=p.n?'同一退出价配对 '+p.n+' 笔。等买1胜率 '+rate(p.base.rate)+'、平均每笔 '+move(p.base.mean)+'；筛选提前买胜率 '+rate(p.gate.rate)+'、平均每笔 '+move(p.gate.mean)+'。':'同一买1、同一退出价的已平仓配对为 0 笔。';
  page=0;records();history();mountExecutionLog(el('execution-log'),data,rows);
  const query=index==='all'?'':'?index='+index;window.history.replaceState(null,'',location.pathname+query+location.hash);
  for(const a of document.querySelectorAll('#analysis-nav a'))a.search=query;
 }
 const openHistory=()=>{if(location.hash==='#forward-history')el('forward-history').open=true;};
 openHistory();window.addEventListener('hashchange',openHistory);
 picker.addEventListener('change',render);el('forward-history-scope').addEventListener('change',history);
 el('forward-prev').addEventListener('click',()=>{page--;records();});el('forward-next').addEventListener('click',()=>{page++;records();});render();
}
