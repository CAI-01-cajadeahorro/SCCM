// ============================================================================
//  importador.js : convierte "cualquier acomodo" de Excel a los campos del
//  sistema.
//
//  Pasos:
//   1. Busca, en todas las hojas, la fila que parece de encabezados
//      (la que tiene más nombres de columna reconocibles).
//   2. Relaciona cada campo del sistema con una columna del archivo, por su
//      nombre (sinónimos). El usuario puede corregir esa relación en pantalla.
//   3. Convierte cada fila (números con $ y comas, fechas en varios formatos,
//      planes "Q"/"Quincenal", etc.) y reporta las filas con errores.
// ============================================================================

const FILAS_A_REVISAR = 40; // el encabezado se busca en las primeras 40 filas

// ---- 1 y 2. Detectar hoja, fila de encabezados y relación de columnas ----------------
/**
 * @param {{nombre: string, filas: string[][]}[]} hojas
 * @param {object} esquema  ver esquemas.js
 * @param {number} [hojaElegida] índice de hoja indicado por el usuario
 * @returns {{indiceHoja: number, filaEncabezado: number, mapeo: Object<string, number|null>}}
 */
export function detectarEstructura(hojas, esquema, hojaElegida) {
  let mejor = { puntos: -1, indiceHoja: 0, filaEncabezado: 0, mapeo: {} };
  const indicesHoja = hojaElegida !== undefined ? [hojaElegida] : hojas.map((_, i) => i);

  for (const indiceHoja of indicesHoja) {
    const filas = hojas[indiceHoja]?.filas || [];
    for (let numeroFila = 0; numeroFila < Math.min(filas.length, FILAS_A_REVISAR); numeroFila++) {
      const encabezados = filas[numeroFila] || [];
      if (!encabezados.some(celda => String(celda ?? '').trim())) continue;
      const mapeo = relacionarColumnas(encabezados, esquema);
      // Los campos requeridos pesan más que los opcionales
      const puntos = esquema.campos.reduce((total, campo) =>
        total + (mapeo[campo.clave] !== null ? (campo.requerido ? 3 : 1) : 0), 0);
      if (puntos > mejor.puntos) mejor = { puntos, indiceHoja, filaEncabezado: numeroFila, mapeo };
    }
  }
  return { indiceHoja: mejor.indiceHoja, filaEncabezado: mejor.filaEncabezado, mapeo: mejor.mapeo };
}

/** Relaciona cada campo con la columna cuyo encabezado se le parece más. */
export function relacionarColumnas(encabezados, esquema) {
  const candidatos = [];
  encabezados.forEach((encabezado, indiceColumna) => {
    const textoEncabezado = normalizarEncabezado(encabezado);
    if (!textoEncabezado) return;
    for (const campo of esquema.campos) {
      const puntos = parecido(textoEncabezado, campo);
      if (puntos > 0) candidatos.push({ clave: campo.clave, indiceColumna, puntos });
    }
  });

  // Se asignan primero las coincidencias más fuertes; cada columna se usa una sola vez
  candidatos.sort((a, b) => b.puntos - a.puntos);
  const mapeo = Object.fromEntries(esquema.campos.map(c => [c.clave, null]));
  const columnasUsadas = new Set();
  for (const { clave, indiceColumna } of candidatos) {
    if (mapeo[clave] !== null || columnasUsadas.has(indiceColumna)) continue;
    mapeo[clave] = indiceColumna;
    columnasUsadas.add(indiceColumna);
  }
  return mapeo;
}

/** Qué tanto se parece un encabezado a un campo: 0 = nada. */
function parecido(textoEncabezado, campo) {
  const conEspacios = ` ${textoEncabezado} `;
  // Palabras excluidas: "NO " (con espacio al final) busca la palabra completa;
  // "ATRAS" (sin espacio) busca el inicio de palabra (ATRASO, ATRASADO...).
  const excluido = (campo.excluir || []).some(palabra => {
    const p = normalizarEncabezado(palabra);
    return palabra.endsWith(' ') ? conEspacios.includes(` ${p} `) : conEspacios.includes(` ${p}`) || conEspacios.includes(p);
  });
  if (excluido) return 0;
  let mejor = 0;
  for (const sinonimo of campo.sinonimos) {
    const s = normalizarEncabezado(sinonimo);
    if (textoEncabezado === s) mejor = Math.max(mejor, 100 + s.length);           // igual
    else if (conEspacios.includes(` ${s} `)) mejor = Math.max(mejor, 50 + s.length); // contiene la(s) palabra(s)
  }
  return mejor;
}

/** "No. de Socio" -> "NO DE SOCIO"  (mayúsculas, sin acentos ni signos) */
export function normalizarEncabezado(texto) {
  return String(texto ?? '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Z0-9%]+/g, ' ').trim();
}

// ---- 3. Convertir las filas ------------------------------------------------------------
/**
 * @returns {{registros: object[], errores: string[], filasLeidas: number, filasOmitidas: number}}
 */
export function convertirFilas(filas, filaEncabezado, mapeo, esquema) {
  const resultado = { registros: [], errores: [], filasLeidas: 0, filasOmitidas: 0 };
  const clavesVistas = new Set();

  for (let i = filaEncabezado + 1; i < filas.length; i++) {
    const fila = filas[i] || [];
    const textoDe = clave => (mapeo[clave] === null || mapeo[clave] === undefined ? '' : String(fila[mapeo[clave]] ?? '').trim());

    if (fila.every(celda => !String(celda ?? '').trim())) continue; // fila vacía
    // Filas de totales o subtítulos (sin número de socio y con la palabra TOTAL)
    if (!textoDe('numSocio') && fila.some(celda => /\bTOTAL/i.test(String(celda ?? '')))) {
      resultado.filasOmitidas++;
      continue;
    }
    resultado.filasLeidas++;

    const registro = {};
    const problemas = [];
    for (const campo of esquema.campos) {
      const texto = textoDe(campo.clave);
      if (texto === '') { registro[campo.clave] = null; continue; }
      const valor = convertirValor(texto, campo.tipo);
      if (valor === null) problemas.push(`${campo.titulo.toLowerCase()} inválido ("${texto.slice(0, 30)}")`);
      registro[campo.clave] = valor;
    }

    for (const campo of esquema.campos) {
      if (campo.requerido && (registro[campo.clave] === null || registro[campo.clave] === '') &&
          !problemas.some(p => p.startsWith(campo.titulo.toLowerCase()))) {
        problemas.push(`falta ${campo.titulo.toLowerCase()}`);
      }
    }
    if (!problemas.length) problemas.push(...esquema.validar(registro));

    if (esquema.claveUnica && registro.numSocio) {
      if (clavesVistas.has(registro.numSocio)) problemas.push('número de socio repetido en el archivo');
      clavesVistas.add(registro.numSocio);
    }

    if (problemas.length) {
      resultado.errores.push(`Fila ${i + 1}${registro.socio ? ' (' + registro.socio + ')' : ''}: ${problemas.join(', ')}`);
    } else {
      resultado.registros.push(registro);
    }
  }
  return resultado;
}

export function convertirValor(texto, tipo) {
  switch (tipo) {
    case 'clave': return texto.replace(/\.0+$/, '').replace(/\s+/g, '');
    case 'texto': return texto.replace(/\s+/g, ' ');
    case 'entero': {
      const numero = convertirNumero(texto);
      return numero !== null && Number.isInteger(numero) && numero >= 0 ? numero : null;
    }
    case 'moneda': {
      const numero = convertirNumero(texto);
      return numero === null ? null : Math.round(Number((numero * 100).toPrecision(12))) / 100;
    }
    case 'fecha': return convertirFecha(texto);
    case 'plan': return normalizarPlan(texto);
    default: return texto;
  }
}

/** "$1,234.50", "1.234,50", "(500)", "1 234" -> número; null si no es número. */
export function convertirNumero(texto) {
  let t = String(texto).replace(/[$\s ]|MXN|M\.N\./gi, '');
  let negativo = false;
  if (/^\(.*\)$/.test(t)) { negativo = true; t = t.slice(1, -1); }
  if (t.startsWith('-')) { negativo = true; t = t.slice(1); }

  const tieneComa = t.includes(','), tienePunto = t.includes('.');
  if (tieneComa && tienePunto) {
    // El separador que aparece al final es el decimal
    t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (tieneComa) {
    t = /^\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  } else if ((t.match(/\./g) || []).length > 1) {
    t = t.replace(/\./g, ''); // 1.234.567
  }
  if (!/^\d*\.?\d+(e[-+]?\d+)?$/i.test(t)) return null;
  const numero = Number(t);
  return negativo ? -numero : numero;
}

const MESES = {
  ENE: 1, JAN: 1, FEB: 2, MAR: 3, ABR: 4, APR: 4, MAY: 5, JUN: 6, JUL: 7, AGO: 8, AUG: 8,
  SEP: 9, SET: 9, OCT: 10, NOV: 11, DIC: 12, DEC: 12
};

/**
 * Acepta: 2026-02-19 · 19/02/2026 · 19-02-26 · 19.02.2026 · 19-feb-2026 ·
 * 19 de febrero de 2026 · número de serie de Excel.  Devuelve "AAAA-MM-DD" o null.
 * Si día y mes son ambiguos (ambos ≤ 12) se asume día/mes, como se usa en México.
 */
export function convertirFecha(texto) {
  const t = String(texto).trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  let anio, mes, dia, m;

  if ((m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/))) {
    [, anio, mes, dia] = m;
  } else if ((m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:\s.*)?$/))) {
    [, dia, mes, anio] = m;
    if (Number(mes) > 12 && Number(dia) <= 12) [dia, mes] = [mes, dia]; // venía como mes/día
  } else if ((m = t.match(/^(\d{1,2})(?:\s+DE\s+|[-/. ]+)([A-Z]{3,})\.?(?:\s+DE\s+|[-/. ]+)(\d{2}|\d{4})$/))) {
    dia = m[1]; mes = MESES[m[2].slice(0, 3)]; anio = m[3];
  } else if (/^\d+(\.\d+)?$/.test(t) && Number(t) > 20000 && Number(t) < 80000) {
    const ms = Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 86400000;
    return new Date(ms).toISOString().slice(0, 10);
  } else {
    return null;
  }

  if (!mes) return null;
  if (String(anio).length === 2) anio = (Number(anio) < 70 ? 2000 : 1900) + Number(anio);
  const fecha = new Date(Date.UTC(Number(anio), Number(mes) - 1, Number(dia)));
  if (fecha.getUTCFullYear() !== Number(anio) || fecha.getUTCMonth() !== Number(mes) - 1 || fecha.getUTCDate() !== Number(dia)) {
    return null; // fecha imposible, p. ej. 31/02
  }
  return fecha.toISOString().slice(0, 10);
}

/** "Q", "Qna", "quincenal" -> "QUINCENAL"; "M", "Mensual" -> "MENSUAL"; etc. */
export function normalizarPlan(texto) {
  const t = normalizarEncabezado(texto);
  if (/^(Q|QNA|QUINC)/.test(t)) return 'QUINCENAL';
  if (/^(M|MEN|MES)/.test(t)) return 'MENSUAL';
  if (/^(S|SEM)/.test(t)) return 'SEMANAL';
  if (/^(C|CAT|CATORC|14)/.test(t)) return 'CATORCENAL';
  if (/^(B|BIM)/.test(t)) return 'BIMESTRAL';
  return t || null;
}
