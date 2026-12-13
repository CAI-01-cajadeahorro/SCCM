// ============================================================================
//  menu.js : menú principal que aparece después de iniciar sesión.
//  Cada tarjeta lleva a un módulo y muestra sus números principales.
// ============================================================================
import { api } from './api.js';
import { el } from './ui.js';
import * as C from './calculos.js';
import { iniciarPagina, MODULOS, manejarError } from './pagina.js';

const { usuario, subtitulo } = await iniciarPagina('menu', 'Sistema de Cuenta Corriente');
subtitulo.textContent = 'Caja de ahorro · Menú principal';
document.getElementById('saludo').textContent = `Hola, ${usuario.nombreCompleto || usuario.nombre}. ¿Qué desea realizar?`;

let resumen = null;
try {
  resumen = await api('GET', '/api/resumen');
} catch (e) {
  manejarError(e, 'Menú principal');
}

/** Línea de datos que se muestra en cada tarjeta. */
function datosDe(pagina) {
  if (!resumen) return [];
  switch (pagina) {
    case 'altas': return [['Socios activos', C.entero(resumen.sociosActivos)]];
    case 'bajas': return [['Socios dados de baja', C.entero(resumen.sociosBaja)]];
    case 'prestamos': return resumen.prestamos
      ? [['Préstamos', C.entero(resumen.prestamos.cantidad)], ['Saldo pendiente', C.moneda(resumen.prestamos.saldo)],
        ['Corte', C.fechaTexto(resumen.prestamos.fechaCorte)]]
      : [['Sin información cargada', '']];
    case 'morosos': return resumen.morosos
      ? [['Cuentas morosas', C.entero(resumen.morosos.cantidad)], ['Total a pagar', C.moneda(resumen.morosos.totalAPagar)],
        ['Corte', C.fechaTexto(resumen.morosos.fechaCorte)]]
      : [['Sin información cargada', '']];
    default: return [];
  }
}

document.getElementById('tarjetas').replaceChildren(...MODULOS.map(modulo =>
  el('a', { class: `menu-tarjeta tarjeta-${modulo.pagina}`, href: modulo.archivo },
    el('div', { class: 'menu-numero' }, String(modulo.numero)),
    el('div', { class: 'menu-texto' },
      el('h3', {}, modulo.titulo),
      el('p', {}, modulo.descripcion),
      el('dl', { class: 'menu-datos' }, ...datosDe(modulo.pagina).flatMap(([etiqueta, valor]) =>
        [el('dt', {}, etiqueta), el('dd', {}, valor)]))),
    el('div', { class: 'menu-flecha', 'aria-hidden': 'true' }, '›'))));
