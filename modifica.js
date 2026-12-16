/* WebGIS NRL – modifica dei vettori e download
   1. MODIFICA: tutti i livelli del progetto (carta forestale e uso del suolo definitivi, strati, habitat, siti, AdS, …)
      e i livelli importati si possono modificare direttamente nel browser (vertici, spostamento, ritaglio, nuovi elementi,
      cancellazione, attributi). Le modifiche restano
      salvate nel browser di chi le fa (IndexedDB) finché non si ripristina l'originale; i file del progetto non cambiano.
   2. DOWNLOAD: shapefile originali dei dati definitivi e qualunque livello (anche modificato o importato)
      come shapefile UTM 33N (.zip), GeoJSON WGS84 o CSV degli attributi.
   Usa window.NRL (app.js) e window.NRL.strumenti (strumenti.js). Editor: Leaflet-Geoman (caricato solo quando serve). */
(function () {
  'use strict';
  const N = window.NRL;
  if (!N || !N.strumenti) return;
  const { map, L_, LIV, ON, esc, fmt, PUB } = N;
  const S = N.strumenti;
  const $ = (s, el = document) => el.querySelector(s);

  const DEF = {
    cartafor_def: { nome: 'Carta forestale definitiva', file: 'carta_forestale_definitiva', zip: 'dati/scarica/carta_forestale_definitiva_shp.zip' },
    usosuolo_def: { nome: 'Uso del suolo definitivo', file: 'uso_suolo_definitivo', zip: 'dati/scarica/uso_suolo_definitivo_shp.zip' }
  };
  Object.keys(DEF).forEach(k => { if (!L_[k]) delete DEF[k]; });
  // campi con valori da scegliere da un elenco (valori presenti nel livello)
  const CAMPI_ELENCO = { struttura: 1, tipologia: 1, sito: 1, uso_cod: 1, uso_suolo: 1, governo: 1, fisionom: 1, strato: 1, ruolo: 1, habcode: 1, categoria: 1, clc_nome: 1, clc_def: 1, tipologia_forestale: 1, comune: 1, sito_n2000: 1 };
  const ORIG = {}; // copia dei dati originali (testo JSON), presa prima di sostituirli con una versione modificata
  const salvaOrig = id => { if (!(id in ORIG) && L_[id]) ORIG[id] = JSON.stringify(L_[id]); };
  Object.keys(DEF).forEach(salvaOrig);
  // livelli del progetto modificabili e scaricabili: tutti quelli con dati vettoriali
  const PROG = () => LIV.filter(d => L_[d.id] && Array.isArray(L_[d.id].features));
  const nomeDi = id => (LIV.find(d => d.id === id) || {}).nome || id;
  const clona = o => JSON.parse(JSON.stringify(o));
  // conferma con un secondo clic sullo stesso pulsante (confirm() è bloccato nella versione pubblicata)
  function conferma(btn, testo, fn) {
    if (btn.dataset.conf) { clearTimeout(+btn.dataset.conf); delete btn.dataset.conf; btn.textContent = btn.dataset.orig; fn(); return; }
    btn.dataset.orig = btn.textContent; btn.textContent = testo;
    btn.dataset.conf = setTimeout(() => { delete btn.dataset.conf; btn.textContent = btn.dataset.orig; }, 4000);
  }

  /* ---------- salvataggio delle versioni modificate nel browser ---------- */
  const DB = 'nrl-webgis-modifiche', ST = 'versioni';
  const apriDb = () => new Promise((ok, ko) => {
    if (!window.indexedDB) return ko(new Error('IndexedDB non disponibile'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST, { keyPath: 'id' });
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  });
  const STATO = {}; // id -> { data, n }
  async function salvaDef(id, fc, n) {
    STATO[id] = { data: new Date().toISOString(), n };
    try { const db = await apriDb(); db.transaction(ST, 'readwrite').objectStore(ST).put({ id, gj: fc, ...STATO[id] }); } catch (e) { /* resta solo in questa sessione */ }
  }
  async function togliDef(id) { delete STATO[id]; try { const db = await apriDb(); db.transaction(ST, 'readwrite').objectStore(ST).delete(id); } catch (e) { /* niente */ } }
  async function caricaVersioni() {
    try {
      const db = await apriDb();
      const r = db.transaction(ST).objectStore(ST).getAll();
      r.onsuccess = () => {
        r.result.forEach(x => {
          if (!PROG().some(d => d.id === x.id)) return; salvaOrig(x.id);
          if (x.id === 'punti') { // AdS rilevate dopo la modifica salvata: si aggiungono alla versione modificata
            const ci = new Set(x.gj.features.map(f => f.properties && f.properties.ads_id)), giorno = String(x.data || '').slice(0, 10);
            L_.punti.features.forEach(f => { if (!ci.has(f.properties.ads_id) && f.properties.data_rilievo >= giorno) x.gj.features.push(f); });
          }
          L_[x.id] = x.gj; STATO[x.id] = { data: x.data, n: x.n }; N.ricostruisci(x.id); });
        S.cambiaFonte(); pannello();
      };
    } catch (e) { /* niente */ }
  }

  /* ---------- geometria: area in ettari (UTM 33N) ---------- */
  function areaAnello(r) { let a = 0; const p = r.map(c => S.ll2utm(c[1], c[0])); for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return Math.abs(a / 2); }
  const areaPol = pol => pol.reduce((s, r, i) => s + (i ? -1 : 1) * areaAnello(r), 0);
  function areaHa(g) {
    if (!g) return 0;
    if (g.type === 'Polygon') return areaPol(g.coordinates) / 1e4;
    if (g.type === 'MultiPolygon') return g.coordinates.reduce((s, p) => s + areaPol(p), 0) / 1e4;
    return 0;
  }

  /* ---------- livelli modificabili ---------- */
  function modificabili() {
    return PROG().slice().reverse().map(d => ({ id: d.id, nome: d.nome, tipo: 'def' }))
      .concat(S.IMP.map(d => ({ id: d.id, nome: d.nome + ' (importato)', tipo: 'imp', d })));
  }
  function datiDi(v) { return v.tipo === 'def' ? L_[v.id] : v.d.gj; }
  function campiDi(fc) {
    const k = new Set(fc.campi || []);
    fc.features.slice(0, 2000).forEach(f => Object.keys(f.properties || {}).forEach(x => k.add(x)));
    return [...k];
  }

  /* ---------- editor ---------- */
  let gmPronto = null;
  const caricaGeoman = () => gmPronto || (gmPronto = new Promise((ok, ko) => {
    if (L.PM) return ok();
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/@geoman-io/leaflet-geoman-free@2.17.0/dist/leaflet-geoman.css';
    document.head.appendChild(css);
    const s = document.createElement('script'); s.src = 'https://unpkg.com/@geoman-io/leaflet-geoman-free@2.17.0/dist/leaflet-geoman.min.js';
    s.onload = () => ok(); s.onerror = () => { gmPronto = null; ko(new Error('non riesco a caricare l\'editor (serve la connessione a internet)')); };
    document.head.appendChild(s);
  }));

  let E = null; // sessione di modifica: { v, fc, layer, sel, storia: [], n }
  const STILE_SEL = { color: '#ffea00', weight: 3, dashArray: null };
  // stile degli elementi in modifica: quello del livello (con i colori personalizzati), sempre con il contorno visibile
  function stile(f) {
    const st = (E.v.tipo === 'def' && N.stileDi(E.v.id, f)) || { color: E.v.tipo === 'def' ? '#2e8b57' : E.v.d.col, fillColor: E.v.tipo === 'def' ? '#2e8b57' : E.v.d.col };
    return { ...st, stroke: true, weight: Math.max(1, +st.weight || 1), fillOpacity: st.fill === false ? 0.05 : 0.45, fill: true, dashArray: null, pane: 'overlayPane' };
  }
  // tipo di geometria del livello in modifica: decide cosa disegna "Nuovo elemento" e se si può ritagliare
  function geomLiv() { const f = E.fc.features.find(x => x.geometry); const t = f ? f.geometry.type : 'Polygon'; return /Point/.test(t) ? 'punti' : /Line/.test(t) ? 'linee' : 'poligoni'; }
  function evidenzia() { E.layer.eachLayer(l => { if (l.setStyle) l.setStyle(l === E.sel ? { ...stile(l.feature), ...STILE_SEL } : stile(l.feature)); }); if (E.sel && E.sel.bringToFront) E.sel.bringToFront(); }

  function nuovoLayerFeature(f) {
    const tmp = L.geoJSON(f, { pmIgnore: false, style: () => stile(f), pointToLayer: (ft, ll) => L.circleMarker(ll, { pmIgnore: false, radius: 7, color: '#fff', weight: 1.5, fillColor: '#2e8b57', fillOpacity: 0.95 }) });
    const l = tmp.getLayers()[0]; l.feature = f; return l;
  }
  function agganciaLayer(l) {
    l.on('click', e => { L.DomEvent.stop(e); seleziona(l); });
    l.on('pm:edit pm:dragend pm:rotateend', () => aggiornaGeom(l));
  }
  function aggiornaGeom(l) {
    const f = l.feature; if (!f || !E || !E.layer.hasLayer(l)) return;
    ricorda('geometria', f);
    f.geometry = l.toGeoJSON(9).geometry;
    misure(f);
    cambiato(); if (l === E.sel) formAttributi();
  }

  // ricalcola i campi di misura presenti: area in ettari, lunghezza in metri
  function lungM(g) {
    const linee = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    return linee.reduce((s, l) => { const p = l.map(c => S.ll2utm(c[1], c[0])); for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return s; }, 0);
  }
  function misure(f) {
    const p = f.properties || {}, g = f.geometry; if (!g) return;
    const a = areaHa(g);
    if (/Polygon/.test(g.type)) { if ('area_ha' in p) p.area_ha = +a.toFixed(4); if ('sup_m2' in p) p.sup_m2 = +(a * 1e4).toFixed(1); }
    if (/LineString/.test(g.type) && 'lunghezza_m' in p) p.lunghezza_m = +lungM(g).toFixed(2);
  }

  async function inizia(id) {
    const v = modificabili().find(x => x.id === id); if (!v) return;
    const st = $('#edStato');
    try { st.textContent = 'Caricamento dell\'editor…'; await caricaGeoman(); } catch (e) { st.textContent = 'Errore: ' + e.message; return; }
    st.textContent = '';
    L.PM.setOptIn(true); // solo il livello in modifica è modificabile
    if (!map.pm) map.pm = new L.PM.Map(map); // la mappa esisteva prima che l'editor fosse caricato
    const fc = clona(datiDi(v));
    if (!fc.campi) fc.campi = campiDi(fc);
    E = { v, fc, sel: null, storia: [], n: STATO[v.id]?.n || 0, salvaT: null };
    // nascondi il livello originale finché dura la modifica
    if (v.tipo === 'def') { E.eraAttivo = ON[v.id].attivo; ON[v.id].attivo = false; N.visibilitaZoom(); }
    else { E.eraAttivo = map.hasLayer(v.d.layer); map.removeLayer(v.d.layer); }
    E.layer = L.featureGroup().addTo(map);
    fc.features.forEach(f => { const l = nuovoLayerFeature(f); agganciaLayer(l); E.layer.addLayer(l); });
    evidenzia();
    map.pm.setGlobalOptions({ layerGroup: E.layer, allowSelfIntersection: false, snappable: true, snapDistance: 12, pmIgnore: false });
    map.on('pm:create', creato);
    map.on('pm:cut', tagliato);
    const b = E.layer.getBounds(); if (b.isValid() && !map.getBounds().intersects(b)) map.fitBounds(b);
    pannello();
  }
  function creato(e) {
    if (!E) return;
    const l = e.layer;
    const props = Object.fromEntries(E.fc.campi.map(k => [k, null]));
    const f = { type: 'Feature', properties: props, geometry: l.toGeoJSON(9).geometry };
    misure(f);
    if ('id' in props) props.id = 'NUOVO_' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '_' + (E.fc.features.length + 1);
    E.fc.features.push(f);
    E.layer.removeLayer(l); map.removeLayer(l);
    const nl = nuovoLayerFeature(f); agganciaLayer(nl); E.layer.addLayer(nl);
    ricorda('nuovo', f);
    cambiato(); seleziona(nl);
  }
  function tagliato(e) {
    if (!E) return;
    const vecchio = e.originalLayer, nuovo = e.layer, f = vecchio && vecchio.feature;
    if (!f) return;
    ricorda('geometria', f);
    const g = nuovo.toGeoJSON(9).geometry;
    if (nuovo.getLayers) { // dopo il ritaglio Geoman può restituire un gruppo
      const parti = nuovo.toGeoJSON(9).features || [];
      f.geometry = parti.length === 1 ? parti[0].geometry : { type: 'MultiPolygon', coordinates: parti.flatMap(p => p.geometry.type === 'Polygon' ? [p.geometry.coordinates] : p.geometry.coordinates) };
    } else f.geometry = g;
    misure(f);
    E.layer.removeLayer(nuovo); map.removeLayer(nuovo);
    E.layer.removeLayer(vecchio); map.removeLayer(vecchio); vecchio.feature = null; // Geoman poi segnala pm:edit sul vecchio: va ignorato
    const nl = nuovoLayerFeature(f); agganciaLayer(nl); E.layer.addLayer(nl);
    map.pm.disableGlobalCutMode();
    cambiato(); seleziona(nl);
  }
  function ricorda(tipo, f) { E.storia.push({ tipo, f, prima: tipo === 'nuovo' ? null : clona({ g: f.geometry, p: f.properties }) }); if (E.storia.length > 50) E.storia.shift(); }
  function layerDi(f) { return E.layer.getLayers().find(l => l.feature === f); }
  function annulla() {
    const s = E && E.storia.pop(); if (!s) return;
    fermaStrumenti();
    let l = layerDi(s.f);
    if (s.tipo === 'nuovo') { E.fc.features.splice(E.fc.features.indexOf(s.f), 1); if (l) E.layer.removeLayer(l); E.sel = null; }
    else if (s.tipo === 'elimina') { E.fc.features.splice(Math.min(s.pos, E.fc.features.length), 0, s.f); l = nuovoLayerFeature(s.f); agganciaLayer(l); E.layer.addLayer(l); E.sel = l; }
    else { s.f.geometry = s.prima.g; s.f.properties = s.prima.p; if (l) E.layer.removeLayer(l); l = nuovoLayerFeature(s.f); agganciaLayer(l); E.layer.addLayer(l); E.sel = l; }
    E.n = Math.max(0, E.n - 1);
    salvaPresto(); evidenzia(); formAttributi(); pannello(false);
  }
  function cambiato() { E.n++; salvaPresto(); pannello(false); }
  function salvaPresto() {
    clearTimeout(E.salvaT);
    const v = E.v, fc = E.fc, n = E.n;
    E.salvaT = setTimeout(() => { if (v.tipo === 'def') salvaDef(v.id, fc, n); else { v.d.gj = fc; S.salvaImp(v.d); } const s = $('#edSalvato'); if (s) s.textContent = 'Salvato nel browser alle ' + new Date().toLocaleTimeString('it-IT'); }, 600);
  }
  function fermaStrumenti() {
    if (!E) return;
    E.layer.eachLayer(l => { if (l.pm && l.pm.enabled && l.pm.enabled()) l.pm.disable(); if (l.pm && l.pm.disableLayerDrag) l.pm.disableLayerDrag(); });
    map.pm.disableDraw(); map.pm.disableGlobalCutMode && map.pm.disableGlobalCutMode();
    document.querySelectorAll('#edTools .btn').forEach(b => b.classList.remove('att'));
  }
  function seleziona(l) {
    if (E.sel && E.sel !== l) fermaStrumenti();
    E.sel = l; evidenzia(); formAttributi();
    const m = $('#edMsg'); if (m) m.textContent = '';
  }
  function strumento(a) {
    if (!E) return;
    const l = E.sel;
    const btn = document.querySelector(`#edTools [data-a=${a}]`);
    const giaAttivo = btn && btn.classList.contains('att');
    fermaStrumenti();
    if (giaAttivo) return;
    if (a === 'nuovo') { map.pm.enableDraw({ punti: 'CircleMarker', linee: 'Line', poligoni: 'Polygon' }[geomLiv()], { snappable: true }); btn.classList.add('att'); return; }
    if (a === 'ritaglia' && geomLiv() !== 'poligoni') { $('#edMsg').textContent = 'Il ritaglio vale solo per i poligoni.'; return; }
    if (!l) { $('#edMsg').textContent = 'Prima clicca un elemento sulla mappa per selezionarlo.'; return; }
    $('#edMsg').textContent = '';
    if (a === 'vertici') { l.pm.enable({ allowSelfIntersection: false, snappable: true }); btn.classList.add('att'); }
    if (a === 'sposta') { l.pm.enableLayerDrag(); btn.classList.add('att'); }
    if (a === 'ritaglia') { map.pm.enableGlobalCutMode({ layersToCut: [l], allowSelfIntersection: false }); btn.classList.add('att'); }
    if (a === 'elimina') {
      if (!btn.dataset.conf) { conferma(btn, 'Clic di nuovo per eliminare', () => strumento('elimina')); return; }
      clearTimeout(+btn.dataset.conf); delete btn.dataset.conf; btn.textContent = btn.dataset.orig;
      const f = l.feature, pos = E.fc.features.indexOf(f);
      E.storia.push({ tipo: 'elimina', f, pos });
      E.fc.features.splice(pos, 1); E.layer.removeLayer(l); E.sel = null;
      cambiato(); formAttributi();
    }
  }
  function valoriDi(k) { return [...new Set(E.fc.features.map(f => f.properties?.[k]).filter(v => v != null && v !== ''))].sort().slice(0, 300); }
  function formAttributi() {
    const box = $('#edAttr'); if (!box) return;
    if (!E || !E.sel) { box.innerHTML = '<p class="note">Clicca un elemento sulla mappa per vederne e modificarne gli attributi.</p>'; return; }
    const p = E.sel.feature.properties || (E.sel.feature.properties = {});
    const campi = E.fc.campi.length ? E.fc.campi : Object.keys(p);
    box.innerHTML = '<table class="edt">' + campi.map((k, i) => {
      const v = p[k], num = typeof v === 'number' || (v == null && E.fc.features.some(f => typeof f.properties?.[k] === 'number'));
      const lista = CAMPI_ELENCO[k] ? `list="edl${i}"` : '';
      return `<tr><td title="${esc(k)}">${esc(k)}</td><td><input data-k="${esc(k)}" data-num="${num ? 1 : ''}" ${lista} value="${esc(v ?? '')}"${k === 'area_ha' ? ' readonly title="Calcolata dalla geometria"' : ''}>` +
        (lista ? `<datalist id="edl${i}">${valoriDi(k).map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : '') + '</td></tr>';
    }).join('') + '</table><div class="btns"><button class="btn" id="edApplica">Applica gli attributi</button></div>';
    // uso del suolo: scegliendo il codice si compila la descrizione
    const cod = box.querySelector('[data-k=uso_cod]'), des = box.querySelector('[data-k=uso_suolo]');
    if (cod && des) cod.onchange = () => { const f = E.fc.features.find(x => x.properties?.uso_cod === cod.value); if (f) des.value = f.properties.uso_suolo; const lv = box.querySelector('[data-k=liv_clc]'); if (lv) lv.value = cod.value.split('.').length; };
    $('#edApplica').onclick = () => {
      const f = E.sel.feature; ricorda('attributi', f);
      box.querySelectorAll('input[data-k]').forEach(inp => {
        const k = inp.dataset.k, s = inp.value.trim();
        f.properties[k] = s === '' ? null : inp.dataset.num && !isNaN(+s.replace(',', '.')) ? +s.replace(',', '.') : s;
      });
      cambiato(); evidenzia();
      $('#edMsg').textContent = 'Attributi aggiornati.';
    };
  }
  function termina() {
    if (!E) return;
    fermaStrumenti();
    clearTimeout(E.salvaT);
    map.off('pm:create', creato); map.off('pm:cut', tagliato);
    map.removeLayer(E.layer);
    const v = E.v;
    if (v.tipo === 'def') {
      if (E.n) { salvaOrig(v.id); L_[v.id] = E.fc; salvaDef(v.id, E.fc, E.n); }
      N.ricostruisci(v.id); ON[v.id].attivo = E.eraAttivo; N.visibilitaZoom(); N.spuntaLivello && N.spuntaLivello(v.id, E.eraAttivo);
    } else {
      v.d.gj = E.fc; S.ricreaImp(v.d); if (!map.hasLayer(v.d.layer)) v.d.layer.addTo(map); v.d.attivo = true; S.salvaImp(v.d); S.disegnaImp();
    }
    E = null;
    S.cambiaFonte();
    pannello();
  }
  async function ripristina(id) {
    await togliDef(id);
    if (ORIG[id]) L_[id] = JSON.parse(ORIG[id]);
    N.ricostruisci(id); S.cambiaFonte(); pannello();
  }

  /* ---------- pannello "Modifica" ---------- */
  function pannello(tutto = true) {
    const box = $('#tab-modifica'); if (!box) return;
    if (!E) {
      const vv = modificabili();
      box.innerHTML = `<p class="note">Scegli un livello e premi <b>Inizia a modificare</b>. Le modifiche restano salvate in questo browser (non cambiano i file del progetto né il sito);
        per conservarle o passarle ad altri scaricale come shapefile dalla scheda <b>Download</b>.</p>
        <label class="fl">Livello da modificare<select id="edLiv">${vv.map(v => `<option value="${esc(v.id)}">${esc(v.nome)}</option>`).join('')}</select></label>
        <div class="btns"><button class="btn" id="edInizia" ${vv.length ? '' : 'disabled'}>Inizia a modificare</button></div>
        <div class="note" id="edStato"></div>
        <h3>Livelli modificati in questo browser</h3>
        ${Object.keys(STATO).length ? Object.keys(STATO).map(id => `<div class="lyr"><span style="flex:1">${esc(nomeDi(id))}<br><small class="note">${STATO[id].n} modifiche · ${new Date(STATO[id].data).toLocaleString('it-IT')}</small></span>
          <button class="btn sec" data-rip="${esc(id)}">Ripristina l'originale</button></div>`).join('') : '<p class="note">Nessuno: tutti i livelli sono come in origine.</p>'}
        <p class="note">Per modificare uno shapefile tuo, importalo prima dalla scheda <b>Livelli</b>: comparirà in questo elenco.</p>`;
      $('#edInizia').onclick = () => inizia($('#edLiv').value);
      box.querySelectorAll('[data-rip]').forEach(b => b.onclick = () => conferma(b, 'Clic di nuovo: le modifiche andranno perse', () => ripristina(b.dataset.rip)));
      return;
    }
    if (tutto || !$('#edTools')) {
      box.innerHTML = `<div class="edhead"><b>${esc(E.v.nome)}</b><br><small class="note" id="edCont"></small></div>
        <div id="edTools" class="edtools">
          <button class="btn sec" data-a="vertici" title="Sposta, aggiungi o togli i vertici dell'elemento selezionato (trascina i quadratini; clic destro su un vertice per toglierlo); per i punti: trascinali">Vertici</button>
          <button class="btn sec" data-a="sposta" title="Trascina l'elemento selezionato">Sposta</button>
          ${geomLiv() === 'poligoni' ? '<button class="btn sec" data-a="ritaglia" title="Disegna un poligono: la parte che copre viene tolta dal poligono selezionato">Ritaglia</button>' : ''}
          <button class="btn sec" data-a="nuovo" title="${{ punti: 'Clic sulla mappa per aggiungere un punto', linee: 'Disegna una nuova linea (doppio clic o clic sull\'ultimo vertice per finire)', poligoni: 'Disegna un nuovo poligono (clic sui vertici, clic sul primo vertice per chiudere)' }[geomLiv()]}">${{ punti: 'Nuovo punto', linee: 'Nuova linea', poligoni: 'Nuovo poligono' }[geomLiv()]}</button>
          <button class="btn sec" data-a="elimina" title="Elimina l'elemento selezionato">Elimina</button>
          <button class="btn sec" id="edAnnulla" title="Annulla l'ultima modifica">↶ Annulla</button>
        </div>
        <div class="note" id="edMsg"></div>
        <h3>Attributi</h3><div id="edAttr"></div>
        <div class="btns"><button class="btn" id="edFine">Termina la modifica</button></div>
        <div class="note" id="edSalvato"></div>`;
      box.querySelectorAll('#edTools [data-a]').forEach(b => b.onclick = () => strumento(b.dataset.a));
      $('#edAnnulla').onclick = annulla;
      $('#edFine').onclick = termina;
      formAttributi();
    }
    $('#edCont').textContent = `${E.fc.features.length} elementi · ${E.n} modifiche`;
  }

  /* ============================================================
     DOWNLOAD
     ============================================================ */
  // tutti i livelli scaricabili: definitivi (eventualmente modificati), importati, altri livelli del progetto
  const FILE_LIV = { punti: 'aree_di_saggio_rilevate', aree13: 'aree_di_saggio_r13m', transetti: 'transetti_LIS', strati: 'strati_forestali', habitat: 'habitat_natura2000',
    siti: 'siti_natura2000_ZSC', viabilita: 'viabilita_osm', zps: 'ZPS', cartafor: 'carta_forestale_regionale', usosuolo: 'uso_suolo_CTR', comuni: 'comuni' };
  function scaricabili() {
    const file = id => (DEF[id] ? DEF[id].file : FILE_LIV[id] || id) + (STATO[id] ? '_modificata' : '');
    return PROG().slice().reverse().map(d => ({ id: d.id, nome: d.nome + (STATO[d.id] ? ' (versione modificata)' : ''), file: file(d.id), fc: () => (E && E.v.id === d.id ? E.fc : L_[d.id]) }))
      .concat(S.IMP.map(d => ({ id: d.id, nome: d.nome + ' (importato)', file: d.nome.replace(/[^\w-]+/g, '_'), fc: () => (E && E.v.id === d.id ? E.fc : d.gj) })));
  }
  const dlPub = PUB && window.claude && window.claude.use ? window.claude.use('downloads').catch(() => null) : null;
  async function scarica(nome, dati, tipo) {
    if (PUB) {
      const d = dlPub && await dlPub;
      if (!d) throw new Error('il download non è disponibile in questa vista');
      if (nome.endsWith('.geojson')) nome = nome.replace(/\.geojson$/, '.json');
      try { await d.save({ filename: nome, data: dati }); } catch (e) { if (e && e.code === 'declined') return false; throw new Error(e && e.message || 'download non riuscito'); }
      return true;
    }
    const blob = dati instanceof Blob ? dati : new Blob([dati], { type: tipo });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return true;
  }
  const ALTRI_FILE = [
    ['Viabilità (OpenStreetMap)', 'dati/scarica/viabilita_osm_shp.zip', 'Shapefile UTM 33N, © contributori di OpenStreetMap (ODbL)'],
    ['Carta altimetrica', 'dati/scarica/carta_altimetrica_geotiff.zip', 'GeoTIFF UTM 33N, 30 m: quota (m) e fasce di 100 m; statistiche per sito'],
    ['Carta delle pendenze', 'dati/scarica/carta_pendenze_geotiff.zip', 'GeoTIFF UTM 33N, 30 m: pendenza (%) e classi; statistiche per sito']];
  function pannelloDownload() {
    const box = $('#tab-download'); if (!box) return;
    const ss = scaricabili();
    box.innerHTML = `<h3>Dati definitivi (file originali)</h3>
      <p class="note">Shapefile in UTM 33N (EPSG:32633), con la legenda dei nomi dei campi.</p>
      ${Object.entries(DEF).map(([id, d]) => `<div class="lyr"><span style="flex:1">${esc(d.nome)}</span><a class="btn sec" data-zip="${esc(d.zip)}" href="${esc(d.zip)}" download>Shapefile .zip</a></div>`).join('')}
      <h3>Viabilità e morfologia</h3>
      ${PUB ? '<p class="note">Questi file si scaricano dal sito pubblico del WebGIS. La viabilità si può comunque esportare qui sotto.</p>'
        : ALTRI_FILE.map(([n, f, t]) => `<div class="lyr"><span style="flex:1">${esc(n)}<br><small class="note">${esc(t)}</small></span><a class="btn sec" href="${esc(f)}" download>.zip</a></div>`).join('')}
      <h3>Esporta un livello</h3>
      <p class="note">Esporta i dati come sono adesso nella mappa: comprese le modifiche fatte in questo browser e i livelli importati.</p>
      <label class="fl">Livello<select id="dlLiv">${ss.map(s => `<option value="${esc(s.id)}">${esc(s.nome)}</option>`).join('')}</select></label>
      <label class="fl">Formato<select id="dlFmt">
        <option value="shp">Shapefile (.zip, UTM 33N – EPSG:32633)</option>
        <option value="geojson">GeoJSON (WGS84)</option>
        <option value="csv">CSV (solo attributi)</option></select></label>
      <label class="chk"><input type="checkbox" id="dlVista"> Solo gli elementi nell'area visibile della mappa</label>
      <div class="btns"><button class="btn" id="dlVai">Scarica</button></div>
      <div class="note" id="dlMsg"></div>`;
    if (PUB) box.querySelectorAll('[data-zip]').forEach(a => a.onclick = async e => {
      // nella versione pubblicata non ci sono gli zip: lo shapefile si ricrea dai dati originali (stessi vertici, al cm)
      e.preventDefault(); const msg = $('#dlMsg');
      try { const id = Object.keys(DEF).find(k => DEF[k].zip === a.dataset.zip), fc = JSON.parse(ORIG[id]); await scarica(DEF[id].file + '_shp.zip', SHP.zip(DEF[id].file, fc.features, fc.campi).blob); msg.textContent = ''; }
      catch (er) { msg.textContent = 'Errore: ' + er.message; }
    });
    $('#dlVai').onclick = async () => {
      const s = scaricabili().find(x => x.id === $('#dlLiv').value); if (!s) return;
      const fc0 = s.fc(); let feats = fc0.features;
      if ($('#dlVista').checked) { const b = map.getBounds(); feats = feats.filter(f => { try { const fb = L.geoJSON(f).getBounds(); return fb.isValid() && b.intersects(fb); } catch (e) { return false; } }); }
      const msg = $('#dlMsg');
      if (!feats.length) { msg.textContent = 'Nessun elemento da esportare.'; return; }
      const campi = fc0.campi || campiDi({ features: feats });
      const fmtSel = $('#dlFmt').value;
      try {
        let ok = true;
        if (fmtSel === 'geojson') ok = await scarica(s.file + '.geojson', JSON.stringify({ type: 'FeatureCollection', name: s.file, features: feats.map(f => ({ type: 'Feature', properties: f.properties, geometry: f.geometry })) }), 'application/geo+json');
        else if (fmtSel === 'csv') ok = await scarica(s.file + '.csv', '﻿' + csv(feats, campi), 'text/csv');
        else { const r = SHP.zip(s.file, feats, campi); ok = await scarica(s.file + '_shp.zip', r.blob); if (ok && r.note.length) { msg.textContent = r.note.join(' '); return; } }
        msg.textContent = ok ? `Esportati ${feats.length} elementi.` : 'Download annullato.';
      } catch (e) { msg.textContent = 'Errore: ' + e.message; }
    };
  }
  function csv(feats, campi) {
    const q = v => { const s = v == null ? '' : String(v); return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return [campi.join(';')].concat(feats.map(f => campi.map(k => { const v = f.properties?.[k]; return q(typeof v === 'number' ? String(v).replace('.', ',') : v); }).join(';'))).join('\r\n');
  }

  /* ---------- scrittura dello shapefile (shp, shx, dbf, prj, cpg) e dello zip ---------- */
  const SHP = (function () {
    const PRJ = 'PROJCS["WGS_1984_UTM_Zone_33N",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",15.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]';
    const enc = new TextEncoder();
    const TIPO = { Point: 1, MultiPoint: 8, LineString: 3, MultiLineString: 3, Polygon: 5, MultiPolygon: 5 };
    const SUFF = { 1: '_punti', 8: '_multipunti', 3: '_linee', 5: '' };
    const utm = c => S.ll2utm(c[1], c[0]).map(v => Math.round(v * 100) / 100); // al cm: per i dati definitivi ritrova i vertici originali
    const areaS = r => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[i][0] - r[j][0]) * (r[i][1] + r[j][1]); return a / 2; }; // > 0 se orario (j = vertice precedente)
    function parti(g) {
      const t = g.type;
      if (t === 'Point') return [[utm(g.coordinates)]];
      if (t === 'MultiPoint') return [g.coordinates.map(utm)];
      if (t === 'LineString') return [g.coordinates.map(utm)];
      if (t === 'MultiLineString') return g.coordinates.map(l => l.map(utm));
      const pols = t === 'Polygon' ? [g.coordinates] : g.coordinates;
      const out = [];
      pols.forEach(pol => pol.forEach((r, i) => {
        let p = r.map(utm);
        if (p.length && (p[0][0] !== p[p.length - 1][0] || p[0][1] !== p[p.length - 1][1])) p.push(p[0]);
        const orario = areaS(p) > 0;
        if ((i === 0) !== orario) p = p.reverse(); // esterno in senso orario, buchi antiorario
        out.push(p);
      }));
      return out;
    }
    function shpShx(geoms, tipo) {
      const recs = geoms.map(ps => {
        if (!ps) return { len: 4, scrivi: (dv, o) => dv.setInt32(o, 0, true) };
        const pts = ps.flat();
        if (tipo === 1) return { len: 20, bb: [pts[0][0], pts[0][1], pts[0][0], pts[0][1]], scrivi: (dv, o) => { dv.setInt32(o, 1, true); dv.setFloat64(o + 4, pts[0][0], true); dv.setFloat64(o + 12, pts[0][1], true); } };
        const bb = [Infinity, Infinity, -Infinity, -Infinity];
        pts.forEach(([x, y]) => { bb[0] = Math.min(bb[0], x); bb[1] = Math.min(bb[1], y); bb[2] = Math.max(bb[2], x); bb[3] = Math.max(bb[3], y); });
        if (tipo === 8) return { len: 40 + 16 * pts.length, bb, scrivi: (dv, o) => { dv.setInt32(o, 8, true); bb.forEach((v, i) => dv.setFloat64(o + 4 + 8 * i, v, true)); dv.setInt32(o + 36, pts.length, true); pts.forEach((p, i) => { dv.setFloat64(o + 40 + 16 * i, p[0], true); dv.setFloat64(o + 48 + 16 * i, p[1], true); }); } };
        return {
          len: 44 + 4 * ps.length + 16 * pts.length, bb, scrivi: (dv, o) => {
            dv.setInt32(o, tipo, true); bb.forEach((v, i) => dv.setFloat64(o + 4 + 8 * i, v, true));
            dv.setInt32(o + 36, ps.length, true); dv.setInt32(o + 40, pts.length, true);
            let k = 0; ps.forEach((p, i) => { dv.setInt32(o + 44 + 4 * i, k, true); k += p.length; });
            const o2 = o + 44 + 4 * ps.length; pts.forEach((p, i) => { dv.setFloat64(o2 + 16 * i, p[0], true); dv.setFloat64(o2 + 16 * i + 8, p[1], true); });
          }
        };
      });
      const tot = 100 + recs.reduce((s, r) => s + 8 + r.len, 0);
      const shp = new DataView(new ArrayBuffer(tot)), shx = new DataView(new ArrayBuffer(100 + 8 * recs.length));
      const bb = [Infinity, Infinity, -Infinity, -Infinity];
      recs.forEach(r => { if (r.bb) { bb[0] = Math.min(bb[0], r.bb[0]); bb[1] = Math.min(bb[1], r.bb[1]); bb[2] = Math.max(bb[2], r.bb[2]); bb[3] = Math.max(bb[3], r.bb[3]); } });
      if (!isFinite(bb[0])) bb.fill(0);
      [[shp, tot], [shx, 100 + 8 * recs.length]].forEach(([dv, n]) => {
        dv.setInt32(0, 9994); dv.setInt32(24, n / 2); dv.setInt32(28, 1000, true); dv.setInt32(32, tipo, true);
        bb.forEach((v, i) => dv.setFloat64(36 + 8 * i, v, true));
      });
      let o = 100;
      recs.forEach((r, i) => {
        shx.setInt32(100 + 8 * i, o / 2); shx.setInt32(104 + 8 * i, r.len / 2);
        shp.setInt32(o, i + 1); shp.setInt32(o + 4, r.len / 2); r.scrivi(shp, o + 8); o += 8 + r.len;
      });
      return [shp.buffer, shx.buffer];
    }
    function taglia(b, n) { if (b.length <= n) return b; let k = n; while (k > 0 && (b[k] & 0xc0) === 0x80) k--; return b.slice(0, k); }
    function nomiCampi(campi) {
      const usati = new Set();
      return campi.map(c => {
        let n = c.normalize('NFD').replace(/[^\w]/g, '_').slice(0, 10) || 'campo';
        let k = 1; while (usati.has(n.toLowerCase())) { const s = String(k++); n = n.slice(0, 10 - s.length) + s; }
        usati.add(n.toLowerCase()); return n;
      });
    }
    function dbf(feats, campi) {
      const nomi = nomiCampi(campi), note = [];
      const def = campi.map((c, i) => {
        const vals = feats.map(f => f.properties?.[c]).filter(v => v != null && v !== '');
        const num = vals.length > 0 && vals.every(v => typeof v === 'number' || typeof v === 'boolean');
        if (num) {
          const dec = Math.min(6, Math.max(0, ...vals.map(v => { const s = String(+v); return s.includes('e') ? 6 : (s.split('.')[1] || '').length; })));
          const testi = vals.map(v => (+v).toFixed(dec));
          return { nome: nomi[i], c, t: 'N', dec, len: Math.min(19, Math.max(1, ...testi.map(s => s.length))) };
        }
        const len = Math.min(254, Math.max(1, ...vals.map(v => enc.encode(String(v)).length)));
        if (vals.some(v => enc.encode(String(v)).length > 254)) note.push(`Il campo "${c}" è stato troncato a 254 caratteri (limite dello shapefile).`);
        return { nome: nomi[i], c, t: 'C', dec: 0, len };
      });
      const recLen = 1 + def.reduce((s, d) => s + d.len, 0), hLen = 32 + 32 * def.length + 1;
      const buf = new Uint8Array(hLen + recLen * feats.length + 1), dv = new DataView(buf.buffer), oggi = new Date();
      buf[0] = 3; buf[1] = oggi.getFullYear() - 1900; buf[2] = oggi.getMonth() + 1; buf[3] = oggi.getDate();
      dv.setUint32(4, feats.length, true); dv.setUint16(8, hLen, true); dv.setUint16(10, recLen, true);
      def.forEach((d, i) => { const o = 32 + 32 * i; buf.set(enc.encode(d.nome), o); buf[o + 11] = d.t.charCodeAt(0); buf[o + 16] = d.len; buf[o + 17] = d.dec; });
      buf[hLen - 1] = 0x0d;
      let o = hLen;
      feats.forEach(f => {
        buf[o++] = 0x20;
        def.forEach(d => {
          const v = f.properties?.[d.c]; let b;
          if (d.t === 'N') { const s = v == null || v === '' || isNaN(+v) ? '' : (+v).toFixed(d.dec); b = enc.encode(s.length > d.len ? s.slice(0, d.len) : s.padStart(d.len, ' ')); }
          else { b = taglia(enc.encode(v == null ? '' : String(v)), d.len); }
          buf.fill(0x20, o, o + d.len); buf.set(b, o); o += d.len;
        });
      });
      buf[o] = 0x1a;
      return { buf, note, nomi: def.map(d => [d.nome, d.c]) };
    }
    // zip senza compressione
    const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
    const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    function zipFile(files) {
      const d = new Date(), tm = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
      const parts = [], central = []; let off = 0;
      files.forEach(([nome, dati]) => {
        const n = enc.encode(nome), b = dati instanceof Uint8Array ? dati : typeof dati === 'string' ? enc.encode(dati) : new Uint8Array(dati), c = crc32(b);
        const h = new DataView(new ArrayBuffer(30));
        h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, tm, true); h.setUint16(12, dt, true);
        h.setUint32(14, c, true); h.setUint32(18, b.length, true); h.setUint32(22, b.length, true); h.setUint16(26, n.length, true);
        const cd = new DataView(new ArrayBuffer(46));
        cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true); cd.setUint16(12, tm, true); cd.setUint16(14, dt, true);
        cd.setUint32(16, c, true); cd.setUint32(20, b.length, true); cd.setUint32(24, b.length, true); cd.setUint16(28, n.length, true); cd.setUint32(42, off, true);
        parts.push(h.buffer, n, b); central.push(cd.buffer, n);
        off += 30 + n.length + b.length;
      });
      const cdLen = central.reduce((s, x) => s + (x.byteLength ?? x.length), 0);
      const end = new DataView(new ArrayBuffer(22));
      end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdLen, true); end.setUint32(16, off, true);
      return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
    }
    function zip(base, feats, campi) {
      const gruppi = {}; let saltati = 0;
      feats.forEach(f => { const t = f.geometry && TIPO[f.geometry.type]; if (!t) { saltati++; return; } (gruppi[t] = gruppi[t] || []).push(f); });
      const files = [], note = [];
      const tipi = Object.keys(gruppi).map(Number);
      tipi.forEach(t => {
        const fs = gruppi[t], nome = base + (tipi.length > 1 || t !== 5 ? SUFF[t] : '');
        const [shp, shx] = shpShx(fs.map(f => parti(f.geometry)), t);
        const d = dbf(fs, campi);
        files.push([nome + '.shp', shp], [nome + '.shx', shx], [nome + '.dbf', d.buf], [nome + '.prj', PRJ], [nome + '.cpg', 'UTF-8']);
        if (d.nomi.some(([a, b]) => a !== b)) files.push([nome + '_campi.csv', 'campo_shp;campo_originale\r\n' + d.nomi.map(x => x.join(';')).join('\r\n')]);
        note.push(...d.note);
      });
      if (saltati) note.push(`${saltati} elementi senza geometria valida non sono stati esportati.`);
      return { blob: zipFile(files), note: [...new Set(note)] };
    }
    return { zip, dbf, shpShx, parti };
  })();
  N.SHP = SHP; // utile per le verifiche

  /* ---------- avvio ---------- */
  // aggiorna gli elenchi quando si apre la scheda (i livelli importati possono cambiare)
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.tab === 'modifica' && !E) pannello();
    if (b.dataset.tab === 'download') pannelloDownload();
  }));
  pannello();
  pannelloDownload();
  caricaVersioni();
  window.addEventListener('beforeunload', () => { if (E && E.salvaT) { clearTimeout(E.salvaT); if (E.v.tipo === 'def') salvaDef(E.v.id, E.fc, E.n); } });
})();
