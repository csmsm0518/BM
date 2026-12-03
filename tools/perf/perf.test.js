import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzip, gunzip } from './saveStore.js';
import { runChunked } from './runChunked.js';

test('gzip 왕복, 한글·큰 JSON', async () => {
  const s = JSON.stringify({ letters: Array.from({ length: 2000 }, (_, i) => ({ id: i, t: `${i}번째 편지 — 운영팀장 보고` })) });
  const z = await gzip(s);
  assert.ok(z.byteLength < s.length / 4);
  assert.equal(await gunzip(z), s);
});

test('runChunked: 예산마다 양보, 모두 실행, 진행 알림', async () => {
  let t = 0, n = 0, yields = 0; const progress = [];
  const r = await runChunked(() => { t += 3; return ++n < 100; }, { budgetMs: 12, now: () => t, yieldFn: async () => { yields++; }, onProgress: (k) => progress.push(k) });
  assert.equal(n, 100); assert.equal(r.steps, 99); assert.equal(r.cancelled, false);
  assert.ok(yields >= 20 && yields <= 30, `yields ${yields}`);
  assert.equal(progress.at(-1), 99);
});

test('runChunked: 취소하면 그 자리에서 멈춤', async () => {
  const ac = new AbortController(); let n = 0;
  const r = await runChunked(() => { if (++n === 50) ac.abort(); return true; }, { budgetMs: 1e9, signal: ac.signal, yieldFn: async () => {} });
  assert.equal(r.cancelled, true); assert.equal(n, 50);
});
