// One runtime inventory for authenticated serving, deployment and acceptance.
const catalog=require('../analysis-app.js');
const pages=['analysis.html',...catalog.map(p=>p.href)];
const staticFiles=[...pages,'analysis.css','workspace.css','analysis-app.js','analysis-metrics.js','analysis-patterns.js','analysis-nine.js','analysis-nine-charts.js','analysis-trades.js','analysis-early.js','analysis-early-view.js','analysis-research-charts.js','analysis-macd.js','analysis-forward.js','analysis-forward-view.js','analysis-second.js','analysis-reentry.js','analysis-holding.js','analysis-holding-data.json','analysis-execution-log.js'];
const runtimeFiles=['index.html',...staticFiles,'analysis-data.json','analysis-forward-data.json','api/access.js','lib/site-access.cjs','lib/analysis-resources.cjs','api/latest.js','api/history.js','vercel.json'];
module.exports={pages,staticFiles,runtimeFiles};
