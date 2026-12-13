// ============================================================================
//  altas.js : 1. Carga de altas
//  Muestra a los socios de la caja de ahorro ordenados por fecha de ingreso
//  (de la primera a la última) y permite darlos de alta por archivo o uno a uno.
// ============================================================================
import { api, descargarArchivo } from './api.js';
import * as C from './calculos.js';
import { el, abrirModal, campo, mensaje } from './ui.js';
import { Tabla } from './tabla.js';
import { enterEnvia, verMovimientos } from './ventanas.js';
import { iniciarPagina, manejarError } from './pagina.js';
import { importarArchivo } from './importar.js';

const $ = id => document.getElementById(id);

let todosLosSocios = [];
let sociosFiltrados = [];

/** Años completos entre la fecha de ingreso y hoy. */
function antiguedad(socio) {
  const desde = socio.fechaUltimoReingreso || socio.fechaIngreso;
  if (!desde) return null;
  const [anioIngreso, mesIngreso, diaIngreso] = desde.split('-').map(Number);
  const [anioHoy, mesHoy, diaHoy] = C.hoyIso().split('-').map(Number);
  let anios = anioHoy - anioIngreso;
  if (mesHoy < mesIngreso || (mesHoy === mesIngreso && diaHoy < diaIngreso)) anios--;
  return Math.max(0, anios);
}

const tablaSocios = new Tabla($('vista-socios'), [
  { id: 'fecha', titulo: 'Fecha de ingreso', tipo: 'fecha', valor: s => s.fechaIngreso },
  { id: 'num', titulo: 'No. socio', tipo: 'centro', valor: s => (/^\d+$/.test(s.numSocio) ? Number(s.numSocio) : s.numSocio) },
  { id: 'nombre', titulo: 'Nombre completo', tipo: 'texto', valor: s => s.nombre },
  { id: 'empresa', titulo: 'Empresa donde labora', tipo: 'texto', valor: s => s.empresa },
  { id: 'antiguedad', titulo: 'Antigüedad (años)', tipo: 'entero', valor: antiguedad,
    ayuda: 'Desde el ingreso o, si regresó, desde el último reingreso' },
  { id: 'reingreso', titulo: 'Último reingreso', tipo: 'fecha', valor: s => s.fechaUltimoReingreso },
  { id: 'estatus', titulo: 'Estatus', tipo: 'estado', valor: s => s.estatus }
], {
  // De la primera a la última fecha de alta a la caja
  ordenInicial: { id: 'fecha', desc: false },
  alAbrir: verMovimientos,
  vacio: 'No hay socios registrados. Use "Subir archivo de altas" o "Alta individual".'
});

function aplicarFiltros() {
  const texto = C.normalizar($('f-buscar').value);
  const empresa = $('f-empresa').value;
  const estatus = $('f-estatus').value;
  const desde = $('f-desde').value, hasta = $('f-hasta').value;

  sociosFiltrados = todosLosSocios.filter(s =>
    (!texto || C.normalizar(s.nombre).includes(texto) || s.numSocio.includes(texto)) &&
    (!empresa || s.empresa === empresa) &&
    (!estatus || s.estatus === estatus) &&
    (!desde || s.fechaIngreso >= desde) &&
    (!hasta || s.fechaIngreso <= hasta));
  tablaSocios.mostrar(sociosFiltrados);
  $('estado').textContent = `Mostrando ${sociosFiltrados.length} de ${todosLosSocios.length} socios` +
    '   ·   Doble clic en un socio para ver su historial de movimientos';
}

function actualizarIndicadores() {
  const activos = todosLosSocios.filter(s => s.estatus === 'Activo');
  const anioActual = C.hoyIso().slice(0, 4);
  const fechas = todosLosSocios.map(s => s.fechaIngreso).filter(Boolean).sort();
  $('k-activos').textContent = C.entero(activos.length);
  $('k-anio').textContent = C.entero(todosLosSocios.filter(s => (s.fechaIngreso || '').startsWith(anioActual)).length);
  $('k-reingresos').textContent = C.entero(todosLosSocios.filter(s => s.fechaUltimoReingreso).length);
  $('k-empresas').textContent = C.entero(new Set(activos.map(s => s.empresa)).size);
  $('k-primera').textContent = fechas.length ? C.fechaTexto(fechas[0]) : '-';
  $('k-bajas').textContent = C.entero(todosLosSocios.length - activos.length);
}

async function recargar() {
  try {
    const { socios } = await api('GET', '/api/socios');
    todosLosSocios = socios;
    const empresaElegida = $('f-empresa').value;
    $('f-empresa').replaceChildren(el('option', { value: '' }, '(Todas)'),
      ...[...new Set(socios.map(s => s.empresa))].sort().map(e => el('option', { value: e, selected: e === empresaElegida }, e)));
    actualizarIndicadores();
    aplicarFiltros();
  } catch (e) {
    manejarError(e, 'Carga de altas');
  }
}

// ---- Alta individual ------------------------------------------------------------------
function altaIndividual() {
  const m = abrirModal({ titulo: 'Alta individual de socio' });
  const numSocio = el('input', { autocomplete: 'off' });
  const nombre = el('input', { autocomplete: 'off' });
  const empresas = el('datalist', { id: 'lista-empresas' }, ...[...new Set(todosLosSocios.map(s => s.empresa))].sort().map(e => el('option', { value: e })));
  const empresa = el('input', { autocomplete: 'off', list: 'lista-empresas' });
  const fechaIngreso = el('input', { type: 'date', value: C.hoyIso() });
  const error = el('div', { class: 'error', role: 'alert' });
  m.cuerpo.append(
    campo('No. de socio', numSocio),
    campo('Nombre completo', nombre, 'Nombre(s) y apellidos'),
    campo('Empresa donde labora', empresa), empresas,
    campo('Fecha de ingreso a la caja de ahorro', fechaIngreso),
    error);
  const guardar = el('button', {
    class: 'btn btn-verde', onclick: async () => {
      error.textContent = '';
      guardar.disabled = true;
      try {
        await api('POST', '/api/socios', {
          numSocio: numSocio.value, nombre: nombre.value.toUpperCase(), empresa: empresa.value.toUpperCase(), fechaIngreso: fechaIngreso.value
        });
        m.cerrar();
        await recargar();
        $('estado').textContent = `Socio ${numSocio.value} dado de alta.`;
      } catch (e) {
        if (e.estado === 401) return manejarError(e);
        error.textContent = e.message;
      } finally {
        guardar.disabled = false;
      }
    }
  }, 'Guardar alta');
  m.pie.append(el('button', { class: 'btn btn-sec', onclick: () => m.cerrar() }, 'Cancelar'), guardar);
  enterEnvia(m.cuerpo, guardar);
}

// ---- Eventos ----------------------------------------------------------------------------
$('f-buscar').addEventListener('input', aplicarFiltros);
for (const id of ['f-empresa', 'f-estatus', 'f-desde', 'f-hasta']) $(id).addEventListener('change', aplicarFiltros);
$('btn-limpiar').addEventListener('click', () => {
  $('f-buscar').value = '';
  $('f-empresa').value = '';
  $('f-estatus').value = 'Activo';
  $('f-desde').value = '';
  $('f-hasta').value = '';
  aplicarFiltros();
});
$('btn-subir').addEventListener('click', () => importarArchivo('altas', recargar));
$('btn-alta').addEventListener('click', altaIndividual);
$('btn-exportar').addEventListener('click', async () => {
  if (!sociosFiltrados.length) return mensaje('Exportar', 'No hay socios que exportar con los filtros actuales.');
  try {
    const nombre = await descargarArchivo('/api/exportar/altas', { ids: sociosFiltrados.map(s => s.numSocio) });
    $('estado').textContent = `Se exportaron ${sociosFiltrados.length} socios a ${nombre}`;
  } catch (e) {
    manejarError(e, 'Exportar');
  }
});

// ---- Inicio ------------------------------------------------------------------------------
const { subtitulo } = await iniciarPagina('altas', 'Carga de altas');
subtitulo.textContent = 'Socios de la caja de ahorro · No. de socio, nombre completo, empresa y fecha de ingreso';
await recargar();
