// ============================================================================
//  tabla.js : tabla ordenable con selección de fila y navegación con teclado
// ============================================================================
import { el, barraAvance } from './ui.js';
import { moneda, entero, porcentaje, fechaTexto } from './calculos.js';

/**
 * Columna: { id, titulo, tipo, valor: fila => dato, clase?: fila => string, ayuda?, ordenable? }
 * tipo: 'texto' | 'textoLargo' | 'entero' | 'moneda' | 'monedaFuerte' | 'fecha' | 'pct' | 'barra' | 'estado'
 */
export class Tabla {
  constructor(contenedor, columnas, { alAbrir, ordenInicial, vacio = 'Sin información.' } = {}) {
    this.contenedor = contenedor;
    this.columnas = columnas;
    this.alAbrir = alAbrir;
    this.vacio = vacio;
    this.orden = ordenInicial || null; // { id, desc }
    this.filas = [];
    this.vista = [];
    this.indiceSel = -1;

    this.tabla = el('table', { class: 'tabla' });
    this.thead = el('thead');
    this.tbody = el('tbody');
    this.tabla.append(this.thead, this.tbody);
    contenedor.replaceChildren(this.tabla);
    contenedor.tabIndex = 0;
    contenedor.addEventListener('keydown', e => this.teclado(e));
    this.dibujarEncabezado();
  }

  dibujarEncabezado() {
    const tr = el('tr');
    for (const c of this.columnas) {
      if (c.tipo === 'marca') {
        // Casilla para marcar / desmarcar todas las filas visibles
        const todas = el('input', { type: 'checkbox', title: 'Marcar todas las filas visibles', 'aria-label': 'Marcar todas' });
        todas.addEventListener('change', () => { c.alMarcarTodas(this.vista, todas.checked); this.mostrar(this.filas); });
        this.casillaTodas = todas;
        tr.append(el('th', { class: 'sin-orden marca' }, todas));
        continue;
      }
      const ordenable = c.ordenable !== false;
      const flecha = this.orden && this.orden.id === c.id ? (this.orden.desc ? '▼' : '▲') : '';
      tr.append(el('th', {
        class: ordenable ? '' : 'sin-orden', title: c.ayuda || (ordenable ? 'Clic para ordenar' : null),
        'aria-sort': flecha ? (this.orden.desc ? 'descending' : 'ascending') : null,
        onclick: ordenable ? () => this.ordenarPor(c.id) : null
      }, c.titulo, flecha ? el('span', { class: 'flecha' }, flecha) : null));
    }
    this.thead.replaceChildren(tr);
  }

  ordenarPor(id) {
    this.orden = this.orden && this.orden.id === id ? { id, desc: !this.orden.desc } : { id, desc: false };
    this.dibujarEncabezado();
    this.mostrar(this.filas);
  }

  /** Muestra las filas (aplicando el orden elegido). Conserva la fila seleccionada si sigue visible. */
  mostrar(filas) {
    const anterior = this.seleccionada();
    this.filas = filas;
    this.vista = [...filas];
    if (this.orden) {
      const col = this.columnas.find(c => c.id === this.orden.id);
      if (col) {
        const dir = this.orden.desc ? -1 : 1;
        this.vista.sort((a, b) => comparar(col.valor(a), col.valor(b)) * dir);
      }
    }
    this.indiceSel = anterior ? this.vista.indexOf(anterior) : -1;

    const frag = document.createDocumentFragment();
    if (!this.vista.length) {
      frag.append(el('tr', {}, el('td', { class: 'vacio', colSpan: this.columnas.length }, this.vacio)));
    }
    this.vista.forEach((fila, i) => {
      const tr = el('tr', {
        class: (this.alAbrir ? 'clic' : '') + (i === this.indiceSel ? ' sel' : ''),
        onclick: () => this.seleccionar(i),
        ondblclick: () => this.alAbrir && this.alAbrir(fila)
      });
      for (const c of this.columnas) tr.append(celda(c, fila));
      frag.append(tr);
    });
    this.tbody.replaceChildren(frag);
    // La casilla del encabezado queda marcada si todas las filas visibles lo están
    const columnaMarca = this.columnas.find(c => c.tipo === 'marca');
    if (columnaMarca && this.casillaTodas) {
      this.casillaTodas.checked = this.vista.length > 0 && this.vista.every(f => columnaMarca.valor(f));
    }
  }

  seleccionar(i, desplazar = false) {
    if (i < 0 || i >= this.vista.length) return;
    const filas = this.tbody.rows;
    if (this.indiceSel >= 0 && filas[this.indiceSel]) filas[this.indiceSel].classList.remove('sel');
    this.indiceSel = i;
    filas[i].classList.add('sel');
    if (desplazar) filas[i].scrollIntoView({ block: 'nearest' });
    if (this.alSeleccionar) this.alSeleccionar(this.vista[i]);
  }

  seleccionada() {
    return this.indiceSel >= 0 ? this.vista[this.indiceSel] : null;
  }

  teclado(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); this.seleccionar(Math.min(this.vista.length - 1, this.indiceSel + 1), true); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); this.seleccionar(Math.max(0, this.indiceSel - 1), true); }
    else if (e.key === 'Enter' && this.alAbrir && this.seleccionada()) { e.preventDefault(); this.alAbrir(this.seleccionada()); }
  }

  /** Datos visibles (en el orden actual) para exportar a CSV. */
  datosCsv() {
    const columnas = this.columnas.filter(c => c.tipo !== 'marca');
    const encabezados = columnas.map(c => c.titulo);
    const filas = this.vista.map(f => columnas.map(c => valorCsv(c, c.valor(f))));
    return { encabezados, filas };
  }
}

function comparar(a, b) {
  if (a === null || a === undefined) return b === null || b === undefined ? 0 : -1;
  if (b === null || b === undefined) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'es', { numeric: true });
}

function celda(c, fila) {
  const v = c.valor(fila);
  const extra = c.clase ? ' ' + (c.clase(fila) || '') : '';
  switch (c.tipo) {
    case 'marca': {
      // Casilla de selección: c.alCambiar(fila, marcada)
      const casilla = el('input', { type: 'checkbox', checked: !!v, 'aria-label': 'Seleccionar fila' });
      casilla.addEventListener('click', e => e.stopPropagation());
      casilla.addEventListener('change', () => c.alCambiar(fila, casilla.checked));
      return el('td', { class: 'cen marca' }, casilla);
    }
    case 'moneda': return el('td', { class: 'num' + extra }, v === null || v === undefined ? '' : moneda(v));
    case 'monedaFuerte': return el('td', { class: 'num fuerte' + extra }, moneda(v));
    case 'entero': return el('td', { class: 'cen' + extra }, v === null || v === undefined ? '' : entero(v));
    case 'fecha': return el('td', { class: 'cen' + extra }, fechaTexto(v));
    case 'pct': return el('td', { class: 'cen' + extra }, porcentaje(v, 1));
    case 'barra': return el('td', {}, barraAvance(v));
    case 'estado': return el('td', { class: 'cen ' + claseEstado(v) + extra }, v);
    case 'textoLargo': return el('td', { class: 'izq recorte' + extra, title: v }, v);
    case 'centro': return el('td', { class: 'cen' + extra }, v);
    default: return el('td', { class: 'izq' + extra }, v ?? '');
  }
}

export function claseEstado(v) {
  const t = String(v || '').toLowerCase();
  if (t.startsWith('atraso')) return 'est-atraso';
  if (t.startsWith('vencido')) return 'est-vencido';
  if (t.startsWith('por liquidar')) return 'est-por-liquidar';
  if (t.startsWith('liquidado')) return 'est-liquidado';
  if (t.startsWith('pagado')) return 'est-pagado';
  if (t.startsWith('inactivo') || t.startsWith('baja') || t.startsWith('no existe') || t.startsWith('se dará de baja')) return 'est-atraso';
  if (t.startsWith('ya ')) return 'est-liquidado';
  if (t.startsWith('reingreso') || t.startsWith('nuevo') || t.startsWith('alta') || t.startsWith('disponible')) return 'est-pagado';
  if (t.startsWith('en espera')) return 'est-por-liquidar';
  return 'est-vigente';
}

function valorCsv(c, v) {
  if (v === null || v === undefined) return '';
  if (c.tipo === 'fecha') return fechaTexto(v);
  if (c.tipo === 'moneda' || c.tipo === 'monedaFuerte') return v.toFixed(2);
  if (c.tipo === 'barra' || c.tipo === 'pct') return (v * 100).toFixed(1) + '%';
  return v;
}
