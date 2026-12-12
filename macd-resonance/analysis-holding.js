"use strict";
const HoldingView=(()=>{
  const number=(n,d=2)=>n.toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d});
  const signed=(n,d=2)=>(n>0?'+':'')+number(n,d);
  const pct=n=>signed(n)+'%';
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const strip=items=>items.map(([s,n])=>'<div><span>'+esc(s)+'</span><strong>'+esc(n)+'</strong></div>').join('');
  const cell=(v,head=false)=>head?'<th scope="row">'+v+'</th>':'<td>'+v+'</td>';
  const row=cells=>'<tr>'+cells.map((v,i)=>cell(v,i===0)).join('')+'</tr>';

  function chart(bars,signal,fill,buy,width) {
    const W=Math.max(248,Math.round(width)),H=248,L=W<360?43:52,R=6,P=32,B=145,M=171,E=217;
    const usable=W-L-R,dx=usable/bars.length,x=i=>L+(i+.5)*dx,body=Math.min(10,dx*.67);
    const scale=(lo,hi,top,base)=>{
      const pad=(hi-lo||1)*.09;
      return value=>top+(hi+pad-value)*(base-top)/(hi-lo+2*pad);
    };
    const low=Math.min(...bars.map(b=>b[3])), high=Math.max(...bars.map(b=>b[2]));
    const m=bars.flatMap(b=>b.slice(5)),ym=scale(Math.min(0,...m),Math.max(0,...m),M,E),y=scale(low,high,P,B);
    const si=bars.findIndex(b=>b[0]===signal),fi=bars.findIndex(b=>b[0]===fill[0]);
    const action=buy?'买入':'卖出',accent=buy?'#12676a':'#8b4c32',f=v=>Number(v).toFixed(2);
    const point=(i,field,fn)=>f(x(i))+','+f(fn(bars[i][field]));
    const trace=(field,color)=>'<path d="'+bars.map((_,i)=>(i?'L':'M')+point(i,field,ym)).join('')+'" fill="none" stroke="'+color+'" stroke-width="1.65"/>';
    const label=(X,Y,msg,anchor='start',color='#536965')=>'<text x="'+f(X)+'" y="'+f(Y)+'" text-anchor="'+anchor+'" fill="'+color+'">'+esc(msg)+'</text>';
    let s='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+action+'日线K线与MACD，'+signal+'收盘确认，'+fill[0]+'开盘'+action+'"><g font-family="system-ui,sans-serif" font-size="10">';
    for(const frac of [0,.5,1]){
      const v=low+(high-low)*frac;
      s+='<path d="M'+L+' '+f(y(v))+'H'+(W-R)+'" stroke="#e0e9e5"/>'+label(L-4,y(v)+3,number(v,v>100?0:1),'end');
    }
    s+='<path d="M'+L+' '+f(ym(0))+'H'+(W-R)+'" stroke="#c1cbc7"/>';
    bars.forEach((b,i)=>{
      const X=x(i),color=b[4]>=b[1]?'#b7524d':'#247b67';
      s+='<path d="M'+f(X)+' '+f(y(b[2]))+'V'+f(y(b[3]))+'" stroke="'+color+'"/>';
      s+='<rect x="'+f(X-body/2)+'" y="'+f(Math.min(y(b[1]),y(b[4])))+'" width="'+f(body)+'" height="'+f(Math.max(1,Math.abs(y(b[4])-y(b[1]))))+'" fill="'+color+'"/>';
      s+='<rect x="'+f(X-body/2)+'" y="'+f(Math.min(ym(b[7]),ym(0)))+'" width="'+f(body)+'" height="'+f(Math.max(.5,Math.abs(ym(b[7])-ym(0))))+'" fill="'+(b[7]>=0?'#d3978d':'#8db8a7')+'"/>';
    });
    s+=trace(5,'#136b74')+trace(6,'#a56c13')+label(L,161,'DIF','start','#136b74')+label(L+25,161,'DEA','start','#a56c13')+label(L+55,161,'MACD柱');
    s+=label(L-4,ym(0)+3,'0','end');
    const scaleLabel=Math.max(...m.map(Math.abs));
    if(scaleLabel>0){const v=Math.max(...m)>=scaleLabel?scaleLabel:-scaleLabel;s+=label(L-4,ym(v)+3,number(v,Math.abs(v)<10?1:0),'end');}
    const X=x(si),F=x(fi),sy=y(bars[si][4]),fy=y(fill[1]);
    const swing=Math.min(43,usable/6),left=X-swing,right=Math.min(W-R-19,F+swing);
    s+='<path d="M'+f(left)+' 18 L'+f(X)+' 30 V'+f(sy)+'" fill="none" stroke="#53616b" stroke-dasharray="3 2"/>'+label(left,15,'信号收盘','middle','#374955');
    s+='<path d="M'+f(right)+' 18 L'+f(F)+' 30 V'+f(fy)+'" fill="none" stroke="'+accent+'"/>'+label(right,15,action+'开盘','middle',accent);
    s+='<circle cx="'+f(X)+'" cy="'+f(sy)+'" r="3.2" fill="white" stroke="#374955" stroke-width="1.8"/>';
    s+='<path d="M'+f(F)+' '+f(fy-4.4)+'l4.4 4.4 -4.4 4.4 -4.4 -4.4Z" fill="'+accent+'" stroke="white" stroke-width=".85"/>';
    s+=label(L,239,bars[0][0])+label(W-R,239,bars.at(-1)[0],'end')+'</g></svg>';
    return s;
  }
  function mount(data) {
    if(data.version!==1||data.cases.length!==26)throw Error('Invalid frozen trade archive');
    const el=id=>document.getElementById(id),list=data.cases,scope=data.summary,select=el('holding-case');
    el('asof').textContent='四指数日线 · 截至 '+data.asOf.slice(0,10);
    el('case-scope').textContent=scope.closed+'笔已平仓买1中，'+list.length+'笔到顶部卖点仍亏损，另有'+scope.stops+'笔结构止损。';
    list.forEach((c,i)=>select.add(new Option((i+1)+' / '+list.length+'　'+data.indices[c.index]+'　'+c.entry[0]+'　'+pct(c.net),c.id)));
    const requested=new URLSearchParams(location.search).get('case');
    if(list.some(c=>c.id===requested))select.value=requested;
    function draw() {
      const c=list[select.selectedIndex];
      for(const side of ['buy','sell']) {
        const buying=side==='buy',bars=data.windows[c[side]],signal=buying?c.signal:c.sellSignal,fill=buying?c.entry:c.exit;
        const holder=el(side+'-plot');
        holder.innerHTML=chart(bars,signal,fill,buying,holder.clientWidth||400);
      }
    }
    function detail() {
      const i=select.selectedIndex,c=list[i];
      el('holding-prev').disabled=i===0;el('holding-next').disabled=i===list.length-1;
      el('case-stats').innerHTML=strip([['平仓收益',pct(c.net)],['持有交易日',c.days+'天'],['最大浮盈',pct(c.mfe)],['最大浮亏',pct(c.mae)]]);
      for(const side of ['buy','sell']) {
        const buying=side==='buy',name=buying?'买入':'卖出',signal=buying?c.signal:c.sellSignal,fill=buying?c.entry:c.exit;
        const close=data.windows[c[side]].find(b=>b[0]===signal)[4];
        el(side+'-caption').innerHTML='<h3>'+name+'图</h3><div><span>'+(buying?'买1确认':'顶部卖点')+'　'+signal+' 收盘 '+number(close)+'</span><strong>'+name+'　'+fill[0]+' 开盘 '+number(fill[1])+'</strong></div>';
      }
      caseExits(c);
      for(const button of el('case-list').querySelectorAll('button')) {
        if(button.dataset.case===c.id)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');
      }
      draw();
      const params=new URLSearchParams(location.search);params.set('case',c.id);
      history.replaceState(null,'',location.pathname+'?'+params+location.hash);
    }
    el('case-list').innerHTML=list.map(c=>row(['<button type="button" data-case="'+c.id+'">'+esc(data.indices[c.index])+'　'+c.entry[0]+'</button>',c.exit[0],c.days,pct(c.net)])).join('');
    el('case-list').addEventListener('click',e=>{
      const b=e.target.closest('button[data-case]');if(!b)return;
      select.value=b.dataset.case;detail();el('case-directory').open=false;select.focus();el('case-title').scrollIntoView({block:'start'});
    });
    select.addEventListener('change',detail);
    for(const [id,delta] of [['holding-prev',-1],['holding-next',1]])el(id).addEventListener('click',()=>{select.selectedIndex+=delta;detail();});
    const observer=new ResizeObserver(draw);observer.observe(el('buy-plot'));observer.observe(el('sell-plot'));
    const {trades,reports,after,settings}=data.risk;
    const names={base:'现行策略',dif:'原 DIF 止损',price:'价格止损',time:'时间止损',trail:'移动止盈'};
    const keys=Object.keys(names),variants=keys.slice(1),ref=reports.base,dif=reports.dif;
    const definitions={
      dif:'日线 DIF 首次跌破买1结构原参考低点。',
      price:'收盘跌破本轮绿柱首日至买1确认日（含）的最低价。',
      time:'只在保护结束后的第'+settings.sessions+'个交易日检查一次，收盘低于买入开盘价就退出。',
      trail:'自买入起，最高收盘浮盈达到'+settings.armPct+'%后，收盘回吐峰值浮盈的'+settings.givebackPct+'%或更多时退出。'
    };
    const byId=new Map(trades.map(t=>[t.id,t]));
    const gap=(value,base)=>signed(value-base)+' 个百分点';
    const fill=(id,items)=>{el(id).innerHTML=items.map(row).join('');};
    el('risk-definitions').innerHTML=variants.map(k=>'<div><dt>'+names[k]+'</dt><dd>'+definitions[k]+'</dd></div>').join('');
    function caseExits(c) {
      const t=byId.get(c.id),link=el('reentry-from-case');
      link.hidden=!t.tests.dif;
      link.href='./analysis-reentry.html?case='+encodeURIComponent(c.id)+'#walk';
      el('case-context').textContent=data.indices[c.index]+' · 底钝化 '+c.watch+' · '+(c.nine?'低9 '+c.nine:'确认前无低9')+'。'+
        t.release+' 连续三根红柱，原保护结束。'+(c.alt?c.alt.date+' DIF跌破参考低点，若次日开盘卖出，收益为'+pct(c.alt.result)+'。':'至原卖点，DIF未再跌破参考低点。');
      fill('case-exits',keys.map(k=>{
        const v=t.tests[k];
        return v?[names[k],v.date,v.next,number(v.price),pct(v.result),gap(v.result,c.net)]:
          [names[k],k==='base'?c.sellSignal:'未提前触发',c.exit[0],number(c.exit[1]),pct(c.net),'—'];
      }));
    }
    function compareExits() {
      const view=el('risk-view').value,paired=view==='pairs';
      const value=k=>paired?reports[k].mean:reports[k][view].ret;
      const base=value('base'),table=el('risk-results');
      const headings=paired?['平均每笔','盈利／平仓','最差单笔','提前退出']:['累计收益','最大回撤','平均仓位','买入笔数'];
      table.tHead.innerHTML='<tr>'+['规则','收益结论','相对现行',...headings].map(s=>'<th scope="col">'+s+'</th>').join('')+'</tr>';
      table.tBodies[0].innerHTML=keys.map(k=>{
        const v=reports[k],a=v[view],r=AnalysisVerdict.compare(base,value(k));
        const label=k==='base'?'基准':r.label;
        const stats=paired?[v.wins+' / '+v.n,pct(v.worst),v.changed]:[pct(a.maxDD),number(a.exposure,1)+'%',a.trades];
        return row([names[k],'<strong data-result="'+label+'">'+label+'</strong>',k==='base'?'—':gap(value(k),base),pct(value(k)),...stats]);
      }).join('');
      const winners=variants.filter(k=>value(k)>base+1e-10);
      const lead=winners.length?winners.map(k=>names[k]).join('、')+'更好':'四种方案收益都更差';
      const note=paired?'移动止盈把盈利笔数从'+ref.wins+'笔提高到'+reports.trail.wins+'笔，但平均每笔收益'+AnalysisVerdict.compare(base,value('trail')).gap+'。':
        view==='common'?'时间止损的收益最接近现行策略。移动止盈的结论随账户起点改变。':
        '移动止盈的优势主要来自创业板指。改从四指数共同历史起算，收益低于现行策略。';
      AnalysisVerdict.show(el('risk-verdict'),lead,note);
      el('risk-scope').textContent=paired?'相同的122笔已平仓买1，逐笔等权。另有3笔未平仓。不同持仓可能重叠。':
        ref[view].start+' 至 '+ref[view].end+'。四指数各占初始资金25%，每次用足该指数可用资金。持有时跳过同指数新买点，退出后可再买入。期末持仓按收盘估值。';
      el('risk-scope').textContent+=' 指数模拟，未扣费用及滑点。';
    }
    el('risk-view').addEventListener('change',compareExits);compareExits();
    fill('risk-effects',variants.map(k=>{
      const v=reports[k];return [names[k],v.saved,v.deepened,v.cut,v.flipped,gap(v.mean,ref.mean)];
    }));
    const rule=el('risk-rule');
    for(const k of variants)rule.add(new Option(names[k]+' · '+reports[k].changed+'笔',k));
    function decisions() {
      const k=rule.value;
      fill('risk-trades',trades.filter(t=>t.exit&&t.tests[k]).sort((a,b)=>a.tests[k].date.localeCompare(b.tests[k].date)).map(t=>{
        const v=t.tests[k];
        return [esc(data.indices[t.index])+'　'+t.entry,t.release,v.date,v.next,pct(t.result),pct(v.result)];
      }));
      el('risk-trades').closest('.table-scroll').scrollTop=0;
    }
    rule.addEventListener('change',decisions);decisions();
    const g=data.groups.all,stopNames=['原结构退出','持续保留原 DIF 止损','加周线确认'];
    fill('stop-results',['original','daily','weekly'].map((k,i)=>{
      const s=g.stops[k];return [stopNames[i],s.changed,s.wins+' / '+s.n,pct(s.mean),pct(s.worst)];
    }));
    const verdict=AnalysisVerdict.compare(ref.mean,dif.mean);
    AnalysisVerdict.show(el('stop-verdict'),verdict.label,'同一批'+ref.n+'笔交易，平均每笔从'+pct(ref.mean)+'降至'+pct(dif.mean)+'，'+verdict.gap+'。其中'+number(100*dif.winnerImpact/(dif.mean-ref.mean),1)+'%的差额来自原盈利交易。');
    const lossGroup=trades.filter(t=>t.type==='topSell'&&t.result<0);
    const winGroup=trades.filter(t=>t.result>0);
    const mean=(a,changed)=>pct(a.reduce((sum,t)=>sum+(changed&&t.tests.dif?t.tests.dif.result:t.result),0)/a.length);
    const group=(title,set,explain)=>'<div><span>'+title+' · 平均每笔</span><b>'+mean(set,false)+' → '+mean(set,true)+'</b><span>'+explain+'</span></div>';
    el('dif-groups').innerHTML=group(lossGroup.length+'笔顶部退出亏损',lossGroup,
      dif.saved+'笔少亏，'+dif.deepened+'笔多亏，'+(lossGroup.length-dif.deepened-dif.saved)+'笔不变。')+
      group(winGroup.length+'笔原本盈利',winGroup,dif.cut+'笔收益减少，其中'+dif.flipped+'笔转亏。另有'+scope.stops+'笔结构止损不受影响。');
    el('stop-impact').textContent='在'+dif.changed+'笔破位交易中，'+after.better+'笔按原规则等到卖点的收益更高。等待时间中位数为'+after.medianDays+'个交易日。从破位次日开盘算到原退出，期间最大跌幅的中位数为'+number(-after.medianAdverse)+'%，最深达'+number(-after.worstAdverse)+'%。';
    el('dif-duplicates').textContent='同一指数同一天的破位合并后共'+after.events+'次，其中'+after.betterEvents+'次继续持有的结果更好。持仓有重叠，不能当作独立的抄底信号。';
    el('weekly-explain').textContent='未能改善。破位当晚只检查一次，最近已收盘周线的 DIF 低于上周才退出。'+g.stops.weekly.changed+'笔全部符合，结果与单用日线相同。';
    const paths=new Map(after.paths.map(p=>[p.id,p]));
    fill('stop-list',data.decisions.map(t=>{
      const trade=trades.find(z=>z.index===t.index&&z.entry===t.entry),p=paths.get(trade.id);
      return [esc(data.indices[t.index])+'　'+t.entry,t.date,t.week+' '+(t.down?'↓':'↑'),t.next,pct(t.original),pct(t.result),p.days,pct(p.adverse)];
    }));
    function capital() {
      const b=data.budgets[el('budget-period').value], names={full:'首次买1全仓',split:'首笔半仓＋第二个买1补足',half:'首次买1半仓，余款持现'};
      el('budget-scope').textContent=b.full.start+' 至 '+b.full.end+'。四指数各占初始资金25%，期末按收盘计入未平仓持仓。';
      el('budget-results').innerHTML=Object.keys(names).map(k=>row([names[k],pct(b[k].ret),pct(b[k].maxDD),number(b[k].exposure,1)+'%',b[k].trades+' / '+b[k].adds])).join('');
      const change=AnalysisVerdict.compare(b.full.ret,b.split.ret),dd=b.split.maxDD-b.full.maxDD;
      const risk=dd===0?'最大回撤持平':'最大回撤'+(dd>0?'收窄':'扩大')+number(Math.abs(dd))+'个百分点';
      AnalysisVerdict.show(el('budget-verdict'),change.label,'与首次买1用足该指数额度相比，分两次建仓的账户累计收益'+change.gap+'，'+risk+'。');
    }
    el('budget-period').addEventListener('change',capital);capital();
    const a=g.alert;
    AnalysisVerdict.show(el('alert-verdict'),'持平','低9只作提醒时，买卖时点和仓位都相同，规则收益差为0。能否少漏买，留待前瞻执行记录验证。');
    el('alert-results').innerHTML=strip([['买1预警覆盖',a.alertedBuys+' / '+a.buys],['低9后确认',a.alertedBuys+' / '+a.alerts],['提前交易日中位',a.median+'天']]);
    el('alert-impact').textContent=a.watches+'次底钝化中出现'+a.alerts+'次有效预警，'+a.failures+'次最终失效或观察结束。提前量为'+a.min+'至'+a.max+'个交易日。其余'+(a.buys-a.alertedBuys)+'个买1没有提前预警。';
    el('alert-pnl').textContent='仍按买1入场并持有至原退出，有预警组盈利 '+a.alertedWins+' / '+a.alertedClosed+'，无预警组盈利 '+a.unalertedWins+' / '+a.unalertedClosed+'。两组来自不同交易，不能据此推算提前买的收益差。';
    el('alert-indices').innerHTML=data.indices.map((name,i)=>{const z=data.groups[i].alert;return row([esc(name),z.alertedBuys+' / '+z.buys,z.alertedBuys+' / '+z.alerts,z.median===null?'—':z.median+'天']);}).join('');
    detail();
    if(['#risk','#weekly','#capital','#alert'].includes(location.hash))requestAnimationFrame(()=>el(location.hash.slice(1)).scrollIntoView());
  }
  return {mount,chart};
})();
const mountHoldingStudy=HoldingView.mount;
