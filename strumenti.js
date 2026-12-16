/* WebGIS rilievi NRL – strumenti aggiuntivi:
   1. livelli importati dall'utente (shapefile .zip o .shp/.dbf/.prj, GeoJSON), salvati nel browser
   2. query sugli attributi di qualunque livello (anche importato) con evidenziazione ed esportazione
   3. layout di stampa in scala (A4/A3/A2, orizzontale/verticale) con legenda, scala grafica, nord e coordinate
   Usa window.NRL esposto da app.js. */
(function () {
  'use strict';
  const N = window.NRL;
  if (!N) return;
  const { map, L_, LIV, ON, INFO, SCHEDE, STRATI, STATO_COL, STATO_LBL, PUB, esc, fmt, apriScheda } = N;
  const $ = (s, el = document) => el.querySelector(s);
  const PAL = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#9a6324', '#800000', '#000075'];
  const nv = v => { if (v == null) return null; const s = String(v).trim().replace(',', '.'); return s !== '' && !isNaN(+s) ? +s : null; };
  const base = n => n.replace(/\.[^.]+$/, '');
  const MM = 96 / 25.4; // px CSS per millimetro

  /* ---------- proiezioni: WGS84 <-> UTM 33N ---------- */
  const A = 6378137, F = 1 / 298.257223563, K0 = 0.9996, E2 = F * (2 - F), EP2 = E2 / (1 - E2), L0 = 15 * Math.PI / 180;
  function ll2utm(lat, lon) {
    const p = lat * Math.PI / 180, l = lon * Math.PI / 180, e4 = E2 * E2, e6 = e4 * E2;
    const sp = Math.sin(p), cp = Math.cos(p), tp = Math.tan(p);
    const n = A / Math.sqrt(1 - E2 * sp * sp), t = tp * tp, c = EP2 * cp * cp, a = cp * (l - L0);
    const m = A * ((1 - E2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * p - (3 * E2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * Math.sin(2 * p)
      + (15 * e4 / 256 + 45 * e6 / 1024) * Math.sin(4 * p) - (35 * e6 / 3072) * Math.sin(6 * p));
    const e = K0 * n * (a + (1 - t + c) * a ** 3 / 6 + (5 - 18 * t + t * t + 72 * c - 58 * EP2) * a ** 5 / 120) + 500000;
    const no = K0 * (m + n * tp * (a * a / 2 + (5 - t + 9 * c + 4 * c * c) * a ** 4 / 24 + (61 - 58 * t + t * t + 600 * c - 330 * EP2) * a ** 6 / 720));
    return [e, no];
  }
  function utm2ll(x, y) {
    x -= 500000;
    const e4 = E2 * E2, e6 = e4 * E2;
    const mu = (y / K0) / (A * (1 - E2 / 4 - 3 * e4 / 64 - 5 * e6 / 256));
    const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
    const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
      + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
    const s = Math.sin(p1), c = Math.cos(p1), t = s / c;
    const n1 = A / Math.sqrt(1 - E2 * s * s), t1 = t * t, c1 = EP2 * c * c, r1 = A * (1 - E2) / (1 - E2 * s * s) ** 1.5, d = x / (n1 * K0);
    const lat = p1 - (n1 * t / r1) * (d * d / 2 - (5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * EP2) * d ** 4 / 24
      + (61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * EP2 - 3 * c1 * c1) * d ** 6 / 720);
    const lon = L0 + (d - (1 + 2 * t1 + c1) * d ** 3 / 6 + (5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * EP2 + 24 * t1 * t1) * d ** 5 / 120) / c;
    return [lon * 180 / Math.PI, lat * 180 / Math.PI];
  }
  const fmtUtm = ll => { const [e, n] = ll2utm(ll.lat, ll.lng); return `E ${Math.round(e).toLocaleString('it-IT')} · N ${Math.round(n).toLocaleString('it-IT')}`; };
  // coordinate del puntatore anche in UTM 33N
  map.on('mousemove', e => { $('#coord').textContent = `${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)} · UTM 33N ${fmtUtm(e.latlng)}`; });

  /* ---------- geometrie: utilità ---------- */
  function primaCoord(g) {
    let c = g && (g.coordinates || (g.geometry && g.geometry.coordinates));
    while (Array.isArray(c) && Array.isArray(c[0])) c = c[0];
    return Array.isArray(c) ? c : null;
  }
  function mappaCoord(c, fn) { return typeof c[0] === 'number' ? fn(c) : c.map(x => mappaCoord(x, fn)); }
  function normalizza(gj) {
    if (Array.isArray(gj)) gj = { type: 'FeatureCollection', features: gj.flatMap(x => x.features || [x]) };
    if (gj.type === 'Feature') gj = { type: 'FeatureCollection', features: [gj] };
    if (gj.type !== 'FeatureCollection') gj = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: gj }] };
    gj.features = gj.features.filter(f => f && f.geometry);
    return gj;
  }
  // coordinate ancora proiettate (metri): si assume UTM 33N WGS84 / ETRS89, il sistema del progetto
  function riproiettaSeServe(gj) {
    const c = gj.features.map(primaCoord).find(Boolean);
    if (!c || (Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90)) return false;
    gj.features.forEach(f => { f.geometry.coordinates = mappaCoord(f.geometry.coordinates, p => utm2ll(p[0], p[1])); });
    return true;
  }
  const bboxCache = new WeakMap();
  function boundsDi(f) {
    if (!bboxCache.has(f)) { let b = null; try { b = L.geoJSON(f).getBounds(); } catch (e) { /* geometria non valida */ } bboxCache.set(f, b && b.isValid() ? b : null); }
    return bboxCache.get(f);
  }

  /* ============================================================
     1. LIVELLI IMPORTATI
     ============================================================ */
  const IMP = [];
  let nImp = 0;
  const DB = 'nrl-webgis', ST = 'livelli';
  const apriDb = () => new Promise((ok, ko) => {
    if (!window.indexedDB) return ko(new Error('IndexedDB non disponibile'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST, { keyPath: 'id' });
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  });
  async function salvaImp(d) { try { const db = await apriDb(); db.transaction(ST, 'readwrite').objectStore(ST).put({ id: d.id, nome: d.nome, gj: d.gj, col: d.col, op: d.op, lvis: d.lvis, lcol: d.lcol, lw: d.lw, fvis: d.fvis }); } catch (e) { /* solo per questa sessione */ } }
  async function togliImpDb(id) { try { const db = await apriDb(); db.transaction(ST, 'readwrite').objectStore(ST).delete(id); } catch (e) { /* niente */ } }
  async function caricaSalvati() {
    try {
      const db = await apriDb();
      const r = db.transaction(ST).objectStore(ST).getAll();
      r.onsuccess = () => { r.result.forEach(x => aggiungiImp(x.nome, x.gj, { id: x.id, col: x.col, op: x.op, lvis: x.lvis, lcol: x.lcol, lw: x.lw, fvis: x.fvis, salva: false, zoom: false })); };
    } catch (e) { /* niente */ }
  }

  function popupProps(nome, p) {
    const rows = Object.entries(p || {}).filter(([, v]) => v != null && v !== '').slice(0, 40);
    return '<h4>' + esc(nome) + '</h4>' + (rows.length ? '<table class="pt">' + rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('') + '</table>' : '<div class="note">Nessun attributo.</div>');
  }
  function layerImp(d) {
    return L.geoJSON(d.gj, {
      pane: 'poligoni',
      // d.col = riempimento (e linee); contorno: d.lvis (visibile), d.lcol (colore), d.lw (spessore)
      style: f => /Line/.test(f.geometry?.type || '') ? { color: d.col, weight: d.lw || 2 }
        : { stroke: d.lvis !== false, color: d.lcol || d.col, weight: d.lw || 2, fill: d.fvis !== false, fillColor: d.col, fillOpacity: d.op },
      pointToLayer: (f, ll) => L.circleMarker(ll, { pane: 'dettaglio', radius: 5, stroke: d.lvis !== false, color: d.lcol || '#fff', weight: d.lw || 1.5, fillColor: d.col, fillOpacity: 0.95 }),
      onEachFeature: (f, l) => l.bindPopup(popupProps(d.nome, f.properties), { maxHeight: 320 })
    });
  }
  function aggiungiImp(nome, gj, o = {}) {
    gj = normalizza(gj);
    const riproiettato = riproiettaSeServe(gj);
    if (!gj.features.length) throw new Error(`"${nome}" non contiene geometrie`);
    const d = { id: o.id || 'imp' + Date.now() + '_' + (nImp++), nome, gj, col: o.col || PAL[IMP.length % PAL.length], op: o.op ?? 0.25, lvis: o.lvis, lcol: o.lcol, lw: o.lw, fvis: o.fvis, attivo: true };
    d.layer = layerImp(d).addTo(map);
    IMP.push(d);
    disegnaImp();
    aggiornaFonti();
    if (o.salva !== false) salvaImp(d);
    if (o.zoom !== false) { const b = d.layer.getBounds(); if (b.isValid()) map.fitBounds(b, { padding: [30, 30] }); }
    return { d, riproiettato };
  }
  function disegnaImp() {
    const box = $('#impList');
    box.innerHTML = IMP.length ? '' : '<div class="note">Nessun livello importato.</div>';
    IMP.forEach(d => {
      const row = document.createElement('div'); row.className = 'lyr imp';
      row.innerHTML = `<label><input type="checkbox" ${d.attivo ? 'checked' : ''}><input type="color" value="${d.col}" title="Colore di riempimento"><span class="nm">${esc(d.nome)} <small class="note">(${d.gj.features.length})</small></span></label>
        <input class="op" type="range" min="0" max="1" step="0.05" value="${d.op}" title="Riempimento">
        <button class="ib" data-a="stile" title="Riempimento e contorni">✎</button><button class="ib" data-a="zoom" title="Zoom sul livello">⤢</button><button class="ib" data-a="del" title="Rimuovi il livello">×</button>`;
      row.querySelector('input[type=checkbox]').onchange = e => { d.attivo = e.target.checked; if (d.attivo) d.layer.addTo(map); else map.removeLayer(d.layer); };
      row.querySelector('input[type=color]').oninput = e => { d.col = e.target.value; ricrea(d); };
      row.querySelector('input[type=color]').onchange = () => salvaImp(d);
      row.querySelector('.op').oninput = e => { d.op = +e.target.value; d.layer.setStyle(() => ({ fillOpacity: d.op })); };
      row.querySelector('.op').onchange = () => salvaImp(d);
      row.querySelector('[data-a=zoom]').onclick = () => { const b = d.layer.getBounds(); if (b.isValid()) map.fitBounds(b, { padding: [30, 30] }); };
      row.querySelector('[data-a=del]').onclick = () => {
        map.removeLayer(d.layer); IMP.splice(IMP.indexOf(d), 1); togliImpDb(d.id); disegnaImp(); aggiornaFonti();
      };
      box.appendChild(row);
      // riempimento e contorno del livello importato
      const pn = document.createElement('div'); pn.className = 'stile'; pn.hidden = true; box.appendChild(pn);
      row.querySelector('[data-a=stile]').onclick = () => {
        pn.hidden = !pn.hidden; if (pn.hidden) return;
        pn.innerHTML = `<label><input type="checkbox" data-k="fvis" ${d.fvis === false ? '' : 'checked'}> Riempimento</label>
          <label>Colore di riempimento <input type="color" data-k="col" value="${d.col}"></label>
          <label>Trasparenza del riempimento <input type="range" data-k="op" min="0" max="1" step="0.05" value="${d.op}"></label>
          <label><input type="checkbox" data-k="lvis" ${d.lvis === false ? '' : 'checked'}> Contorno / linea</label>
          <label>Colore del contorno <input type="color" data-k="lcol" value="${d.lcol || d.col}"></label>
          <label>Spessore <input type="range" data-k="lw" min="0.5" max="6" step="0.5" value="${d.lw || 2}"></label>`;
        pn.querySelectorAll('[data-k]').forEach(el => {
          el.oninput = () => { d[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
            if (el.dataset.k === 'col') row.querySelector('input[type=color]').value = d.col;
            if (el.dataset.k === 'op') row.querySelector('.op').value = d.op;
            ricrea(d); };
          el.onchange = () => salvaImp(d);
        });
      };
    });
  }
  function ricrea(d) { const vis = map.hasLayer(d.layer); map.removeLayer(d.layer); d.layer = layerImp(d); if (vis) d.layer.addTo(map); }

  let shpPronto = null;
  const caricaShpjs = () => shpPronto || (shpPronto = new Promise((ok, ko) => {
    if (window.shp) return ok();
    const s = document.createElement('script');
    s.src = 'https://unpkg.com/shpjs@4.0.4/dist/shp.min.js';
    s.onload = () => ok();
    s.onerror = () => { shpPronto = null; ko(new Error('non riesco a caricare la libreria per gli shapefile (serve la connessione)')); };
    document.head.appendChild(s);
  }));

  async function importa(files) {
    const stato = $('#impStato');
    const by = {}; [...files].forEach(f => { by[f.name.toLowerCase()] = f; });
    const msg = [];
    for (const f of files) {
      const n = f.name.toLowerCase();
      try {
        if (n.endsWith('.zip')) {
          stato.textContent = `Lettura di ${f.name}…`;
          await caricaShpjs();
          const r = await window.shp(await f.arrayBuffer());
          (Array.isArray(r) ? r : [r]).forEach(g => {
            const x = aggiungiImp(g.fileName ? base(g.fileName.split('/').pop()) : base(f.name), g);
            msg.push(`${x.d.nome}: ${x.d.gj.features.length} elementi${x.riproiettato ? ' (senza .prj: considerato in UTM 33N)' : ''}`);
          });
        } else if (n.endsWith('.geojson') || n.endsWith('.json')) {
          const x = aggiungiImp(base(f.name), JSON.parse(await f.text()));
          msg.push(`${x.d.nome}: ${x.d.gj.features.length} elementi${x.riproiettato ? ' (coordinate in metri: considerate UTM 33N)' : ''}`);
        } else if (n.endsWith('.shp')) {
          stato.textContent = `Lettura di ${f.name}…`;
          await caricaShpjs();
          const b = base(n), dbf = by[b + '.dbf'], prj = by[b + '.prj'], cpg = by[b + '.cpg'];
          const geoms = window.shp.parseShp(await f.arrayBuffer(), prj ? await prj.text() : undefined);
          const props = dbf ? window.shp.parseDbf(await dbf.arrayBuffer(), cpg ? await cpg.text() : undefined) : geoms.map(() => ({}));
          const x = aggiungiImp(base(f.name), window.shp.combine([geoms, props]));
          msg.push(`${x.d.nome}: ${x.d.gj.features.length} elementi` + (!dbf ? ' (manca il .dbf: nessun attributo)' : '') + (x.riproiettato ? ' (manca il .prj: considerato in UTM 33N)' : ''));
        }
      } catch (e) { msg.push(`${f.name}: errore – ${e.message}`); }
    }
    if (!msg.length) msg.push('Nessun file riconosciuto: servono .zip, .shp (con .dbf e .prj) o .geojson.');
    stato.innerHTML = msg.map(esc).join('<br>');
  }
  $('#impFile').onchange = e => { importa(e.target.files); e.target.value = ''; };
  const drop = $('#impDrop');
  ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => importa(e.dataTransfer.files));

  /* ============================================================
     2. QUERY SUGLI ATTRIBUTI
     ============================================================ */
  const FONTI_PROGETTO = [
    ['siti', 'Siti Natura 2000 (ZSC)'], ['zps', 'ZPS'], ['strati', 'Strati forestali'], ['habitat', 'Habitat Natura 2000 (RSDI)'],
    ['cartafor_def', 'Carta forestale definitiva'], ['usosuolo_def', 'Uso del suolo definitivo'],
    ['cartafor', 'Carta forestale regionale'], ['usosuolo', 'Uso del suolo CTR'], ['comuni', 'Comuni interessati'],
    ['aree13', 'Aree di saggio r = 13 m'], ['transetti', 'Transetti LIS']
  ];
  function righeAds() {
    return Object.values(INFO).map(i => {
      const p = i.p, a = i.a || {};
      const r = {
        ads_id: i.id, strato: p.strato, tipologia_forestale: p.tipologia_forestale, ruolo: p.ruolo, punto_ascolto: +p.punto_ascolto ? 'sì' : 'no',
        sito_n2000: p.sito_n2000, sito_nome: p.sito_nome, comune: p.comune, habitat_atteso: p.habitat_atteso,
        stato_rilievo: STATO_LBL[i.stato], schede_completate: i.fatte.length, schede_mancanti: i.a ? i.mancanti.join(' ') : '',
        data_rilievo: a.data ? String(a.data).slice(0, 10) : '', precisione_gps_m: a.precisione_m, n_foto: i.foto.length
      };
      SCHEDE.forEach(([k, c]) => { r[c] = i.sch[k] ? i.sch[k].valore_indicatore : ''; });
      const ll = a.lat != null && a.lat !== '' ? L.latLng(+a.lat, +a.lon) : null; // centro misurato col GPS
      return { props: r, ll, ads: i.id };
    });
  }
  function fonti() {
    return [{ id: 'ads', nome: 'Aree di saggio rilevate a terra', righe: righeAds }]
      .concat(FONTI_PROGETTO.filter(([k]) => L_[k]).map(([k, n]) => ({ id: k, nome: n, righe: () => L_[k].features.map(f => ({ props: f.properties || {}, f })) })))
      .concat(IMP.map(d => ({ id: d.id, nome: d.nome + ' (importato)', righe: () => d.gj.features.map(f => ({ props: f.properties || {}, f })) })));
  }
  let RIGHE = [], CAMPI = [];
  function aggiornaFonti() {
    const sel = $('#qLiv'), prima = sel.value;
    sel.innerHTML = fonti().map(f => `<option value="${esc(f.id)}">${esc(f.nome)}</option>`).join('');
    if ([...sel.options].some(o => o.value === prima)) sel.value = prima;
    if (sel.value !== prima) cambiaFonte();
  }
  function cambiaFonte() {
    const f = fonti().find(x => x.id === $('#qLiv').value);
    RIGHE = f ? f.righe() : [];
    const k = new Set(); RIGHE.slice(0, 500).forEach(r => Object.keys(r.props).forEach(x => k.add(x)));
    CAMPI = [...k];
    $('#qCond').innerHTML = '';
    aggiungiCond();
    $('#qRis').innerHTML = '';
    pulisciEvid();
  }
  const OPS = [['=', 'uguale a'], ['!=', 'diverso da'], ['~', 'contiene'], ['!~', 'non contiene'], ['>', 'maggiore di'], ['>=', 'maggiore o uguale'],
    ['<', 'minore di'], ['<=', 'minore o uguale'], ['vuoto', 'è vuoto'], ['pieno', 'non è vuoto']];
  let nCond = 0;
  function aggiungiCond() {
    const id = 'qdl' + (nCond++);
    const d = document.createElement('div'); d.className = 'qc';
    d.innerHTML = `<select class="qf">${CAMPI.map(c => `<option>${esc(c)}</option>`).join('')}</select>
      <select class="qo">${OPS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>
      <input class="qv" list="${id}" placeholder="valore"><datalist id="${id}"></datalist><button class="ib" title="Togli la condizione">×</button>`;
    const valori = () => {
      const c = d.querySelector('.qf').value;
      const u = [...new Set(RIGHE.map(r => r.props[c]).filter(v => v != null && v !== '').map(String))];
      const num = u.every(v => nv(v) != null);
      u.sort((a, b) => num ? nv(a) - nv(b) : a.localeCompare(b, 'it'));
      d.querySelector('datalist').innerHTML = u.slice(0, 300).map(v => `<option value="${esc(v)}">`).join('');
    };
    d.querySelector('.qf').onchange = valori;
    d.querySelector('.qo').onchange = e => { d.querySelector('.qv').hidden = /vuoto|pieno/.test(e.target.value); };
    d.querySelector('.ib').onclick = () => { d.remove(); };
    d.querySelector('.qv').onkeydown = e => { if (e.key === 'Enter') esegui(); };
    $('#qCond').appendChild(d);
    valori();
  }
  function vera(p, c) {
    const v = p[c.campo], s = String(v ?? '').trim().toLowerCase(), q = c.val.trim().toLowerCase();
    const a = nv(v), b = nv(c.val);
    switch (c.op) {
      case '=': return a != null && b != null ? a === b : s === q;
      case '!=': return a != null && b != null ? a !== b : s !== q;
      case '~': return s.includes(q);
      case '!~': return !s.includes(q);
      case '>': return a != null && b != null && a > b;
      case '>=': return a != null && b != null && a >= b;
      case '<': return a != null && b != null && a < b;
      case '<=': return a != null && b != null && a <= b;
      case 'vuoto': return s === '';
      case 'pieno': return s !== '';
    }
    return false;
  }
  map.createPane('query').style.zIndex = 610;
  let evid = null, RIS = [];
  function pulisciEvid() { if (evid) { map.removeLayer(evid); evid = null; } }
  const etichetta = r => {
    if (r.ads) return r.ads;
    const p = r.props;
    const k = ['ads_id', 'codice', 'denominazione', 'nome', 'name', 'NOME', 'comune', 'strato', 'habcode', 'categoria', 'clc_nome'].find(x => p[x] != null && p[x] !== '');
    return k ? String(p[k]) : (Object.values(p).find(v => v != null && v !== '') ?? '(senza attributi)');
  };
  function esegui() {
    const conds = [...document.querySelectorAll('#qCond .qc')].map(d => ({ campo: d.querySelector('.qf').value, op: d.querySelector('.qo').value, val: d.querySelector('.qv').value }));
    const or = $('#qLog').value === 'or', vista = $('#qVista').checked, b = map.getBounds();
    RIS = RIGHE.filter(r => {
      const ok = !conds.length || (or ? conds.some(c => vera(r.props, c)) : conds.every(c => vera(r.props, c)));
      if (!ok) return false;
      if (!vista) return true;
      if (r.ll) return b.contains(r.ll);
      const fb = boundsDi(r.f); return fb ? b.intersects(fb) : false;
    });
    pulisciEvid();
    evid = L.layerGroup().addTo(map);
    RIS.forEach(r => {
      if (r.ll) L.circleMarker(r.ll, { pane: 'query', radius: 13, color: '#ffea00', weight: 4, fill: false, interactive: false }).addTo(evid);
      else if (r.f) L.geoJSON(r.f, { pane: 'query', interactive: false, style: { color: '#ffea00', weight: 3.5, fillColor: '#ffea00', fillOpacity: 0.18 },
        pointToLayer: (f, ll) => L.circleMarker(ll, { pane: 'query', radius: 9, color: '#ffea00', weight: 4, fill: false }) }).addTo(evid);
    });
    // somma delle superfici, se il livello ha un campo di area in ettari
    const campoArea = CAMPI.find(c => /^(area_ha|sup_ha|superficie_ha|area_ha_rsdi)$/i.test(c));
    const area = campoArea ? RIS.reduce((s, r) => s + (nv(r.props[campoArea]) || 0), 0) : null;
    $('#qRis').innerHTML = `<div class="qsum"><b>${RIS.length}</b> risultati su ${RIGHE.length}${area != null ? ` · ${fmt(area, 2)} ha (${esc(campoArea)})` : ''}</div>
      <div class="btns"><button class="btn sec" id="qZoom">Zoom sui risultati</button><button class="btn sec" id="qCopia">Copia CSV</button>${PUB ? '' : '<button class="btn sec" id="qScarica">Scarica CSV</button>'}</div>
      <ul class="list ql">${RIS.slice(0, 300).map((r, k) => `<li data-k="${k}"><span class="c">${esc(etichetta(r))}</span></li>`).join('')}</ul>
      ${RIS.length > 300 ? '<div class="note">Elenco limitato ai primi 300; il CSV li contiene tutti.</div>' : ''}`;
    $('#qZoom').onclick = zoomRis;
    $('#qCopia').onclick = e => navigator.clipboard.writeText(csvRis()).then(() => { e.target.textContent = 'Copiato'; setTimeout(() => { e.target.textContent = 'Copia CSV'; }, 2000); }, () => { e.target.textContent = 'Copia non riuscita'; });
    if (!PUB) $('#qScarica').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['﻿' + csvRis()], { type: 'text/csv' }));
      a.download = 'query_' + ($('#qLiv').selectedOptions[0]?.textContent || 'risultati').replace(/[^\w-]+/g, '_') + '.csv'; a.click();
    };
    $('#qRis .ql').onclick = e => {
      const li = e.target.closest('li'); if (!li) return;
      const r = RIS[+li.dataset.k];
      if (r.ads) return apriScheda(r.ads, true);
      const fb = boundsDi(r.f); if (!fb) return;
      map.fitBounds(fb, { padding: [40, 40], maxZoom: 17 });
      L.popup({ maxHeight: 320 }).setLatLng(fb.getCenter()).setContent(popupProps(etichetta(r), r.props)).openOn(map);
    };
    if (RIS.length) zoomRis();
  }
  function zoomRis() {
    const b = L.latLngBounds([]);
    RIS.forEach(r => { if (r.ll) b.extend(r.ll); else { const fb = boundsDi(r.f); if (fb) b.extend(fb); } });
    if (b.isValid()) map.fitBounds(b, { padding: [40, 40], maxZoom: 16 });
  }
  function csvRis() {
    const cols = [...new Set(RIS.flatMap(r => Object.keys(r.props)))];
    return [cols, ...RIS.map(r => cols.map(c => r.props[c]))].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  }
  $('#qLiv').onchange = cambiaFonte;
  $('#qAdd').onclick = aggiungiCond;
  $('#qEsegui').onclick = esegui;
  $('#qPulisci').onclick = () => { pulisciEvid(); RIS = []; $('#qRis').innerHTML = ''; $('#qCond').innerHTML = ''; aggiungiCond(); };

  /* ============================================================
     3. LAYOUT DI STAMPA IN SCALA
     ============================================================ */
  const FORMATI = { A4: [297, 210], A3: [420, 297], A2: [594, 420] };
  $('#pAdsL').innerHTML = Object.keys(INFO).sort().map(k => `<option value="${esc(k)}">`).join('');
  $('#pSca').onchange = e => { $('#pScaXw').hidden = e.target.value !== 'x'; };
  // campi categoriali dei livelli con legenda, per mostrare in stampa solo le classi presenti nel riquadro
  const CAMPO_LEG = { strati: 'strato', habitat: 'habcode', cartafor: 'categoria', usosuolo: 'clc_nome', cartafor_def: 'tipologia', usosuolo_def: 'uso_cod', viabilita: 'classe' };
  let P = null;

  function zoomPerScala(scala, lat) {
    const res = scala * 0.0254 / 96; // metri per pixel CSS alla scala richiesta (stampa al 100%)
    return Math.log2(40075016.686 * Math.cos(lat * Math.PI / 180) / (256 * res));
  }
  function apriLayout() {
    const fmtNome = $('#pFmt').value, ori = $('#pOri').value;
    let [W, H] = FORMATI[fmtNome]; if (ori === 'v') [W, H] = [H, W];
    const scala = $('#pSca').value === 'x' ? Math.max(100, Math.round(+$('#pScaX').value || 0)) : +$('#pSca').value;
    if (!scala) return;
    let centro = map.getCenter();
    const ads = $('#pAds').value.trim().toUpperCase();
    if (ads) {
      const i = INFO[ads];
      if (!i || !i.a) { $('#pAds').setCustomValidity('Area di saggio non trovata'); $('#pAds').reportValidity(); return; }
      centro = L.latLng(+i.a.lat, +i.a.lon);
    }
    $('#pAds').setCustomValidity('');
    const leg = $('#pLeg').checked, coo = $('#pCoo').checked;
    const legLato = leg && ori === 'o';
    const wrap = document.createElement('div'); wrap.id = 'printWrap';
    wrap.innerHTML = `<div class="pp-tool">
        <b>Layout di stampa · ${fmtNome} ${ori === 'o' ? 'orizzontale' : 'verticale'} · scala 1:${scala.toLocaleString('it-IT')}</b>
        <span class="note" id="ppStato"></span>
        <button class="btn" id="ppStampa">Stampa / salva PDF</button><button class="btn sec" id="ppChiudi">Chiudi</button>
        <div class="note pp-avv">Nella finestra di stampa scegli il formato ${fmtNome}, scala <b>100%</b> (dimensioni effettive) e margini <b>nessuno</b>: solo così la scala è esatta.</div>
      </div>
      <div class="pp-scroll"><div class="pp-scaler"><div id="printPage" style="width:${W}mm;height:${H}mm">
        <header class="pp-h"><div class="pp-t"><h1>${esc($('#pTit').value)}</h1><p>${esc($('#pSub').value)}</p></div>
          <div class="pp-sc"><b>Scala 1:${scala.toLocaleString('it-IT')}</b><small>formato ${fmtNome}</small></div></header>
        <div class="pp-body ${legLato ? 'lato' : 'sotto'}">
          <div class="pp-map" id="ppMap">
            <svg class="pp-n" viewBox="0 0 40 56" aria-label="Nord"><path d="M20 4 L32 40 L20 33 L8 40 Z" fill="#fff" stroke="#111" stroke-width="1.5"/><path d="M20 4 L20 33 L8 40 Z" fill="#111"/><text x="20" y="54" text-anchor="middle" font-size="13" font-weight="700" fill="#111" stroke="#fff" stroke-width="3" paint-order="stroke">N</text></svg>
            <div class="pp-bar" id="ppBar"></div>
            ${coo ? '<div class="pp-c tl" id="ppTL"></div><div class="pp-c br" id="ppBR"></div>' : ''}
          </div>
          ${leg ? '<aside class="pp-leg" id="ppLeg"></aside>' : ''}
        </div>
        <footer class="pp-f" id="ppF"></footer>
      </div></div></div>`;
    document.body.appendChild(wrap);
    document.body.classList.add('pp-on');
    const stile = document.createElement('style'); stile.id = 'ppPage';
    stile.textContent = `@page { size: ${W}mm ${H}mm; margin: 0; }`;
    document.head.appendChild(stile);

    // sposta la mappa dentro il riquadro di stampa
    const mapEl = $('#map');
    P = { home: mapEl.parentNode, next: mapEl.nextSibling, scala, z: zoomPerScala(scala, centro.lat), W, H, fmtNome };
    $('#ppMap').prepend(mapEl);
    map.options.zoomSnap = 0;
    ['scrollWheelZoom', 'doubleClickZoom', 'boxZoom', 'keyboard', 'touchZoom'].forEach(h => map[h] && map[h].disable());
    map.invalidateSize({ pan: false });
    map.setView(centro, P.z, { animate: false });
    if ($('#pEti').checked) N.etichette(true);
    adattaSchermo();
    aggiornaLayout();
    map.on('moveend', aggiornaLayout);
    window.addEventListener('resize', adattaSchermo);
    $('#ppChiudi').onclick = chiudiLayout;
    $('#ppStampa').onclick = stampa;
  }
  function adattaSchermo() {
    const sc = $('#printWrap .pp-scroll'), pg = $('#printPage'), s = $('#printWrap .pp-scaler');
    if (!sc || !pg) return;
    const k = Math.min(1, (sc.clientWidth - 40) / pg.offsetWidth, (sc.clientHeight - 40) / pg.offsetHeight);
    s.style.transform = `scale(${k})`;
    s.style.width = pg.offsetWidth * k + 'px'; s.style.height = pg.offsetHeight * k + 'px';
  }
  function scalaGrafica() {
    const fw = $('#ppMap').offsetWidth / MM; // larghezza del riquadro in mm
    const mPerMm = P.scala / 1000;
    const max = fw * 0.3 * mPerMm; // la barra occupa al massimo il 30% della larghezza
    const passi = [1, 2, 5]; let L1 = 1;
    for (let e = 0; e < 7; e++) for (const p of passi) { const v = p * 10 ** e; if (v <= max) L1 = v; }
    const lmm = L1 / mPerMm, km = L1 >= 1000, u = v => km ? (v / 1000).toLocaleString('it-IT') : v.toLocaleString('it-IT');
    $('#ppBar').innerHTML = `<div class="sb" style="width:${lmm}mm">${[0, 1, 2, 3].map(k => `<i class="${k % 2 ? 'w' : ''}"></i>`).join('')}</div>
      <div class="sl" style="width:${lmm}mm"><span>0</span><span>${u(L1 / 2)}</span><span>${u(L1)} ${km ? 'km' : 'm'}</span></div>`;
  }
  function legenda() {
    const box = $('#ppLeg'); if (!box) return;
    const b = map.getBounds();
    const voci = [];
    // livelli del progetto accesi (dal più in alto)
    [...LIV].reverse().forEach(d => {
      const o = ON[d.id]; if (!o || !o.attivo || (d.minZoom && map.getZoom() < d.minZoom)) return;
      if (d.id === 'punti') {
        voci.push(`<div class="lg-t">Aree di saggio</div>` + Object.entries(STATO_COL).map(([k, c]) => `<div class="lg-i"><i class="pt" style="background:${c}"></i>${STATO_LBL[k]}</div>`).join('')
          + '<div class="lg-i"><i class="pt" style="border-style:dashed"></i>Riserva / opzionale</div>');
        return;
      }
      if (d.leg) {
        const campo = CAMPO_LEG[d.id], fc = L_[d.id];
        const presenti = campo && fc ? new Set(fc.features.filter(f => { const fb = boundsDi(f); return fb && b.intersects(fb); }).map(f => f.properties[campo])) : null;
        const cl = Object.entries(d.leg).filter(([k]) => !presenti || presenti.has(k));
        if (!cl.length) return;
        voci.push(`<div class="lg-t">${esc(d.nome)}</div>` + cl.map(([k, c]) => `<div class="lg-i"><i style="background:${c}"></i>${esc(d.legLbl ? d.legLbl(k) : k + (d.id === 'strati' ? ' ' + (STRATI[k] ? (L_.strati.features.find(f => f.properties.strato === k)?.properties.tipologia_forestale || '') : '') : ''))}</div>`).join(''));
        return;
      }
      const lin = d.id === 'zps' || d.id === 'comuni' || d.id === 'transetti';
      voci.push(`<div class="lg-i"><i style="${lin ? `border-top:2px ${d.id === 'transetti' ? 'solid' : 'dashed'} ${d.col};height:0;margin-top:5px` : `background:${d.col}33;border:1.5px solid ${d.col}`}"></i>${esc(d.nome)}</div>`);
    });
    IMP.filter(d => d.attivo && d.layer.getBounds().isValid() && b.intersects(d.layer.getBounds())).forEach(d => voci.push(`<div class="lg-i"><i style="background:${d.col}55;border:1.5px solid ${d.col}"></i>${esc(d.nome)}</div>`));
    if (evid && RIS.length) voci.push('<div class="lg-i"><i style="border:2.5px solid #ffea00;background:none"></i>Risultato della query</div>');
    box.innerHTML = '<div class="lg-h">Legenda</div>' + voci.join('');
  }
  function aggiornaLayout() {
    if (!P) return;
    scalaGrafica();
    legenda();
    if ($('#ppTL')) {
      const s = map.getSize();
      $('#ppTL').textContent = fmtUtm(map.containerPointToLatLng([0, 0]));
      $('#ppBR').textContent = fmtUtm(map.containerPointToLatLng([s.x, s.y]));
    }
    const oggi = new Date().toLocaleDateString('it-IT');
    $('#ppF').innerHTML = `<span>Mappa di base: ${esc(N.baseNome())}${N.base().getAttribution && N.base().getAttribution() ? ' – ' + N.base().getAttribution() : ''}</span>
      <span>Dati: piano di campionamento NRL, RSDI Basilicata, app NRL Rilievi (${esc(String(N.R.ultimo_aggiornamento || '').slice(0, 10))})${IMP.some(d => d.attivo) ? ', livelli importati' : ''}</span>
      <span>Coordinate: WGS 84 / UTM 33N (EPSG:32633) · scala valida stampando al 100% su ${P.fmtNome} · ${oggi}</span>`;
  }
  function tessereCaricate() {
    return new Promise(ok => {
      const pend = () => [...document.querySelectorAll('#ppMap .leaflet-tile')].some(t => !t.classList.contains('leaflet-tile-loaded'));
      let n = 0;
      const t = setInterval(() => { if (!pend() || ++n > 60) { clearInterval(t); ok(); } }, 250);
    });
  }
  async function stampa() {
    $('#ppStato').textContent = 'Caricamento della mappa…';
    await tessereCaricate();
    $('#ppStato').textContent = '';
    try { window.print(); } catch (e) { $('#ppStato').textContent = 'La stampa non è disponibile in questa pagina.'; }
  }
  function chiudiLayout() {
    if (!P) return;
    map.off('moveend', aggiornaLayout);
    window.removeEventListener('resize', adattaSchermo);
    const mapEl = $('#map');
    P.home.insertBefore(mapEl, P.next);
    $('#printWrap').remove(); $('#ppPage')?.remove();
    document.body.classList.remove('pp-on');
    map.options.zoomSnap = 1;
    ['scrollWheelZoom', 'doubleClickZoom', 'boxZoom', 'keyboard', 'touchZoom'].forEach(h => map[h] && map[h].enable());
    map.invalidateSize({ pan: false });
    map.setZoom(Math.round(map.getZoom()), { animate: false });
    N.etichette();
    P = null;
  }
  $('#pApri').onclick = apriLayout;
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && P) chiudiLayout(); });

  // per modifica.js (modifica dei vettori, download)
  N.strumenti = { IMP, ll2utm, utm2ll, aggiornaFonti, cambiaFonte, ricreaImp: ricrea, salvaImp, disegnaImp, normalizza, riproiettaSeServe };

  /* ---------- avvio ---------- */
  disegnaImp();
  aggiornaFonti();
  cambiaFonte();
  caricaSalvati();
})();
