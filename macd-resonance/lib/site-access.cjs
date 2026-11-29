const { createHmac, randomBytes, scrypt: derive, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');

const scrypt = promisify(derive);
const COOKIE = '__Host-macd-access';
const TTL = 7 * 24 * 60 * 60;
const failures = new Map();

function settings() {
  const hash = process.env.MACD_ACCESS_PASSWORD_HASH || '';
  const key = process.env.MACD_ACCESS_SESSION_SECRET || '';
  const match = /^scrypt-v1\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(hash);
  return match && key.length >= 43 ? { hash, key, salt: match[1], digest: match[2] } : null;
}

function headers(res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('Vary', 'Cookie');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
}

function signature(value, config) {
  return createHmac('sha256', config.key).update(config.hash + '\n' + value).digest('base64url');
}

function equal(a, b) {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function authenticated(req, now = Date.now()) {
  const config = settings();
  if (!config) return false;
  const cookies = String(req.headers.cookie || '').split(';').map(s => s.trim());
  const token = cookies.find(s => s.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) || '';
  const match = /^(\d{10})\.([a-f0-9]{32})\.([\w-]{43})$/.exec(token);
  if (!match) return false;
  const expiry = Number(match[1]), seconds = Math.floor(now / 1000);
  return expiry > seconds && expiry <= seconds + TTL && equal(match[3], signature(match[1] + '.' + match[2], config));
}

function authorize(req, res) {
  headers(res);
  if (authenticated(req)) return true;
  res.status(401).json({ error: '请先输入访问密码', login: '/' });
  return false;
}

function sessionCookie(now = Date.now()) {
  const config = settings();
  if (!config) throw Error('Access settings missing');
  const value = Math.floor(now / 1000) + TTL + '.' + randomBytes(16).toString('hex');
  return `${COOKIE}=${value}.${signature(value, config)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${TTL}`;
}

function clearCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

async function checkPassword(value) {
  const config = settings();
  if (!config || typeof value !== 'string' || value.length > 256) return false;
  const digest = await scrypt(value, config.salt, 64, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(digest, Buffer.from(config.digest, 'hex'));
}

// Best-effort per-instance throttle. Vercel's infrastructure also applies its
// platform firewall; this is not a global, persistent rate-limit database.
function clientKey(req) {
  const ip = String(req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  return createHmac('sha256', settings()?.key || 'unconfigured').update(ip).digest('hex');
}

function retryAfter(req, now = Date.now()) {
  const record = failures.get(clientKey(req));
  return record && record.until > now ? Math.ceil((record.until - now) / 1000) : 0;
}

function recordFailure(req, now = Date.now()) {
  for (const [key, value] of failures) if (value.reset < now) failures.delete(key);
  if (failures.size > 10000) failures.delete(failures.keys().next().value);
  const key = clientKey(req), previous = failures.get(key);
  const count = (previous?.reset > now ? previous.count : 0) + 1;
  failures.set(key, { count, until: count >= 5 ? now + 60000 : 0, reset: now + 15 * 60000 });
}

function resetFailures(req) { failures.delete(clientKey(req)); }

function safeNext(value) {
  if (value === '/replay') return '/replay';
  if (value === '/analysis') return '/analysis.html';
  return require('./analysis-resources.cjs').pages.some(page => value === '/' + page) ? value : '/';
}

function sameOrigin(req) {
  if (req.headers['sec-fetch-site'] === 'cross-site') return false;
  const origin = req.headers.origin;
  if (!origin) return false;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

function loginPage(next = '/', message = '') {
  // All substitutions below come from a fixed allowlist or server messages.
  next = safeNext(next);
  const messages = {
    wrong: '密码不正确，请重新输入。',
    limited: '尝试次数较多，请稍后再试。',
    unavailable: '访问服务暂不可用，请稍后重试。',
    invalid: '请求已失效，请重新输入。'
  };
  const notice = messages[message] || '';
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#123a38"><title>访问验证 | 四指共振</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100svh;display:grid;grid-template-rows:auto 1fr;background:#f2f5f2;color:#162f31;font:16px/1.6 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
  .mast{background:#123a38;color:white;padding:14px clamp(16px,3vw,42px);display:flex;align-items:center;gap:10px;font-weight:720;font-size:19px}
  .bars{display:inline-flex;align-items:center;gap:3px;width:29px;height:28px;color:#adedc9}
  .bars i{position:relative;width:4px;height:9px;background:currentColor;border-radius:1px}.bars i::after{content:"";position:absolute;inset:-3px auto -3px 1.5px;width:1px;background:currentColor}
  .bars i:first-child{transform:translateY(3px)}.bars i:nth-child(2){height:13px;transform:translateY(-2px)}.bars i:last-child{transform:translateY(-5px)}
  main{align-self:center;justify-self:center;width:min(420px,calc(100% - 32px));margin-block:30px clamp(30px,12vh,120px);padding:clamp(24px,4vw,38px);border:1px solid #bbcdc5;border-top:4px solid #226454;border-radius:12px;background:white}
  h1{font-size:30px;line-height:1.28;letter-spacing:-.04em;margin:0 0 24px}label{display:block;font-size:15px;font-weight:650;margin-bottom:7px}
  input,button{width:100%;min-height:48px;border-radius:6px;font:inherit}input{padding:10px 12px;border:1px solid #9aada6;color:#162f31;background:white}
  button{margin-top:16px;border:0;background:#123a38;color:white;font-weight:650;cursor:pointer}button:hover{background:#21554a}
  :focus-visible{outline:3px solid #075db0;outline-offset:3px}.notice{color:#a42d3c;font-size:14px;margin:8px 0 0}.notice:empty{display:none}.hint{color:#52696d;font-size:13px;margin:13px 0 0;text-align:center}
</style></head><body>
<header class="mast"><span class="bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>四指共振</header>
<main><h1>访问验证</h1><form method="post" action="/_access/login"><input type="hidden" name="next" value="${next}">
<label for="password">访问密码</label><input id="password" name="password" type="password" autocomplete="current-password" maxlength="256" required autofocus aria-describedby="notice">
<p id="notice" class="notice" role="alert">${notice}</p><button type="submit">进入看板</button></form><p class="hint">此设备验证后 7 天内免输密码</p></main></body></html>`;
}

module.exports = { settings, headers, authenticated, authorize, sessionCookie, clearCookie, checkPassword, retryAfter, recordFailure, resetFailures, safeNext, sameOrigin, loginPage };
