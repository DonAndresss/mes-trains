// Relais Mes Trains (Cloudflare Worker).
// Rôle : garder la clé PRIM secrète, n'autoriser que 3 appels précis, mettre les réponses en cache quelques secondes.
//
// Variables (Cloudflare > Worker > Settings > Variables) :
//   PRIM_API_KEY     secret : la clé PRIM (jamais dans le code ni dans le dépôt)
//   ALLOWED_ORIGINS  texte  : adresses autorisées, séparées par des virgules (ex. https://moncompte.github.io,http://127.0.0.1:8080)
//
// Routes :
// Les gares sont désignées par leur identifiant de zone de correspondance (ex. 66858 Cergy Saint-Christophe, 71517 La Défense).
//   GET /departures?stop=66858                                   prochains passages (temps réel)
//   GET /journeys?from=66858&to=71517&datetime=20261222T090000&represents=departure|arrival&count=7   horaires prévus
//   GET /disruptions?line=C01742                                 perturbations d'une ligne
//   GET /places?q=Houilles                                       recherche de gare (pour retrouver un identifiant)
//   GET /health                                                  vérifie que PRIM répond (pour la surveillance)

const PRIM = 'https://prim.iledefrance-mobilites.fr/marketplace';
const LINES = ['C01742', 'C01740']; // RER A, ligne L
const STOP = /^\d{3,7}$/;
const DATETIME = /^\d{8}T\d{6}$/;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const cors = allowed.includes(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
    }
    if (request.method !== 'GET') return reply({ error: 'method' }, 405, cors);
    if (!env.PRIM_API_KEY) return reply({ error: 'config' }, 500, cors);

    if (url.pathname === '/health') {
      const res = await primFetch(`${PRIM}/v2/navitia/line_reports/lines/${encodeURIComponent('line:IDFM:C01742')}/line_reports`, 300, env, ctx);
      return reply({ ok: res.ok, status: res.status }, res.ok ? 200 : 502, {});
    }

    // Les routes de données ne répondent qu'à l'app (adresse autorisée).
    if (!cors['Access-Control-Allow-Origin']) return reply({ error: 'origin' }, 403, {});

    const q = url.searchParams;
    let target;
    let ttl;
    if (url.pathname === '/departures') {
      const stop = q.get('stop') || '';
      if (!STOP.test(stop)) return reply({ error: 'stop' }, 400, cors);
      target = `${PRIM}/stop-monitoring?MonitoringRef=${encodeURIComponent(`STIF:StopArea:SP:${stop}:`)}`;
      ttl = 20;
    } else if (url.pathname === '/journeys') {
      const from = q.get('from') || '';
      const to = q.get('to') || '';
      const datetime = q.get('datetime') || '';
      const represents = q.get('represents') || 'departure';
      const count = Math.min(10, Math.max(1, parseInt(q.get('count') || '7', 10) || 7));
      if (!STOP.test(from) || !STOP.test(to) || !DATETIME.test(datetime) || !['departure', 'arrival'].includes(represents)) {
        return reply({ error: 'params' }, 400, cors);
      }
      const p = new URLSearchParams({
        from: `stop_area:IDFM:${from}`, // identifiant de zone de correspondance (champ "nav" de stations.json)
        to: `stop_area:IDFM:${to}`,
        datetime, datetime_represents: represents, count: String(count),
        max_nb_transfers: '0', data_freshness: 'base_schedule',
      });
      LINES.forEach((l) => p.append('allowed_id[]', `line:IDFM:${l}`));
      target = `${PRIM}/v2/navitia/journeys?${p}`;
      ttl = 300;
    } else if (url.pathname === '/disruptions') {
      const line = q.get('line') || '';
      if (!LINES.includes(line)) return reply({ error: 'line' }, 400, cors);
      target = `${PRIM}/v2/navitia/line_reports/lines/${encodeURIComponent(`line:IDFM:${line}`)}/line_reports`;
      ttl = 60;
    } else if (url.pathname === '/places') {
      // Recherche de gares (sert à retrouver les identifiants du calculateur d'itinéraires).
      const text = q.get('q') || '';
      if (!/^[\p{L}\d' -]{2,50}$/u.test(text)) return reply({ error: 'q' }, 400, cors);
      const p = new URLSearchParams({ q: text, 'type[]': 'stop_area', count: '5' });
      target = `${PRIM}/v2/navitia/places?${p}`;
      ttl = 86400;
    } else {
      return reply({ error: 'not_found' }, 404, cors);
    }

    const res = await primFetch(target, ttl, env, ctx);
    return new Response(res.body, {
      status: res.status,
      headers: { ...cors, 'Content-Type': res.headers.get('Content-Type') || 'application/json', 'Cache-Control': 'no-store' },
    });
  },
};

// Appel PRIM avec cache Cloudflare (la clé n'entre pas dans la clé de cache).
async function primFetch(target, ttl, env, ctx) {
  const cache = caches.default;
  const key = new Request(target);
  const hit = await cache.match(key);
  if (hit) return hit;
  let up;
  try {
    up = await fetch(target, { headers: { apikey: env.PRIM_API_KEY, Accept: 'application/json' } });
  } catch {
    return reply({ error: 'upstream' }, 502, {});
  }
  const res = new Response(up.body, {
    status: up.status,
    headers: { 'Content-Type': up.headers.get('Content-Type') || 'application/json', 'Cache-Control': `public, max-age=${ttl}` },
  });
  if (up.ok) ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

function reply(body, status, headers) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
