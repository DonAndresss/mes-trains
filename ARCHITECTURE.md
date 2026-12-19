# Architecture

```
iPhone (web app)  ──HTTPS──>  Relais Cloudflare  ──HTTPS + clé──>  API PRIM (IDFM)
 web/ sur GitHub Pages          worker/worker.js                     prochains passages, Navitia
```

## L'app (`web/`)

- `index.html` : structure de l'écran unique. `styles.css` : apparence (bleus #003087 / #0070BA).
- `js/app.js` : état, affichage, événements, actualisation toutes les 30 s (uniquement app visible).
- `js/api.js` : source réelle. `js/mock.js` : source fictive. Les deux renvoient le même format :
  - train : `{ line, terminus, depPlanned, dep, arr, cancelled, realtime }`
  - perturbation : `{ line, level: 'perturbe'|'interrompu', detail, end }`
- `js/favorites.js` : favoris dans le stockage du téléphone (`mestrains.favoris.v1`), un favori par couple de gares.
- `js/clock.js` : heure courante (heure simulée possible en données fictives).
- `sw.js` : met les fichiers de l'app en cache pour l'ouvrir sans réseau.
- Les derniers horaires « Maintenant » sont gardés (`mestrains.dernier.v1`, 3 h max) et réaffichés en cas de coupure.

## Les données

| Besoin | Appel PRIM (fait par le relais) | Lecture (app) |
|---|---|---|
| Maintenant | `stop-monitoring` (SIRI Lite) sur la gare de départ **et** la gare d'arrivée | On garde les trains présents aux deux gares (même course) : heure d'arrivée réelle et garantie de desserte |
| Plus tard | Navitia `journeys`, trains directs A et L, horaires prévus | Une section de transport par trajet |
| Perturbations | Navitia `line_reports` par ligne | Seules les perturbations actives ; `NO_SERVICE` = interrompu, retards/service réduit = perturbé |

Identifiants : gare = `monomodalStopPlace` du référentiel IDFM (ex. 47897 = Cergy Saint-Christophe), RER A = `C01742`, ligne L = `C01740`.

## Le relais (`worker/worker.js`)

- Seules 3 routes (+ `/health`), paramètres contrôlés : impossible de s'en servir pour appeler autre chose.
- Répond uniquement aux adresses listées dans `ALLOWED_ORIGINS`.
- Cache : 20 s (temps réel), 60 s (perturbations), 5 min (horaires prévus).
- Clé dans le secret Cloudflare `PRIM_API_KEY`.

## Sécurité

- Aucun texte venant de l'API n'est inséré comme HTML (échappement systématique, messages convertis en texte brut).
- Aucune donnée personnelle : seuls les favoris (noms de gares) restent sur le téléphone.
