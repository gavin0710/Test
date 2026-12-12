"use strict";
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const metrics=require('./analysis-metrics'),patterns=require('./analysis-patterns'),nine=require('./analysis-nine'),charts=require('./analysis-nine-charts'),catalog=require('./analysis-app');
module.exports=async function verifySuccessAnalysis(page,viewport){
 const press=l=>viewport.width<600?l.tap():l.click(),base=new URL(page.url()).origin;
 const pct=s=>s.rate===null?'—':(s.rate*100).toFixed(1)+'%';
 const wait=()=>page.locator('#dashboard').waitFor();
 let hubArchiveRequests=0;
 const countArchive=request=>{if(new URL(request.url()).pathname==='/analysis-data.json')hubArchiveRequests++;};
 page.on('request',countArchive);
 await press(page.getByRole('link',{name:'成功率研究',exact:true}));await wait();
 page.off('request',countArchive);
 assert.equal(hubArchiveRequests,0,'Research directory is usable without downloading the archive');
 assert.equal(new URL(page.url()).pathname,'/analysis.html');assert.equal(await page.locator('.analysis-link').count(),4);
 assert.equal(await page.locator('#buy-study,#nine-study,#legacy-study').count(),0,'Hub contains no hidden copies of studies');
 const visit=async id=>{await page.goto(base+'/analysis-'+id+'.html',{waitUntil:'domcontentloaded'});await wait();assert.equal(await page.locator('h1').count(),1);assert.equal(await page.locator('#analysis-nav a[href*="/analysis-'+id+'.html"]').count(),0);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),id+' fits viewport');};
 const mainNav=page.getByRole('navigation',{name:'主导航'});
 assert.equal(await mainNav.locator('[aria-current]').innerText(),'成功率研究');
 await press(page.locator('.hub-more>summary'));
 assert.equal(await page.locator('.hub-more nav a').count(),5);
 await press(page.locator('.hub-more>summary'));
 require('./verify-holding-study');
 const frozen=require('./analysis-holding-data.json');
 const reference=require('./analysis-forward-data.json').reference.scopes.all.published.summary.plans;
 const weekly=frozen.groups.all.stops, capital=frozen.budgets.common;
 const reports=frozen.risk.reports;
 for(const k of ['dif','price','time','trail']){
  const item=page.locator('#strategy-verdicts [data-study="'+(k==='dif'?'weekly':k)+'"]');
  assert((await item.textContent()).includes(Math.abs(reports[k].common.ret-reports.base.common.ret).toFixed(2)+'个百分点'));
  assert.equal(await item.locator('strong').textContent(),'更差');
 }
 for(const [study,baseValue,nextValue,digits] of [
  ['early',reference.base.opportunity,reference.any.opportunity,3],['gate',reference.base.opportunity,reference.gate.opportunity,3],
  ['weekly',weekly.original.mean,weekly.weekly.mean,2],['split',capital.full.ret,capital.split.ret,2]
 ]){
  const tr=page.locator('#strategy-verdicts [data-study="'+study+'"]');
  assert.equal(await tr.locator('strong').textContent(),nextValue<baseValue?'更差':'更好');
  assert((await tr.textContent()).includes(Math.abs(nextValue-baseValue).toFixed(digits)+'个百分点'));
 }
 assert.equal(await page.locator('#strategy-verdicts [data-study="alert"] strong').textContent(),'持平');
 if(viewport.width<600){
  await page.setViewportSize({width:320,height:730});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Verdict table fits 320px');
  await page.setViewportSize(viewport);
 }

 const secondData=frozen.risk.second;
 for(const key of ['repeat','after','only','cutBuy','cutWatch','reserveBuy','reserveWatch']){
  const tr=page.locator('#strategy-verdicts [data-study="'+key+'"]');
  const diff=secondData.reports[key].common.ret-secondData.reports.base.common.ret;
  assert((await tr.textContent()).includes((diff>0?'高':'低')+Math.abs(diff).toFixed(2)+'个百分点'));
 }
 await press(page.locator('[data-study="only"] a'));await wait();
 await page.locator('#second-buy svg').waitFor();
 assert.equal(await page.locator('#second-case option').count(),5);
 assert.equal(await page.locator('#second-case').inputValue(),'2-2023-12-21');
 assert((await page.locator('#second-impact').textContent()).includes('+0.81%'));
 assert((await page.locator('#second-context').textContent()).includes('原账户未持有对应旧仓'));
 assert((await page.locator('#loss-outcome').textContent()).includes('0.98个百分点'));
 for(const scope of ['common','full'])for(const cost of ['gross','net']){
  await page.locator('#second-period').selectOption(scope);
  await page.locator('#second-cost').selectOption(cost);
  const rows=page.locator('#second-results tr');
  assert.equal(await rows.count(),9);
  assert.equal(await page.locator('#second-case option').count(),secondData.reports.only[scope].buys);
  for(const [i,key] of ['base','repeat','after','only','cutBuy','cutWatch','reserveBuy','reserveWatch','dif'].entries()){
   const v=secondData.reports[key][scope],row=await rows.nth(i).textContent();
   for(const n of cost==='net'?[v.net,v.netDD]:[v.ret,v.dd])assert(row.includes(n.toFixed(2)+'%'));
  }
 }
 await page.locator('#second-group').selectOption('all');
 assert.equal(await page.locator('#second-case option').count(),22);
 for(const [key,count] of [['after',41],['repeat',76]]){
  await page.locator('#second-method').selectOption(key);
  await page.locator('#second-group').selectOption('all');
  assert.equal(await page.locator('#second-case option').count(),count);
 }
 const checked=await page.evaluate(list=>{
  const pick=document.getElementById('second-case');
  return list.map(([id,signal,entry,sell,exit])=>{
   pick.value=id;pick.dispatchEvent(new Event('change'));
   return [[signal,entry,'buy'],[sell,exit,'sell']].every(([signal,fill,side])=>{
    const svg=document.querySelector('#second-'+side+' svg'),label=svg.getAttribute('aria-label');
    return label.includes(signal)&&label.includes(fill)&&!svg.outerHTML.includes('NaN');
   });
  });
 },Object.entries(secondData.examples).map(([id,e])=>[id,id.slice(2),e.entry[0],e.sellSignal,e.exit[0]]));
 assert(checked.length===76&&checked.every(Boolean));
 if(viewport.width<600){
  await page.setViewportSize({width:320,height:730});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Second buy fits 320px');
  await page.setViewportSize(viewport);
 }
 console.log('SECOND_UI_PASS',viewport.width,'76 buy and sell chart pairs, 4 account views, loss attribution');
 await page.goto(base+'/analysis.html');await wait();
 await press(page.locator('#previous-studies>summary'));
 const re=frozen.risk.reentry;
 for(const k of ['turn','recover','confirm','half']){
  const tr=page.locator('#strategy-verdicts [data-study="'+k+'"]');
  const delta=re.reports[k].common.ret-re.reports.base.common.ret;
  assert((await tr.textContent()).includes((delta>0?'高':'低')+Math.abs(delta).toFixed(2)+'个百分点'));
 }
 await press(page.locator('[data-study="recover"] a'));await wait();
 await page.locator('#re-plot svg').waitFor();
 assert.equal(await page.locator('#re-case option').count(),6);
 assert.equal(await page.locator('#re-case').inputValue(),'1-2021-09-30');
 assert((await page.locator('#re-impact').textContent()).includes('低4.31个百分点'));
 assert.equal(await page.locator('#re-pairs tr').count(),6);
 assert.equal(await page.locator('#equal-exposure tr').count(),4);
 assert((await page.locator('#explanation').textContent()).includes('仅收窄0.30个百分点'));
 for(const period of ['common','full'])for(const fees of ['gross','net']){
  await page.locator('#re-period').selectOption(period);
  await page.locator('#re-fees').selectOption(fees);
  const benefit=period==='common'?(fees==='gross'?'高0.36':'高0.04'):'低';
  assert((await page.locator('#re-verdict').textContent()).includes(benefit));
  const rows=page.locator('#re-accounts tr');
  assert.equal(await rows.count(),6);
  for(const [j,k] of ['base','dif','turn','recover','confirm','half'].entries()){
   const v=re.reports[k][period];
   const row=await rows.nth(j).textContent();
   for(const n of fees==='net'?[v.net,v.netDD]:[v.ret,v.dd])assert(row.includes(n.toFixed(2)+'%'));
  }
 }
 await press(page.locator('#re-next'));await press(page.locator('#re-prev'));
 await page.locator('#re-group').selectOption('all');
 assert.equal(await page.locator('#re-case option').count(),59);
 for(const rule of ['turn','recover']){
  await page.locator('#re-rule').selectOption(rule);
  const checked=await page.evaluate(({rule,items})=>{
   const picker=document.getElementById('re-case');
   return items.every(([id,e])=>{
    picker.value=id;picker.dispatchEvent(new Event('change'));
    const plot=document.querySelector('#re-plot svg');
    const label=plot.getAttribute('aria-label');
    return label.includes(e.sold.date)&&label.includes(e[rule].date)&&!plot.outerHTML.includes('NaN')&&
      document.getElementById('re-leg').textContent.includes(e.returns[rule].toFixed(2)+'%');
   });
  },{rule,items:Object.entries(re.byId)});
  assert(checked);
 }
 if(viewport.width<600){
  await page.setViewportSize({width:320,height:730});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Re-entry fits 320px');
  await page.setViewportSize(viewport);
 }
 await page.locator('#re-case').selectOption('0-2008-02-27');
 await press(page.locator('#re-original'));await wait();
 assert.equal(await page.locator('#holding-case').inputValue(),'0-2008-02-27');
 await press(page.locator('#reentry-from-case'));await wait();
 assert.equal(await page.locator('#re-case').inputValue(),'0-2008-02-27');
 await page.goto(base+'/analysis.html');await wait();
 console.log('REENTRY_UI_PASS',viewport.width,'118 price charts, 4 account views, case links');
 await press(page.getByRole('link',{name:'26笔顶部卖点亏损复盘'}));await wait();
 assert.equal(await page.locator('#holding-case option').count(),26);
 assert.equal(await page.locator('#case-list tr').count(),26);
 for(const v of ['common','full','pairs']){
  await page.locator('#risk-view').selectOption(v);
  const rows=page.locator('#risk-results tbody tr');
  assert.equal(await rows.count(),5);
  for(const [i,k] of ['base','dif','price','time','trail'].entries()){
   const val=v==='pairs'?reports[k].mean:reports[k][v].ret;
   const verdict=i===0?'基准':v==='full'&&k==='trail'?'更好':'更差';
   assert.equal(await rows.nth(i).locator('strong').innerText(),verdict);
   assert((await rows.nth(i).textContent()).includes(val.toFixed(2)+'%'));
  }
 }
 assert((await page.locator('#dif-groups').textContent()).includes('34笔转亏'));
 assert((await page.locator('#stop-impact').textContent()).includes('202个交易日'));
 await press(page.locator('#risk-audit>summary'));
 for(const k of ['dif','price','time','trail']){
  await page.locator('#risk-rule').selectOption(k);
  assert.equal(await page.locator('#risk-trades tr').count(),reports[k].changed);
 }
 await press(page.locator('#risk-audit>summary'));
 await press(page.locator('#case-alternatives>summary'));
 assert.equal(await page.locator('#stop-verdict strong').textContent(),'更差');
 assert((await page.locator('#budget-verdict').textContent()).includes('低4.25个百分点'));
 assert.equal(await page.locator('#alert-verdict strong').textContent(),'持平');
 for(const trade of frozen.cases){
  await page.locator('#holding-case').selectOption(trade.id);
  const risk=frozen.risk.trades.find(t=>t.id===trade.id);
  assert((await page.locator('#case-context').textContent()).includes(risk.release));
  for(const [i,k] of ['base','dif','price','time','trail'].entries()){
   const d=risk.tests[k];
   const line=await page.locator('#case-exits tr').nth(i).textContent();
   assert(line.includes(d?.next??trade.exit[0])&&line.includes((d?.result??trade.net).toFixed(2)+'%'));
  }
  assert.equal(new URL(page.url()).searchParams.get('case'),trade.id);
  for(const [side,signal,fill] of [['buy',trade.signal,trade.entry],['sell',trade.sellSignal,trade.exit]]){
   const label=await page.locator('#'+side+'-plot svg').getAttribute('aria-label');
   assert(label.includes(signal)&&label.includes(fill[0]));
   assert((await page.locator('#'+side+'-caption').textContent()).includes(fill[1].toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})));
  }
 }
 await press(page.locator('#holding-prev'));assert.equal(new URL(page.url()).searchParams.get('case'),frozen.cases[24].id);
 await page.reload();await wait();assert.equal(await page.locator('#holding-case').inputValue(),frozen.cases[24].id);
 await press(page.locator('#case-directory>summary'));await press(page.locator('#case-list button').first());
 assert.equal(await page.locator('#holding-case').inputValue(),frozen.cases[0].id);
 assert((await page.locator('#stop-results').textContent()).includes('35 / 122'));
 assert.equal(await page.locator('#stop-list tr').count(),59);
 assert((await page.locator('#budget-results').textContent()).includes('+13.73%'));
 await page.locator('#budget-period').selectOption('full');assert((await page.locator('#budget-results').textContent()).includes('+62.78%'));
 assert((await page.locator('#budget-verdict').textContent()).includes('低5.41个百分点'));
 assert((await page.locator('#alert-results').textContent()).includes('30 / 125'));
 if(viewport.width<600){
  await page.setViewportSize({width:320,height:730});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Trade charts fit 320px');
  assert((await page.locator('#sell-plot').boundingBox()).y>(await page.locator('#buy-plot').boundingBox()).y);
  await page.setViewportSize(viewport);
 }
 await page.goto(base+'/analysis.html');await wait();
 const forwardResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/analysis-forward-data.json');
 await press(page.locator('.analysis-link[href="./analysis-forward.html"]'));await wait();
 const forward=await(await forwardResponse).json(),fm=require('./analysis-forward');
 assert.equal(await page.locator('#forward-results tr').count(),3);
 const current=fm.report(fm.opportunities(forward));
 if(!current.closed)assert.equal(await page.locator('#forward-state strong').textContent(),'待验证');
 assert((await page.locator('#forward-results [data-plan="gate"]').textContent()).includes(current.plans.gate.wins+' / '+current.plans.gate.trades));
 await press(page.locator('#forward-history>summary'));
 assert((await page.locator('#forward-history-results [data-plan="gate"]').textContent()).includes('69 / 124'));
 assert.equal(await page.locator('#forward-history-verdict strong').textContent(),'更差');
 await page.locator('#forward-history-scope').selectOption('archive');
 assert.equal(await page.locator('#forward-history-verdict strong').textContent(),'更好');
 assert((await page.locator('#forward-impact').textContent()).includes('1994-12-13'));
 await page.locator('#forward-index').selectOption('1');assert.equal(new URL(page.url()).searchParams.get('index'),'1');
 assert.equal(await page.locator('#forward-attribution tr').count(),8);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Forward study fits viewport');
 const wd='2026-12-02',fed=['2026-12-02','2026-12-03','2026-12-04','2026-12-07'];
 const events=[[{type:'watch',watch:wd},{type:'low9',watch:wd,hist:[-3,-2]}],[{type:'buy',watch:wd}],[{type:'stop',watch:wd}],[]];
 const days=fed.map((date,i)=>({date,seen:date+'T08:20:00Z',open:[95,95,104,102][i],events:events[i]}));
 await page.route('**/analysis-forward-data.json',route=>route.fulfill({json:{...forward,days:[[],days,[],[]],coverage:forward.indices.map(()=>fed.at(-1))}}));
 await page.reload();await wait();assert((await page.locator('#forward-records').textContent()).includes('结构止损'));assert((await page.locator('#forward-pairs').textContent()).includes('配对 1 笔'));
 assert((await page.locator('#forward-results [data-plan="gate"]').textContent()).includes('1 / 1'));
 assert.equal(await page.locator('#forward-state strong').textContent(),'更好');
 await page.unroute('**/analysis-forward-data.json');
 const futureDays=['2026-12-07','2026-12-08','2026-12-09'].map((date,i)=>({date,seen:date+'T08:20:00Z',open:100,events:[[{type:'watch',watch:'2026-12-07'},{type:'low9',watch:'2026-12-07',hist:[-3,-2]}],[{type:'buy',watch:'2026-12-07'}],[]][i]}));
 await page.route('**/analysis-forward-data.json',route=>route.fulfill({json:{...forward,days:[[],futureDays,[],[]],coverage:forward.indices.map(()=>futureDays.at(-1).date)}}));
 await page.reload();await wait();
 const execution=page.locator('#execution-log select');
 assert.equal(await execution.inputValue(),'');await execution.selectOption('open');
 await page.reload();await wait();assert.equal(await execution.inputValue(),'open');
 assert((await page.locator('#execution-log').textContent()).includes('按期开盘 1 / 已记录 1'));
 await execution.selectOption('');await page.unroute('**/analysis-forward-data.json');


 await page.goto(base+'/analysis.html');await wait();
 const analysis=await require('./verify-primary-research-ui')(page,viewport);
 await press(page.locator('.analysis-link[href="./analysis-nine.html"]'));await wait();
 assert((await page.locator('#asof').textContent()).includes(analysis.asOf.replace('T',' ')));
 assert.equal(await page.locator('#buy-study,#shape-study,#wait-study,#history-study,#legacy-study').count(),0,'Nine page is independent');
 assert.equal(await page.locator('.comparison-note strong').textContent(),'收益增益待验证');
 const stats=(stage='nine',trend='all',side='all',extra={})=>nine.summarize(nine.evaluate(analysis,{stage,trend,side,period:'D',horizon:10,goal:'reversal',...extra}));
 const score=(t,s)=>page.locator('#nine-scorecards button[data-nine-trend="'+t+'"][data-nine-side="'+s+'"] strong');
 for(const t of ['up','down'])for(const s of ['low','high'])assert.equal(await score(t,s).textContent(),pct(stats('nine',t,s)));
 for(const stage of ['nine','ten'])for(const side of ['low','high']){
  const panel=stage==='nine'?'#nine-overall-cards':'#nine-ten-cards';
  assert.equal(await page.locator(panel+' button[data-nine-side="'+side+'"] strong').textContent(),pct(stats(stage,'all',side)));
 }
 assert.equal(await page.locator('#nine-gallery img').count(),0,'Charts load when the gallery opens');
 await press(page.locator('#nine-examples>summary'));
 await page.waitForFunction(()=>document.querySelector('#nine-gallery').dataset.ready==='true');
 assert.equal(await page.locator('#nine-gallery img').count(),8);assert.equal(await page.locator('#nine-gallery a[download]:visible').count(),8);
 const rows=nine.evaluate(analysis,{period:'D',goal:'reversal'});
 const expected=charts.examples(rows,{trend:'up',side:'low'}).success;
 assert((await page.locator('.example-card').first().textContent()).includes(expected.entry[1].toFixed(2)));
 assert((await page.locator('.example-card').first().textContent()).includes(expected.outcome[1].toFixed(2)));
 const high=charts.examples(rows,{trend:'up',side:'high'});
 assert(high.success.priceMove<0&&high.failure.priceMove>=0,'High-nine success must fall, failure must not fall');
 const highPair=page.locator('.example-group').nth(1);
 assert((await highPair.locator('.result-badge').first().textContent()).includes('下跌成功'));
 assert((await highPair.locator('.result-badge').last().textContent()).includes('未下跌'));
 assert((await highPair.locator('.example-card').first().textContent()).includes(high.success.outcome[1].toFixed(2)));
 assert.equal(await page.locator('#nine-overall-cards button').count(),2,'Do not pool high/low direction probabilities');
 assert((await page.locator('#nine-overall-cards [data-nine-side=high]').textContent()).includes('收盘下跌'));
 const source=await page.locator('.example-card img').first().getAttribute('src');assert(source.startsWith('data:image/png;base64,'));
 await press(page.locator('[data-chart-open="0"]'));assert(await page.locator('#nine-chart-dialog').isVisible());
 assert((await page.locator('#nine-dialog-caption').textContent()).includes(expected.outcome[0].replace('T',' ')));
 await press(page.locator('#nine-dialog-close'));
 const download=page.waitForEvent('download');await press(page.locator('#nine-download-0'));const file=await download;assert(file.suggestedFilename().endsWith('.png'));
 await page.locator('#nine-example-stage').selectOption('ten');await page.waitForFunction(()=>document.querySelector('#nine-gallery').dataset.ready==='true');
 assert.equal(await page.locator('#nine-gallery img').count(),8);
 const tenExpected=charts.examples(nine.evaluate(analysis,{period:'D',goal:'reversal',stage:'ten'}),{trend:'up',side:'low'}).success;
 assert((await page.locator('.example-card').first().textContent()).includes(tenExpected.entry[1].toFixed(2)),'Ten image uses actual ten close');
 await page.locator('#nine-example-stage').selectOption('nine');
 await page.locator('#nine-horizon').selectOption('20');assert.equal(await score('down','low').textContent(),pct(stats('nine','down','low',{horizon:20})));
 await page.locator('#scope').selectOption('four');await page.locator('#index').selectOption('0');await press(page.getByText('计数、趋势与样本口径',{exact:true}));await page.locator('#study-warmup').selectOption('130');
 assert.equal(await score('up','low').textContent(),pct(stats('nine','up','low',{horizon:20,scope:'four',index:0,minBars:130})));
 await page.locator('#nine-period').selectOption('60');assert.equal(await score('down','high').textContent(),pct(stats('nine','down','high',{period:'60',horizon:20,scope:'four',index:0,minBars:130})));
 await page.locator('#nine-period').selectOption('120');await page.waitForFunction(()=>document.querySelector('#nine-gallery').dataset.ready==='true');
 assert((await page.locator('#nine-example-description').textContent()).includes('120'));
 await visit('nine');await press(page.locator('#nine-scorecards button[data-nine-trend="up"][data-nine-side="low"]'));
 assert(await page.locator('#nine-cases').evaluate(e=>e.open));assert((await page.locator('#nine-case-caption').textContent()).includes('上升趋势'));
 await press(page.locator('#nine-ten>summary'));await press(page.locator('#nine-paired>summary'));await press(page.locator('#nine-paired-body button[data-nine-stage="pairedTen"]:enabled').first());
 assert((await page.locator('#nine-case-caption').textContent()).includes('共同终点'));
 await press(page.locator('#nine-reset'));await press(page.locator('#nine-next'));assert((await page.locator('#nine-page').textContent()).startsWith('2 / '));
 await press(page.locator('#nine-records [data-record-chart]').first());assert(await page.locator('#nine-chart-dialog').isVisible());await press(page.locator('#nine-dialog-close'));
 if(viewport.width<600){await page.setViewportSize({width:320,height:730});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Nine controls and gallery fit 320px');await page.setViewportSize(viewport);}
 if(process.env.MACD_SCREENSHOT_DIR){if(!(await page.locator('#nine-examples').evaluate(e=>e.open)))await press(page.locator('#nine-examples>summary'));await page.waitForFunction(()=>document.querySelector('#nine-gallery').dataset.ready==='true');await page.screenshot({path:path.join(process.env.MACD_SCREENSHOT_DIR,`nine-page-${viewport.width}.png`),fullPage:true});await page.locator('.example-pair').first().screenshot({path:path.join(process.env.MACD_SCREENSHOT_DIR,`nine-examples-${viewport.width}.png`)});}
 // Every former analysis is a real, separately mounted page, with functioning drilldowns.
 await visit('buy-baseline');assert.equal(await page.locator('#buy-baseline tr').count(),6);assert.equal(await page.locator('#shape-study,#nine-study').count(),0);
 await press(page.locator('#buy-baseline button[data-study-period="D"]'));assert(await page.locator('#study-cases').evaluate(e=>e.open));
 await visit('buy-patterns');const shapeRate=(p,r)=>page.locator('#pattern-body button[data-study-period="'+p+'"][data-study-rule="'+r+'"] strong');
 const studyExpected=(p,r,extra={})=>pct(metrics.summarize(patterns.evaluate(analysis,{rule:r,...extra}).filter(row=>row.period===p)));
 assert.equal(await shapeRate('D','cross_now').textContent(),studyExpected('D','cross_now'));
 await press(page.locator('#pattern-body button[data-study-period="D"][data-study-rule="cross_now"]'));assert((await page.locator('#study-case-caption').textContent()).includes('当根DIF金叉'));
 await page.locator('#study-horizon').selectOption('20');assert.equal(await shapeRate('D','cross_now').textContent(),studyExpected('D','cross_now',{horizon:20}));
 await page.locator('#study-warmup').selectOption('130');assert.equal(await shapeRate('D','cross_now').textContent(),studyExpected('D','cross_now',{horizon:20,minBars:130}));
 await page.locator('#pattern-family').selectOption('combo');assert.equal(await shapeRate('D','resonance_and_low9').textContent(),studyExpected('D','resonance_and_low9',{horizon:20,minBars:130}));
 await page.locator('#pattern-family').selectOption('other');assert.equal(await shapeRate('W','higher_dif_rising').textContent(),'—');
 await visit('buy-confirm');await press(page.locator('#wait-body button[data-study-period="D"][data-study-stage="wait"]'));assert((await page.locator('#study-case-caption').textContent()).includes('等金叉确认后买'));
 await press(page.locator('#wait-study .rule-explanation>summary'));await press(page.locator('#paired-body button[data-study-period="D"][data-study-stage="pairEarly"]'));assert(!/等待[1-5]根/.test(await page.locator('#study-records').textContent()));
 await visit('history-compare');await page.locator('#history-rule').selectOption('cross_now');assert.equal(await page.locator('#history-body button[data-study-period="D"][data-study-scope="four"] strong').textContent(),studyExpected('D','cross_now',{scope:'four'}));
 await visit('trades');const rate=p=>page.locator('#overview button[data-period="'+p+'"] .rate-text').textContent();
 const legacyExpected=(p,mode='trade',scope='all',horizon=10,index='all')=>pct(metrics.summarize(metrics.evaluate(analysis,{mode,scope,horizon,index}).filter(r=>r.period===p)));
 for(const p of analysis.periods)assert.equal(await rate(p.id),legacyExpected(p.id));
 await press(page.locator('#matrix button[data-period="D"][data-group="both"]'));assert(await page.locator('#cases').evaluate(e=>e.open));
 await page.locator('#case-group').selectOption('all');await press(page.locator('#next'));assert((await page.locator('#page-number').textContent()).startsWith('2 / '));
 await press(page.getByRole('button',{name:'买1后上涨',exact:true}));await page.locator('#horizon').selectOption('20');assert.equal(await rate('15'),legacyExpected('15','buy','all',20));
 await page.locator('#scope').selectOption('same');assert.equal(await rate('D'),legacyExpected('D','buy','same',20));
 await page.locator('#scope').selectOption('all');await page.locator('#index').selectOption('0');await press(page.getByRole('button',{name:'卖1后下跌',exact:true}));assert.equal(await rate('D'),legacyExpected('D','sell','all',20,0));
 await press(page.getByRole('link',{name:'成功率研究',exact:true}));await wait();assert.equal(await page.locator('.analysis-link').count(),catalog.filter(p=>p.primary).length);
 if(process.env.MACD_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.MACD_SCREENSHOT_DIR,`analysis-hub-${viewport.width}.png`),fullPage:true});
 await page.goto(base+'/analysis.html#nine-study');await page.waitForURL(/analysis-nine\.html/);await wait();
 assert.equal(await page.locator('#nine-overall-cards').count(),1,'Old anchor link lands on standalone study');
 await press(mainNav.getByRole('link',{name:'逐笔复盘'}));
 await page.waitForURL(url=>url.pathname==='/replay');
 await page.locator('#replay-panel').waitFor();
 assert.equal(await mainNav.locator('[aria-current]').innerText(),'逐笔复盘');
 await page.reload({waitUntil:'domcontentloaded'});
 await page.locator('#replay-panel').waitFor();
 assert.equal(await page.locator('h1').innerText(),'逐笔复盘');
 await press(page.getByRole('link',{name:'四指共振',exact:true}));await page.waitForURL(url=>url.pathname==='/');assert.equal(await page.locator('.chart-card:visible').count(),4);
 console.log('ANALYSIS_PAGES_UI_PASS',JSON.stringify({viewport,pages:9,realPngExamples:8,actualTenPrice:true,reversalTargets:true,legacyDeepLink:true}));
};
