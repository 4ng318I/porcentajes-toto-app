// La app es solo de consulta: todo lo que pinta sale de datos.json, que escribe el panel de
// escritorio con el botón "📲 Publicar en el móvil". Aquí no se calcula nada.
'use strict';

const $ = sel => document.querySelector(sel);
const crear = (etiqueta, clase, texto) => {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto !== undefined) nodo.textContent = texto;
  return nodo;
};

const SIGNOS = ['1', 'X', '2'];
let DATOS = null;
let VISTA = 'toto';   // toto | todos

// ---------------------------------------------------------------- cargar

async function cargar() {
  try {
    const respuesta = await fetch('datos.json', { cache: 'no-cache' });
    DATOS = await respuesta.json();
  } catch (e) {
    $('#cuando').textContent = 'Sin conexión y sin datos guardados';
    return;
  }
  pintarTodo();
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

// ---------------------------------------------------------------- jornada

function barras(pct, favorito) {
  const caja = crear('div', 'barras');
  SIGNOS.forEach((signo, i) => {
    const barra = crear('div', 'barra' + (signo === favorito ? ' mejor' : ''));
    barra.appendChild(crear('b', null, pct[i].toFixed(1).replace('.', ',')));
    barra.appendChild(crear('span', null, signo));
    const relleno = crear('div', 'relleno');
    relleno.style.width = `${pct[i]}%`;
    barra.appendChild(relleno);
    caja.appendChild(barra);
  });
  return caja;
}

function tarjetaPartido(p) {
  const tarjeta = crear('details', 'partido');
  const resumen = crear('summary');

  const cabecera = crear('div', 'cabecera');
  if (p.n) cabecera.appendChild(crear('span', 'numero', p.n));
  cabecera.appendChild(crear('span', null, p.liga));
  cabecera.appendChild(crear('span', 'fecha', p.fecha));
  resumen.appendChild(cabecera);

  const equipos = crear('div', 'equipos');
  equipos.appendChild(crear('span', null, p.local));
  equipos.appendChild(crear('span', 'contra', '–'));
  equipos.appendChild(crear('span', null, p.visitante));
  if (p.marcador) equipos.appendChild(crear('span', 'marcador', `${p.marca} ${p.marcador}`));
  resumen.appendChild(equipos);

  resumen.appendChild(barras(p.pct, p.favorito));

  const propuesta = crear('div', `propuesta ${p.tipo}`);
  propuesta.appendChild(crear('span', null, p.propuesta));
  propuesta.appendChild(crear('span', 'reparto', p.reparto_texto));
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
  tarjeta.appendChild(detallePartido(p));
  return tarjeta;
}

function fila(que, valor) {
  const caja = crear('div', 'dato');
  caja.appendChild(crear('span', 'que', que));
  caja.appendChild(crear('span', 'valor', valor));
  return caja;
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
    const linea = crear('div', 'dato');
    linea.appendChild(crear('span', 'que', 'Últimos'));
    const valor = crear('span', 'valor');
    valor.appendChild(chips);
    linea.appendChild(valor);
    caja.appendChild(linea);
  }
  if (equipo.goleadores && equipo.goleadores.length) {
    const chips = crear('div', 'chips');
    equipo.goleadores.forEach(g =>
      chips.appendChild(crear('span', 'chip' + (g.baja ? ' baja' : ''), (g.baja ? '🩹 ' : '') + g.texto))
    );
    const linea = crear('div', 'dato');
    linea.appendChild(crear('span', 'que', 'Goleadores'));
    const valor = crear('span', 'valor');
    valor.appendChild(chips);
    linea.appendChild(valor);
    caja.appendChild(linea);
  }
  if (equipo.cansancio) caja.appendChild(fila('Cansancio', equipo.cansancio));
  if (equipo.aviso) {
    const linea = crear('div', 'dato');
    linea.appendChild(crear('span', 'que', 'Aviso'));
    const valor = crear('span', 'valor');
    valor.appendChild(crear('span', 'chip aviso', `⚠ ${equipo.aviso}`));
    linea.appendChild(valor);
    caja.appendChild(linea);
  }
  return caja;
}

function detallePartido(p) {
  const d = p.detalle;
  const caja = crear('div', 'detalle');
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
    caja.appendChild(fila('Sin bajas', d.sin_bajas.map(x => x.toFixed(1).replace('.', ',')).join(' / ') + ' %'));
  }
  if (d.recalibracion) {
    caja.appendChild(fila('Antes de recalibrar',
      d.recalibracion.antes.map(x => x.toFixed(1).replace('.', ',')).join(' / ') + ' %'));
  }
  caja.appendChild(fila('Base de la liga',
    `${d.base.pct.map(x => x.toFixed(1).replace('.', ',')).join(' / ')} % · ${d.base.partidos} partidos`));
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

// ---------------------------------------------------------------- pestañas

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

cargar();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { scope: './' }));
}
