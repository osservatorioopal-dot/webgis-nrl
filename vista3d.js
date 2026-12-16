/* WebGIS NRL – vista 3D del territorio (pulsante "3D" sulla mappa) e quota/pendenza sotto il cursore.
   La vista usa MapLibre GL (caricato solo quando serve) con il rilievo dal DEM Copernicus (morfologia.js):
   - planimetrica: vista dall'alto, come una carta;
   - 3D: rilievo esagerato a piacere, si ruota e si inclina (tasto destro o Ctrl + trascina; su tablet due dita).
   Sfondo a scelta (ortofoto, carta altimetrica, carta delle pendenze) e, sopra, i livelli vettoriali accesi nella mappa,
   con i colori scelti nella scheda Livelli. */
(function () {
  'use strict';
  const N = window.NRL, M = window.NRL_MORF;
  if (!N || !M) return;
  const { map, L_, LIV, ON, esc, fmt } = N;
  const VER = '4.7.1';

  /* ---------- quota e pendenza sotto il cursore ---------- */
  const Info = L.Control.extend({
    options: { position: 'bottomleft' },
    onAdd() { const d = L.DomUtil.create('div', 'quota-info'); d.hidden = true; return d; }
  });
  const info = new Info().addTo(map);
  let ultimo = null;
  map.on('mousemove', e => {
    ultimo = e.latlng;
    if (!M.pronto()) return;
    const q = M.quota(e.latlng.lat, e.latlng.lng), p = M.pendenza(e.latlng.lat, e.latlng.lng), el = info.getContainer();
    if (q == null) { el.hidden = true; return; }
    el.hidden = false;
    el.textContent = `Quota ${fmt(q, 0)} m s.l.m. · pendenza ${fmt(p, 0)} % (${fmt(Math.atan(p / 100) * 180 / Math.PI, 0)}°)`;
  });
  map.on('mouseout', () => { info.getContainer().hidden = true; });
  // il DEM si carica quando si accende una delle due carte
  map.on('layeradd', e => { if (e.layer instanceof L.GridLayer && !(e.layer instanceof L.TileLayer)) M.carica().catch(() => {}); });

  /* ---------- pulsante 3D ---------- */
  const Bottone = L.Control.extend({
    options: { position: 'topleft' },
    onAdd() {
      const d = L.DomUtil.create('div', 'leaflet-bar');
      d.innerHTML = '<a href="#" class="btn3d" title="Vista 3D del territorio (planimetrica e in rilievo)" role="button">3D</a>';
      L.DomEvent.disableClickPropagation(d);
      d.firstChild.onclick = e => { e.preventDefault(); apri(); };
      return d;
    }
  });
  new Bottone().addTo(map);

  let libPronta = null;
  const caricaLib = () => libPronta || (libPronta = new Promise((ok, ko) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = `https://unpkg.com/maplibre-gl@${VER}/dist/maplibre-gl.css`;
    document.head.appendChild(css);
    const s = document.createElement('script'); s.src = `https://unpkg.com/maplibre-gl@${VER}/dist/maplibre-gl.js`;
    s.onload = () => ok(); s.onerror = () => { libPronta = null; ko(new Error('non riesco a caricare la libreria 3D (serve la connessione a internet)')); };
    document.head.appendChild(s);
  }));

  let box = null, m3 = null, caricata = false, stato = { modo: '3d', esag: 1.6, sfondo: 'sat', vett: true };
  function apri() {
    if (!box) {
      box = document.createElement('div'); box.id = 'v3d';
      box.innerHTML = `<div id="v3dMap"></div>
        <div class="v3d-pn">
          <div class="v3d-tit">Vista del territorio</div>
          <div class="seg"><button data-modo="piano">Planimetrica</button><button data-modo="3d">3D</button></div>
          <label>Sfondo <select id="v3dSf"><option value="sat">Ortofoto</option><option value="altim">Carta altimetrica</option><option value="pend">Carta delle pendenze</option><option value="topo">Topografica</option></select></label>
          <label id="v3dEl">Esagerazione del rilievo <input type="range" id="v3dEs" min="1" max="4" step="0.1"> <span id="v3dEv"></span></label>
          <label class="chk"><input type="checkbox" id="v3dVe"> Livelli vettoriali accesi nella mappa</label>
          <div class="note" id="v3dMsg">Caricamento…</div>
          <div class="note">3D: tasto destro (o Ctrl) + trascina per ruotare e inclinare; rotella per lo zoom.</div>
          <button class="btn" id="v3dChiudi">Chiudi la vista</button>
        </div>`;
      map.getContainer().parentNode.appendChild(box);
      box.querySelectorAll('[data-modo]').forEach(b => b.onclick = () => modo(b.dataset.modo));
      box.querySelector('#v3dSf').onchange = e => { stato.sfondo = e.target.value; sfondo(); };
      box.querySelector('#v3dEs').oninput = e => { stato.esag = +e.target.value; box.querySelector('#v3dEv').textContent = '×' + stato.esag.toFixed(1); if (stato.modo === '3d' && m3) m3.setTerrain({ source: 'dem', exaggeration: stato.esag }); };
      box.querySelector('#v3dVe').onchange = e => { stato.vett = e.target.checked; vettori(); };
      box.querySelector('#v3dChiudi').onclick = chiudi;
    }
    box.hidden = false;
    box.querySelector('#v3dSf').value = stato.sfondo;
    box.querySelector('#v3dEs').value = stato.esag; box.querySelector('#v3dEv').textContent = '×' + stato.esag.toFixed(1);
    box.querySelector('#v3dVe').checked = stato.vett;
    const msg = box.querySelector('#v3dMsg'); msg.textContent = 'Caricamento del rilievo…';
    Promise.all([caricaLib(), M.carica()]).then(() => {
      msg.textContent = 'Rilievo: Copernicus DEM GLO-30 (circa 30 m).';
      if (!m3) crea(); else { m3.resize(); vista(); vettori(); }
    }).catch(e => { msg.textContent = 'Errore: ' + e.message; });
  }
  function chiudi() {
    if (m3) { const c = m3.getCenter(); map.setView([c.lat, c.lng], Math.round(m3.getZoom() + 1)); }
    box.hidden = true;
  }
  function vista() {
    const c = map.getCenter();
    m3.jumpTo({ center: [c.lng, c.lat], zoom: map.getZoom() - 1 });
    modo(stato.modo, true);
  }

  function crea() {
    const ml = window.maplibregl;
    // tessere calcolate nel browser dal DEM: rilievo (terrarium) e carte altimetrica e delle pendenze
    ml.addProtocol('nrlmorf', async params => {
      const m = params.url.match(/^nrlmorf:\/\/(\w+)\/(\d+)\/(\d+)\/(\d+)/);
      await M.carica();
      const c = M.disegna(m[1], +m[2], +m[3], +m[4]);
      const b = await new Promise(ok => c.toBlob(ok, 'image/png'));
      return { data: await b.arrayBuffer() };
    });
    const bounds = M.bounds;
    m3 = new ml.Map({
      container: 'v3dMap', maxPitch: 80, attributionControl: { compact: true },
      style: {
        version: 8,
        sources: {
          sat: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19, attribution: 'Ortofoto © Esri, Maxar, Earthstar Geographics' },
          topo: { type: 'raster', tiles: ['https://a.tile.opentopomap.org/{z}/{x}/{y}.png', 'https://b.tile.opentopomap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 17, attribution: '© OpenTopoMap (CC-BY-SA)' },
          altim: { type: 'raster', tiles: ['nrlmorf://altimetria/{z}/{x}/{y}'], tileSize: 256, bounds, maxzoom: 16 },
          pend: { type: 'raster', tiles: ['nrlmorf://pendenze/{z}/{x}/{y}'], tileSize: 256, bounds, maxzoom: 16 },
          dem: { type: 'raster-dem', tiles: ['nrlmorf://dem/{z}/{x}/{y}'], tileSize: 256, encoding: 'terrarium', bounds, maxzoom: 13, attribution: 'DEM © DLR/Airbus, Copernicus (ESA)' },
          ombre: { type: 'raster-dem', tiles: ['nrlmorf://dem/{z}/{x}/{y}'], tileSize: 256, encoding: 'terrarium', bounds, maxzoom: 13 }
        },
        layers: [
          { id: 'fondo', type: 'background', paint: { 'background-color': '#dfe6e0' } },
          { id: 'sat', type: 'raster', source: 'sat' },
          { id: 'topo', type: 'raster', source: 'topo', layout: { visibility: 'none' } },
          { id: 'altim', type: 'raster', source: 'altim', layout: { visibility: 'none' } },
          { id: 'pend', type: 'raster', source: 'pend', layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.85 } },
          { id: 'ombre', type: 'hillshade', source: 'ombre', paint: { 'hillshade-exaggeration': 0.3, 'hillshade-shadow-color': '#2b2b2b' } }
        ]
      }
    });
    m3.addControl(new ml.NavigationControl({ visualizePitch: true }), 'top-left');
    m3.addControl(new ml.ScaleControl({ unit: 'metric' }), 'bottom-left');
    m3.on('load', () => { caricata = true; vista(); sfondo(); vettori(); });
    m3.on('click', e => {
      const ids = (m3.getStyle().layers || []).filter(l => l.id.startsWith('v_')).map(l => l.id);
      const f = ids.length && m3.queryRenderedFeatures(e.point, { layers: ids })[0];
      if (!f) return;
      const righe = Object.entries(f.properties).filter(([k, v]) => !k.startsWith('_') && v !== '' && v != null).slice(0, 14);
      new ml.Popup({ maxWidth: '320px' }).setLngLat(e.lngLat).setHTML(`<b>${esc(f.properties._liv)}</b><table class="pt">${righe.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>`).addTo(m3);
    });
  }
  function modo(mo, subito) {
    stato.modo = mo;
    box.querySelectorAll('[data-modo]').forEach(b => b.classList.toggle('on', b.dataset.modo === mo));
    box.querySelector('#v3dEl').style.opacity = mo === '3d' ? 1 : 0.45;
    if (!m3) return;
    if (mo === '3d') { m3.setTerrain({ source: 'dem', exaggeration: stato.esag }); m3.easeTo({ pitch: 62, bearing: m3.getBearing() || -20, duration: subito ? 0 : 900 }); }
    else { m3.setTerrain(null); m3.easeTo({ pitch: 0, bearing: 0, duration: subito ? 0 : 700 }); }
  }
  function sfondo() {
    if (!m3 || !caricata) return;
    ['sat', 'topo', 'altim', 'pend'].forEach(k => m3.setLayoutProperty(k, 'visibility', k === stato.sfondo || (k === 'sat' && stato.sfondo === 'pend') ? 'visible' : 'none'));
    m3.setLayoutProperty('ombre', 'visibility', stato.sfondo === 'altim' ? 'none' : 'visible');
  }

  // i livelli vettoriali accesi nella mappa, con lo stile che hanno nella mappa
  function stileDi(l) {
    const o = l.options || {};
    return { _fc: o.fillColor || o.color || '#3388ff', _fo: o.fill === false ? 0 : o.fillOpacity ?? 0.2, _lc: o.color || '#3388ff',
      _lw: o.stroke === false ? 0 : o.weight ?? 1, _lo: o.stroke === false ? 0 : o.opacity ?? 1, _r: o.radius || 5 };
  }
  function vettori() {
    if (!m3 || !caricata) return;
    (m3.getStyle().layers || []).filter(l => l.id.startsWith('v_')).forEach(l => m3.removeLayer(l.id));
    Object.keys(m3.getStyle().sources).filter(k => k.startsWith('v_')).forEach(k => m3.removeSource(k));
    if (!stato.vett) return;
    LIV.forEach(d => {
      const o = ON[d.id]; if (!o || !o.attivo || d.raster || !map.hasLayer(o.layer) && !(d.minZoom)) return;
      const fs = [];
      o.layer.eachLayer(l => {
        let g = null, p = {};
        if (l.feature) { g = l.feature.geometry; p = { ...(l.feature.properties || {}) }; }
        else if (l.getLatLng && l.options && l.options.interactive !== false) { const ll = l.getLatLng(); g = { type: 'Point', coordinates: [ll.lng, ll.lat] }; const t = l.getTooltip && l.getTooltip(); if (t) p = { ads_id: t.getContent() }; }
        if (!g) return;
        Object.keys(p).forEach(k => { if (p[k] != null && typeof p[k] === 'object') delete p[k]; });
        fs.push({ type: 'Feature', geometry: g, properties: { ...p, ...stileDi(l), _liv: d.nome } });
      });
      if (!fs.length) return;
      const id = 'v_' + d.id;
      m3.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features: fs } });
      m3.addLayer({ id: id + '_f', type: 'fill', source: id, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': ['get', '_fc'], 'fill-opacity': ['get', '_fo'] } });
      m3.addLayer({ id: id + '_l', type: 'line', source: id, filter: ['!=', ['geometry-type'], 'Point'], paint: { 'line-color': ['get', '_lc'], 'line-width': ['get', '_lw'], 'line-opacity': ['get', '_lo'] } });
      m3.addLayer({ id: id + '_p', type: 'circle', source: id, filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-color': ['get', '_fc'], 'circle-opacity': ['get', '_fo'], 'circle-radius': ['get', '_r'], 'circle-stroke-color': ['get', '_lc'], 'circle-stroke-width': ['get', '_lw'] } });
    });
  }
  N.vista3d = { apri, chiudi, mappa: () => m3 };
})();
