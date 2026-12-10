// La app pinta lo que trae datos.json, que escribe el panel de escritorio con el botón
// "📲 Publicar en el móvil".
//
// Lo único que se calcula aquí es el efecto de las bajas: marco los goleadores que no juegan
// y modelo.js rehace la cuenta con la misma fórmula que el PC. Todo lo demás llega hecho.
'use strict';

const $ = sel => document.querySelector(sel);
const crear = (etiqueta, clase, texto) => {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto !== undefined) nodo.textContent = texto;
  return nodo;
};
const coma = x => x.toFixed(1).replace('.', ',');
const pctTexto = parte => `${Math.round(parte * 100)} %`;

const SIGNOS = ['1', 'X', '2'];
const GUARDADAS = 'toto1x2-bajas';
let DATOS = null;
let VISTA = 'toto';   // toto | todos
let BAJAS = {};       // { clave del partido: { local: [...], visitante: [...] } }

// ---------------------------------------------------------------- cargar

async function cargar(forzar) {
  const antes = $('#cuando').textContent;
  if (forzar) $('#cuando').textContent = 'Buscando datos nuevos…';
  try {
    const respuesta = await fetch('datos.json', { cache: forzar ? 'reload' : 'no-cache' });
    if (!respuesta.ok) throw new Error(respuesta.status);
    DATOS = await respuesta.json();
  } catch (e) {
    if (DATOS) {
      $('#cuando').textContent = antes;
      avisar('Sin conexión: sigues viendo los últimos datos guardados.');
      return;
    }
    $('#cuando').textContent = 'Sin conexión y sin datos guardados';
    return;
  }
  BAJAS = leerBajas();
  pintarTodo();
  if (forzar) avisar(`Datos del ${fechaDeLosDatos(DATOS.generado)}`);
}

let temporizadorAviso = null;
function avisar(texto) {
  const caja = $('#aviso-flotante');
  caja.textContent = texto;
  caja.hidden = false;
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => { caja.hidden = true; }, 2600);
}

function fechaDeLosDatos(iso) {
  const cuando = new Date(iso);
  if (isNaN(cuando)) return iso;
  const dias = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const dd = String(cuando.getDate()).padStart(2, '0');
  const mm = String(cuando.getMonth() + 1).padStart(2, '0');
  const hh = String(cuando.getHours()).padStart(2, '0');
  const mi = String(cuando.getMinutes()).padStart(2, '0');
  return `${dias[cuando.getDay()]} ${dd}/${mm} ${hh}:${mi}`;
}

function pintarTodo() {
  $('#cuando').textContent = `Datos del ${fechaDeLosDatos(DATOS.generado)} · ${DATOS.temporada}`;
  $('#pie').textContent = `${DATOS.ligas.length} ligas · ${DATOS.titulo || ''}`;
  pintarAvisos();
  pintarPartidos();
  pintarAciertos();
}

function pintarAvisos() {
  const avisos = DATOS.avisos || [];
  const caja = $('#avisos');
  caja.hidden = avisos.length === 0;
  const lista = $('#lista-avisos');
  lista.textContent = '';
  avisos.forEach(a => lista.appendChild(crear('li', null, a)));
  caja.querySelector('summary').textContent = `⚠ ${avisos.length} aviso${avisos.length === 1 ? '' : 's'}`;
}

// ---------------------------------------------------------------- bajas guardadas

// Se guardan por jornada: al publicar una jornada nueva, las de la anterior se van solas.
function leerBajas() {
  try {
    const crudo = JSON.parse(localStorage.getItem(GUARDADAS) || '{}');
    const jornada = (DATOS && DATOS.jornada) || '';
    return (crudo && crudo.jornada === jornada && crudo.partidos) ? crudo.partidos : {};
  } catch (e) {
    return {};
  }
}

function guardarBajas() {
  try {
    localStorage.setItem(GUARDADAS, JSON.stringify({
      jornada: (DATOS && DATOS.jornada) || '',
      partidos: BAJAS
    }));
  } catch (e) {
    // sin sitio o en modo privado: se queda solo en esta sesión, y no pasa nada
  }
}

const clavePartido = p => `${p.liga}|${p.local}|${p.visitante}`;

function bajasDe(p) {
  const suyas = BAJAS[clavePartido(p)];
  if (!suyas) return null;
  if (!(suyas.local || []).length && !(suyas.visitante || []).length) return null;
  return suyas;
}

// Los porcentajes con las bajas puestas, o null si ese partido no tiene ninguna.
function recalculado(p) {
  const suyas = bajasDe(p);
  if (!suyas || !p.recalculo || !DATOS.modelo || !window.Modelo) return null;
  try {
    return window.Modelo.conBajas(p.recalculo, DATOS.modelo, suyas);
  } catch (e) {
    return null;
  }
}

function hayAlgunaBaja() {
  return Object.keys(BAJAS).some(k => {
    const b = BAJAS[k];
    return (b.local || []).length || (b.visitante || []).length;
  });
}

// ---------------------------------------------------------------- jornada

function barras(pct, favorito) {
  const caja = crear('div', 'barras');
  SIGNOS.forEach((signo, i) => {
    const barra = crear('div', 'barra' + (signo === favorito ? ' mejor' : ''));
    barra.appendChild(crear('b', null, coma(pct[i])));
    barra.appendChild(crear('span', null, signo));
    const relleno = crear('div', 'relleno');
    relleno.style.width = `${pct[i]}%`;
    barra.appendChild(relleno);
    caja.appendChild(barra);
  });
  return caja;
}

function tarjetaPartido(p) {
  const nuevo = recalculado(p);
  const pct = nuevo ? nuevo.pct : p.pct;
  const favorito = nuevo ? nuevo.propuesta.signos[0] : p.favorito;
  const tipo = nuevo ? nuevo.propuesta.tipo : p.tipo;
  const etiqueta = nuevo ? nuevo.propuesta.etiqueta : p.propuesta;
  const reparto = nuevo ? nuevo.propuesta.repartoTexto : p.reparto_texto;

  const tarjeta = crear('details', 'partido' + (nuevo ? ' con-bajas' : ''));
  const resumen = crear('summary');

  const cabecera = crear('div', 'cabecera');
  if (p.n) cabecera.appendChild(crear('span', 'numero', p.n));
  cabecera.appendChild(crear('span', null, p.liga));
  if (nuevo) cabecera.appendChild(crear('span', 'chip baja', '🩹 con mis bajas'));
  cabecera.appendChild(crear('span', 'fecha', p.fecha));
  resumen.appendChild(cabecera);

  const equipos = crear('div', 'equipos');
  equipos.appendChild(crear('span', null, p.local));
  equipos.appendChild(crear('span', 'contra', '–'));
  equipos.appendChild(crear('span', null, p.visitante));
  if (p.marcador) equipos.appendChild(crear('span', 'marcador', `${p.marca} ${p.marcador}`));
  resumen.appendChild(equipos);

  resumen.appendChild(barras(pct, favorito));
  if (nuevo) {
    resumen.appendChild(crear('div', 'antes',
      `sin bajas: ${p.pct.map(coma).join(' / ')} · ${p.propuesta}`));
  }

  const propuesta = crear('div', `propuesta ${tipo}`);
  propuesta.appendChild(crear('span', null, etiqueta));
  propuesta.appendChild(crear('span', 'reparto', reparto));
  resumen.appendChild(propuesta);

  const marcas = [];
  if (p.dudoso) marcas.push('⚠ doble dudoso');
  if (p.del_boleto) marcas.push('📋 fecha del boleto');
  (p.detalle.local.bajas || []).forEach(b => marcas.push(`🩹 ${p.local}: ${b}`));
  (p.detalle.visitante.bajas || []).forEach(b => marcas.push(`🩹 ${p.visitante}: ${b}`));
  [p.detalle.local, p.detalle.visitante].forEach((e, i) => {
    if (e.cansancio) marcas.push(`${i === 0 ? p.local : p.visitante}: ${e.cansancio}`);
  });
  if (marcas.length) resumen.appendChild(crear('div', 'marcas', marcas.join(' · ')));

  tarjeta.appendChild(resumen);
  tarjeta.appendChild(detallePartido(p, nuevo));
  return tarjeta;
}

function fila(que, valor) {
  const caja = crear('div', 'dato');
  caja.appendChild(crear('span', 'que', que));
  caja.appendChild(crear('span', 'valor', valor));
  return caja;
}

function filaConChips(que, chips) {
  const linea = crear('div', 'dato');
  linea.appendChild(crear('span', 'que', que));
  const valor = crear('span', 'valor');
  valor.appendChild(chips);
  linea.appendChild(valor);
  return linea;
}

function detalleEquipo(equipo, icono) {
  const caja = crear('div', 'equipo-detalle');
  caja.appendChild(crear('h3', null, `${icono} ${equipo.nombre}`));
  caja.appendChild(fila('En su sede', equipo.sede));
  caja.appendChild(fila('Temporada', equipo.temporada));
  caja.appendChild(fila('Goles', equipo.goles));
  caja.appendChild(fila('Puntos', equipo.puntos));
  if (equipo.forma) caja.appendChild(fila('Forma (fuente E)', equipo.forma));
  if (equipo.racha && equipo.racha.length) {
    const chips = crear('div', 'chips');
    equipo.racha.forEach(r => chips.appendChild(crear('span', 'chip', r)));
    caja.appendChild(filaConChips('Últimos', chips));
  }
  if (equipo.goleadores && equipo.goleadores.length) {
    const chips = crear('div', 'chips');
    equipo.goleadores.forEach(g =>
      chips.appendChild(crear('span', 'chip' + (g.baja ? ' baja' : ''), (g.baja ? '🩹 ' : '') + g.texto))
    );
    caja.appendChild(filaConChips('Goleadores', chips));
  }
  if (equipo.cansancio) caja.appendChild(fila('Cansancio', equipo.cansancio));
  if (equipo.aviso) {
    const chips = crear('div', 'chips');
    chips.appendChild(crear('span', 'chip aviso', `⚠ ${equipo.aviso}`));
    caja.appendChild(filaConChips('Aviso', chips));
  }
  return caja;
}

function detallePartido(p, nuevo) {
  const d = p.detalle;
  const caja = crear('div', 'detalle');

  if (p.recalculo && DATOS.modelo) {
    const boton = crear('button', 'boton-bajas', '🩹 Bajas: marcar quién no juega');
    boton.addEventListener('click', () => abrirBajas(p));
    caja.appendChild(boton);
    if (nuevo) {
      const mias = bajasDe(p);
      const nombres = []
        .concat((mias.local || []).map(b => `${p.local}: ${b.nombre} (${pctTexto(b.parte)})`))
        .concat((mias.visitante || []).map(b => `${p.visitante}: ${b.nombre} (${pctTexto(b.parte)})`));
      caja.appendChild(fila('Mis bajas', nombres.join(' · ')));
      caja.appendChild(fila('Con mis bajas',
        `${nuevo.pct.map(coma).join(' / ')} % · ${nuevo.propuesta.etiqueta}`));
      caja.appendChild(fila('Goles esperados ahora',
        `local ${nuevo.lam[0].toFixed(2)} · visitante ${nuevo.lam[1].toFixed(2)}`));
    }
  }

  caja.appendChild(detalleEquipo(d.local, '🏠'));
  caja.appendChild(detalleEquipo(d.visitante, '✈'));

  caja.appendChild(crear('h3', null, '⚙ De dónde sale el %'));
  const chips = crear('div', 'chips');
  d.fuentes.forEach(f =>
    chips.appendChild(crear('span', 'chip',
      `${f.nombre} ${f.pct.map(x => Math.round(x)).join('/')} (${f.peso} %)`))
  );
  caja.appendChild(chips);
  const g = d.goles_esperados;
  caja.appendChild(fila('Goles esperados', `local ${g.local} · visitante ${g.visitante} · media ${g.media}`));
  if (d.sin_bajas) {
    caja.appendChild(fila('Sin bajas (las del PC)', d.sin_bajas.map(coma).join(' / ') + ' %'));
  }
  if (d.recalibracion) {
    caja.appendChild(fila('Antes de recalibrar', d.recalibracion.antes.map(coma).join(' / ') + ' %'));
  }
  caja.appendChild(fila('Base de la liga',
    `${d.base.pct.map(coma).join(' / ')} % · ${d.base.partidos} partidos`));
  return caja;
}

function pintarPartidos() {
  const todos = DATOS.partidos || [];
  const lista = VISTA === 'toto' ? todos.filter(p => p.n) : todos;
  const caja = $('#partidos');
  caja.textContent = '';
  lista.forEach(p => caja.appendChild(tarjetaPartido(p)));
  const marcados = todos.filter(p => p.toto).length;
  $('#cuenta').textContent = `🎯 ${marcados} · ${lista.length}/${todos.length}`;
  $('#enviar-bajas').hidden = !hayAlgunaBaja();
}

// ---------------------------------------------------------------- el diálogo de bajas

let PARTIDO_ABIERTO = null;

function listaDeGoleadores(p, lado) {
  const equipo = lado === 'local' ? p.local : p.visitante;
  const goleadores = (p.recalculo.goleadores || {})[lado] || [];
  const marcadas = (bajasDe(p) || {})[lado] || [];
  const caja = crear('div', 'equipo-bajas');
  caja.appendChild(crear('h3', null, `${lado === 'local' ? '🏠' : '✈'} ${equipo}`));

  if (!goleadores.length) {
    caja.appendChild(crear('p', 'suave', 'Esta liga no trae goleadores: escribe el nombre y su % abajo.'));
  }
  goleadores.forEach(g => {
    const linea = crear('label', 'goleador');
    const marca = crear('input');
    marca.type = 'checkbox';
    marca.dataset.lado = lado;
    marca.dataset.nombre = g.nombre;
    marca.dataset.parte = g.parte;
    marca.dataset.goles = g.goles;
    marca.checked = marcadas.some(b => b.nombre === g.nombre);
    marca.addEventListener('change', previsualizar);
    linea.appendChild(marca);
    linea.appendChild(crear('span', 'quien', g.nombre));
    linea.appendChild(crear('span', 'cuanto',
      `${g.goles} ${g.goles === 1 ? 'gol' : 'goles'} · ${pctTexto(g.parte)}`));
    caja.appendChild(linea);
  });

  // las que se escribieron a mano se enseñan ya marcadas, para poder quitarlas
  marcadas.filter(b => b.a_mano).forEach(b => {
    const linea = crear('label', 'goleador');
    const marca = crear('input');
    marca.type = 'checkbox';
    marca.checked = true;
    marca.dataset.lado = lado;
    marca.dataset.nombre = b.nombre;
    marca.dataset.parte = b.parte;
    marca.dataset.goles = 0;
    marca.dataset.mano = '1';
    marca.addEventListener('change', previsualizar);
    linea.appendChild(marca);
    linea.appendChild(crear('span', 'quien', b.nombre));
    linea.appendChild(crear('span', 'cuanto', `${pctTexto(b.parte)} · a mano`));
    caja.appendChild(linea);
  });

  const mano = crear('div', 'a-mano');
  const nombre = crear('input');
  nombre.type = 'text';
  nombre.placeholder = 'Otro jugador';
  nombre.className = 'nombre-mano';
  nombre.dataset.lado = lado;
  const parte = crear('input');
  parte.type = 'number';
  parte.min = '0'; parte.max = '100'; parte.step = '1';
  parte.placeholder = '% goles';
  parte.className = 'parte-mano';
  parte.dataset.lado = lado;
  mano.appendChild(nombre);
  mano.appendChild(parte);
  caja.appendChild(mano);
  return caja;
}

// Lo que hay marcado ahora mismo en el diálogo.
function loMarcado() {
  const salida = { local: [], visitante: [] };
  $('#cuerpo-bajas').querySelectorAll('input[type=checkbox]').forEach(marca => {
    if (!marca.checked) return;
    salida[marca.dataset.lado].push({
      nombre: marca.dataset.nombre,
      parte: parseFloat(marca.dataset.parte) || 0,
      goles: parseInt(marca.dataset.goles, 10) || 0,
      a_mano: marca.dataset.mano === '1'
    });
  });
  $('#cuerpo-bajas').querySelectorAll('.nombre-mano').forEach(campo => {
    const lado = campo.dataset.lado;
    const nombre = (campo.value || '').trim();
    const caja = campo.parentElement.querySelector('.parte-mano');
    const pct = parseFloat((caja.value || '').replace(',', '.'));
    if (!nombre || !(pct > 0)) return;
    salida[lado].push({ nombre, parte: Math.min(pct / 100, 1), goles: 0, a_mano: true });
  });
  return salida;
}

function previsualizar() {
  const p = PARTIDO_ABIERTO;
  if (!p) return;
  const marcadas = loMarcado();
  const hay = marcadas.local.length || marcadas.visitante.length;
  const caja = $('#efecto-bajas');
  if (!hay) {
    caja.textContent = `Sin bajas: ${p.pct.map(coma).join(' / ')} % · ${p.propuesta}`;
    return;
  }
  const nuevo = window.Modelo.conBajas(p.recalculo, DATOS.modelo, marcadas);
  caja.textContent = '';
  caja.appendChild(crear('div', 'suave', `Sin bajas: ${p.pct.map(coma).join(' / ')} % · ${p.propuesta}`));
  caja.appendChild(crear('div', 'fuerte',
    `🩹 Con bajas: ${nuevo.pct.map(coma).join(' / ')} % · ${nuevo.propuesta.etiqueta}`));
  caja.appendChild(crear('div', 'suave',
    `Goles esperados: ${nuevo.lam[0].toFixed(2)} – ${nuevo.lam[1].toFixed(2)} ` +
    `(×${nuevo.factores[0].toFixed(2)} y ×${nuevo.factores[1].toFixed(2)})`));
}

function abrirBajas(p) {
  PARTIDO_ABIERTO = p;
  $('#titulo-bajas').textContent = `🩹 ${p.local} – ${p.visitante}`;
  const cuerpo = $('#cuerpo-bajas');
  cuerpo.textContent = '';
  cuerpo.appendChild(listaDeGoleadores(p, 'local'));
  cuerpo.appendChild(listaDeGoleadores(p, 'visitante'));
  cuerpo.querySelectorAll('.nombre-mano, .parte-mano').forEach(c =>
    c.addEventListener('input', previsualizar));
  previsualizar();
  const dlg = $('#dlg-bajas');
  if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
}

function cerrarBajas() {
  const dlg = $('#dlg-bajas');
  if (dlg.close) dlg.close(); else dlg.removeAttribute('open');
  PARTIDO_ABIERTO = null;
}

function guardarDelDialogo() {
  const p = PARTIDO_ABIERTO;
  if (!p) return;
  const marcadas = loMarcado();
  if (marcadas.local.length || marcadas.visitante.length) {
    BAJAS[clavePartido(p)] = marcadas;
  } else {
    delete BAJAS[clavePartido(p)];
  }
  guardarBajas();
  cerrarBajas();
  pintarPartidos();
}

function quitarDelDialogo() {
  const p = PARTIDO_ABIERTO;
  if (!p) return;
  delete BAJAS[clavePartido(p)];
  guardarBajas();
  cerrarBajas();
  pintarPartidos();
}

// ---------------------------------------------------------------- enviar las bajas al PC

// Una línea por baja: liga | local | visitante | L o V | jugador | % de goles.
function textoDeLasBajas() {
  const lineas = [`TOTO-BAJAS 1`, `jornada: ${DATOS.jornada || ''}`];
  (DATOS.partidos || []).forEach(p => {
    const suyas = bajasDe(p);
    if (!suyas) return;
    (suyas.local || []).forEach(b =>
      lineas.push(`${p.liga} | ${p.local} | ${p.visitante} | L | ${b.nombre} | ${(b.parte * 100).toFixed(2)}`));
    (suyas.visitante || []).forEach(b =>
      lineas.push(`${p.liga} | ${p.local} | ${p.visitante} | V | ${b.nombre} | ${(b.parte * 100).toFixed(2)}`));
  });
  return lineas.join('\n');
}

async function enviarBajas() {
  const texto = textoDeLasBajas();
  const cuantas = texto.split('\n').length - 2;
  if (cuantas <= 0) {
    avisar('No has marcado ninguna baja.');
    return;
  }
  const datos = { title: 'Bajas del Toto', text: texto };
  try {
    if (navigator.share) {
      await navigator.share(datos);
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;   // el menú de compartir, cerrado a mano
  }
  try {
    await navigator.clipboard.writeText(texto);
    avisar(`${cuantas} baja(s) copiadas: pégalas en el panel del PC.`);
  } catch (e) {
    window.prompt('Copia este texto y pégalo en el panel del PC:', texto);
  }
}

// ---------------------------------------------------------------- aciertos

function cifra(nombre, acierto) {
  const caja = crear('div', 'cifra');
  caja.appendChild(crear('b', null, acierto.propuestos ? `${acierto.acertados}/${acierto.propuestos}` : '—'));
  caja.appendChild(crear('span', null, `${nombre}${acierto.propuestos ? ` · ${acierto.pct.toFixed(0)} %` : ''}`));
  return caja;
}

function pintarAciertos() {
  const datos = DATOS.aciertos || {};
  const caja = $('#resumenes');
  caja.textContent = '';
  (datos.resumenes || []).forEach(r => {
    const tarjeta = crear('div', 'resumen');
    tarjeta.appendChild(crear('h3', null, `${r.etiqueta} · ${r.n} partidos`));
    const cifras = crear('div', 'cifras');
    cifras.appendChild(cifra('favorito', r.favorito));
    cifras.appendChild(cifra('📌 fijos', r.fijos));
    cifras.appendChild(cifra('✌ dobles', r.dobles));
    cifras.appendChild(cifra('🎲 triples', r.triples));
    tarjeta.appendChild(cifras);
    caja.appendChild(tarjeta);
  });

  const lineas = $('#lineas');
  lineas.textContent = '';
  (datos.lineas || []).forEach(l => {
    const fila = crear('div', 'linea ' + (l.acierta ? 'acierta' : 'falla'));
    const quienes = crear('div', 'quienes');
    quienes.appendChild(crear('b', null, `${l.local} – ${l.visitante}`));
    quienes.appendChild(crear('div', 'suave',
      `${l.liga} j.${l.jornada} · ${l.fecha} · ${l.pct.map(x => x.toFixed(0)).join('/')} · ${l.propuesta}`));
    fila.appendChild(quienes);
    const resultado = crear('div', 'resultado');
    resultado.appendChild(crear('b', null, l.marcador));
    resultado.appendChild(crear('div', null, l.acierta ? '✔' : '✘'));
    fila.appendChild(resultado);
    lineas.appendChild(fila);
  });
  if (!(datos.lineas || []).length) {
    lineas.appendChild(crear('p', 'suave', 'Todavía no hay partidos jugados que medir.'));
  }
}

// ---------------------------------------------------------------- pestañas y botones

function pestana(cual) {
  const esJornada = cual === 'jornada';
  $('#jornada').hidden = !esJornada;
  $('#aciertos').hidden = esJornada;
  $('#tab-jornada').classList.toggle('activa', esJornada);
  $('#tab-aciertos').classList.toggle('activa', !esJornada);
  $('#tab-jornada').setAttribute('aria-selected', String(esJornada));
  $('#tab-aciertos').setAttribute('aria-selected', String(!esJornada));
  window.scrollTo(0, 0);
}

$('#tab-jornada').addEventListener('click', () => pestana('jornada'));
$('#tab-aciertos').addEventListener('click', () => pestana('aciertos'));
$('#solo-toto').addEventListener('click', () => {
  VISTA = 'toto';
  $('#solo-toto').classList.add('activa');
  $('#todos').classList.remove('activa');
  pintarPartidos();
});
$('#todos').addEventListener('click', () => {
  VISTA = 'todos';
  $('#todos').classList.add('activa');
  $('#solo-toto').classList.remove('activa');
  pintarPartidos();
});
$('#recargar').addEventListener('click', () => cargar(true));
$('#enviar-bajas').addEventListener('click', enviarBajas);
$('#aplicar-bajas').addEventListener('click', guardarDelDialogo);
$('#quitar-bajas').addEventListener('click', quitarDelDialogo);
$('#cerrar-bajas').addEventListener('click', cerrarBajas);

// ---------------------------------------------------------------- tirar para recargar

(function tirarParaRecargar() {
  const aviso = $('#tirando');
  const TOPE = 70;
  let desde = null;

  document.addEventListener('touchstart', e => {
    desde = window.scrollY <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null;
  }, { passive: true });

  document.addEventListener('touchmove', e => {
    if (desde === null) return;
    const cuanto = e.touches[0].clientY - desde;
    if (cuanto <= 0) { aviso.hidden = true; return; }
    aviso.hidden = false;
    aviso.textContent = cuanto >= TOPE ? '🔄 Suelta para recargar' : '↓ Tira para recargar';
  }, { passive: true });

  document.addEventListener('touchend', e => {
    if (desde === null) return;
    const cuanto = (e.changedTouches[0] || {}).clientY - desde;
    aviso.hidden = true;
    if (cuanto >= TOPE) cargar(true);
    desde = null;
  }, { passive: true });
})();

cargar(false);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { scope: './' }));
}
