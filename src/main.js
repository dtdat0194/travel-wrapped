import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import {
  createMap,
  createLabelMarker,
  createVehicleMarker,
  fitTrip,
  renderAnimationMap,
  renderEditMap,
  updateLabelMarker,
  updateVehicleMarker,
} from './map-view.js';
import { reversePlace, searchPlaces } from './geocode.js';
import { resolveLegPath } from './routing.js';
import { History } from './history.js';
import {
  ICONS,
  LEG_COLORS,
  MODES,
  addPlace,
  createPlace,
  defaultIconForMode,
  emptyTrip,
  flagEmoji,
  loadTrip,
  removePlace,
  reorderPlaces,
  saveTrip,
  updateLeg,
  updatePlace,
} from './trip.js';
import { formatDistance, formatTime } from './geo.js';
import { buildTimeline, stateAt, stopTimestamp } from './timeline.js';
import { modeGlyph } from './vehicles.js';

const app = document.querySelector('#app');
app.innerHTML = `
  <div class="app" id="shell">
    <aside class="sidebar">
      <div class="brand">
        <div>
          <h1>Travel Wrapped</h1>
          <p>Your year, drawn on a map</p>
        </div>
        <div class="icon-row">
          <button class="icon-btn" id="undoBtn" title="Undo" type="button">↶</button>
          <button class="icon-btn" id="redoBtn" title="Redo" type="button">↷</button>
        </div>
      </div>
      <div class="places-head">
        <h2 id="placeCount">0 places</h2>
      </div>
      <div class="places-list" id="placesList"></div>
    </aside>
    <section class="stage">
      <div id="map"></div>
      <div class="topbar">
        <div class="search-wrap">
          <div class="search-box">
            <span class="mag">⌕</span>
            <input id="searchInput" type="search" placeholder="Search places..." autocomplete="off" />
            <div class="results" id="results"></div>
          </div>
          <button class="add-btn" id="addBtn" type="button" title="Add place">+</button>
        </div>
        <button class="options-btn" id="optionsBtn" type="button">Options</button>
      </div>
      <div class="panel" id="optionsPanel"></div>
      <div class="panel" id="legPanel"></div>
      <div class="overlay" id="overlay"></div>
      <div class="toast" id="toast"></div>
    </section>
    <footer class="playback">
      <button class="play-btn" id="playBtn" type="button" title="Play">▶</button>
      <div class="time" id="timeLabel">0:00 / 0:00</div>
      <div class="timeline" id="timeline"></div>
      <button class="fs-btn" id="fsBtn" type="button">Fullscreen</button>
    </footer>
  </div>
`;

const els = {
  shell: document.querySelector('#shell'),
  placesList: document.querySelector('#placesList'),
  placeCount: document.querySelector('#placeCount'),
  searchInput: document.querySelector('#searchInput'),
  results: document.querySelector('#results'),
  addBtn: document.querySelector('#addBtn'),
  optionsBtn: document.querySelector('#optionsBtn'),
  optionsPanel: document.querySelector('#optionsPanel'),
  legPanel: document.querySelector('#legPanel'),
  overlay: document.querySelector('#overlay'),
  toast: document.querySelector('#toast'),
  playBtn: document.querySelector('#playBtn'),
  timeLabel: document.querySelector('#timeLabel'),
  timeline: document.querySelector('#timeline'),
  fsBtn: document.querySelector('#fsBtn'),
  undoBtn: document.querySelector('#undoBtn'),
  redoBtn: document.querySelector('#redoBtn'),
};

const history = new History(loadTrip());
let trip = history.present;
let timeline = buildTimeline(trip);
let viewMode = 'edit';
let currentTime = 0;
let playing = false;
let lastFrame = 0;
let selectedLegId = null;
let searchHits = [];
let searchIndex = 0;
let searchTimer = 0;
let saveTimer = 0;
let dragFrom = null;
let toastTimer = 0;

const map = createMap('map');
const vehicleHandle = { current: null };
const labelHandle = { current: null };
let mapReady = false;
let pendingFit = false;

function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2800);
}

function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveTrip(trip), 200);
}

function commit(next, { fit = false } = {}) {
  trip = history.push(next);
  timeline = buildTimeline(trip);
  persist();
  viewMode = 'edit';
  playing = false;
  currentTime = 0;
  renderAll();
  if (fit) {
    if (mapReady) fitTrip(map, trip);
    else pendingFit = true;
  }
}

function replaceTrip(next) {
  trip = history.replace(next);
  timeline = buildTimeline(trip);
  persist();
  renderAll();
}

async function refreshLegRoute(legId) {
  const leg = trip.legs.find((item) => item.id === legId);
  if (!leg) return;
  const from = trip.places.find((p) => p.id === leg.fromId);
  const to = trip.places.find((p) => p.id === leg.toId);
  if (!from || !to) return;
  replaceTrip(updateLeg(trip, legId, { routing: true, routeNote: 'Finding a route…' }));
  const resolved = await resolveLegPath(from, to, leg.mode);
  const latest = trip.legs.find((item) => item.id === legId);
  if (!latest || latest.mode !== leg.mode) return;
  const next = updateLeg(trip, legId, { ...resolved, routing: false });
  history.replace(next);
  trip = history.present;
  timeline = buildTimeline(trip);
  persist();
  renderAll();
  if (resolved.routeNote) toast(resolved.routeNote);
}

async function refreshAllRoutes() {
  for (const leg of trip.legs) {
    if (leg.mode !== 'direct' && leg.mode !== 'flight') {
      await refreshLegRoute(leg.id);
    }
  }
}

function renderPlaces() {
  els.placeCount.textContent = `${trip.places.length} ${trip.places.length === 1 ? 'place' : 'places'}`;
  const rows = [];
  rows.push(`<div class="intro-card"><span>INTRO</span><span>0:00</span></div>`);
  trip.places.forEach((place, index) => {
    const stamp = formatTime(stopTimestamp(timeline, index));
    rows.push(`
      <div class="stop-card" data-index="${index}" data-id="${place.id}">
        <div class="stop-index">${index + 1}</div>
        <div class="stop-flag">${flagEmoji(place.countryCode)}</div>
        <div>
          <div class="stop-name">${escapeHtml(place.name)}</div>
          <div class="stop-meta">${stamp}${place.countryName ? ` · ${escapeHtml(place.countryName)}` : ''}</div>
        </div>
        <button class="remove-btn" data-remove="${place.id}" type="button" title="Remove">×</button>
      </div>
    `);
    const leg = trip.legs[index];
    if (leg) {
      const note = leg.routeNote && !leg.routed ? `<span class="note">direct fallback</span>` : '';
      rows.push(`
        <button class="connector ${selectedLegId === leg.id ? 'active' : ''}" data-leg="${leg.id}" type="button">
          <span>${modeGlyph(leg.mode, leg.icon)}</span>
          <span>${formatDistance(leg.distanceKm)}</span>
          ${note}
        </button>
      `);
    }
  });
  els.placesList.innerHTML = rows.join('');
  els.undoBtn.disabled = !history.canUndo;
  els.redoBtn.disabled = !history.canRedo;
}

function renderTimeline() {
  const total = timeline.total || 1;
  els.timeline.innerHTML = timeline.segments
    .map((segment) => {
      const played = currentTime >= segment.end - 0.001 ? 'played' : '';
      return `<button class="seg ${segment.type} ${played}" data-start="${segment.start}" style="flex:${segment.duration}" title="${segment.type}" type="button"></button>`;
    })
    .join('') + `<div class="playhead" id="playhead"></div>`;
  const playhead = document.querySelector('#playhead');
  if (playhead) playhead.style.left = `${(currentTime / total) * 100}%`;
  els.timeLabel.textContent = `${formatTime(currentTime)} / ${formatTime(timeline.total)}`;
  els.playBtn.textContent = playing ? '❚❚' : '▶';
}

function renderOverlay(state) {
  const opacity = Math.max(state?.introOpacity || 0, state?.outroOpacity || 0);
  if (!state || opacity < 0.03 || viewMode !== 'preview') {
    els.overlay.style.opacity = '0';
    els.overlay.innerHTML = '';
    return;
  }
  els.overlay.style.opacity = String(opacity);
  els.overlay.innerHTML = `<div><h2>${escapeHtml(state.overlayTitle)}</h2><p>${escapeHtml(state.overlaySubtitle)}</p></div>`;
}

function renderMap() {
  if (!mapReady) return;
  if (!map.getSource('tw-routes')) {
    try {
      renderEditMap(map, trip);
    } catch {
      return;
    }
  }
  if (viewMode === 'preview') {
    const state = stateAt(currentTime, trip, timeline);
    renderAnimationMap(map, trip, state);
    updateVehicleMarker(vehicleHandle.current, state.vehicle);
    const labelAnchor =
      state.phase === 'leg' && state.vehicle
        ? { lng: state.vehicle.lng, lat: state.vehicle.lat }
        : null;
    updateLabelMarker(labelHandle.current, state.label, labelAnchor);
    renderOverlay(state);
  } else {
    renderEditMap(map, trip);
    updateVehicleMarker(vehicleHandle.current, null);
    updateLabelMarker(labelHandle.current, null);
    renderOverlay(null);
  }
}

function renderAll() {
  renderPlaces();
  renderTimeline();
  renderMap();
  if (selectedLegId) renderLegPanel();
}

function renderOptionsPanel() {
  els.optionsPanel.innerHTML = `
    <h3>Options</h3>
    <div class="field">
      <label for="tripTitle">Trip title</label>
      <input id="tripTitle" type="text" value="${escapeHtml(trip.title)}" />
    </div>
    <div class="field">
      <label for="defaultMode">Default mode for new legs</label>
      <select id="defaultMode">
        <option value="auto">Auto by distance</option>
        ${MODES.map((mode) => `<option value="${mode.id}" ${trip.defaults.mode === mode.id ? 'selected' : ''}>${mode.label}</option>`).join('')}
      </select>
    </div>
    <div class="field">
      <label for="defaultIcon">Default vehicle</label>
      <select id="defaultIcon">
        <option value="auto">Match the mode</option>
        ${ICONS.map((icon) => `<option value="${icon.id}" ${trip.defaults.icon === icon.id ? 'selected' : ''}>${icon.label}</option>`).join('')}
      </select>
    </div>
    <div class="field">
      <label>Default line colour</label>
      <div class="swatches">
        ${LEG_COLORS.map((color) => `<button class="swatch" data-default-color="${color}" style="background:${color}" type="button"></button>`).join('')}
      </div>
    </div>
    <p class="hint">Click a connector in the places list to edit one leg.</p>
  `;
  els.optionsPanel.querySelector('#tripTitle').addEventListener('change', (event) => {
    commit({ ...trip, title: event.target.value.trim() || 'My year in travel' });
  });
  els.optionsPanel.querySelector('#defaultMode').addEventListener('change', (event) => {
    commit({ ...trip, defaults: { ...trip.defaults, mode: event.target.value } });
  });
  els.optionsPanel.querySelector('#defaultIcon').addEventListener('change', (event) => {
    commit({ ...trip, defaults: { ...trip.defaults, icon: event.target.value } });
  });
  els.optionsPanel.querySelectorAll('[data-default-color]').forEach((button) => {
    button.addEventListener('click', () => {
      commit({ ...trip, defaults: { ...trip.defaults, color: button.dataset.defaultColor } });
    });
  });
}

function renderLegPanel() {
  const leg = trip.legs.find((item) => item.id === selectedLegId);
  if (!leg) {
    els.legPanel.classList.remove('open');
    return;
  }
  const from = trip.places.find((p) => p.id === leg.fromId);
  const to = trip.places.find((p) => p.id === leg.toId);
  els.legPanel.classList.add('open');
  els.optionsPanel.classList.remove('open');
  els.legPanel.innerHTML = `
    <h3>${escapeHtml(from?.name || 'Start')} → ${escapeHtml(to?.name || 'End')}</h3>
    <div class="field">
      <label for="legMode">Mode</label>
      <select id="legMode">
        ${MODES.map((mode) => `<option value="${mode.id}" ${leg.mode === mode.id ? 'selected' : ''}>${mode.label}</option>`).join('')}
      </select>
    </div>
    <div class="field">
      <label for="legIcon">Vehicle icon</label>
      <select id="legIcon">
        ${ICONS.map((icon) => `<option value="${icon.id}" ${leg.icon === icon.id ? 'selected' : ''}>${icon.label}</option>`).join('')}
      </select>
    </div>
    <div class="field">
      <label for="legSize">Icon size (${Number(leg.iconSize).toFixed(1)}×)</label>
      <input id="legSize" type="range" min="0.6" max="2.2" step="0.1" value="${leg.iconSize}" />
    </div>
    <div class="field">
      <label for="legColor">Line colour</label>
      <input id="legColor" type="color" value="${leg.color}" />
    </div>
    <p class="hint">${leg.routeNote || (leg.routing ? 'Finding a route…' : `${formatDistance(leg.distanceKm)} · ${leg.routed ? 'routed path' : 'direct line'}`)}</p>
  `;
  els.legPanel.querySelector('#legMode').addEventListener('change', async (event) => {
    const mode = event.target.value;
    commit(updateLeg(trip, leg.id, { mode, icon: defaultIconForMode(mode) }));
    selectedLegId = leg.id;
    renderLegPanel();
    await refreshLegRoute(leg.id);
    renderLegPanel();
  });
  els.legPanel.querySelector('#legIcon').addEventListener('change', (event) => {
    commit(updateLeg(trip, leg.id, { icon: event.target.value }));
    selectedLegId = leg.id;
    renderLegPanel();
  });
  els.legPanel.querySelector('#legSize').addEventListener('input', (event) => {
    const next = updateLeg(trip, leg.id, { iconSize: Number(event.target.value) });
    history.replace(next);
    trip = history.present;
    persist();
    renderPlaces();
    renderMap();
    els.legPanel.querySelector('label[for="legSize"]').textContent = `Icon size (${Number(event.target.value).toFixed(1)}×)`;
  });
  els.legPanel.querySelector('#legColor').addEventListener('input', (event) => {
    const next = updateLeg(trip, leg.id, { color: event.target.value });
    history.replace(next);
    trip = history.present;
    persist();
    renderMap();
    renderPlaces();
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

async function addFromSearch(hit) {
  if (!hit) return;
  const place = createPlace(hit);
  commit(addPlace(trip, place), { fit: true });
  els.searchInput.value = '';
  els.results.classList.remove('open');
  searchHits = [];
  const lastLeg = trip.legs[trip.legs.length - 1];
  if (lastLeg) await refreshLegRoute(lastLeg.id);
}

async function addFromMap(lat, lng) {
  toast('Looking up that point…');
  const found = await reversePlace(lat, lng);
  const place = createPlace({ ...found, lat, lng });
  commit(addPlace(trip, place), { fit: true });
  const lastLeg = trip.legs[trip.legs.length - 1];
  if (lastLeg) await refreshLegRoute(lastLeg.id);
}

function seek(time) {
  viewMode = 'preview';
  playing = false;
  currentTime = Math.max(0, Math.min(timeline.total, time));
  renderTimeline();
  renderMap();
}

function play() {
  if (!trip.places.length) {
    toast('Add at least one place to play.');
    return;
  }
  if (currentTime >= timeline.total - 0.05) currentTime = 0;
  viewMode = 'preview';
  playing = true;
  lastFrame = performance.now();
  renderTimeline();
  requestAnimationFrame(tick);
}

function pause() {
  playing = false;
  renderTimeline();
}

function tick(now) {
  if (!playing) return;
  const dt = (now - lastFrame) / 1000;
  lastFrame = now;
  currentTime += dt;
  if (currentTime >= timeline.total) {
    currentTime = timeline.total;
    playing = false;
  }
  renderTimeline();
  renderMap();
  if (playing) requestAnimationFrame(tick);
}

function bindPlaces() {
  els.placesList.addEventListener('click', (event) => {
    const removeId = event.target.closest('[data-remove]')?.dataset.remove;
    if (removeId) {
      commit(removePlace(trip, removeId), { fit: true });
      return;
    }
    const legId = event.target.closest('[data-leg]')?.dataset.leg;
    if (legId) {
      selectedLegId = legId;
      renderPlaces();
      renderLegPanel();
    }
  });

  let pointerId = null;
  let startY = 0;
  let dragging = false;

  els.placesList.addEventListener('pointerdown', (event) => {
    const card = event.target.closest('.stop-card');
    if (!card || event.target.closest('[data-remove]')) return;
    pointerId = event.pointerId;
    dragFrom = Number(card.dataset.index);
    startY = event.clientY;
    dragging = false;
    card.setPointerCapture(event.pointerId);
  });

  els.placesList.addEventListener('pointermove', (event) => {
    if (pointerId !== event.pointerId || dragFrom == null) return;
    if (!dragging && Math.abs(event.clientY - startY) < 6) return;
    dragging = true;
    const card = els.placesList.querySelector(`.stop-card[data-index="${dragFrom}"]`);
    card?.classList.add('dragging');
    els.placesList.querySelectorAll('.stop-card').forEach((el) => el.classList.remove('drag-over'));
    const over = document.elementFromPoint(event.clientX, event.clientY)?.closest('.stop-card');
    over?.classList.add('drag-over');
  });

  els.placesList.addEventListener('pointerup', async (event) => {
    if (pointerId !== event.pointerId) return;
    const from = dragFrom;
    const wasDragging = dragging;
    pointerId = null;
    dragFrom = null;
    dragging = false;
    els.placesList.querySelectorAll('.stop-card').forEach((el) => {
      el.classList.remove('dragging', 'drag-over');
    });
    if (!wasDragging || from == null) return;
    const over = document.elementFromPoint(event.clientX, event.clientY)?.closest('.stop-card');
    if (!over) return;
    const to = Number(over.dataset.index);
    if (to === from) return;
    commit(reorderPlaces(trip, from, to), { fit: true });
    await refreshAllRoutes();
  });
}

function bindSearch() {
  els.searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    const query = els.searchInput.value;
    searchTimer = setTimeout(async () => {
      if (query.trim().length < 2) {
        els.results.classList.remove('open');
        return;
      }
      try {
        searchHits = await searchPlaces(query);
        searchIndex = 0;
        els.results.innerHTML = searchHits
          .map(
            (hit, index) => `
            <button class="result ${index === 0 ? 'active' : ''}" data-hit="${index}" type="button">
              <span>${flagEmoji(hit.countryCode)}</span>
              <span>${escapeHtml(hit.name)}<small>${escapeHtml(hit.detail)}</small></span>
            </button>`,
          )
          .join('');
        els.results.classList.toggle('open', searchHits.length > 0);
      } catch (error) {
        toast(error.message || 'Search failed');
      }
    }, 450);
  });

  els.results.addEventListener('click', (event) => {
    const index = event.target.closest('[data-hit]')?.dataset.hit;
    if (index == null) return;
    addFromSearch(searchHits[Number(index)]);
  });

  els.addBtn.addEventListener('click', async () => {
    if (searchHits[searchIndex]) {
      await addFromSearch(searchHits[searchIndex]);
      return;
    }
    if (els.searchInput.value.trim().length >= 2) {
      try {
        searchHits = await searchPlaces(els.searchInput.value);
        if (searchHits[0]) await addFromSearch(searchHits[0]);
        else toast('No places found.');
      } catch (error) {
        toast(error.message || 'Search failed');
      }
      return;
    }
    els.searchInput.focus();
    toast('Search for a place, or click the map.');
  });
}

function bindPlayback() {
  els.playBtn.addEventListener('click', () => {
    if (playing) pause();
    else play();
  });
  els.timeline.addEventListener('pointerdown', (event) => {
    const rect = els.timeline.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    seek(ratio * timeline.total);
    const move = (ev) => {
      const next = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      seek(next * timeline.total);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
  els.fsBtn.addEventListener('click', async () => {
    if (!document.fullscreenElement) await els.shell.requestFullscreen();
    else await document.exitFullscreen();
  });
}

function bindChrome() {
  els.undoBtn.addEventListener('click', () => {
    trip = history.undo();
    timeline = buildTimeline(trip);
    persist();
    viewMode = 'edit';
    renderAll();
    fitTrip(map, trip);
  });
  els.redoBtn.addEventListener('click', () => {
    trip = history.redo();
    timeline = buildTimeline(trip);
    persist();
    viewMode = 'edit';
    renderAll();
    fitTrip(map, trip);
  });
  els.optionsBtn.addEventListener('click', () => {
    selectedLegId = null;
    els.legPanel.classList.remove('open');
    const open = els.optionsPanel.classList.toggle('open');
    if (open) renderOptionsPanel();
  });
  window.addEventListener('keydown', (event) => {
    if (event.target.matches('input, textarea, select')) return;
    if (event.code === 'Space') {
      event.preventDefault();
      if (playing) pause();
      else play();
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) els.redoBtn.click();
      else els.undoBtn.click();
    }
  });
}

map.on('load', () => {
  mapReady = true;
  vehicleHandle.current = createVehicleMarker(map);
  labelHandle.current = createLabelMarker(map);
  renderMap();
  if (pendingFit || trip.places.length) {
    pendingFit = false;
    fitTrip(map, trip);
  }
});

map.on('click', (event) => {
  if (playing) return;
  addFromMap(event.lngLat.lat, event.lngLat.lng);
});

bindPlaces();
bindSearch();
bindPlayback();
bindChrome();
renderAll();
if (trip.legs.some((leg) => leg.mode !== 'direct' && leg.mode !== 'flight' && (!leg.coordinates || leg.coordinates.length < 3))) {
  refreshAllRoutes();
}

window.travelWrapped = {
  getTrip: () => trip,
  getTime: () => currentTime,
  seek,
  play,
  pause,
  map,
  stateAt: (time) => stateAt(time ?? currentTime, trip, timeline),
};
