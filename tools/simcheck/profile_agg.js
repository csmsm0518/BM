// .cpuprofile 집계: 함수별 자기 시간·포함 시간. 실행: node tools/simcheck/profile_agg.js prof.cpuprofile
// Aggregate a .cpuprofile: self time and inclusive time per function (name@file:line:col).
const fs = require('fs');
const prof = JSON.parse(fs.readFileSync(process.argv[2]));
const nodes = new Map(prof.nodes.map(n => [n.id, n]));
const self = new Map(); const dt = prof.timeDeltas; let total = 0;
const parent = new Map(); for (const n of prof.nodes) for (const c of n.children || []) parent.set(c, n.id);
const key = n => { const f = n.callFrame; return `${f.functionName || '(anon)'}@${(f.url.split('/').pop() || f.url)}:${f.lineNumber}:${f.columnNumber}`; };
const incl = new Map();
prof.samples.forEach((id, i) => {
  const d = (dt[i + 1] ?? dt[i]) / 1000; total += d;
  const n = nodes.get(id); self.set(key(n), (self.get(key(n)) || 0) + d);
  const seen = new Set(); let cur = id;
  while (cur != null) { const k = key(nodes.get(cur)); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) || 0) + d); } cur = parent.get(cur); }
});
const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${v.toFixed(0).padStart(6)}ms ${(100 * v / total).toFixed(1).padStart(5)}%  ${k}`).join('\n');
console.log('total', total.toFixed(0), 'ms\n--- SELF ---\n' + top(self, Number(process.argv[3] || 25)) + '\n--- INCLUSIVE ---\n' + top(incl, Number(process.argv[4] || 35)));
