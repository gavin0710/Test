"use strict";
const assert=require('node:assert/strict'),path=require('node:path'),model=require('./analysis-early'),metrics=require('./analysis-metrics');
module.exports=async function verifyPrimary(page,viewport){
 const press=l=>viewport.width<600?l.tap():l.click(),base=new URL(page.url()).origin;
 const ready=()=>page.locator('#dashboard').waitFor();
 const chartReady=()=>page.waitForFunction(()=>document.querySelector('#early-chart').dataset.ready==='true');
 const archive=page.waitForResponse(r=>new URL(r.url()).pathname==='/analysis-data.json');
 await press(page.locator('.analysis-link[href="./analysis-early.html"]'));await ready();
 const data=await(await archive).json();
 const signed=v=>v===null?'—':(v>0?'+':'')+v.toFixed(2);
 const rate=v=>v===null?'—':(v*100).toFixed(1)+'%';
 const move=v=>v===null?'—':signed(v)+'%';
 async function verify(options={}){
  const opts={period:'D',...options},s=model.compare(model.evaluate(data,opts));
  const verdict=page.locator('#early-verdict');
  if(!Object.keys(options).length){
   const published=require('./analysis-forward-data.json').reference.scopes.all.published.summary.plans;
   assert.equal(Number(await verdict.getAttribute('data-published-base')),published.base.opportunity);
   assert.equal(Number(await verdict.getAttribute('data-published-any')),published.any.opportunity);
   assert.equal(await verdict.locator('strong').textContent(),'更差');
   assert((await verdict.textContent()).includes('当前完整归档含发布前行情'));
  }else{
   const delta=s.allCombined.perOpportunity-s.allStandard.perOpportunity;
   const label=!s.allCombined.trades&&!s.allStandard.trades?'待验证':Math.abs(delta)<=1e-10?'持平':delta>0?'更好':'更差';
   assert.equal(await verdict.locator('strong').textContent(),label);
  }
  assert.equal(await page.locator('#early-summary').textContent(),s.paired+' 笔配对交易');
  for(const [k,p] of [['standard',s.standard],['combined',s.combined]]){
   const row=page.locator('[data-pair="'+k+'"]');
   assert.deepEqual(await row.locator('strong').allTextContents(),[rate(p.winRate),move(p.mean)]);
   assert((await row.locator('small').textContent()).includes(p.wins+' / '+p.trades));
  }
  assert.deepEqual(await page.locator('[data-pair="difference"] td').allTextContents(),[signed(s.winDelta),signed(s.meanDelta)]);
  for(const [k,p] of [['standard',s.allStandard],['combined',s.allCombined]]){
   assert.deepEqual(await page.locator('[data-strategy="'+k+'"] td').allTextContents(),[p.wins+' / '+p.trades,rate(p.winRate),move(p.mean),move(p.perOpportunity)]);
  }
  assert((await page.locator('#early-resolved').textContent()).includes(s.pending+' 次未决'));
  assert((await page.locator('#early-extra').textContent()).includes(s.extra.trades+' 笔'));
 }
 assert.equal(await page.locator('#analysis-nav a').count(),3);
 assert.equal(await page.locator('#research-horizon').count(),0);
 assert.equal(await page.locator('#early-periods tr').count(),6);
 await verify();await chartReady();
 const rows=model.evaluate(data,{period:'D'});
 async function selected(){const id=await page.locator('#early-chart').getAttribute('data-sample');return rows.find(r=>r.id===id);}
 assert((await selected()).paired);
 assert.equal(await page.locator('#early-chart img').count(),1);
 await page.locator('#early-example-type').selectOption('failed');await chartReady();
 const failed=await selected();
 assert(failed.failed&&failed.plans.combined.exit);
 assert((await page.locator('[data-case-plan="combined"]').textContent()).includes(failed.plans.combined.exit[1].toFixed(2)));
 assert((await page.locator('[data-case-plan="standard"]').textContent()).includes('空仓'));
 await press(page.locator('#early-zoom'));assert(await page.locator('#research-dialog').isVisible());assert((await page.locator('#research-dialog-chart').textContent()).includes('退出开盘'));
 await press(page.locator('#research-dialog-close'));
 const downloading=page.waitForEvent('download');await press(page.locator('#early-download'));assert((await downloading).suggestedFilename().endsWith('.png'));
 await page.locator('#research-cohort').selectOption('nine');await verify({cohort:'nine'});
 await press(page.locator('#early-period-panel>summary'));await press(page.locator('#early-periods [data-early-period="60"]'));await verify({period:'60',cohort:'nine'});
 await press(page.locator('.condition-fold>summary'));
 await page.locator('#research-higher').selectOption('up');await page.locator('#research-resonance').selectOption('two');
 await page.locator('#scope').selectOption('four');await page.locator('#index').selectOption('0');await page.locator('#research-period').selectOption('120');
 await verify({period:'120',cohort:'nine',scope:'four',index:0,higher:'up',resonance:'two'});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.goto(base+'/analysis-early.html?n=5');await ready();await verify();
 assert(!new URL(page.url()).searchParams.has('n'),'Old horizon links open the lifecycle study');
 await press(page.locator('#early-records-panel>summary'));await press(page.locator('#early-next'));assert((await page.locator('#early-page').textContent()).startsWith('2 / '));
 const record=page.locator('#early-records [data-early-case]').first();
 const chosen=await record.getAttribute('data-early-case');await press(record);await chartReady();
 assert.equal(await page.locator('#early-example-type').inputValue(),'record');assert.equal(await page.locator('#early-chart').getAttribute('data-sample'),chosen);
 if(viewport.width<600){
  await page.setViewportSize({width:320,height:730});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert(await page.locator('.paired-results :is(th,td)').evaluateAll(cells=>cells.every(e=>e.scrollWidth<=e.clientWidth+1)));
  await page.setViewportSize(viewport);
 }
 if(process.env.MACD_SCREENSHOT_DIR){
  await page.screenshot({path:path.join(process.env.MACD_SCREENSHOT_DIR,`early-${viewport.width}.png`),fullPage:true});
  await page.locator('#early-case').screenshot({path:path.join(process.env.MACD_SCREENSHOT_DIR,`early-case-${viewport.width}.png`)});
 }
 await page.goto(base+'/analysis-macd.html?n=20');await ready();assert(!new URL(page.url()).searchParams.has('n'));
 assert.equal(await page.locator('#research-horizon, #macd-direction').count(),0);
 const keys=new Set(model.observations(data).filter(r=>r.formed!==null).map(r=>r.period+':'+r.index+':'+r.formed));
 const baseline=metrics.evaluate(data,{mode:'trade',index:'all',scope:'all'}).filter(r=>r.period==='D'&&keys.has(r.period+':'+r.index+':'+r.barIndex));
 assert.equal(await page.locator('#macd-metrics strong').first().textContent(),rate(metrics.summarize(baseline).rate));
 await press(page.locator('#macd-periods [data-macd-period="60"]'));assert(await page.locator('#macd-records-panel').evaluate(e=>e.open));
 await page.goto(base+'/analysis.html');await ready();
 console.log('PRIMARY_RESEARCH_UI_PASS',JSON.stringify({viewport,pairedExits:true,failedSetups:true,closedTradeWinRate:true,conditions:true,charts:true}));return data;
};
