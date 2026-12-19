// Mes Trains : écran unique (favoris, trajet, Maintenant / Plus tard, liste des trains).
import { CONFIG } from './config.js';
import { createApi } from './api.js';
import { errorText } from './errors.js';
import { clock } from './clock.js';
import { loadFavorites, saveFavorites, samePair } from './favorites.js';

const $ = (sel) => document.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const hm = (d) => pad(d.getHours()) + ':' + pad(d.getMinutes());
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const sameDay = (a, b) => a.toDateString() === b.toDateString();

// ---------- Source de données ----------
const params = new URLSearchParams(location.search);
let source = params.get('source') || CONFIG.dataSource;
if (source === 'live' && !CONFIG.relayUrl) source = 'mock';
const scenario = params.get('scenario') || CONFIG.mockScenario;

// ---------- État ----------
const S = {
  stations: [], byId: new Map(),
  o: null, d: null,
  mode: 'now', dayOff: 0, planTime: '', when: 'depart', line: 'all',
  favs: loadFavorites(), field: 'o',
  rows: [], disruptions: [], nextFirst: null,
  fetchedAt: null, error: null, loading: false, firstLoad: true, seq: 0,
};
let api;

const station = (id) => S.byId.get(id);
const nameOf = (id) => (station(id) ? station(id).name : '?');
const shortName = (id) => nameOf(id).split(' - ')[0].replace(/\bSaint-/g, 'St-').replace(/\bSainte-/g, 'Ste-');
const commonLines = () => {
  const a = station(S.o), b = station(S.d);
  return a && b && S.o !== S.d ? a.lines.filter((l) => b.lines.includes(l)) : [];
};
const eveningReturn = () => { const n = new Date(clock()); return n.getDay() >= 1 && n.getDay() <= 5 && n.getHours() >= 14; };

// ---------- Dernières données (affichées au démarrage hors connexion) ----------
const LAST_KEY = 'mestrains.dernier.v1';
function saveLast() {
  if (S.mode !== 'now' || !S.fetchedAt) return;
  const rows = S.rows.map((r) => ({ ...r, depPlanned: +r.depPlanned, dep: +r.dep, arr: r.arr ? +r.arr : null }));
  try { localStorage.setItem(LAST_KEY, JSON.stringify({ o: S.o, d: S.d, at: +S.fetchedAt, rows })); } catch { /* ignoré */ }
}
function restoreLast() {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY));
    if (!v || v.o !== S.o || v.d !== S.d || clock() - v.at > 3 * 3600000) return;
    S.rows = v.rows.map((r) => ({ ...r, depPlanned: new Date(r.depPlanned), dep: new Date(r.dep), arr: r.arr ? new Date(r.arr) : null }));
    S.fetchedAt = new Date(v.at);
    S.firstLoad = false;
  } catch { /* ignoré */ }
}

// ---------- Chargement ----------
function planDate() {
  const [h, m] = (S.planTime || '08:00').split(':').map(Number);
  const d = new Date(clock()); d.setDate(d.getDate() + S.dayOff); d.setHours(h || 0, m || 0, 0, 0);
  return d;
}

async function load() {
  if (!commonLines().length) { S.loading = false; render(); return; }
  const seq = ++S.seq;
  S.loading = true;
  renderTop();
  try {
    if (S.mode === 'now') {
      const [rows, dis] = await Promise.all([
        api.realtime(S.o, S.d),
        api.disruptions(commonLines()).catch(() => S.disruptions),
      ]);
      if (seq !== S.seq) return;
      S.rows = rows; S.disruptions = dis; S.nextFirst = null;
      if (!rows.length) {
        const next = await api.planned(S.o, S.d, new Date(clock() + 60000), 'depart', 1).catch(() => []);
        if (seq !== S.seq) return;
        S.nextFirst = next[0] || null;
      }
    } else {
      const rows = await api.planned(S.o, S.d, planDate(), S.when, 7);
      if (seq !== S.seq) return;
      S.rows = rows; S.disruptions = [];
    }
    S.fetchedAt = new Date(clock()); S.error = null;
    saveLast();
  } catch (e) {
    if (seq !== S.seq) return;
    S.error = e;
  }
  S.loading = false; S.firstLoad = false;
  render();
}

// Changement de trajet ou de mode : on repart d'une liste vide (les anciens horaires ne correspondent plus).
function reload() {
  S.seq++;
  S.rows = []; S.disruptions = []; S.nextFirst = null; S.error = null; S.fetchedAt = null;
  S.firstLoad = true; S.line = 'all';
  if (S.mode === 'now') restoreLast();
  render();
  load();
}

function setTrip(o, d) { S.o = o; S.d = d; reload(); }

// ---------- Affichage ----------
function render() { renderTop(); renderList(); }

function renderTop() {
  $('#oName').textContent = nameOf(S.o);
  $('#dName').textContent = nameOf(S.d);
  $('#refresh').classList.toggle('spin', S.loading);

  let upd;
  if (S.mode === 'plan') upd = 'Horaires prévus';
  else if (!S.fetchedAt) upd = S.loading ? 'Chargement…' : 'Dernière mise à jour : —';
  else {
    const m = Math.floor((clock() - S.fetchedAt) / 60000);
    upd = 'Dernière mise à jour : ' + (m < 1 ? 'à l’instant' : 'il y a ' + m + ' min');
  }
  $('#updated').textContent = upd;

  const favHtml = S.favs.map((f, i) => {
    const on = samePair(f, S.o, S.d);
    return `<button type="button" class="chip" data-fav="${i}" aria-pressed="${on}">${esc(shortName(f.a))} ⇄ ${esc(shortName(f.b))}</button>`;
  }).join('');
  $('#favs').innerHTML = favHtml + '<button type="button" class="chip add" data-open>+ Autre trajet</button>';

  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === S.mode)));
  document.querySelectorAll('[data-when]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.when === S.when)));
  $('#plan').hidden = S.mode !== 'plan';

  $('#foot').textContent = source === 'mock'
    ? 'Données fictives (scénario « ' + scenario + ' »)'
    : S.mode === 'now' ? 'Actualisation automatique' : 'Le temps réel prend le relais à l’approche du départ';
}

const empty = (title, text = '') => `<div class="empty"><strong>${esc(title)}</strong>${esc(text)}</div>`;

function dayWord(d) {
  const now = new Date(clock());
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  if (sameDay(d, now)) return 'aujourd’hui';
  if (sameDay(d, tomorrow)) return 'demain';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

function rowHtml(r, now) {
  const delay = Math.round((r.dep - r.depPlanned) / 60000);
  const late = !r.cancelled && delay >= 1;
  const wait = Math.floor((r.dep - now) / 60000);
  let st, stCls = '';
  if (S.mode === 'plan') { st = 'Prévu'; stCls = 'plan'; }
  else if (r.cancelled) { st = 'Supprimé'; stCls = 'cx'; }
  else if (wait < 1) { st = 'Départ imminent'; stCls = late ? 'late' : ''; }
  else { st = 'dans ' + (wait < 60 ? wait + ' min' : Math.floor(wait / 60) + ' h ' + pad(wait % 60)); stCls = late ? 'late' : ''; }
  const shown = r.cancelled ? r.depPlanned : r.dep;
  const dur = r.arr ? Math.round((r.arr - r.dep) / 60000) + ' min' : '';
  return `<div class="row${r.cancelled ? ' cx' : ''}">
    <div class="when">
      <div><span class="t">${hm(shown)}</span>${late ? `<span class="delay"> · +${delay} min</span>` : ''}</div>
      <div class="st ${stCls}">${esc(st)}</div>
    </div>
    <div class="mid"><span class="badge ${esc(r.line)}">${esc(r.line)}</span><span class="term">${esc(r.terminus)}</span></div>
    <div class="arr"><div class="lbl2">Arrivée</div><div class="v${late ? ' late' : ''}">${r.cancelled || !r.arr ? '—' : hm(r.arr)}</div><div class="dur">${r.cancelled ? '' : esc(dur)}</div></div>
  </div>`;
}

function renderList() {
  const now = clock();
  const list = $('#list');

  // Titre de la liste
  if (S.mode === 'plan') {
    const d = planDate();
    $('#listTitle').textContent = `${dayWord(d).replace(/^./, (c) => c.toUpperCase())} · ${S.when === 'arrive' ? 'arrivée avant' : 'départ après'} ${hm(d)}`;
  } else $('#listTitle').textContent = 'Prochains départs';

  // Lignes visibles (hors trains déjà partis)
  let rows = S.mode === 'now' ? S.rows.filter((r) => (r.cancelled ? r.depPlanned : r.dep) >= now - 30000) : S.rows;
  const lines = [...new Set(rows.map((r) => r.line))].sort();
  if (!lines.includes(S.line)) S.line = 'all';
  $('#filters').innerHTML = lines.length > 1
    ? [['all', 'Tous', 'Toutes les lignes'], ['A', 'A', 'RER A seulement'], ['L', 'L', 'Ligne L seulement']]
      .map(([id, t, aria]) => `<button type="button" data-line="${id}" aria-label="${aria}" aria-pressed="${S.line === id}">${t}</button>`).join('')
    : '';
  if (S.line !== 'all') rows = rows.filter((r) => r.line === S.line);

  // Bandeau de perturbation (seulement s'il y en a une, en mode Maintenant)
  // Seulement pour les lignes qui font vraiment le trajet (ex. pas la ligne L entre Cergy et La Défense),
  // et un seul bandeau par ligne : le plus grave (le détail complet est derrière « Plus d'informations »).
  const serving = lines.length ? lines : S.nextFirst ? [S.nextFirst.line] : commonLines();
  const dis = S.mode !== 'now' ? [] : serving
    .filter((l) => S.line === 'all' || l === S.line)
    .map((l) => {
      const all = S.disruptions.filter((x) => x.line === l);
      return all.find((x) => x.level === 'interrompu') || all[0];
    })
    .filter(Boolean);
  $('#banners').innerHTML = dis.map((x) => {
    const end = x.end ? (sameDay(x.end, new Date(clock())) ? hm(x.end) : dayWord(x.end) + ' à ' + hm(x.end)) : '';
    const url = CONFIG.infoUrl[x.line];
    return `<div class="banner ${x.level === 'interrompu' ? 'interrompu' : 'perturbe'}" role="status">
      <span class="badge ${esc(x.line)}">${esc(x.line)}</span>
      <div><strong>${x.level === 'interrompu' ? 'Trafic interrompu' : 'Trafic perturbé'}</strong>
      ${x.detail ? `<div>${esc(x.detail)}</div>` : ''}
      ${end ? `<div>Reprise estimée : ${esc(end)}</div>` : ''}
      ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">Plus d’informations</a>` : ''}</div>
    </div>`;
  }).join('');

  // Bandeau gris : mise à jour impossible, on garde les derniers horaires
  const status = $('#status');
  if (S.error && !S.firstLoad && S.fetchedAt) {
    status.hidden = false;
    status.textContent = (S.error.kind === 'network' ? 'Hors connexion' : 'Mise à jour impossible') + ' · horaires de ' + hm(S.fetchedAt);
  } else status.hidden = true;

  // Contenu
  if (S.o === S.d) { list.innerHTML = empty('Choisissez deux gares différentes.'); return; }
  if (!commonLines().length) { list.innerHTML = empty('Pas de train direct entre ces gares.', 'Les trajets avec correspondance ne sont pas gérés.'); return; }
  if (S.firstLoad && S.loading) { list.innerHTML = '<div class="card" aria-label="Chargement">' + '<div class="skel"></div>'.repeat(5) + '</div>'; return; }
  if (S.firstLoad && S.error) { list.innerHTML = empty('Impossible de charger les horaires.', errorText(S.error)); return; }
  if (!rows.length) {
    if (S.mode === 'plan') list.innerHTML = empty('Aucun train direct à cet horaire.');
    else if (S.nextFirst) list.innerHTML = empty('Plus de train direct pour le moment.', `Prochain départ prévu ${dayWord(S.nextFirst.dep)} à ${hm(S.nextFirst.dep)}.`);
    else list.innerHTML = empty('Aucun train direct dans l’heure.');
    return;
  }
  list.innerHTML = '<div class="card">' + rows.slice(0, 7).map((r) => rowHtml(r, now)).join('') + '</div>';
}

// ---------- Panneau « Autre trajet » ----------
function renderSheet() {
  $('#pickO').textContent = nameOf(S.o);
  $('#pickD').textContent = nameOf(S.d);
  document.querySelectorAll('.pick').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.field === S.field)));
  const label = S.field === 'o' ? 'Rechercher la gare de départ' : 'Rechercher la gare d’arrivée';
  const input = $('#search');
  input.placeholder = label; input.setAttribute('aria-label', label);
  renderSuggestions();
  const isFav = S.favs.some((f) => samePair(f, S.o, S.d));
  const btn = $('#favBtn');
  btn.textContent = isFav ? 'Retirer des favoris' : 'Ajouter aux favoris';
  btn.classList.toggle('remove', isFav);
  btn.disabled = !isFav && !commonLines().length;
}

function renderSuggestions() {
  const q = norm($('#search').value.trim());
  const list = S.stations.filter((s) => !q || norm(s.name).includes(q));
  $('#sugg').innerHTML = list.length
    ? list.map((s) => `<button type="button" data-station="${esc(s.id)}"><span class="nm">${esc(s.name)}</span><span class="bs">${s.lines.map((l) => `<span class="badge ${esc(l)}">${esc(l)}</span>`).join('')}</span></button>`).join('')
    : '<div class="none">Aucune gare du RER A ou de la ligne L ne correspond.</div>';
}

function openSheet() {
  S.field = 'o';
  $('#search').value = '';
  $('#sheet').hidden = false;
  renderSheet();
}
function closeSheet() { $('#sheet').hidden = true; }

// ---------- Événements ----------
function bind() {
  $('#refresh').addEventListener('click', () => load());
  $('#swap').addEventListener('click', () => setTrip(S.d, S.o));

  $('#favs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-open')) return openSheet();
    const f = S.favs[+b.dataset.fav];
    if (!f || samePair(f, S.o, S.d)) return;
    const [o, d] = eveningReturn() ? [f.b, f.a] : [f.a, f.b];
    setTrip(o, d);
  });

  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    if (S.mode === b.dataset.mode) return;
    S.mode = b.dataset.mode; reload();
  }));
  document.querySelectorAll('[data-when]').forEach((b) => b.addEventListener('click', () => {
    if (S.when === b.dataset.when) return;
    S.when = b.dataset.when; reload();
  }));
  $('#day').addEventListener('change', (e) => { S.dayOff = +e.target.value; reload(); });
  $('#time').addEventListener('change', (e) => { if (e.target.value) { S.planTime = e.target.value; reload(); } });

  $('#filters').addEventListener('click', (e) => {
    const b = e.target.closest('[data-line]');
    if (b) { S.line = b.dataset.line; renderList(); }
  });

  $('#sheetClose').addEventListener('click', closeSheet);
  $('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });
  document.querySelectorAll('.pick').forEach((b) => b.addEventListener('click', () => {
    S.field = b.dataset.field; $('#search').value = ''; renderSheet(); $('#search').focus();
  }));
  $('#search').addEventListener('input', renderSuggestions);
  $('#sugg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-station]');
    if (!b) return;
    const id = b.dataset.station;
    if (S.field === 'o') { S.o = id; S.field = 'd'; } else { S.d = id; }
    $('#search').value = '';
    reload();
    renderSheet();
  });
  $('#favBtn').addEventListener('click', () => {
    const i = S.favs.findIndex((f) => samePair(f, S.o, S.d));
    if (i >= 0) S.favs.splice(i, 1);
    else S.favs.push({ a: S.o, b: S.d });
    saveFavorites(S.favs);
    renderSheet(); renderTop();
  });

  // Actualisation : toutes les 30 s en mode Maintenant, uniquement app visible.
  setInterval(() => {
    if (document.hidden) return;
    const due = S.mode === 'now' && !S.loading && (!S.fetchedAt || clock() - S.fetchedAt >= CONFIG.refreshSeconds * 1000);
    if (due) load(); else render();
  }, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.mode === 'now') load(); });
}

function fillPlanControls() {
  const sel = $('#day');
  const opts = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(clock()); d.setDate(d.getDate() + i);
    const lab = d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
    opts.push(`<option value="${i}">${esc(i === 0 ? 'Aujourd’hui' : i === 1 ? 'Demain · ' + lab : lab)}</option>`);
  }
  sel.innerHTML = opts.join('');
  const next = new Date(clock()); next.setHours(next.getHours() + 1);
  S.planTime = pad(next.getHours()) + ':00';
  $('#time').value = S.planTime;
}

// ---------- Démarrage ----------
async function start() {
  try {
    S.stations = await (await fetch('stations.json')).json();
  } catch {
    $('#list').innerHTML = empty('Impossible de charger la liste des gares.');
    return;
  }
  S.byId = new Map(S.stations.map((s) => [s.id, s]));
  api = createApi(source, { scenario, stationName: nameOf, navId: (id) => (station(id) && station(id).nav) || id });

  const f = S.favs.find((x) => station(x.a) && station(x.b)) || CONFIG.defaultFavorite;
  [S.o, S.d] = eveningReturn() ? [f.b, f.a] : [f.a, f.b];

  fillPlanControls();
  bind();
  reload();

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}

start();
