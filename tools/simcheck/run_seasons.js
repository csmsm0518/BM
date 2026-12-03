// 시즌을 N번 기본 선택(제안대로)으로 돌리며 시간·멈춤·저장 크기를 적고, 정규시즌 끝 상태를 TAG_rsK.json으로 남긴다.
// 실행: OUT=simcheck-out node tools/simcheck/run_seasons.js 3 <시작 상태 파일|new> chk
const { open, buttons, longTasks, saveSize } = require('./lib');
const path = require('path');
const ROOT = path.resolve(process.env.BM_ROOT || path.join(__dirname, '..', '..'));
const S = path.resolve(process.env.OUT || 'simcheck-out') + '/'; require('fs').mkdirSync(S, { recursive: true });
const N = Number(process.argv[2] || 3), START = process.argv[3] || 'state_end.json', TAG = process.argv[4] || 'multi';
async function dateText(p) { return p.$eval('body', b => (b.innerText.match(/20\d\d년 \d+월 \d+일 \([^)]\)/) || [''])[0]); }
async function idle(p) { for (let i = 0; i < 1200; i++) { await p.waitForTimeout(250); const busy = await p.$eval('body', b => /진행 중|멈추기|중단|계산 중/.test(b.innerText)); if (!busy && i > 1) return; } }
(async () => {
  const { b, ctx, p, errs } = await open(ROOT, START === 'new' ? {} : { storageState: S + START });
  await p.waitForTimeout(500);
  if (START === 'new') {                       // 새 게임: 구단 고르기 → 개막 전망 끝까지 기다림 → TEAM번째 구단(기본 10) 부임
    await p.getByText('구단 고르기').click();
    await p.waitForFunction(() => !document.body.innerText.includes('개막 전망 계산 중'), null, { timeout: 180000 });
    await p.getByRole('button', { name: '고르기', exact: true }).nth(Number(process.env.TEAM || 10) - 1).click();
    const go = (await buttons(p)).find((x) => /감독으로 부임$/.test(x));
    await p.getByRole('button', { name: go, exact: true }).click(); await p.waitForTimeout(1500);
  }
  const t0 = Date.now(); let seasons = 0, lastYear = null, steps = 0, stuck = 0, prevDate = '';
  while (seasons < N && steps < 400) {
    steps++;
    const btns = await buttons(p); let clicked = null;
    for (const want of ['끝까지', '모두 제안대로', '개막 준비까지 맡기기']) if (btns.includes(want)) { clicked = want; break; }
    if (!clicked) clicked = btns.find(x => /^계속/.test(x)) || btns.find(x => /제안대로/.test(x));
    if (!clicked) { console.log('STUCK no button at', await dateText(p), JSON.stringify(btns).slice(0, 600)); break; }
    const ts = Date.now();
    await p.getByRole('button', { name: clicked, exact: true }).first().click();
    await idle(p);
    const d = await dateText(p); const lt = await longTasks(p); const mx = Math.max(0, ...lt.map(x => x[1]));
    const sz = await saveSize(p);
    const yr = Number((d.match(/^(\d{4})/) || [])[1]);
    if (Date.now() - ts > 1500 || mx > 300) console.log(`step ${steps} [${clicked}] -> ${d} ${Date.now() - ts}ms freeze ${mx}ms save ${JSON.stringify(sz)}`);
    if (d === prevDate && clicked !== '모두 제안대로') { if (++stuck > 6) { console.log('STUCK same date', d, JSON.stringify(btns).slice(0, 800)); break; } } else stuck = 0;
    prevDate = d;
    if (clicked === '끝까지') { await ctx.storageState({ path: S + TAG + '_rs' + (seasons + 1) + '.json' }); }
    if (/계속 → 겨울/.test(clicked)) { seasons++; console.log(`== season done #${seasons} at ${d}, save ${JSON.stringify(sz)}`); await ctx.storageState({ path: S + `${TAG}_${seasons}.json` }); }
    lastYear = yr;
  }
  console.log('total ms', Date.now() - t0, 'steps', steps);
  console.log('ERR', errs.join('\n') || 'none');
  await b.close();
})();
