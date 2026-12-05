"use strict";
const AnalysisCatalog = [
 {id:"macd",href:"analysis-macd.html",title:"MACD操作基准",primary:true},
 {id:"early",href:"analysis-early.html",title:"低9提前入场",primary:true},
 {id:"nine",href:"analysis-nine.html",title:"九转反转概率",primary:true},
 {id:"forward",href:"analysis-forward.html",title:"前瞻研究",primary:true},
 {id:"holding",href:"analysis-holding.html",title:"顶部卖点亏损复盘",extensionOf:"macd"},
 {id:"buy-baseline",href:"analysis-buy-baseline.html",title:"买1方向基准明细",extensionOf:"macd"},
 {id:"buy-patterns",href:"analysis-buy-patterns.html",title:"形态与指标组合",extensionOf:"early"},
 {id:"buy-confirm",href:"analysis-buy-confirm.html",title:"等待金叉扩展研究",extensionOf:"early"},
 {id:"history-compare",href:"analysis-history-compare.html",title:"历史范围对照",extensionOf:"early"},
 {id:"trades",href:"analysis-trades.html",title:"原交易与卖点统计",extensionOf:"macd"}
];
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
 const parent=AnalysisCatalog.find(p=>p.id===page)?.extensionOf;
 el("analysis-nav").innerHTML=AnalysisCatalog.filter(p=>p.primary&&p.id!==page)
  .map(p=>'<a href="./'+p.href+'"'+(p.id===parent?' aria-current="location"':'')+'>'+p.title+'</a>').join("");
 try{
  if(page==="holding"){
   const response=await fetch("./analysis-holding-data.json");
   if(!response.ok)throw Error("HTTP "+response.status);
   const frozen=await response.json();el("dashboard").hidden=false;mountHoldingStudy(frozen);el("status").hidden=true;return;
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
