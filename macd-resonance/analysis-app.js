"use strict";
const AnalysisCatalog = [
 {id:"macd",href:"analysis-macd.html",title:"MACD操作基准",primary:true},
 {id:"early",href:"analysis-early.html",title:"低9提前入场",primary:true},
 {id:"nine",href:"analysis-nine.html",title:"九转反转概率",primary:true},
 {id:"forward",href:"analysis-forward.html",title:"前瞻研究",primary:true},
 {id:"second",href:"analysis-second.html",title:"DIF 破位与新买1",extensionOf:"macd"},
 {id:"reentry",href:"analysis-reentry.html",title:"DIF 破位后的买回与减仓",extensionOf:"macd"},
 {id:"holding",href:"analysis-holding.html",title:"顶部卖点亏损复盘",extensionOf:"macd"},
 {id:"buy-baseline",href:"analysis-buy-baseline.html",title:"买1方向基准明细",extensionOf:"macd"},
 {id:"buy-patterns",href:"analysis-buy-patterns.html",title:"形态与指标组合",extensionOf:"early"},
 {id:"buy-confirm",href:"analysis-buy-confirm.html",title:"等待金叉扩展研究",extensionOf:"early"},
 {id:"history-compare",href:"analysis-history-compare.html",title:"历史范围对照",extensionOf:"early"},
 {id:"trades",href:"analysis-trades.html",title:"原交易与卖点统计",extensionOf:"macd"}
];
// Returns are percentage values. Compare the unrounded observations before formatting their difference.
const AnalysisVerdict = {
 compare(base, variant, digits=2) {
  if(!Number.isFinite(base)||!Number.isFinite(variant))return {label:'待验证',gap:null};
  const delta=variant-base;
  if(Math.abs(delta)<=1e-10)return {label:'持平',gap:'相同'};
  const absolute=Math.abs(delta),amount=absolute.toFixed(digits);
  const magnitude=Number(amount)===0?'不足'+(10**-digits).toFixed(digits):amount;
  return {label:delta>0?'更好':'更差',gap:(delta>0?'高':'低')+magnitude+'个百分点'};
 },
 show(node,label,detail) {
  const lead=document.createElement('strong');
  lead.textContent=label;
  node.replaceChildren(lead,document.createTextNode(detail));
  node.dataset.result=label;
 }
};
if(typeof module==="object"&&module.exports)module.exports=AnalysisCatalog;
if(typeof document!=="undefined")document.addEventListener("DOMContentLoaded",async()=>{
 const el=id=>document.getElementById(id),page=document.body.dataset.analysis;
 const aliases={"#nine-study":"nine","#buy-study":"buy-baseline","#shape-study":"buy-patterns","#wait-study":"buy-confirm","#history-study":"history-compare","#legacy-study":"trades"};
 const oldLink=()=>{if(page!=="hub"||!aliases[location.hash])return false;location.replace(AnalysisCatalog.find(p=>p.id===aliases[location.hash]).href+location.search);return true;};
 if(page==="hub"){
  window.addEventListener("hashchange",oldLink);
  if(oldLink())return;
  if(location.search){
   for(const link of document.querySelectorAll(".analysis-link, .hub-more a"))link.search=location.search;
  }
  return;
 }
 const observations={
  nine:'高9后下跌、低9后上涨的概率可作观察，尚无对照交易验证最终收益。',
  'buy-baseline':'这里统计买1后固定根数的上涨率，策略收益基准见MACD操作基准。',
  'buy-patterns':'这里比较不同形态的上涨率，尚未按原退出规则验证组合能否多赚。',
  'buy-confirm':'这里比较等待金叉前后的价格方向，最终交易收益尚待同一退出规则验证。',
  'history-compare':'这里比较样本范围对上涨率的影响，交易规则相同。',
  trades:'这里对照已发生信号的胜率，尚未模拟采用不同筛选后整套策略的收益。'
 };
 if(observations[page]){
  const note=document.createElement('p');note.className='comparison-note';
  AnalysisVerdict.show(note,page==='buy-baseline'||page==='history-compare'?'基准观察':'收益增益待验证',observations[page]);
  document.querySelector('.study-heading').after(note);
 }
 const parent=AnalysisCatalog.find(p=>p.id===page)?.extensionOf;
 el("analysis-nav").innerHTML=AnalysisCatalog.filter(p=>p.primary&&p.id!==page)
  .map(p=>'<a href="./'+p.href+'"'+(p.id===parent?' aria-current="location"':'')+'>'+p.title+'</a>').join("");
 try{
  if(["holding","reentry","second"].includes(page)){
   const response=await fetch("./analysis-holding-data.json");
   if(!response.ok)throw Error("HTTP "+response.status);
   const frozen=await response.json();el("dashboard").hidden=false;
   if(page==="holding")mountHoldingStudy(frozen);else if(page==="second")mountSecondStudy(frozen);else mountReentry(frozen);
   el("status").hidden=true;return;
  }
  if(page==="forward"){
   const response=await fetch("./analysis-forward-data.json",{cache:"no-store"});if(!response.ok)throw Error("HTTP "+response.status);
   mountForwardStudy(await response.json());el("dashboard").hidden=false;el("status").hidden=true;return;
  }
  const response=await fetch("./analysis-data.json",{cache:"no-store"});if(!response.ok)throw Error("HTTP "+response.status);
  const data=await response.json();
  if(data.periods?.length!==6||data.coverage?.length!==24||!Array.isArray(data.samples))throw Error("Invalid archive");
  el("asof").textContent="更新 "+data.asOf.replace("T"," ")+"（北京）";
   el("index").insertAdjacentHTML("beforeend",data.indices.map((name,i)=>'<option value="'+i+'">'+name+'</option>').join(""));
   const params=new URLSearchParams(location.search);
   const research=page==="early"||page==="macd";
   const fields={index:"index",scope:"scope",...(research?{}:{n:page==="nine"?"nine-horizon":"study-horizon"}),period:research?"research-period":"nine-period",warmup:"study-warmup",cohort:"research-cohort",trend:"research-trend",higher:"research-higher",resonance:"research-resonance"};
   for(const id of ["nine-period","research-period"])if(el(id)){el(id).innerHTML=data.periods.map(p=>'<option value="'+p.id+'">'+p.label+'</option>').join("");el(id).value="D";}
   for(const[key,id]of Object.entries(fields)){const e=el(id),v=params.get(key);if(e&&v!==null&&[...e.options].some(o=>o.value===v))e.value=v;}
   if(page==="early")mountEarlyStudy(data);else if(page==="macd")mountMacdBaseline(data);else if(page==="nine")mountNineAnalysis(data);else if(page==="trades")mountTradeAnalysis(data);else mountBuyPatternStudy(data);
   function shared(){
    const selected=el("index").value;
    el("coverage").innerHTML=data.periods.map(p=>{const rows=data.coverage.filter(r=>r.period===p.id&&(selected==="all"||r.index===Number(selected))),from=rows.map(r=>r.from).sort()[0],to=rows.map(r=>r.to).sort().at(-1),lengths=rows.map(r=>r.bars),min=Math.min(...lengths),max=Math.max(...lengths);return '<tr><th>'+p.label+'</th><td>'+from.slice(0,10)+' 至 '+to.slice(0,10)+'</td><td>'+min.toLocaleString('zh-CN')+(min===max?'':'–'+max.toLocaleString('zh-CN'))+'</td></tr>';}).join("");
    const query=new URLSearchParams();for(const[key,id]of Object.entries(fields))if(el(id))query.set(key,el(id).value);
    history.replaceState(null,"",location.pathname+"?"+query.toString()+location.hash);
    for(const link of document.querySelectorAll('#analysis-nav a, .extension-links a, .site-nav a[href*="analysis.html"]')){
     const next=new URLSearchParams(query);
     if(link.pathname.endsWith('/analysis-holding.html'))continue;
     if(/analysis-(early|macd)\.html$/.test(link.pathname))next.delete('n');
     link.search=next.toString();
    }
   }
   for(const id of Object.values(fields))el(id)?.addEventListener("change",shared);shared();
  el("dashboard").hidden=false;el("status").hidden=true;
 }catch(error){el("status").textContent="历史样本暂时无法读取，请刷新重试。";console.error(error);}
});
