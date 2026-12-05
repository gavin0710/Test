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
      el('case-context').textContent=data.indices[c.index]+' · 底钝化 '+c.watch+' · '+(c.nine?'确认前低9 '+c.nine:'确认前无低9')+'。'+(c.alt?'日线额外退出触发于'+c.alt.date+'，按下一交易日开盘测算收益为'+pct(c.alt.result)+'。':'原持仓期间未触发本次测试的额外退出。');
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
    const g=data.groups.all, keys=['original','daily','weekly'],stopNames=['原结构退出','日线额外退出','日线触发＋周线DIF向下'];
    el('stop-results').innerHTML=keys.map((k,i)=>{const s=g.stops[k];return row([stopNames[i],s.changed,s.wins+' / '+s.n,pct(s.mean),pct(s.worst)]);}).join('');
    const w=g.stops.weekly;
    const stopVerdict=AnalysisVerdict.compare(g.stops.original.mean,w.mean);
    AnalysisVerdict.show(el('stop-verdict'),stopVerdict.label,'周线确认后提前退出，平均每笔收益比原退出'+stopVerdict.gap+'。');
    el('stop-impact').textContent='周线确认保留了'+w.changed+' / '+g.stops.daily.changed+'笔提前退出，其中'+w.improved+'笔改善、'+w.worse+'笔变差。';
    el('stop-list').innerHTML=data.decisions.map(t=>row([esc(data.indices[t.index])+'　'+t.entry,t.date,t.week+' '+(t.down?'↓':'↑'),t.next,pct(t.original),pct(t.result)])).join('');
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
    if(['#weekly','#capital','#alert'].includes(location.hash))requestAnimationFrame(()=>el(location.hash.slice(1)).scrollIntoView());
  }
  return {mount,chart};
})();
const mountHoldingStudy=HoldingView.mount;
