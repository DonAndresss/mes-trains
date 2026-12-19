// Favoris enregistrés sur le téléphone (localStorage). Un favori = un couple de gares, valable dans les deux sens.
import { CONFIG } from './config.js';

const KEY = 'mestrains.favoris.v1';

export function loadFavorites() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(v)) return v.filter((f) => f && typeof f.a === 'string' && typeof f.b === 'string');
  } catch { /* stockage indisponible : on repart du favori par défaut */ }
  return [{ ...CONFIG.defaultFavorite }];
}

export function saveFavorites(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* ignoré */ }
}

export function samePair(f, o, d) {
  return (f.a === o && f.b === d) || (f.a === d && f.b === o);
}
