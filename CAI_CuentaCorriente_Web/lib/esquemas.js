// ============================================================================
//  esquemas.js : campos que maneja el sistema en cada tipo de carga.
//
//  Para cada campo se indica:
//    clave       nombre interno
//    titulo      cómo se muestra en pantalla
//    columna     encabezado al exportar (igual que el archivo actual)
//    tipo        clave | texto | entero | moneda | fecha | plan
//    requerido   si la fila no lo trae, se rechaza
//    sinonimos   encabezados que se reconocen al subir un archivo
//    excluir     palabras que, si aparecen en el encabezado, NO es este campo
// ============================================================================

// ---- Interés moratorio (IMM) -------------------------------------------------------
//  Por cada pago vencido:
//    días = fecha de corte − fecha de vencimiento del pago
//    si días >= 10:  IMM = importe × tasa mensual × (días / 30.4)     (interés simple)
//    si no:          IMM = 0
//    total a pagar del pago = importe + IMM
/** Tasa de interés moratorio MENSUAL (3 %). */
export const TASA_MOROSIDAD = 0.03;
/** Días que se consideran un mes para el moratorio. */
export const DIAS_POR_MES = 30.4;
/** Antes de estos días de atraso el pago no genera moratorio. */
export const DIAS_MINIMOS_MORATORIO = 10;
/**
 * El sistema de estados de cuenta calcula el IMM sobre el importe SIN centavos
 * (p. ej. pago de $7,375.93 -> base $7,375). Así coincide al centavo con sus estados
 * de cuenta. Poner en false para calcular sobre el importe con centavos.
 */
export const IMM_SOBRE_PESOS_ENTEROS = true;

export const PLAZOS_REINGRESO = {
  'Corto plazo': { descripcion: 'hasta 3 meses', meses: 3 },
  'Mediano plazo': { descripcion: 'de 3 a 12 meses', meses: 12 },
  'Largo plazo': { descripcion: 'más de 12 meses', meses: 24 },
  'Sin definir': { descripcion: 'sin fecha estimada', meses: null }
};

export const MOTIVOS_BAJA = [
  'Renuncia a la empresa', 'Retiro voluntario de la caja', 'Término de contrato', 'Despido',
  'Jubilación', 'Incapacidad', 'Fallecimiento', 'Otro'
];

// Campos que se repiten en varios esquemas
const numeroDeSocio = {
  clave: 'numSocio', titulo: 'No. socio', columna: 'NUM_SOCIO', tipo: 'clave', requerido: true,
  sinonimos: ['NUM SOCIO', 'NO SOCIO', 'NUMERO SOCIO', 'NUMERO DE SOCIO', 'NO DE SOCIO', 'NUM DE SOCIO',
    'N SOCIO', 'ID SOCIO', 'CLAVE SOCIO', 'CLAVE DE SOCIO', 'SOCIO NO', 'FOLIO SOCIO', 'NUMERO', 'NUM', 'NO', 'ID', 'CLAVE'],
  excluir: ['NOMBRE', 'EMPLEADO']
};
// El nombre del socio siempre viene completo en UNA sola columna (nombre y apellidos)
const nombreDelSocio = (titulo, columna) => ({
  clave: 'socio', titulo, columna, tipo: 'texto', requerido: true,
  sinonimos: ['SOCIO', 'NOMBRE COMPLETO', 'NOMBRE COMPLETO DEL SOCIO', 'NOMBRE DEL SOCIO', 'NOMBRE SOCIO',
    'NOMBRE Y APELLIDOS', 'APELLIDOS Y NOMBRE', 'APELLIDOS Y NOMBRES', 'NOMBRE', 'NOMBRES',
    'ACREDITADO', 'CLIENTE', 'TRABAJADOR'],
  excluir: ['NUM', 'NO ', 'NUMERO', 'CLAVE', 'ID ', 'EMPRESA', 'FECHA']
});
const empresa = (requerido) => ({
  clave: 'empresa', titulo: 'Empresa', columna: 'EMPRESA', tipo: 'texto', requerido,
  sinonimos: ['EMPRESA', 'NOMBRE EMPRESA', 'EMPRESA DONDE LABORA', 'PATRON', 'RAZON SOCIAL', 'CENTRO DE TRABAJO', 'COMPANIA', 'DEPENDENCIA', 'UNIDAD'],
  excluir: ['FECHA', 'NUM', 'CLAVE']
});
const fechaOtorgamiento = (requerido) => ({
  clave: 'fechaOtorgamiento', titulo: 'Fecha otorg.', columna: 'FECHA_OTORGAMIENTO', tipo: 'fecha', requerido,
  sinonimos: ['FECHA OTORGAMIENTO', 'FECHA DE OTORGAMIENTO', 'FECHA PRESTAMO', 'FECHA DEL PRESTAMO', 'FECHA CREDITO',
    'FECHA DE DISPOSICION', 'FECHA DISPOSICION', 'OTORGAMIENTO', 'FECHA INICIO', 'FECHA'],
  excluir: ['PAGO', 'VENC', 'ULTIM', 'CORTE', 'INGRESO', 'ALTA', 'BAJA']
});
const planDePagos = (requerido) => ({
  clave: 'planPagos', titulo: 'Plan', columna: 'PLAN_PAGOS', tipo: 'plan', requerido,
  sinonimos: ['PLAN PAGOS', 'PLAN DE PAGOS', 'PERIODICIDAD', 'FRECUENCIA', 'FRECUENCIA DE PAGO', 'TIPO DE PAGO', 'PERIODO', 'PLAN']
});
const montoOtorgado = (requerido) => ({
  clave: 'montoOtorgado', titulo: 'Monto otorgado', columna: 'MONTO_OTORGADO', tipo: 'moneda', requerido,
  sinonimos: ['MONTO OTORGADO', 'IMPORTE OTORGADO', 'MONTO PRESTADO', 'MONTO DEL PRESTAMO', 'IMPORTE PRESTAMO',
    'MONTO CREDITO', 'CAPITAL', 'PRESTAMO', 'MONTO', 'IMPORTE'],
  excluir: ['SALDO', 'ATRAS', 'VENCID', 'PAGO', 'PEND', 'MORA', 'TOTAL']
});
const saldoPendiente = (requerido) => ({
  clave: 'saldoPendiente', titulo: 'Saldo pendiente', columna: 'SALDO_PENDIENTE', tipo: 'moneda', requerido,
  sinonimos: ['SALDO PENDIENTE', 'SALDO ACTUAL', 'SALDO INSOLUTO', 'SALDO TOTAL', 'ADEUDO', 'SALDO'],
  excluir: ['VENCID', 'ATRAS', 'MORA']
});

export const ESQUEMAS = {
  // ---- 3. Cuenta corriente de préstamos (mismo orden que prestamos_actuales.xlsx) ----
  prestamos: {
    titulo: 'Cuenta corriente de préstamos',
    hojaExportacion: 'Prestamos actuales',
    archivoExportacion: 'prestamos_actuales',
    pideFechaCorte: true,
    campos: [
      numeroDeSocio,
      nombreDelSocio('Socio', 'SOCIO'),
      empresa(true),
      fechaOtorgamiento(true),
      { clave: 'plazo', titulo: 'Plazo', columna: 'PLAZO', tipo: 'entero', requerido: true,
        sinonimos: ['PLAZO', 'NUMERO DE PAGOS', 'NUM PAGOS', 'TOTAL DE PAGOS', 'PAGOS TOTALES', 'PLAZO PAGOS'],
        excluir: ['PEND', 'REALIZ', 'ATRAS'] },
      planDePagos(true),
      montoOtorgado(true),
      { clave: 'pagosPendientes', titulo: 'Pagos pend.', columna: 'PAGOS_PEND', tipo: 'entero', requerido: true,
        sinonimos: ['PAGOS PEND', 'PAGOS PENDIENTES', 'PAGOS POR REALIZAR', 'PAGOS RESTANTES', 'PAGOS FALTANTES', 'NUM PAGOS PENDIENTES'] },
      saldoPendiente(true)
    ],
    validar(registro) {
      const errores = [];
      if (registro.pagosPendientes > registro.plazo) errores.push('pagos pendientes mayor que el plazo');
      if (registro.montoOtorgado <= 0) errores.push('monto otorgado debe ser mayor que cero');
      if (registro.saldoPendiente < 0) errores.push('saldo pendiente negativo');
      // El saldo puede ser mayor que el monto porque incluye intereses.
      return errores;
    }
  },

  // ---- 4. Cuentas de morosos ----
  morosos: {
    titulo: 'Cuentas morosos préstamos',
    hojaExportacion: 'Morosos',
    archivoExportacion: 'morosos_prestamos',
    pideFechaCorte: true,
    campos: [
      numeroDeSocio,
      nombreDelSocio('Socio', 'SOCIO'),
      empresa(false),
      fechaOtorgamiento(false),
      planDePagos(false),
      montoOtorgado(false),
      saldoPendiente(false),
      { clave: 'pagosAtrasados', titulo: 'Pagos atrasados', columna: 'PAGOS_ATRASADOS', tipo: 'entero', requerido: false,
        sinonimos: ['PAGOS ATRASADOS', 'PAGOS VENCIDOS', 'NUM PAGOS ATRASADOS', 'PAGOS EN ATRASO', 'PAGOS NO REALIZADOS', 'ABONOS VENCIDOS'] },
      { clave: 'diasAtraso', titulo: 'Días de atraso', columna: 'DIAS_ATRASO', tipo: 'entero', requerido: false,
        sinonimos: ['DIAS ATRASO', 'DIAS DE ATRASO', 'DIAS VENCIDOS', 'DIAS DE MORA', 'DIAS MORA', 'DIAS'] },
      // Fechas del pago vencido más antiguo y del más reciente (vienen en el "Reporte de socios morosos")
      { clave: 'fechaPrimerAtraso', titulo: 'Primer pago vencido', columna: 'PRIMER_PAGO_VENCIDO', tipo: 'fecha', requerido: false,
        sinonimos: ['PRIMER PAGO VENCIDO', 'FECHA PRIMER VENCIMIENTO', 'PRIMER VENCIMIENTO', 'FECHA DE VENCIMIENTO', 'FECHA VENCIMIENTO', 'VENCIMIENTO'],
        excluir: ['ULTIM'] },
      { clave: 'fechaUltimoAtraso', titulo: 'Último pago vencido', columna: 'ULTIMO_PAGO_VENCIDO', tipo: 'fecha', requerido: false,
        sinonimos: ['ULTIMO PAGO VENCIDO', 'FECHA ULTIMO VENCIMIENTO', 'ULTIMO VENCIMIENTO'] },
      { clave: 'importeAtrasado', titulo: 'Importe atrasado', columna: 'IMPORTE_ATRASADO', tipo: 'moneda', requerido: true,
        sinonimos: ['IMPORTE ATRASADO', 'MONTO ATRASADO', 'SALDO ATRASADO', 'IMPORTE VENCIDO', 'MONTO VENCIDO', 'SALDO VENCIDO',
          'ADEUDO VENCIDO', 'CAPITAL VENCIDO', 'ATRASO', 'VENCIDO', 'IMPORTE EN MORA', 'MONTO EN MORA'],
        excluir: ['DIAS', 'PAGOS', 'NUM', 'FECHA', '%', 'PORC'] }
    ],
    validar(registro) {
      const errores = [];
      if (registro.importeAtrasado <= 0) errores.push('importe atrasado debe ser mayor que cero');
      return errores;
    }
  },

  // ---- 1. Carga de altas (socios de la caja de ahorro) ----
  altas: {
    titulo: 'Carga de altas',
    hojaExportacion: 'Socios',
    archivoExportacion: 'altas_socios',
    pideFechaCorte: false,
    claveUnica: true, // un socio no puede venir dos veces en el mismo archivo
    campos: [
      numeroDeSocio,
      nombreDelSocio('Nombre completo', 'NOMBRE_COMPLETO'),
      empresa(true),
      { clave: 'fechaIngreso', titulo: 'Fecha de ingreso', columna: 'FECHA_INGRESO', tipo: 'fecha', requerido: true,
        sinonimos: ['FECHA INGRESO', 'FECHA DE INGRESO', 'FECHA DE INGRESO A LA CAJA', 'FECHA ALTA', 'FECHA DE ALTA',
          'INGRESO', 'ALTA', 'FECHA DE AFILIACION', 'AFILIACION', 'FECHA'],
        excluir: ['BAJA', 'NACIMIENTO', 'OTORG', 'PAGO'] }
    ],
    validar() { return []; }
  },

  // ---- 2. Carga de bajas por archivo (opcional; también se pueden seleccionar en pantalla) ----
  bajas: {
    titulo: 'Carga de bajas',
    hojaExportacion: 'Bajas',
    archivoExportacion: 'bajas_socios',
    pideFechaCorte: false,
    claveUnica: true,
    campos: [
      // Aquí no hay columna de nombre, así que un encabezado "Socio" también es el número
      { ...numeroDeSocio, sinonimos: [...numeroDeSocio.sinonimos, 'SOCIO', 'SOCIOS'] },
      { clave: 'fechaBaja', titulo: 'Fecha de baja', columna: 'FECHA_BAJA', tipo: 'fecha', requerido: false,
        sinonimos: ['FECHA BAJA', 'FECHA DE BAJA', 'BAJA', 'FECHA'] },
      { clave: 'motivo', titulo: 'Motivo', columna: 'MOTIVO', tipo: 'texto', requerido: false,
        sinonimos: ['MOTIVO', 'MOTIVO DE BAJA', 'CAUSA', 'RAZON'] },
      { clave: 'plazoReingreso', titulo: 'Plazo de reingreso', columna: 'PLAZO_REINGRESO', tipo: 'texto', requerido: false,
        sinonimos: ['PLAZO REINGRESO', 'PLAZO DE REINGRESO', 'REINGRESO'] },
      { clave: 'observaciones', titulo: 'Observaciones', columna: 'OBSERVACIONES', tipo: 'texto', requerido: false,
        sinonimos: ['OBSERVACIONES', 'COMENTARIOS', 'NOTAS'] }
    ],
    validar() { return []; }
  }
};

/** Normaliza "Corto", "corto plazo", "CORTO PLAZO" -> "Corto plazo". */
export function normalizarPlazoReingreso(texto) {
  const t = String(texto || '').toUpperCase();
  if (t.includes('CORTO')) return 'Corto plazo';
  if (t.includes('MEDIANO')) return 'Mediano plazo';
  if (t.includes('LARGO')) return 'Largo plazo';
  return 'Sin definir';
}
