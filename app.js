/* WebGIS rilievi NRL – Gravine di Matera e Valle del Basento
   Dati: dati/layers.js (GeoPackage del progetto, WGS84) e dati/rilievi.js (CSV dell'app NRL Rilievi),
   generati da strumenti/aggiorna_dati_webgis.pl. Foto lette da ../02_DATI/foto_app/<codice>/. */
(function () {
  'use strict';
  // window.NRL_DEFINITIVI (dati/definitivi_carta_forestale.js e dati/definitivi_uso_suolo.js): carta forestale e uso del suolo definitivi (shapefile di 08_CARTA_FORESTALE/risultati/definitivi)
  const L_ = Object.assign({}, window.NRL_LAYERS, window.NRL_DEFINITIVI || {}), R = window.NRL_RILIEVI;
  // versione pubblicata come artifact (window.NRL_PUBBLICATO): niente immagini esterne (mappe di base, anteprime Drive), foto solo come link a Drive
  const PUB = !!window.NRL_PUBBLICATO;
  // sito pubblico (GitHub Pages): window.NRL_SITO = { fotoBase: 'foto_app/' } -> foto scaricate dal sito, le altre come link a Drive
  const SITO = window.NRL_SITO || null;
  const FOTO_BASE = SITO ? SITO.fotoBase : PUB ? 'foto_app/' : '../02_DATI/foto_app/';
  // foto in locale se scaricate, altrimenti anteprima da Google Drive (serve essere connessi con un account che vede la cartella foto)
  // sul sito le anteprime piccole stanno in foto_app/mini/ (SITO.mini = true)
  const urlFoto = (f, w) => PUB ? '' : +f.locale ? FOTO_BASE + (SITO && SITO.mini && w <= 400 ? 'mini/' : '') + encodeURIComponent(f.codice) + '/' + encodeURIComponent(f.file)
    : !SITO && f.id_file ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(f.id_file)}&sz=w${w}` : '';
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => (v === '' || v == null || isNaN(+v)) ? null : +v;
  const fmt = (v, d = 1) => v == null ? '–' : (+v).toLocaleString('it-IT', { maximumFractionDigits: d });

  /* ---------- costanti ---------- */
  const STRATI = {
    'GM-LEC': '#2d6a2f', 'GM-FRA': '#8a9a2b', 'GM-MAC': '#b5803a', 'GM-CON': '#41749b',
    'VB-RIP': '#1f9e89', 'VB-TAM': '#c05a8a', 'VB-CON': '#6b5fb5', 'VB-PIN': '#d0703a'
  };
  // si mostrano solo le AdS rilevate a terra: lo stato è "completa" (F1–F7) o "in corso"
  const STATO_COL = { completa: '#2e8b57', incorso: '#e39b1b' };
  const STATO_LBL = { completa: 'Completa (F1–F7)', incorso: 'In corso' };
  const SCHEDE = [
    ['f1_legno_morto_piedi', 'F1', 'Legno morto in piedi'],
    ['f2_legno_morto_terra', 'F2', 'Legno morto a terra'],
    ['f3_disetaneita', 'F3', 'Struttura disetanea'],
    ['f4_connettivita', 'F4', 'Connettività forestale'],
    ['f5_carbonio', 'F5', 'Stock di carbonio organico'],
    ['f6_autoctone', 'F6', 'Specie arboree autoctone'],
    ['f7_diversita', 'F7', 'Diversità di specie arboree'],
    ['f8_avifauna', 'F8', 'Avifauna forestale (punti d\'ascolto)']
  ];
  const RAMP = ['#f7fcb9', '#c2e699', '#78c679', '#31a354', '#006837'];
  const SITI_COL = { IT9220135: '#1b5e20', IT9220255: '#0d47a1', IT9220260: '#4a148c', IT9220085: '#bf360c' };

  /* ---------- join dei dati ---------- */
  const punti = L_.punti.features;
  const pianoById = Object.fromEntries(punti.map(f => [f.properties.ads_id, f]));
  const group = (arr, k) => arr.reduce((m, r) => ((m[r[k]] = m[r[k]] || []).push(r), m), {});
  const schedeBy = group(R.Schede, 'codice_area');
  const fotoBy = group(R.Foto, 'codice');
  const dettBy = group(R.Dettaglio_elementi, 'codice_area');
  const appBy = {};
  const codiciApp = new Set(R.Aree_di_saggio.map(a => a.codice));
  const doppioneDi = {};
  R.Aree_di_saggio.forEach(a => {
    if (num(a.lat) == null) return; // aree vuote / aperte per errore
    let k = a.ads_pianificata || a.codice;
    // scheda con codice diverso da quello del piano (es. GM-LEC-03R) mentre esiste gia' la scheda col codice del piano: doppione
    if (a.codice !== k && codiciApp.has(k)) { doppioneDi[a.codice] = k; k = a.codice; }
    appBy[k] = a;
  });

  function infoAds(id) {
    const p = pianoById[id]?.properties || {};
    const a = appBy[id] || null;
    const sch = Object.fromEntries((schedeBy[id] || []).map(s => [s.scheda, s]));
    const fatte = SCHEDE.slice(0, 7).filter(([k]) => sch[k] && sch[k].stato === 'completata').map(x => x[1]);
    const mancanti = SCHEDE.slice(0, 7).filter(([k]) => !(sch[k] && sch[k].stato === 'completata')).map(x => x[1]);
    let stato = 'incorso';
    if (a) stato = fatte.length === 7 ? 'completa' : 'incorso';
    return { id, p, a, sch, fatte, mancanti, stato, foto: fotoBy[id] || [], dett: dettBy[id] || [] };
  }
  // AdS realmente rilevate a terra: quelle con la scheda dell'app e il centro GPS (i doppioni non contano).
  // Le AdS solo programmate non compaiono; la posizione è quella misurata col GPS.
  const MISURATE = Object.keys(appBy).filter(k => !doppioneDi[k]).sort();
  const INFO = Object.fromEntries(MISURATE.map(k => [k, infoAds(k)]));
  L_.punti = { type: 'FeatureCollection', features: MISURATE.map(k => {
    const i = INFO[k], a = i.a, p = i.p;
    return { type: 'Feature', geometry: { type: 'Point', coordinates: [num(a.lon), num(a.lat)] }, properties: {
      ads_id: k, strato: p.strato || '', tipologia_forestale: p.tipologia_forestale || a.tipologia_forestale || '', ruolo: p.ruolo || '',
      punto_ascolto: +p.punto_ascolto ? 1 : 0, sito_n2000: p.sito_n2000 || '', comune: p.comune || '', data_rilievo: a.data ? String(a.data).slice(0, 10) : '',
      precisione_gps_m: num(a.precisione_m), stato_rilievo: STATO_LBL[i.stato], schede_completate: i.fatte.length } };
  }) };
  // cerchi r = 13 m e transetti: solo per le AdS rilevate, spostati sul centro misurato col GPS
  const sposta = (c, dx, dy) => typeof c[0] === 'number' ? [c[0] + dx, c[1] + dy] : c.map(x => sposta(x, dx, dy));
  ['aree13', 'transetti'].forEach(k => {
    if (!L_[k]) return;
    L_[k] = { ...L_[k], features: L_[k].features.filter(f => INFO[f.properties.ads_id] && pianoById[f.properties.ads_id]).map(f => {
      const id = f.properties.ads_id, a = INFO[id].a, pc = pianoById[id].geometry.coordinates;
      return { ...f, geometry: { type: f.geometry.type, coordinates: sposta(f.geometry.coordinates, num(a.lon) - pc[0], num(a.lat) - pc[1]) } };
    }) };
  });

  /* ---------- mappa ---------- */
  const map = L.map('map', { zoomControl: true, preferCanvas: false }).setView([40.5, 16.7], 10);
  L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);
  const BASI = PUB ? { 'Sfondo neutro': L.layerGroup() } : {
    'OpenStreetMap': L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }),
    'Ortofoto (Esri World Imagery)': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Esri, Maxar, Earthstar Geographics' }),
    'Satellite Sentinel-2 2020 (EOX, open)': L.tileLayer('https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg',
      { maxZoom: 19, maxNativeZoom: 15, attribution: 'Sentinel-2 cloudless – s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2020), CC BY-NC-SA 4.0' }),
    'Topografica (OpenTopoMap)': L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© OpenTopoMap (CC-BY-SA)' }),
    'Chiara (CARTO Positron)': L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', { maxZoom: 19, attribution: '© OpenStreetMap © CARTO' })
  };
  let baseCorrente = (BASI['Ortofoto (Esri World Imagery)'] || BASI['Sfondo neutro']).addTo(map);

  map.createPane('poligoni').style.zIndex = 380;
  map.createPane('linee').style.zIndex = 400;
  map.createPane('dettaglio').style.zIndex = 420;
  map.createPane('punti').style.zIndex = 620;

  const tipPoly = (title, rows) => '<h4>' + esc(title) + '</h4>' + rows.filter(r => r[1] != null && r[1] !== '').map(r => `<div><span style="color:#666">${esc(r[0])}:</span> ${esc(r[1])}</div>`).join('');

  const cat = (vals, pal) => { const m = {}; [...new Set(vals)].sort().forEach((v, i) => m[v] = pal[i % pal.length]); return m; };
  const PAL = ['#1b9e77', '#d95f02', '#7570b3', '#e7298a', '#66a61e', '#e6ab02', '#a6761d', '#666666', '#1f78b4', '#b2df8a', '#fb9a99', '#cab2d6', '#ff7f00', '#6a3d9a', '#b15928', '#8dd3c7', '#bebada', '#fb8072', '#80b1d3', '#fdb462'];
  const habCol = cat(L_.habitat.features.map(f => f.properties.habcode), PAL);
  const cfCol = cat(L_.cartafor.features.map(f => f.properties.categoria), PAL);
  const usCol = cat(L_.usosuolo.features.map(f => f.properties.clc_nome), PAL.slice(4));

  // carta forestale definitiva: colore per tipologia; uso del suolo definitivo: colori di tipo CORINE per codice
  const CFD_COL = { 'Lecceta': '#1b5e20', 'Macchia a leccio': '#4c8c2b', 'Querceto mesofilo/meso-termofilo': '#7a9a01', 'Macchia a querce': '#b5c45a',
    'Pineta mediterranea': '#00897b', 'Formazione igrofila': '#1565c0', 'Macchia di igrofile': '#64b5f6', 'Macchia mediterranea': '#8bc34a', 'Gariga': '#d7c27a' };
  const USD_COL = { '1': '#e6004d', '2.1.1': '#ffe680', '2.2': '#f2a64d', '2.2.3': '#c08a00', '3.1': '#1b7a1b', '3.1.1': '#59b300', '3.2.1': '#e6f28c',
    '3.2.3': '#8fbf3f', '3.2.4': '#a6e6c0', '3.3.1': '#f0e6c8', '3.3.2': '#b0b0b0', '3.3.3': '#d7c9a0', '5.1': '#80b3ff', '5.2.3': '#4d88cc' };
  const usdNome = k => (L_.usosuolo_def?.features.find(f => f.properties.uso_cod === k)?.properties.uso_suolo) || '';
  const coloreDef = (id, p) => id === 'cartafor_def' ? (CFD_COL[p.tipologia] || '#999') : (USD_COL[p.uso_cod] || '#999');
  // indicatori NRL (Reg. UE 2024/1991) rilevati nell'AdS di riferimento del poligono (campi aggiunti da 57_indicatori_nrl.py)
  // indice ELITE di condizione (campi aggiunti da 58_indice_elite_poligoni.py): classi come nella Tav. 13 della cartografia definitiva
  const ELITE_COL = { scarsa: '#d7301f', moderata: '#fdae61', buona: '#1a9850' };
  const ELITE_LBL = { scarsa: 'Scarsa (0 – 0,33)', moderata: 'Moderata (0,33 – 0,67)', buona: 'Buona (0,67 – 1)' };
  const layerElite = o => L.geoJSON(L_.cartafor_def, { pane: 'poligoni', filter: f => f.properties.elite_cl != null,
    style: f => ({ color: '#4d4d4d', weight: 0.4, fillColor: ELITE_COL[f.properties.elite_cl] || '#999', fillOpacity: o }),
    onEachFeature: (f, l) => l.bindPopup(() => popupDef('cartafor_def', f.properties), { maxHeight: 340 }) });
  const IND_NRL = [['f1_lmp_m3', 'F1 Legno morto in piedi', 'm³/ha', 2], ['f2_lmt_m3', 'F2 Legno morto a terra', 'm³/ha', 2], ['f3_diset', 'F3 Struttura disetanea'],
    ['f4_conn', 'F4 Connettività forestale', '/100', 0], ['f5_c_tha', 'F5 Carbonio organico', 't C/ha', 2], ['f6_auto_pc', 'F6 Specie autoctone', '% G', 1], ['f7_n_spec', 'F7 Specie arboree', 'n.', 1]];
  const popupInd = p => {
    if (!p.ind_ads && !IND_NRL.some(([k]) => p[k] != null)) return '';
    const v = ([k, , u, d]) => p[k] == null ? '–' : u ? fmt(p[k], Number.isInteger(+p[k]) ? 0 : d) + ' ' + u : String(p[k]);
    return '<div style="margin-top:6px;border-top:1px solid #ddd;padding-top:4px"><b>Indicatori NRL</b> <span style="color:#666">– AdS ' + esc(p.ind_ads || '–') +
      (p.ind_dist_m ? ', a ' + fmt(p.ind_dist_m, 0) + ' m' : '') + '</span>' +
      (p.ind_metodo ? '<div style="color:#666;font-size:11px">' + esc(p.ind_metodo) + '</div>' : '') +
      '<table style="font-size:12px;border-collapse:collapse;margin-top:2px">' + IND_NRL.map(r => `<tr><td style="color:#666;padding-right:8px">${esc(r[1])}</td><td>${esc(v(r))}</td></tr>`).join('') + '</table>' +
      (p.elite_idx != null ? `<div style="margin-top:4px"><b>Indice ELITE</b> ${fmt(p.elite_idx, 2)} <span style="display:inline-block;padding:0 6px;border-radius:3px;color:#fff;background:${ELITE_COL[p.elite_cl] || '#999'}">${esc(p.elite_cl || '')}</span>` +
        `<div style="color:#666;font-size:11px">0 = degradato, 1 = come le AdS meglio conservate della stessa formazione; aggregazione additiva ${fmt(p.elite_add, 2)}, pesi Kangas ${fmt(p.elite_kan, 2)}</div></div>` : '') + '</div>';
  };
  const popupDef = (id, p) => id === 'cartafor_def'
    ? tipPoly(p.tipologia + ' – ' + p.struttura, [['Codice', p.id], ['Sito', p.sito], ['Altezza media', p.alt_med_m != null ? fmt(p.alt_med_m, 1) + ' m' : ''], ['Copertura', p.cop_pct != null ? fmt(p.cop_pct, 0) + ' %' : ''],
      ['Specie dominanti', p.spec_dom], ['Specie secondarie', p.spec_sec], ['Forma di governo', p.governo], ['AdS di riferimento', p.ads_rif], ['Controllo', p.controllo], ['Superficie', fmt(p.area_ha, 2) + ' ha']]) + popupInd(p)
    : tipPoly(p.uso_cod + ' ' + p.uso_suolo, [['Codice', p.id], ['Sito', p.sito + (p.sito_nome ? ' – ' + p.sito_nome : '')], ['Da verificare', p.da_verif == null ? '' : +p.da_verif ? 'sì' : 'no'],
      ['Criterio', p.criterio], ['Fisionomia', p.fisionom], ['Altezza CHM media', p.chm_med_m != null ? fmt(p.chm_med_m, 1) + ' m' : ''], ['Modifica', p.mod_v4], ['Superficie', fmt(p.area_ha, 2) + ' ha']]);
  const layerDef = id => o => L.geoJSON(L_[id], { pane: 'poligoni', style: f => ({ color: id === 'cartafor_def' ? '#1d3b1d' : '#555', weight: 0.5, fillColor: coloreDef(id, f.properties), fillOpacity: o }),
    onEachFeature: (f, l) => l.bindPopup(() => popupDef(id, f.properties), { maxHeight: 340 }) });

  // viabilità (OpenStreetMap): colore e spessore per classe, disegnata su canvas (sono circa 20 000 tratti)
  const VIA_COL = { '1 Strade principali (statali e superstrade)': '#d7191c', '2 Strade provinciali e secondarie': '#f46d43', '3 Strade locali': '#fdae61',
    '4 Strade urbane': '#bababa', '5 Strade di servizio e accessi': '#8c8c8c', '6 Piste forestali e strade bianche': '#a6611a', '7 Sentieri e mulattiere': '#7b3294' };
  const VIA_W = { 1: 3.2, 2: 2.4, 3: 1.8, 4: 1.2, 5: 1, 6: 1.6, 7: 1.3 };
  const rendVia = L.canvas({ pane: 'linee', tolerance: 5 });
  const layerVia = () => L.geoJSON(L_.viabilita, { pane: 'linee', renderer: rendVia,
    style: f => { const c = f.properties.classe, n = +String(c).charAt(0); return { color: VIA_COL[c] || '#666', weight: VIA_W[n] || 1.2, dashArray: n === 7 ? '4 3' : n === 6 ? '7 3' : null, opacity: 0.95 }; },
    onEachFeature: (f, l) => { const p = f.properties; l.bindPopup(tipPoly(p.nome || p.sigla || String(p.classe).slice(2), [['Classe', String(p.classe).slice(2)], ['Sigla', p.sigla], ['Tipo OSM', p.tipo_osm],
      ['Fondo', p.fondo], ['Tipo di pista', p.tracktype], ['Accesso', p.accesso], ['Lunghezza', fmt(p.lunghezza_m, 0) + ' m'], ['Fonte', '© OpenStreetMap (ODbL)']])); } });
  const M = window.NRL_MORF; // carte altimetrica e delle pendenze (morfologia.js), se il DEM è disponibile

  const LIV = [
    ...(M ? [{ id: 'altimetria', nome: 'Carta altimetrica (m s.l.m.)', on: false, col: '#a6d96a', op: 0.75, raster: true, leg: M.LEG.altimetria, layer: o => M.layer('altimetria', o) },
      { id: 'pendenze', nome: 'Carta delle pendenze (%)', on: false, col: '#fd8d3c', op: 0.75, raster: true, leg: M.LEG.pendenze, layer: o => M.layer('pendenze', o) }] : []),
    { id: 'siti', nome: 'Siti Natura 2000 (ZSC)', on: true, col: '#1b5e20', op: 0.03,
      layer: () => L.geoJSON(L_.siti, { pane: 'poligoni', style: f => ({ color: SITI_COL[f.properties.codice] || '#1b5e20', weight: 2.5, fill: true, fillOpacity: 0.03 }),
        onEachFeature: (f, l) => l.bindPopup(tipPoly(f.properties.codice + ' – ' + f.properties.denominazione, [['Tipo', f.properties.tipo_sito], ['Superficie', fmt(f.properties.area_ha_rsdi, 2) + ' ha'], ['Comuni', f.properties.comuni]])) }) },
    { id: 'zps', nome: 'ZPS', on: false, col: '#0d47a1',
      layer: () => L.geoJSON(L_.zps, { pane: 'poligoni', style: { color: '#0d47a1', weight: 1.5, dashArray: '6 4', fill: false },
        onEachFeature: (f, l) => l.bindPopup(tipPoly(f.properties.codice + ' – ' + f.properties.denominazione, [['Superficie', fmt(f.properties.area_ha_rsdi, 2) + ' ha']])) }) },
    { id: 'strati', nome: 'Strati forestali (UTO provvisorie)', on: true, col: '#2d6a2f', leg: STRATI, op: 0.35,
      layer: o => L.geoJSON(L_.strati, { pane: 'poligoni', style: f => ({ color: STRATI[f.properties.strato], weight: 1, fillColor: STRATI[f.properties.strato], fillOpacity: o }),
        onEachFeature: (f, l) => l.bindPopup(tipPoly(f.properties.strato + ' – ' + f.properties.tipologia_forestale, [['Habitat atteso', f.properties.habitat_atteso], ['Superficie', fmt(f.properties.area_ha, 1) + ' ha'], ['Area eleggibile', fmt(f.properties.area_eleggibile_ha, 1) + ' ha'], ['Siti', f.properties.siti], ['Criterio', f.properties.note]])) }) },
    { id: 'habitat', nome: 'Habitat Natura 2000 (RSDI 2018)', on: false, col: '#e7298a', leg: habCol, op: 0.5, legLbl: k => k + ' ' + (L_.habitat.features.find(f => f.properties.habcode === k)?.properties.habitat_nome || ''),
      layer: o => L.geoJSON(L_.habitat, { pane: 'poligoni', style: f => ({ color: habCol[f.properties.habcode], weight: 0.6, fillColor: habCol[f.properties.habcode], fillOpacity: o }),
        onEachFeature: (f, l) => l.bindPopup(tipPoly('Habitat ' + f.properties.habcode, [['Nome', f.properties.habitat_nome], ['Forestale', f.properties.forestale ? 'sì' : 'no'], ['Superficie', fmt(f.properties.area_ha, 2) + ' ha'], ['Sito', f.properties.codice]])) }) },
    { id: 'cartafor', nome: 'Carta forestale regionale', on: false, col: '#66a61e', leg: cfCol, op: 0.5,
      layer: o => L.geoJSON(L_.cartafor, { pane: 'poligoni', style: f => ({ color: cfCol[f.properties.categoria], weight: 0.6, fillColor: cfCol[f.properties.categoria], fillOpacity: o }),
        onEachFeature: (f, l) => l.bindPopup(tipPoly(f.properties.categoria, [['Superficie', fmt(f.properties.area_ha, 2) + ' ha'], ['Sito', f.properties.codice]])) }) },
    { id: 'usosuolo', nome: 'Uso del suolo CTR (classi forestali)', on: false, col: '#d95f02', leg: usCol, op: 0.5,
      layer: o => L.geoJSON(L_.usosuolo, { pane: 'poligoni', style: f => ({ color: usCol[f.properties.clc_nome], weight: 0.6, fillColor: usCol[f.properties.clc_nome], fillOpacity: o }),
        onEachFeature: (f, l) => l.bindPopup(tipPoly(f.properties.clc_def + ' ' + f.properties.clc_nome, [['Superficie', fmt(f.properties.area_ha, 2) + ' ha'], ['Sito', f.properties.codice]])) }) },
    ...(L_.usosuolo_def ? [{ id: 'usosuolo_def', nome: 'Uso del suolo definitivo (fotointerpretazione)', on: false, col: '#c08a00', leg: USD_COL, op: 0.55, legLbl: k => k + ' ' + usdNome(k), layer: layerDef('usosuolo_def') }] : []),
    ...(L_.cartafor_def ? [{ id: 'cartafor_def', nome: 'Carta forestale definitiva', on: false, col: '#1b5e20', leg: CFD_COL, op: 0.6, layer: layerDef('cartafor_def') }] : []),
    ...(L_.cartafor_def && L_.cartafor_def.features.some(f => f.properties.elite_cl != null) ? [{ id: 'elite_def', nome: 'Indice ELITE di condizione', on: false, col: '#d7301f', leg: ELITE_COL, legLbl: k => ELITE_LBL[k] || k, op: 0.65, layer: layerElite }] : []),
    ...(L_.viabilita ? [{ id: 'viabilita', nome: 'Viabilità (OpenStreetMap)', on: false, col: '#a6611a', leg: VIA_COL, legLbl: k => k.slice(2), layer: layerVia }] : []),
    { id: 'comuni', nome: 'Comuni interessati', on: false, col: '#555',
      layer: () => L.geoJSON(L_.comuni, { pane: 'poligoni', style: { color: '#444', weight: 1, dashArray: '2 4', fill: false },
        onEachFeature: (f, l) => { l.bindTooltip(f.properties.comune, { sticky: true }); } }) },
    { id: 'aree13', nome: 'Aree di saggio r = 13 m', on: true, col: '#ffeb3b', minZoom: 15,
      layer: () => L.geoJSON(L_.aree13, { pane: 'dettaglio', style: { color: '#ffeb3b', weight: 1.5, fillOpacity: 0.12 } }) },
    { id: 'transetti', nome: 'Transetti LIS 3 × 20 m', on: true, col: '#00e5ff', minZoom: 15,
      layer: () => L.geoJSON(L_.transetti, { pane: 'dettaglio', style: { color: '#00e5ff', weight: 2 } }) },
    { id: 'punti', nome: `Aree di saggio rilevate a terra (${MISURATE.length})`, on: true, col: '#2e8b57', fixed: true,
      layer: () => layerPunti() }
  ];

  /* aree di saggio rilevate (centro GPS) */
  let tema = '';
  const markers = {};
  let temaScala = null;
  function coloreAds(i) {
    if (!tema) return STATO_COL[i.stato];
    const s = i.sch[tema];
    if (!s || s.valore_indicatore === '') return '#ffffff';
    if (tema === 'f3_disetaneita') return /^DISETANEA/i.test(s.valore_indicatore) ? '#006837' : '#f7fcb9';
    const v = num(s.valore_indicatore);
    if (v == null || !temaScala) return '#ffffff';
    let k = temaScala.findIndex(b => v <= b); if (k < 0) k = RAMP.length - 1;
    return RAMP[Math.min(k, RAMP.length - 1)];
  }
  let visibili = null;
  function stileAds(i, sel) {
    const st = stileAds0(i, sel);
    const out = personalizza({ id: 'punti' }, st, { geometry: { type: 'Point' } });
    if (sel) { out.color = st.color; out.weight = st.weight; out.stroke = true; }
    if (st.fillOpacity < 0.2) out.fillOpacity = st.fillOpacity; // AdS filtrate: restano sbiadite
    return out;
  }
  function stileAds0(i, sel) {
    const vis = !visibili || visibili.has(i.id);
    const r = i.p.ruolo === 'principale' ? 7 : 5.5;
    return {
      pane: 'punti', radius: sel ? r + 3 : r, color: sel ? '#00e5ff' : '#fff',
      weight: sel ? 3 : (i.p.ruolo === 'principale' ? 2 : 1.5), dashArray: i.p.ruolo === 'principale' ? null : '2 2',
      fillColor: coloreAds(i), opacity: vis ? 1 : 0.15, fillOpacity: !vis ? 0.1 : i.p.ruolo === 'opzionale' ? 0.55 : 0.95
    };
  }
  function layerPunti() {
    const g = L.layerGroup();
    Object.keys(markers).forEach(k => delete markers[k]);
    L_.punti.features.forEach(f => {
      if (!f.geometry || f.geometry.type !== 'Point') return;
      const i = INFO[f.properties?.ads_id];
      const [lon, lat] = f.geometry.coordinates;
      if (!i) { // punto aggiunto dalla scheda Modifica
        L.circleMarker([lat, lon], { pane: 'punti', radius: 6, color: '#fff', weight: 1.5, fillColor: '#888', fillOpacity: 0.95 })
          .bindPopup(tipPoly(f.properties?.ads_id || 'Punto', Object.entries(f.properties || {}))).addTo(g);
        return;
      }
      if (+i.p.punto_ascolto === 1) L.circleMarker([lat, lon], { pane: 'punti', radius: 12, color: '#7b1fa2', weight: 1.5, fill: false, interactive: false }).addTo(g);
      const m = L.circleMarker([lat, lon], stileAds(i)).addTo(g);
      m.bindTooltip(i.id, { permanent: true, direction: 'right', offset: [8, 0], className: 'lbl' });
      m.on('click', () => apriScheda(i.id, false));
      markers[i.id] = m;
    });
    return g;
  }
  function aggiornaEtichette() {
    const show = map.getZoom() >= 13;
    Object.values(markers).forEach(m => { const t = m.getTooltip(); if (t) t.setOpacity(show ? 1 : 0); });
  }
  map.on('zoomend', aggiornaEtichette);

  /* gestione livelli */
  const ON = {};
  const OP = {};

  /* stili personalizzati: colori delle classi (cliccando il colore in legenda), colore del livello, contorno dei poligoni.
     Restano salvati nel browser (localStorage) */
  const STILI_KEY = 'nrl-webgis-stili';
  let STILI = {};
  try { STILI = JSON.parse(localStorage.getItem(STILI_KEY) || '{}') || {}; } catch (e) { STILI = {}; }
  const salvaStili = () => { try { localStorage.setItem(STILI_KEY, JSON.stringify(STILI)); } catch (e) { /* solo per questa sessione */ } };
  const LEG0 = {}, COL0 = {};
  // STILI[id]: fvis (riempimento visibile), unico + fill (colore unico invece dei colori per classe), fop (trasparenza),
  // lvis / lcol / lw (contorno: visibile, colore, spessore). Per le linee fill è il colore della linea.
  const colUnico = (d, s) => s.fill && (s.unico || !d.leg) ? s.fill : null;
  function personalizza(d, st, f) {
    st = { ...st };
    if (OP[d.id] != null && st.fillOpacity != null) st.fillOpacity = OP[d.id];
    const s = STILI[d.id]; if (!s) return st;
    const g = (f && f.geometry && f.geometry.type) || '', cu = colUnico(d, s), fop = s.fop != null && s.fop !== '' ? +s.fop : null;
    if (/LineString/.test(g)) { if (cu) st.color = cu; if (s.lw) st.weight = +s.lw; return st; }
    if (/Polygon/.test(g)) {
      const on = s.fvis != null ? s.fvis : st.fill !== false;
      if (on) {
        if (st.fill === false && (st.fillOpacity == null || st.fillOpacity < 0.05)) st.fillOpacity = 0.3;
        st.fill = true; if (!st.fillColor) st.fillColor = st.color;
        if (cu) st.fillColor = cu; if (fop != null) st.fillOpacity = fop;
      } else st.fill = false;
    } else { if (cu) st.fillColor = cu; if (fop != null) st.fillOpacity = fop; } // punti
    if (s.lvis === false) st.stroke = false;
    else { st.stroke = true; if (s.lcol) st.color = s.lcol; if (s.lw) st.weight = +s.lw; }
    return st;
  }
  // tipo di livello per i controlli di stile
  function tipoStile(d) {
    if (d.raster) return '';
    if (d.id === 'punti') return 'punti';
    const o = ON[d.id]; if (!o || o.base === undefined) return '';
    const f = (L_[d.id]?.features || []).find(x => x.geometry); if (!f) return '';
    return /Polygon/.test(f.geometry.type) ? 'poligoni' : /LineString/.test(f.geometry.type) ? 'linee' : /Point/.test(f.geometry.type) ? 'punti' : '';
  }
  function stileBase(d) {
    if (d.id === 'punti') return stileAds0(Object.values(INFO)[0] || { id: '', p: {}, sch: {} }, false);
    const f = (L_[d.id]?.features || []).find(x => x.geometry), b = ON[d.id].base;
    return typeof b === 'function' ? b(f) : { ...(b || {}) };
  }
  function applicaStile(d) {
    const o = ON[d.id]; if (!o) return;
    const s = STILI[d.id] || {};
    if (d.leg && LEG0[d.id]) Object.keys(d.leg).forEach(k => { d.leg[k] = (s.cls && s.cls[k]) || LEG0[d.id][k]; });
    d.col = colUnico(d, s) || (s.lvis !== false && s.lcol) || COL0[d.id];
    if (d.raster) { if (o.layer.redraw) o.layer.redraw(); return; }
    if (d.id === 'punti') { applicaTema(); return; }
    if (o.base === undefined) return;
    o.layer.eachLayer(l => { if (l.feature && l.setStyle) l.setStyle(o.layer.options.style(l.feature)); });
  }
  function costruisciLivello(d) {
    if (ON[d.id]) map.removeLayer(ON[d.id].layer);
    if (!(d.id in COL0)) { COL0[d.id] = d.col; if (d.leg) LEG0[d.id] = { ...d.leg }; }
    const s = STILI[d.id];
    if (d.leg) Object.assign(d.leg, LEG0[d.id]);
    if (d.leg && s && s.cls) Object.keys(s.cls).forEach(k => { if (k in d.leg) d.leg[k] = s.cls[k]; });
    const layer = d.layer(OP[d.id] ?? d.op);
    ON[d.id] = { layer, def: d };
    if (layer.options && 'style' in layer.options && layer.eachLayer) {
      const base = layer.options.style;
      ON[d.id].base = base;
      layer.options.style = f => personalizza(d, typeof base === 'function' ? base(f) : { ...base }, f);
      applicaStile(d);
    }
    visibilitaZoom();
  }
  function visibilitaZoom() {
    LIV.forEach(d => {
      const o = ON[d.id]; if (!o) return;
      const vis = o.attivo && (!d.minZoom || map.getZoom() >= d.minZoom);
      if (vis && !map.hasLayer(o.layer)) o.layer.addTo(map);
      if (!vis && map.hasLayer(o.layer)) map.removeLayer(o.layer);
    });
  }
  map.on('zoomend', visibilitaZoom);

  function pannelloLivelli() {
    const box = $('#layerList'); box.innerHTML = '';
    [...LIV].reverse().forEach(d => {
      if (!(d.id in OP)) OP[d.id] = d.op;
      const att = ON[d.id] ? ON[d.id].attivo : d.on;
      costruisciLivello(d); ON[d.id].attivo = att;
      const row = document.createElement('div');
      row.className = 'lyr'; row.dataset.id = d.id;
      const ts = tipoStile(d);
      row.innerHTML = `<label><input type="checkbox" ${att ? 'checked' : ''}><span class="sw" style="background:${d.col}"></span>${esc(d.nome)}${d.minZoom ? ' <small class="note">(da zoom ' + d.minZoom + ')</small>' : ''}</label>` +
        (d.op != null ? `<input class="op" type="range" min="0" max="1" step="0.05" value="${OP[d.id]}" title="Trasparenza">` : '') +
        (ts ? '<button class="ib" data-a="stile" title="Colori e contorni">✎</button>' : '');
      row.querySelector('input[type=checkbox]').onchange = e => { ON[d.id].attivo = e.target.checked; visibilitaZoom(); };
      const op = row.querySelector('.op');
      if (op) op.oninput = e => {
        OP[d.id] = +e.target.value; if (STILI[d.id]) delete STILI[d.id].fop;
        if (d.raster) ON[d.id].layer.setOpacity(OP[d.id]); else applicaStile(d);
      };
      if (op) op.onchange = salvaStili;
      box.appendChild(row);
      if (d.leg) {
        // legenda: un clic sul colore di una classe lo cambia
        const lg = document.createElement('div'); lg.className = 'legsub';
        lg.innerHTML = Object.entries(d.leg).map(([k, c]) => `<div><input type="color" class="lc" data-k="${esc(k)}" value="${c}" title="Cambia il colore della classe">${esc(d.legLbl ? d.legLbl(k) : k + (d.id === 'strati' ? ' ' + (L_.strati.features.find(f => f.properties.strato === k)?.properties.tipologia_forestale || '') : ''))}</div>`).join('');
        lg.querySelectorAll('.lc').forEach(inp => inp.oninput = () => {
          const s = STILI[d.id] = STILI[d.id] || {}; (s.cls = s.cls || {})[inp.dataset.k] = inp.value;
          applicaStile(d); salvaStili();
        });
        box.appendChild(lg);
      }
      if (ts) {
        const pn = document.createElement('div'); pn.className = 'stile'; pn.hidden = true;
        box.appendChild(pn);
        const disegna = () => {
          const s = STILI[d.id] || {}, st0 = stileBase(d);
          const hex = c => /^#[0-9a-f]{3}$/i.test(c || '') ? '#' + c.slice(1).split('').map(x => x + x).join('') : (c || '#888888');
          const unico = !!colUnico(d, s);
          const colF = hex(s.fill || (ts === 'linee' ? st0.color : st0.fillColor || st0.color) || d.col);
          const fop = s.fop != null && s.fop !== '' ? s.fop : OP[d.id] != null ? OP[d.id] : st0.fill === false ? 0.3 : st0.fillOpacity != null ? st0.fillOpacity : 0.2;
          const fOn = s.fvis != null ? s.fvis : st0.fill !== false;
          const sceltaColore = (cosa) => d.leg || d.id === 'punti'
            ? `<label>${cosa} <select data-s="unico"><option value="">${d.id === 'punti' ? 'per stato del rilievo / tema' : 'per classe (colori della legenda)'}</option><option value="1" ${unico ? 'selected' : ''}>colore unico</option></select></label>
               <label>Colore unico <input type="color" data-s="fill" value="${colF}"></label>`
            : `<label>${cosa} <input type="color" data-s="fill" value="${colF}"></label>`;
          let h = '';
          if (ts === 'linee') h += sceltaColore('Colore della linea');
          else {
            h += '<b>Riempimento</b>' + (ts === 'poligoni' ? `<label><input type="checkbox" data-s="fvis" ${fOn ? 'checked' : ''}> Riempimento visibile</label>` : '') +
              sceltaColore('Colore') + `<label>Opacità <input type="range" data-s="fop" min="0" max="1" step="0.05" value="${fop}"></label>` +
              `<b>${ts === 'punti' ? 'Bordo dei simboli' : 'Contorno dei poligoni'}</b><label><input type="checkbox" data-s="lvis" ${s.lvis === false ? '' : 'checked'}> Contorno visibile</label>
              <label>Colore del contorno <input type="color" data-s="lcol" value="${hex(s.lcol || st0.color || '#333333')}"></label>`;
          }
          h += `<label>Spessore ${ts === 'linee' ? 'della linea' : 'del contorno'} <input type="range" data-s="lw" min="0.5" max="6" step="0.5" value="${s.lw || st0.weight || 1}"></label>
            <button class="lnk" data-s="reset">Ripristina lo stile originale</button>`;
          pn.innerHTML = h;
          pn.querySelectorAll('[data-s]').forEach(el => {
            const k = el.dataset.s;
            if (k === 'reset') { el.onclick = () => { delete STILI[d.id]; salvaStili(); pannelloLivelli(); applicaTema(); aggiornaEtichette(); }; return; }
            el.oninput = () => {
              const s = STILI[d.id] = STILI[d.id] || {};
              s[k] = el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' ? !!el.value : el.value;
              if (k === 'fill' && (d.leg || d.id === 'punti')) { s.unico = true; const sel = pn.querySelector('[data-s=unico]'); if (sel) sel.value = '1'; }
              if (k === 'fop' && op) { OP[d.id] = +el.value; op.value = el.value; }
              if (k === 'fvis' && el.checked && s.fill == null && !d.leg) s.fill = colF;
              applicaStile(d); salvaStili();
              row.querySelector('.sw').style.background = d.col;
            };
          });
        };
        row.querySelector('[data-a=stile]').onclick = () => { pn.hidden = !pn.hidden; if (!pn.hidden) disegna(); };
      }
      if (d.id === 'punti') {
        const lg = document.createElement('div'); lg.className = 'legsub';
        lg.innerHTML = Object.entries(STATO_COL).map(([k, c]) => `<div><i style="background:${c};border:1px solid #333;border-radius:50%"></i>${STATO_LBL[k]}</div>`).join('') +
          '<div><i style="border:2px dashed #333;border-radius:50%"></i>Riserva / opzionale (bordo tratteggiato)</div>' +
          '<div class="note">Posizione: centro misurato col GPS in campo.</div>' +
          '<div><i style="border:2px solid #7b1fa2;border-radius:50%"></i>Punto d\'ascolto (F8)</div>';
        box.appendChild(lg);
      }
    });
    visibilitaZoom();
    const bl = $('#baseList'); bl.innerHTML = '';
    Object.entries(BASI).forEach(([n, t]) => {
      const r = document.createElement('div'); r.className = 'lyr';
      r.innerHTML = `<label><input type="radio" name="base" ${t === baseCorrente ? 'checked' : ''}>${esc(n)}</label>`;
      r.querySelector('input').onchange = () => { map.removeLayer(baseCorrente); baseCorrente = t.addTo(map); };
      bl.appendChild(r);
    });
    if (PUB) bl.insertAdjacentHTML('beforeend', '<p class="note">Nella versione pubblicata le mappe di base online (ortofoto, OpenStreetMap) non sono disponibili. Per orientarti accendi comuni, uso del suolo o carta forestale.</p>');
  }

  /* ---------- tematizzazione ---------- */
  function initTema() {
    const sel = $('#selTema');
    SCHEDE.slice(0, 7).forEach(([k, c, n]) => { const o = document.createElement('option'); o.value = k; o.textContent = `${c} – ${n}`; sel.appendChild(o); });
    sel.onchange = () => { tema = sel.value; applicaTema(); };
    applicaTema();
  }
  function applicaTema() {
    const leg = $('#legTema');
    temaScala = null;
    if (!tema) {
      leg.innerHTML = Object.entries(STATO_COL).map(([k, c]) => `<span style="display:inline-flex;align-items:center;gap:4px;margin-right:10px"><i style="width:10px;height:10px;border-radius:50%;background:${c};border:1px solid #333;display:inline-block"></i>${STATO_LBL[k]}</span>`).join('');
    } else if (tema === 'f3_disetaneita') {
      leg.innerHTML = `<span style="display:inline-flex;gap:4px;margin-right:10px;align-items:center"><i style="width:10px;height:10px;background:#006837;display:inline-block;border-radius:50%"></i>Disetanea</span><span style="display:inline-flex;gap:4px;align-items:center"><i style="width:10px;height:10px;background:#f7fcb9;border:1px solid #999;display:inline-block;border-radius:50%"></i>Non disetanea</span>`;
    } else {
      const vals = Object.values(INFO).map(i => num(i.sch[tema]?.valore_indicatore)).filter(v => v != null).sort((a, b) => a - b);
      const unita = Object.values(INFO).map(i => i.sch[tema]?.unita).find(Boolean) || '';
      if (vals.length) {
        temaScala = RAMP.map((_, k) => vals[Math.min(vals.length - 1, Math.floor((k + 1) * vals.length / RAMP.length) - 1)]);
        leg.innerHTML = `<div class="grad">${RAMP.map(c => `<i style="background:${c}"></i>`).join('')}</div>
          <div class="ends"><span>${fmt(vals[0], 2)}</span><span>quantili · ${esc(unita)}</span><span>${fmt(vals[vals.length - 1], 2)}</span></div>
          <div class="note">Le AdS senza valore restano bianche. ${vals.length} valori.</div>`;
      } else leg.innerHTML = '<div class="note">Nessun valore disponibile.</div>';
    }
    Object.entries(markers).forEach(([id, m]) => m.setStyle(stileAds(INFO[id], id === selId)));
  }

  /* ---------- elenco AdS ---------- */
  function initElenco() {
    const fs = $('#fStrato');
    Object.keys(STRATI).forEach(s => { const o = document.createElement('option'); o.value = s; o.textContent = s; fs.appendChild(o); });
    ['#q', '#fStrato', '#fStato', '#fRuolo'].forEach(s => $(s).addEventListener('input', elenco));
    $('#list').onclick = e => { const li = e.target.closest('li'); if (li) apriScheda(li.dataset.id, true); };
    $('#btnCsv').onclick = esportaCsv;
    elenco();
  }
  function filtrate() {
    const q = $('#q').value.trim().toLowerCase(), fs = $('#fStrato').value, ft = $('#fStato').value, fr = $('#fRuolo').value;
    return Object.values(INFO).filter(i => (!fs || i.p.strato === fs) && (!ft || i.stato === ft) && (!fr || i.p.ruolo === fr) &&
      (!q || [i.id, i.p.comune, i.p.sito_nome, i.p.sito_n2000, i.p.tipologia_forestale, i.a?.nome_rilevatore].join(' ').toLowerCase().includes(q)));
  }
  function elenco() {
    const l = filtrate();
    $('#nList').textContent = `${l.length} aree di saggio`;
    $('#list').innerHTML = l.map(i => `<li data-id="${esc(i.id)}" class="${i.id === selId ? 'sel' : ''}">
      <span class="dot" style="background:${STATO_COL[i.stato]}"></span>
      <span><span class="c">${esc(i.id)}</span> <span class="s">${esc(i.p.ruolo)}${+i.p.punto_ascolto ? ' · ascolto' : ''}</span><br><span class="s">${esc(i.p.comune)} · ${esc(i.p.sito_nome)}</span></span>
      <span class="pill ${i.stato}">${i.stato === 'completa' ? 'completa' : i.fatte.length + '/7'}</span></li>`).join('');
    // evidenzia sulla mappa solo i filtrati
    visibili = new Set(l.map(i => i.id));
    Object.entries(markers).forEach(([id, m]) => m.setStyle(stileAds(INFO[id], id === selId)));
  }
  function esportaCsv() {
    const cols = ['ads_id', 'strato', 'ruolo', 'punto_ascolto', 'sito_n2000', 'comune', 'stato_rilievo', 'schede_completate', 'schede_mancanti', 'data', 'rilevatore', 'lat_gps', 'lon_gps', 'precisione_m',
      ...SCHEDE.slice(0, 7).map(s => s[1])];
    const rows = filtrate().map(i => [i.id, i.p.strato, i.p.ruolo, i.p.punto_ascolto, i.p.sito_n2000, i.p.comune, i.stato, i.fatte.join(' '), i.a ? i.mancanti.join(' ') : '',
      i.a?.data, i.a?.nome_rilevatore, i.a?.lat, i.a?.lon, i.a?.precisione_m, ...SCHEDE.slice(0, 7).map(s => i.sch[s[0]]?.valore_indicatore ?? '')]);
    const csv = [cols, ...rows].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
    if (PUB) { // i download non sono consentiti nella pagina pubblicata: copia negli appunti
      const b = $('#btnCsv');
      navigator.clipboard.writeText(csv).then(() => { b.textContent = 'Copiato: incollalo in Excel'; setTimeout(() => b.textContent = 'Copia CSV', 2500); },
        () => { b.textContent = 'Copia non riuscita'; });
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = 'AdS_NRL_webgis.csv'; a.click();
  }

  /* ---------- scheda di dettaglio ---------- */
  let selId = null, precCircle = null;
  function apriScheda(id, zoom) {
    const i = INFO[id] || { id, p: {}, a: appBy[id], sch: {}, fatte: [], mancanti: [], stato: 'incorso', foto: fotoBy[id] || [], dett: dettBy[id] || [] };
    const prev = selId; selId = id;
    if (prev && markers[prev]) markers[prev].setStyle(stileAds(INFO[prev], false));
    if (markers[id]) { markers[id].setStyle(stileAds(i, true)); markers[id].bringToFront(); }
    if (precCircle) { map.removeLayer(precCircle); precCircle = null; }
    if (i.a && num(i.a.precisione_m)) precCircle = L.circle([num(i.a.lat), num(i.a.lon)], { radius: num(i.a.precisione_m), color: '#ff6d00', weight: 1, fillOpacity: 0.08, dashArray: '3 3', interactive: false }).addTo(map);
    $('#detBody').innerHTML = htmlScheda(i);
    $('#detail').hidden = false;
    $('#detail').scrollTop = 0;
    map.invalidateSize();
    if (zoom) {
      const m = markers[id];
      if (m) map.setView(m.getLatLng(), Math.max(map.getZoom(), 16)); else if (i.a) map.setView([num(i.a.lat), num(i.a.lon)], Math.max(map.getZoom(), 16));
    }
    document.querySelectorAll('#list li').forEach(li => li.classList.toggle('sel', li.dataset.id === id));
    $('#detBody').querySelectorAll('.gal figure').forEach(fg => fg.onclick = () => apriLb(i, +fg.dataset.k));
    const z = $('#detBody .zoomto'); if (z) z.onclick = () => apriScheda(id, true);
  }
  function htmlScheda(i) {
    const p = i.p, a = i.a;
    const dl = rows => '<dl class="kv">' + rows.filter(r => r[1] != null && r[1] !== '').map(r => `<dt>${esc(r[0])}</dt><dd>${r[2] ? r[1] : esc(r[1])}</dd>`).join('') + '</dl>';
    let h = `<h2>${esc(i.id)}</h2><div class="tipo">${esc(p.tipologia_forestale || a?.tipologia_forestale || '')}</div>
      <div class="tags"><span class="pill ${i.stato}">${STATO_LBL[i.stato]}</span>${p.ruolo ? `<span class="pill">${esc(p.ruolo)}</span>` : ''}${+p.punto_ascolto ? '<span class="pill">punto d\'ascolto</span>' : ''}${p.strato ? `<span class="pill" style="background:${STRATI[p.strato]}22;color:${STRATI[p.strato]}">${esc(p.strato)}</span>` : ''}${!i.p.ads_id ? '<span class="pill warn">fuori piano</span>' : ''}</div>`;
    if (p.ads_id) {
      h += '<h3>Inquadramento</h3>' + dl([
        ['Sito', `${p.sito_n2000} – ${p.sito_nome}`], ['Comune', p.comune], ['Habitat atteso', p.habitat_atteso], ['Habitat RSDI', p.habitat_rsdi],
        ['Carta forestale', p.carta_forestale], ['Uso suolo CTR', p.uso_suolo_ctr], ['Classe di degrado', p.classe_degrado]]);
    }
    if (a) {
      const pr = num(a.precisione_m);
      const flag = (v, s) => v > s ? ` <span class="pill warn">&gt; ${s} m</span>` : '';
      h += '<h3>Rilievo (app NRL)</h3>' + dl([
        ['Data', a.data], ['Rilevatore', a.nome_rilevatore || a.rilevatore], ['Località', a.localita], ['Centro GPS', `${(+a.lat).toFixed(6)}, ${(+a.lon).toFixed(6)}`],
        ['Precisione GPS', pr != null ? `±${fmt(pr, 0)} m${flag(pr, 30)}` : null, true],
        ['Quota', a.quota ? a.quota + ' m' : ''], ['Esposizione', a.esposizione], ['Pendenza', a.pendenza !== '' ? a.pendenza + '°' : ''],
        ['Categoria forestale', a.categoria_forestale], ['Governo / stadio', [a.forma_governo, a.stadio].filter(Boolean).join(' · ')], ['Copertura', a.copertura_pct ? a.copertura_pct + ' %' : ''],
        ['Età stimata', a.eta_stimata ? a.eta_stimata + ' anni' : ''], ['Habitat rilevato', a.habitat], ['Disturbi', a.disturbi], ['Stato scheda', a.stato], ['Sincronizzato', (a.sincronizzato || '').replace('T', ' ').slice(0, 16)]]);
      h += '<h3>Indicatori NRL</h3><table class="ind">' + SCHEDE.map(([k, c, n]) => {
        const s = i.sch[k];
        if (!s && k === 'f8_avifauna') return '';
        const v = s && s.valore_indicatore !== '' ? `${esc(s.valore_indicatore)} <small style="display:inline">${esc(s.unita)}</small>` : '<span class="note">–</span>';
        const st = !s ? '<span class="pill warn">manca</span>' : s.stato !== 'completata' ? `<span class="pill incorso">${esc(s.stato)}</span>` : '';
        const det = s?.dettagli_calcolo ? `<small>${esc(s.dettagli_calcolo).replace(/ \| /g, ' · ')}</small>` : '';
        return `<tr><td><b>${c}</b> ${esc(n)} ${st}${det}</td><td class="v">${v}</td></tr>`;
      }).join('') + '</table>';
      // specie (piante cavallettate della scheda F5)
      const pi = i.dett.filter(d => d.scheda === 'f5_carbonio' && d.tabella === 'piante');
      if (pi.length) {
        const c = {}; pi.forEach(d => c[d.specie] = (c[d.specie] || 0) + 1);
        const tot = pi.length, arr = Object.entries(c).sort((x, y) => y[1] - x[1]);
        h += `<h3>Specie (piante cavallettate, ${tot})</h3><div class="spp">` + arr.map(([s, n]) => `<div><span>${esc(R.specie?.[s] || s)} <span class="note">${esc(s)}</span><div class="bar"><i style="width:${100 * n / tot}%;background:var(--accent)"></i></div></span><span class="val" style="text-align:right">${n}</span></div>`).join('') + '</div>';
      }
    } else if (p.ads_id) {
      h += '<h3>Rilievo</h3><p class="note">Nessuna scheda dell\'app NRL per questa area di saggio.</p>';
    }
    if (i.foto.length) {
      h += `<h3>Fotografie (${i.foto.length})</h3><div class="gal">` + i.foto.map((f, k) =>
        (urlFoto(f, 400)
          ? `<figure data-k="${k}"><img loading="lazy" src="${urlFoto(f, 400)}" alt="${esc(f.file)}" onerror="this.style.opacity=.3"><figcaption>${esc(f.scheda)} ${esc(f.n)}</figcaption></figure>`
          : `<a class="nofoto" href="${esc(f.url || '#')}" target="_blank" rel="noopener"><span>Apri su Drive</span><b>${esc(f.scheda)} ${esc(f.n)}</b></a>`)).join('') + '</div>';
    }
    h += '<div class="btns"><button class="btn sec zoomto">Zoom sull\'area</button>' +
      (p.link_scheda ? `<a class="btn" href="${esc(p.link_scheda)}" target="_blank" rel="noopener">Apri nell'app NRL</a>` : '') +
      (a && num(a.lat) != null ? `<a class="btn sec" href="https://www.google.com/maps/dir/?api=1&destination=${num(a.lat)},${num(a.lon)}" target="_blank" rel="noopener">Navigatore</a>` : '') + '</div>';
    return h;
  }
  $('#detClose').onclick = () => {
    $('#detail').hidden = true; map.invalidateSize();
    if (selId && markers[selId]) markers[selId].setStyle(stileAds(INFO[selId], false));
    if (precCircle) { map.removeLayer(precCircle); precCircle = null; }
    selId = null; document.querySelectorAll('#list li.sel').forEach(li => li.classList.remove('sel'));
  };

  /* ---------- lightbox ---------- */
  let lbI = null, lbK = 0;
  function apriLb(i, k) { lbI = i; lbK = k; mostraLb(); $('#lb').hidden = false; }
  function mostraLb() {
    const f = lbI.foto[lbK];
    const u = urlFoto(f, 1600);
    $('#lbImg').hidden = !u; if (u) $('#lbImg').src = u;
    $('#lbCap').innerHTML = `${esc(f.file)} · ${lbK + 1}/${lbI.foto.length}` + (f.url ? ` · <a style="color:#9fd" href="${esc(f.url)}" target="_blank" rel="noopener">originale su Drive</a>` : '');
  }
  const lbStep = d => { lbK = (lbK + d + lbI.foto.length) % lbI.foto.length; mostraLb(); };
  $('#lbPrev').onclick = () => lbStep(-1); $('#lbNext').onclick = () => lbStep(1);
  $('#lbClose').onclick = () => $('#lb').hidden = true;
  $('#lb').onclick = e => { if (e.target.id === 'lb') $('#lb').hidden = true; };
  document.addEventListener('keydown', e => {
    if ($('#lb').hidden) return;
    if (e.key === 'Escape') $('#lb').hidden = true; else if (e.key === 'ArrowLeft') lbStep(-1); else if (e.key === 'ArrowRight') lbStep(1);
  });

  /* ---------- UI generale ---------- */
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.id === 'tab-' + b.dataset.tab));
  });
  $('#btnSide').onclick = () => { $('#side').classList.toggle('closed'); setTimeout(() => map.invalidateSize(), 50); };
  map.on('mousemove', e => { $('#coord').textContent = `${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`; });
  $('#agg').innerHTML = `Dati app: ${esc((R.ultimo_aggiornamento || '').replace(/\s*\(.*\)/, '').replace('T', ' '))}<br>WebGIS aggiornato: ${esc(R.generato || '')}`;

  // posizione dell'utente (uso in campo)
  const Loc = L.Control.extend({
    onAdd() {
      const b = L.DomUtil.create('a', 'leaflet-bar leaflet-control');
      b.href = '#'; b.title = 'La mia posizione'; b.innerHTML = '◎';
      b.style.cssText = 'width:34px;height:34px;line-height:34px;text-align:center;background:#fff;font-size:18px;color:#333;text-decoration:none';
      L.DomEvent.on(b, 'click', e => { L.DomEvent.stop(e); map.locate({ setView: true, maxZoom: 16, enableHighAccuracy: true }); });
      return b;
    }
  });
  if (!PUB) new Loc({ position: 'topleft' }).addTo(map);
  let locL = null;
  map.on('locationfound', e => { if (locL) map.removeLayer(locL); locL = L.layerGroup([L.circle(e.latlng, { radius: e.accuracy, weight: 1 }), L.circleMarker(e.latlng, { radius: 6, color: '#fff', fillColor: '#1976d2', fillOpacity: 1 })]).addTo(map); });
  map.on('locationerror', e => alert('Posizione non disponibile: ' + e.message));

  /* ---------- interfaccia per strumenti.js (query, livelli importati, stampa) ---------- */
  window.NRL = {
    map, L_, R, LIV, ON, INFO, SCHEDE, STRATI, STATO_COL, STATO_LBL, PUB, esc, fmt, apriScheda, visibilitaZoom, coloreDef, popupDef,
    // ridisegna un livello del progetto dopo che i suoi dati (L_[id]) sono stati sostituiti, conservando acceso/spento
    ricostruisci: id => { const d = LIV.find(x => x.id === id); if (!d) return; const att = ON[id] ? ON[id].attivo : d.on; costruisciLivello(d); ON[id].attivo = att; visibilitaZoom(); if (id === 'punti') { applicaTema(); aggiornaEtichette(); }
      if (id === 'cartafor_def') window.NRL.ricostruisci('elite_def'); },
    // stile (personalizzato) di un elemento di un livello del progetto, per l'editor
    spuntaLivello: (id, v) => { const c = document.querySelector(`#layerList .lyr[data-id="${id}"] input[type=checkbox]`); if (c) c.checked = !!v; },
    stileDi: (id, f) => { const o = ON[id]; return o && o.layer.options && typeof o.layer.options.style === 'function' ? o.layer.options.style(f) : null; },
    base: () => baseCorrente,
    baseNome: () => Object.keys(BASI).find(k => BASI[k] === baseCorrente) || '',
    etichette: forza => { const show = forza ?? map.getZoom() >= 13; Object.values(markers).forEach(m => { const t = m.getTooltip(); if (t) t.setOpacity(show ? 1 : 0); }); }
  };

  /* ---------- avvio ---------- */
  pannelloLivelli();
  initTema();
  initElenco();
  aggiornaEtichette();
  map.fitBounds(L.geoJSON(L_.siti).getBounds(), { padding: [20, 20] });
  // apertura diretta su un'AdS: index.html?ads=CODICE oppure index.html#CODICE
  const daLink = () => {
    const c = new URLSearchParams(location.search).get('ads') || decodeURIComponent(location.hash.slice(1));
    if (c && (INFO[c] || appBy[c])) apriScheda(c, true);
  };
  daLink(); window.addEventListener('hashchange', daLink);
})();
