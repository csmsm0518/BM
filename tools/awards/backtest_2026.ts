// 실제 2026 KBO 기록(data/kbo2026.json)에 시상 기준을 적용해 보는 시험.
// 자료에 WAR·포지션별 수비 이닝이 없어서 근사한다(아래 주석). 게임 안에서는 게임 WAR·실제 수비 이닝을 쓴다.
// 실행: node tools/awards/backtest_2026.ts [data/kbo2026.json]
import { readFileSync } from 'node:fs';
import { goldenGlove, mvp, roy, rookieEligible, titles, TITLE_KO, type BatLine, type DefPos, type PitLine, type PlayerSeason, type TeamSeason } from './awards.ts';

const D = JSON.parse(readFileSync(process.argv[2] ?? new URL('../../data/kbo2026.json', import.meta.url), 'utf8')).files;
const Y = 2026, RPW = 10;
const LB = D.leagueTotals.league.batting[Y].default, LP = D.leagueTotals.league.pitching[Y].default;
const players = new Map<string, any>(D.players.map((p: any) => [p.kbo_id, p]));
const ratings = new Map<string, any>(D.ratings.ratings.map((r: any) => [r.kbo_id, r]));

// ---- 구장 보정(홈 경기 절반만 반영)
const stadium = new Map<string, number>(D.stadiums.map((s: any) => [s.id, s.park_factor?.runs ?? 1]));
const teamPF = new Map<string, number>(D.teams.map((t: any) => [t.id, stadium.get(t.stadium_id) ?? 1]));

// ---- 선수별 2026 1군 합계(팀은 가장 많이 뛴 팀)
const sumRows = (rows: any[], keys: string[]) => Object.fromEntries(keys.map((k) => [k, rows.reduce((a, r) => a + (r[k] ?? 0), 0)]));
const group = (rows: any[]) => { const m = new Map<string, any[]>(); for (const r of rows) (m.get(r.kbo_id) ?? m.set(r.kbo_id, []).get(r.kbo_id)!).push(r); return m; };
const bat26 = group(D.batting.filter((r: any) => r.season === Y && r.level === 'KBO'));
const pit26 = group(D.pitching.filter((r: any) => r.season === Y && r.level === 'KBO'));
const BK = ['g', 'pa', 'ab', 'r', 'h', 'd2', 'd3', 'hr', 'rbi', 'sb', 'cs', 'bb', 'hbp', 'so', 'sf'];
const PK = ['g', 'gs', 'ip_outs', 'w', 'l', 'sv', 'hld', 'so', 'bb', 'hbp', 'hr', 'h', 'r', 'er', 'tbf'];

// ---- 리그 상수
const W = { bb: 0.69, hbp: 0.72, s: 0.89, d: 1.27, t: 1.62, hr: 2.1 };   // 게임의 wOBA 가중치
const woba = (b: any) => (W.bb * b.bb + W.hbp * b.hbp + W.s * (b.h - b.d2 - b.d3 - b.hr) + W.d * b.d2 + W.t * b.d3 + W.hr * b.hr) / Math.max(1, b.ab + b.bb + b.hbp + b.sf);
const lgB = { bb: LB.BB, hbp: LB.HP, h: LB.H, d2: LB['2B'], d3: LB['3B'], hr: LB.HR, ab: LB.AB, sf: LB.SF };
const lgWoba = woba(lgB), lgObp = (LB.H + LB.BB + LB.HP) / (LB.AB + LB.BB + LB.HP + LB.SF), scale = lgWoba / lgObp;
const lgRpa = LB.R / LB.PA, outs = LP.IP_outs ?? Math.round(Math.floor(LP.IP) * 3 + (LP.IP % 1) * 10), lgRperOut = LB.R / outs;
const lgIP = outs / 3, lgRA9 = (LP.R * 9) / lgIP, lgFIPraw = (13 * LP.HR + 3 * (LP.BB + LP.HP) - 2 * LP.SO) / lgIP;
const POSADJ: Record<string, number> = { C: 12.5, SS: 7.5, '2B': 3, CF: 2.5, '3B': 2, LF: -7.5, RF: -7.5, '1B': -12.5, DH: -17.5 };

function primaryPos(id: string): DefPos | 'DH' | null {
  const r = ratings.get(id), p = players.get(id);
  const v = r?.value?.pos as string | undefined;
  if (v && v in POSADJ) return v as DefPos | 'DH';
  const def: Record<string, number> = r?.defense ?? {};
  const pick = (ks: string[]) => ks.sort((a, b) => (def[b] ?? 0) - (def[a] ?? 0))[0] as DefPos;
  const g = v ?? p?.pos_primary;
  if (g === '포수') return 'C';
  if (g === '내야수') return pick(['SS', '2B', '3B', '1B']);
  if (g === '외야수') return pick(['CF', 'LF', 'RF']);
  return null;
}

// ---- 타자 근사 WAR: 타격(wOBA) + 구장 + 주루(도루) + 포지션 + 대체 수준. 수비 득점은 자료가 없어 0.
type BatRow = { id: string; team: string; b: BatLine; pos: DefPos | 'DH' | null; runs: number; off: number };
const batRows: BatRow[] = [];
for (const [id, rows] of bat26) {
  const s = sumRows(rows, BK) as any; if (!s.pa) continue;
  const team = rows.sort((a, b) => b.pa - a.pa)[0].team_id;
  const bat = (woba(s) - lgWoba) / scale * s.pa;
  const park = -((teamPF.get(team) ?? 1) - 1) / 2 * lgRpa * s.pa;
  const bsr = 0.2 * s.sb - (2 * lgRperOut + 0.075) * s.cs;
  const pos = primaryPos(id);
  const posR = (POSADJ[pos ?? 'DH'] ?? 0) * s.pa / 600;
  batRows.push({ id, team, b: s, pos, runs: bat + park + bsr + posR, off: bat + park + bsr });
}
// 대체 수준: 리그 타자 WAR 합이 스탯티즈 2026 타자 WAR 합과 같도록
const replPa = (LB.WAR * RPW - batRows.reduce((a, r) => a + r.runs, 0)) / batRows.reduce((a, r) => a + r.b.pa, 0);

// ---- 투수 근사 WAR: FIP 80% + 실점 20%(게임과 같은 비율), 구장, 선발/구원 대체 수준, 구원 중요도
type PitRow = { id: string; team: string; p: PitLine; ip: number; sp: boolean; ra: number; li: number };
const pitRows: PitRow[] = [];
for (const [id, rows] of pit26) {
  const s = sumRows(rows, PK) as any; if (!s.ip_outs) continue;
  const team = rows.sort((a, b) => b.ip_outs - a.ip_outs)[0].team_id, ip = s.ip_outs / 3;
  const fip = (13 * s.hr + 3 * (s.bb + s.hbp) - 2 * s.so) / ip - lgFIPraw + lgRA9;
  const ra = 0.8 * fip + 0.2 * (s.r * 9 / ip) - ((teamPF.get(team) ?? 1) - 1) / 2 * lgRA9;
  const sp = (s.gs ?? 0) >= s.g / 2;
  const li = sp ? 1 : 1 + 0.8 * Math.min(1, (s.sv + s.hld) / 20);
  pitRows.push({ id, team, p: { ...s, outs: s.ip_outs, bf: s.tbf, gs: s.gs ?? 0 }, ip, sp, ra, li });
}
// 대체 실점률: 선발 lgRA9*(1+k), 구원 lgRA9*(1+k/2). 리그 투수 WAR 합 = 스탯티즈 2026 투수 WAR 합이 되게 k를 푼다.
const pitRuns = (r: PitRow, k: number) => ((lgRA9 * (1 + (r.sp ? k : k / 2)) - r.ra) / 9) * r.ip * (1 + r.li) / 2;
let lo = -1, hi = 2; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; (pitRows.reduce((a, r) => a + pitRuns(r, m), 0) / RPW > LP.WAR ? (hi = m) : (lo = m)); }
const kRepl = (lo + hi) / 2;

// ---- PlayerSeason 만들기
const byId = new Map<string, PlayerSeason>();
const name = (id: string) => players.get(id)?.name_ko ?? id;
for (const r of batRows) {
  const war = (r.runs + replPa * r.b.pa) / RPW, off = (r.off + replPa * r.b.pa) / RPW;
  const inn = r.b.pa * 2.1;      // 수비 이닝 근사: 600타석 주전 ≈ 1,250이닝
  byId.set(r.id, { id: r.id, name: name(r.id), team: r.team, bat: r.b, war, warOff: off, posInn: r.pos && r.pos !== 'DH' ? { [r.pos]: inn } : {}, dhPa: r.pos === 'DH' ? r.b.pa : 0 });
}
for (const r of pitRows) {
  const w = pitRuns(r, kRepl) / RPW, prev = byId.get(r.id);
  if (prev) { prev.pit = r.p; prev.warPit = w; prev.war += w; } else byId.set(r.id, { id: r.id, name: name(r.id), team: r.team, pit: r.p, war: w, warPit: w });
}
// 신인왕 자격: 입단 5년 이내, 2023~2025 1군 60타석·30이닝 이하(2022년 이전 기록은 자료에 없음), 외국인 제외
const prior = (rows: any[], id: string, k: string) => rows.filter((r: any) => r.kbo_id === id && r.level === 'KBO' && r.season < Y).reduce((a: number, r: any) => a + (r[k] ?? 0), 0);
for (const p of byId.values()) {
  const pl = players.get(p.id);
  p.rookie = !!pl && rookieEligible({ season: Y, entryYear: pl.entry_year ?? 0, priorPa: prior(D.batting, p.id, 'pa'), priorOuts: prior(D.pitching, p.id, 'ip_outs'), foreign: !!pl.foreign_type });
}
// ---- 팀: 승패 = 투수 승패 합, 득점 = 타자 득점 합, 실점 = 투수 실점 합, 순위 = 자료의 2026 최종 순위
const teams: TeamSeason[] = D.teams.map((t: any) => {
  const ps = [...pit26.values()].flat().filter((r: any) => r.team_id === t.id), bs = [...bat26.values()].flat().filter((r: any) => r.team_id === t.id);
  const w = ps.reduce((a: number, r: any) => a + r.w, 0), l = ps.reduce((a: number, r: any) => a + r.l, 0);
  return { id: t.id, w, l, t: 144 - w - l, rs: bs.reduce((a: number, r: any) => a + r.r, 0), ra: ps.reduce((a: number, r: any) => a + r.r, 0), rank: t.final_rank_2026 };
});

// ---- 출력(마크다운)
const all = [...byId.values()];
const tn = (id: string) => D.teams.find((t: any) => t.id === id)?.short ?? id;
const who = (id: string) => `${byId.get(id)!.name}(${tn(byId.get(id)!.team)})`;
const line = (p: PlayerSeason) => {
  const b = p.bat, q = p.pit;
  if (q && (!b || (q.outs ?? 0) > 30)) return `${q.w}승 ${q.l}패 ${q.sv ? q.sv + '세이브 ' : ''}${q.hld ? q.hld + '홀드 ' : ''}${(q.outs / 3).toFixed(1)}이닝 평균자책 ${(q.er * 27 / q.outs).toFixed(2)} 탈삼진 ${q.so}`;
  return `타율 ${(b!.h / b!.ab).toFixed(3)} ${b!.hr}홈런 ${b!.rbi}타점 ${b!.sb}도루 ${b!.pa}타석`;
};
const out: string[] = [];
out.push(`# 2026 실제 기록에 시상 기준 적용해 보기 (자동 생성: tools/awards/backtest_2026.ts)\n`);
out.push(`근사 WAR: 타자 = wOBA 타격 득점 + 구장 절반 보정 + 도루 + 포지션 보정 + 대체 수준(리그 타자 WAR 합을 스탯티즈 ${LB.WAR}에 맞춤), 투수 = FIP 80%·실점 20% + 구장 + 선발/구원 대체 수준(리그 투수 WAR 합 ${LP.WAR}에 맞춤) × 구원 중요도. 수비 득점은 자료가 없어 0. 포지션별 수비 이닝은 타석 × 2.1로 근사.\n`);
out.push(`팀 확인: ${teams.map((t) => `${tn(t.id)} ${t.w}-${t.l}-${t.t}`).join(' · ')}\n`);
const lead = titles(all);
out.push(`## 개인 타이틀 14부문\n\n| 부문 | 선수 | 기록 |\n|---|---|---|`);
for (const [k, id, v] of lead) out.push(`| ${TITLE_KO[k]} | ${who(id)} | ${v} |`);
const m = mvp(all, teams, Y);
out.push(`\n## MVP 모의 투표 (100명, 1~5위 8·4·3·2·1점)\n\n| 순위 | 선수 | 점수 | 1위표 | 근사 WAR | 기록 |\n|---|---|---|---|---|---|`);
m.slice(0, 8).forEach((r, i) => out.push(`| ${i + 1} | ${who(r.id)} | ${r.points} | ${r.firsts} | ${byId.get(r.id)!.war.toFixed(1)} | ${line(byId.get(r.id)!)} |`));
const ry = roy(all, Y);
out.push(`\n## 신인왕 모의 투표 (100명, 1~3위 5·3·1점)\n\n| 순위 | 선수 | 점수 | 1위표 | 근사 WAR | 기록 |\n|---|---|---|---|---|---|`);
ry.slice(0, 5).forEach((r, i) => out.push(`| ${i + 1} | ${who(r.id)} | ${r.points} | ${r.firsts} | ${byId.get(r.id)!.war.toFixed(1)} | ${line(byId.get(r.id)!)} |`));
const gg = goldenGlove(all, teams, Y);
const SLOT: Record<string, string> = { P: '투수', C: '포수', '1B': '1루수', '2B': '2루수', '3B': '3루수', SS: '유격수', OF: '외야수', DH: '지명타자' };
out.push(`\n## 골든글러브 모의 투표 (300명)\n\n| 자리 | 선수 | 득표 | 득표율 | 후보 수 | 기록 |\n|---|---|---|---|---|---|`);
for (const g of gg) out.push(`| ${SLOT[g.slot]} | ${who(g.id)} | ${g.votes} | ${(g.share * 100).toFixed(1)}% | ${g.candidates} | ${line(byId.get(g.id)!)} |`);
out.push(`\n## 근사 WAR 상위 10\n\n| 선수 | WAR | 기록 |\n|---|---|---|`);
all.sort((a, b) => b.war - a.war).slice(0, 10).forEach((p) => out.push(`| ${who(p.id)} | ${p.war.toFixed(1)} | ${line(p)} |`));
console.log(out.join('\n'));
