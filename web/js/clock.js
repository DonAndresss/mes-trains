// Horloge de l'app. Avec les données fictives, ?heure=08:10 dans l'adresse simule une autre heure (pour tester).
const params = new URLSearchParams(location.search);
const fake = /^(\d{1,2}):(\d{2})$/.exec(params.get('heure') || '');
let offset = 0;
if (fake && params.get('source') !== 'live') {
  const t = new Date();
  t.setHours(+fake[1], +fake[2], 0, 0);
  offset = t.getTime() - Date.now();
}

export const clock = () => Date.now() + offset;
