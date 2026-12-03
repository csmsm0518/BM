// Chromium에서 saveStore.js를 실제 IndexedDB로 시험(옮겨 오기·백업·묶어 저장·큰 저장 시간).
// 실행: node tools/perf/saveStore.browser-test.cjs [실제 저장 JSON 파일(선택)]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const big = process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') : JSON.stringify({ x: Array.from({ length: 40000 }, (_, i) => ({ i, s: '편지 ' + i })) });
  const b = await chromium.launch(); const ctx = await b.newContext();
  await ctx.route('http://t.local/**', (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === '/saveStore.js') return r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(__dirname, 'saveStore.js')) });
    r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>t</title>' });
  });
  const p = await ctx.newPage(); await p.goto('http://t.local/');
  const res = await p.evaluate(async (big) => {
    const { createSaveStore } = await import('/saveStore.js');
    const out = {};
    localStorage.setItem('baseball-manager-save-v1', '{"legacy":true}');
    const s = createSaveStore({ debounceMs: 50 });
    out.migrated = await s.load();                                    // 예전 localStorage → IndexedDB
    out.legacyKept = localStorage.getItem('baseball-manager-save-v1');
    await s.save('{"day":1}'); await s.save('{"day":2}', { backup: true });
    out.main = await s.load(); out.backup = await s.load('backup');
    let calls = 0; for (let i = 0; i < 20; i++) s.schedule(() => { calls++; return `{"n":${i}}`; });
    await new Promise((ok) => setTimeout(ok, 150)); out.debouncedCalls = calls; out.afterSchedule = await s.load();
    let longest = 0; const obs = new PerformanceObserver((l) => { for (const e of l.getEntries()) longest = Math.max(longest, e.duration); }); obs.observe({ type: 'longtask' });
    const t = performance.now(); const r = await s.save(big); out.bigMs = Math.round(performance.now() - t); out.bigChars = r.chars; out.bigBytes = r.bytes;
    const t2 = performance.now(); const back = await s.load(); out.loadMs = Math.round(performance.now() - t2); out.roundTrip = back === big;
    await new Promise((ok) => setTimeout(ok, 50)); out.longestTaskMs = Math.round(longest);
    return out;
  }, big);
  console.log(JSON.stringify(res, null, 1));
  const ok = res.migrated === '{"legacy":true}' && res.legacyKept === '{"legacy":true}' && res.main === '{"day":2}' && res.backup === '{"day":1}' && res.debouncedCalls === 1 && res.afterSchedule === '{"n":19}' && res.roundTrip;
  console.log(ok ? 'PASS' : 'FAIL'); await b.close(); process.exit(ok ? 0 : 1);
})();
