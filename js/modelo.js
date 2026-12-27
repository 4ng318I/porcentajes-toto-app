// El trocito de modelo que el móvil necesita para rehacer la cuenta cuando marco una baja.
//
// Es la MISMA fórmula que el panel del PC (src/porcentajes_bundesliga/modelo.py, bajas.py y
// empates.py), traducida tal cual. Aquí no se inventa nada: los goles esperados, los pesos,
// el rho de Dixon-Coles, los factores de recalibración, los umbrales, lo que pesan las bajas
// y las reglas de la 💡X llegan ya en datos.json (`modelo`). Nada de eso está escrito aquí.
//
//   1. una baja multiplica los goles que marca su equipo por (1 − su % × factor_sustitucion),
//      con la duda a la mitad, el tiempo que lleva fuera y la lesión sin fecha a peso_sin_fecha
//   2. entre todas las bajas de un equipo nunca se quita más de tope_bajas
//   3. con los goles esperados nuevos se rehace la fuente C (Poisson 0..max_goles)
//   4. se mezcla con las demás fuentes por sus pesos (un peso 0 no cuenta)
//   5. se aplica la recalibración por signo y, si está encendida, la X por igualdad
//   6. se mira qué propuesta sale con los umbrales (sin fijos antes de fijos_desde_jornada)
//   7. y qué sugerencias 💡X se cumplen con esos porcentajes
//
// Lo que encaja un equipo no se toca: una baja de goleador solo le quita goles a su equipo.

// Todo va dentro de su propio ambito: fuera solo se ve window.Modelo, asi nada de
// aqui choca con lo que declare app.js.
(function () {
'use strict';

const SIGNOS = ['1', 'X', '2'];
const VIAS = { fijo: 1, doble: 2, triple: 3 };
const TIPOS = ['fijo', 'doble', 'triple'];
// Lo mismo que Baja.es_sancion en el PC: una sanción siempre es de ahora y cuenta entera.
const SANCION = ['sanci', 'sperre', 'gesperrt', 'karte', 'suspen'];

function factorial(n) {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function poisson(lam, goles) {
  const l = Math.max(lam, 1e-9);
  return Math.exp(-l) * Math.pow(l, goles) / factorial(goles);
}

// La corrección de Dixon-Coles: solo toca 0-0, 0-1, 1-0 y 1-1.
function tau(gl, gv, lamL, lamV, rho) {
  if (rho === 0) return 1;
  if (gl === 0 && gv === 0) return 1 - lamL * lamV * rho;
  if (gl === 0 && gv === 1) return 1 + lamL * rho;
  if (gl === 1 && gv === 0) return 1 + lamV * rho;
  if (gl === 1 && gv === 1) return 1 - rho;
  return 1;
}

function normalizar(t) {
  const total = t[0] + t[1] + t[2];
  if (total <= 0) return [1 / 3, 1 / 3, 1 / 3];
  return [t[0] / total, t[1] / total, t[2] / total];
}

// Fuente C: suma todos los marcadores de 0 a maxGoles y reparte en 1, X y 2.
function fuenteC(lamL, lamV, maxGoles, rho) {
  const pL = [], pV = [];
  for (let g = 0; g <= maxGoles; g++) { pL.push(poisson(lamL, g)); pV.push(poisson(lamV, g)); }
  let p1 = 0, pX = 0, p2 = 0;
  for (let gl = 0; gl <= maxGoles; gl++) {
    for (let gv = 0; gv <= maxGoles; gv++) {
      const p = Math.max(pL[gl] * pV[gv] * tau(gl, gv, lamL, lamV, rho), 0);
      if (gl > gv) p1 += p; else if (gl === gv) pX += p; else p2 += p;
    }
  }
  return normalizar([p1, pX, p2]);
}

// Mezcla las fuentes por sus pesos (los de datos.json). Un peso 0 no entra y el resto se
// reparte dividiendo por la suma de los pesos que sí cuentan.
// `ordenFuentes` (modelo.fuentes) es el orden en que las suma el PC.
function combinar(fuentes, pesos, ordenFuentes) {
  let p1 = 0, pX = 0, p2 = 0, total = 0;
  const claves = (ordenFuentes || []).filter(c => fuentes[c])
    .concat(Object.keys(fuentes).filter(c => (ordenFuentes || []).indexOf(c) === -1));
  for (const clave of claves) {
    const peso = pesos[clave] || 0;
    if (peso <= 0) continue;
    const t = fuentes[clave];
    p1 += peso * t[0]; pX += peso * t[1]; p2 += peso * t[2];
    total += peso;
  }
  if (total <= 0) return [1 / 3, 1 / 3, 1 / 3];
  return normalizar([p1 / total, pX / total, p2 / total]);
}

// La recalibración final por signo. Con (1, 1, 1) no cambia nada.
function conFactores(t, factores) {
  if (!factores || factores.every(f => Math.abs(f - 1) < 1e-12)) return t;
  return normalizar([
    Math.max(t[0] * factores[0], 0),
    Math.max(t[1] * factores[1], 0),
    Math.max(t[2] * factores[2], 0)
  ]);
}

// La X por igualdad (Davidson), igual que empates.x_por_igualdad. Solo se usa si
// modelo.empates.x_por_igualdad está encendida; hoy está apagada.
function xPorIgualdad(t, nu) {
  const p1 = t[0], p2 = t[2];
  if (p1 + p2 <= 0 || !(nu > 0)) return t;
  const s = Math.sqrt(p1 * p2);
  const px = nu * s / (p1 + p2 + nu * s);
  const resto = (1 - px) / (p1 + p2);
  return [p1 * resto, px, p2 * resto];
}

// Los signos de más a menos probable; a igualdad, el orden 1, X, 2.
function orden(t) {
  return SIGNOS.slice().sort((a, b) => {
    const da = t[SIGNOS.indexOf(a)], db = t[SIGNOS.indexOf(b)];
    if (db !== da) return db - da;
    return SIGNOS.indexOf(a) - SIGNOS.indexOf(b);
  });
}

// Reparte 100 entre esos valores en enteros que suman 100 (por restos mayores).
function repartoEnteros(valores) {
  if (!valores.length) return [];
  const total = valores.reduce((a, b) => a + b, 0);
  if (total <= 0) {
    const base = Math.floor(100 / valores.length);
    const salida = valores.map(() => base);
    salida[0] += 100 - salida.reduce((a, b) => a + b, 0);
    return salida;
  }
  const exactos = valores.map(v => 100 * v / total);
  const enteros = exactos.map(x => Math.floor(x));
  const faltan = 100 - enteros.reduce((a, b) => a + b, 0);
  const idx = valores.map((_, i) => i).sort((i, j) => {
    const ri = exactos[i] - enteros[i], rj = exactos[j] - enteros[j];
    if (rj !== ri) return rj - ri;
    if (valores[j] !== valores[i]) return valores[j] - valores[i];
    return i - j;
  });
  for (let n = 0; n < faltan; n++) enteros[idx[n]] += 1;
  return enteros;
}

// fijo, doble o triple según los umbrales. Antes de umbrales.fijos_desde_jornada no hay
// fijos: lo que sería fijo sale doble (sin jornada no se aplica ese corte, como en el PC).
function tipoPropuesto(t, umbrales, jornada) {
  const o = orden(t);
  const favorito = t[SIGNOS.indexOf(o[0])] * 100;
  const tercero = t[SIGNOS.indexOf(o[2])] * 100;
  if (favorito >= umbrales.fijo_min_pct) {
    const desde = umbrales.fijos_desde_jornada;
    if (jornada !== undefined && jornada !== null && desde !== undefined && desde !== null
        && jornada < desde) {
      return 'doble';
    }
    return 'fijo';
  }
  if (favorito < umbrales.triple_max_favorito_pct && tercero >= umbrales.triple_min_tercero_pct) {
    return 'triple';
  }
  return 'doble';
}

// La regla de la X en los dobles 12 (modelo._regla_x_dobles del PC, 20-12-2026): si la X
// está a menos de regla_x_dobles_distx_max puntos del más débil de 1 y 2, se cambia el débil
// por la X (12 -> 1X o X2). Desde la jornada regla_x_dobles_desde_jornada; sin jornada, siempre.
// Medida en 9 ligas y dos temporadas: +52 aciertos netos sin añadir ninguna casilla.
// El umbral N de la regla (config.json "umbral_regla_x" del PC; antes regla_x_dobles_distx_max).
function umbralReglaX(umbrales) {
  const n = umbrales.umbral_regla_x;
  return n === undefined || n === null ? umbrales.regla_x_dobles_distx_max : n;
}

// `activa` (opcional): el doble que sale de un triple no igualado pasa por la regla con el
// interruptor de la ampliada, no con el de la regla de la X (como el PC, 21-12-2026)
function reglaXDobles(signos, t, umbrales, jornada, activa) {
  if (!umbrales) return signos;
  if (!(activa === undefined ? umbrales.regla_x_dobles_activa : activa)) return signos;
  if (signos.length !== 2 || signos.indexOf('1') === -1 || signos.indexOf('2') === -1) return signos;
  const desde = umbrales.regla_x_dobles_desde_jornada;
  if (jornada !== undefined && jornada !== null && desde !== undefined && desde !== null
      && jornada < desde) {
    return signos;
  }
  const p1 = t[0] * 100, pX = t[1] * 100, p2 = t[2] * 100;
  const debil = p1 <= p2 ? '1' : '2';
  if (Math.abs(pX - Math.min(p1, p2)) >= umbralReglaX(umbrales)) return signos;
  const quedan = signos.filter(s => s !== debil).concat(['X']);
  return orden(t).filter(s => quedan.indexOf(s) !== -1);
}

// Triple solo si están igualados de verdad (modelo._triple_igualado del PC, 20-12-2026):
// los tres % caben en triples_igualados_pct_max puntos y los puntos por partido de la
// temporada no se separan más de triples_igualados_ppg_max. `igualdad` = recalculo.igualdad
// ({local: [pj, v, e], visitante: [...]}); sin ella solo se mira el %.
function ppgDe(r) {
  return r && r[0] ? (3 * r[1] + r[2]) / r[0] : 0;
}

// Regla de la X ampliada (modelo._x_antes_del_segundo del PC, 21-12-2026): en un triple, la
// X va antes que el segundo signo si está a menos de umbral_regla_x de él (12X -> 1X2). Solo
// cambia el orden (y el del texto del reparto). A igualdad, la X. Interruptor regla_x_ampliada.
function xAntesDelSegundo(signos, t, umbrales, jornada) {
  if (!umbrales || !umbrales.regla_x_ampliada) return signos;
  if (signos.length !== 3 || signos[2] !== 'X') return signos;
  const desde = umbrales.regla_x_dobles_desde_jornada;
  if (jornada !== undefined && jornada !== null && desde !== undefined && desde !== null
      && jornada < desde) {
    return signos;
  }
  const segundo = signos[1];
  const distancia = Math.abs(t[1] * 100 - t[SIGNOS.indexOf(segundo)] * 100);
  if (distancia >= umbralReglaX(umbrales)) return signos;
  return [signos[0], 'X', segundo];
}

function tripleIgualado(t, umbrales, jornada, igualdad) {
  if (!umbrales || !umbrales.triples_igualados_activa) return true;
  const desde = umbrales.triples_igualados_desde_jornada;
  if (jornada !== undefined && jornada !== null && desde !== undefined && desde !== null
      && jornada < desde) {
    return true;
  }
  const pct = t.map(x => x * 100);
  if (Math.max(...pct) - Math.min(...pct) > umbrales.triples_igualados_pct_max) return false;
  if (!igualdad) return true;
  return Math.abs(ppgDe(igualdad.local) - ppgDe(igualdad.visitante)) <= umbrales.triples_igualados_ppg_max;
}

// Números con d decimales como los escribe Python (f"{x:.1f}"): toFixed redondea un empate
// exacto (23,25) hacia arriba y Python al par; se mira la expansión exacta para no diferir.
function fijo(x, d) {
  const exacto = Math.abs(x).toFixed(Math.min(100, d + 60));
  const punto = exacto.indexOf('.');
  const resto = exacto.slice(punto + 1 + d);
  if (/^50*$/.test(resto)) {
    const truncado = exacto.slice(0, punto + 1 + d).replace(/\.$/, '');
    if (Number(truncado.replace('.', '').slice(-1)) % 2 === 0) {
      return (x < 0 && Number(truncado) !== 0 ? '-' : '') + truncado;
    }
  }
  return x.toFixed(d);
}

// La regla «⚠ mercado» (modelo._regla_mercado del PC, 20-12-2026), la última, sobre la
// propuesta final y sin tocar ningún %. `mercado` = recalculo.mercado ({favorito, pp, signo})
// o null. Si el favorito del mercado no está en la propuesta: fijo -> doble con él; doble con X
// (1X, X2) -> triple si están igualados (tripleIgualado) y, si no, sin cambio (la X no se quita
// nunca); doble 12 con el mercado en X -> triple si están igualados y, si no, el más débil se
// cambia por la X. Devuelve null si la regla no dice nada (sin aviso, favorito ya dentro...).
const MERCADO_SIN_CAMBIO = '⚠ mercado: sin cambio (no se quita la X)';

function reglaMercado(tipo, signos, t, umbrales, jornada, igualdad, mercado) {
  if (!umbrales || !umbrales.regla_mercado_activa || !mercado || tipo === 'triple') return null;
  // el PC ya manda el aviso recalculado con umbral_mercado_pp; por debajo de él no cuenta
  if (umbrales.umbral_mercado_pp !== undefined
      && Math.abs(Number(mercado.pp)) < umbrales.umbral_mercado_pp) return null;
  const fav = mercado.favorito;
  if (SIGNOS.indexOf(fav) === -1 || signos.indexOf(fav) !== -1) return null;
  const dif = `(diferencia ${fijo(Math.abs(Number(mercado.pp)), 1).replace('.', ',')} pp)`;
  if (tipo === 'fijo') {
    const quedan = signos.concat([fav]);
    return { tipo: 'doble', signos: orden(t).filter(s => quedan.indexOf(s) !== -1),
      motivo: `⚠ mercado: añadido ${fav} ${dif}` };
  }
  if (tripleIgualado(t, umbrales, jornada, igualdad)) {
    return { tipo: 'triple', signos: orden(t), motivo: `⚠ mercado: añadido ${fav} ${dif}` };
  }
  // triple por mercado (datos.json v14, umbrales.mercado_triple_x): 1X con el favorito en el 2
  // (o X2 con el favorito en el 1) pasa a 1X2 aunque no estén igualados; la X se queda
  if (umbrales.mercado_triple_x && signos.indexOf('X') !== -1) {
    return { tipo: 'triple', signos: orden(t),
      motivo: `⚠ mercado: añadido ${fav}, triple por mercado ${dif}` };
  }
  if (signos.indexOf('X') !== -1) return { tipo, signos, motivo: MERCADO_SIN_CAMBIO };
  const debil = orden(t).filter(s => signos.indexOf(s) !== -1).pop();   // el de menos % mío
  const quedan = signos.filter(s => s !== debil).concat([fav]);
  return { tipo: 'doble', signos: orden(t).filter(s => quedan.indexOf(s) !== -1),
    motivo: `⚠ mercado: sustituido ${debil} por ${fav} ${dif}` };
}

// Las reglas de BL1 y BL2 (modelo._reglas_bl del PC, 27-12-2026), las últimas de todas, sobre la
// propuesta final: si es exactamente el doble 1X, la liga está en umbrales.regla_local_encaja_ligas
// (BL1 y BL2), la jornada llega a regla_x_dobles_desde_jornada, salta alguna de las encendidas y
// pasa el filtro de mercado, el 1X pasa a 12. Datos (de esta temporada y anteriores al partido):
// `casaLocal` = recalculo.casa_local = [partidos en casa, goles encajados en casa]; `datosBl` =
// recalculo.datos_bl = { v_fuera: [pj, X], v_total: [pj, X], l_dif: [pj, diferencia de goles],
// v_forma: [pj, puntos] }; `cuotas` = recalculo.cuotas = [1, X, 2] en % (solo el filtro).
// Devuelve { signos, salen }. Sin liga o sin datos no hace nada.
function reglasBlQueSaltan(umbrales, casaLocal, datosBl) {
  const salen = [];
  const u = umbrales || {};
  if (u.regla_local_encaja_activa && casaLocal) {
    if (casaLocal[0] >= 1 && casaLocal[1] / casaLocal[0] < u.umbral_local_encaja) salen.push('local_encaja');
  }
  const d = datosBl || {};
  if (u.regla_visitante_x_fuera_activa && d.v_fuera) {
    if (d.v_fuera[0] >= 1 && d.v_fuera[1] / d.v_fuera[0] < u.umbral_visitante_x_fuera) salen.push('visitante_x_fuera');
  }
  if (u.regla_visitante_x_total_activa && d.v_total) {
    if (d.v_total[0] >= 1 && d.v_total[1] / d.v_total[0] < u.umbral_visitante_x_total) salen.push('visitante_x_total');
  }
  if (u.regla_local_dif_activa && d.l_dif) {
    if (d.l_dif[0] >= 1 && d.l_dif[1] / d.l_dif[0] >= u.umbral_local_dif) salen.push('local_dif');
  }
  if (u.regla_visitante_forma_activa && d.v_forma) {
    if (d.v_forma[0] >= 1 && d.v_forma[1] / d.v_forma[0] >= u.umbral_visitante_forma) salen.push('visitante_forma');
  }
  return salen;
}

// El filtro de mercado (apagado: siempre pasa). Encendido: hay probabilidades de mercado del
// partido y (2 - X) >= umbral_filtro_mercado puntos, comparado en centésimas enteras.
function pasaFiltroMercado(umbrales, cuotas) {
  if (!umbrales || !umbrales.filtro_mercado_activo) return true;
  if (!cuotas || cuotas.length !== 3) return false;
  return Math.floor((cuotas[2] - cuotas[1]) * 100 + 0.5)
    >= Math.floor(umbrales.umbral_filtro_mercado * 100 + 0.5);
}

// Las reglas 6 a 9 (modelo.reglas_x_que_saltan del PC): D = |puntos del local - puntos del visitante|
// (datosBl.puntos). 6: >= umbral_empata_fuera_x empates en sus últimos 8 fuera (datosBl.v_fuera8) y
// D >= umbral_empata_fuera_dif_min. 7: diferencia de goles por partido del visitante (datosBl.v_dif)
// <= umbral_visitante_dif y D <= umbral_visitante_dif_pts_max. 8: goles encajados en casa por partido
// del local >= umbral_local_encaja_mucho y D <= umbral_local_encaja_mucho_pts_max. 9: cada uno
// >= umbral_racha_puntos en sus últimos 4 (datosBl.l_forma4 / v_forma4) y D >= umbral_racha_pts_min.
function reglasXQueSaltan(umbrales, casaLocal, datosBl) {
  const u = umbrales || {};
  const d = datosBl || {};
  const salen = [];
  if (!d.puntos) return salen;
  const D = Math.abs(d.puntos[0] - d.puntos[1]);
  if (u.regla_visitante_empata_fuera_activa && d.v_fuera8) {
    if (d.v_fuera8[1] >= u.umbral_empata_fuera_x && D >= u.umbral_empata_fuera_dif_min) salen.push('visitante_empata_fuera');
  }
  if (u.regla_visitante_dif_mala_activa && d.v_dif) {
    if (d.v_dif[0] >= 1 && d.v_dif[1] / d.v_dif[0] <= u.umbral_visitante_dif
        && D <= u.umbral_visitante_dif_pts_max) salen.push('visitante_dif_mala');
  }
  if (u.regla_local_encaja_mucho_activa && casaLocal) {
    if (casaLocal[0] >= 1 && casaLocal[1] / casaLocal[0] >= u.umbral_local_encaja_mucho
        && D <= u.umbral_local_encaja_mucho_pts_max) salen.push('local_encaja_mucho');
  }
  if (u.regla_racha_separados_activa && d.l_forma4 && d.v_forma4) {
    if (d.l_forma4[1] >= u.umbral_racha_puntos && d.v_forma4[1] >= u.umbral_racha_puntos
        && D >= u.umbral_racha_pts_min) salen.push('racha_separados');
  }
  return salen;
}

function reglasBl(tipo, signos, t, umbrales, jornada, liga, casaLocal, datosBl, cuotas) {
  const sin = { signos, salen: [] };
  if (!umbrales || tipo !== 'doble') return sin;
  const ligas = (umbrales.regla_local_encaja_ligas || []).map(x => String(x).toLowerCase());
  if (!liga || ligas.indexOf(String(liga).toLowerCase()) === -1) return sin;
  const desde = umbrales.regla_x_dobles_desde_jornada;
  if (jornada !== undefined && jornada !== null && desde !== undefined && desde !== null
      && jornada < desde) {
    return sin;
  }
  let res = sin;
  if (signos.length === 2 && signos.indexOf('1') !== -1 && signos.indexOf('X') !== -1) {
    const salen = reglasBlQueSaltan(umbrales, casaLocal, datosBl);
    if (salen.length && pasaFiltroMercado(umbrales, cuotas)) {
      res = { signos: orden(t).filter(s => s === '1' || s === '2'), salen };
    }
  }
  // las reglas 6 a 9, después de las 1 a 5 y del filtro (que no les afecta): un doble 12 pasa a la X
  // y el signo de más % entre 1 y 2 (a igualdad, el 1)
  const f = res.signos;
  if (f.length === 2 && f.indexOf('1') !== -1 && f.indexOf('2') !== -1) {
    const salenX = reglasXQueSaltan(umbrales, casaLocal, datosBl);
    if (salenX.length) {
      const mejor = t[0] >= t[2] ? '1' : '2';
      res = { signos: orden(t).filter(s => s === 'X' || s === mejor), salen: res.salen.concat(salenX) };
    }
  }
  return res;
}

// El «🔍 ¿Por qué?» de la propuesta: el mismo texto que vista.texto_regla del PC.
// `info` = { local, casaLocal } para el texto del local que encaja poco.
function porQue(t, propuesta, umbrales, igualdad, mercado, forzada, info) {
  if (forzada) return 'Propuesta cambiada a mano: las reglas no la tocan.';
  const reglas = String(propuesta.regla || '').split('+').filter(Boolean);
  const u = umbrales || {};
  const pct = t.map(x => x * 100);
  const textos = [];
  if (reglas.indexOf('x_dobles') !== -1) {
    const [p1, pX, p2] = pct;
    const debil = p1 <= p2 ? '1' : '2';
    const valor = p1 <= p2 ? p1 : p2;
    textos.push(`<b>Regla de la X (20-12-2026)</b>: era 12, y la X (${fijo(pX, 1)} %) está a `
      + `${fijo(Math.abs(pX - valor), 1)} puntos del ${debil} (${fijo(valor, 1)} %), menos de `
      + `${umbralReglaX(u)}: se cambia el ${debil} por la X.`);
  }
  if (reglas.indexOf('triples_igualados') !== -1) {
    const l = ppgDe(igualdad && igualdad.local), v = ppgDe(igualdad && igualdad.visitante);
    const mn = Math.min(...pct), mx = Math.max(...pct);
    textos.push(`<b>Regla de los triples (20-12-2026)</b>: un triple solo se queda si los tres % `
      + `caben en ${u.triples_igualados_pct_max} puntos y los puntos por partido no se `
      + `separan más de ${u.triples_igualados_ppg_max}. Aquí: los % van de `
      + `${fijo(mn, 1)} a ${fijo(mx, 1)} (${fijo(mx - mn, 1)} puntos) y los `
      + `puntos por partido son ${fijo(l, 2)} y ${fijo(v, 2)} (diferencia ${fijo(Math.abs(l - v), 2)}). Sale `
      + 'doble con los dos más probables.');
  }
  if (propuesta.motivo && reglas.indexOf('mercado') !== -1) {
    textos.push(`<b>${propuesta.motivo}</b>: el favorito del consenso de cierre de las casas `
      + `(${mercado && mercado.favorito}) no estaba en la propuesta. Mis % no cambian.`);
  } else if (propuesta.motivo) {
    textos.push(`<b>${propuesta.motivo}</b>: el favorito del consenso de cierre de las casas `
      + `(${mercado && mercado.favorito}, diferencia `
      + `${fijo(Math.abs(Number(mercado && mercado.pp)), 1).replace('.', ',')} pp) no está en `
      + 'la propuesta, pero un doble con X no pierde la X y no están igualados para pasar a '
      + 'triple. Mis % no cambian.');
  }
  if (reglas.indexOf('local_encaja') !== -1) {
    const inf = info || {};
    const casa = inf.casaLocal || [0, 0];
    textos.push(`<b>Regla del local que encaja poco (27-12-2026)</b>: era 1X, y ${inf.local} `
      + `ha encajado ${casa[1]} goles en ${casa[0]} partidos jugando en casa `
      + `(${fijo(casa[1] / casa[0], 2)} por partido), menos de ${u.umbral_local_encaja}: `
      + 'se cambia la X por el 2 (12).');
  }
  const inf = info || {};
  const bl = inf.datosBl || {};
  const nombreCon = (nombre) => reglas.indexOf(nombre) !== -1;
  if (nombreCon('visitante_x_fuera') && bl.v_fuera) {
    textos.push(`<b>Regla del visitante que empata poco fuera (27-12-2026)</b>: era 1X, y `
      + `${inf.visitante} ha empatado ${bl.v_fuera[1]} de sus ${bl.v_fuera[0]} partidos fuera `
      + `(${fijo(bl.v_fuera[1] / bl.v_fuera[0], 2)}), menos de ${u.umbral_visitante_x_fuera}: `
      + 'se cambia la X por el 2 (12).');
  }
  if (nombreCon('visitante_x_total') && bl.v_total) {
    textos.push(`<b>Regla del visitante que empata poco (27-12-2026)</b>: era 1X, y `
      + `${inf.visitante} ha empatado ${bl.v_total[1]} de sus ${bl.v_total[0]} partidos `
      + `(${fijo(bl.v_total[1] / bl.v_total[0], 2)}), menos de ${fijo(u.umbral_visitante_x_total, 3)}: `
      + 'se cambia la X por el 2 (12).');
  }
  if (nombreCon('local_dif') && bl.l_dif) {
    const dg = bl.l_dif[1];
    textos.push(`<b>Regla del local con buena diferencia de goles (27-12-2026)</b>: era 1X, y `
      + `${inf.local} lleva ${dg >= 0 ? '+' : '-'}${Math.abs(dg)} goles de diferencia en ${bl.l_dif[0]} `
      + `partidos (${fijo(dg / bl.l_dif[0], 2)} por partido), al menos ${fijo(u.umbral_local_dif, 3)}: `
      + 'se cambia la X por el 2 (12).');
  }
  if (nombreCon('visitante_forma') && bl.v_forma) {
    textos.push(`<b>Regla del visitante en forma (27-12-2026)</b>: era 1X, y ${inf.visitante} ha sacado `
      + `${bl.v_forma[1]} puntos en sus últimos ${bl.v_forma[0]} partidos `
      + `(${fijo(bl.v_forma[1] / bl.v_forma[0], 2)} por partido), al menos `
      + `${u.umbral_visitante_forma}: se cambia la X por el 2 (12).`);
  }
  const dPuntos = bl.puntos ? Math.abs(bl.puntos[0] - bl.puntos[1]) : 0;
  if (nombreCon('visitante_empata_fuera') && bl.v_fuera8) {
    textos.push(`<b>Regla del visitante que empata fuera (27-12-2026)</b>: era 12, y ${inf.visitante} ha `
      + `empatado ${bl.v_fuera8[1]} de sus últimos ${bl.v_fuera8[0]} partidos fuera (al menos `
      + `${u.umbral_empata_fuera_x}) y los separan ${dPuntos} puntos en la tabla (al menos `
      + `${u.umbral_empata_fuera_dif_min}): se cambia el 12 por la X y el signo de más %.`);
  }
  if (nombreCon('visitante_dif_mala') && bl.v_dif) {
    const dg = bl.v_dif[1];
    textos.push(`<b>Regla del visitante con mala diferencia de goles (27-12-2026)</b>: era 12, y `
      + `${inf.visitante} lleva ${dg >= 0 ? '+' : '-'}${Math.abs(dg)} goles de diferencia en ${bl.v_dif[0]} `
      + `partidos (${fijo(dg / bl.v_dif[0], 2)} por partido, como mucho ${u.umbral_visitante_dif}) y los `
      + `separan ${dPuntos} puntos (como mucho ${u.umbral_visitante_dif_pts_max}): se cambia el 12 por `
      + 'la X y el signo de más %.');
  }
  if (nombreCon('local_encaja_mucho') && inf.casaLocal) {
    const casa = inf.casaLocal;
    textos.push(`<b>Regla del local que encaja mucho (27-12-2026)</b>: era 12, y ${inf.local} ha encajado `
      + `${casa[1]} goles en ${casa[0]} partidos en casa (${fijo(casa[1] / casa[0], 2)} por partido, al `
      + `menos ${u.umbral_local_encaja_mucho}) y los separan ${dPuntos} puntos (como mucho `
      + `${u.umbral_local_encaja_mucho_pts_max}): se cambia el 12 por la X y el signo de más %.`);
  }
  if (nombreCon('racha_separados') && bl.l_forma4 && bl.v_forma4) {
    textos.push(`<b>Regla de los dos en racha y separados (27-12-2026)</b>: era 12, y ${inf.local} `
      + `(${bl.l_forma4[1]} puntos) y ${inf.visitante} (${bl.v_forma4[1]} puntos) han sacado al menos `
      + `${u.umbral_racha_puntos} en sus últimos 4 partidos y los separan ${dPuntos} puntos (al menos `
      + `${u.umbral_racha_pts_min}): se cambia el 12 por la X y el signo de más %.`);
  }
  return textos.length ? textos.join('<br>') : 'Ninguna regla ha cambiado la propuesta del modelo.';
}

// signosForzados: los que elegi a mano en el PC (p. ej. ['1','X']). Si vienen, mandan ellos
// y el tipo sale de cuantos sean; el reparto usa los % de ESOS signos.
// opciones.tipoForzado: en el PC solo cambie el tipo (doble, triple): los signos son los más
// probables con los % de ahora. opciones.jornada: para el corte de los fijos.
function proponer(t, umbrales, signosForzados, opciones) {
  const op = opciones || {};
  let tipo, signos, regla = '', motivo = '';
  if (signosForzados && signosForzados.length) {
    signos = orden(t).filter(s => signosForzados.indexOf(s) !== -1);
    tipo = TIPOS[signos.length - 1];
  } else {
    tipo = (op.tipoForzado && VIAS[op.tipoForzado]) ? op.tipoForzado
      : tipoPropuesto(t, umbrales, op.jornada);
    // en este orden y sin pisarse: la X en los dobles 12 y después los triples no igualados
    const base = orden(t).slice(0, VIAS[tipo]);
    signos = reglaXDobles(base, t, umbrales, op.jornada);
    if (signos.join('') !== base.join('')) regla = 'x_dobles';
    if (tipo === 'triple' && !op.tipoForzado
        && !tripleIgualado(t, umbrales, op.jornada, op.igualdad)) {
      tipo = 'doble';
      signos = orden(t).slice(0, 2);
      regla = 'triples_igualados';
      // con la regla de la X ampliada, ese doble también pasa por la regla de la X
      if (umbrales && umbrales.regla_x_ampliada) {
        const conX = reglaXDobles(signos, t, umbrales, op.jornada, true);
        if (conX.join('') !== signos.join('')) {
          signos = conX;
          regla = 'triples_igualados+x_dobles';
        }
      }
    }
    // y la última, sobre la propuesta que ya ha salido: el ⚠ mercado (nada forzado)
    if (!op.tipoForzado) {
      const m = reglaMercado(tipo, signos, t, umbrales, op.jornada, op.igualdad, op.mercado);
      if (m) {
        // la regla solo se apunta si cambió algo; «sin cambio» queda solo en el motivo
        if (m.tipo !== tipo || m.signos.join('') !== signos.join('')) {
          regla = regla ? `${regla}+mercado` : 'mercado';
        }
        tipo = m.tipo;
        signos = m.signos;
        motivo = m.motivo;
      }
      // la última de todas, sobre la propuesta final: el local que encaja poco (1X -> 12)
      const conBl = reglasBl(tipo, signos, t, umbrales, op.jornada, op.liga, op.casaLocal,
        op.datosBl, op.cuotas);
      if (conBl.salen.length) {
        signos = conBl.signos;
        conBl.salen.forEach(n => { regla = regla ? `${regla}+${n}` : n; });
      }
    }
    // al final, en cualquier triple sin signos a mano: la X antes del segundo si está cerca
    signos = xAntesDelSegundo(signos, t, umbrales, op.jornada);
  }
  const reparto = signos.length === 1
    ? [100]
    : repartoEnteros(signos.map(s => t[SIGNOS.indexOf(s)]));
  const emoji = { fijo: '📌', doble: '✌', triple: '🎲' }[tipo];
  const nombre = tipo.charAt(0).toUpperCase() + tipo.slice(1);
  return {
    tipo,
    signos,
    reparto,
    regla,
    motivo,
    etiqueta: `${emoji} ${nombre} ${signos.join('')}`,
    repartoTexto: tipo === 'fijo' ? '100 %' : signos.map((s, i) => `${s} ${reparto[i]}`).join(' / ')
  };
}

// ---------------------------------------------------------------- bajas

function esSancion(baja) {
  const motivo = String(baja.motivo || '').toLowerCase();
  return SANCION.some(x => motivo.indexOf(x) !== -1);
}

// Si se sabe desde cuándo falta: con fecha, con partidos contados, por sanción o porque la
// marqué 🆕 «recién caída» (en el PC, la casilla 🆕 le pone la fecha de hoy).
function sabeCuanto(baja) {
  return !!baja.desde_fecha || (baja.partidos_sin || 0) > 0 || esSancion(baja) || !!baja.nueva;
}

// Cuánto queda del efecto de una baja que lleva tiempo fuera: 1 − m/n, mínimo 0.
// m son los partidos que el equipo ya ha jugado sin él y n los que lleva esta temporada.
// Lo que el equipo hace sin él ya está dentro de sus números: descontarlo otra vez sería
// contarlo dos veces. Si no se sabe desde cuándo falta (lesión sin fecha), vale
// peso_sin_fecha (0,5). Misma cuenta que Config.factor_duracion en el PC.
function factorDuracion(baja, modelo) {
  if (!modelo.duracion_activa) return 1;
  // fecha de vuelta (datos.json v15, Baja._duracion del PC): con vuelta posterior al partido
  // o sanción, entera; sin fecha de vuelta, peso_sin_fecha. Ya no hay 1 − m/n.
  // Desde datos.json v21 (27-12-2026) también una baja nueva (el equipo aún no ha jugado sin
  // él; la marca el PC o la casilla 🆕): entera, como Baja._duracion del PC.
  if (modelo.fecha_vuelta_activa) {
    if (baja.vuelta || esSancion(baja) || baja.nueva) return 1;
    const peso = modelo.peso_sin_fecha === undefined ? 1 : modelo.peso_sin_fecha;
    return Math.min(Math.max(peso, 0), 1);
  }
  if (!sabeCuanto(baja)) {
    const peso = modelo.peso_sin_fecha === undefined ? 1 : modelo.peso_sin_fecha;
    return Math.min(Math.max(peso, 0), 1);
  }
  const m = baja.partidos_sin || 0;
  const n = baja.partidos_equipo || 0;
  if (m <= 0 || n <= 0) return 1;
  return Math.max(0, 1 - m / n);
}

// Peso de una duda: con el % de jugar de la noticia, 1 − pct/100 (datos.json v21, peso_duda:
// 75 % de jugar → 0,25); sin él, factor_duda. Igual que Config.efecto_de_baja del PC.
function pesoDuda(baja, modelo) {
  if (!baja.duda) return 1;
  if (typeof baja.peso_duda === 'number') return Math.min(Math.max(baja.peso_duda, 0), 1);
  return modelo.factor_duda === undefined ? 0.5 : modelo.factor_duda;
}

// El efecto de una baja suelta (tanto por uno, negativo): el que se aplica y el completo.
function efectoDeBaja(baja, modelo) {
  if (modelo.bajas_activas === false) return { aplicado: 0, entero: 0 };
  const parte = Math.min(Math.max(baja.parte || 0, 0), 1);
  const entero = -parte * modelo.factor_sustitucion * pesoDuda(baja, modelo);
  return { aplicado: entero * factorDuracion(baja, modelo), entero };
}

// Lo más que se le puede quitar a un equipo entre todas sus bajas (tope_bajas, 0,35).
function suelo(modelo) {
  const tope = modelo.tope_bajas === undefined ? 1 : Math.max(modelo.tope_bajas, 0);
  return Math.max(1 - tope, 0);
}

// La parte de los goles del 3.er máximo goleador (del último si hay menos de 3). null sin
// tabla de goleadores. Como modelo.tercero_goleador del PC.
function terceroGoleador(goleadores) {
  const top = (goleadores || []).slice(0, 3);
  return top.length ? top[top.length - 1].parte : null;
}

// «Sin suplente» (bajas.BajasPartido.sin_suplente del PC, 20-12-2026): si un equipo tiene de
// baja SEGURA a sin_suplente_minimo o más de sus 3 máximos goleadores, esas bajas cuentan con
// factor_sin_suplente (1 = pierden todo su % de goles). Devuelve las bajas que cumplen.
function sinSuplente(bajas, modelo, tercero) {
  if (!modelo.sin_suplente_activa || tercero === null || tercero === undefined) return [];
  const clave = (bajas || []).filter(b => !b.quitada && !b.duda && !b.por_defecto && !b.a_mano
    && (b.parte || 0) > 0 && b.parte >= tercero - 1e-4);   // 1e-4: lo publicado va a 4 decimales
  return clave.length >= Math.max(modelo.sin_suplente_minimo || 2, 1) ? clave : [];
}

// bajas.solo_goleadores (datos.json v21, bajas.cuenta_como_goleador del PC): una baja de la
// web solo cuenta si el jugador lleva >= goleador_minimo_parte de los goles y >=
// goleador_minimo_goles goles (y no es de la parte por defecto). Las puestas a mano, siempre.
// El PC ya las manda filtradas; esto deja la cuenta igual aunque llegue alguna.
function cuentaComoGoleador(baja, modelo) {
  if (!modelo.solo_goleadores || baja.fuente !== 'web' || baja.a_mano) return true;
  const parte = modelo.goleador_minimo_parte === undefined ? 0.10 : modelo.goleador_minimo_parte;
  const goles = modelo.goleador_minimo_goles === undefined ? 3 : modelo.goleador_minimo_goles;
  return !baja.por_defecto && (baja.goles || 0) >= goles && (baja.parte || 0) >= parte - 1e-4;
}

// Por cuánto se multiplican los goles de un equipo con esas bajas.
function factorDeBajas(bajas, modelo, tercero) {
  if (!modelo.bajas_activas) return 1;
  bajas = (bajas || []).filter(b => cuentaComoGoleador(b, modelo));
  const sin = sinSuplente(bajas, modelo, tercero);
  const modeloSin = Object.assign({}, modelo, { factor_sustitucion: modelo.factor_sin_suplente });
  let marca = 1;
  for (const b of bajas || []) {
    if (b.quitada) continue;
    const m = sin.indexOf(b) !== -1 ? modeloSin : modelo;
    marca *= Math.max(1 + efectoDeBaja(b, m).aplicado, 0);
  }
  return Math.max(marca, suelo(modelo), 0);
}

// ---------------------------------------------------------------- 💡X (empates.sugerencias)

// Como el {x:.0f} de Python: redondeo al par en los empates exactos.
function entero0(x) {
  const abajo = Math.floor(x);
  const resto = x - abajo;
  if (resto > 0.5) return String(abajo + 1);
  if (resto < 0.5) return String(abajo);
  return String(abajo % 2 === 0 ? abajo : abajo + 1);
}

// Como el {x:g} de Python para los umbrales (50.0 -> «50», 52.5 -> «52.5»).
const g = x => String(Number(x));

/**
 * Las sugerencias de X que se cumplen con estos porcentajes (solo avisan: la propuesta no
 * cambia). Es empates.sugerencias del PC: solo desde aj.desde_jornada y solo si la propuesta
 * del modelo no lleva X. «arriba» depende de la tabla, que las bajas no cambian: se mantiene
 * la del PC (`delPC`) mientras se cumpla lo demás.
 */
function sugerenciasX(t, signosModelo, jornada, aj, delPC) {
  if (!aj || !aj.sugerencias) return [];
  if (jornada !== undefined && jornada !== null && jornada < aj.desde_jornada) return [];
  if (signosModelo.indexOf('X') !== -1) return [];
  const reglas = aj.reglas || [];
  const medido = aj.medido || {};
  const p1 = t[0] * 100, p2 = t[2] * 100;
  const fav = p1 >= p2 ? '1' : '2';
  const pctFav = p1 >= p2 ? p1 : p2;
  const conX = signosModelo.concat(['X']);
  const salida = [];
  const es12 = signosModelo.length === 2 && signosModelo.indexOf('1') !== -1
    && signosModelo.indexOf('2') !== -1;
  if (reglas.indexOf('fav_x') !== -1 && es12 && pctFav >= aj.fav_x_min_pct) {
    salida.push({
      clave: 'fav_x',
      signos: [fav, 'X'],
      texto: `Favorito claro (${entero0(pctFav)} %): mejor ${fav}X que 12`,
      ayuda: `El favorito tiene el ${entero0(pctFav)} % (≥ ${g(aj.fav_x_min_pct)} %). Con un `
        + `favorito así, ${medido.fav_x || ''}: sale más el empate que la sorpresa. `
        + `Cambiar el 12 por ${fav}X no cuesta ninguna casilla: se gana un acierto `
        + 'cuando empatan y se pierde uno cuando gana el débil. Ventaja pequeña: +61 '
        + 'aciertos en esos 1269 partidos (unos 5 de cada 100). En la 1.ª y 2.ª '
        + 'Bundesliga casi no se nota (+6 en 341; en 2024/25 salió −10).'
    });
  }
  if (reglas.indexOf('igualado') !== -1 && Math.abs(p1 - p2) < aj.igualado_max_dif) {
    salida.push({
      clave: 'igualado',
      signos: conX,
      texto: `Partido igualado (${entero0(Math.abs(p1 - p2))} pt entre 1 y 2): añadir X`,
      ayuda: `El 1 (${entero0(p1)} %) y el 2 (${entero0(p2)} %) están a menos de `
        + `${g(aj.igualado_max_dif)} puntos. En estos partidos, ${medido.igualado || ''}. `
        + 'Cuesta un signo más (el doble pasa a triple): si solo tienes presupuesto para '
        + '1 o 2 triples, ponlos en los partidos más igualados.'
    });
  }
  if (reglas.indexOf('arriba') !== -1) {
    const suya = (delPC || []).find(s => s.clave === 'arriba');
    if (suya) salida.push(Object.assign({}, suya, { signos: conX }));
  }
  return salida;
}

// El aviso ⚠ doble dudoso (vista.aviso_dudoso del PC): en un doble, el 2.º y el 3.er signo a
// menos de aviso_dudoso_puntos. Es solo un aviso. undefined si datos.json no trae el margen.
function dudoso(t, propuesta, margen) {
  if (margen === undefined || margen === null) return undefined;
  const o = orden(t);
  const diferencia = t[SIGNOS.indexOf(o[1])] * 100 - t[SIGNOS.indexOf(o[2])] * 100;
  return propuesta.tipo === 'doble' && diferencia < margen;
}

/**
 * Los porcentajes del partido con esas bajas.
 * `bajas` = { local: [{nombre, parte, duda, motivo, desde_fecha, partidos_sin,
 *             partidos_equipo, nueva}], visitante: [...] }.
 * `info` = { jornada, liga, tipoForzado, sugerencias (las 💡X que trae el PC) }.
 * Devuelve tantos por ciento (0..100), como el panel, la propuesta, las 💡X y el aviso de
 * doble dudoso.
 */
function conBajas(recalculo, modelo, bajas, signosForzados, info) {
  const datos = info || {};
  const golea = recalculo.goleadores || {};
  const marcaL = factorDeBajas(bajas && bajas.local, modelo, terceroGoleador(golea.local));
  const marcaV = factorDeBajas(bajas && bajas.visitante, modelo, terceroGoleador(golea.visitante));
  const lamL = recalculo.lam[0] * marcaL;
  const lamV = recalculo.lam[1] * marcaV;
  const fuentes = Object.assign({}, recalculo.fuentes);
  fuentes.C = fuenteC(lamL, lamV, modelo.max_goles, modelo.rho);
  const crudos = combinar(fuentes, modelo.pesos, modelo.fuentes);
  let t = conFactores(crudos, modelo.factores);
  const empates = modelo.empates || {};
  if (empates.x_por_igualdad && datos.liga && empates.nu) {
    const liga = Object.keys(empates.nu).find(k => k.toLowerCase() === String(datos.liga).toLowerCase());
    if (liga) t = xPorIgualdad(t, empates.nu[liga]);
  }
  const igualdad = recalculo.igualdad;
  const mercado = recalculo.mercado || null;
  const casaLocal = recalculo.casa_local || null;
  const datosBl = recalculo.datos_bl || null;
  const cuotas = recalculo.cuotas || null;
  // las 💡X miran la propuesta sin el ⚠ mercado ni el local que encaja poco, como en el PC
  const sinMercado = proponer(t, modelo.umbrales, null, { jornada: datos.jornada, igualdad });
  const conLocal = { jornada: datos.jornada, igualdad, liga: datos.liga, casaLocal, datosBl, cuotas };
  const delModelo = mercado
    ? proponer(t, modelo.umbrales, null, Object.assign({ mercado }, conLocal))
    : proponer(t, modelo.umbrales, null, conLocal);
  const forzada = !!((signosForzados && signosForzados.length) || datos.tipoForzado);
  const propuesta = forzada
    ? proponer(t, modelo.umbrales, signosForzados,
      { jornada: datos.jornada, tipoForzado: datos.tipoForzado, igualdad })
    : delModelo;
  return {
    pct: t.map(x => x * 100),
    lam: [lamL, lamV],
    factores: [marcaL, marcaV],
    propuesta,
    porQue: porQue(t, propuesta, modelo.umbrales, igualdad, mercado, forzada,
      { local: datos.local, visitante: datos.visitante, casaLocal, datosBl }),
    dudoso: dudoso(t, propuesta, modelo.aviso_dudoso_puntos),
    sugerencias: sugerenciasX(t, sinMercado.signos, datos.jornada, modelo.empates, datos.sugerencias)
  };
}

// ---------------------------------------------------------------- estado de las reglas
// (estado_reglas.py del PC, datos.json v11): los interruptores que manda el PC y la tabla de
// «ⓘ Cambios», con los mismos textos que el PC (estado_reglas.filas)

function aplicarEstadoReglas(modelo, estado) {
  if (!modelo || !estado || !estado.reglas) return modelo;
  modelo.umbrales = modelo.umbrales || {};
  estado.reglas.forEach(r => {
    if (!r.campo || typeof r.activa !== 'boolean') return;
    if (r.campo === 'bajas_activas') modelo.bajas_activas = r.activa;
    else modelo.umbrales[r.campo] = r.activa;
  });
  return modelo;
}

// 8 -> «8», 8.25 -> «8,3», 2248 -> «2.248» (estado_reglas.numero_texto)
function numeroTexto(valor) {
  const v = Math.floor(Number(valor) * 10 + 0.5) / 10;
  if (Number.isInteger(v)) return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return v.toFixed(1).replace('.', ',');
}

function netoTexto(neto) {
  return neto > 0 ? '+' + neto : (neto < 0 ? '\u2212' + (-neto) : '0');
}

// puntos porcentuales (estado_reglas.pp_texto): -0.06 -> «−0,060»; sin signo, 0.05 -> «0,05»
function ppTexto(valor, signo, decimales) {
  const d = decimales === undefined ? 3 : decimales;
  const escala = Math.pow(10, d);
  const v = Math.floor(Math.abs(Number(valor)) * escala + 0.5) / escala;
  const texto = v.toFixed(d).replace('.', ',');
  if (signo === false) return texto;
  return v ? (valor > 0 ? '+' : '\u2212') + texto : '0,' + '0'.repeat(d);
}

function realesTexto(d) {
  if (!d) return '\u2013';
  return [12, 11, 10].map(k => String(d[String(k)] !== undefined ? d[String(k)] : 0)).join('/');
}

// la fila de una regla que se decide por la jugada (estado_reglas._fila_jugada)
function filaJugada(r) {
  const j = r.jugada || {};
  const hay = j.media_on !== undefined && j.media_on !== null
    && j.media_off !== undefined && j.media_off !== null;
  const raya = '\u2013';
  return {
    metrica: 'jugada',
    regla: r.nombre,
    estado: r.activa ? 'encendida' : 'apagada',
    con: hay ? ppTexto(j.media_on * 100, false) + ' %' : raya,
    sin: hay ? ppTexto(j.media_off * 100, false) + ' %' : raya,
    neto: hay ? ppTexto(j.diferencia_pp) + ' pp' : raya,
    tolerancia: ppTexto(r.tolerancia_pp === undefined ? 0.05 : r.tolerancia_pp, false, 2) + ' pp',
    reales_con: hay ? realesTexto(j.reales_on) : raya,
    reales_sin: hay ? realesTexto(j.reales_off) : raya,
    consulta_con: raya, consulta_sin: raya, consulta_neto: raya
  };
}

// la tabla del umbral de «⚠ mercado» (estado_reglas.filas_umbral_mercado)
function filasUmbralMercado(m) {
  return ((m && m.filas) || []).map(f => ({
    umbral: numeroTexto(f.umbral) + ' pp',
    avisos: numeroTexto(f.avisos), cambian: numeroTexto(f.cambios),
    sin: numeroTexto(f.aciertos_sin), con: numeroTexto(f.aciertos_con),
    neto: netoTexto(f.neto),
    columnas_sin: numeroTexto(f.columnas_sin), columnas_con: numeroTexto(f.columnas_con),
    elegido: f.umbral === m.elegido ? 'elegido' : ''
  }));
}

function filasReglas(estado) {
  return ((estado && estado.reglas) || []).map(r => {
    if (r.metrica === 'jugada') return filaJugada(r);
    const d = r.decide, c = r.consulta;
    return {
      metrica: 'aciertos', reales_con: '', reales_sin: '',
      regla: r.nombre,
      estado: r.activa ? 'encendida' : 'apagada',
      con: d ? numeroTexto(d.con) : '\u2013',
      sin: d ? numeroTexto(d.sin) : '\u2013',
      neto: d ? netoTexto(d.neto) : '\u2013',
      tolerancia: d ? numeroTexto(r.tolerancia) : '\u2013',
      consulta_con: c ? numeroTexto(c.con) : '\u2013',
      consulta_sin: c ? numeroTexto(c.sin) : '\u2013',
      consulta_neto: c ? netoTexto(c.neto) : '\u2013'
    };
  });
}

// ---------------------------------------------------------------- bajas en español (v16)
// Igual que presentacion_bajas.py del PC: una línea por equipo y una por jugador.
const ICONO_BAJA = { lesionado: '🚑', sancionado: '🟥', duda: '❓' };

// -0,0123 -> «−1,2 %»; 0 -> «0,0 %» (la décima, la mitad hacia arriba, como pct del PC)
function pctBajas(valor) {
  const r = Math.floor(Math.abs(Number(valor)) * 1000 + 0.5) / 10;
  if (r === 0) return '0,0 %';
  return (valor < 0 ? '\u2212' : '+') + r.toFixed(1).replace('.', ',') + ' %';
}

// 1 -> «1 lesionado»; 0 o 2 -> «0 lesionados»
function cuantosBajas(n, singular, plural) {
  return `${n} ${n === 1 ? singular : plural}`;
}

// «Hull: 6 lesionados · 0 sancionados · 1 duda · efecto −1,0 %»
function lineaBajas(equipo, items, efecto, consultado) {
  const lista = items || [];
  if (!lista.length) return `${equipo}: ${consultado === false ? 'bajas sin consultar' : 'sin bajas'}`;
  const n = t => lista.filter(i => i.tipo === t).length;
  return `${equipo}: ${cuantosBajas(n('lesionado'), 'lesionado', 'lesionados')} · `
    + `${cuantosBajas(n('sancionado'), 'sancionado', 'sancionados')} · `
    + `${cuantosBajas(n('duda'), 'duda', 'dudas')} · efecto ${pctBajas(efecto || 0)}`;
}

// «🚑 Oli McBurnie · Lesión en el muslo · Sin fecha de vuelta · efecto −0,8 %»; la duda añade
// «Duda (75 % de jugar)» y una sanción con fecha se lee «Sancionado hasta el 30-12»
function lineaJugadorBaja(item) {
  const partes = [`${item.icono || ICONO_BAJA[item.tipo] || ''} ${item.nombre}`];
  const vuelta = item.vuelta || '';
  if (item.tipo === 'sancionado') {
    partes.push(vuelta ? `${item.motivo} hasta el ${vuelta}` : item.motivo);
  } else {
    partes.push(item.motivo);
    if (item.tipo === 'duda') {
      const cifra = item.duda_pct;
      partes.push(cifra !== null && cifra !== undefined ? `Duda (${cifra} % de jugar)` : 'Duda');
    }
    partes.push(vuelta ? `Vuelve el ${vuelta}` : 'Sin fecha de vuelta');
  }
  partes.push(item.efecto ? `efecto ${pctBajas(item.efecto)}` : 'sin efecto');
  return partes.join(' · ');
}

// ---------------------------------------------------------------- detalle previo (Aciertos, v17)
// Igual que detalle_previo.py del PC: cómo estaban los dos equipos ANTES del partido, solo con
// lo jugado antes (el corte de backtest.jugado_antes) y las cuentas de estadisticas.ficha.
// Los % y la propuesta son los del backtest, que el PC publica en cada línea.
const SIN_REGLA = 'Ninguna regla ha cambiado la propuesta del modelo.';

function dosDecimales(v) {
  return (Math.floor(v * 100 + 0.5) / 100).toFixed(2).replace('.', ',');
}

function unDecimal(v) {
  return Number(v).toFixed(1).replace('.', ',');
}

function compararTexto(a, b) {
  return a < b ? -1 : (a > b ? 1 : 0);
}

// los partidos de una liga en datos.json: [jornada, hora, local, visitante, gl, gv]
function partidosDeLiga(res) {
  return (res.partidos || []).map(x => ({
    j: x[0], t: x[1], l: res.equipos[x[2]], v: res.equipos[x[3]], gl: x[4], gv: x[5],
  }));
}

// backtest.jugado_antes: jornadas anteriores y antes del primero de esta jornada
function jugadoAntes(partidos, numero) {
  const deEsta = partidos.filter(p => p.j === numero).map(p => p.t);
  const inicio = deEsta.length ? Math.min(...deEsta) : null;
  return partidos.filter(p => p.j < numero && (inicio === null || p.t < inicio));
}

// estadisticas.registro
function registroDe(partidos, equipo) {
  const r = { pj: 0, v: 0, e: 0, d: 0, gf: 0, gc: 0 };
  partidos.forEach(p => {
    if (p.l !== equipo && p.v !== equipo) return;
    const favor = p.l === equipo ? p.gl : p.gv;
    const contra = p.l === equipo ? p.gv : p.gl;
    r.pj += 1; r.gf += favor; r.gc += contra;
    if (favor > contra) r.v += 1; else if (favor === contra) r.e += 1; else r.d += 1;
  });
  return r;
}

function puntosDe(r) { return 3 * r.v + r.e; }

function textoRegistro(r) {
  const ppg = r.pj ? puntosDe(r) / r.pj : 0;
  return `${r.pj} PJ · ${r.v}-${r.e}-${r.d} · goles ${r.gf}:${r.gc} · ${dosDecimales(ppg)} puntos por partido`;
}

// estadisticas.mas_recientes: por jornada y hora, del más reciente al más antiguo (estable)
function masRecientes(partidos, n) {
  return partidos.map((p, i) => [p, i])
    .sort((a, b) => (b[0].j - a[0].j) || (b[0].t - a[0].t) || (a[1] - b[1]))
    .slice(0, n).map(x => x[0]);
}

// ResumenPartido.corto: «D 1-4 🏠 SC Freiburg»
function cortoDe(p, equipo) {
  const enCasa = p.l === equipo;
  const favor = enCasa ? p.gl : p.gv;
  const contra = enCasa ? p.gv : p.gl;
  const res = favor > contra ? 'V' : (favor === contra ? 'E' : 'D');
  return `${res} ${favor}-${contra} ${enCasa ? '🏠' : '✈'} ${enCasa ? p.v : p.l}`;
}

// detalle_previo.clasificacion: puntos, diferencia, goles a favor y nombre
function clasificacion(antes, equipos) {
  const regs = {};
  equipos.forEach(e => { regs[e] = registroDe(antes, e); });
  const orden = equipos.slice().sort((a, b) => (puntosDe(regs[b]) - puntosDe(regs[a]))
    || ((regs[b].gf - regs[b].gc) - (regs[a].gf - regs[a].gc))
    || (regs[b].gf - regs[a].gf) || compararTexto(a, b));
  const puesto = {};
  orden.forEach((e, i) => { puesto[e] = i + 1; });
  return puesto;
}

function lineasEquipo(equipo, esLocal, antes, puestos, cuantos) {
  const deSuyo = antes.filter(p => p.l === equipo || p.v === equipo);
  const sede = registroDe(antes.filter(p => (esLocal ? p.l : p.v) === equipo), equipo);
  const total = registroDe(antes, equipo);
  const puesto = total.pj ? `${puestos[equipo]}.º de ${cuantos}` : 'sin partidos todavía';
  const ultimos = masRecientes(deSuyo, 5).map(p => cortoDe(p, equipo)).join(' · ') || 'ninguno';
  return [
    `${esLocal ? '🏠' : '✈'} ${equipo} · ${puesto}`,
    `${esLocal ? 'En casa' : 'Fuera'}: ${textoRegistro(sede)}`,
    `Total: ${textoRegistro(total)}`,
    `Últimos 5 de liga: ${ultimos}`,
  ];
}

// Las líneas del detalle previo de una línea de aciertos (null si faltan los resultados)
function detallePrevio(linea, aciertos) {
  const res = ((aciertos || {}).resultados || {})[linea.liga];
  if (!res) return null;
  const partidos = partidosDeLiga(res);
  const este = partidos.find(p => p.l === linea.local && p.v === linea.visitante);
  if (!este) return null;
  const antes = jugadoAntes(partidos, este.j);
  const equipos = res.equipos.slice().sort(compararTexto);
  const puestos = clasificacion(antes, equipos);
  const bajas = (aciertos || {}).bajas || {};
  let textosBajas;
  if (!bajas.desde) textosBajas = ['sin datos de bajas'];
  else if (este.t < bajas.desde_ts) textosBajas = [`sin datos de bajas (antes del ${bajas.desde})`];
  else textosBajas = (bajas.partidos || {})[`${linea.liga}|${linea.local}|${linea.visitante}`]
    || ['ninguna guardada para este partido'];
  const pct = linea.pct;
  return [
    `${linea.local} – ${linea.visitante} · ${linea.liga} J${linea.jornada} · ${linea.fecha} · antes del partido, solo con lo jugado antes`,
    ...lineasEquipo(linea.local, true, antes, puestos, equipos.length),
    ...lineasEquipo(linea.visitante, false, antes, puestos, equipos.length),
    `% de entonces: 1 ${unDecimal(pct[0])} · X ${unDecimal(pct[1])} · 2 ${unDecimal(pct[2])} · propuesta ${linea.propuesta}`,
    `🔍 ¿Por qué?: ${linea.por_que || SIN_REGLA}`,
    '🏥 Bajas guardadas (no entran en estos %): ' + textosBajas.join(' | '),
    `Resultado: ${linea.marcador} (${linea.signo}) · ${linea.acierta ? '✔ acertó' : '✘ falló'}`,
  ];
}

window.Modelo = {
  detallePrevio, jugadoAntes, clasificacion,
  aplicarEstadoReglas, pctBajas, lineaBajas, lineaJugadorBaja, filasReglas, filasUmbralMercado, numeroTexto, netoTexto, ppTexto,
  conBajas, fuenteC, combinar, conFactores, xPorIgualdad, proponer, repartoEnteros, porQue, fijo,
  factorDeBajas, factorDuracion, pesoDuda, cuentaComoGoleador, sinSuplente, terceroGoleador, efectoDeBaja, sabeCuanto, esSancion, sugerenciasX
};
})();
