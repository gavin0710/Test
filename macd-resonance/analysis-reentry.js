'use strict';
const ReentryView=(()=>{
  const clean=s=>String(s).replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
  const num=n=>n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const pct=n=>(n>0?'+':'')+num(n)+'%';
  const diff=n=>Math.abs(n)<1e-9?'持平':(n>0?'高':'低')+num(Math.abs(n))+'个百分点';
  const names={base:'现行策略',dif:'破位清仓',turn:'上拐买回',recover:'收复买回',confirm:'连续3日才卖',half:'减半仓'};
  const keys=['base','dif','turn','recover','confirm','half'];
  const el=id=>document.getElementById(id);

  // Only the actual next opens are marked as sales/purchases. The DIF dots are prior closes.
  function chart(bars,ref,sold,back,width) {
    const W=Math.max(220,Math.floor(width)),H=304,L=W<400?47:57,R=8;
    const dx=(W-L-R)/bars.length,x=i=>L+(i+.5)*dx;
    const low=Math.min(...bars.map(b=>b[3])),high=Math.max(...bars.map(b=>b[2]));
    const y=v=>36+(high-v)*129/(high-low||1);
    const bottom=Math.min(ref,...bars.map(b=>b[5])),top=Math.max(ref,...bars.map(b=>b[5]));
    const dy=v=>202+(top-v)*74/(top-bottom||1);
    const idx=d=>bars.findIndex(b=>b[0]===d);
    const a=idx(sold.date),b=idx(back.date),xs=x(a),xb=x(b);
    const sell='#a25325',buy='#07685e',grey='#536863';
    const f=n=>n.toFixed(2);
    const label=(X,Y,str,color=grey,anchor='start')=>'<text x="'+f(X)+'" y="'+f(Y)+'" fill="'+color+'" text-anchor="'+anchor+'">'+clean(str)+'</text>';
    const line=(x1,y1,x2,y2,c,style='')=>'<path d="M'+f(x1)+' '+f(y1)+' L'+f(x2)+' '+f(y2)+'" stroke="'+c+'" '+style+'/>';
    const dot=(X,Y,c)=>'<circle cx="'+f(X)+'" cy="'+f(Y)+'" r="3.9" fill="'+c+'" stroke="white" stroke-width="1.4"/>';
    let s='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="日线与DIF，'+sold.date+'开盘卖出，'+back.date+'开盘买回"><g font-size="11" font-family="system-ui,sans-serif">';
    s+='<rect x="'+f(xs)+'" y="25" width="'+f(xb-xs)+'" height="254" fill="#f9f2e9"/>';
    for(const p of [high,(low+high)/2,low])s+=line(L,y(p),W-R,y(p),'#dfe8e4')+label(L-5,y(p)+4,W<400?Math.round(p):p.toFixed(1),grey,'end');
    for(const [i,v] of bars.entries()){
      const X=x(i),c=v[4]>=v[1]?'#b74d44':'#22846c',w=Math.min(9,dx*.67);
      s+=line(X,y(v[2]),X,y(v[3]),c)+'<rect x="'+f(X-w/2)+'" y="'+f(Math.min(y(v[1]),y(v[4])))+'" width="'+f(w)+'" height="'+f(Math.max(1,Math.abs(y(v[1])-y(v[4]))))+'" fill="'+c+'"/>';
    }
    s+=label(L,190,'DIF','#115b77')+label(W-R,190,'原参考低点 '+ref.toFixed(2),grey,'end');
    s+=line(L,dy(ref),W-R,dy(ref),'#82908c','stroke-dasharray="5 4"');
    s+='<polyline fill="none" stroke="#115b77" stroke-width="1.7" points="'+bars.map((v,i)=>f(x(i))+','+f(dy(v[5]))).join(' ')+'"/>';
    for(const v of [top,bottom])s+=label(L-5,dy(v)+3,v.toFixed(1),grey,'end');
    for(const [v,col,title,offset] of [[sold,sell,'卖出',-24],[back,buy,'买回',24]]){
      const X=x(idx(v.date)),Y=y(v.price),tag=Math.max(L+14,Math.min(W-22,X+offset));
      s+=label(tag,15,title,col,'middle')+line(tag,19,X,28,col)+line(X,28,X,Y,col,'stroke-dasharray="3 2"')+dot(X,Y,col);
      const i=idx(v.signal);s+=dot(x(i),dy(bars[i][5]),col);
    }
    return s+label(L,299,bars[0][0])+label(W-R,299,bars.at(-1)[0],grey,'end')+'</g></svg>';
  }

  function mount(data) {
    const {byId,windows,reports:r}=data.risk.reentry;
    const trades=data.risk.trades.filter(t=>t.exit&&byId[t.id]).sort((a,b)=>byId[a.id].sold.date.localeCompare(byId[b.id].sold.date)||a.index-b.index);
    const per=el('re-period'),fees=el('re-fees'),rule=el('re-rule'),group=el('re-group'),pick=el('re-case');
    el('asof').textContent='四指数日线 · 截至 '+data.asOf.slice(0,10);
    function table(id,get,value,rest) {
      const base=value(get('base'));
      el(id).innerHTML=keys.map(k=>{
        const s=get(k),n=value(s),change=k==='base'?'基准':diff(n-base);
        return '<tr><th scope="row">'+names[k]+'</th><td>'+pct(n)+'</td><td data-result="'+(n>base?'更好':n<base?'更差':'持平')+'">'+change+'</td>'+
          rest(s).map(c=>'<td>'+clean(c)+'</td>').join('')+'</tr>';
      }).join('');
    }
    function account() {
      const common=per.value==='common',cost=fees.value==='net';
      const view=k=>r[k][per.value],value=s=>cost?s.net:s.ret,dd=s=>cost?s.netDD:s.dd;
      const base=view('base'),rec=view('recover'),half=view('half');
      table('re-accounts',view,value,s=>[pct(dd(s)),num(s.exposure)+'%',s.buys,s.sales,s.rebought]);
      const d=value(rec)-value(base),e=dd(half)-dd(base);
      const verdict=common?'收复买回收益'+diff(d)+'，仅'+rec.rebought+'次买回。':'收复买回收益'+diff(d)+'，与共同期方向相反。';
      AnalysisVerdict.show(el('re-verdict'),common?'小幅领先，证据有限':'四种方案收益均更差',
        verdict+'减半仓收益'+diff(value(half)-value(base))+'，最大回撤'+(e>0?'收窄':'扩大')+num(Math.abs(e))+'个百分点。');
      el('re-scope').textContent=base.start+' 至 '+base.end+'。每个指数独立使用初始资金的25%。破位清仓作为对照，卖出后只等新买1。'+
        (cost?'每次买入和卖出各扣0.10%，仅为压力测试。':'指数开盘价模拟，未扣成本。');
    }
    per.addEventListener('change',account);fees.addEventListener('change',account);account();
    table('re-pairs',k=>r[k].pairs,s=>s.mean,s=>[s.wins,s.flipped,s.saved+' / '+s.deeper,pct(s.lossMean),pct(s.worst)]);
    const turn=r.turn.pairs,recover=r.recover.pairs,confirm=r.confirm.pairs;
    AnalysisVerdict.show(el('re-paired-verdict'),'均低于现行策略','破位清仓会让'+r.dif.pairs.flipped+'笔原盈利转亏。其中，上拐买回挽回'+turn.restored+'笔，收复买回挽回'+recover.restored+'笔。');
    const confirmed=trades.filter(t=>byId[t.id].confirm);
    const falseSell=confirmed.filter(t=>byId[t.id].returns.confirm<t.result).length;
    el('re-confirm').textContent='首次破位中有'+confirm.acted+'笔连续3天未收复，按第三天确认卖出，其中'+falseSell+'笔比按原规则持有更差。这个条件只排除了'+(trades.length-confirm.acted)+'笔破位，仍有'+confirm.flipped+'笔原盈利转亏。';
    const matched=r.half.common.matched,h=r.half.common,f=r.half.full;
    el('explanation').textContent='共同期平均仓位同为'+num(h.exposure)+'%时，破位减半仓比一直少投一部分资金的收益'+diff(h.ret-matched.ret)+'。最大回撤仅收窄'+num(h.dd-matched.dd)+'个百分点。换到各指数发布起，最大回撤反而扩大'+num(f.matched.dd-f.dd)+'个百分点。';
    el('equal-exposure').innerHTML=[['共同期',h],['发布起',f]].map(([label,s])=>{
      const line=(name,v)=>'<tr><th scope="row">'+label+'</th><td>'+num(v.exposure)+'%</td><td>'+name+'</td><td>'+pct(v.ret)+'</td><td>'+pct(v.dd)+'</td></tr>';
      return line('期初投入'+num(100*s.matched.fraction)+'%',s.matched)+line('破位减半仓',s);
    }).join('');
    const dd=r.half.revert.map(s=>s.dd-r.base.common.dd);
    el('re-half').textContent='共同期账户逐次撤销一次减仓，保留同一笔买入并按原规则持有。'+dd.length+'次重算中最大回撤均收窄，幅度为'+num(Math.min(...dd))+'至'+num(Math.max(...dd))+'个百分点。减仓后平均仓位也从'+num(r.base.common.exposure)+'%降至'+num(r.half.common.exposure)+'%。此处未扣成本。';
    let current=[];
    const funded=k=>new Set(r[k].orders.filter(o=>o.type==='back').map(o=>o.id));
    const query=new URLSearchParams(location.search),target=query.get('case');
    if(query.get('rule')==='turn')rule.value='turn';
    if(query.get('group')==='all'||(Object.hasOwn(byId,target)&&!funded(rule.value).has(target)))group.value='all';
    function draw(){
      const t=current[pick.selectedIndex];if(!t)return;
      const e=byId[t.id],host=el('re-plot');
      host.innerHTML=chart(windows[e.window],t.ref,e.sold,e[rule.value],host.clientWidth);
    }
    function detail(){
      const t=current[pick.selectedIndex];if(!t)return;
      const k=rule.value,e=byId[t.id],back=e[k],result=e.returns[k],base=r.base.common;
      el('re-prev').disabled=pick.selectedIndex===0;el('re-next').disabled=pick.selectedIndex===current.length-1;
      el('re-dates').textContent=e.sold.signal+' 收盘破位，'+back.signal+' 收盘确认买回。上图圆点为次日开盘，下图圆点为信号收盘。';
      const cells=[['卖出 · '+e.sold.date,num(e.sold.price)],['买回 · '+back.date,num(back.price)],['买回价相对卖出价',pct(100*(back.price/e.sold.price-1))],
        ['原交易收益',pct(t.result)],['只卖不买回',pct(e.returns.dif)],['卖出再买回',pct(result)]];
      el('re-leg').innerHTML=cells.map(([s,v])=>'<div><span>'+clean(s)+'</span><b>'+clean(v)+'</b></div>').join('');
      const revert=r[k].revert.find(v=>v.id===t.id);
      el('re-impact').textContent='该笔收益比原交易'+diff(result-t.result)+'。'+(group.value==='funded'&&revert?
        '共同期内只取消这一次卖出与买回，保留原持仓，账户收益将为'+pct(revert.ret)+'，比现行'+diff(revert.ret-base.ret)+'。':'');
      const link=el('re-original');link.hidden=!(t.result<0&&t.type==='topSell');
      link.href='./analysis-holding.html?case='+encodeURIComponent(t.id);
      const params=new URLSearchParams({case:t.id,rule:k,group:group.value});
      history.replaceState(null,'',location.pathname+'?'+params+location.hash);draw();
    }
    function populate(id) {
      const k=rule.value,set=funded(k);
      current=trades.filter(t=>byId[t.id][k]&&(group.value==='all'||set.has(t.id)));
      pick.replaceChildren(...current.map(t=>new Option(data.indices[t.index]+' · '+t.signal+' 买1 · '+byId[t.id].sold.signal+' 破位',t.id)));
      if(current.some(t=>t.id===id))pick.value=id;
      const cheap=current.filter(t=>byId[t.id][k].price<byId[t.id].sold.price).length;
      const dear=current.filter(t=>byId[t.id][k].price>byId[t.id].sold.price).length;
      el('re-finding').textContent=current.length+'笔买回中，'+cheap+'笔买得更低，'+dear+'笔买得更高。'+(group.value==='funded'?'样本固定为共同期账户，逐次撤销一笔操作检查影响。':'每笔用卖出所得重新买入，最终沿用原卖点。');
      detail();
    }
    for(const node of [group,rule])node.addEventListener('change',()=>populate(pick.value));
    pick.addEventListener('change',detail);
    for(const [id,step] of [['re-prev',-1],['re-next',1]])el(id).addEventListener('click',()=>{pick.selectedIndex+=step;detail();});
    populate(target);new ResizeObserver(draw).observe(el('re-plot'));
    if(location.hash==='#walk')requestAnimationFrame(()=>el('walk').scrollIntoView());
  }
  return {mount,chart};
})();
const mountReentry=ReentryView.mount;
