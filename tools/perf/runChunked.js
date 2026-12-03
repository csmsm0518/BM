// 긴 시뮬레이션 반복(「끝까지」 등)을 화면을 멈추지 않게 잘라 돌리는 도우미.
// step()을 budgetMs 동안 반복하고, 그 뒤 브라우저에 한 번 양보한다(입력·그리기 처리). 취소·진행 표시 지원.

/** 브라우저에 양보: scheduler.yield가 있으면 그것, 없으면 MessageChannel(setTimeout 4ms 지연 없음) */
export function yieldToBrowser() {
  const s = globalThis.scheduler;
  if (s && typeof s.yield === 'function') return s.yield();
  if (typeof MessageChannel === 'function') return new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); });
  return new Promise((ok) => setTimeout(ok, 0));
}

/**
 * @param {() => boolean} step 하루(또는 한 단위) 진행. 더 할 것이 없으면 false
 * @param {{ budgetMs?: number, signal?: AbortSignal, onProgress?: (n: number) => void, yieldFn?: () => Promise<void>, now?: () => number }} [opt]
 * @returns {Promise<{ steps: number, cancelled: boolean, slices: number }>}
 */
export async function runChunked(step, opt = {}) {
  const budget = opt.budgetMs ?? 12, now = opt.now ?? (() => performance.now()), y = opt.yieldFn ?? yieldToBrowser;
  let steps = 0, slices = 0;
  for (;;) {
    const t0 = now(); slices++;
    do {
      if (opt.signal?.aborted) return { steps, cancelled: true, slices };
      if (!step()) { opt.onProgress?.(steps); return { steps, cancelled: false, slices }; }
      steps++;
    } while (now() - t0 < budget);
    opt.onProgress?.(steps);
    await y();
  }
}
