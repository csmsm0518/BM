# 게임이 만든 시즌(정규시즌 끝 상태 파일)의 리그 기록을 실제 KBO 2022~2026과 비교.
# 실행: python3 tools/simcheck/league_check.py simcheck-out/chk_rs1.json ...
import json, sys
BAT = ['pa','ab','h','d','t','hr','bb','hbp','k','r','sf','roe','gidp','rbi','sb','cs']
def load(fn):
    st = json.load(open(fn)); ls = st['origins'][0]['localStorage']
    return json.loads([x for x in ls if x['name'] == 'baseball-manager-save-v1'][0]['value'])
def rates(T, G, pitches=None, bf=None):
    bip = T['ab'] - T['k'] - T['hr'] + T['sf']
    out = {
        'R/G': T['r'] / G, 'K%': T['k'] / T['pa'], 'BB%': T['bb'] / T['pa'], 'HBP%': T['hbp'] / T['pa'], 'HR%': T['hr'] / T['pa'],
        'BABIP': (T['h'] - T['hr']) / bip, 'AVG': T['h'] / T['ab'], 'OBP': (T['h'] + T['bb'] + T['hbp']) / (T['ab'] + T['bb'] + T['hbp'] + T['sf']),
        'SLG': (T['h'] + T['d'] + 2 * T['t'] + 3 * T['hr']) / T['ab'], '2B/hit-in-play': T['d'] / (T['h'] - T['hr']), '3B/hit-in-play': T['t'] / (T['h'] - T['hr']),
        'SB att/G': (T['sb'] + T['cs']) / G, 'SB%': T['sb'] / max(1, T['sb'] + T['cs']), 'GDP/G': T['gidp'] / G, 'SF/G': T['sf'] / G,
        'ROE/G': T.get('roe', 0) / G, 'SH/G': T.get('sh', 0) / G, 'PA/G': T['pa'] / G,
    }
    if pitches and bf: out['P/PA'] = pitches / bf
    return out
real = json.load(open(__import__('os').path.join(__import__('os').path.dirname(__file__), '..', '..', 'data', 'kbo2026.json')))['files']['leagueTotals']['league']
def real_tot(y):
    b = real['batting'][str(y)]['default']; p = real['pitching'][str(y)]['default']
    return {'pa': b['PA'], 'ab': b['AB'], 'h': b['H'], 'd': b['2B'], 't': b['3B'], 'hr': b['HR'], 'bb': b['BB'], 'hbp': b['HP'], 'k': b['SO'], 'r': b['R'], 'sf': b['SF'], 'gidp': b['GDP'], 'roe': p['ROE'], 'rbi': b['RBI'], 'sb': b['SB'], 'cs': b['CS'], 'sh': b['SH']}, b['G']
rows = []
for fn in sys.argv[1:]:
    o = load(fn); r = o['runner']; T = {k: 0 for k in BAT}
    for row in r['bat']:
        for i, k in enumerate(BAT): T[k] += row[1 + i] if 1 + i < len(row) else 0
    G = sum(s['w'] + s['l'] + s['t'] for s in r['standings'])
    pitches = sum(row[11] if len(row) > 11 else 0 for row in r["pit"]); bf = sum(row[3] for row in r['pit'])
    rows.append((fn.split('/')[-1], rates(T, G, pitches, bf), T['pa'], bf))
R26, G26 = real_tot(2026); r26 = rates(R26, G26)
yrs = {y: rates(*real_tot(y)) for y in range(2022, 2027)}
keys = list(r26.keys()) + ['P/PA']
print(f"{'stat':16}{'real2026':>10}{'real22-26':>14}" + ''.join(f"{n[:12]:>14}" for n, _, _, _ in rows))
for k in keys:
    lo = min(v.get(k, float('nan')) for v in yrs.values()); hi = max(v.get(k, float('nan')) for v in yrs.values())
    print(f"{k:16}{r26.get(k, float('nan')):10.3f}{lo:7.3f}-{hi:.3f}" + ''.join(f"{x[1].get(k, float('nan')):14.3f}" for x in rows))
for n, _, pa, bf in rows: print(n, 'bat PA', pa, 'pit BF', bf)
