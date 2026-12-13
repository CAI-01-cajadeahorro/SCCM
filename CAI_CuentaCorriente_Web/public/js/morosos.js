// ============================================================================
//  morosos.js : 4. Cuentas morosos préstamos
//  A cada cuenta se le calcula (en el servidor):
//    Interés moratorio (IMM) de cada pago = importe × 3 % mensual × (días / 30.4), desde 10 días de atraso
//    IMM del socio                        = suma del IMM de sus pagos (interés simple, no se compone)
//    Total a pagar                        = importe atrasado (saldo vencido) + IMM
//  Al seleccionar un socio se puede ver su detalle y descargar su estado de cuenta en Excel.
// ============================================================================
import { api, descargarArchivo } from './api.js';
import * as C from './calculos.js';
import { el, mensaje, abrirModal } from './ui.js';
import { Tabla } from './tabla.js';
import { iniciarPagina, manejarError } from './pagina.js';
import { importarArchivo } from './importar.js';

const $ = id => document.getElementById(id);

let carga = null;          // { fechaCorte, archivo, camposPresentes, morosos[] }
let tasaMorosidad = 0.03;  // tasa MENSUAL de interés moratorio
let diasPorMes = 30.4;
let diasMinimos = 10;      // antes de estos días de atraso no hay IMM
let filasFiltradas = [];
let tablaMorosos = null;

/** Columnas posibles; sólo se muestran las que traía el archivo cargado. */
const COLUMNAS_DEL_ARCHIVO = {
  numSocio: { titulo: 'No. socio', tipo: 'centro', valor: m => (/^\d+$/.test(m.numSocio) ? Number(m.numSocio) : m.numSocio) },
  socio: { titulo: 'Socio', tipo: 'texto', valor: m => m.socio },
  empresa: { titulo: 'Empresa', tipo: 'textoLargo', valor: m => m.empresa },
  fechaOtorgamiento: { titulo: 'Fecha otorg.', tipo: 'fecha', valor: m => m.fechaOtorgamiento },
  planPagos: { titulo: 'Plan', tipo: 'centro', valor: m => m.planPagos },
  montoOtorgado: { titulo: 'Monto otorgado', tipo: 'moneda', valor: m => m.montoOtorgado },
  saldoPendiente: { titulo: 'Saldo pendiente', tipo: 'moneda', valor: m => m.saldoPendiente },
  pagosAtrasados: { titulo: 'Pagos atrasados', tipo: 'entero', valor: m => m.pagosAtrasados },
  diasAtraso: { titulo: 'Días de atraso', tipo: 'entero', valor: m => m.diasAtraso,
    ayuda: 'Desde el pago vencido más antiguo hasta la fecha de corte' },
  fechaPrimerAtraso: { titulo: 'Primer pago vencido', tipo: 'fecha', valor: m => m.fechaPrimerAtraso },
  fechaUltimoAtraso: { titulo: 'Último pago vencido', tipo: 'fecha', valor: m => m.fechaUltimoAtraso },
  importeAtrasado: { titulo: 'Importe atrasado', tipo: 'moneda', valor: m => m.importeAtrasado }
};

let columnasActuales = '';

function crearTabla() {
  const presentes = carga?.camposPresentes || ['numSocio', 'socio', 'empresa', 'importeAtrasado'];
  if (presentes.join() === columnasActuales) return; // mismas columnas: se reutiliza la tabla
  columnasActuales = presentes.join();
  const columnas = presentes.filter(clave => COLUMNAS_DEL_ARCHIVO[clave]).map(clave => ({ id: clave, ...COLUMNAS_DEL_ARCHIVO[clave] }));
  columnas.push(
    { id: 'pct', titulo: 'Tasa IMM mensual', tipo: 'pct', valor: m => m.porcentajeMorosidad },
    { id: 'mora', titulo: 'IMM', tipo: 'moneda', valor: m => m.importeMorosidad, clase: () => 'rojo',
      ayuda: 'Interés moratorio: suma del IMM de cada pago atrasado' },
    { id: 'total', titulo: 'Total a pagar', tipo: 'monedaFuerte', valor: m => m.totalAPagar,
      ayuda: 'Importe atrasado + IMM' });
  tablaMorosos = new Tabla($('vista-morosos'), columnas, {
    ordenInicial: { id: 'total', desc: true },
    alAbrir: verDetalleDelSocio,
    vacio: 'Sin información cargada. Use "Subir archivo de morosos".'
  });
  // Al seleccionar un socio se habilitan "Ver detalle" y "Estado de cuenta"
  tablaMorosos.alSeleccionar = () => actualizarBotonesDelSocio();
}

function socioSeleccionado() {
  return tablaMorosos?.seleccionada() || null;
}

function actualizarBotonesDelSocio() {
  const cuenta = socioSeleccionado();
  for (const id of ['btn-detalle', 'btn-estado-cuenta']) {
    $(id).disabled = !cuenta;
    $(id).title = cuenta ? `${cuenta.numSocio} · ${cuenta.socio}` : 'Seleccione un socio de la tabla';
  }
}

/** Descarga el estado de cuenta del socio en Excel (un renglón por pago atrasado con su IMM). */
async function descargarEstadoDeCuenta(cuenta) {
  try {
    const nombre = await descargarArchivo('/api/morosos/estado-cuenta', { id: cuenta.id });
    $('estado').textContent = `Estado de cuenta de ${cuenta.socio} descargado: ${nombre}`;
  } catch (e) {
    manejarError(e, 'Estado de cuenta');
  }
}

/** Detalle del socio: sus datos y cada pago atrasado con su interés moratorio (IMM). */
function verDetalleDelSocio(cuenta) {
  const m = abrirModal({ titulo: `Estado de cuenta · ${cuenta.numSocio} ${cuenta.socio}`, clase: 'medio' });
  const porcentaje = C.porcentaje(cuenta.porcentajeMorosidad, 1);
  const contenedor = el('div', { class: 'ec-tabla usuarios' });
  m.cuerpo.append(
    el('ul', { class: 'resumen-carga' },
      el('li', {}, el('b', {}, 'Empresa: '), cuenta.empresa || '—'),
      el('li', {}, el('b', {}, 'Fecha de corte: '), C.fechaTexto(carga.fechaCorte),
        `   ·   Pagos atrasados: ${cuenta.pagosVencidos?.length || cuenta.pagosAtrasados || 1}`,
        cuenta.diasAtraso !== null && cuenta.diasAtraso !== undefined ? `   ·   Días de atraso: ${cuenta.diasAtraso}` : ''),
      el('li', {}, el('b', {}, 'Saldo vencido: '), C.moneda(cuenta.importeAtrasado),
        `   ·   IMM ${porcentaje}: ${C.moneda(cuenta.importeMorosidad)}   ·   `,
        el('b', {}, `Total a pagar: ${C.moneda(cuenta.totalAPagar)}`))),
    contenedor,
    el('p', { class: 'nota-barra' },
      `IMM = importe × ${porcentaje} mensual × (días de atraso / ${diasPorMes}). Los pagos con menos de ${diasMinimos} días de atraso no generan IMM.`));

  // Si el archivo no traía el detalle de pagos, se muestra una sola fila con el importe atrasado
  const pagos = cuenta.pagosVencidos?.length ? cuenta.pagosVencidos : [{
    fecha: cuenta.fechaPrimerAtraso, descripcion: 'Importe atrasado', diasAtraso: cuenta.diasAtraso,
    importe: cuenta.importeAtrasado, morosidad: cuenta.importeMorosidad, totalAPagar: cuenta.totalAPagar
  }];
  const conFolio = pagos.some(p => p.folio);
  new Tabla(contenedor, [
    { id: 'pago', titulo: 'Descripción', tipo: 'centro', valor: p => p.descripcion, ordenable: false },
    { id: 'fecha', titulo: 'Fecha vencida', tipo: 'fecha', valor: p => p.fecha, ordenable: false },
    ...(conFolio ? [{ id: 'folio', titulo: 'Folio', tipo: 'centro', valor: p => p.folio, ordenable: false }] : []),
    { id: 'dias', titulo: 'Días de atraso', tipo: 'entero', valor: p => p.diasAtraso, ordenable: false },
    { id: 'importe', titulo: 'Importe', tipo: 'moneda', valor: p => p.importe, ordenable: false },
    { id: 'mora', titulo: `IMM ${porcentaje}`, tipo: 'moneda', valor: p => p.morosidad, clase: () => 'rojo', ordenable: false },
    { id: 'total', titulo: 'Importe IMM', tipo: 'monedaFuerte', valor: p => p.totalAPagar, ordenable: false }
  ]).mostrar(pagos);
  m.pie.append(
    el('button', { class: 'btn', onclick: () => descargarEstadoDeCuenta(cuenta) }, 'Descargar estado de cuenta (Excel)'),
    el('button', { class: 'btn btn-sec', onclick: () => m.cerrar() }, 'Cerrar'));
}

function aplicarFiltros() {
  const texto = C.normalizar($('f-buscar').value);
  const empresa = $('f-empresa').value;
  filasFiltradas = (carga?.morosos || []).filter(m =>
    (!texto || C.normalizar(m.socio).includes(texto) || m.numSocio.includes(texto)) &&
    (!empresa || m.empresa === empresa));
  tablaMorosos.mostrar(filasFiltradas);
  actualizarBotonesDelSocio();

  const suma = campo => filasFiltradas.reduce((t, m) => t + (m[campo] || 0), 0);
  $('k-cuentas').textContent = C.entero(filasFiltradas.length);
  $('k-socios').textContent = C.entero(new Set(filasFiltradas.map(m => m.numSocio)).size);
  $('k-atrasado').textContent = C.moneda(suma('importeAtrasado'));
  $('k-mora').textContent = C.moneda(suma('importeMorosidad'));
  $('k-total').textContent = C.moneda(suma('totalAPagar'));
  $('k-empresas').textContent = C.entero(new Set(filasFiltradas.map(m => m.empresa).filter(Boolean)).size);
  $('estado').textContent = `Mostrando ${filasFiltradas.length} de ${carga?.morosos.length || 0} cuentas   ·   ` +
    `Total a pagar filtrado: ${C.moneda(suma('totalAPagar'))}` +
    '   ·   Seleccione un socio para ver su detalle o su estado de cuenta (doble clic abre el detalle)';
}

async function recargar() {
  try {
    const respuesta = await api('GET', '/api/morosos');
    carga = respuesta.carga;
    tasaMorosidad = respuesta.tasaMorosidad;
    diasPorMes = respuesta.diasPorMes;
    diasMinimos = respuesta.diasMinimos;
    const porcentaje = C.porcentaje(tasaMorosidad, 1);
    $('k-titulo-mora').textContent = `Interés moratorio IMM (${porcentaje})`;
    $('nota-tasa').textContent = `IMM por pago = importe × ${porcentaje} mensual × (días / ${diasPorMes}), desde ${diasMinimos} días de atraso · ` +
      'Total a pagar = saldo vencido + IMM';

    subtitulo.textContent = carga
      ? `Información al ${C.fechaTexto(carga.fechaCorte)}   ·   Archivo: ${carga.archivo}   ·   ` +
        `Cargado el ${new Date(carga.fechaCarga).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })} por ${carga.usuario}`
      : 'Sin información cargada';
    carga?.morosos.forEach((m, i) => { m.id = String(i); });

    $('f-empresa').replaceChildren(el('option', { value: '' }, '(Todas)'),
      ...[...new Set((carga?.morosos || []).map(m => m.empresa).filter(Boolean))].sort().map(e => el('option', { value: e }, e)));
    crearTabla(); // las columnas dependen del archivo cargado
    aplicarFiltros();
  } catch (e) {
    manejarError(e, 'Cuentas morosos préstamos');
  }
}

// ---- Eventos ---------------------------------------------------------------------------------
$('f-buscar').addEventListener('input', aplicarFiltros);
$('f-empresa').addEventListener('change', aplicarFiltros);
$('btn-limpiar').addEventListener('click', () => {
  $('f-buscar').value = '';
  $('f-empresa').value = '';
  aplicarFiltros();
});
// Al subir: el sistema detecta solo las columnas (o el formato de reporte), guarda
// sin descargar nada. El Excel sólo se descarga si el usuario presiona "Descargar Excel".
$('btn-subir').addEventListener('click', () =>
  importarArchivo('morosos', recargar, { automatico: true, exportarOpcional: '/api/exportar/morosos' }));
$('btn-exportar').addEventListener('click', async () => {
  if (!filasFiltradas.length) return mensaje('Exportar', 'No hay cuentas que exportar.');
  try {
    const nombre = await descargarArchivo('/api/exportar/morosos', { ids: filasFiltradas.map(m => m.id) });
    $('estado').textContent = `Se exportaron ${filasFiltradas.length} cuentas a ${nombre}`;
  } catch (e) {
    manejarError(e, 'Exportar');
  }
});

$('btn-detalle').addEventListener('click', () => {
  const cuenta = socioSeleccionado();
  if (cuenta) verDetalleDelSocio(cuenta);
});
$('btn-estado-cuenta').addEventListener('click', () => {
  const cuenta = socioSeleccionado();
  if (cuenta) descargarEstadoDeCuenta(cuenta);
});

// ---- Inicio -----------------------------------------------------------------------------------
const { subtitulo } = await iniciarPagina('morosos', 'Cuentas morosos préstamos');
await recargar();
