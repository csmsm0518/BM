// 시상 선정 참조 구현 (BM 게임 원본에 옮겨 넣기 위한 순수 함수 모음).
// 기준과 숫자의 근거는 docs/시상_평가기준.md. 게임 원본의 타입·저장 구조(honors)에 맞춰 옮길 때
// 입력 타입(PlayerSeason 등)만 어댑터로 채우면 된다. 외부 의존 없음, 같은 씨앗이면 같은 결과.

export type Pos = 'P' | 'C' | '1B' | '2B' | '3B' | 'SS' | 'LF' | 'CF' | 'RF' | 'DH';
export type GGSlot = 'P' | 'C' | '1B' | '2B' | '3B' | 'SS' | 'OF' | 'DH';
export type DefPos = Exclude<Pos, 'DH'>;

export interface BatLine { g: number; pa: number; ab: number; r: number; h: number; d2: number; d3: number; hr: number; rbi: number; sb: number; cs: number; bb: number; hbp: number; so: number; sf: number }
export interface PitLine { g: number; gs: number; outs: number; w: number; l: number; sv: number; hld: number; so: number; bb: number; hbp: number; hr: number; h: number; r: number; er: number; bf: number }

export interface PlayerSeason {
  id: string; name: string; team: string;
  bat?: BatLine; pit?: PitLine;
  /** 게임 WAR 전체(타격+주루+수비+포지션 보정, 투수 포함) */
  war: number;
  /** 타격+주루 WAR(포지션 보정·수비 제외). 같은 포지션끼리 비교하는 골든글러브용 */
  warOff?: number;
  /** 투수 WAR */
  warPit?: number;
  /** 수비 득점(수비 기록 단계에서 채움). 없으면 0으로 본다 */
  defRuns?: number;
  /** 포지션별 수비 이닝(아웃 수/3) */
  posInn?: Partial<Record<DefPos, number>>;
  /** 지명타자로 선 타석 */
  dhPa?: number;
  /** 신인왕 자격(rookieEligible로 판정해 넣음) */
  rookie?: boolean;
  /** 직전 시즌 WAR·부상자 명단 일수, 그 전 시즌 WAR(재기상) */
  prevWar?: number; prevIlDays?: number; prev2War?: number;
  /** 수비 평판 0~1(최근 수비상 수상 등, 감독·코치 투표에만 씀) */
  reputation?: number;
}

export interface TeamSeason {
  id: string; w: number; l: number; t: number; rs: number; ra: number;
  rank: number;                       // 정규시즌 순위 1~10
  post?: 'champ' | 'runner' | 'ps' | null;
  expW?: number;                      // 개막 전망 기대 승수(144경기 기준)
  prevW?: number;                     // 지난 시즌 승수
  injWarLost?: number;                // 부상으로 결장한 선수들의 WAR 손실 합(기대치 기준)
}
export interface ManagerSeason { id: string; name: string; team: string; games: number }

// ---------------------------------------------------------------- 설정값
export const AWARD = {
  seasonGames: 144,
  qualPaPerG: 3.1,               // 규정타석 = 경기 × 3.1 (KBO)
  qualIpPerG: 1,                 // 규정이닝 = 경기 × 1 (KBO)
  gg: {
    fieldInn: 720,               // 해당 포지션 720이닝 이상 (KBO 2024~)
    dhPaShare: 2 / 3,            // 지명타자로 규정타석의 2/3 이상(=297타석)
    pit: { w: 10, sv: 30, hld: 30 },
    voters: 300, noise: 0.6, defWeight: 0.5, title: 0.3, ps: 0.3,
  },
  mvp: { voters: 100, points: [8, 4, 3, 2, 1], noise: 0.8, title: 0.4, triple: 1.0, ps: 0.5, first: 0.3, milestone: 0.5, milestoneMax: 1.0, relief: { svHld: 30, ip: 50 } },
  roy: { voters: 100, points: [5, 3, 1], noise: 0.6, title: 0.3, qualified: 0.3, milestone: 0.3, years: 5, maxPa: 60, maxOuts: 90 },
  def: { fieldInn: 720, pitIp: 144, voters: 100, noise: 4, rep: 3, voteShare: 75, recordShare: 25 },
  moy: { voters: 100, points: [5, 3, 1], noise: 3, minShare: 0.8, luck: 0.5, improve: 0.25, injury: 0.5, pythExp: 1.83, bonus: { first: 3, ps: 1.5, runner: 1.5, champ: 3 } },
  mom: { minShare: 0.7, minGames: 12, raw: 0.5, climb: 0.3, homeEdge: 0.02, priorGames: 40 },
  pom: { batPaPerG: 2.7, spOutsPerG: 2.4, rpApps: 10 },
  comeback: { prevMaxWar: 0.5, prevPeakWar: 2.5, ilDays: 60, minWar: 2.5, ilWeight: 0.5 },
  ks: { voters: 70, noise: 0.25, clinchExtra: 0.5 },
  milestones: {
    bat: [['hr', 40], ['h', 200], ['rbi', 120], ['sb', 50]] as [keyof BatLine, number][],
    pit: [['w', 20], ['so', 200], ['sv', 40], ['hld', 35]] as [keyof PitLine, number][],
  },
};

// ---------------------------------------------------------------- 씨앗 있는 난수(게임과 같은 FNV-1a + mulberry32)
export function hashSeed(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed: string) {
  let a = hashSeed(seed); let spare: number | null = null;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const normal = () => { if (spare !== null) { const s = spare; spare = null; return s; } let u = 0; while (u === 0) u = next(); const v = next(); const m = Math.sqrt(-2 * Math.log(u)); spare = m * Math.sin(2 * Math.PI * v); return m * Math.cos(2 * Math.PI * v); };
  return { next, normal };
}

// ---------------------------------------------------------------- 공통
const ip = (p?: PitLine) => (p ? p.outs / 3 : 0);
export const qualPa = (G = AWARD.seasonGames) => Math.floor(G * AWARD.qualPaPerG);
export const qualIp = (G = AWARD.seasonGames) => G * AWARD.qualIpPerG;
const avg = (b: BatLine) => (b.ab ? b.h / b.ab : 0);
const obp = (b: BatLine) => { const d = b.ab + b.bb + b.hbp + b.sf; return d ? (b.h + b.bb + b.hbp) / d : 0; };
const slg = (b: BatLine) => (b.ab ? (b.h + b.d2 + 2 * b.d3 + 3 * b.hr) / b.ab : 0);
const era = (p: PitLine) => (p.outs ? (p.er * 27) / p.outs : 99);
const wpct = (p: PitLine) => (p.w + p.l ? p.w / (p.w + p.l) : 0);

// ---------------------------------------------------------------- 개인 타이틀(KBO 공식 14부문)
export type Title = 'avg' | 'hr' | 'rbi' | 'r' | 'h' | 'sb' | 'obp' | 'slg' | 'w' | 'era' | 'so' | 'sv' | 'hld' | 'wpct';
export const TITLE_KO: Record<Title, string> = { avg: '타율', hr: '홈런', rbi: '타점', r: '득점', h: '안타', sb: '도루', obp: '출루율', slg: '장타율', w: '다승', era: '평균자책점', so: '탈삼진', sv: '세이브', hld: '홀드', wpct: '승률' };
interface TitleDef { key: Title; val: (p: PlayerSeason) => number | null; low?: boolean; dec?: number }
export function titleDefs(G = AWARD.seasonGames): TitleDef[] {
  const qb = (f: (b: BatLine) => number) => (p: PlayerSeason) => (p.bat && p.bat.pa >= qualPa(G) ? f(p.bat) : null);
  const cb = (k: keyof BatLine) => (p: PlayerSeason) => (p.bat ? p.bat[k] : null);
  const cp = (k: keyof PitLine) => (p: PlayerSeason) => (p.pit ? p.pit[k] : null);
  return [
    { key: 'avg', val: qb(avg), dec: 3 }, { key: 'hr', val: cb('hr') }, { key: 'rbi', val: cb('rbi') }, { key: 'r', val: cb('r') },
    { key: 'h', val: cb('h') }, { key: 'sb', val: cb('sb') }, { key: 'obp', val: qb(obp), dec: 3 }, { key: 'slg', val: qb(slg), dec: 3 },
    { key: 'w', val: cp('w') }, { key: 'era', val: (p) => (p.pit && ip(p.pit) >= qualIp(G) ? era(p.pit) : null), low: true, dec: 2 },
    { key: 'so', val: cp('so') }, { key: 'sv', val: cp('sv') }, { key: 'hld', val: cp('hld') },
    { key: 'wpct', val: (p) => (p.pit && p.pit.w >= 10 ? wpct(p.pit) : null), dec: 3 },
  ];
}
/** 부문별 1위. 같은 값(표시 자릿수 기준)이면 공동 수상. 반환: [부문, 선수 id, 값][] */
export function titles(players: PlayerSeason[], G = AWARD.seasonGames): [Title, string, number][] {
  const out: [Title, string, number][] = [];
  for (const d of titleDefs(G)) {
    const rows = players.map((p) => [p, d.val(p)] as const).filter((x): x is readonly [PlayerSeason, number] => x[1] !== null && x[1] > 0);
    if (!rows.length) continue;
    const r = (v: number) => (d.dec ? Number(v.toFixed(d.dec)) : v);
    const best = d.low ? Math.min(...rows.map((x) => r(x[1]))) : Math.max(...rows.map((x) => r(x[1])));
    for (const [p, v] of rows) if (r(v) === best) out.push([d.key, p.id, r(v)]);
  }
  return out;
}
const titleCount = (lead: [Title, string, number][], id: string) => lead.filter((x) => x[1] === id).length;
const hasAll = (lead: [Title, string, number][], id: string, ks: Title[]) => ks.every((k) => lead.some((x) => x[0] === k && x[1] === id));
function milestones(p: PlayerSeason): number {
  let n = 0;
  if (p.bat) for (const [k, v] of AWARD.milestones.bat) if (p.bat[k] >= v) n++;
  if (p.bat && p.bat.hr >= 30 && p.bat.sb >= 30) n++;
  if (p.pit) for (const [k, v] of AWARD.milestones.pit) if (p.pit[k] >= v) n++;
  return n;
}

// ---------------------------------------------------------------- 모의 투표
export interface BallotResult { id: string; points: number; firsts: number; votes: number[]; score: number }
/** 투표인 voters명이 각자 (점수 + 잡음)으로 순위를 매겨 points[i]점씩 준다. */
export function ballot(cands: { id: string; score: number }[], opt: { voters: number; points: number[]; noise: number; seed: string }): BallotResult[] {
  const R = rng(opt.seed);
  const res = new Map(cands.map((c) => [c.id, { id: c.id, points: 0, firsts: 0, votes: opt.points.map(() => 0), score: c.score }]));
  for (let v = 0; v < opt.voters; v++) {
    const ranked = cands.map((c) => ({ id: c.id, s: c.score + opt.noise * R.normal() })).sort((a, b) => b.s - a.s);
    ranked.slice(0, opt.points.length).forEach((c, i) => { const r = res.get(c.id)!; r.points += opt.points[i]; r.votes[i]++; if (i === 0) r.firsts++; });
  }
  return [...res.values()].filter((r) => r.points > 0).sort((a, b) => b.points - a.points || b.firsts - a.firsts || b.score - a.score || (a.id < b.id ? -1 : 1));
}

// ---------------------------------------------------------------- MVP
export function mvpScore(p: PlayerSeason, lead: [Title, string, number][], teams: Map<string, TeamSeason>): number {
  const c = AWARD.mvp, t = teams.get(p.team);
  const triple = hasAll(lead, p.id, ['avg', 'hr', 'rbi']) || hasAll(lead, p.id, ['w', 'era', 'so']);
  return p.war + c.title * titleCount(lead, p.id) + (triple ? c.triple : 0) + (t && t.rank <= 5 ? c.ps : 0) + (t && t.rank === 1 ? c.first : 0) + Math.min(c.milestoneMax, c.milestone * milestones(p));
}
export function mvpEligible(p: PlayerSeason, lead: [Title, string, number][], G = AWARD.seasonGames): boolean {
  const c = AWARD.mvp.relief;
  return (p.bat?.pa ?? 0) >= qualPa(G) || ip(p.pit) >= qualIp(G) || ((p.pit?.sv ?? 0) + (p.pit?.hld ?? 0) >= c.svHld && ip(p.pit) >= c.ip) || titleCount(lead, p.id) > 0;
}
export function mvp(players: PlayerSeason[], teams: TeamSeason[], season: number, G = AWARD.seasonGames) {
  const lead = titles(players, G), tm = new Map(teams.map((t) => [t.id, t]));
  const cands = players.filter((p) => mvpEligible(p, lead, G)).map((p) => ({ id: p.id, score: mvpScore(p, lead, tm) }));
  return ballot(cands, { voters: AWARD.mvp.voters, points: AWARD.mvp.points, noise: AWARD.mvp.noise, seed: `awards-v1:${season}:mvp` });
}

// ---------------------------------------------------------------- 신인왕
export interface RookieInfo { season: number; entryYear: number; priorPa: number; priorOuts: number; foreign: boolean; overseasPro?: boolean }
/** KBO: 입단 5년 이내(당해 제외), 이전 1군 타자 60타석·투수 30이닝 이하, 외국인·해외 프로 경력자 제외 */
export const rookieEligible = (x: RookieInfo) => !x.foreign && !x.overseasPro && x.season - x.entryYear <= AWARD.roy.years && x.priorPa <= AWARD.roy.maxPa && x.priorOuts <= AWARD.roy.maxOuts;
export function roy(players: PlayerSeason[], season: number, G = AWARD.seasonGames) {
  const c = AWARD.roy, lead = titles(players, G);
  const cands = players.filter((p) => p.rookie && ((p.bat?.pa ?? 0) >= 100 || ip(p.pit) >= 30)).map((p) => {
    const ms = (p.bat && (p.bat.hr >= 20 || p.bat.sb >= 30) ? 1 : 0) + (p.pit && (p.pit.w >= 10 || p.pit.sv >= 20 || p.pit.hld >= 20) ? 1 : 0);
    const q = (p.bat?.pa ?? 0) >= qualPa(G) || ip(p.pit) >= qualIp(G);
    return { id: p.id, score: p.war + c.title * titleCount(lead, p.id) + (q ? c.qualified : 0) + c.milestone * ms };
  });
  return ballot(cands, { voters: c.voters, points: c.points, noise: c.noise, seed: `awards-v1:${season}:roy` });
}

// ---------------------------------------------------------------- 골든글러브
const OF: DefPos[] = ['LF', 'CF', 'RF'];
/** 후보 자리 하나(가장 많이 뛴 자격 포지션). 투수 조건은 규정이닝·10승·30세이브·30홀드 중 하나 */
export function ggSlot(p: PlayerSeason, G = AWARD.seasonGames): GGSlot | null {
  const c = AWARD.gg;
  if (p.pit && (ip(p.pit) >= qualIp(G) || p.pit.w >= c.pit.w || p.pit.sv >= c.pit.sv || p.pit.hld >= c.pit.hld)) return 'P';
  const inn = p.posInn ?? {};
  const opts: [GGSlot, number][] = (['C', '1B', '2B', '3B', 'SS'] as const).map((k) => [k, inn[k] ?? 0] as [GGSlot, number]);
  opts.push(['OF', OF.reduce((a, k) => a + (inn[k] ?? 0), 0)]);
  const ok = opts.filter(([, v]) => v >= c.fieldInn).sort((a, b) => b[1] - a[1]);
  if (ok.length) return ok[0][0];
  if ((p.dhPa ?? 0) >= Math.round(qualPa(G) * c.dhPaShare)) return 'DH';
  return null;
}
export function goldenGlove(players: PlayerSeason[], teams: TeamSeason[], season: number, G = AWARD.seasonGames) {
  const c = AWARD.gg, lead = titles(players, G), tm = new Map(teams.map((t) => [t.id, t]));
  const R = rng(`awards-v1:${season}:gg`);
  const bySlot = new Map<GGSlot, { id: string; score: number }[]>();
  for (const p of players) {
    const s = ggSlot(p, G); if (!s) continue;
    const base = s === 'P' ? (p.warPit ?? p.war) : (p.warOff ?? p.war) + (s === 'DH' ? 0 : c.defWeight * (p.defRuns ?? 0) / 10);
    const t = tm.get(p.team);
    const score = base + c.title * titleCount(lead, p.id) + (t && t.rank <= 5 ? c.ps : 0);
    (bySlot.get(s) ?? bySlot.set(s, []).get(s)!).push({ id: p.id, score });
  }
  const out: { slot: GGSlot; id: string; votes: number; share: number; candidates: number }[] = [];
  for (const slot of ['P', 'C', '1B', '2B', '3B', 'SS', 'OF', 'DH'] as GGSlot[]) {
    const cs = bySlot.get(slot) ?? []; if (!cs.length) continue;
    const pick = slot === 'OF' ? 3 : 1, votes = new Map(cs.map((x) => [x.id, 0]));
    for (let v = 0; v < c.voters; v++) cs.map((x) => ({ id: x.id, s: x.score + c.noise * R.normal() })).sort((a, b) => b.s - a.s).slice(0, pick).forEach((x) => votes.set(x.id, votes.get(x.id)! + 1));
    const ranked = [...votes].sort((a, b) => b[1] - a[1] || (cs.find((x) => x.id === b[0])!.score - cs.find((x) => x.id === a[0])!.score));
    for (const [id, n] of ranked.slice(0, pick)) out.push({ slot, id, votes: n, share: n / c.voters, candidates: cs.length });
  }
  return out;
}

// ---------------------------------------------------------------- 수비상(9자리, 감독·코치 투표 75 + 수비 기록 25)
export function defenseAward(players: PlayerSeason[], season: number) {
  const c = AWARD.def, R = rng(`awards-v1:${season}:def`), out: { pos: DefPos; id: string; total: number; vote: number; record: number }[] = [];
  for (const pos of ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'] as DefPos[]) {
    const cs = players.filter((p) => (pos === 'P' ? ip(p.pit) >= c.pitIp : (p.posInn?.[pos] ?? 0) >= c.fieldInn) && p.defRuns !== undefined);
    if (!cs.length) continue;
    const inn = (p: PlayerSeason) => (pos === 'P' ? ip(p.pit) : p.posInn![pos]!);
    const rate = (p: PlayerSeason) => (p.defRuns! / Math.max(1, inn(p))) * 1000;   // 1000이닝당 수비 득점
    const votes = new Map(cs.map((p) => [p.id, 0]));
    for (let v = 0; v < c.voters; v++) cs.map((p) => ({ id: p.id, s: rate(p) + c.rep * (p.reputation ?? 0) + c.noise * R.normal() })).sort((a, b) => b.s - a.s).slice(0, 1).forEach((x) => votes.set(x.id, votes.get(x.id)! + 1));
    const maxV = Math.max(...votes.values());
    const order = [...cs].sort((a, b) => a.defRuns! - b.defRuns!);
    const pct = (p: PlayerSeason) => (cs.length === 1 ? 1 : order.indexOf(p) / (cs.length - 1));
    const scored = cs.map((p) => { const vote = c.voteShare * (votes.get(p.id)! / maxV), record = c.recordShare * pct(p); return { pos, id: p.id, total: vote + record, vote, record }; }).sort((a, b) => b.total - a.total);
    out.push(scored[0]);
  }
  return out;
}

// ---------------------------------------------------------------- 올해의 감독
export const pythag = (rs: number, ra: number, x = AWARD.moy.pythExp) => (rs + ra ? rs ** x / (rs ** x + ra ** x) : 0.5);
export function managerScore(t: TeamSeason, G = AWARD.seasonGames): { score: number; parts: Record<string, number> } {
  const c = AWARD.moy, dec = t.w + t.l, scale = G / Math.max(1, t.w + t.l + t.t);
  const W = t.w * scale;
  const over = t.expW !== undefined ? W - t.expW : 0;
  const luck = W - pythag(t.rs, t.ra) * dec * scale;
  const improve = t.prevW !== undefined ? W - t.prevW : 0;
  const bonus = (t.rank === 1 ? c.bonus.first : 0) + (t.rank <= 5 ? c.bonus.ps : 0) + (t.post === 'champ' ? c.bonus.champ : t.post === 'runner' ? c.bonus.runner : 0);
  const parts = { over, luck: -c.luck * luck, improve: c.improve * improve, injury: c.injury * (t.injWarLost ?? 0), bonus };
  return { score: Object.values(parts).reduce((a, b) => a + b, 0), parts };
}
export function managerOfYear(mgrs: ManagerSeason[], teams: TeamSeason[], season: number, G = AWARD.seasonGames) {
  const c = AWARD.moy, tm = new Map(teams.map((t) => [t.id, t]));
  const cands = mgrs.filter((m) => tm.has(m.team) && m.games >= c.minShare * G).map((m) => ({ id: m.id, score: managerScore(tm.get(m.team)!, G).score }));
  return ballot(cands, { voters: c.voters, points: c.points, noise: c.noise, seed: `awards-v1:${season}:moy` });
}

// ---------------------------------------------------------------- 이달의 감독
export interface GameResult { day: number; home: string; away: string; hs: number; as: number; mgr: Record<string, string> }
export const monthSpan = (m: number) => (m <= 4 ? '3·4월' : m >= 9 ? '9·10월' : `${m}월`);
/** log5 + 홈 이점. pA, pB는 그 달 시작 때 전력 승률 */
export function winProb(pA: number, pB: number, home: boolean, edge = AWARD.mom.homeEdge): number {
  const p = (pA * (1 - pB)) / (pA * (1 - pB) + pB * (1 - pA));
  return Math.min(0.95, Math.max(0.05, p + (home ? edge : -edge)));
}
/** strength: 그 달 시작 때 팀 전력 승률(개막 전망과 시즌 피타고리안 승률을 priorGames 경기 비중으로 섞은 값)
 *  rankStart/rankEnd: 달 시작·끝 순위 */
export function managerOfMonth(games: GameResult[], strength: Map<string, number>, rankStart: Map<string, number>, rankEnd: Map<string, number>) {
  const c = AWARD.mom, acc = new Map<string, { team: string; mgr: Map<string, number>; n: number; w: number; e: number; rd: number }>();
  for (const g of games) for (const [team, opp, home, rs, ra] of [[g.home, g.away, true, g.hs, g.as], [g.away, g.home, false, g.as, g.hs]] as const) {
    const a = acc.get(team) ?? acc.set(team, { team, mgr: new Map(), n: 0, w: 0, e: 0, rd: 0 }).get(team)!;
    a.n++; a.w += rs > ra ? 1 : rs === ra ? 0.5 : 0; a.e += winProb(strength.get(team) ?? 0.5, strength.get(opp) ?? 0.5, home); a.rd += rs - ra;
    const m = g.mgr[team]; if (m) a.mgr.set(m, (a.mgr.get(m) ?? 0) + 1);
  }
  const rows = [...acc.values()].filter((a) => a.n >= c.minGames).map((a) => {
    const [mgr, n] = [...a.mgr].sort((x, y) => y[1] - x[1])[0] ?? ['', 0];
    const score = (a.w - a.e) + c.raw * (a.w - a.n / 2) + c.climb * ((rankStart.get(a.team) ?? 0) - (rankEnd.get(a.team) ?? 0));
    return { team: a.team, mgr, ok: n >= c.minShare * a.n, games: a.n, w: a.w, expected: a.e, rd: a.rd, score };
  }).filter((r) => r.ok && r.mgr);
  return rows.sort((a, b) => b.score - a.score || b.rd - a.rd || b.w - a.w);
}

// ---------------------------------------------------------------- 이달의 선수(타자·투수 각 1명, 월간 WAR)
export interface MonthLine { id: string; war: number; pa?: number; outs?: number; gs?: number; g?: number; pitcher: boolean }
export function playerOfMonth(lines: MonthLine[], teamGames: number) {
  const c = AWARD.pom;
  const bat = lines.filter((x) => !x.pitcher && (x.pa ?? 0) >= c.batPaPerG * teamGames).sort((a, b) => b.war - a.war)[0];
  const pit = lines.filter((x) => x.pitcher && ((x.gs ?? 0) > 0 ? (x.outs ?? 0) >= c.spOutsPerG * teamGames : (x.g ?? 0) >= c.rpApps)).sort((a, b) => b.war - a.war)[0];
  return { bat: bat?.id ?? null, pit: pit?.id ?? null };
}

// ---------------------------------------------------------------- 재기상
export function comeback(players: PlayerSeason[]) {
  const c = AWARD.comeback;
  return players.filter((p) => p.prevWar !== undefined && p.war >= c.minWar && p.prevWar <= c.prevMaxWar && ((p.prevIlDays ?? 0) >= c.ilDays || (p.prev2War ?? 0) >= c.prevPeakWar))
    .map((p) => ({ id: p.id, score: p.war - p.prevWar! + c.ilWeight * Math.min(1, (p.prevIlDays ?? 0) / 120) }))
    .sort((a, b) => b.score - a.score)[0] ?? null;
}

// ---------------------------------------------------------------- 한국시리즈 MVP(우승팀 선수, 시리즈 WPA)
export function ksMvp(cands: { id: string; wpa: number; clinchWpa: number }[], season: number) {
  const c = AWARD.ks, R = rng(`awards-v1:${season}:ks`), votes = new Map(cands.map((x) => [x.id, 0]));
  for (let v = 0; v < c.voters; v++) { const top = cands.map((x) => ({ id: x.id, s: x.wpa + c.clinchExtra * x.clinchWpa + c.noise * R.normal() })).sort((a, b) => b.s - a.s)[0]; if (top) votes.set(top.id, votes.get(top.id)! + 1); }
  return [...votes].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, votes: n }));
}
