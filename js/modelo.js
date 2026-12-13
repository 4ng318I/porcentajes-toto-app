// El trocito de modelo que el móvil necesita para rehacer la cuenta cuando marco una baja.
//
// Es la MISMA fórmula que el panel del PC (src/porcentajes_bundesliga/modelo.py), traducida
// tal cual. Aquí no se inventa nada: los goles esperados, los pesos, el rho de Dixon-Coles,
// los factores de recalibración y los umbrales llegan ya calculados en datos.json.
//
//   1. una baja multiplica los goles que marca su equipo por (1 − su % × factor_sustitucion)
//   2. con los goles esperados nuevos se rehace la fuente C (Poisson 0..max_goles)
//   3. se mezcla con las demás fuentes por sus pesos
//   4. se aplica la recalibración por signo
//   5. y se mira qué propuesta sale con los umbrales
//
// Lo que encaja un equipo no se toca: una baja de goleador solo le quita goles a su equipo.

// Todo va dentro de su propio ambito: fuera solo se ve window.Modelo, asi nada de
// aqui choca con lo que declare app.js.
(function () {
'use strict';

const SIGNOS = ['1', 'X', '2'];
const VIAS = { fijo: 1, doble: 2, triple: 3 };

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

function combinar(fuentes, pesos) {
  let p1 = 0, pX = 0, p2 = 0, total = 0;
  for (const clave of Object.keys(fuentes)) {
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

function tipoPropuesto(t, umbrales) {
  const o = orden(t);
  const favorito = t[SIGNOS.indexOf(o[0])] * 100;
  const tercero = t[SIGNOS.indexOf(o[2])] * 100;
  if (favorito >= umbrales.fijo_min_pct) return 'fijo';
  if (favorito < umbrales.triple_max_favorito_pct && tercero >= umbrales.triple_min_tercero_pct) {
    return 'triple';
  }
  return 'doble';
}

// signosForzados: los que elegi a mano en el PC (p. ej. ['1','X']). Si vienen, mandan ellos
// y el tipo sale de cuantos sean; el reparto usa los % de ESOS signos.
function proponer(t, umbrales, signosForzados) {
  let tipo, signos;
  if (signosForzados && signosForzados.length) {
    signos = orden(t).filter(s => signosForzados.indexOf(s) !== -1);
    tipo = ['fijo', 'doble', 'triple'][signos.length - 1];
  } else {
    tipo = tipoPropuesto(t, umbrales);
    signos = orden(t).slice(0, VIAS[tipo]);
  }
  const reparto = tipo === 'fijo'
    ? [100]
    : repartoEnteros(signos.map(s => t[SIGNOS.indexOf(s)]));
  const emoji = { fijo: '📌', doble: '✌', triple: '🎲' }[tipo];
  const nombre = tipo.charAt(0).toUpperCase() + tipo.slice(1);
  return {
    tipo,
    signos,
    reparto,
    etiqueta: `${emoji} ${nombre} ${signos.join('')}`,
    repartoTexto: tipo === 'fijo' ? '100 %' : signos.map((s, i) => `${s} ${reparto[i]}`).join(' / ')
  };
}

// Cuánto queda del efecto de una baja que lleva tiempo fuera: 1 − m/n, mínimo 0.
// m son los partidos que el equipo ya ha jugado sin él y n los que lleva esta temporada.
// Lo que el equipo hace sin él ya está dentro de sus números: descontarlo otra vez sería
// contarlo dos veces. Misma cuenta que Config.factor_duracion en el PC.
function factorDuracion(baja, modelo) {
  if (!modelo.duracion_activa) return 1;
  const m = baja.partidos_sin || 0;
  const n = baja.partidos_equipo || 0;
  if (m <= 0 || n <= 0) return 1;
  return Math.max(0, 1 - m / n);
}

// Por cuánto se multiplican los goles de un equipo con esas bajas.
// Una baja EN DUDA (tocado, entrenando aparte) pesa la mitad: el factor_duda del PC.
function factorDeBajas(bajas, modelo) {
  if (!modelo.bajas_activas) return 1;
  const duda = modelo.factor_duda === undefined ? 0.5 : modelo.factor_duda;
  let marca = 1;
  for (const b of bajas || []) {
    if (b.quitada) continue;
    const parte = Math.min(Math.max(b.parte || 0, 0), 1);
    const peso = (b.duda ? duda : 1) * factorDuracion(b, modelo);
    marca *= Math.max(1 - parte * modelo.factor_sustitucion * peso, 0);
  }
  return Math.max(marca, 0);
}

// El efecto de una baja suelta, para enseñarlo: el que se aplica y el completo.
function efectoDeBaja(baja, modelo) {
  const parte = Math.min(Math.max(baja.parte || 0, 0), 1);
  const duda = modelo.factor_duda === undefined ? 0.5 : modelo.factor_duda;
  const entero = -parte * modelo.factor_sustitucion * (baja.duda ? duda : 1);
  return { aplicado: entero * factorDuracion(baja, modelo), entero };
}

/**
 * Los porcentajes del partido con esas bajas.
 * `bajas` = { local: [{nombre, parte}], visitante: [...] }.
 * Devuelve tantos por ciento (0..100), como el panel.
 */
function conBajas(recalculo, modelo, bajas, signosForzados) {
  const marcaL = factorDeBajas(bajas && bajas.local, modelo);
  const marcaV = factorDeBajas(bajas && bajas.visitante, modelo);
  const lamL = recalculo.lam[0] * marcaL;
  const lamV = recalculo.lam[1] * marcaV;
  const fuentes = Object.assign({}, recalculo.fuentes);
  fuentes.C = fuenteC(lamL, lamV, modelo.max_goles, modelo.rho);
  const crudos = combinar(fuentes, modelo.pesos);
  const t = conFactores(crudos, modelo.factores);
  return {
    pct: t.map(x => x * 100),
    lam: [lamL, lamV],
    factores: [marcaL, marcaV],
    propuesta: proponer(t, modelo.umbrales, signosForzados)
  };
}

window.Modelo = {
  conBajas, fuenteC, combinar, conFactores, proponer, repartoEnteros,
  factorDeBajas, factorDuracion, efectoDeBaja
};
})();
