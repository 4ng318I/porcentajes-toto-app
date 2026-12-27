// Service worker: la app se guarda entera la primera vez, así abre sin conexión.
//
// datos.json va aparte: primero se pide a la red (para traer la jornada recién publicada) y,
// si no hay conexión, se sirve la última copia. Lo demás sale del caché y se revalida detrás.
//
// El origen 4ng318i.github.io lo comparten todos los proyectos de Pages: por eso el caché
// lleva su propio prefijo y solo se borran los suyos.
const PREFIJO = 'toto1x2-';
const VERSION = 31;  // 31: bajas con peso de la duda (% de jugar) y baja nueva entera (datos.json v21); 30: reglas 6 a 9 de BL1 y BL2 (12 → X + el mejor; datos.json v20); 29: regla del local que encaja poco, reglas 2 a 5 y filtro de mercado (datos.json v19, BL1 y BL2); 28: liga escocesa (SC0) en datos.json v18; 27: ⓘ Cambios (bajas en español y detalle previo); 26: detalle previo en Aciertos (datos.json v17); 25: bajas en español (datos.json v16); 24: ⓘ Cambios del 22-12-2026; 23: bajas en inglés y fecha de vuelta (datos.json v15); 22: triple por mercado (v14)
// 17: umbral de la regla de la X desde config.json ("umbral_regla_x")
// 16: regla «⚠ mercado» corregida (un doble con X nunca pierde la X)
// 15: regla «⚠ mercado» en la propuesta y «🔍 ¿Por qué?» en el detalle
// 14: avisos de toto_odds en el detalle («⚠ mercado» / «📈 movimiento»)
// 13: factor de sustitución sin freno y bajas «sin suplente»
// 12: triple solo si están igualados, regla que cambió la propuesta
// 11: regla de la X en los dobles 12, triples sin 100 %, cambios del 20-12-2026
// 10: aviso de sede extrema y bajas de dos fuentes (18-12-2026)
const CACHE = PREFIJO + 'v' + VERSION;
const ARCHIVOS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'js/app.js', 'js/modelo.js',
  'datos.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png', 'icons/favicon-32.png', 'icons/icon.svg',
  'capturas/jornada.png', 'capturas/aciertos.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(ARCHIVOS.map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(claves => Promise.all(
        claves.filter(k => k.startsWith(PREFIJO) && k !== CACHE).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const peticion = e.request;
  if (peticion.method !== 'GET') return;
  const esDatos = new URL(peticion.url).pathname.endsWith('datos.json');

  // datos.json: SIEMPRE a la red y sin pasar por el cache del navegador, para que al
  // recargar salga lo recien publicado. La copia guardada solo se usa si no hay conexion.
  if (esDatos) {
    e.respondWith(
      fetch(new Request(peticion.url, { cache: 'no-store' }))
        .then(r => {
          if (r && r.ok) caches.open(CACHE).then(c => c.put(peticion, r.clone()));
          return r;
        })
        .catch(() => caches.match(peticion))
    );
    return;
  }
  e.respondWith(
    caches.match(peticion).then(guardado => {
      const red = fetch(peticion)
        .then(r => { caches.open(CACHE).then(c => c.put(peticion, r.clone())); return r; })
        .catch(() => guardado);
      return guardado || red;
    })
  );
});
