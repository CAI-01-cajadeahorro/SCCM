// ============================================================================
//  seguridad.js : usuarios, contraseñas (PBKDF2 con sal), bloqueo por intentos
//  y sesiones (token aleatorio en cookie HttpOnly).
// ============================================================================
import crypto from 'node:crypto';
import * as repo from './repositorio.js';

export const ROLES = { ADMIN: 'Administrador', CONSULTA: 'Consulta' };

const ITERACIONES = 210000;
const MAX_INTENTOS = 5;
const MINUTOS_BLOQUEO = 10;
const HORAS_SESION = 8;

// ---- Contraseñas -------------------------------------------------------------
function calcularHash(clave, salt) {
  return crypto.pbkdf2Sync(clave, salt, ITERACIONES, 32, 'sha256');
}

export function establecerClave(usuario, clave) {
  const salt = crypto.randomBytes(16);
  usuario.salt = salt.toString('base64');
  usuario.hash = calcularHash(clave, salt).toString('base64');
}

export function verificarClave(usuario, clave) {
  if (!usuario.salt || !usuario.hash) return false;
  const esperado = Buffer.from(usuario.hash, 'base64');
  const calculado = calcularHash(String(clave ?? ''), Buffer.from(usuario.salt, 'base64'));
  return esperado.length === calculado.length && crypto.timingSafeEqual(esperado, calculado);
}

/** Devuelve un mensaje de error, o '' si la contraseña cumple la política. */
export function validarPolitica(clave) {
  if (typeof clave !== 'string' || clave.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
  if (!/[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(clave)) return 'La contraseña debe incluir al menos una letra.';
  if (!/[0-9]/.test(clave)) return 'La contraseña debe incluir al menos un número.';
  return '';
}

export function validarNombreUsuario(nombre) {
  if (typeof nombre !== 'string' || !/^[A-Za-z0-9._-]{3,30}$/.test(nombre)) {
    return 'El usuario debe tener de 3 a 30 caracteres: letras, números, punto, guion o guion bajo.';
  }
  return '';
}

export function buscar(lista, nombre) {
  const n = String(nombre ?? '').trim().toLowerCase();
  return lista.find(u => u.nombre.toLowerCase() === n);
}

/** Datos públicos del usuario (nunca se envían hash ni sal al navegador). */
export function publico(u) {
  return {
    nombre: u.nombre, nombreCompleto: u.nombreCompleto, rol: u.rol, activo: u.activo,
    debeCambiarClave: !!u.debeCambiarClave, ultimoAcceso: u.ultimoAcceso || null
  };
}

// ---- Inicio de sesión --------------------------------------------------------
/** @returns {{ok:boolean, usuario?:object, mensaje?:string}} */
export function autenticar(nombre, clave) {
  const lista = repo.obtenerUsuarios();
  const u = buscar(lista, nombre);

  if (!u) {
    calcularHash(String(clave ?? ''), Buffer.alloc(16)); // mismo tiempo de respuesta
    return { ok: false, mensaje: 'Usuario o contraseña incorrectos.' };
  }
  if (!u.activo) return { ok: false, mensaje: 'El usuario está desactivado. Consulte al administrador.' };

  if (u.bloqueadoHasta && new Date(u.bloqueadoHasta) > new Date()) {
    const hora = new Date(u.bloqueadoHasta).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
    return { ok: false, mensaje: `Usuario bloqueado por intentos fallidos. Intente de nuevo después de las ${hora}` };
  }

  if (!verificarClave(u, clave)) {
    u.intentosFallidos = (u.intentosFallidos || 0) + 1;
    let mensaje;
    if (u.intentosFallidos >= MAX_INTENTOS) {
      u.bloqueadoHasta = new Date(Date.now() + MINUTOS_BLOQUEO * 60000).toISOString();
      u.intentosFallidos = 0;
      mensaje = `Demasiados intentos fallidos. Usuario bloqueado ${MINUTOS_BLOQUEO} minutos.`;
      repo.bitacora('-', 'Usuario bloqueado por intentos fallidos: ' + u.nombre);
    } else {
      mensaje = `Usuario o contraseña incorrectos. Intentos restantes: ${MAX_INTENTOS - u.intentosFallidos}.`;
    }
    repo.guardarUsuarios(lista);
    return { ok: false, mensaje };
  }

  u.intentosFallidos = 0;
  u.bloqueadoHasta = null;
  u.ultimoAcceso = new Date().toISOString();
  repo.guardarUsuarios(lista);
  return { ok: true, usuario: u };
}

// ---- Sesiones (en memoria) -----------------------------------------------------
const sesiones = new Map(); // token -> { nombre, expira, pendiente }

export function crearSesion(nombre) {
  const token = crypto.randomBytes(32).toString('hex');
  sesiones.set(token, { nombre, expira: Date.now() + HORAS_SESION * 3600000, pendiente: null });
  return token;
}

/** Devuelve { sesion, usuario } si el token es válido y el usuario sigue activo. */
export function obtenerSesion(token) {
  if (!token) return null;
  const s = sesiones.get(token);
  if (!s) return null;
  if (s.expira < Date.now()) { sesiones.delete(token); return null; }
  const u = buscar(repo.obtenerUsuarios(), s.nombre);
  if (!u || !u.activo) { sesiones.delete(token); return null; }
  return { sesion: s, usuario: u };
}

export function cerrarSesion(token) {
  sesiones.delete(token);
}

/** Cierra todas las sesiones de un usuario (p. ej. al desactivarlo o cambiar su contraseña). */
export function cerrarSesionesDe(nombre, excepto) {
  for (const [t, s] of sesiones) {
    if (s.nombre.toLowerCase() === nombre.toLowerCase() && t !== excepto) sesiones.delete(t);
  }
}

// Limpieza periódica de sesiones vencidas
setInterval(() => {
  const ahora = Date.now();
  for (const [t, s] of sesiones) if (s.expira < ahora) sesiones.delete(t);
}, 15 * 60000).unref();
