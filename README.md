# Mes Trains

Web app iPhone pour suivre le **RER A** et la **ligne L** : prochains départs en temps réel (« Maintenant ») et horaires prévus jusqu'à 7 jours (« Plus tard »), avec heure d'arrivée, retards, suppressions et perturbations.

- Une seule page, installable sur l'écran d'accueil.
- Aucune dépendance, aucune étape de compilation : HTML, CSS et JavaScript standards.
- Données : API PRIM d'Île-de-France Mobilités, via un petit relais Cloudflare qui garde la clé secrète.

## Contenu du dépôt

| Chemin | Rôle |
|---|---|
| `web/` | L'app (c'est ce dossier qui est mis en ligne) |
| `web/js/config.js` | **Réglages** : données réelles ou fictives, adresse du relais |
| `web/js/api.js` | Lecture des réponses PRIM (à corriger si le format PRIM change) |
| `web/js/mock.js` | Données fictives et scénarios de test |
| `web/stations.json` | Gares du RER A et de la ligne L (identifiants IDFM) |
| `worker/worker.js` | Le relais Cloudflare (adresses PRIM, contrôle des appels, cache) |
| `tools/serve.py` | Serveur local de test |
| `.github/workflows/` | Mise en ligne automatique et vérification hebdomadaire |
| `ARCHITECTURE.md`, `DECISIONS.md` | Fonctionnement et choix techniques |

## Tester en local

Prérequis : Python 3.

```
py tools/serve.py
```

Puis ouvrir http://127.0.0.1:8080. Options dans l'adresse (données fictives uniquement) :

- `?scenario=normal|perturbe|interrompu|fin|erreur` : scénario de test
- `?heure=08:10` : simule une autre heure
- `?source=live` : force les données réelles (si `relayUrl` est renseigné)

## Passer en données réelles

1. Déployer le relais (`worker/`) sur Cloudflare et y créer le secret `PRIM_API_KEY` (voir plus bas).
2. Dans `web/js/config.js` : `dataSource: 'live'` et `relayUrl: 'https://…workers.dev'`.
3. Dans le relais, variable `ALLOWED_ORIGINS` = adresse de l'app (ex. `https://compte.github.io`).

## Mettre en ligne

- **App** : chaque envoi sur `main` publie `web/` sur GitHub Pages (workflow « Mise en ligne »). Réglage initial : Settings > Pages > Source = GitHub Actions.
- **Relais** : `npx wrangler deploy` depuis `worker/`, ou copier `worker.js` dans l'éditeur Cloudflare (Workers > mes-trains-relais > Edit code).
- Après une modification des fichiers de l'app, changer `VERSION` dans `web/sw.js`.

## Installer sur l'iPhone

Ouvrir l'adresse de l'app dans Chrome (ou Safari) > Partager > « Ajouter à l'écran d'accueil ». Les favoris de l'app installée sont distincts de ceux de l'onglet du navigateur.

## Clé PRIM : procédure en cas de fuite

1. Sur prim.iledefrance-mobilites.fr > Mon compte : régénérer la clé.
2. Sur Cloudflare > Workers > mes-trains-relais > Settings > Variables : remplacer le secret `PRIM_API_KEY`.
3. Rien à changer dans le code. Ne jamais mettre la clé dans le dépôt.

## Surveillance

Le workflow « Vérification hebdomadaire » appelle `/health` du relais chaque lundi. En cas d'échec, GitHub envoie un e-mail. Il faut renseigner la variable de dépôt `RELAY_URL`.

## Si quelque chose casse

| Symptôme | Où regarder |
|---|---|
| « Clé API PRIM refusée » | Secret `PRIM_API_KEY` du relais, validité de la clé sur PRIM |
| « Réponse inattendue de l'API PRIM » | Format PRIM modifié : `web/js/api.js` (lecture) et `worker/worker.js` (adresses) |
| Une gare manque ou ne donne rien | `web/stations.json` (référentiel IDFM « arrets-lignes ») |
| L'app ne se met pas à jour | Changer `VERSION` dans `web/sw.js`, puis fermer et rouvrir l'app |
