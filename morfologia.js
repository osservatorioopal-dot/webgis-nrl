/* WebGIS NRL – carta altimetrica e carta delle pendenze, calcolate nel browser dal DEM Copernicus GLO-30 (dati/dem_terrarium.png,
   circa 30 m; è un modello della superficie: nei boschi la quota è quella delle chiome). Serve anche la vista 3D (vista3d.js).
   Il DEM si carica solo quando serve (una delle due carte accesa, la vista 3D o la quota sotto il cursore).
   Pendenza: metodo di Horn su finestra 3x3; ombreggiatura: sole da nord-ovest (azimut 315°, altezza 45°). */
(function () {
  'use strict';
  const D = window.NRL_DEM;
  if (!D || !window.L) return;
  const SUD = D.nord - D.h * D.dlat, EST = D.ovest + D.w * D.dlon;
  // colori delle classi: gli oggetti sono usati anche come legenda del livello (i colori si possono cambiare dalla legenda)
  const LEG = {
    altimetria: { '0–50 m': '#1a9850', '50–100 m': '#66bd63', '100–200 m': '#a6d96a', '200–300 m': '#d9ef8b', '300–400 m': '#fee08b',
      '400–500 m': '#fdae61', '500–700 m': '#f46d43', '700–900 m': '#d73027', 'oltre 900 m': '#a50026' },
    pendenze: { '0–5 %': '#1a9641', '5–10 %': '#a6d96a', '10–20 %': '#ffffbf', '20–35 %': '#fdae61', '35–50 %': '#f46d43', '50–75 %': '#d7191c', 'oltre 75 %': '#67000d' }
  };
  const SOGLIE = { altimetria: [50, 100, 200, 300, 400, 500, 700, 900], pendenze: [5, 10, 20, 35, 50, 75] };

  let Z = null, P = null, S = null, pronto = null;
  function carica() {
    if (pronto) return pronto;
    pronto = (async () => {
      const r = await fetch('dati/dem_terrarium.png');
      if (!r.ok) throw new Error('DEM non trovato');
      const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const c = document.createElement('canvas'); c.width = D.w; c.height = D.h;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0);
      const px = x.getImageData(0, 0, D.w, D.h).data, n = D.w * D.h;
      Z = new Float32Array(n);
      for (let i = 0; i < n; i++) Z[i] = px[4 * i] * 256 + px[4 * i + 1] + px[4 * i + 2] / 256 - 32768;
      calcola();
    })();
    pronto.catch(() => { pronto = null; });
    return pronto;
  }
  function calcola() {
    const w = D.w, h = D.h, n = w * h, dy = D.dlat * 110574;
    P = new Float32Array(n); S = new Uint8Array(n);
    const zen = Math.PI / 4, az = (360 - 315 + 90) * Math.PI / 180;
    const at = (r, c) => Z[Math.min(h - 1, Math.max(0, r)) * w + Math.min(w - 1, Math.max(0, c))];
    for (let r = 0; r < h; r++) {
      const lat = D.nord - (r + 0.5) * D.dlat, dx = D.dlon * 111320 * Math.cos(lat * Math.PI / 180);
      for (let c = 0; c < w; c++) {
        const a = at(r - 1, c - 1), b = at(r - 1, c), cc = at(r - 1, c + 1), d = at(r, c - 1), f = at(r, c + 1), g = at(r + 1, c - 1), hh = at(r + 1, c), i = at(r + 1, c + 1);
        const zx = ((cc + 2 * f + i) - (a + 2 * d + g)) / (8 * dx), zy = ((g + 2 * hh + i) - (a + 2 * b + cc)) / (8 * dy);
        const gr = Math.hypot(zx, zy), k = r * w + c;
        P[k] = gr * 100;
        const sl = Math.atan(gr), asp = Math.atan2(zy, -zx);
        S[k] = Math.max(0, Math.round(255 * (Math.cos(zen) * Math.cos(sl) + Math.sin(zen) * Math.sin(sl) * Math.cos(az - asp))));
      }
    }
  }
  // valore nel punto (bilineare); null fuori dal DEM o se il DEM non è caricato
  function campiona(A, lat, lon) {
    if (!A) return null;
    const fc = (lon - D.ovest) / D.dlon - 0.5, fr = (D.nord - lat) / D.dlat - 0.5;
    if (fc < -0.5 || fr < -0.5 || fc > D.w - 0.5 || fr > D.h - 0.5) return null;
    const c0 = Math.max(0, Math.min(D.w - 2, Math.floor(fc))), r0 = Math.max(0, Math.min(D.h - 2, Math.floor(fr)));
    const tx = Math.min(1, Math.max(0, fc - c0)), ty = Math.min(1, Math.max(0, fr - r0)), k = r0 * D.w + c0;
    return (A[k] * (1 - tx) + A[k + 1] * tx) * (1 - ty) + (A[k + D.w] * (1 - tx) + A[k + D.w + 1] * tx) * ty;
  }
  const rgb = hex => { const v = parseInt(String(hex).slice(1), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
  const classe = (v, sg) => { let k = 0; while (k < sg.length && v >= sg[k]) k++; return k; };

  // disegna una tessera (schema XYZ di Web Mercator, 256 px). kind: altimetria | pendenze | dem (terrarium per la vista 3D)
  function disegna(kind, z, x, y, canvas) {
    const N = 256, c = canvas || document.createElement('canvas'); c.width = c.height = N;
    const ctx = c.getContext('2d'), im = ctx.createImageData(N, N), px = im.data, n2 = Math.pow(2, z);
    const pal = kind === 'dem' ? null : Object.values(LEG[kind]).map(rgb), sg = SOGLIE[kind];
    for (let py = 0; py < N; py++) {
      const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (py + 0.5) / N) / n2))) * 180 / Math.PI;
      for (let pxx = 0; pxx < N; pxx++) {
        const lon = (x + (pxx + 0.5) / N) / n2 * 360 - 180, o = 4 * (py * N + pxx);
        if (kind === 'dem') {
          const q = campiona(Z, lat, lon), v = (q == null ? 0 : q) + 32768;
          px[o] = Math.floor(v / 256); px[o + 1] = Math.floor(v) % 256; px[o + 2] = Math.floor((v - Math.floor(v)) * 256); px[o + 3] = 255; continue;
        }
        const v = campiona(kind === 'pendenze' ? P : Z, lat, lon);
        if (v == null) { px[o + 3] = 0; continue; }
        const col = pal[classe(v, sg)];
        if (kind === 'altimetria') { const sh = 0.5 + 0.5 * (campiona(S, lat, lon) / 255); px[o] = col[0] * sh; px[o + 1] = col[1] * sh; px[o + 2] = col[2] * sh; }
        else { px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; }
        px[o + 3] = 255;
      }
    }
    ctx.putImageData(im, 0, 0);
    return c;
  }
  function layer(kind, op) {
    const G = L.GridLayer.extend({
      createTile(coords, done) {
        const c = document.createElement('canvas'); c.width = c.height = 256;
        carica().then(() => { disegna(kind, coords.z, coords.x, coords.y, c); done(null, c); }).catch(e => done(e, c));
        return c;
      }
    });
    return new G({ opacity: op ?? 0.75, zIndex: 3, bounds: L.latLngBounds([SUD, D.ovest], [D.nord, EST]),
      attribution: 'DEM © DLR/Airbus, Copernicus (ESA)' });
  }
  window.NRL_MORF = {
    D, LEG, SOGLIE, bounds: [D.ovest, SUD, EST, D.nord], carica, disegna, layer,
    pronto: () => !!Z,
    quota: (lat, lon) => campiona(Z, lat, lon),
    pendenza: (lat, lon) => campiona(P, lat, lon)
  };
})();
