# Décisions

**Décembre 2026**

1. **Web app plutôt qu'app iOS native.** Pas de Mac disponible, pas d'abonnement Apple (99 €/an), test possible depuis Windows. Contreparties acceptées : pas de widget, notifications limitées.
2. **Un relais Cloudflare.** La clé PRIM ne doit pas être lisible dans la page. Le relais est un seul fichier au format standard des fonctions serverless, transposable chez un autre hébergeur.
3. **Aucun framework ni dépendance.** Le code reste lisible et modifiable dans plusieurs années, sans outil de compilation.
4. **Une seule page.** « Maintenant » (temps réel, comme les écrans en gare) et « Plus tard » (horaires prévus, comme un calculateur d'itinéraire) dans le même écran.
5. **Trains directs RER A et ligne L uniquement.** Les trajets avec correspondance ne sont pas gérés.
6. **Un favori par couple de gares**, valable dans les deux sens ; sens proposé selon l'heure (retour en semaine après 14 h). Pas d'étiquettes.
7. **Données fictives conservées** (`?scenario=`) pour tester l'interface même si l'API change ou tombe.
8. **Couleurs** : bleu foncé #002991 (celui du logo PayPal) / #0070BA. **Nom** : « Mes Trains ». **Icône** : train vu de côté, blanc sur bleu, générée par `tools/make_icons.py`.
