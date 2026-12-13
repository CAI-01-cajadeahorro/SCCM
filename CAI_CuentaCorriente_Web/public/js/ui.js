// ============================================================================
//  ui.js : utilidades de interfaz (crear elementos, ventanas modales, CSV)
// ============================================================================

/**
 * Crea un elemento. Ej.: el('button', { class: 'btn', onclick: fn }, 'Texto')
 * El texto siempre se inserta como texto (nunca como HTML), para evitar inyecciones.
 */
export function el(etiqueta, atributos = {}, ...hijos) {
  const e = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(atributos || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const h of hijos.flat()) {
    if (h === null || h === undefined || h === false) continue;
    e.append(h instanceof Node ? h : document.createTextNode(String(h)));
  }
  return e;
}

/** Barra de avance 0..1 */
export function barraAvance(valor) {
  const v = Math.max(0, Math.min(1, valor || 0));
  const relleno = el('span');
  relleno.style.width = (v * 100).toFixed(1) + '%';
  return el('div', { class: 'barra-avance' }, relleno, el('b', {}, Math.round(v * 100) + '%'));
}

// ---- Modales -------------------------------------------------------------------
// Pila de ventanas abiertas: Escape cierra sólo la de más arriba.
const pila = [];
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && pila.length) {
    e.preventDefault();
    pila[pila.length - 1]();
  }
});

/**
 * Abre una ventana modal. Devuelve { cerrar, cuerpo, pie, ventana }.
 * opciones: { titulo, clase ('ancho' | 'medio'), alCerrar, sinEncabezado }
 */
export function abrirModal({ titulo = '', clase = '', alCerrar, sinEncabezado = false } = {}) {
  const anterior = document.activeElement;
  const cuerpo = el('div', { class: 'modal-cuerpo' });
  const pie = el('div', { class: 'modal-pie' });
  const ventana = el('div', { class: 'modal ' + clase, role: 'dialog', 'aria-modal': 'true', 'aria-label': titulo });
  if (!sinEncabezado) {
    ventana.append(el('div', { class: 'modal-titulo' }, el('h2', {}, titulo),
      el('button', { class: 'modal-cerrar', title: 'Cerrar', 'aria-label': 'Cerrar', onclick: () => cerrar() }, '×')));
  }
  ventana.append(cuerpo, pie);
  const fondo = el('div', { class: 'modal-fondo' }, ventana);

  let cerrado = false;
  function cerrar() {
    if (cerrado) return;
    cerrado = true;
    fondo.remove();
    const i = pila.indexOf(cerrar);
    if (i >= 0) pila.splice(i, 1);
    if (anterior && anterior.focus) anterior.focus();
    if (alCerrar) alCerrar();
  }
  pila.push(cerrar);
  document.body.append(fondo);
  setTimeout(() => {
    const primero = ventana.querySelector('input, select, .modal-pie .btn');
    if (primero) primero.focus();
  });
  return { cerrar, cuerpo, pie, ventana };
}

/** Mensaje simple con botón Aceptar. */
export function mensaje(titulo, texto) {
  return new Promise(resolve => {
    const m = abrirModal({ titulo, alCerrar: resolve });
    m.cuerpo.append(el('p', {}, texto));
    m.pie.append(el('button', { class: 'btn', onclick: () => m.cerrar() }, 'Aceptar'));
  });
}

/** Campo de formulario con etiqueta. */
export function campo(etiqueta, control, ayuda) {
  const id = 'c' + Math.random().toString(36).slice(2, 9);
  control.id = id;
  return el('div', { class: 'campo' }, el('label', { for: id }, etiqueta), control,
    ayuda ? el('span', { class: 'ayuda' }, ayuda) : null);
}

// ---- Exportar a CSV (se abre en Excel) --------------------------------------------
export function campoCsv(v) {
  const t = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
}

export function filasACsv(encabezados, filas) {
  return [encabezados, ...filas].map(f => f.map(campoCsv).join(',')).join('\r\n') + '\r\n';
}

export function descargarCsv(nombre, contenido) {
  const blob = new Blob(['﻿' + contenido], { type: 'text/csv;charset=utf-8' }); // BOM para Excel
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: nombre });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
