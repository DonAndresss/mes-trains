// Données fictives : même interface que la source réelle (api.js), pour tester sans clé ni réseau.
// Les tracés sont réalistes (ordre des gares), les horaires et fréquences sont inventés.
import { ApiError } from './errors.js';
import { clock } from './clock.js';

// [identifiant de gare, minutes depuis la gare précédente]
const A_WEST = {
  cergy: [['43104', 0], ['47897', 3], ['44559', 3], ['47879', 3], ['43114', 3], ['46647', 4], ['473109', 4], ['43191', 3], ['43082', 3], ['43170', 4], ['43169', 3]],
  poissy: [['47874', 0], ['47915', 4], ['473109', 4], ['43191', 3], ['43082', 3], ['43170', 4], ['43169', 3]],
  sgl: [['43198', 0], ['43237', 3], ['53784', 2], ['53783', 3], ['58875', 3], ['43171', 3], ['43169', 2]],
};
const A_TRUNK = [['470549', 4], ['58759', 4], ['45873', 3], ['45102', 2], ['470195', 3], ['473875', 3], ['43224', 3]];
const A_EAST = {
  boissy: [['47238', 3], ['47886', 2], ['43135', 3], ['44801', 2], ['43234', 2], ['58270', 2], ['43146', 2], ['58792', 3], ['43094', 3]],
  chessy: [['47900', 3], ['43172', 3], ['43101', 2], ['474082', 3], ['58937', 2], ['44199', 3], ['43152', 2], ['43207', 2], ['58874', 4], ['43213', 3], ['43239', 3]],
};
const L_BASE = [['58566', 0], ['45493', 3], ['43112', 2], ['43069', 3], ['47923', 2]];
const L_WEST = [['43118', 2], ['470549', 3], ['43184', 2], ['43205', 3], ['43196', 3]];
const L = {
  versailles: [...L_BASE, ...L_WEST, ['422065', 2], ['47767', 2], ['43241', 2], ['46689', 2], ['43167', 2], ['44602', 2]],
  stnom: [...L_BASE, ...L_WEST, ['47770', 4], ['43216', 2], ['47880', 3], ['47790', 2], ['473506', 3], ['43248', 2], ['47937', 3], ['47954', 3]],
  nanterre: [...L_BASE, ['47969', 3], ['47412', 2], ['43170', 4]],
  cergy: [['58566', 0], ['43082', 12], ['43191', 3], ['473109', 3], ['46647', 4], ['43114', 4], ['47879', 3], ['44559', 3], ['47897', 3], ['43104', 3]],
};

const SERVICES = [
  { line: 'A', path: [...A_WEST.cergy, ...A_TRUNK, ...A_EAST.chessy], h: 20, p: 2 },
  { line: 'A', path: [...A_WEST.cergy, ...A_TRUNK, ...A_EAST.boissy], h: 20, p: 12 },
  { line: 'A', path: [...A_WEST.poissy, ...A_TRUNK, ...A_EAST.boissy], h: 20, p: 7 },
  { line: 'A', path: [...A_WEST.sgl, ...A_TRUNK, ...A_EAST.boissy], h: 20, p: 4 },
  { line: 'A', path: [...A_WEST.sgl, ...A_TRUNK, ...A_EAST.chessy], h: 20, p: 14 },
  { line: 'L', path: L.cergy, h: 20, p: 9 },
  { line: 'L', path: L.versailles, h: 15, p: 6 },
  { line: 'L', path: L.stnom, h: 30, p: 11 },
  { line: 'L', path: L.nanterre, h: 15, p: 3 },
];

// Chaque service circule dans les deux sens. On précalcule les minutes cumulées par gare.
const RUNS = [];
for (const s of SERVICES) {
  let t = 0;
  const fwd = s.path.map(([id, m]) => { t += m; return [id, t]; });
  const total = t;
  const rev = [...fwd].reverse().map(([id, m]) => [id, total - m]);
  RUNS.push({ line: s.line, h: s.h, p: s.p, stops: new Map(fwd), end: fwd[fwd.length - 1][0] });
  RUNS.push({ line: s.line, h: s.h, p: s.p + 5, stops: new Map(rev), end: rev[rev.length - 1][0] });
}

const FIRST = 330;  // 05:30, premier départ de terminus
const LAST = 1485;  // 00:45, dernier départ de terminus

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const midnight = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const minutesOf = (d) => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;

// Tous les trains directs de o vers d pour le jour de `day`, avec retards et suppressions selon le scénario.
function trainsFor(o, d, day, scenario, realtimeWindow) {
  const base = midnight(day).getTime();
  const weekend = [0, 6].includes(day.getDay());
  const nowMin = minutesOf(new Date(clock()));
  const out = [];
  for (const r of RUNS) {
    if (!r.stops.has(o) || !r.stops.has(d) || r.stops.get(d) <= r.stops.get(o)) continue;
    const h = r.line === 'L' && weekend ? Math.round(r.h * 1.5) : r.h;
    for (let m0 = FIRST + (r.p % h); m0 <= LAST; m0 += h) {
      const k = Math.round(m0 / h) + r.p;
      const depT = m0 + r.stops.get(o);
      let delay = 0;
      let cancelled = false;
      if (realtimeWindow && depT >= nowMin - 5 && depT <= nowMin + 60) {
        if (r.line === 'A' && scenario === 'perturbe') { if (k % 4 === 1) delay = 4; if (k % 7 === 3) cancelled = true; }
        if (r.line === 'A' && scenario === 'interrompu') cancelled = true;
        if (r.line === 'L' && scenario !== 'normal' && k % 3 === 2) delay = 2;
      }
      out.push({
        line: r.line,
        terminusId: r.end,
        depPlanned: new Date(base + depT * 60000),
        dep: new Date(base + (depT + delay) * 60000),
        arr: new Date(base + (m0 + r.stops.get(d) + delay) * 60000),
        cancelled,
        realtime: realtimeWindow,
      });
    }
  }
  return out.sort((a, b) => a.dep - b.dep);
}

export function createMockApi(scenario, stationName) {
  let calls = 0;
  const named = (list) => list.map(({ terminusId, ...t }) => ({ ...t, terminus: stationName(terminusId) }));
  const maybeFail = () => { calls += 1; if (scenario === 'erreur' && calls > 1) throw new ApiError('network'); };

  return {
    async realtime(o, d) {
      await wait(350);
      maybeFail();
      if (scenario === 'fin') return [];
      const now = clock();
      return named(trainsFor(o, d, new Date(clock()), scenario, true)
        .filter((t) => (t.cancelled ? t.depPlanned : t.dep) >= now - 30000 && t.dep - now <= 90 * 60000) // horizon temps réel ≈ 1 h 30
        .slice(0, 8));
    },

    async planned(o, d, date, when, count) {
      await wait(350);
      maybeFail();
      let day = new Date(date);
      let target = minutesOf(day);
      if (scenario === 'fin' && when === 'depart' && midnight(day).getTime() === midnight(new Date(clock())).getTime()) {
        day = new Date(midnight(day).getTime() + 86400000); target = 0;
      }
      const all = trainsFor(o, d, day, scenario, false);
      const base = midnight(day).getTime();
      if (when === 'arrive') {
        const ok = all.filter((t) => (t.arr - base) / 60000 <= target);
        return named(ok.slice(Math.max(0, ok.length - count)));
      }
      let ok = all.filter((t) => (t.depPlanned - base) / 60000 >= target).slice(0, count);
      if (!ok.length) ok = trainsFor(o, d, new Date(base + 86400000), scenario, false).slice(0, count);
      return named(ok);
    },

    async disruptions(lines) {
      await wait(200);
      if (!lines.includes('A') || !['perturbe', 'interrompu', 'erreur'].includes(scenario)) return [];
      const end = new Date(Math.ceil((clock() + (scenario === 'interrompu' ? 70 : 40) * 60000) / 900000) * 900000);
      return [{
        line: 'A',
        level: scenario === 'interrompu' ? 'interrompu' : 'perturbe',
        detail: 'Incident technique à Sartrouville.',
        end,
      }];
    },
  };
}
