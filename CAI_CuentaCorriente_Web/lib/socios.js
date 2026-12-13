// ============================================================================
//  socios.js : padrón de socios de la caja de ahorro (altas, bajas y reingresos)
//
//  Cada socio se guarda así:
//  {
//    numSocio, nombre, empresa,
//    fechaIngreso            primera vez que entró a la caja
//    fechaUltimoReingreso    si fue dado de baja y volvió (mismo número de socio)
//    estatus                 'Activo' | 'Baja'
//    baja                    datos de la baja vigente (null si está activo)
//    movimientos             historial: Alta, Baja, Reingreso, Actualización
//  }
// ============================================================================
import * as repositorio from './repositorio.js';
import { PLAZOS_REINGRESO, MOTIVOS_BAJA, normalizarPlazoReingreso } from './esquemas.js';
// MOTIVOS_BAJA se vuelve a exportar abajo para que la pantalla muestre la lista

/** Error causado por datos del usuario (el servidor responde 400, no 500). */
export class ErrorValidacion extends Error {
  constructor(mensaje) { super(mensaje); this.name = 'ErrorValidacion'; }
}

export const ESTATUS_ACTIVO = 'Activo';
export const ESTATUS_BAJA = 'Baja';

function hoy() {
  const h = new Date();
  return new Date(Date.UTC(h.getFullYear(), h.getMonth(), h.getDate())).toISOString().slice(0, 10);
}

function sumarMeses(fechaIso, meses) {
  const [anio, mes, dia] = fechaIso.split('-').map(Number);
  const ultimoDia = new Date(Date.UTC(anio, mes - 1 + meses + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anio, mes - 1 + meses, Math.min(dia, ultimoDia))).toISOString().slice(0, 10);
}

function esFechaValida(texto) {
  return /^\d{4}-\d{2}-\d{2}$/.test(texto || '') && !isNaN(Date.parse(texto));
}

function nuevoMovimiento(tipo, fecha, detalle, usuario) {
  return { tipo, fecha, detalle, usuario, registrado: new Date().toISOString() };
}

function buscarSocio(socios, numSocio) {
  return socios.find(s => s.numSocio === String(numSocio).trim());
}

// ---- Altas ----------------------------------------------------------------------------
/**
 * Clasifica las filas de un archivo de altas sin guardar nada:
 *   Nuevo      el número de socio no existe
 *   Reingreso  existe pero está dado de baja: se reactiva con el mismo número
 *   Ya activo  ya está dado de alta: se omite
 */
export function clasificarAltas(registros) {
  const socios = repositorio.obtenerSocios();
  return registros.map(r => {
    const existente = buscarSocio(socios, r.numSocio);
    let accion = 'Nuevo';
    if (existente) accion = existente.estatus === ESTATUS_BAJA ? 'Reingreso' : 'Ya activo';
    return { ...r, accion };
  });
}

/** Guarda las altas del archivo. Devuelve cuántos nuevos, reingresos y omitidos hubo. */
export function aplicarAltas(registros, usuario) {
  const socios = repositorio.obtenerSocios();
  const conteo = { nuevos: 0, reingresos: 0, omitidos: 0 };

  for (const r of registros) {
    const existente = buscarSocio(socios, r.numSocio);
    if (!existente) {
      socios.push({
        numSocio: r.numSocio, nombre: r.socio, empresa: r.empresa, fechaIngreso: r.fechaIngreso,
        fechaUltimoReingreso: null, estatus: ESTATUS_ACTIVO, baja: null,
        movimientos: [nuevoMovimiento('Alta', r.fechaIngreso, 'Alta por carga de archivo', usuario)]
      });
      conteo.nuevos++;
    } else if (existente.estatus === ESTATUS_BAJA) {
      // Si la fecha del archivo es anterior a la baja (p. ej. es la fecha de ingreso
      // original), el reingreso se registra con la fecha de hoy.
      const fechaReingreso = r.fechaIngreso >= existente.baja.fecha ? r.fechaIngreso : hoy();
      reactivar(existente, { fechaReingreso, empresa: r.empresa, nombre: r.socio,
        observaciones: 'Reingreso por carga de archivo' }, usuario);
      conteo.reingresos++;
    } else {
      conteo.omitidos++;
    }
  }
  repositorio.guardarSocios(socios);
  return conteo;
}

/** Alta de un solo socio desde el formulario. */
export function altaIndividual(datos, usuario) {
  const numSocio = String(datos.numSocio ?? '').trim();
  const nombre = String(datos.nombre ?? '').trim().replace(/\s+/g, ' ');
  const empresa = String(datos.empresa ?? '').trim().replace(/\s+/g, ' ');
  if (!numSocio) throw new ErrorValidacion('Escriba el número de socio.');
  if (!nombre) throw new ErrorValidacion('Escriba el nombre completo.');
  if (!empresa) throw new ErrorValidacion('Escriba la empresa donde labora.');
  if (!esFechaValida(datos.fechaIngreso)) throw new ErrorValidacion('Indique la fecha de ingreso a la caja.');

  const socios = repositorio.obtenerSocios();
  const existente = buscarSocio(socios, numSocio);
  if (existente && existente.estatus === ESTATUS_ACTIVO) throw new ErrorValidacion(`El socio ${numSocio} ya está dado de alta (${existente.nombre}).`);
  if (existente) {
    throw new ErrorValidacion(`El socio ${numSocio} está dado de baja. Use "Reactivar" en Carga de bajas para darlo de alta con el mismo número.`);
  }
  socios.push({
    numSocio, nombre, empresa, fechaIngreso: datos.fechaIngreso, fechaUltimoReingreso: null,
    estatus: ESTATUS_ACTIVO, baja: null,
    movimientos: [nuevoMovimiento('Alta', datos.fechaIngreso, 'Alta individual', usuario)]
  });
  repositorio.guardarSocios(socios);
}

// ---- Bajas -------------------------------------------------------------------------------
/**
 * Da de baja a uno o varios socios.
 * @param {object} datos { numSocios[], fechaBaja, motivo, plazoReingreso, fechaEstimadaReingreso?, observaciones }
 */
export function darDeBaja(datos, usuario) {
  const numeros = [...new Set((datos.numSocios || []).map(n => String(n).trim()).filter(Boolean))];
  if (!numeros.length) throw new ErrorValidacion('Seleccione al menos un socio.');
  if (!esFechaValida(datos.fechaBaja)) throw new ErrorValidacion('Indique la fecha de baja.');

  const socios = repositorio.obtenerSocios();
  const errores = [];
  let procesados = 0;
  for (const numSocio of numeros) {
    const error = bajaDeUnSocio(socios, numSocio, datos, usuario);
    if (error) errores.push(error); else procesados++;
  }
  if (procesados) repositorio.guardarSocios(socios);
  return { procesados, errores };
}

/** Marca la baja de un socio dentro de la lista (sin guardar). Devuelve un error o null. */
function bajaDeUnSocio(socios, numSocio, datos, usuario) {
  const socio = buscarSocio(socios, numSocio);
  if (!socio) return `Socio ${numSocio}: no existe en el padrón.`;
  if (socio.estatus === ESTATUS_BAJA) return `Socio ${numSocio}: ya estaba dado de baja.`;

  const motivo = String(datos.motivo || '').trim().slice(0, 80) || 'Otro';
  const plazoReingreso = PLAZOS_REINGRESO[datos.plazoReingreso] ? datos.plazoReingreso : 'Sin definir';
  const meses = PLAZOS_REINGRESO[plazoReingreso].meses;
  // Fecha estimada de reingreso: la indicada por el usuario o la calculada según el plazo
  const fechaEstimadaReingreso = esFechaValida(datos.fechaEstimadaReingreso)
    ? datos.fechaEstimadaReingreso
    : (meses ? sumarMeses(datos.fechaBaja, meses) : null);

  socio.estatus = ESTATUS_BAJA;
  socio.baja = {
    fecha: datos.fechaBaja, motivo, plazoReingreso, fechaEstimadaReingreso,
    observaciones: String(datos.observaciones || '').trim().slice(0, 300), usuario
  };
  socio.movimientos.push(nuevoMovimiento('Baja', datos.fechaBaja,
    `${motivo} · ${plazoReingreso}${socio.baja.observaciones ? ' · ' + socio.baja.observaciones : ''}`, usuario));
  return null;
}

export { MOTIVOS_BAJA };

/** Revisa las filas de un archivo de bajas sin guardar nada. */
export function clasificarBajas(registros) {
  const socios = repositorio.obtenerSocios();
  return registros.map(r => {
    const socio = buscarSocio(socios, r.numSocio);
    let accion = 'Se dará de baja';
    if (!socio) accion = 'No existe (se omite)';
    else if (socio.estatus === ESTATUS_BAJA) accion = 'Ya estaba de baja (se omite)';
    return { ...r, socio: socio ? socio.nombre : '', accion };
  });
}

/** Aplica un archivo de bajas: cada fila puede traer su propia fecha, motivo y plazo. */
export function aplicarBajas(registros, usuario) {
  const socios = repositorio.obtenerSocios();
  let procesados = 0;
  const errores = [];
  for (const r of registros) {
    const error = bajaDeUnSocio(socios, r.numSocio, {
      fechaBaja: r.fechaBaja || hoy(), motivo: r.motivo || 'Otro',
      plazoReingreso: normalizarPlazoReingreso(r.plazoReingreso), observaciones: r.observaciones
    }, usuario);
    if (error) errores.push(error); else procesados++;
  }
  if (procesados) repositorio.guardarSocios(socios); // se guarda una sola vez
  return { procesados, omitidos: errores.length, errores };
}

// ---- Reingresos (volver a dar de alta con el mismo número de socio) ----------------------
export function reingresar(datos, usuario) {
  if (!esFechaValida(datos.fechaReingreso)) throw new ErrorValidacion('Indique la fecha de reingreso.');
  const socios = repositorio.obtenerSocios();
  const socio = buscarSocio(socios, datos.numSocio);
  if (!socio) throw new ErrorValidacion('El socio no existe.');
  if (socio.estatus !== ESTATUS_BAJA) throw new ErrorValidacion('El socio ya está activo.');
  if (socio.baja && datos.fechaReingreso < socio.baja.fecha) throw new ErrorValidacion('La fecha de reingreso no puede ser anterior a la baja.');
  reactivar(socio, datos, usuario);
  repositorio.guardarSocios(socios);
  return socio;
}

function reactivar(socio, { fechaReingreso, empresa, nombre, observaciones }, usuario) {
  const bajaAnterior = socio.baja;
  socio.estatus = ESTATUS_ACTIVO;
  socio.fechaUltimoReingreso = fechaReingreso;
  if (empresa && empresa.trim()) socio.empresa = empresa.trim();
  if (nombre && nombre.trim()) socio.nombre = nombre.trim();
  socio.baja = null;
  const tiempoFuera = bajaAnterior ? ` · estuvo de baja desde ${bajaAnterior.fecha} (${bajaAnterior.plazoReingreso})` : '';
  socio.movimientos.push(nuevoMovimiento('Reingreso', fechaReingreso,
    `Reingreso con el mismo número de socio${tiempoFuera}${observaciones ? ' · ' + String(observaciones).trim().slice(0, 300) : ''}`, usuario));
}
