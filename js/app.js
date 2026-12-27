// La app pinta lo que trae datos.json, que escribe el panel de escritorio con el botón
// "📲 Publicar en el móvil".
//
// Lo único que se calcula aquí es el efecto de las bajas: marco los goleadores que no juegan
// y modelo.js rehace la cuenta con la misma fórmula que el PC (porcentajes, propuesta y 💡X).
// Los números (pesos, umbrales, lo que pesan las bajas, reglas de la X) salen de
// datos.json → modelo: aquí no hay ninguno escrito. Todo lo demás llega hecho.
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
const HORAS_VIEJAS = 24;   // datos del PC más antiguos que esto: se avisa
const GUARDADAS = 'toto1x2-bajas';
const BOLETO_ELEGIDO = 'toto1x2-boleto';
let DATOS = null;
let VISTA = 'toto';   // toto | todos
let BOLETO = 'actual';   // actual | siguiente: qué boleto se está viendo
try { BOLETO = localStorage.getItem('toto1x2-boleto') || 'actual'; } catch (e) { /* privado */ }
let BAJAS = {};       // { clave del partido: { local: [...], visitante: [...] } }

// ---------------------------------------------------------------- qué boleto se ve

// Desde la versión 6, datos.json trae los dos boletos. Con datos de antes solo viene uno, y
// se arma aquí con lo que había suelto para que la app siga funcionando igual.
function boletos() {
  if (DATOS && Array.isArray(DATOS.boletos) && DATOS.boletos.length) return DATOS.boletos;
  if (!DATOS) return [];
  return [{
    clave: 'actual', nombre: '🎫 Toto actual', jornada: DATOS.jornada || '',
    titulo: DATOS.titulo || '', avisos: DATOS.avisos || [], partidos: DATOS.partidos || []
  }];
}

function boleto() {
  const todos = boletos();
  return todos.find(b => b.clave === BOLETO) || todos[0] || {
    clave: 'actual', nombre: '🎫 Toto actual', jornada: '', titulo: '', avisos: [], partidos: []
  };
}

function elegirBoleto(clave) {
  if (clave === BOLETO) return;
  BOLETO = clave;
  try { localStorage.setItem(BOLETO_ELEGIDO, clave); } catch (e) { /* modo privado */ }
  BAJAS = leerBajas();          // cada boleto tiene las suyas, guardadas por su jornada
  pintarTodo();
}

function pintarSelectorBoletos() {
  const caja = $('#boletos');
  const todos = boletos();
  caja.hidden = todos.length < 2;
  caja.textContent = '';
  if (todos.length < 2) return;
  todos.forEach(b => {
    const boton = crear('button', b.clave === BOLETO ? 'activa' : null, b.nombre);
    boton.addEventListener('click', () => elegirBoleto(b.clave));
    caja.appendChild(boton);
  });
}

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
  if (!boletos().some(b => b.clave === BOLETO)) BOLETO = 'actual';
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

// Cuántas horas hace que el PC bajó los datos. null si no se sabe.
function horasDesde(iso) {
  if (!iso) return null;
  const cuando = new Date(iso);
  if (isNaN(cuando)) return null;
  return (Date.now() - cuando.getTime()) / 3600000;
}

// La línea de la cabecera: la fecha de los datos, la de la última actualización del PC
// y, si eso fue hace más de un día, el aviso de que lo que se ve ya tiene tiempo.
function textoDeLaFecha() {
  let texto = `Datos del ${fechaDeLosDatos(DATOS.generado)} · ${DATOS.temporada}`;
  if (DATOS.actualizado) {
    texto += ` · PC ${fechaDeLosDatos(DATOS.actualizado)}`;
  }
  const horas = horasDesde(DATOS.actualizado);
  if (horas !== null && horas > HORAS_VIEJAS) {
    const dias = Math.floor(horas / 24);
    texto += dias >= 2
      ? ` · ⚠ datos de hace ${dias} días`
      : ' · ⚠ datos de hace más de un día';
  }
  return texto;
}

function pintarTodo() {
  // los interruptores de las reglas que manda el PC (estado_reglas, datos.json v11)
  if (window.Modelo && DATOS && DATOS.modelo) {
    window.Modelo.aplicarEstadoReglas(DATOS.modelo, DATOS.estado_reglas);
  }
  const horas = horasDesde(DATOS.actualizado);
  $('#cuando').textContent = textoDeLaFecha();
  $('#cuando').classList.toggle('viejos', horas !== null && horas > HORAS_VIEJAS);
  pintarSelectorBoletos();
  $('#pie').textContent = `${DATOS.ligas.length} ligas · ${boleto().titulo || ''}`
    + (DATOS.lesionados_cuando ? ` · 🏥 bajas del ${fechaDeLosDatos(DATOS.lesionados_cuando)}` : '');
  pintarAvisos();
  pintarCambios();
  pintarPartidos();
  pintarAciertos();
}

// El estado de las reglas (estado_reglas.py del PC): la misma tabla que «ⓘ Cambios» del PC
function pintarEstadoReglas() {
  const caja = $('#estado-reglas');
  if (!caja) return;
  caja.textContent = '';
  const e = DATOS && DATOS.estado_reglas;
  if (!e || !window.Modelo) return;
  const temp = t => `${t}/${String(t + 1).slice(-2)}`;
  const td = temp(e.temporada_decide), tc = temp(e.temporada_consulta);
  const tol = e.tolerancia || {};
  caja.appendChild(crear('p', null, e.fecha
    ? `Estado de las reglas (medido el ${e.fecha}). Decide solo ${td}: una regla sigue encendida mientras no reste más que max(${tol.aciertos}, ${tol.pct_afectados} % de los partidos afectados) aciertos con ella frente a sin ella (9 ligas, J6+, solo con datos anteriores). ${tc} se enseña como consulta y no decide.`
    : 'Estado de las reglas: aún no se ha medido en el PC.'));
  const tabla = crear('table', 'tabla-reglas');
  const fila = (celdas, etiqueta) => {
    const tr = crear('tr');
    celdas.forEach(([texto, clase, extra]) => {
      const c = crear(etiqueta, clase, texto);
      if (extra) Object.keys(extra).forEach(k => c.setAttribute(k, extra[k]));
      tr.appendChild(c);
    });
    tabla.appendChild(tr);
  };
  fila([['Regla', null, { rowspan: 2 }], ['Estado', null, { rowspan: 2 }],
    [td, null, { colspan: 3 }], ['Tol.', null, { rowspan: 2 }],
    [`${tc} (consulta)`, 'consulta', { colspan: 3 }]], 'th');
  fila([['Con'], ['Sin'], ['Neto'], ['Con', 'consulta'], ['Sin', 'consulta'],
    ['Neto', 'consulta']], 'th');
  window.Modelo.filasReglas(e).forEach(f => fila([[f.regla], [f.estado, f.estado], [f.con],
    [f.sin], [f.neto], [f.tolerancia], [f.consulta_con, 'consulta'],
    [f.consulta_sin, 'consulta'], [f.consulta_neto, 'consulta']], 'td'));
  // la fila de la jugada (triples igualados): debajo de la P(≥12), las filas con 12/11/10 reales
  window.Modelo.filasReglas(e).forEach((f, i) => {
    if (f.metrica !== 'jugada') return;
    const celdas = tabla.querySelectorAll('tr')[i + 2].children;
    celdas[0].appendChild(crear('small', 'suave', ' (P(≥12) de la jugada de 24 filas)'));
    [[2, f.reales_con], [3, f.reales_sin]].forEach(([k, texto]) => {
      celdas[k].appendChild(crear('br'));
      celdas[k].appendChild(crear('small', 'suave', `12/11/10: ${texto}`));
    });
  });
  caja.appendChild(tabla);
  (e.reglas || []).filter(r => r.metrica === 'jugada').forEach(r => {
    const j = r.jugada || {};
    const a = j.aciertos;
    const mercado = r.clave === 'mercado_triple_x';
    caja.appendChild(crear('p', null, r.nombre
      + (mercado ? ' (un 1X o X2 con el favorito del mercado en el otro signo pasa a 1X2) se mide como los triples igualados, por la jugada'
        : ' no se mide por aciertos sueltos (un triple siempre acierta) sino por la jugada')
      + ': P(≥12) media de las 24 filas «Mejores filas con mi reparto» del selector'
      + (j.config_texto ? ` (${j.config_texto}) en las ${j.n} jornadas del Toto de ${td} con resultado` : '')
      + (mercado ? ' (con el ⚠ mercado del consenso de cierre de toto_odds, solo capturas anteriores)' : '')
      + `, con la regla frente a sin ella; se apaga sola si baja más de ${window.Modelo.ppTexto(r.tolerancia_pp, false, 2)} pp.`
      + (mercado && a ? ` Aciertos sueltos: ${a.con} con, ${a.sin} sin; ${a.afectados} partidos afectados.` : '')));
  });
  // la medida del umbral de «⚠ mercado» (herramientas/medir_umbral_mercado.py del PC)
  const um = e.umbral_mercado;
  if (um) {
    caja.appendChild(crear('p', null, `Umbral de «⚠ mercado» (medido el ${um.fecha}; jornadas del Toto cerradas de ${td}, J6+, ${um.partidos} partidos, solo datos anteriores): elegido ${window.Modelo.numeroTexto(um.elegido)} pp (${um.motivo}).`));
    const t = crear('table', 'tabla-reglas');
    const tr = crear('tr');
    ['Umbral', 'Avisos', 'Cambian', 'Aciertos sin', 'Con', 'Neto', 'Columnas sin', 'Con']
      .forEach(x => tr.appendChild(crear('th', null, x)));
    t.appendChild(tr);
    window.Modelo.filasUmbralMercado(um).forEach(f => {
      const fila = crear('tr', f.elegido || null);
      [f.umbral + (f.elegido ? ' ⟵' : ''), f.avisos, f.cambian, f.sin, f.con, f.neto,
        f.columnas_sin, f.columnas_con].forEach(x => fila.appendChild(crear('td', null, x)));
      t.appendChild(fila);
    });
    caja.appendChild(t);
  }
  const avisos = e.avisos || [];
  caja.appendChild(crear('p', null, avisos.length ? 'Avisos:' : 'Sin avisos.'));
  if (avisos.length) {
    const ul = crear('ul', 'avisos-reglas');
    avisos.forEach(a => ul.appendChild(crear('li', null, a.texto)));
    caja.appendChild(ul);
  }
}

// Los factores de las bajas en uso: el PC los recalcula en cada actualización (con tope)
function pintarCambios() {
  pintarEstadoReglas();
  const m = DATOS.modelo;
  const caja = $('#cambios-factores');
  if (!caja) return;
  const coma = v => v.toFixed(2).replace('.', ',');
  caja.textContent = m && m.factor_sustitucion !== undefined
    ? `Factores en uso: sustitución ${coma(m.factor_sustitucion)} y duda ${coma(m.factor_duda === undefined ? 0.5 : m.factor_duda)} (se recalculan en cada actualización del PC; el de sustitución sin freno, entre 0 y 0,30). Si faltan a la vez 2 o más de los 3 máximos goleadores de un equipo, cuentan enteros (nadie los suple).`
    : '';
}

function pintarAvisos() {
  const avisos = boleto().avisos || [];
  const caja = $('#avisos');
  caja.hidden = avisos.length === 0;
  const lista = $('#lista-avisos');
  lista.textContent = '';
  avisos.forEach(a => lista.appendChild(crear('li', null, a)));
  caja.querySelector('summary').textContent = `⚠ ${avisos.length} aviso${avisos.length === 1 ? '' : 's'}`;
}

// ---------------------------------------------------------------- bajas guardadas

// Se guardan por jornada, una caja por boleto: lo que marcas en el de la semana que viene no
// se mezcla con lo de hoy, y cuando ese boleto deja de publicarse sus bajas se van solas.
function cajaDeBajas() {
  try {
    const crudo = JSON.parse(localStorage.getItem(GUARDADAS) || '{}');
    if (crudo && crudo.jornadas) return crudo.jornadas;
    // formato viejo: { jornada, partidos }. Se trae tal cual, que no se pierda nada.
    if (crudo && crudo.jornada) return { [crudo.jornada]: crudo.partidos || {} };
  } catch (e) { /* ilegible: se empieza de cero */ }
  return {};
}

function leerBajas() {
  const jornada = boleto().jornada || '';
  return cajaDeBajas()[jornada] || {};
}

function guardarBajas() {
  try {
    const jornadas = cajaDeBajas();
    jornadas[boleto().jornada || ''] = BAJAS;
    // solo se guardan las jornadas que siguen publicadas, para no ir acumulando
    const vivas = new Set(boletos().map(b => b.jornada || ''));
    Object.keys(jornadas).forEach(j => { if (!vivas.has(j)) delete jornadas[j]; });
    localStorage.setItem(GUARDADAS, JSON.stringify({ jornadas }));
  } catch (e) {
    // sin sitio o en modo privado: se queda solo en esta sesión, y no pasa nada
  }
}

const pctEfecto = x => `${(x * 100).toFixed(1).replace('.', ',').replace('-', '−')} %`;

// «fuera desde 17/10 · 7 partidos sin él de 14 · efecto −5,5 % (completo sería −11 %)»
function textoEfecto(b) {
  const partes = [];
  if (b.desde_fecha) {
    const f = new Date(b.desde_fecha);
    if (!isNaN(f)) {
      partes.push(`fuera desde ${String(f.getDate()).padStart(2, '0')}/${String(f.getMonth() + 1).padStart(2, '0')}`);
    }
  }
  if (window.Modelo && DATOS.modelo && !partes.length && DATOS.modelo.duracion_activa) {
    if (!window.Modelo.sabeCuanto(b)) partes.push(`sin fecha: cuenta ${pesoSinFechaTexto()}`);
    else if (b.nueva) partes.push('🆕 recién caída: cuenta entera');
  }
  if (b.partidos_sin && b.partidos_equipo) {
    partes.push(`${b.partidos_sin} ${b.partidos_sin === 1 ? 'partido' : 'partidos'} sin él de ${b.partidos_equipo}`);
  }
  if (window.Modelo && DATOS.modelo) {
    const e = window.Modelo.efectoDeBaja(b, DATOS.modelo);
    partes.push(Math.abs(e.entero - e.aplicado) > 1e-9
      ? `efecto ${pctEfecto(e.aplicado)} (completo sería ${pctEfecto(e.entero)})`
      : `efecto ${pctEfecto(e.aplicado)}`);
  }
  return partes.join(' · ');
}

// «la mitad» con peso_sin_fecha 0,5 (como dice el PC); si no, el porcentaje.
function pesoSinFechaTexto() {
  const peso = DATOS.modelo.peso_sin_fecha === undefined ? 1 : DATOS.modelo.peso_sin_fecha;
  if (Math.abs(peso - 0.5) < 1e-9) return 'la mitad';
  if (peso >= 1) return 'entera';
  return `el ${Math.round(peso * 100)} %`;
}

const clavePartido = p => `${p.liga}|${p.local}|${p.visitante}`;

// Las bajas que vienen del PC (lesionados y sancionados ya aplicados allí).
function bajasDelPC(p) {
  const b = (p.recalculo && p.recalculo.bajas) || {};
  return { local: (b.local || []).slice(), visitante: (b.visitante || []).slice() };
}

// ¿He tocado yo este partido? Entonces manda mi lista entera.
function tocadoPorMi(p) {
  return Object.prototype.hasOwnProperty.call(BAJAS, clavePartido(p));
}

// Las bajas que valen ahora mismo: las mías si he tocado algo, si no las del PC.
function bajasDe(p) {
  return tocadoPorMi(p) ? BAJAS[clavePartido(p)] : bajasDelPC(p);
}

const activas = lista => (lista || []).filter(b => !b.quitada);

// Lo que modelo.js necesita saber del partido para hacer lo mismo que el PC: la jornada (sin
// fijos ni 💡X antes de tiempo), la liga, la 💡X que ya trae y si la propuesta la cambié a
// mano en el PC (con los signos elegidos, o solo el tipo: como modelo.respetando).
function forzadosDe(p) {
  return p.forzada && p.signos_a_mano !== false ? p.signos : null;
}

function infoDe(p) {
  return {
    jornada: p.jornada,
    liga: p.liga,
    local: p.local,
    visitante: p.visitante,
    tipoForzado: p.forzada && p.signos_a_mano === false ? p.tipo : null,
    sugerencias: p.sugerencias_x || []
  };
}

function calcularCon(p, bajas) {
  return window.Modelo.conBajas(p.recalculo, DATOS.modelo, {
    local: activas(bajas.local),
    visitante: activas(bajas.visitante)
  }, forzadosDe(p), infoDe(p));
}

// Los porcentajes con MIS cambios. null = vale lo que ya calculó el PC.
function recalculado(p) {
  if (!tocadoPorMi(p) || !p.recalculo || !DATOS.modelo || !window.Modelo) return null;
  try {
    return calcularCon(p, BAJAS[clavePartido(p)]);
  } catch (e) {
    return null;
  }
}

// Las 💡X que valen ahora: las rehechas con mis bajas o, si no he tocado nada, las del PC.
function sugerenciasDe(p, nuevo) {
  return nuevo ? (nuevo.sugerencias || []) : (p.sugerencias_x || []);
}

function lineaSugerencia(s) {
  return `💡${s.signos.join('')} · ${s.texto}`;
}

function hayAlgunaBaja() {
  return Object.keys(BAJAS).length > 0;
}

function comoSeLlama(b) {
  return `${b.nombre}${b.duda ? ' (en duda)' : ''}${b.nueva ? ' 🆕' : ''}`;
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
  if (nuevo) cabecera.appendChild(crear('span', 'chip baja', '✍ con mis bajas'));
  // las reglas que cambiaron la propuesta del modelo (la X en los 12, triple que pasa a doble,
  // ⚠ mercado); pueden ser dos juntas: "triples_igualados+mercado"
  const regla = nuevo ? nuevo.propuesta.regla : p.regla;
  String(regla || '').split('+').filter(Boolean).forEach(r => {
    cabecera.appendChild(crear('span', 'chip' + (r === 'mercado' ? ' aviso' : ''),
      CHIP_REGLA[r] || r));
  });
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
      `con las del PC: ${p.pct.map(coma).join(' / ')} · ${p.propuesta}`));
  }

  const propuesta = crear('div', `propuesta ${tipo}`);
  propuesta.appendChild(crear('span', null, etiqueta));
  if (p.forzada) {
    const mia = crear('span', 'mia', '\u270d');
    mia.title = 'Esta propuesta la cambiaste tu en el PC: no es la que dice el modelo.';
    propuesta.appendChild(mia);
  }
  propuesta.appendChild(crear('span', 'reparto', reparto));
  resumen.appendChild(propuesta);

  // 💡X: solo un aviso, la propuesta no cambia (el porqué está en el detalle)
  sugerenciasDe(p, nuevo).forEach(s => resumen.appendChild(crear('div', 'sugerencia', lineaSugerencia(s))));

  const marcas = [];
  const esDudoso = nuevo && nuevo.dudoso !== undefined ? nuevo.dudoso : p.dudoso;
  if (esDudoso) marcas.push('⚠ doble dudoso');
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
  if (equipo.aviso || equipo.sede_extrema) {
    const chips = crear('div', 'chips');
    if (equipo.aviso) chips.appendChild(crear('span', 'chip aviso', `⚠ ${equipo.aviso}`));
    if (equipo.sede_extrema) {
      // racha rara en su sede: el modelo la suaviza con el encogimiento, así que solo se avisa
      const chip = crear('span', 'chip aviso', equipo.sede_extrema);
      chip.title = 'El modelo mezcla esos números con la media de la liga, así que el '
        + 'porcentaje sale más suave que la racha. Es solo un aviso: la propuesta no cambia.';
      chips.appendChild(chip);
    }
    caja.appendChild(filaConChips('Aviso', chips));
  }
  return caja;
}

const CHIP_REGLA = {
  x_dobles: '⚖ regla de la X',
  triples_igualados: '✂ triple → doble (no igualados)',
  mercado: '⚠ mercado'
};

// El «🔍 ¿Por qué?» del PC (vista.texto_regla): solo lleva <b> y <br>; se pinta sin innerHTML.
function textoPorQue(html) {
  const caja = crear('div', 'por-que');
  String(html || '').split('<br>').forEach(linea => {
    const parrafo = crear('p');
    let negrita = false;
    linea.split(/(<b>|<\/b>)/).forEach(trozo => {
      if (trozo === '<b>') { negrita = true; return; }
      if (trozo === '</b>') { negrita = false; return; }
      if (trozo) parrafo.appendChild(negrita ? crear('b', null, trozo) : document.createTextNode(trozo));
    });
    caja.appendChild(parrafo);
  });
  return caja;
}

function detallePartido(p, nuevo) {
  const d = p.detalle;
  const caja = crear('div', 'detalle');

  // 🔍 ¿Por qué?: la regla que cambió la propuesta (igual que en el PC; con mis bajas, rehecha)
  const porQue = nuevo ? nuevo.porQue : p.por_que;
  if (porQue) {
    caja.appendChild(crear('h3', null, '🔍 ¿Por qué?' + (nuevo ? ' · con mis bajas' : '')));
    caja.appendChild(textoPorQue(porQue));
  }

  // ⚠ mercado / 📈 movimiento: los manda toto_odds y el PC los enseña igual en su detalle.
  // No cambian el %; el ⚠ mercado sí puede cambiar la propuesta (regla «⚠ mercado», arriba)
  const mercado = p.avisos_mercado || [];
  if (mercado.length) {
    const chips = crear('div', 'chips');
    mercado.forEach(texto => chips.appendChild(crear('span', 'chip aviso', texto)));
    caja.appendChild(filaConChips('Mercado', chips));
    caja.appendChild(crear('div', 'suave', 'de toto_odds: solo avisa, no cambia el %'));
  }

  const sugerencias = sugerenciasDe(p, nuevo);
  if (sugerencias.length) {
    const ayuda = crear('div', 'ayuda-sugerencia');
    ayuda.appendChild(crear('h3', null,
      `💡 Sugerencia de X (no cambia la propuesta)${nuevo ? ' · con mis bajas' : ''}`));
    sugerencias.forEach(s => ayuda.appendChild(crear('p', null, `• ${s.texto}. ${s.ayuda || ''}`)));
    caja.appendChild(ayuda);
  }

  if (p.recalculo && DATOS.modelo) {
    const boton = crear('button', 'boton-bajas', '🩹 Bajas: quién no juega');
    boton.addEventListener('click', () => abrirBajas(p));
    caja.appendChild(boton);
    const puestas = bajasDe(p);
    const nombres = []
      .concat(activas(puestas.local).map(b => `${p.local}: ${b.nombre}${b.duda ? ' ❓' : ''}${b.nueva ? ' 🆕' : ''} (${pctTexto(b.parte)})`))
      .concat(activas(puestas.visitante).map(b => `${p.visitante}: ${b.nombre}${b.duda ? ' ❓' : ''}${b.nueva ? ' 🆕' : ''} (${pctTexto(b.parte)})`));
    if (nombres.length) {
      caja.appendChild(fila(tocadoPorMi(p) ? '✍ Mis bajas' : 'Bajas (del PC)', nombres.join(' · ')));
      const detalles = crear('div', 'chips');
      [['local', p.local], ['visitante', p.visitante]].forEach(([lado, equipo]) => {
        activas(puestas[lado]).forEach(b => {
          const texto = textoEfecto(b);
          if (texto) detalles.appendChild(crear('span', 'chip baja', `${b.duda ? '❓' : '🩹'} ${b.nombre}: ${texto}`));
        });
      });
      if (detalles.childNodes.length) caja.appendChild(detalles);
    }
    if (nuevo) {
      caja.appendChild(fila('Con mis bajas',
        `${nuevo.pct.map(coma).join(' / ')} % · ${nuevo.propuesta.etiqueta}`));
      caja.appendChild(fila('Goles esperados ahora',
        `local ${nuevo.lam[0].toFixed(2)} · visitante ${nuevo.lam[1].toFixed(2)}`));
    }
  }

  // las bajas que manda el PC (datos.json v16, en español), igual que en su detalle: una línea por
  // equipo y, al tocarla, la lista con un jugador por línea (Modelo.lineaBajas)
  const les = p.lesionados || {};
  const efectos = les.efecto || {};
  caja.appendChild(crear('h3', null, '🏥 Bajas'));
  [['local', p.local], ['visitante', p.visitante]].forEach(([lado, equipo]) => {
    const lista = les[lado] || [];
    const linea = window.Modelo.lineaBajas(equipo, lista, efectos[lado] || 0, les.consultado);
    if (!lista.length) { caja.appendChild(crear('p', 'suave', linea)); return; }
    const plegable = crear('details', 'bajas-equipo');
    plegable.appendChild(crear('summary', null, linea));
    lista.forEach(i => plegable.appendChild(crear('div', 'baja-linea', window.Modelo.lineaJugadorBaja(i))));
    caja.appendChild(plegable);
  });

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
  const todos = boleto().partidos || [];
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

function filaDeBaja(lado, datos, marcada, duda, nueva) {
  const linea = crear('label', 'goleador');
  const marca = crear('input');
  marca.type = 'checkbox';
  marca.className = 'no-juega';
  marca.dataset.lado = lado;
  marca.dataset.nombre = datos.nombre;
  marca.dataset.parte = datos.parte;
  marca.dataset.goles = datos.goles || 0;
  marca.dataset.sin = datos.partidos_sin || 0;
  marca.dataset.equipo = datos.partidos_equipo || 0;
  if (datos.desde_fecha) marca.dataset.desde = datos.desde_fecha;
  if (datos.a_mano) marca.dataset.mano = '1';
  if (datos.delPC) marca.dataset.pc = '1';
  if (datos.motivo) marca.dataset.motivo = datos.motivo;
  marca.checked = marcada;
  marca.addEventListener('change', previsualizar);
  linea.appendChild(marca);

  const quien = crear('span', 'quien');
  quien.appendChild(crear('b', null, datos.nombre));
  const detalle = [];
  if (datos.goles) detalle.push(`${datos.goles} ${datos.goles === 1 ? 'gol' : 'goles'}`);
  detalle.push(pctTexto(datos.parte));
  if (datos.motivo) detalle.push(datos.motivo);
  if (datos.desde) detalle.push(`lleva ${datos.desde}`);
  if (datos.a_mano) detalle.push('a mano');
  quien.appendChild(crear('div', 'suave', detalle.join(' · ')));
  linea.appendChild(quien);

  // segura o en duda: la duda cuenta la mitad
  const caja = crear('label', 'duda-caja');
  const esDuda = crear('input');
  esDuda.type = 'checkbox';
  esDuda.className = 'es-duda';
  esDuda.dataset.nombre = datos.nombre;
  esDuda.dataset.lado = lado;
  esDuda.checked = !!duda;
  esDuda.addEventListener('change', previsualizar);
  caja.appendChild(esDuda);
  caja.appendChild(crear('span', null, '❓ duda'));
  linea.appendChild(caja);

  // 🆕 recién caída o sancionada: cuenta entera. Sin esto, una lesión sin fecha cuenta
  // peso_sin_fecha (la mitad), como en el PC.
  linea.appendChild(casillaNueva(lado, datos.nombre, nueva, 'es-nueva'));

  // cuántos partidos lleva ya su equipo sin él: con eso el efecto baja
  const sin = crear('input');
  sin.type = 'number';
  sin.min = '0';
  sin.max = String(datos.partidos_equipo || 38);
  sin.className = 'sin-el';
  sin.title = 'Partidos que su equipo ya ha jugado sin él';
  sin.dataset.lado = lado;
  sin.dataset.nombre = datos.nombre;
  sin.value = datos.partidos_sin || 0;
  sin.addEventListener('input', previsualizar);
  linea.appendChild(sin);
  return linea;
}

function casillaNueva(lado, nombre, marcada, clase) {
  const caja = crear('label', 'duda-caja');
  caja.title = 'Recién caída o sancionada: cuenta entera. Una lesión sin fecha cuenta '
    + (DATOS && DATOS.modelo ? pesoSinFechaTexto() : 'la mitad') + '.';
  const casilla = crear('input');
  casilla.type = 'checkbox';
  casilla.className = clase;
  casilla.dataset.lado = lado;
  if (nombre !== undefined) casilla.dataset.nombre = nombre;
  casilla.checked = !!marcada;
  casilla.addEventListener('change', previsualizar);
  caja.appendChild(casilla);
  caja.appendChild(crear('span', null, '🆕'));
  return caja;
}

const partidosDe = (p, lado) => ((p.recalculo || {}).partidos || {})[lado] || 0;

function listaDeGoleadores(p, lado) {
  const equipo = lado === 'local' ? p.local : p.visitante;
  const goleadores = (p.recalculo.goleadores || {})[lado] || [];
  const puestas = (bajasDe(p) || {})[lado] || [];
  const puesta = nombre => puestas.find(b => b.nombre === nombre);
  const caja = crear('div', 'equipo-bajas');
  caja.appendChild(crear('h3', null, `${lado === 'local' ? '🏠' : '✈'} ${equipo}`));

  if (!goleadores.length && !puestas.length) {
    caja.appendChild(crear('p', 'suave', 'Esta liga no trae goleadores: escribe el nombre y su % abajo.'));
  }

  const yaPuestos = [];
  goleadores.forEach(g => {
    const b = puesta(g.nombre);
    if (b) yaPuestos.push(g.nombre);
    caja.appendChild(filaDeBaja(
      lado,
      { nombre: g.nombre, parte: (b && b.parte) || g.parte, goles: g.goles,
        motivo: b && b.motivo, desde: b && b.desde, delPC: !!b,
        desde_fecha: b && b.desde_fecha, partidos_sin: b && b.partidos_sin,
        partidos_equipo: (b && b.partidos_equipo) || partidosDe(p, lado) },
      !!b && !b.quitada,
      !!(b && b.duda),
      !!(b && b.nueva)
    ));
  });
  // las que no están entre los goleadores de la lista (escritas a mano o del PC)
  puestas.filter(b => yaPuestos.indexOf(b.nombre) < 0).forEach(b => {
    caja.appendChild(filaDeBaja(
      lado,
      { nombre: b.nombre, parte: b.parte, goles: b.goles, motivo: b.motivo,
        desde: b.desde, a_mano: b.a_mano, delPC: true,
        desde_fecha: b.desde_fecha, partidos_sin: b.partidos_sin,
        partidos_equipo: b.partidos_equipo || partidosDe(p, lado) },
      !b.quitada,
      !!b.duda,
      !!b.nueva
    ));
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
  const duda = crear('label', 'duda-caja');
  const esDuda = crear('input');
  esDuda.type = 'checkbox';
  esDuda.className = 'duda-mano';
  esDuda.dataset.lado = lado;
  duda.appendChild(esDuda);
  duda.appendChild(crear('span', null, '❓'));
  mano.appendChild(nombre);
  mano.appendChild(parte);
  mano.appendChild(duda);
  mano.appendChild(casillaNueva(lado, undefined, false, 'nueva-mano'));
  caja.appendChild(mano);
  return caja;
}

// Lo que hay marcado ahora mismo en el diálogo. Las del PC que desmarco salen como
// `quitada`, para que el PC sepa que ese ya juega y no las vuelva a meter.
function loMarcado() {
  const salida = { local: [], visitante: [] };
  const cuerpo = $('#cuerpo-bajas');
  const dudaDe = (lado, nombre) => {
    const c = cuerpo.querySelector(
      `.es-duda[data-lado="${lado}"][data-nombre="${CSS.escape(nombre)}"]`);
    return !!(c && c.checked);
  };
  const nuevaDe = (lado, nombre) => {
    const c = cuerpo.querySelector(
      `.es-nueva[data-lado="${lado}"][data-nombre="${CSS.escape(nombre)}"]`);
    return !!(c && c.checked);
  };
  const sinDe = (lado, nombre) => {
    const c = cuerpo.querySelector(
      `.sin-el[data-lado="${lado}"][data-nombre="${CSS.escape(nombre)}"]`);
    return c ? c.value : 0;
  };
  cuerpo.querySelectorAll('input.no-juega').forEach(marca => {
    const lado = marca.dataset.lado;
    const nombre = marca.dataset.nombre;
    const base = {
      nombre,
      parte: parseFloat(marca.dataset.parte) || 0,
      goles: parseInt(marca.dataset.goles, 10) || 0,
      a_mano: marca.dataset.mano === '1',
      motivo: marca.dataset.motivo || '',
      duda: dudaDe(lado, nombre),
      nueva: nuevaDe(lado, nombre),
      desde_fecha: marca.dataset.desde || '',
      partidos_sin: parseInt(sinDe(lado, nombre), 10) || 0,
      partidos_equipo: parseInt(marca.dataset.equipo, 10) || 0
    };
    if (marca.checked) {
      salida[lado].push(base);
    } else if (marca.dataset.pc === '1') {
      salida[lado].push(Object.assign({}, base, { quitada: true, duda: false, nueva: false }));
    }
  });
  cuerpo.querySelectorAll('.nombre-mano').forEach(campo => {
    const lado = campo.dataset.lado;
    const nombre = (campo.value || '').trim();
    const caja = campo.parentElement.querySelector('.parte-mano');
    const duda = campo.parentElement.querySelector('.duda-mano');
    const nueva = campo.parentElement.querySelector('.nueva-mano');
    const pct = parseFloat((caja.value || '').replace(',', '.'));
    if (!nombre || !(pct > 0)) return;
    salida[lado].push({
      nombre, parte: Math.min(pct / 100, 1), goles: 0, a_mano: true,
      duda: !!(duda && duda.checked),
      nueva: !!(nueva && nueva.checked)
    });
  });
  return salida;
}

function previsualizar() {
  const p = PARTIDO_ABIERTO;
  if (!p) return;
  const marcadas = loMarcado();
  const puestas = { local: activas(marcadas.local), visitante: activas(marcadas.visitante) };
  const hay = puestas.local.length || puestas.visitante.length;
  const caja = $('#efecto-bajas');
  const delPC = `Como está ahora: ${p.pct.map(coma).join(' / ')} % · ${p.propuesta}`;
  caja.textContent = '';
  caja.appendChild(crear('div', 'suave', delPC));
  if (!hay) {
    caja.appendChild(crear('div', 'fuerte', 'Sin ninguna baja: se recalcula al aplicar.'));
  }
  const nuevo = calcularCon(p, puestas);
  caja.appendChild(crear('div', 'fuerte',
    `✍ Con estas: ${nuevo.pct.map(coma).join(' / ')} % · ${nuevo.propuesta.etiqueta}`));
  (nuevo.sugerencias || []).forEach(s => caja.appendChild(crear('div', 'sugerencia', lineaSugerencia(s))));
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
  if (igualQueElPC(p, marcadas)) {
    delete BAJAS[clavePartido(p)];      // no he cambiado nada: manda el PC
  } else {
    BAJAS[clavePartido(p)] = marcadas;
  }
  guardarBajas();
  cerrarBajas();
  pintarPartidos();
}

// ¿Lo marcado es exactamente lo que mandó el PC?
function igualQueElPC(p, marcadas) {
  const firma = lista => activas(lista)
    .map(b => `${b.nombre}|${(b.parte || 0).toFixed(4)}|${b.duda ? 1 : 0}|${b.nueva ? 1 : 0}`
      + `|${b.partidos_sin || 0}`)
    .sort().join(';');
  const pc = bajasDelPC(p);
  return firma(marcadas.local) === firma(pc.local)
      && firma(marcadas.visitante) === firma(pc.visitante);
}

// Vuelve a lo que dice el PC (deshace mis cambios en este partido).
function quitarDelDialogo() {
  const p = PARTIDO_ABIERTO;
  if (!p) return;
  delete BAJAS[clavePartido(p)];
  guardarBajas();
  cerrarBajas();
  pintarPartidos();
}

// ---------------------------------------------------------------- enviar las bajas al PC

// Una línea por baja: liga | local | visitante | L o V | jugador | % de goles [| estado].
// El 7.º campo (importar_bajas.py del PC): «quitada», «duda», «nueva» (🆕, cuenta entera) y
// «sancion» (una sanción también cuenta entera), separados por espacios.
// Solo van los partidos que he tocado yo: lo demás ya lo sabe el PC.
function textoDeLasBajas() {
  const lineas = [`TOTO-BAJAS 1`, `jornada: ${boleto().jornada || ''}`];
  (boleto().partidos || []).forEach(p => {
    if (!tocadoPorMi(p)) return;
    const suyas = BAJAS[clavePartido(p)];
    [['L', suyas.local], ['V', suyas.visitante]].forEach(([lado, lista]) => {
      (lista || []).forEach(b => {
        const marcas = b.quitada ? ['quitada'] : [
          b.duda ? 'duda' : '',
          b.nueva ? 'nueva' : '',
          window.Modelo && window.Modelo.esSancion(b) ? 'sancion' : ''
        ].filter(Boolean);
        const estado = marcas.length ? ` | ${marcas.join(' ')}` : '';
        lineas.push(
          `${p.liga} | ${p.local} | ${p.visitante} | ${lado} | ${b.nombre} | ` +
          `${(b.parte * 100).toFixed(2)}${estado}`);
      });
    });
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

// El acierto del triple es siempre 100 % (cubre los tres signos): se cuenta cuántos
// hubo y en cuántos habría bastado un doble, y el reparto por boleto.
function cifraTriples(detalle, acierto) {
  const caja = crear('div', 'cifra');
  const n = detalle ? detalle.n : (acierto ? acierto.propuestos : 0);
  caja.appendChild(crear('b', null, String(n)));
  let texto = `🎲 triple${n === 1 ? '' : 's'}`;
  if (detalle && n) {
    texto += ` · en ${detalle.con_doble} bastaba un doble`;
    const conTriples = (detalle.boletos || []).filter(b => b.triples);
    if (conTriples.length) {
      texto += ' · ' + conTriples.map(b => `${b.jornada} ${b.triples} (${b.con_doble})`).join(', ');
    }
  }
  caja.appendChild(crear('span', null, texto));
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
    cifras.appendChild(cifraTriples(r.triples_detalle, r.triples));
    tarjeta.appendChild(cifras);
    caja.appendChild(tarjeta);
  });

  const lineas = $('#lineas');
  lineas.textContent = '';
  const soloFallados = $('#solo-fallados') && $('#solo-fallados').checked;
  (datos.lineas || []).filter(l => !soloFallados || !l.acierta).forEach(l => {
    const fila = crear('div', 'linea ' + (l.acierta ? 'acierta' : 'falla'));
    // al tocarla, el detalle previo (se calcula ahora, con los resultados de datos.json)
    fila.addEventListener('click', () => abrirDetallePrevio(fila, l, datos));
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

// El detalle previo de un partido ya jugado (Modelo.detallePrevio, igual que el PC)
function abrirDetallePrevio(fila, linea, datos) {
  const siguiente = fila.nextElementSibling;
  if (siguiente && siguiente.classList.contains('detalle-previo')) { siguiente.remove(); return; }
  const caja = crear('div', 'detalle-previo');
  const textos = window.Modelo.detallePrevio(linea, datos);
  if (!textos) {
    caja.appendChild(crear('p', 'suave', 'Sin los resultados de esta liga en datos.json.'));
  } else {
    textos.forEach((t, i) => {
      const sangria = /^(En casa|Fuera|Total|Últimos)/.test(t);
      const p = crear('p', i === 0 ? 'titulo' : (sangria ? 'sangria' : null));
      // el «¿Por qué?» lo escribe el PC y lleva <b>; el resto, texto tal cual
      if (t.startsWith('🔍')) p.innerHTML = t; else p.textContent = t;
      caja.appendChild(p);
    });
  }
  fila.after(caja);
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
$('#solo-fallados').addEventListener('change', pintarAciertos);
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
