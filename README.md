# Porcentajes del Toto — app del móvil

Los porcentajes de **1, X y 2** de la próxima jornada del Toto, para mirarlos en el móvil.
Es una web estática (HTML, CSS y JavaScript, sin dependencias) que se instala como app desde
Chrome y funciona sin conexión con los últimos datos publicados.

**Aquí no se calcula nada.** Todo lo pinta tal cual desde `datos.json`, que lo genera el panel
de escritorio con su botón «📲 Publicar en el móvil». En `datos.json` solo va lo que se ve en
la pantalla del panel: ni ficheros de trabajo, ni rutas, ni nada personal.

## Instalarla en Android

1. Escribe o pega la dirección **en la barra de Chrome**:
   `https://4ng318i.github.io/porcentajes-toto-app/`
   Si tocas el enlace desde WhatsApp, el correo o un buscador, Android puede llevarlo a la
   app de GitHub o a Play Store: eso no es esta app. Tiene que abrirse dentro de Chrome.
2. Menú ⋮ → **Instalar aplicación** (o «Añadir a pantalla de inicio»).
3. Se queda con su icono entre las demás apps y abre a pantalla completa.

El diálogo de instalación enseña el nombre «Porcentajes del Toto», el icono del balón y dos
capturas de la app. Si en vez de eso sale una ficha de Play Store, el enlace se ha abierto
fuera de Chrome.

La primera vez necesita conexión. Luego guarda la última copia y abre igual sin red; cuando
hay cobertura, busca datos nuevos sola y, si los hay, avisa para recargar.

## Qué tiene

* **🎫 Jornada** — los partidos con sus tres porcentajes, la propuesta (1, X, 2 o doble), el
  reparto de la doble y los avisos de la jornada. Filtro **Solo Toto / Todos**.
  Al tocar un partido se abre el detalle: en su sede y fuera, goles, puntos, forma, máximos
  goleadores, bajas y los avisos de **cansancio** y de **⚠ sede extrema** (un equipo con 5 o
  más partidos en su sede sin ganar, o con 1 gol o menos; solo avisa, la propuesta no cambia).
  Desde el 20-12-2026, arriba del detalle, los avisos de toto_odds iguales que en el PC:
  **⚠ mercado +12 pp en el 1** (mi % se separa 15 puntos o más del consenso de las casas) y
  **📈 movimiento** (las cuotas se han movido 5 puntos o más). Solo avisan: no cambian el %.
* **📊 Aciertos** — cómo va el modelo esta temporada: favorito, fijos, dobles y triples, con
  el resumen de todos los partidos y el de los del Toto, y las últimas jornadas ya jugadas.

Las reglas de la propuesta (también las reglas 1 a 9 de BL1 y BL2 y el filtro de mercado, 27-12-2026) se
encienden y apagan **en el panel del PC** (pestaña 🧮 Reglas); la app recibe su estado en cada
publicación y da lo mismo que el PC (paridad: 8 secciones, 29.322 comprobaciones, 0 fallos). Las cuotas
de datos.json solo sirven al filtro (apagado de serie); nunca entran en los %.

Arriba del todo, la fecha de los datos: hasta cuándo llega lo que estás mirando. Detrás va
**· PC sáb 12/12 10:15**, que es cuándo el ordenador bajó los resultados por última vez (no
cuándo se publicó esto). Si eso fue hace **más de un día**, la línea se pone ámbar y avisa:
**⚠ datos de hace más de un día**. Entonces lo que ves puede no llevar los últimos resultados,
aunque la publicación sea de hace un rato.

Al lado, el botón **🔄**, que va a buscar datos nuevos saltándose cualquier copia guardada;
también vale tirar hacia abajo con el dedo.

## 🩹 Bajas desde el móvil

En el detalle de cada partido hay un botón **🩹 Bajas**. Salen los goleadores de los dos
equipos con sus goles y su % de los goles del equipo; marcas los que no juegan y el porcentaje
se rehace **al momento, en el móvil**. En las ligas que no traen goleadores se escribe el
nombre y el % a mano.

La cuenta es la misma que la del panel del PC, no una aproximación: los goles que marca el
equipo se multiplican por `1 − % del jugador × factor de sustitución`, con eso se rehace la
fuente C (Poisson de 0 a 10 marcadores, con la corrección de Dixon-Coles si está encendida),
se mezcla con las demás fuentes por sus pesos, se aplica la recalibración por signo y se mira
qué propuesta sale. Está comprobado contra el Python partido a partido
(`herramientas/paridad_bajas.py` en el proyecto del panel).

### Igual que el PC (14-12-2026)

Todos los números salen de `datos.json` (`modelo`), no están escritos en el código: si se
cambian en el `config.json` del PC, el móvil los coge al publicar.

* **Propuesta:** fijo desde el 65 %, **ningún fijo antes de la jornada 6** (sale doble),
  triple si el más probable no llega al 42 % y el tercero llega al 23 %.
* **Pesos** A 10 · C 60 · D 30 · E 0 (un peso 0 no cuenta); recalibración apagada.
* **Bajas:** una lesión **sin fecha cuenta la mitad**; una sanción, entera; la casilla
  **🆕** (recién caída) la cuenta entera; entre todas, un equipo pierde como mucho el
  **35 %** de sus goles. La duda sigue contando la mitad.
* **💡X:** solo la regla del favorito (≥ 50 % con doble 12 → favorito + X), desde la
  jornada 6. Sale debajo de la propuesta y el porqué en el detalle. **No cambia la
  propuesta.** Al marcar bajas se rehace, igual que el aviso ⚠ doble dudoso.
* Una propuesta cambiada a mano en el PC se respeta igual que allí (los signos elegidos o
  solo el tipo).
* 📤 Enviar bajas manda también `nueva` y `sancion` en el 7.º campo, para que el PC las
  cuente enteras.

Comprobado el 14-12-2026 con `paridad_bajas.py` (node): 3.936 comprobaciones, 0 fallos;
diferencia máxima con el Python 0,00003 puntos (0,05 contra el `datos.json` publicado, que va
redondeado a 0,1).

Las bajas que el PC ya ha puesto (los lesionados y sancionados que baja de **ligainsider** y de
**buli-tipphilfe**) **vienen marcadas**, con su motivo y cuánto llevan fuera. Cuando las dos
fuentes no dicen lo mismo, el texto lo avisa (⚠). Desde aquí puedo:

* **quitar** una que ya no aplica (el PC no la vuelve a meter cuando descargue otra vez);
* **añadir** a mano otra que no salga;
* pasar cualquiera de **segura a ❓ duda** y al revés — una duda cuenta la mitad.

La tarjeta queda marcada con ✍ y enseña los dos: cómo lo dejó el PC y cómo queda con mis
cambios. Se guardan en el móvil (por jornada; al publicar una jornada nueva se van solas).

Más abajo, en el detalle, está la lista 🏥 entera de los dos equipos: también los lesionados
que no marcan goles, que no cambian ningún porcentaje pero conviene saberlos.

Con **📤 Enviar bajas** se comparte un texto con todo lo marcado, y en el panel del PC se mete
con **📥 Importar bajas del móvil** (pegar y listo).

## Qué hay en el repo

| Fichero | Para qué |
| --- | --- |
| `index.html` | la página entera: cabecera, pestañas y listas |
| `css/app.css` | el tema gris oscuro, pensado para pantalla de móvil |
| `js/app.js` | lee `datos.json` y pinta la app |
| `js/modelo.js` | lo único que se calcula aquí: el efecto de las bajas, la propuesta con todas sus reglas (incluidas la del local que encaja poco, las reglas 2 a 5 de BL1/BL2 y el filtro de mercado) y la 💡X |
| `datos.json` | lo que se publica desde el PC (jornada, aciertos y los números del modelo) |
| `manifest.webmanifest` | nombre, colores e iconos para que se pueda instalar |
| `sw.js` | el service worker: guarda la app para abrirla sin conexión |
| `icons/` | el icono propio (balón y «1 X 2») en sus tamaños |
| `.nojekyll` | que GitHub Pages sirva los ficheros tal cual |

## Publicar datos nuevos

En el panel de escritorio: **📲 Publicar en el móvil**. Escribe `datos.json` aquí y hace
`commit` + `push`; GitHub Pages lo sirve en un minuto. El panel enseña abajo a la derecha
cuándo fue la última publicación.

Cuando cambie la forma de `datos.json` sube `version` (en el panel, `publicar.py`) y la
`VERSION` de `sw.js`, para que el móvil tire la copia vieja.
