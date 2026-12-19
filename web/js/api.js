// Source de données réelle : appels au relais Cloudflare, qui ajoute la clé PRIM.
// Si l'API PRIM change de format, c'est ici (lecture des réponses) et dans worker/worker.js (adresses) qu'il faut corriger.
//
// Toutes les sources renvoient le même format de train :
//   { line: 'A'|'L', terminus, depPlanned: Date, dep: Date, arr: Date|null, cancelled: bool, realtime: bool }
// et de perturbation :
//   { line: 'A'|'L', level: 'perturbe'|'interrompu', detail: texte, end: Date|null }
import { CONFIG } from './config.js';
import { ApiError } from './errors.js';
import { createMockApi } from './mock.js';

const LINE_IDS = { A: 'C01742', L: 'C01740' };
const lineFromRef = (ref) => (/C01742/.test(ref || '') ? 'A' : /C01740/.test(ref || '') ? 'L' : null);

export function createApi(source, { scenario, stationName }) {
  if (source === 'live') return liveApi(stationName);
  return createMockApi(scenario, stationName);
}

async function get(path, params) {
  const url = new URL(CONFIG.relayUrl + path);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  let res;
  try {
    res = await fetch(url, { headers: { accept: 'application/json' } });
  } catch {
    throw new ApiError('network');
  }
  if (res.status === 401 || res.status === 403) throw new ApiError('auth');
  if (!res.ok) throw new ApiError('http', 'code ' + res.status);
  try { return await res.json(); } catch { throw new ApiError('format'); }
}

// Texte brut (les messages PRIM peuvent contenir du HTML : on ne garde que le texte, jamais le balisage).
function plainText(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
}

const val = (x) => (Array.isArray(x) ? x[0] && x[0].value : x && typeof x === 'object' ? x.value : x);
const date = (s) => (s ? new Date(s) : null);

// SIRI Lite StopMonitoring -> liste de passages
function parseVisits(json) {
  const deliveries = json && json.Siri && json.Siri.ServiceDelivery && json.Siri.ServiceDelivery.StopMonitoringDelivery;
  if (!Array.isArray(deliveries)) throw new ApiError('format');
  const visits = deliveries.flatMap((d) => d.MonitoredStopVisit || []);
  return visits.map((v) => {
    const j = v.MonitoredVehicleJourney || {};
    const c = j.MonitoredCall || {};
    return {
      ref: (j.FramedVehicleJourneyRef && j.FramedVehicleJourneyRef.DatedVehicleJourneyRef) || v.ItemIdentifier,
      line: lineFromRef(val(j.LineRef)),
      terminus: val(j.DestinationName) || val(c.DestinationDisplay) || '',
      aimedDep: date(c.AimedDepartureTime),
      expDep: date(c.ExpectedDepartureTime),
      aimedArr: date(c.AimedArrivalTime),
      expArr: date(c.ExpectedArrivalTime),
      cancelled: c.DepartureStatus === 'cancelled' || c.ArrivalStatus === 'cancelled',
    };
  }).filter((x) => x.line && x.ref);
}

// Navitia "20261222T091500" (heure de Paris) -> Date
function navDate(s) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/.exec(s || '');
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}
const navFormat = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`;
};

function liveApi() {
  return {
    // Temps réel : passages à la gare de départ, recoupés avec ceux de la gare d'arrivée (même course).
    async realtime(o, d) {
      const [from, to] = await Promise.all([get('/departures', { stop: o }), get('/departures', { stop: d })]);
      const atDest = new Map(parseVisits(to).map((v) => [v.ref, v]));
      return parseVisits(from)
        .filter((v) => v.aimedDep || v.expDep)
        .map((v) => {
          const dv = atDest.get(v.ref);
          const dep = v.expDep || v.aimedDep;
          const arr = dv ? dv.expArr || dv.aimedArr || dv.expDep || dv.aimedDep : null;
          if (!arr || arr <= dep) return null; // ce train ne dessert pas la gare d'arrivée (ou hors horizon)
          return { line: v.line, terminus: v.terminus, depPlanned: v.aimedDep || dep, dep, arr, cancelled: v.cancelled, realtime: true };
        })
        .filter(Boolean)
        .sort((a, b) => a.dep - b.dep);
    },

    // Horaires prévus (plusieurs jours à l'avance) : calculateur d'itinéraires Navitia, trains directs A et L uniquement.
    async planned(o, d, when, represents, count) {
      const json = await get('/journeys', {
        from: o, to: d, datetime: navFormat(when),
        represents: represents === 'arrive' ? 'arrival' : 'departure', count: String(count),
      });
      if (!json || !Array.isArray(json.journeys)) {
        if (json && json.error) return []; // ex. aucun trajet trouvé
        throw new ApiError('format');
      }
      return json.journeys.map((j) => {
        const pt = (j.sections || []).filter((s) => s.type === 'public_transport');
        if (pt.length !== 1) return null;
        const s = pt[0];
        const info = s.display_informations || {};
        const line = lineFromRef((s.links || []).map((l) => l.id).join(' ')) || (['A', 'L'].includes(info.code) ? info.code : null);
        if (!line) return null;
        const dep = navDate(s.departure_date_time);
        return {
          line, terminus: info.direction || info.headsign || '',
          depPlanned: navDate(s.base_departure_date_time) || dep, dep,
          arr: navDate(s.arrival_date_time), cancelled: false, realtime: false,
        };
      }).filter(Boolean).sort((a, b) => a.dep - b.dep);
    },

    // Perturbations en cours sur les lignes du trajet (Navitia line_reports).
    async disruptions(lines) {
      const lists = await Promise.all(lines.map(async (line) => {
        const json = await get('/disruptions', { line: LINE_IDS[line] });
        const now = new Date();
        return (json.disruptions || []).filter((x) => x.status === 'active').map((x) => {
          const effect = x.severity && x.severity.effect;
          const level = effect === 'NO_SERVICE' ? 'interrompu'
            : ['SIGNIFICANT_DELAYS', 'REDUCED_SERVICE', 'DETOUR', 'MODIFIED_SERVICE'].includes(effect) ? 'perturbe' : null;
          if (!level) return null;
          const msgs = x.messages || [];
          const title = msgs.find((m) => m.channel && (m.channel.types || []).includes('title')) || msgs[0];
          const period = (x.application_periods || []).find((p) => navDate(p.begin) <= now && now <= navDate(p.end));
          return { line, level, detail: plainText(title && title.text) || plainText(x.cause), end: period ? navDate(period.end) : null };
        }).filter(Boolean);
      }));
      return lists.flat();
    },
  };
}
