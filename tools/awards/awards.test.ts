import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AWARD, ballot, comeback, defenseAward, ggSlot, goldenGlove, managerOfMonth, managerOfYear, managerScore, mvp, qualPa, rookieEligible, roy, titles, winProb, type BatLine, type PitLine, type PlayerSeason, type TeamSeason } from './awards.ts';

const B = (o: Partial<BatLine>): BatLine => ({ g: 140, pa: 600, ab: 520, r: 80, h: 150, d2: 25, d3: 2, hr: 20, rbi: 80, sb: 10, cs: 4, bb: 60, hbp: 8, so: 100, sf: 5, ...o });
const P = (o: Partial<PitLine>): PitLine => ({ g: 30, gs: 30, outs: 540, w: 12, l: 8, sv: 0, hld: 0, so: 150, bb: 50, hbp: 6, hr: 15, h: 170, r: 75, er: 70, bf: 760, ...o });
const team = (id: string, rank: number, o: Partial<TeamSeason> = {}): TeamSeason => ({ id, w: 72, l: 70, t: 2, rs: 700, ra: 700, rank, ...o });
const TEAMS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].map((id, i) => team(id, i + 1));

test('규정타석 446, 타율은 규정타석 미달이면 제외, 같은 값은 공동 1위', () => {
  assert.equal(qualPa(), 446);
  const ps: PlayerSeason[] = [
    { id: 'short', name: '', team: 'A', war: 1, bat: B({ pa: 300, ab: 250, h: 110 }) },
    { id: 'x', name: '', team: 'A', war: 3, bat: B({ hr: 35 }) },
    { id: 'y', name: '', team: 'B', war: 3, bat: B({ hr: 35, h: 151 }) },
  ];
  const lead = titles(ps);
  assert.deepEqual(lead.filter((l) => l[0] === 'hr').map((l) => l[1]).sort(), ['x', 'y']);
  assert.ok(!lead.some((l) => l[0] === 'avg' && l[1] === 'short'));
});

test('평균자책은 규정이닝(144), 승률은 10승 이상만', () => {
  const ps: PlayerSeason[] = [
    { id: 'rp', name: '', team: 'A', war: 1, pit: P({ outs: 210, er: 10, w: 9, l: 0 }) },
    { id: 'sp', name: '', team: 'B', war: 4, pit: P({ outs: 450, er: 50, w: 10, l: 5 }) },
  ];
  const lead = titles(ps);
  assert.deepEqual(lead.find((l) => l[0] === 'era')?.[1], 'sp');
  assert.deepEqual(lead.find((l) => l[0] === 'wpct')?.[1], 'sp');
});

test('신인왕 자격: 5년, 60타석, 30이닝(90아웃), 외국인 제외', () => {
  const base = { season: 2027, entryYear: 2022, priorPa: 60, priorOuts: 90, foreign: false };
  assert.equal(rookieEligible(base), true);
  assert.equal(rookieEligible({ ...base, entryYear: 2021 }), false);
  assert.equal(rookieEligible({ ...base, priorPa: 61 }), false);
  assert.equal(rookieEligible({ ...base, priorOuts: 91 }), false);
  assert.equal(rookieEligible({ ...base, foreign: true }), false);
});

test('골든글러브 자리: 투수 조건, 720이닝, 외야 합산, 지명 297타석, 가장 많이 뛴 자리', () => {
  assert.equal(ggSlot({ id: 'p', name: '', team: 'A', war: 1, pit: P({ outs: 150, hld: 30, gs: 0 }) }), 'P');
  assert.equal(ggSlot({ id: 'o', name: '', team: 'A', war: 1, posInn: { LF: 400, RF: 330 } }), 'OF');
  assert.equal(ggSlot({ id: 'm', name: '', team: 'A', war: 1, posInn: { SS: 800, '2B': 900 } }), '2B');
  assert.equal(ggSlot({ id: 'n', name: '', team: 'A', war: 1, posInn: { SS: 719 } }), null);
  assert.equal(Math.round(qualPa() * AWARD.gg.dhPaShare), 297);
  assert.equal(ggSlot({ id: 'd', name: '', team: 'A', war: 1, dhPa: 297 }), 'DH');
  assert.equal(ggSlot({ id: 'd2', name: '', team: 'A', war: 1, dhPa: 296 }), null);
});

test('투표: 같은 씨앗이면 같은 결과, 큰 차이는 거의 만장일치, 점수 총합 = 투표인 × 배점합', () => {
  const cands = [{ id: 'a', score: 8 }, { id: 'b', score: 5 }, { id: 'c', score: 4.8 }, { id: 'd', score: 3 }, { id: 'e', score: 2 }, { id: 'f', score: 1 }];
  const o = { voters: 100, points: [8, 4, 3, 2, 1], noise: 0.8, seed: 's' };
  const r1 = ballot(cands, o), r2 = ballot(cands, o);
  assert.deepEqual(r1, r2);
  assert.equal(r1[0].id, 'a');
  assert.ok(r1[0].firsts >= 99);
  assert.equal(r1.reduce((s, x) => s + x.points, 0), 100 * 18);
  const close = ballot([{ id: 'b', score: 5 }, { id: 'c', score: 4.8 }], { ...o, points: [1] });
  assert.ok(close[0].firsts < 80, 'close race splits the vote');
});

test('MVP: WAR가 크게 앞선 선수가 받고, 규정 미달 무타이틀은 후보 아님', () => {
  const ps: PlayerSeason[] = [
    { id: 'star', name: '', team: 'A', war: 8, bat: B({ hr: 40 }) },
    { id: 'good', name: '', team: 'J', war: 5, bat: B({}) },
    { id: 'part', name: '', team: 'B', war: 9, bat: B({ pa: 200, ab: 180, hr: 5, h: 50, rbi: 20, r: 20, sb: 1 }) },
  ];
  const r = mvp(ps, TEAMS, 2027);
  assert.equal(r[0].id, 'star');
  assert.ok(!r.some((x) => x.id === 'part'));
});

test('신인왕: 자격자만, 100타석/30이닝 이상', () => {
  const ps: PlayerSeason[] = [
    { id: 'r1', name: '', team: 'A', war: 2.5, rookie: true, bat: B({ pa: 450 }) },
    { id: 'r2', name: '', team: 'B', war: 4, rookie: true, bat: B({ pa: 90, ab: 80 }) },
    { id: 'vet', name: '', team: 'C', war: 6, bat: B({}) },
  ];
  const r = roy(ps, 2027);
  assert.deepEqual(r.map((x) => x.id), ['r1']);
});

test('골든글러브: 외야 3명, 자리마다 1명', () => {
  const ps: PlayerSeason[] = ['o1', 'o2', 'o3', 'o4'].map((id, i) => ({ id, name: '', team: 'A', war: 5 - i, warOff: 5 - i, posInn: { CF: 1000 }, bat: B({}) }));
  ps.push({ id: 'c1', name: '', team: 'B', war: 3, warOff: 2, posInn: { C: 900 }, bat: B({}) });
  const r = goldenGlove(ps, TEAMS, 2027);
  assert.deepEqual(r.filter((x) => x.slot === 'OF').map((x) => x.id).sort(), ['o1', 'o2', 'o3']);
  assert.equal(r.find((x) => x.slot === 'C')?.id, 'c1');
});

test('수비상: 수비 기록 없는 선수는 후보 아님, 기록·투표 모두 앞선 선수가 받음', () => {
  const ps: PlayerSeason[] = [
    { id: 's1', name: '', team: 'A', war: 2, posInn: { SS: 1100 }, defRuns: 12 },
    { id: 's2', name: '', team: 'B', war: 4, posInn: { SS: 1100 }, defRuns: -3 },
    { id: 's3', name: '', team: 'C', war: 4, posInn: { SS: 1100 } },
  ];
  const r = defenseAward(ps, 2027);
  assert.equal(r.find((x) => x.pos === 'SS')?.id, 's1');
});

test('올해의 감독: 기대보다 많이 이긴 감독, 80% 미만 지휘는 제외', () => {
  const teams = [
    team('A', 1, { w: 85, l: 57, expW: 82, rs: 750, ra: 640, prevW: 80 }),
    team('B', 4, { w: 78, l: 64, expW: 62, rs: 690, ra: 660, prevW: 60 }),
    team('C', 9, { w: 60, l: 82, expW: 70, rs: 600, ra: 720 }),
  ];
  assert.ok(managerScore(teams[1]).score > managerScore(teams[0]).score);
  const r = managerOfYear([{ id: 'ma', name: '', team: 'A', games: 144 }, { id: 'mb', name: '', team: 'B', games: 144 }, { id: 'mc', name: '', team: 'C', games: 100 }], teams, 2027);
  assert.equal(r[0].id, 'mb');
  assert.ok(!r.some((x) => x.id === 'mc'));
});

test('이달의 감독: 기대 승수 대비, 지휘 70% 미만 제외', () => {
  assert.equal(winProb(0.5, 0.5, true), 0.52);
  const games = [];
  for (let d = 0; d < 20; d++) {
    games.push({ day: d, home: 'W', away: 'S', hs: 5, as: 3, mgr: { W: 'mw', S: 'ms' } });                    // 약팀이 강팀을 매번 이김
    games.push({ day: d, home: 'X', away: 'Y', hs: 4, as: 3, mgr: { X: d < 10 ? 'mx1' : 'mx2', Y: 'my' } }); // X는 감독 교체
  }
  const strength = new Map([['W', 0.4], ['S', 0.6], ['X', 0.5], ['Y', 0.5]]);
  const rk = new Map([['W', 5], ['S', 1], ['X', 3], ['Y', 2]]), rk2 = new Map([['W', 2], ['S', 3], ['X', 1], ['Y', 4]]);
  const r = managerOfMonth(games, strength, rk, rk2);
  assert.equal(r[0].mgr, 'mw');
  assert.ok(!r.some((x) => x.team === 'X'));
});

test('재기상: 직전 시즌 부진·장기 부상 뒤 2.5 WAR 이상', () => {
  const ps: PlayerSeason[] = [
    { id: 'hurt', name: '', team: 'A', war: 3.5, prevWar: 0.2, prevIlDays: 120 },
    { id: 'steady', name: '', team: 'B', war: 5, prevWar: 4.5 },
    { id: 'slump', name: '', team: 'C', war: 2.6, prevWar: -0.5, prev2War: 3 },
  ];
  assert.equal(comeback(ps)?.id, 'hurt');
});
