'use strict';
function mountSecondStudy(data) {
  const el=id=>document.getElementById(id);
  const num=n=>n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const pct=n=>(n>0?'+':'')+num(n)+'%';
  const delta=n=>Math.abs(n)<1e-9?'持平':(n>0?'高':'低')+num(Math.abs(n))+'个百分点';
  const row=a=>'<tr><th scope="row">'+a[0]+'</th>'+a.slice(1).map(v=>'<td>'+v+'</td>').join('')+'</tr>';
  const fill=(id,a)=>{el(id).innerHTML=a.map(row).join('');};
  const {reports:r,tags,examples,cohorts:c}=data.risk.second;
  const method=el('second-method'),initial=new URLSearchParams(location.search);
  const tagSets={only:tags,after:data.risk.second.after,repeat:data.risk.second.repeat};
  if(Object.hasOwn(tagSets,initial.get('method')))method.value=initial.get('method');
  const active=()=>r[method.value],linksFor=()=>tagSets[method.value];
  const titles={base:'现行策略',dif:'延长原 DIF 止损',only:'破位后首个新买1',after:'破位后任一新买1',repeat:'新买1 · 不限破位',cutBuy:'破位减半 → 新买1',cutWatch:'破位减半 → 新底钝化',
    reserveBuy:'首笔半仓 → 新买1',reserveWatch:'首笔半仓 → 新底钝化',
    cut:'破位减半后不加',half:'首次半仓后不加',split:'半仓再等任一买1'};
  const trades=Object.fromEntries(data.risk.trades.map(t=>[t.id,t]));
  const period=el('second-period'),cost=el('second-cost'),group=el('second-group'),pick=el('second-case');
  const label=t=>data.indices[t.index]+'　'+t.signal;
  const methods=['base','repeat','after','only','cutBuy','cutWatch','reserveBuy','reserveWatch','dif'];
  const cell=(title,value,msg)=>'<div><span>'+title+'</span><b>'+value+'</b><span>'+msg+'</span></div>';
  el('asof').textContent='四指数日线 · 截至 '+data.asOf.slice(0,10);
  function account(){
    const scope=period.value,net=cost.value==='net';
    const get=k=>r[k][scope],value=v=>net?v.net:v.ret,draw=v=>net?v.netDD:v.dd;
    const b=get('base'),s=get(method.value),lead=value(s)-value(b),cut=value(get('cutBuy'))-value(b);
    const d=value(get('after'))-value(get('repeat')),dd=draw(get('after'))-draw(get('repeat'));
    AnalysisVerdict.show(el('second-verdict'),titles[method.value]+(lead>0?'收益更好':'收益更差'),
      '比现行策略'+delta(lead)+'，共成交'+s.buys+'笔。破位减半再等新买1，收益'+delta(cut)+'。');
    const gap=(k,d)=>k==='base'?'基准':'<strong data-result="'+(d>0?'更好':'更差')+'">'+delta(d)+'</strong>';
    fill('second-results',methods.map(k=>{
      const a=get(k),old=r[k].earlier;
      return [titles[k],pct(value(a)),gap(k,value(a)-value(b)),pct(draw(a)),num(a.exposure)+'%',a.buys,a.adds,
        pct(value(old)),gap(k,value(old)-value(r.base.earlier))];
    }));
    el('second-earlier').textContent='只买新买1时，把不限破位改为破位后任一新买1，收益'+delta(d)+'，最大回撤'+(dd>=0?'收窄':'扩大')+num(Math.abs(dd))+'个百分点。早期单独计算，三种筛选收益均低于现行策略。';
    fill('second-controls',['cut','half','split'].map(k=>[titles[k],pct(value(get(k))),pct(draw(get(k))),get(k).adds]));
    el('second-range').textContent=b.start+' 至 '+b.end+'。四指数初始各占25%。早期从1991-07-15至2020-07-22，未发布的指数份额留作现金，与共同期不重叠。'+(net?'每次买、卖各扣0.10%，仅用于压力测试。':'指数点位模拟，不计成本。')+'期末现行策略还有'+b.open+'笔持仓，按收盘估值。';
    const worst=[...s.omit].sort((a,b)=>a.ret-b.ret)[0];
    const z=trades[worst.id],m=s.skipMarket[z.index],market=data.indices[z.index];
    const count=s.omit.filter(o=>o.ret<b.ret).length;
    el('second-scope').textContent=(scope==='common'?'共同期':'各指数发布起')+' · 未扣成本 · 下方逐笔图同步切换';
    el('second-impact').innerHTML=cell('跳过对账户贡献最大的一笔',pct(s.ret)+' → '+pct(worst.ret),
      market+' '+z.signal+' 信号，单笔'+pct(z.result)+'。跳过后比现行'+delta(worst.ret-b.ret)+'。')+
      cell('两边都将'+market+'额度留作现金',pct(m.base.ret)+' → '+pct(m.variant.ret),
      '左侧为现行策略，右侧为筛选后，收益'+delta(m.variant.ret-m.base.ret)+'。');
    el('second-sensitivity').textContent='逐笔跳过并重算，'+s.omit.length+'次中有'+count+'次落后现行。筛选时追踪全部原买1，包括账户没有买入的信号。若只认原账户实际持有的旧买1，成交'+s.heldOnly.buys+'笔，收益'+pct(s.heldOnly.ret)+'。本轮筛选尚待新样本验证。';
    fill('second-omit',s.omit.map(o=>[label(trades[o.id]),pct(trades[o.id].result),pct(o.ret),delta(o.ret-b.ret),pct(o.dd)]));
  }
  const requested=initial.get('case'),biggest=ids=>ids.reduce((a,b)=>trades[a].result>trades[b].result?a:b);
  if(['full','common'].includes(initial.get('period')))period.value=initial.get('period');
  if(initial.get('cost')==='net')cost.value='net';
  group.value=['common','full','all'].includes(initial.get('group'))?initial.get('group'):period.value;
  if(requested&&Object.hasOwn(linksFor(),requested)&&!active()[group.value]?.primary.includes(requested))group.value='all';
  function draw(){
    if(!pick.value)return;
    const t=trades[pick.value],e=examples[t.id];
    for(const side of ['buy','sell']){
      const buy=side==='buy',holder=el('second-'+side);
      holder.innerHTML=HoldingView.chart(data.windows[e[side]],buy?t.signal:e.sellSignal,buy?e.entry:e.exit,buy,holder.clientWidth);
    }
  }
  function detail(){
    const t=trades[pick.value],e=examples[t.id],links=linksFor()[t.id].map(id=>trades[id]);
    el('second-prev').disabled=pick.selectedIndex===0;el('second-next').disabled=pick.selectedIndex===pick.options.length-1;
    const paths=links.map(a=>a.signal+' 原买1'+(method.value==='repeat'?'':' → '+a.tests.dif.date+' 破位')).join(' ｜ ');
    el('second-path').textContent=data.indices[t.index]+' · '+paths+' → '+e.watch+' 新底钝化 → '+t.signal+' 新买1';
    for(const side of ['buy','sell']){
      const buy=side==='buy',day=buy?t.signal:e.sellSignal,p=buy?e.entry:e.exit;
      el('second-'+side+'-caption').innerHTML='<h3>'+(buy?'买入图':t.type==='stop'?'结构止损图':'顶部卖出图')+'</h3><div><span>'+day+' 收盘确认</span><strong>'+p[0]+' 开盘 '+num(p[1])+'</strong></div>';
    }
    const scope=group.value==='all'?period.value:group.value;
    const held=links.some(a=>r.base[scope].primary.includes(a.id));
    el('second-context').textContent='单笔毛收益 '+pct(t.result)+'。'+(scope==='common'?'共同期':'各指数发布起')+'账户中，'+
      (active()[scope].primary.includes(t.id)?'筛选后成交。':'筛选后未成交或不在该时段。')+
      (t.signal>=r.base[scope].start?(held?'原账户有对应旧仓。':'原账户未持有对应旧仓。'):'')+
      (links.length>1?links.length+'笔旧买1指向同一信号，只计一次。':'');
    history.replaceState(null,'',location.pathname+'?'+new URLSearchParams({method:method.value,case:t.id,group:group.value,period:period.value,cost:cost.value})+location.hash);
    draw();
  }
  function populate(id){
    const sample=Object.keys(linksFor()).map(key=>trades[key]).filter(t=>t.exit);
    const other=data.risk.trades.filter(t=>t.exit&&!Object.hasOwn(linksFor(),t.id));
    const desc=arr=>arr.length+'笔，胜率'+(100*arr.filter(t=>t.result>0).length/arr.length).toFixed(1)+'%，平均'+pct(arr.reduce((v,t)=>v+t.result,0)/arr.length);
    const count=method.value==='only'?c.trend.all.n+'笔破位中，'+c.trend.all.buys+'笔等到首个新买1。':'';
    el('second-count').textContent=titles[method.value]+'。'+count+'全历史去重后'+desc(sample)+'。其余'+desc(other)+'。筛选组仅涉及'+new Set(sample.map(t=>t.exit)).size+'个退出日，交易可重叠，未扣成本。';
    const ids=group.value==='all'?Object.keys(linksFor()).sort((a,b)=>trades[a].signal.localeCompare(trades[b].signal)):active()[group.value].primary;
    pick.replaceChildren(...ids.map((key,i)=>new Option((i+1)+' / '+ids.length+'　'+label(trades[key])+'　'+pct(trades[key].result),key)));
    const scope=group.value==='all'?period.value:group.value;
    const impact=[...active()[scope].omit].sort((a,b)=>a.ret-b.ret)[0]?.id;
    pick.value=ids.includes(id)?id:ids.includes(impact)?impact:biggest(ids);detail();
  }
  method.addEventListener('change',()=>{account();group.value=period.value;populate(null);});
  group.addEventListener('change',()=>populate(pick.value));pick.addEventListener('change',detail);
  period.addEventListener('change',()=>{account();group.value=period.value;populate(null);});
  cost.addEventListener('change',()=>{account();detail();});
  for(const [name,step] of [['prev',-1],['next',1]])el('second-'+name).addEventListener('click',()=>{pick.selectedIndex+=step;detail();});
  const h=r.reserveBuy.pairs,b=r.base.pairs;
  const halfLoss=r.half.pairs.loss.mean;
  el('loss-outcome').textContent='26笔原亏损平均'+pct(b.loss.mean)+'。只买半仓已缩至'+pct(halfLoss)+'，等新买1加仓后为'+pct(h.loss.mean)+'，再改善'+num(h.loss.mean-halfLoss)+'个百分点，'+h.loss.wins+'笔转盈。代价是原盈利中有'+h.cut+'笔缩水，全部122笔平均收益'+delta(h.mean-b.mean)+'。';
  fill('second-loss-table',['base','half','reserveBuy','reserveWatch','cut','cutBuy','cutWatch','dif'].map(k=>{
    const a=r[k].pairs,l=a.loss;
    return [titles[k],pct(l.mean),l.wins,l.better+' / '+l.worse,a.cut,pct(a.mean)];
  }));
  const {sameWatch:w,sameBuy:y,failed:f,later:l,trend:g}=c;
  el('second-watch').textContent='最初一轮新底钝化得到确认的'+w.n+'个原结构中，立即买平均'+pct(w.mean)+'，等确认买平均'+pct(y.mean)+'。另有'+f.n+'次首次钝化失效，提前买平均'+pct(f.mean)+'，其中'+l.n+'次之后又出现了其他有效买1。只看最终确认的机会会漏掉失效代价。';
  fill('second-trend',['up','down','all'].map(k=>{
    const a=g[k];return [{up:'上行',down:'下行',all:'全部'}[k],a.wins+' / '+a.n,a.watches,a.buys,pct(a.watchAvg),pct(a.buyAvg)];
  }));
  account();populate(requested);
  for(const side of ['buy','sell'])new ResizeObserver(draw).observe(el('second-'+side));
  if(['#second-account','#second-check','#second-charts','#second-loss'].includes(location.hash))requestAnimationFrame(()=>el(location.hash.slice(1)).scrollIntoView());
}
