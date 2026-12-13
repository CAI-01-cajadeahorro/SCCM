// ============================================================================
//  pagina.js : partes comunes de todas las pantallas después del login:
//  verifica la sesión, dibuja el encabezado con el logotipo y el menú de
//  navegación (Menú · Altas · Bajas · Cuenta corriente · Morosos).
// ============================================================================
import { api } from './api.js';
import { el, mensaje, abrirModal } from './ui.js';
import { abrirUsuarios, abrirCambiarClave } from './ventanas.js';

/** Opciones del menú principal (el número es el que pidió la operación). */
export const MODULOS = [
  { pagina: 'altas', numero: 1, titulo: 'Carga de altas', archivo: 'altas.html',
    descripcion: 'Registro de socios que ingresan a la caja de ahorro, ordenados por fecha de ingreso.' },
  { pagina: 'bajas', numero: 2, titulo: 'Carga de bajas', archivo: 'bajas.html',
    descripcion: 'Baja de socios según la necesidad operativa y reingreso con el mismo número de socio.' },
  { pagina: 'prestamos', numero: 3, titulo: 'Cuentas corriente préstamo', archivo: 'prestamos.html',
    descripcion: 'Cartera de préstamos, estado de cuenta por socio y resumen por empresa.' },
  { pagina: 'morosos', numero: 4, titulo: 'Cuentas morosos préstamos', archivo: 'morosos.html',
    descripcion: 'Cuentas con atraso, interés moratorio (IMM 3 % mensual) por cada pago vencido y estado de cuenta por socio.' }
];

/**
 * Prepara la pantalla. Debe existir <div class="app oculto" id="app"> en el HTML.
 * @param {string} paginaActual  'menu' | 'altas' | 'bajas' | 'prestamos' | 'morosos'
 * @param {string} titulo        título grande del encabezado
 * @returns {Promise<{usuario: object, esAdmin: boolean, subtitulo: HTMLElement}>}
 */
export async function iniciarPagina(paginaActual, titulo) {
  // Mientras el navegador se va al login, la pantalla se queda esperando (sin errores)
  const esperarParaSiempre = () => new Promise(() => {});
  let sesion;
  try {
    sesion = await api('GET', '/api/sesion');
  } catch (e) {
    if (e.estado === 401 || e.estado === 403) location.replace('login.html');
    else mensaje('Error', e.message);
    return esperarParaSiempre();
  }
  const usuario = sesion.usuario;
  if (usuario.debeCambiarClave) {
    location.replace('login.html');
    return esperarParaSiempre();
  }
  const esAdmin = usuario.rol === 'Administrador';
  const app = document.getElementById('app');

  // ---- Encabezado con logotipo ----
  const subtitulo = el('div', { class: 'subtitulo' });
  const encabezado = el('header', { class: 'encabezado' },
    el('a', { href: 'index.html', title: 'Ir al menú principal' }, el('img', { class: 'logo', src: 'img/logo.png', alt: 'CAI Futuro Activo A.C.' })),
    el('div', { class: 'titulos' }, el('h1', {}, titulo), subtitulo),
    el('div', { class: 'usuario' }, usuario.nombreCompleto || usuario.nombre, el('br'), 'Perfil: ' + usuario.rol));

  // ---- Menú de navegación ----
  const enlace = (archivo, texto, activo) =>
    el('a', { href: archivo, class: 'nav-opcion' + (activo ? ' activa' : ''), 'aria-current': activo ? 'page' : null }, texto);
  const navegacion = el('nav', { class: 'navegacion', 'aria-label': 'Menú' },
    enlace('index.html', 'Menú principal', paginaActual === 'menu'),
    ...MODULOS.map(m => enlace(m.archivo, `${m.numero}. ${m.titulo}`, paginaActual === m.pagina)),
    el('span', { class: 'espacio' }),
    esAdmin ? el('button', { class: 'nav-boton', onclick: () => abrirUsuarios(manejarError) }, 'Usuarios') : null,
    el('button', { class: 'nav-boton', onclick: () => abrirCambiarClave(manejarError) }, 'Cambiar contraseña'),
    el('button', {
      class: 'nav-boton', onclick: async () => {
        await api('POST', '/api/logout').catch(() => {});
        location.replace('login.html');
      }
    }, 'Cerrar sesión'));

  app.prepend(encabezado, navegacion);
  // Botones que sólo ve el administrador (cargar archivos, altas, bajas...)
  for (const boton of document.querySelectorAll('.solo-admin')) boton.classList.toggle('oculto', !esAdmin);
  app.classList.remove('oculto');
  return { usuario, esAdmin, subtitulo };
}

/** Si la sesión terminó regresa al login; si no, muestra el error. */
export function manejarError(error, titulo = 'Aviso') {
  if (error.estado === 401 || (error.estado === 403 && /contraseña temporal/.test(error.message))) {
    location.replace('login.html');
    return Promise.resolve();
  }
  return mensaje(titulo, error.message);
}

/** Pregunta Sí / No. Resuelve true si el usuario acepta. */
export function confirmar(titulo, texto, textoAceptar = 'Aceptar') {
  return new Promise(resolve => {
    let respuesta = false;
    const m = abrirModal({ titulo, alCerrar: () => resolve(respuesta) });
    m.cuerpo.append(...[].concat(texto).map(t => (t instanceof Node ? t : el('p', {}, t))));
    m.pie.append(
      el('button', { class: 'btn btn-sec', onclick: () => m.cerrar() }, 'Cancelar'),
      el('button', { class: 'btn btn-verde', onclick: () => { respuesta = true; m.cerrar(); } }, textoAceptar));
  });
}
