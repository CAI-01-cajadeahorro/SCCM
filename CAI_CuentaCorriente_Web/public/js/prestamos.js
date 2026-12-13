// ============================================================================
//  prestamos.js : 3. Cuentas corriente préstamo (cartera de préstamos)
// ============================================================================
import { api, descargarArchivo } from './api.js';
import * as C from './calculos.js';
import { el, mensaje, descargarCsv, filasACsv } from './ui.js';
import { Tabla } from './tabla.js';
import { abrirEstadoCuenta } from './ventanas.js';
import { iniciarPagina, manejarError } from './pagina.js';
import { importarArchivo } from './importar.js';

const $ = id => document.getElementById(id);
const TODAS = '';

const estado = {
  esAdmin: false,
  subtitulo: null,
  carga: null,     // { fechaCarga, fechaCorte, usuario, archivo, prestamos[] }
  filas: [],       // filas filtradas con datos calculados
  corteMs: 0
};

// ---- Columnas -------------------------------------------------------------------
const columnasCartera = [
  { id: 'num', titulo: 'No. socio', tipo: 'centro', valor: f => numeroSocio(f.p.numSocio) },
  { id: 'socio', titulo: 'Socio', tipo: 'textoLargo', valor: f => f.p.socio },
  { id: 'empresa', titulo: 'Empresa', tipo: 'textoLargo', valor: f => f.p.empresa },
  { id: 'fecha', titulo: 'Fecha otorg.', tipo: 'fecha', valor: f => f.p.fechaOtorgamiento },
  { id: 'plan', titulo: 'Plan', tipo: 'centro', valor: f => f.p.planPagos },
  { id: 'plazo', titulo: 'Plazo', tipo: 'entero', valor: f => f.p.plazo },
  { id: 'hechos', titulo: 'Pagos hechos', tipo: 'entero', valor: f => C.pagosRealizados(f.p) },
  { id: 'pend', titulo: 'Pagos pend.', tipo: 'entero', valor: f => f.p.pagosPendientes },
  { id: 'monto', titulo: 'Monto otorgado', tipo: 'moneda', valor: f => f.p.montoOtorgado },
  { id: 'saldo', titulo: 'Saldo pendiente', tipo: 'monedaFuerte', valor: f => f.p.saldoPendiente,
    ayuda: 'Incluye intereses' },
  { id: 'avance', titulo: '% Avance', tipo: 'barra', valor: f => C.avance(f.p), ayuda: 'Pagos hechos / plazo' },
  { id: 'abono', titulo: 'Abono prom.', tipo: 'moneda', valor: f => C.abonoPromedio(f.p),
    ayuda: 'Saldo pendiente (con intereses) entre pagos pendientes' },
  { id: 'prox', titulo: 'Próx. pago (est.)', tipo: 'fecha', valor: f => f.prox },
  { id: 'atraso', titulo: 'Atraso (est.)', tipo: 'entero', valor: f => f.atraso,
    clase: f => (f.atraso >= C.TOLERANCIA_ATRASO ? 'rojo' : ''),
    ayuda: 'Pagos que según el plan y la fecha de corte ya debieron hacerse y no se reflejan como realizados' },
  { id: 'estatus', titulo: 'Estatus', tipo: 'estado', valor: f => f.estatus }
];

const columnasEmpresas = [
  { id: 'empresa', titulo: 'Empresa', tipo: 'texto', valor: g => g.empresa },
  { id: 'prestamos', titulo: 'Préstamos', tipo: 'entero', valor: g => g.prestamos },
  { id: 'socios', titulo: 'Socios', tipo: 'entero', valor: g => g.socios },
  { id: 'monto', titulo: 'Monto otorgado', tipo: 'moneda', valor: g => g.monto },
  { id: 'saldo', titulo: 'Saldo pendiente', tipo: 'monedaFuerte', valor: g => g.saldo },
  { id: 'hechos', titulo: 'Pagos hechos', tipo: 'entero', valor: g => g.hechos },
  { id: 'avance', titulo: '% Avance pagos', tipo: 'barra', valor: g => g.avance },
  { id: 'atraso', titulo: 'Con atraso est.', tipo: 'entero', valor: g => g.atraso,
    clase: g => (g.atraso > 0 ? 'rojo' : '') },
  { id: 'participacion', titulo: '% de la cartera', tipo: 'pct', valor: g => g.participacion }
];

const tablaCartera = new Tabla($('vista-cartera'), columnasCartera, {
  alAbrir: f => verEstadoCuenta(f.p),
  vacio: 'No hay préstamos que mostrar.'
});
const tablaEmpresas = new Tabla($('vista-empresas'), columnasEmpresas, {
  ordenInicial: { id: 'saldo', desc: true },
  alAbrir: g => { $('f-empresa').value = g.empresa; aplicarFiltros(); cambiarPestana('cartera'); },
  vacio: 'No hay información.'
});

function numeroSocio(n) {
  return /^\d+$/.test(n) ? Number(n) : n;
}

// ---- Datos ------------------------------------------------------------------------
function mostrarCarga() {
  const c = estado.carga;
  const empresas = $('f-empresa'), planes = $('f-plan');
  empresas.replaceChildren(el('option', { value: TODAS }, '(Todas)'));
  planes.replaceChildren(el('option', { value: TODAS }, '(Todos)'));

  if (!c || !c.prestamos.length) {
    estado.subtitulo.textContent = 'Sin información cargada. ' + (estado.esAdmin
      ? 'Use "Subir archivo" para cargar el Excel de préstamos (cualquier formato y acomodo).'
      : 'Solicite al administrador que cargue el archivo de préstamos.');
    $('f-corte').value = C.hoyIso();
  } else {
    // Cada préstamo recuerda su posición para poder exportar sólo lo filtrado
    c.prestamos.forEach((p, i) => { p.id = String(i); });
    const corte = c.fechaCorte || c.fechaCarga.slice(0, 10);
    estado.subtitulo.textContent = `Información al ${C.fechaTexto(corte)}   ·   Archivo: ${c.archivo}   ·   ` +
      `Cargado el ${new Date(c.fechaCarga).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })} por ${c.usuario}`;
    for (const e of [...new Set(c.prestamos.map(p => p.empresa))].sort()) empresas.append(el('option', { value: e }, e));
    for (const p of [...new Set(c.prestamos.map(p => p.planPagos))].sort()) planes.append(el('option', { value: p }, p));
    $('f-corte').value = corte;
  }
  aplicarFiltros();
}

function aplicarFiltros() {
  const corteIso = $('f-corte').value || C.hoyIso();
  estado.corteMs = C.aFecha(corteIso);
  const texto = C.normalizar($('f-buscar').value);
  const empresa = $('f-empresa').value;
  const plan = $('f-plan').value;
  const est = $('f-estatus').value;

  const todos = estado.carga ? estado.carga.prestamos : [];
  estado.filas = todos
    .map(p => ({
      p,
      atraso: C.atrasoEstimado(p, estado.corteMs),
      estatus: C.estatus(p, estado.corteMs),
      prox: C.proximoPago(p)
    }))
    .filter(f =>
      (!texto || C.normalizar(f.p.socio).includes(texto) || f.p.numSocio.includes(texto)) &&
      (!empresa || f.p.empresa === empresa) &&
      (!plan || f.p.planPagos === plan) &&
      (!est || f.estatus === est));

  tablaCartera.mostrar(estado.filas);
  tablaEmpresas.mostrar(resumenEmpresas(estado.filas));
  actualizarIndicadores();
}

function resumenEmpresas(filas) {
  const saldoTotal = filas.reduce((s, f) => s + f.p.saldoPendiente, 0);
  const grupos = new Map();
  for (const f of filas) {
    if (!grupos.has(f.p.empresa)) grupos.set(f.p.empresa, []);
    grupos.get(f.p.empresa).push(f);
  }
  return [...grupos].map(([empresa, fs]) => {
    const ps = fs.map(f => f.p);
    const saldo = ps.reduce((s, p) => s + p.saldoPendiente, 0);
    return {
      empresa, prestamos: ps.length, socios: new Set(ps.map(p => p.numSocio)).size,
      monto: ps.reduce((s, p) => s + p.montoOtorgado, 0), saldo,
      hechos: ps.reduce((s, p) => s + C.pagosRealizados(p), 0), avance: C.avancePagos(ps),
      atraso: fs.filter(f => f.estatus === C.ESTATUS.ATRASO).length,
      participacion: saldoTotal ? saldo / saldoTotal : 0
    };
  });
}

function actualizarIndicadores() {
  const ps = estado.filas.map(f => f.p);
  const saldo = ps.reduce((s, p) => s + p.saldoPendiente, 0);
  $('k-prestamos').textContent = C.entero(ps.length);
  $('k-socios').textContent = C.entero(new Set(ps.map(p => p.numSocio)).size);
  $('k-otorgado').textContent = C.moneda(ps.reduce((s, p) => s + p.montoOtorgado, 0));
  $('k-saldo').textContent = C.moneda(saldo);
  $('k-avance').textContent = C.porcentaje(C.avancePagos(ps), 1);
  $('k-atraso').textContent = C.entero(estado.filas.filter(f => f.estatus === C.ESTATUS.ATRASO).length);
  const total = estado.carga ? estado.carga.prestamos.length : 0;
  $('estado').textContent = `Mostrando ${ps.length} de ${total} préstamos   ·   Saldo filtrado: ${C.moneda(saldo)}` +
    '   ·   Doble clic (o Enter) en un préstamo para ver el estado de cuenta del socio';
}

// ---- Acciones -----------------------------------------------------------------------------
function cambiarPestana(cual) {
  const cartera = cual === 'cartera';
  $('tab-cartera').classList.toggle('activa', cartera);
  $('tab-empresas').classList.toggle('activa', !cartera);
  $('tab-cartera').setAttribute('aria-selected', String(cartera));
  $('tab-empresas').setAttribute('aria-selected', String(!cartera));
  $('vista-cartera').classList.toggle('oculto', !cartera);
  $('vista-empresas').classList.toggle('oculto', cartera);
}

function verEstadoCuenta(p) {
  const delSocio = estado.carga.prestamos.filter(x => x.numSocio === p.numSocio);
  abrirEstadoCuenta(delSocio, p, estado.corteMs);
}

async function recargar() {
  try {
    const { carga } = await api('GET', '/api/prestamos');
    estado.carga = carga;
    mostrarCarga();
  } catch (e) {
    manejarError(e, 'Cuentas corriente préstamo');
  }
}

/**
 * Cartera: Excel con el mismo acomodo que el archivo actual (prestamos_actuales.xlsx),
 * sólo con los préstamos filtrados. Resumen por empresa: CSV con lo que se ve.
 */
async function exportar() {
  const enCartera = !$('vista-cartera').classList.contains('oculto');
  if (enCartera) {
    if (!estado.filas.length) return mensaje('Exportar', 'No hay préstamos que exportar con los filtros actuales.');
    try {
      const nombre = await descargarArchivo('/api/exportar/prestamos', { ids: estado.filas.map(f => f.p.id) });
      $('estado').textContent = `Se exportaron ${estado.filas.length} préstamos a ${nombre}`;
    } catch (e) {
      manejarError(e, 'Exportar');
    }
    return;
  }
  const { encabezados, filas } = tablaEmpresas.datosCsv();
  const nombre = 'resumen_empresas_' + C.hoyIso().replace(/-/g, '') + '.csv';
  descargarCsv(nombre, filasACsv(encabezados, filas));
  api('POST', '/api/bitacora/exportacion', { detalle: `${nombre} (${filas.length} filas)` }).catch(() => {});
}

// ---- Eventos ---------------------------------------------------------------------------------
$('f-buscar').addEventListener('input', aplicarFiltros);
for (const id of ['f-empresa', 'f-plan', 'f-estatus', 'f-corte']) $(id).addEventListener('change', aplicarFiltros);
$('btn-limpiar').addEventListener('click', () => {
  $('f-buscar').value = '';
  $('f-empresa').value = TODAS;
  $('f-plan').value = TODAS;
  $('f-estatus').value = '';
  aplicarFiltros();
});
$('tab-cartera').addEventListener('click', () => cambiarPestana('cartera'));
$('tab-empresas').addEventListener('click', () => cambiarPestana('empresas'));
$('btn-cargar').addEventListener('click', () => importarArchivo('prestamos', recargar));
$('btn-exportar').addEventListener('click', exportar);
$('btn-estado').addEventListener('click', () => {
  const f = tablaCartera.seleccionada();
  if (!f) return mensaje('Estado de cuenta', 'Seleccione un préstamo de la pestaña "Cartera de préstamos".');
  verEstadoCuenta(f.p);
});

// ---- Inicio --------------------------------------------------------------------------------------
const pagina = await iniciarPagina('prestamos', 'Cuentas corriente préstamo');
estado.esAdmin = pagina.esAdmin;
estado.subtitulo = pagina.subtitulo;
await recargar();
