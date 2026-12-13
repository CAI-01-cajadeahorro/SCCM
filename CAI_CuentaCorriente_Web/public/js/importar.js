// ============================================================================
//  importar.js : ventana para subir "cualquier Excel" (xlsx, xls, ods, csv,
//  txt...) en cualquier acomodo. El sistema propone qué columna del archivo
//  corresponde a cada campo; el usuario puede corregirlo antes de guardar.
//  La usan los 4 módulos: altas, bajas, prestamos y morosos.
// ============================================================================
import { api, descargarArchivo } from './api.js';
import { el, abrirModal, campo, mensaje } from './ui.js';
import { Tabla } from './tabla.js';
import * as C from './calculos.js';
import { manejarError } from './pagina.js';

/** Columnas extra de la vista previa según el tipo de carga. */
const COLUMNAS_EXTRA = {
  altas: [{ id: 'accion', titulo: 'Qué se hará', tipo: 'estado', valor: r => r.accion }],
  bajas: [{ id: 'nombre', titulo: 'Socio', tipo: 'texto', valor: r => r.socio },
    { id: 'accion', titulo: 'Qué se hará', tipo: 'estado', valor: r => r.accion }],
  morosos: [
    { id: 'pct', titulo: '% Morosidad', tipo: 'pct', valor: r => r.porcentajeMorosidad },
    { id: 'mora', titulo: 'Morosidad', tipo: 'moneda', valor: r => r.importeMorosidad },
    { id: 'total', titulo: 'Total a pagar', tipo: 'monedaFuerte', valor: r => r.totalAPagar }
  ]
};

/** Tipo de dato del campo -> tipo de columna de la tabla. */
const TIPO_COLUMNA = { clave: 'centro', texto: 'textoLargo', entero: 'entero', moneda: 'moneda', fecha: 'fecha', plan: 'centro' };

/**
 * Pide un archivo al usuario y abre el asistente de importación.
 * @param {'altas'|'bajas'|'prestamos'|'morosos'} tipo
 * @param {() => void} alTerminar  se llama después de guardar
 * @param {{automatico?: boolean, exportarAlTerminar?: string, exportarOpcional?: string}} [opciones]
 *   automatico: si el sistema reconoce todo el archivo, se guarda sin mostrar la ventana de columnas.
 *   exportarAlTerminar: ruta de exportación que se descarga en cuanto se guarda (p. ej. /api/exportar/morosos).
 *   exportarOpcional: ruta de exportación que NO se descarga sola; al terminar se ofrece un botón
 *                     "Descargar Excel" por si el usuario lo desea.
 */
export function importarArchivo(tipo, alTerminar, opciones = {}) {
  // Sin filtro de extensión: se acepta cualquier archivo y el servidor reconoce el formato
  const selector = el('input', { type: 'file', class: 'oculto' });
  selector.addEventListener('change', async () => {
    const archivo = selector.files[0];
    selector.remove();
    if (!archivo) return;
    const espera = abrirModal({ titulo: 'Leyendo archivo...' });
    espera.cuerpo.append(el('p', {}, `Analizando ${archivo.name}...`));
    try {
      const resumen = await api('POST', `/api/importar/${tipo}/analizar`, archivo,
        { 'X-Nombre-Archivo': encodeURIComponent(archivo.name) });
      if (opciones.automatico && resumen.detectadoCompleto) {
        // Todo se reconoció solo: se guarda sin preguntar columnas
        espera.cuerpo.replaceChildren(el('p', {}, `Guardando ${C.entero(resumen.validos)} registros...`));
        await api('POST', `/api/importar/${tipo}/confirmar`, { fechaCorte: resumen.fechaCorteSugerida });
        let nombreExportado = null;
        if (opciones.exportarAlTerminar) nombreExportado = await descargarArchivo(opciones.exportarAlTerminar, {});
        espera.cerrar();
        alTerminar();
        mostrarResultadoAutomatico(resumen, nombreExportado, opciones.exportarOpcional);
        return;
      }
      espera.cerrar();
      abrirAsistente(tipo, resumen, alTerminar, opciones);
    } catch (e) {
      espera.cerrar();
      manejarError(e, 'Subir archivo');
    }
  });
  document.body.append(selector);
  selector.click();
}

/** Resumen de una carga automática (sin ventana de columnas). */
function mostrarResultadoAutomatico(resumen, nombreExportado, rutaExportacionOpcional) {
  const m = abrirModal({ titulo: `${resumen.titulo}: carga automática`, clase: 'medio' });
  const t = resumen.totales;
  const datos = [
    ['Archivo', resumen.archivo],
    ['Formato detectado', resumen.formato],
    ['Fecha de corte', C.fechaTexto(resumen.fechaCorteSugerida)],
    ['Cuentas guardadas', C.entero(resumen.validos)]
  ];
  if (resumen.tipo === 'morosos') {
    datos.push(['Importe atrasado', C.moneda(t.importeAtrasado)],
      [`IMM (${C.porcentaje(resumen.tasaMorosidad, 1)} mensual por pago)`, C.moneda(t.importeMorosidad)],
      ['Total a pagar', C.moneda(t.totalAPagar)]);
  }
  if (nombreExportado) datos.push(['Excel exportado', nombreExportado]);
  m.cuerpo.append(
    el('dl', { class: 'imp-totales' }, ...datos.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])),
    resumen.totalErrores
      ? el('div', {}, el('b', {}, `Filas que no se guardaron (${resumen.totalErrores}):`),
        el('div', { class: 'lista-errores' }, ...resumen.errores.map(x => el('div', {}, x))))
      : '',
    resumen.avisos.length
      ? el('div', { class: 'aviso' }, ...resumen.avisos.map(x => el('div', {}, x)))
      : '');
  // El Excel sólo se descarga si el usuario lo pide
  if (rutaExportacionOpcional) {
    const botonDescargar = el('button', { class: 'btn btn-sec', onclick: async () => {
      botonDescargar.disabled = true;
      try {
        const nombre = await descargarArchivo(rutaExportacionOpcional, {});
        botonDescargar.textContent = `Descargado: ${nombre}`;
      } catch (e) {
        botonDescargar.disabled = false;
        manejarError(e, 'Exportar');
      }
    } }, 'Descargar Excel');
    m.pie.append(botonDescargar);
  }
  m.pie.append(el('button', { class: 'btn', onclick: () => m.cerrar() }, 'Aceptar'));
}

function abrirAsistente(tipo, resumenInicial, alTerminar, opciones = {}) {
  let resumen = resumenInicial;
  const m = abrirModal({ titulo: `${resumen.titulo}: revisar archivo`, clase: 'ancho importar' });

  const zonaArchivo = el('div', { class: 'imp-archivo' });
  const zonaColumnas = el('div', { class: 'imp-columnas' });
  const zonaResumen = el('div', { class: 'imp-resumen' });
  const zonaErrores = el('div');
  const contVista = el('div', { class: 'ec-tabla imp-vista' });
  const fechaCorte = el('input', { type: 'date', value: resumen.fechaCorteSugerida || C.hoyIso() });
  const zonaFecha = resumen.pideFechaCorte
    ? campo('Fecha de corte (¿a qué fecha corresponde la información del archivo?)', fechaCorte,
      tipo === 'prestamos' ? 'Se usa para estimar los pagos atrasados.' : 'Se muestra en la pantalla y en la exportación.')
    : null;
  const error = el('div', { class: 'error', role: 'alert' });

  m.cuerpo.append(
    el('div', { class: 'imp-rejilla' },
      el('div', { class: 'imp-izq' },
        el('h3', {}, '1. Archivo'), zonaArchivo,
        el('h3', {}, '2. Columnas del archivo → campos del sistema'),
        el('p', { class: 'ayuda' }, 'El sistema reconoce las columnas por su nombre. Si alguna quedó mal, elija la correcta. ',
          'Los campos con * son obligatorios.'),
        zonaColumnas),
      el('div', { class: 'imp-der' },
        el('h3', {}, '3. Resultado'), zonaResumen, zonaErrores,
        el('h3', {}, 'Vista previa (primeras 10 filas válidas)'), contVista,
        zonaFecha, error)));

  const botonGuardar = el('button', { class: 'btn btn-verde', onclick: guardar }, 'Guardar');
  m.pie.append(
    el('button', {
      class: 'btn btn-sec', title: 'Archivo vacío con los encabezados que reconoce el sistema',
      onclick: () => descargarArchivo(`/api/plantilla/${tipo}`).catch(e => manejarError(e, 'Plantilla'))
    }, 'Descargar plantilla'),
    el('span', { class: 'nota' }, avisoAlGuardar(tipo)),
    el('button', { class: 'btn btn-sec', onclick: () => m.cerrar() }, 'Cancelar'),
    botonGuardar);

  dibujar();

  /** Vista previa: sólo los campos que sí vienen en el archivo + columnas calculadas. */
  function dibujarVistaPrevia() {
    const camposVisibles = resumen.campos.filter(c => resumen.mapeo[c.clave] !== null);
    new Tabla(contVista, [
      ...camposVisibles.map(c => ({ id: c.clave, titulo: c.titulo, tipo: TIPO_COLUMNA[c.tipo] || 'texto', valor: r => r[c.clave], ordenable: false })),
      ...(COLUMNAS_EXTRA[tipo] || []).map(c => ({ ...c, ordenable: false }))
    ], { vacio: 'No hay filas válidas con la relación de columnas actual.' }).mostrar(resumen.vistaPrevia);
  }

  function dibujar() {
    // --- 1. Archivo y hoja ---
    const hoja = el('select', { onchange: () => remapear({ indiceHoja: Number(hoja.value) }) },
      ...resumen.hojas.map((nombre, i) => el('option', { value: i, selected: i === resumen.indiceHoja }, nombre)));
    const filaEncabezado = el('input', { type: 'number', min: 1, value: resumen.filaEncabezado + 1, class: 'corto' });
    filaEncabezado.addEventListener('change', () => {
      const numero = parseInt(filaEncabezado.value, 10);
      if (numero >= 1) remapear({ filaEncabezado: numero - 1 });
    });
    zonaArchivo.replaceChildren(
      el('div', { class: 'imp-dato' }, el('b', {}, 'Nombre: '), resumen.archivo),
      el('div', { class: 'imp-dato' }, el('b', {}, 'Formato detectado: '), resumen.formato),
      el('div', { class: 'imp-fila' },
        resumen.hojas.length > 1 ? el('label', {}, 'Hoja: ', hoja) : el('span', {}, el('b', {}, 'Hoja: '), resumen.hojas[0]),
        el('label', { title: 'Número de fila del archivo donde están los títulos de las columnas' }, 'Fila de encabezados: ', filaEncabezado)));

    // --- 2. Relación de columnas ---
    const filas = resumen.campos.map(c => {
      const selector = el('select', { onchange: () => remapear({ mapeo: { ...resumen.mapeo, [c.clave]: selector.value === '' ? null : Number(selector.value) } }) },
        el('option', { value: '' }, '— No viene en el archivo —'),
        ...resumen.columnasArchivo.map(col => el('option', { value: col.indice, selected: resumen.mapeo[c.clave] === col.indice }, col.titulo)));
      const falta = c.requerido && resumen.mapeo[c.clave] === null;
      return el('tr', { class: falta ? 'falta' : '' },
        el('td', {}, c.titulo + (c.requerido ? ' *' : '')),
        el('td', {}, selector));
    });
    zonaColumnas.replaceChildren(el('table', { class: 'imp-mapeo' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Campo del sistema'), el('th', {}, 'Columna del archivo'))),
      el('tbody', {}, ...filas)));

    // --- 3. Resultado ---
    const datos = [
      ['Filas leídas', C.entero(resumen.filasLeidas)],
      ['Filas válidas', C.entero(resumen.validos)],
      ['Filas con problemas', C.entero(resumen.totalErrores)]
    ];
    if (resumen.filasOmitidas) datos.push(['Filas de totales omitidas', C.entero(resumen.filasOmitidas)]);
    const t = resumen.totales;
    if (tipo === 'prestamos') datos.push(['Socios', C.entero(t.socios)], ['Monto otorgado', C.moneda(t.montoOtorgado)], ['Saldo pendiente', C.moneda(t.saldoPendiente)]);
    if (tipo === 'morosos') datos.push(['Importe atrasado', C.moneda(t.importeAtrasado)],
      [`IMM (${C.porcentaje(resumen.tasaMorosidad, 1)} mensual por pago)`, C.moneda(t.importeMorosidad)], ['Total a pagar', C.moneda(t.totalAPagar)]);
    if (tipo === 'altas' || tipo === 'bajas') for (const [accion, cantidad] of Object.entries(t)) datos.push([accion, C.entero(cantidad)]);
    zonaResumen.replaceChildren(el('dl', { class: 'imp-totales' }, ...datos.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])));

    zonaErrores.replaceChildren(resumen.totalErrores
      ? el('div', {}, el('b', {}, `Filas que NO se guardarán (${resumen.totalErrores}${resumen.totalErrores > resumen.errores.length ? ', se muestran las primeras ' + resumen.errores.length : ''}):`),
        el('div', { class: 'lista-errores' }, ...resumen.errores.map(t => el('div', {}, t))))
      : '');

    dibujarVistaPrevia();
    botonGuardar.disabled = !resumen.validos;
    botonGuardar.textContent = `Guardar ${C.entero(resumen.validos)} fila(s)`;
  }

  async function remapear(cambios) {
    error.textContent = '';
    try {
      resumen = await api('POST', `/api/importar/${tipo}/mapear`, cambios);
      dibujar();
    } catch (e) {
      if (e.estado === 401) return manejarError(e);
      error.textContent = e.message;
    }
  }

  async function guardar() {
    error.textContent = '';
    if (resumen.pideFechaCorte && !/^\d{4}-\d{2}-\d{2}$/.test(fechaCorte.value)) {
      error.textContent = 'Indique la fecha de corte.';
      return;
    }
    botonGuardar.disabled = true;
    try {
      const r = await api('POST', `/api/importar/${tipo}/confirmar`, { fechaCorte: fechaCorte.value });
      m.cerrar();
      if (opciones.exportarAlTerminar) await descargarArchivo(opciones.exportarAlTerminar, {}).catch(e => manejarError(e, 'Exportar'));
      await mensaje(resumen.titulo, textoResultado(tipo, r));
      alTerminar();
    } catch (e) {
      botonGuardar.disabled = false;
      if (e.estado === 401) return manejarError(e);
      error.textContent = e.message;
    }
  }
}

function avisoAlGuardar(tipo) {
  if (tipo === 'prestamos' || tipo === 'morosos') return 'Al guardar, la información actual se reemplaza por la de este archivo (la anterior queda en el historial).';
  if (tipo === 'altas') return 'Los socios nuevos se dan de alta; si estaban dados de baja, se reactivan con el mismo número de socio.';
  return 'Los socios del archivo se darán de baja con la fecha, motivo y plazo de reingreso indicados.';
}

function textoResultado(tipo, r) {
  if (tipo === 'altas') return `Altas nuevas: ${r.nuevos}. Reingresos con el mismo número de socio: ${r.reingresos}. Ya estaban activos (sin cambios): ${r.omitidos}.`;
  if (tipo === 'bajas') return `Bajas registradas: ${r.procesados}.` + (r.omitidos ? ` Omitidas: ${r.omitidos} (${r.errores.slice(0, 3).join(' ')})` : '');
  return `Se guardaron ${C.entero(r.guardados)} registros correctamente.`;
}
