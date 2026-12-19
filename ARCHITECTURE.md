# Architecture

```
iPhone (web app)  ──HTTPS──>  Relais Cloudflare  ──HTTPS + clé──>  API PRIM (IDFM)
 web/ sur GitHub Pages          worker/worker.js                     prochains passages, Navitia
```

## L'app (`web/`)

- `index.html` : structure de l'écran unique. `styles.css` : apparence (bleus #002991 / #0070BA).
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

Identifiants : dans l'app, une gare = sa zone d'arrêt IDFM (`id`, ex. 47897 = Cergy Saint-Christophe, sert aux favoris). Pour PRIM, on utilise sa zone de correspondance (`nav`, ex. 66858) : elle couvre tous les quais de la gare (RER A et ligne L), et c'est le seul identifiant accepté par le calculateur d'itinéraires (`stop_area:IDFM:66858`). Les deux sont dans `stations.json` (jeux open data IDFM « arrets-lignes » et « zones-d-arrets »). RER A = `C01742`, ligne L = `C01740`.

Vérifié avec les vraies réponses PRIM (19/12/2026) : temps réel (SIRI Lite), horaires prévus (départ et arrivée), perturbations. Les perturbations « gare » (pannes d'ascenseur, ~280 en permanence) sont écartées : on ne garde que celles qui touchent la ligne entière, et un seul bandeau par ligne. Le recoupement temps réel entre gare de départ et gare d'arrivée se fait par référence de course, puis par numéro de train.

## Le relais (`worker/worker.js`)

- Seules 4 routes (départs, horaires, perturbations, recherche de gare) + `/health`, paramètres contrôlés : impossible de s'en servir pour appeler autre chose.
- Répond uniquement aux adresses listées dans `ALLOWED_ORIGINS`.
- Cache : 20 s (temps réel), 60 s (perturbations), 5 min (horaires prévus).
- Clé dans le secret Cloudflare `PRIM_API_KEY`.

## Sécurité

- Aucun texte venant de l'API n'est inséré comme HTML (échappement systématique, messages convertis en texte brut).
- Aucune donnée personnelle : seuls les favoris (noms de gares) restent sur le téléphone.
