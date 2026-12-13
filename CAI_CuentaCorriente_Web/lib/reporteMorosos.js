// ============================================================================
//  reporteMorosos.js : lee el "Reporte de socios morosos" que genera el
//  sistema de la caja. No es una tabla con encabezados, sino un reporte
//  agrupado por socio:
//
//     1001 | NOMBRE APELLIDO APELLIDO                        <- fila del socio
//          | 2026-11-30 | PAGO 2 DE 4 |  ...  | 525.26       <- un pago vencido
//          |            |             |  ...  | 525.26       <- subtotal del socio
//          | 2026-12-13                                       <- pie de página (fecha del reporte)
//
//  Las filas se reconocen por su CONTENIDO (no por la posición de la
//  columna), así que funciona aunque el reporte mueva sus columnas.
// ============================================================================
import { convertirFecha, convertirNumero } from './importador.js';

const PATRON_PAGO = /^PAGO\s+(\d+)\s+DE\s+(\d+)/i;   // "PAGO 16 DE 24"
const PATRON_FOLIO = /^[A-Z]{1,5}-?\d{4,}$/i;          // "PT0001234"
const MINIMO_PAGOS_PARA_RECONOCERLO = 2;

/** Celdas con contenido de una fila, ya sin espacios sobrantes. */
function celdasConDato(fila) {
  return (fila || []).map(v => String(v ?? '').trim()).filter(v => v !== '');
}

/**
 * Fecha escrita como fecha (2026-11-30, 30/11/2026...). Un número solo NO se toma
 * como fecha, porque un importe como 73656.66 parecería un número de serie de Excel.
 */
function fechaDeTexto(celda) {
  return /^-?[\d.,]+$/.test(celda) ? null : convertirFecha(celda);
}

/** Qué tipo de fila es: 'socio' | 'pago' | 'subtotal' | 'fecha' | 'otra'. */
function clasificarFila(fila) {
  const celdas = celdasConDato(fila);
  if (!celdas.length) return { tipo: 'vacia' };

  const textoPago = celdas.find(c => PATRON_PAGO.test(c));
  if (textoPago) {
    const fecha = celdas.map(fechaDeTexto).find(Boolean);
    // Folio de la remisión, si el reporte lo trae (p. ej. "PT0001234")
    const folio = celdas.find(c => PATRON_FOLIO.test(c)) || null;
    // El importe del pago es el PRIMER número de la fila (la fecha, el texto del pago y el folio no cuentan).
    // Si el reporte ya trae columnas de IMM e importe con IMM, vienen después y se ignoran:
    // el sistema calcula el moratorio por su cuenta.
    const numeros = celdas.filter(c => c !== textoPago && c !== folio && !fechaDeTexto(c) && convertirNumero(c) !== null);
    const importe = numeros.length ? convertirNumero(numeros[0]) : null;
    const [, numeroPago, totalPagos] = textoPago.match(PATRON_PAGO);
    return { tipo: 'pago', fecha, folio, importe, numeroPago: Number(numeroPago), totalPagos: Number(totalPagos) };
  }
  // Socio: un número entero (No. de socio) seguido de un nombre con letras
  if (celdas.length === 2 && /^\d{1,10}$/.test(celdas[0].replace(/\.0+$/, '')) && /[A-ZÁÉÍÓÚÑ]{2,}/i.test(celdas[1]) && !/CAI|REPORTE/i.test(celdas[1])) {
    return { tipo: 'socio', numSocio: celdas[0].replace(/\.0+$/, ''), nombre: celdas[1].replace(/\s+/g, ' ') };
  }
  if (celdas.length === 1 && fechaDeTexto(celdas[0])) return { tipo: 'fecha', fecha: fechaDeTexto(celdas[0]) };
  if (celdas.length === 1 && convertirNumero(celdas[0]) !== null) return { tipo: 'subtotal', importe: convertirNumero(celdas[0]) };
  return { tipo: 'otra' };
}

/** ¿El libro tiene la forma del reporte agrupado? Devuelve el índice de la hoja o -1. */
export function buscarReporteMorosos(hojas) {
  return hojas.findIndex(hoja => {
    let pagos = 0, socios = 0;
    for (const fila of hoja.filas) {
      const { tipo } = clasificarFila(fila);
      if (tipo === 'pago') pagos++;
      if (tipo === 'socio') socios++;
    }
    return pagos >= MINIMO_PAGOS_PARA_RECONOCERLO && socios >= 1;
  });
}

/**
 * Convierte el reporte en una cuenta por socio.
 * @returns {{registros: object[], errores: string[], avisos: string[], fechaReporte: string|null, filasLeidas: number}}
 */
export function leerReporteMorosos(hoja) {
  const registros = [];
  const errores = [];
  const avisos = [];
  const fechasDePie = new Map();   // fecha -> veces que aparece al pie de página
  let socioActual = null;
  let filasLeidas = 0;

  hoja.filas.forEach((fila, indice) => {
    const numeroFila = indice + 1;
    const info = clasificarFila(fila);
    switch (info.tipo) {
      case 'socio':
        socioActual = { numSocio: info.numSocio, socio: info.nombre, pagosVencidos: [], subtotal: null, fila: numeroFila };
        registros.push(socioActual);
        filasLeidas++;
        break;
      case 'pago':
        if (!socioActual) { errores.push(`Fila ${numeroFila}: pago vencido sin socio arriba.`); break; }
        if (info.importe === null || !info.fecha) {
          errores.push(`Fila ${numeroFila} (${socioActual.socio}): no se pudo leer la fecha o el importe del pago.`);
          break;
        }
        socioActual.pagosVencidos.push({
          fecha: info.fecha, descripcion: `Pago ${info.numeroPago} de ${info.totalPagos}`,
          folio: info.folio, numeroPago: info.numeroPago, totalPagos: info.totalPagos, importe: info.importe
        });
        break;
      case 'subtotal':
        if (socioActual && socioActual.subtotal === null) socioActual.subtotal = info.importe;
        break;
      case 'fecha':
        fechasDePie.set(info.fecha, (fechasDePie.get(info.fecha) || 0) + 1);
        break;
      default:
        break; // títulos, encabezados de página, filas vacías
    }
  });

  // La fecha que más se repite al pie de página es la fecha del reporte (fecha de corte)
  const fechaReporte = [...fechasDePie].sort((a, b) => b[1] - a[1])[0]?.[0] || null;

  const cuentas = [];
  for (const socio of registros) {
    if (!socio.pagosVencidos.length) {
      errores.push(`Fila ${socio.fila} (${socio.socio}): el socio no tiene pagos vencidos.`);
      continue;
    }
    const centavos = socio.pagosVencidos.reduce((total, pago) => total + Math.round(pago.importe * 100), 0);
    const importeAtrasado = centavos / 100;
    if (socio.subtotal !== null && Math.abs(socio.subtotal - importeAtrasado) > 0.009) {
      avisos.push(`${socio.socio}: el subtotal del reporte (${socio.subtotal}) no coincide con la suma de sus pagos (${importeAtrasado}); se usó la suma.`);
    }
    const fechas = socio.pagosVencidos.map(p => p.fecha).sort();
    cuentas.push({
      numSocio: socio.numSocio,
      socio: socio.socio,
      pagosAtrasados: socio.pagosVencidos.length,
      fechaPrimerAtraso: fechas[0],
      fechaUltimoAtraso: fechas[fechas.length - 1],
      importeAtrasado,
      pagosVencidos: socio.pagosVencidos.sort((a, b) => a.fecha.localeCompare(b.fecha))
    });
  }
  return { registros: cuentas, errores, avisos, fechaReporte, filasLeidas };
}
