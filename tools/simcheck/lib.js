// 빌드된 게임(index.html·assets·data)을 로컬 파일로 띄우는 도우미. 서버 없이 Playwright가 직접 응답한다.
// Shared helpers: open the BM build from local files with timing/long-task instrumentation.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
async function open(ROOT, opts = {}) {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, ...(opts.storageState ? { storageState: opts.storageState } : {}) });
  await ctx.route('http://bm.local/**', r => {
    const u = new URL(r.request().url()); const f = path.join(ROOT, decodeURIComponent(u.pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: 'nf' });
    r.fulfill({ status: 200, contentType: types[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  await ctx.addInitScript(() => {
    window.__lt = [];
    try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
  await p.goto('http://bm.local/index.html', { waitUntil: 'load' });
  await p.waitForFunction(() => !document.body.innerText.includes('불러오는 중'), null, { timeout: 30000 }).catch(() => {});
  return { b, ctx, p, errs };
}
async function buttons(p) {
  return p.$$eval('button, a, [role=button], [role=tab]', els => els.filter(e => e.offsetParent).map(e => (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ')).filter(Boolean));
}
async function longTasks(p, reset = true) { const lt = await p.evaluate(r => { const x = window.__lt; if (r) window.__lt = []; return x; }, reset); return lt; }
async function saveSize(p) { return p.evaluate(() => { let o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k).length; } return o; }); }
module.exports = { open, buttons, longTasks, saveSize };
