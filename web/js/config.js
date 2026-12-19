// Réglages de l'app. C'est le seul fichier à modifier pour passer en données réelles.
export const CONFIG = {
  // 'mock' = données fictives, 'live' = données réelles PRIM via le relais.
  // Surcharge possible dans l'adresse : ?source=mock ou ?source=live
  dataSource: 'live',

  // Scénario des données fictives : normal | perturbe | interrompu | fin | erreur
  // Surcharge possible dans l'adresse : ?scenario=interrompu
  mockScenario: 'perturbe',

  // Adresse du relais Cloudflare (sans / final). Vide = données fictives forcées.
  relayUrl: 'https://mes-trains-relais.ddrame045.workers.dev',

  // Actualisation automatique en mode « Maintenant », en secondes.
  refreshSeconds: 30,

  // Lien « Plus d'informations » du bandeau de perturbation, par ligne.
  infoUrl: { A: 'https://x.com/RER_A' },

  // Favori créé au premier lancement : Cergy Saint-Christophe ⇄ La Défense.
  defaultFavorite: { a: '47897', b: '470549' },
};
