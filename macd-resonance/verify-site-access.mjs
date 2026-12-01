import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import access from './lib/site-access.cjs';
import resources from './lib/analysis-resources.cjs';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const password = randomBytes(20).toString('hex');
const salt = randomBytes(16).toString('hex');
process.env.MACD_ACCESS_PASSWORD_HASH = `scrypt-v1$${salt}$${scryptSync(password, salt, 64).toString('hex')}`;
process.env.MACD_ACCESS_SESSION_SECRET = randomBytes(32).toString('base64url');
const originalHash = process.env.MACD_ACCESS_PASSWORD_HASH;
const handler = (await import('./api/access.js')).default;
const latest = (await import('./api/latest.js')).default;
const history = (await import('./api/history.js')).default;
const routes = JSON.parse(readFileSync('vercel.json')).routes;
const realFetch = globalThis.fetch;
let upstreamCalls = 0;
let analysisUpstream = 'ok';
let analysisBody = readFileSync('analysis-data.json', 'utf8');
globalThis.fetch = async (url, ...args) => {
  if (String(url).startsWith('https://raw.')) {
    upstreamCalls++;
    const name = new URL(url).pathname.split('/').pop();
    if (name === 'analysis-data.json' || name === 'analysis-forward-data.json') {
      if (analysisUpstream === 'unavailable' || (analysisUpstream === 'fallback' && String(url).includes('githubusercontent'))) return new Response('', { status: 503 });
      if (analysisUpstream === 'invalid') return new Response('{}');
      return new Response(name === 'analysis-data.json' ? analysisBody : readFileSync(name), { headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(readFileSync(resolve(name === 'analysis-forward-data.json' ? '.' : 'data', name)), { headers: { 'Content-Type': 'application/json' } });
  }
  return realFetch(url, ...args);
};

const server = createServer(async (req, res) => {
  res.status = value => { res.statusCode = value; return res; };
  res.json = value => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); return res; };
  res.send = value => { res.end(value); return res; };
  const url = new URL(req.url, 'http://localhost');
  const route = routes.find(r => new RegExp('^' + r.src + '$').test(url.pathname));
  const target = url.pathname.replace(new RegExp('^' + route.src + '$'), route.dest);
  const rewritten = new URL(target, url);
  req.query = Object.fromEntries([...url.searchParams, ...rewritten.searchParams]);
  let body = '';
  for await (const chunk of req) body += chunk;
  req.body = body;
  try {
    await (rewritten.pathname === '/api/latest' ? latest : rewritten.pathname === '/api/history' ? history : handler)(req, res);
  } catch (error) { res.statusCode = 500; res.end('Test handler failed'); console.error(error); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const get = (path, cookie, options = {}) => realFetch(origin + path, { redirect: 'manual', ...options, headers: { ...(cookie ? { cookie } : {}), ...options.headers } });
const login = (value, options = {}) => get('/_access/login', null, { method: 'POST', body: new URLSearchParams({ password: value, next: options.next || '/' }), headers: { Origin: options.origin || origin, 'x-vercel-forwarded-for': options.ip || 'test-user' } });

try {
  for (const path of ['/', '/index.html', '/replay', '/analysis', ...resources.pages.map(p => '/' + p)]) {
    const response = await get(path);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /name="password"/);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
  }
  for (const path of ['/api/latest', '/api/history?period=15', '/api/history?period=101', '/api/history?period=102', ...resources.staticFiles.filter(p => !p.endsWith('.html')).map(p => '/' + p), '/analysis-data.json', '/analysis-forward-data.json', '/index', '/index.html/', '/api/access?__path=index.html', '/lib/site-access.cjs', '/vercel.json']) {
    const response = await get(path);
    assert.equal(response.status, 401, path);
    assert.doesNotMatch(await response.text(), /buildLedger|MACD_ACCESS_|signalStats/);
  }
  assert.equal(upstreamCalls, 0, 'Unauthenticated requests must not fetch data');
  assert.equal((await login('wrong')).status, 401);
  assert.equal((await login(password, { origin: 'https://outside.example' })).status, 403);
  assert.equal((await get('/_access/login', null, { method: 'POST', body: 'password=x' })).status, 403);
  assert.equal((await get('/_access/login', null, { method: 'POST', body: '{}', headers: { Origin: origin, 'Content-Type': 'application/json' } })).status, 415);
  const lockedReplay = await (await get('/replay')).text();
  assert.match(lockedReplay, /name="next" value="\/replay"/);
  const unlockedReplay = await login(password, { next: '/replay' });
  assert.equal(unlockedReplay.headers.get('Location'), '/replay');
  const granted = await login(password, { next: '/analysis.html' });
  assert.equal(granted.status, 303);
  assert.equal(granted.headers.get('Location'), '/analysis.html');
  for (const file of resources.pages) {
    const direct = await login(password, { next: '/' + file });
    assert.equal(direct.headers.get('Location'), '/' + file, 'Return to requested analysis after login');
  }
  const cookieHeader = granted.headers.get('Set-Cookie');
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=604800']) assert(cookieHeader.includes(flag));
  const cookie = cookieHeader.split(';')[0];
  assert.deepEqual(Buffer.from(await (await get('/replay', cookie)).arrayBuffer()), readFileSync('index.html'));
  for (const path of ['/', '/index.html', ...resources.staticFiles.map(p => '/' + p), '/analysis-data.json','/analysis-forward-data.json']) {
    const response = await get(path, cookie);
    assert.equal(response.status, 200, path);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), readFileSync(path === '/' ? 'index.html' : path.slice(1)), path);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
  }
  for (const path of ['/api/latest', '/api/history?period=15', '/api/history?period=101', '/api/history?period=102']) {
    const response = await get(path, cookie);
    assert.equal(response.status, 200, path);
    assert.equal((await response.json()).data.length, 4, path);
  }
  assert.equal(upstreamCalls, 6, 'Four price archives and two research archives are loaded through authenticated routes');
  // A new collector snapshot must become visible without reloading the handler.
  const nextArchive = JSON.parse(analysisBody);
  nextArchive.asOf = '2026-11-25T15:30';
  analysisBody = JSON.stringify(nextArchive);
  assert.deepEqual(await (await get('/analysis-data.json', cookie)).json(), nextArchive);
  analysisUpstream = 'fallback';
  assert.equal((await get('/analysis-data.json', cookie)).status, 200);
  const analysisHead = await get('/analysis-data.json', cookie, { method: 'HEAD' });
  assert.equal(analysisHead.status, 200);
  assert.equal(await analysisHead.text(), '');
  assert.equal(analysisHead.headers.get('X-Analysis-As-Of'), nextArchive.asOf);
  for (const state of ['invalid', 'unavailable']) {
    analysisUpstream = state;
    assert.equal((await get('/analysis-forward-data.json', cookie)).status, 503);
    assert.equal((await get('/analysis-data.json', cookie)).status, 503, 'Do not silently serve stale bundled analysis');
  }
  analysisUpstream = 'ok';
  assert.equal((await get('/api/history?period=invalid', cookie)).status, 400);
  const head = await get('/', cookie, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal((await get('/vercel.json', cookie)).status, 404);
  assert.equal((await get('/lib/site-access.cjs', cookie)).status, 404);
  assert.equal((await get('/api/latest', cookie.slice(0, -1) + (cookie.endsWith('a') ? 'b' : 'a'))).status, 401);
  const request = { headers: { cookie } };
  assert(access.authenticated(request));
  assert(!access.authenticated(request, Date.now() + 8 * 86400000));
  process.env.MACD_ACCESS_PASSWORD_HASH = originalHash.replace(salt, randomBytes(16).toString('hex'));
  assert(!access.authenticated(request), 'Changing password invalidates existing sessions');
  process.env.MACD_ACCESS_PASSWORD_HASH = originalHash;
  for (let n = 0; n < 5; n++) assert.equal((await login('wrong', { ip: 'throttle-user' })).status, 401);
  const limited = await login(password, { ip: 'throttle-user' });
  assert.equal(limited.status, 429);
  assert(Number(limited.headers.get('Retry-After')) > 0);
  assert.equal((await login(password, { next: 'https://outside.example' })).headers.get('Location'), '/');
  const logout = await get('/_access/logout', cookie, { method: 'POST', headers: { Origin: origin } });
  assert.equal(logout.status, 303);
  assert.match(logout.headers.get('Set-Cookie'), /Max-Age=0/);
  delete process.env.MACD_ACCESS_SESSION_SECRET;
  assert.equal((await get('/')).status, 503);
  assert.equal((await get('/api/latest', cookie)).status, 401);
  console.log('PASS: password gate, assets, APIs, cookies, expiry, rotation, origin checks, throttling and fail-closed configuration');
} finally {
  globalThis.fetch = realFetch;
  await new Promise(resolve => server.close(resolve));
}
