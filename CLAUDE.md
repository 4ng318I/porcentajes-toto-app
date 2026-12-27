# porcentajes-toto-app — contexto para Claude Code

App del móvil (PWA estática, sin servidor ni compilación) del panel PORCENTAJES_BUNDESLIGA_I_II
(`C:\Users\NEO\Proyectos\PORCENTAJES_BUNDESLIGA_I_II`, rama `master`). Rama única aquí: `main`.
Se publica en GitHub Pages: https://4ng318i.github.io/porcentajes-toto-app/ (un push a `main` la
pone en línea en un minuto). Visión conjunta: `docs/contexto-proyecto.md` del panel.

## Qué es
- Enseña la jornada del Toto con el % de 1/X/2 y la propuesta, las bajas y la pestaña Aciertos.
- `datos.json` lo genera y sube el panel (botón 📲 o solo tras Actualizar). No se edita a mano.
- Lo único que se calcula aquí está en `js/modelo.js` (`window.Modelo`): el efecto de las bajas
  puestas en el móvil (desde datos.json v21: `peso_duda` = 1 − % de jugar en `pesoDuda`, `nueva` entera en
  `factorDuracion`, solo goleadores de la web en `cuentaComoGoleador`; las de a mano cuentan siempre), la propuesta con todas sus reglas (X, igualados, ⚠ mercado, local que encaja
  poco y reglas 2 a 5 de BL1/BL2 con el filtro de mercado: `reglasBl`), la 💡X, la línea de bajas y el
  detalle previo. El estado de cada interruptor llega en `umbrales` de datos.json (el panel manda; la
  app no tiene interruptores) y los datos por partido en `recalculo.casa_local`, `datos_bl`, `cuotas`.

## Paridad con el panel (obligatoria)
- El móvil debe dar exactamente lo mismo que el PC. Si una regla cambia en el panel, se cambia
  también en `js/modelo.js` (y al revés).
- Se comprueba desde el panel: `herramientas/paridad_bajas.py` (9 secciones, debe dar 0 fallos; 60.174 comprobaciones el 27-12-2026 noche).
  Sin node en el equipo usa el navegador de PySide6.

## Ficheros
- `index.html`, `css/app.css`, `js/app.js` (pinta), `js/modelo.js` (cuentas), `datos.json`.
- `sw.js`: service worker; `const VERSION` (hoy 31) da nombre a la caché (`toto1x2-v31`).
- `manifest.webmanifest`, `icons/`, `capturas/`, `.nojekyll` (Pages sirve tal cual).

## Versiones
- `datos.json` lleva `version` (hoy 21, `publicar.VERSION_DATOS` en el panel). La app no la
  comprueba, pero se sube cuando cambia su forma o su contenido.
- Al cambiar la app (js, css, html) o la forma de datos.json: subir `VERSION` de `sw.js` para que
  el móvil tire la copia vieja, y publicar datos.json.

## Normas
- Respuestas cortas, en español. No leer enteros README.md ni datos.json (es grande): grep.
- No inventar datos: todo lo que se ve sale de datos.json.
- Commit en español; push normal a `main` (nunca `--amend` ni force-push).
- Las cuotas de datos.json (`recalculo.cuotas`) solo sirven al filtro de mercado (apagado al entregar); nunca entran en los %.
- Los commits «Datos de la jornada …» los hace el panel al publicar.
