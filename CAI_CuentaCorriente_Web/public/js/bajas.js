// ============================================================================
//  bajas.js : 2. Carga de bajas
//  - Pestaña "Dar de baja": se marcan los socios según la necesidad operativa
//    y se registra la baja con fecha, motivo y plazo de reingreso
//    (corto, mediano o largo plazo).
//  - Pestaña "Bajas registradas": todas las bajas guardadas; desde aquí se
//    reactiva al socio con el MISMO número de socio.
//  - Pestaña "Historial de movimientos": altas, bajas y reingresos.
// ============================================================================
import { api, descargarArchivo } from './api.js';
import * as C from './calculos.js';
import { el, abrirModal, campo, mensaje } from './ui.js';
import { Tabla } from './tabla.js';
import { iniciarPagina, manejarError, confirmar } from './pagina.js';
import { importarArchivo } from './importar.js';
import { verMovimientos } from './ventanas.js';

const $ = id => document.getElementById(id);

let todosLosSocios = [];
let plazosReingreso = {};          // { 'Corto plazo': { descripcion, meses }, ... }
let motivosBaja = [];
let saldoPorSocio = new Map();     // numSocio -> saldo pendiente de préstamos
const seleccionados = new Set();   // números de socio marcados para dar de baja
let pestanaActual = 'activos';
let esAdmin = false;               // sólo el administrador da bajas y reingresos

const numeroOrdenable = s => (/^\d+$/.test(s.numSocio) ? Number(s.numSocio) : s.numSocio);

// ---- Tablas --------------------------------------------------------------------------------
const tablaActivos = new Tabla($('vista-activos'), [
  { id: 'marca', titulo: '', tipo: 'marca', valor: s => seleccionados.has(s.numSocio),
    alCambiar: (s, marcado) => { marcado ? seleccionados.add(s.numSocio) : seleccionados.delete(s.numSocio); mostrarSeleccion(); },
    alMarcarTodas: (filas, marcar) => { for (const s of filas) marcar ? seleccionados.add(s.numSocio) : seleccionados.delete(s.numSocio); mostrarSeleccion(); } },
  { id: 'num', titulo: 'No. socio', tipo: 'centro', valor: numeroOrdenable },
  { id: 'nombre', titulo: 'Nombre completo', tipo: 'texto', valor: s => s.nombre },
  { id: 'empresa', titulo: 'Empresa', tipo: 'texto', valor: s => s.empresa },
  { id: 'ingreso', titulo: 'Fecha de ingreso', tipo: 'fecha', valor: s => s.fechaIngreso },
  { id: 'reingreso', titulo: 'Último reingreso', tipo: 'fecha', valor: s => s.fechaUltimoReingreso },
  { id: 'saldo', titulo: 'Saldo de préstamos', tipo: 'moneda', valor: s => saldoPorSocio.get(s.numSocio) || null,
    clase: s => (saldoPorSocio.get(s.numSocio) ? 'rojo' : ''), ayuda: 'Según la última carga de cuenta corriente' }
], { ordenInicial: { id: 'nombre', desc: false }, alAbrir: verMovimientos, vacio: 'No hay socios activos con estos filtros.' });

const tablaBajas = new Tabla($('vista-bajas'), [
  { id: 'fecha', titulo: 'Fecha de baja', tipo: 'fecha', valor: s => s.baja.fecha },
  { id: 'num', titulo: 'No. socio', tipo: 'centro', valor: numeroOrdenable },
  { id: 'nombre', titulo: 'Nombre completo', tipo: 'texto', valor: s => s.nombre },
  { id: 'empresa', titulo: 'Empresa', tipo: 'textoLargo', valor: s => s.empresa },
  { id: 'motivo', titulo: 'Motivo', tipo: 'texto', valor: s => s.baja.motivo },
  { id: 'plazo', titulo: 'Plazo de reingreso', tipo: 'centro', valor: s => s.baja.plazoReingreso },
  { id: 'estimada', titulo: 'Reingreso estimado', tipo: 'fecha', valor: s => s.baja.fechaEstimadaReingreso },
  { id: 'situacion', titulo: 'Situación', tipo: 'estado', valor: situacionReingreso,
    ayuda: 'Disponible: ya se cumplió la fecha estimada de reingreso' },
  { id: 'obs', titulo: 'Observaciones', tipo: 'textoLargo', valor: s => s.baja.observaciones },
  { id: 'usuario', titulo: 'Registró', tipo: 'centro', valor: s => s.baja.usuario }
], { ordenInicial: { id: 'fecha', desc: true }, alAbrir: verMovimientos, vacio: 'No hay bajas registradas.' });

const tablaMovimientos = new Tabla($('vista-movimientos'), [
  { id: 'fecha', titulo: 'Fecha', tipo: 'fecha', valor: x => x.fecha },
  { id: 'tipo', titulo: 'Movimiento', tipo: 'estado', valor: x => x.tipo },
  { id: 'num', titulo: 'No. socio', tipo: 'centro', valor: x => numeroOrdenable(x.socio) },
  { id: 'nombre', titulo: 'Nombre completo', tipo: 'texto', valor: x => x.socio.nombre },
  { id: 'detalle', titulo: 'Detalle', tipo: 'texto', valor: x => x.detalle },
  { id: 'usuario', titulo: 'Usuario', tipo: 'centro', valor: x => x.usuario },
  { id: 'registrado', titulo: 'Registrado el', tipo: 'centro',
    valor: x => new Date(x.registrado).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) }
], { ordenInicial: { id: 'fecha', desc: true }, alAbrir: x => verMovimientos(x.socio), vacio: 'Sin movimientos.' });

function situacionReingreso(socio) {
  const estimada = socio.baja.fechaEstimadaReingreso;
  if (!estimada) return 'Sin fecha definida';
  return estimada <= C.hoyIso() ? 'Disponible para reingreso' : 'En espera';
}

// ---- Datos y filtros ------------------------------------------------------------------------
async function recargar() {
  try {
    const [respuestaSocios, respuestaPrestamos] = await Promise.all([api('GET', '/api/socios'), api('GET', '/api/prestamos')]);
    todosLosSocios = respuestaSocios.socios;
    plazosReingreso = respuestaSocios.plazosReingreso;
    motivosBaja = respuestaSocios.motivosBaja;
    saldoPorSocio = new Map();
    for (const p of respuestaPrestamos.carga?.prestamos || []) {
      saldoPorSocio.set(p.numSocio, (saldoPorSocio.get(p.numSocio) || 0) + p.saldoPendiente);
    }
    // Quitar de la selección a quien ya no esté activo
    for (const num of [...seleccionados]) {
      if (!todosLosSocios.some(s => s.numSocio === num && s.estatus === 'Activo')) seleccionados.delete(num);
    }
    llenarListas();
    actualizarIndicadores();
    aplicarFiltros();
  } catch (e) {
    manejarError(e, 'Carga de bajas');
  }
}

function llenarListas() {
  const empresaElegida = $('f-empresa').value, plazoElegido = $('f-plazo').value;
  $('f-empresa').replaceChildren(el('option', { value: '' }, '(Todas)'),
    ...[...new Set(todosLosSocios.map(s => s.empresa))].sort().map(e => el('option', { value: e, selected: e === empresaElegida }, e)));
  $('f-plazo').replaceChildren(el('option', { value: '' }, '(Todos)'),
    ...Object.keys(plazosReingreso).map(p => el('option', { value: p, selected: p === plazoElegido }, p)));
}

function aplicarFiltros() {
  const texto = C.normalizar($('f-buscar').value);
  const empresa = $('f-empresa').value;
  const plazo = $('f-plazo').value;
  const coincide = s => (!texto || C.normalizar(s.nombre).includes(texto) || s.numSocio.includes(texto)) && (!empresa || s.empresa === empresa);

  const activos = todosLosSocios.filter(s => s.estatus === 'Activo' && coincide(s));
  const bajas = todosLosSocios.filter(s => s.estatus === 'Baja' && coincide(s) && (!plazo || s.baja.plazoReingreso === plazo));
  const movimientos = todosLosSocios.filter(coincide).flatMap(s => s.movimientos.map(m => ({ ...m, socio: s, numSocio: s.numSocio })));

  tablaActivos.mostrar(activos);
  tablaBajas.mostrar(bajas);
  tablaMovimientos.mostrar(movimientos);

  const textos = {
    activos: `${activos.length} socios activos   ·   Marque los socios a dar de baja y presione "Dar de baja seleccionados"`,
    bajas: `${bajas.length} bajas registradas   ·   Seleccione una y presione "Reactivar" para el reingreso con el mismo número de socio`,
    movimientos: `${movimientos.length} movimientos`
  };
  $('estado').textContent = textos[pestanaActual];
  mostrarSeleccion();
}

function actualizarIndicadores() {
  const bajas = todosLosSocios.filter(s => s.estatus === 'Baja');
  const porPlazo = plazo => C.entero(bajas.filter(s => s.baja.plazoReingreso === plazo).length);
  $('k-activos').textContent = C.entero(todosLosSocios.length - bajas.length);
  $('k-bajas').textContent = C.entero(bajas.length);
  $('k-corto').textContent = porPlazo('Corto plazo');
  $('k-mediano').textContent = porPlazo('Mediano plazo');
  $('k-largo').textContent = porPlazo('Largo plazo');
  $('k-reingresos').textContent = C.entero(todosLosSocios.reduce((t, s) => t + s.movimientos.filter(m => m.tipo === 'Reingreso').length, 0));
}

function mostrarSeleccion() {
  $('seleccion').textContent = pestanaActual === 'activos' && seleccionados.size ? `${seleccionados.size} socio(s) seleccionado(s)` : '';
}

function cambiarPestana(cual) {
  pestanaActual = cual;
  for (const nombre of ['activos', 'bajas', 'movimientos']) {
    $('tab-' + nombre).classList.toggle('activa', nombre === cual);
    $('tab-' + nombre).setAttribute('aria-selected', String(nombre === cual));
    $('vista-' + nombre).classList.toggle('oculto', nombre !== cual);
  }
  // Cada pestaña tiene sus propios botones y filtros
  $('btn-baja').classList.toggle('oculto', cual !== 'activos' || !esAdmin);
  $('btn-reingreso').classList.toggle('oculto', cual !== 'bajas' || !esAdmin);
  $('filtro-plazo').classList.toggle('oculto', cual !== 'bajas');
  aplicarFiltros();
}

// ---- Dar de baja ------------------------------------------------------------------------------
function darDeBaja() {
  const socios = todosLosSocios.filter(s => seleccionados.has(s.numSocio));
  if (!socios.length) return mensaje('Dar de baja', 'Marque en la lista los socios que se darán de baja.');

  const m = abrirModal({ titulo: `Dar de baja ${socios.length} socio(s)`, clase: 'medio' });
  const fechaBaja = el('input', { type: 'date', value: C.hoyIso() });
  const motivo = el('select', {}, ...motivosBaja.map(t => el('option', { value: t }, t)));
  const fechaEstimada = el('input', { type: 'date' });
  const observaciones = el('input', { maxlength: 300, placeholder: 'Opcional' });
  const error = el('div', { class: 'error', role: 'alert' });

  // Opciones de plazo de reingreso: corto, mediano, largo plazo o sin definir
  const radiosPlazo = Object.keys(plazosReingreso).map((plazo, i) => {
    const radio = el('input', { type: 'radio', name: 'plazo', value: plazo, checked: i === 0 });
    radio.addEventListener('change', calcularFechaEstimada);
    return radio;
  });
  const opcionesPlazo = radiosPlazo.map(radio =>
    el('label', { class: 'opcion-plazo' }, radio, el('b', {}, radio.value), el('span', {}, plazosReingreso[radio.value].descripcion)));
  const plazoElegido = () => (radiosPlazo.find(r => r.checked) || radiosPlazo[0]).value;

  /** Fecha sugerida = fecha de baja + meses del plazo (el usuario la puede cambiar). */
  function calcularFechaEstimada() {
    const meses = plazosReingreso[plazoElegido()].meses;
    fechaEstimada.disabled = !meses;
    if (!meses || !fechaBaja.value) { fechaEstimada.value = ''; return; }
    const [anio, mes, dia] = fechaBaja.value.split('-').map(Number);
    const ultimoDia = new Date(Date.UTC(anio, mes - 1 + meses + 1, 0)).getUTCDate();
    fechaEstimada.value = C.aIso(Date.UTC(anio, mes - 1 + meses, Math.min(dia, ultimoDia)));
  }
  fechaBaja.addEventListener('change', calcularFechaEstimada);
  calcularFechaEstimada();

  const conSaldo = socios.filter(s => saldoPorSocio.get(s.numSocio));
  m.cuerpo.append(
    el('div', { class: 'lista-socios' }, ...socios.map(s => el('div', {}, `${s.numSocio} · ${s.nombre} · ${s.empresa}`))),
    conSaldo.length ? el('div', { class: 'aviso' },
      `Atención: ${conSaldo.length} socio(s) tienen saldo de préstamos pendiente por `,
      el('b', {}, C.moneda(conSaldo.reduce((t, s) => t + saldoPorSocio.get(s.numSocio), 0))),
      '. La baja no liquida el préstamo.') : null,
    el('div', { class: 'dos-columnas' },
      campo('Fecha de baja', fechaBaja),
      campo('Motivo de la baja', motivo)),
    el('fieldset', { class: 'plazos' }, el('legend', {}, 'Podrá volver a darse de alta con el mismo número de socio a:'), ...opcionesPlazo),
    el('div', { class: 'dos-columnas' },
      campo('Fecha estimada de reingreso', fechaEstimada, 'Se calcula según el plazo; puede cambiarla.'),
      campo('Observaciones', observaciones)),
    error);

  const guardar = el('button', {
    class: 'btn btn-verde', onclick: async () => {
      error.textContent = '';
      guardar.disabled = true;
      try {
        const r = await api('POST', '/api/socios/baja', {
          numSocios: socios.map(s => s.numSocio), fechaBaja: fechaBaja.value, motivo: motivo.value,
          plazoReingreso: plazoElegido(), fechaEstimadaReingreso: fechaEstimada.value || null, observaciones: observaciones.value
        });
        m.cerrar();
        seleccionados.clear();
        await recargar();
        mensaje('Dar de baja', `Se registraron ${r.procesados} baja(s).` + (r.errores.length ? ' ' + r.errores.join(' ') : ''));
      } catch (e) {
        if (e.estado === 401) return manejarError(e);
        error.textContent = e.message;
      } finally {
        guardar.disabled = false;
      }
    }
  }, 'Registrar baja');
  m.pie.append(el('button', { class: 'btn btn-sec', onclick: () => m.cerrar() }, 'Cancelar'), guardar);
}

// ---- Reingreso con el mismo número de socio ---------------------------------------------------
async function reactivar() {
  const socio = tablaBajas.seleccionada();
  if (!socio) return mensaje('Reactivar socio', 'Seleccione en "Bajas registradas" al socio que regresa a la caja.');

  const antes = socio.baja.fechaEstimadaReingreso && socio.baja.fechaEstimadaReingreso > C.hoyIso();
  if (antes && !(await confirmar('Reactivar socio',
    `La fecha estimada de reingreso de ${socio.nombre} es el ${C.fechaTexto(socio.baja.fechaEstimadaReingreso)} (${socio.baja.plazoReingreso}). ¿Desea reactivarlo antes?`,
    'Sí, continuar'))) return;

  const m = abrirModal({ titulo: `Reingreso del socio ${socio.numSocio}` });
  const fecha = el('input', { type: 'date', value: C.hoyIso() });
  const empresa = el('input', { value: socio.empresa });
  const observaciones = el('input', { maxlength: 300, placeholder: 'Opcional' });
  const error = el('div', { class: 'error', role: 'alert' });
  m.cuerpo.append(
    el('p', {}, el('b', {}, socio.nombre), el('br'),
      `Baja del ${C.fechaTexto(socio.baja.fecha)} · ${socio.baja.motivo} · ${socio.baja.plazoReingreso}`),
    el('p', { class: 'ayuda' }, 'Se conserva el mismo número de socio y su fecha de ingreso original.'),
    campo('Fecha de reingreso', fecha), campo('Empresa donde labora ahora', empresa), campo('Observaciones', observaciones), error);
  const guardar = el('button', {
    class: 'btn btn-verde', onclick: async () => {
      error.textContent = '';
      try {
        await api('POST', '/api/socios/reingreso', {
          numSocio: socio.numSocio, fechaReingreso: fecha.value, empresa: empresa.value.toUpperCase(), observaciones: observaciones.value
        });
        m.cerrar();
        await recargar();
        $('estado').textContent = `Socio ${socio.numSocio} reactivado con el mismo número.`;
      } catch (e) {
        if (e.estado === 401) return manejarError(e);
        error.textContent = e.message;
      }
    }
  }, 'Reactivar');
  m.pie.append(el('button', { class: 'btn btn-sec', onclick: () => m.cerrar() }, 'Cancelar'), guardar);
}

// ---- Exportar -----------------------------------------------------------------------------------
async function exportar() {
  const ruta = pestanaActual === 'movimientos' ? '/api/exportar/movimientos' : pestanaActual === 'bajas' ? '/api/exportar/bajas' : '/api/exportar/altas';
  const tabla = { activos: tablaActivos, bajas: tablaBajas, movimientos: tablaMovimientos }[pestanaActual];
  if (!tabla.vista.length) return mensaje('Exportar', 'No hay información que exportar con los filtros actuales.');
  // Movimientos: se exporta todo el historial (no tiene identificador por fila)
  const cuerpo = pestanaActual === 'movimientos' ? {} : { ids: tabla.vista.map(s => s.numSocio) };
  try {
    const nombre = await descargarArchivo(ruta, cuerpo);
    $('estado').textContent = `Exportado a ${nombre}`;
  } catch (e) {
    manejarError(e, 'Exportar');
  }
}

// ---- Eventos -------------------------------------------------------------------------------------
$('f-buscar').addEventListener('input', aplicarFiltros);
for (const id of ['f-empresa', 'f-plazo']) $(id).addEventListener('change', aplicarFiltros);
$('btn-limpiar').addEventListener('click', () => {
  $('f-buscar').value = '';
  $('f-empresa').value = '';
  $('f-plazo').value = '';
  aplicarFiltros();
});
for (const nombre of ['activos', 'bajas', 'movimientos']) $('tab-' + nombre).addEventListener('click', () => cambiarPestana(nombre));
$('btn-baja').addEventListener('click', darDeBaja);
$('btn-reingreso').addEventListener('click', reactivar);
$('btn-subir').addEventListener('click', () => importarArchivo('bajas', recargar));
$('btn-exportar').addEventListener('click', exportar);

// ---- Inicio --------------------------------------------------------------------------------------
const pagina = await iniciarPagina('bajas', 'Carga de bajas');
esAdmin = pagina.esAdmin;
pagina.subtitulo.textContent = 'Bajas según la necesidad operativa · Reingreso a corto, mediano o largo plazo con el mismo número de socio';
cambiarPestana('activos'); // muestra sólo los botones de la primera pestaña
await recargar();
