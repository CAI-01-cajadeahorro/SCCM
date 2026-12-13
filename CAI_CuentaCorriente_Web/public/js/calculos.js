// ============================================================================
//  calculos.js : cálculos de cada préstamo (misma lógica que la versión VB)
//  Las fechas se manejan como texto "AAAA-MM-DD" y se calculan en UTC
//  para evitar desfases por zona horaria.
// ============================================================================

export const ESTATUS = {
  VIGENTE: 'Vigente',
  POR_LIQUIDAR: 'Por liquidar',
  ATRASO: 'Atraso estimado',
  LIQUIDADO: 'Liquidado'
};
/** Pagos de diferencia a partir de los cuales se marca atraso. */
export const TOLERANCIA_ATRASO = 2;

const DIA = 86400000;

// ---- Fechas --------------------------------------------------------------------
export function aFecha(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
}

export function aIso(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Igual que DateTime.AddMonths de .NET: si el día no existe se usa el último del mes. */
function sumarMeses(ms, n) {
  const f = new Date(ms);
  const a = f.getUTCFullYear(), m = f.getUTCMonth() + n, d = f.getUTCDate();
  const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  return Date.UTC(a, m, Math.min(d, ultimo));
}

export function hoyIso() {
  const h = new Date();
  return aIso(Date.UTC(h.getFullYear(), h.getMonth(), h.getDate()));
}

// ---- Cálculos por préstamo ----------------------------------------------------------
export function pagosRealizados(p) {
  return Math.max(0, p.plazo - p.pagosPendientes);
}

/** Avance por pagos (0 a 1). El saldo del Excel incluye intereses, por eso no se usa monto - saldo. */
export function avance(p) {
  return p.plazo > 0 ? pagosRealizados(p) / p.plazo : 0;
}

/** Saldo pendiente (con intereses) entre los pagos que faltan. */
export function abonoPromedio(p) {
  return p.pagosPendientes > 0 ? Math.round((p.saldoPendiente / p.pagosPendientes) * 100) / 100 : 0;
}

/** Fecha estimada (ms UTC) del pago número k según el plan de pagos. */
export function fechaPago(p, k) {
  const base = aFecha(p.fechaOtorgamiento);
  switch ((p.planPagos || '').trim().toUpperCase()) {
    case 'SEMANAL': return base + 7 * k * DIA;
    case 'CATORCENAL': return base + 14 * k * DIA;
    case 'QUINCENAL': return sumarMeses(base, Math.floor(k / 2)) + (k % 2 === 1 ? 15 * DIA : 0);
    case 'BIMESTRAL': return sumarMeses(base, 2 * k);
    default: return sumarMeses(base, k); // MENSUAL y otros
  }
}

/** Pagos que según el calendario ya debieron cubrirse a la fecha de corte. */
export function pagosEsperados(p, corteMs) {
  let n = 0;
  for (let k = 1; k <= p.plazo; k++) {
    if (fechaPago(p, k) <= corteMs) n++; else break;
  }
  return n;
}

export function atrasoEstimado(p, corteMs) {
  return Math.max(0, pagosEsperados(p, corteMs) - pagosRealizados(p));
}

/** ms del próximo pago estimado, o null si ya no hay pagos pendientes. */
export function proximoPago(p) {
  return p.pagosPendientes > 0 ? fechaPago(p, pagosRealizados(p) + 1) : null;
}

export function estatus(p, corteMs) {
  if (p.saldoPendiente <= 0 || p.pagosPendientes <= 0) return ESTATUS.LIQUIDADO;
  if (atrasoEstimado(p, corteMs) >= TOLERANCIA_ATRASO) return ESTATUS.ATRASO;
  if (p.pagosPendientes <= 3) return ESTATUS.POR_LIQUIDAR;
  return ESTATUS.VIGENTE;
}

/** Pagos realizados / pagos totales de un grupo de préstamos (0 a 1). */
export function avancePagos(lista) {
  let total = 0, hechos = 0;
  for (const p of lista) { total += p.plazo; hechos += pagosRealizados(p); }
  return total ? hechos / total : 0;
}

/** Calendario estimado de pagos de un préstamo. */
export function calendario(p, corteMs) {
  const hechos = pagosRealizados(p);
  const abono = abonoPromedio(p);
  let saldo = p.saldoPendiente;
  const filas = [];
  for (let k = 1; k <= p.plazo; k++) {
    const fecha = fechaPago(p, k);
    if (k <= hechos) {
      filas.push({ numero: k, fecha, estado: 'Pagado', abono: null, saldo: null });
    } else {
      const monto = k === p.plazo ? saldo : Math.min(abono, saldo);
      saldo = Math.round((saldo - monto) * 100) / 100;
      filas.push({ numero: k, fecha, estado: fecha <= corteMs ? 'Vencido (est.)' : 'Pendiente', abono: monto, saldo });
    }
  }
  return filas;
}

// ---- Formatos (es-MX) ------------------------------------------------------------------
const fMoneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const fEntero = new Intl.NumberFormat('es-MX');

export const moneda = n => fMoneda.format(n);
export const entero = n => fEntero.format(n);
export const porcentaje = (n, dec = 0) => (n * 100).toFixed(dec) + '%';
export function fechaTexto(v) {
  if (v === null || v === undefined || v === '') return '';
  const iso = typeof v === 'number' ? aIso(v) : v.slice(0, 10);
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

/** Mayúsculas y sin acentos, para búsquedas. */
export function normalizar(t) {
  return String(t ?? '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}
