// ============================================================================
//  CAI Futuro Activo A.C. - Sistema de Cuenta Corriente (versión web)
//  server.js : servidor HTTP (sólo módulos de Node, sin dependencias externas)
//
//  Inicio:   node server.js        ->  http://localhost:3000
//  Variables opcionales: PORT (3000), HOST (127.0.0.1), CAI_DATOS (carpeta de datos)
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as repo from './lib/repositorio.js';
import * as seg from './lib/seguridad.js';
import * as socios from './lib/socios.js';
import { ESQUEMAS, TASA_MOROSIDAD, DIAS_POR_MES, DIAS_MINIMOS_MORATORIO, IMM_SOBRE_PESOS_ENTEROS, PLAZOS_REINGRESO, MOTIVOS_BAJA } from './lib/esquemas.js';
import { leerArchivoDeTabla } from './lib/lectores/index.js';
import { detectarEstructura, convertirFilas } from './lib/importador.js';
import { buscarReporteMorosos, leerReporteMorosos } from './lib/reporteMorosos.js';
import { crearLibroExcel } from './lib/escritorExcel.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const PUBLICO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const MAX_JSON = 1024 * 1024; // 1 MB: alcanza para listas grandes de socios seleccionados
const MAX_EXCEL = 15 * 1024 * 1024;
const COOKIE = 'cai_sesion';

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8'
};

const CABECERAS_SEGURIDAD = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; " +
                             "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer'
};

class ErrorHttp extends Error {
  constructor(estado, mensaje) { super(mensaje); this.estado = estado; }
}

// ---- Utilidades de respuesta ---------------------------------------------------
function enviarJson(res, estado, datos, extra = {}) {
  res.writeHead(estado, { ...CABECERAS_SEGURIDAD, 'Content-Type': TIPOS['.json'], 'Cache-Control': 'no-store', ...extra });
  res.end(JSON.stringify(datos));
}

function leerCookies(req) {
  const c = {};
  for (const parte of (req.headers.cookie || '').split(';')) {
    const i = parte.indexOf('=');
    if (i > 0) c[parte.slice(0, i).trim()] = decodeURIComponent(parte.slice(i + 1).trim());
  }
  return c;
}

function cookieSesion(token, maxAge) {
  return `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

function leerCuerpo(req, limite) {
  return new Promise((resolve, reject) => {
    const partes = [];
    let total = 0;
    req.on('data', d => {
      total += d.length;
      if (total > limite) { reject(new ErrorHttp(413, 'El archivo o la solicitud es demasiado grande.')); req.destroy(); return; }
      partes.push(d);
    });
    req.on('end', () => resolve(Buffer.concat(partes)));
    req.on('error', reject);
  });
}

async function leerJson(req) {
  const buf = await leerCuerpo(req, MAX_JSON);
  if (!buf.length) return {};
  try { return JSON.parse(buf.toString('utf8')); } catch { throw new ErrorHttp(400, 'JSON inválido.'); }
}

// ---- Archivos estáticos -----------------------------------------------------------
function servirEstatico(req, res, ruta) {
  if (ruta === '/') ruta = '/index.html';
  const archivo = path.normalize(path.join(PUBLICO, decodeURIComponent(ruta)));
  if (!archivo.startsWith(PUBLICO + path.sep)) return enviarJson(res, 403, { error: 'Prohibido' });
  fs.readFile(archivo, (err, datos) => {
    if (err) {
      res.writeHead(404, { ...CABECERAS_SEGURIDAD, 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('No encontrado');
    }
    res.writeHead(200, {
      ...CABECERAS_SEGURIDAD,
      'Content-Type': TIPOS[path.extname(archivo).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(datos);
  });
}

// ---- API ------------------------------------------------------------------------------
/** Tabla de rutas: "MÉTODO /ruta" -> { fn, auth: 'publica' | 'sesion' | 'admin' } */
const rutas = new Map();
function ruta(clave, auth, fn) { rutas.set(clave, { auth, fn }); }

// Estado inicial: ¿hay usuarios? (para mostrar la configuración inicial)
ruta('GET /api/estado', 'publica', () => ({ hayUsuarios: repo.obtenerUsuarios().length > 0 }));

// Primer uso: crear el administrador (sólo si no existe ningún usuario)
ruta('POST /api/configuracion-inicial', 'publica', async ({ req }) => {
  if (repo.obtenerUsuarios().length > 0) throw new ErrorHttp(409, 'El sistema ya fue configurado.');
  const d = await leerJson(req);
  const u = nuevoUsuario(d, seg.ROLES.ADMIN, false, []);
  repo.guardarUsuarios([u]);
  repo.bitacora(u.nombre, 'Configuración inicial: alta del administrador');
  return { ok: true };
});

ruta('POST /api/login', 'publica', async ({ req, res }) => {
  const d = await leerJson(req);
  if (!d.usuario || !d.clave) throw new ErrorHttp(400, 'Escriba su usuario y contraseña.');
  const r = seg.autenticar(d.usuario, d.clave);
  if (!r.ok) {
    repo.bitacora('-', `Intento de acceso fallido para '${String(d.usuario).slice(0, 40)}'`);
    throw new ErrorHttp(401, r.mensaje);
  }
  const token = seg.crearSesion(r.usuario.nombre);
  res.setHeader('Set-Cookie', cookieSesion(token, 8 * 3600));
  repo.bitacora(r.usuario.nombre, 'Inicio de sesión');
  return { usuario: seg.publico(r.usuario) };
});

ruta('POST /api/logout', 'sesion', ({ res, token, usuario }) => {
  seg.cerrarSesion(token);
  res.setHeader('Set-Cookie', cookieSesion('', 0));
  repo.bitacora(usuario.nombre, 'Cierre de sesión');
  return { ok: true };
});

ruta('GET /api/sesion', 'sesion', ({ usuario }) => ({ usuario: seg.publico(usuario) }));

ruta('POST /api/cambiar-clave', 'sesion', async ({ req, usuario, token }) => {
  const d = await leerJson(req);
  const lista = repo.obtenerUsuarios();
  const u = seg.buscar(lista, usuario.nombre);
  if (!seg.verificarClave(u, d.actual)) throw new ErrorHttp(400, 'La contraseña actual no es correcta.');
  const err = seg.validarPolitica(d.nueva);
  if (err) throw new ErrorHttp(400, err);
  if (d.nueva === d.actual) throw new ErrorHttp(400, 'La nueva contraseña debe ser diferente a la actual.');
  seg.establecerClave(u, d.nueva);
  u.debeCambiarClave = false;
  repo.guardarUsuarios(lista);
  seg.cerrarSesionesDe(u.nombre, token);
  repo.bitacora(u.nombre, 'Cambio de contraseña');
  return { ok: true };
});

// ---- Menú principal: números que se muestran en cada tarjeta ----
ruta('GET /api/resumen', 'sesion', () => {
  const padron = repo.obtenerSocios();
  const prestamos = repo.cargarPrestamos();
  const morosos = repo.cargarMorosos();
  return {
    sociosActivos: padron.filter(s => s.estatus === socios.ESTATUS_ACTIVO).length,
    sociosBaja: padron.filter(s => s.estatus === socios.ESTATUS_BAJA).length,
    prestamos: prestamos ? { cantidad: prestamos.prestamos.length, fechaCorte: prestamos.fechaCorte,
      saldo: redondear(prestamos.prestamos.reduce((t, p) => t + p.saldoPendiente, 0)) } : null,
    morosos: morosos ? { cantidad: morosos.morosos.length, fechaCorte: morosos.fechaCorte,
      totalAPagar: redondear(morosos.morosos.reduce((t, m) => t + m.totalAPagar, 0)) } : null
  };
});

// ---- Consultas ----
ruta('GET /api/prestamos', 'sesion', () => ({ carga: repo.cargarPrestamos() }));
ruta('GET /api/morosos', 'sesion', () => ({
  carga: cargarMorosos(), tasaMorosidad: TASA_MOROSIDAD, diasPorMes: DIAS_POR_MES, diasMinimos: DIAS_MINIMOS_MORATORIO
}));
ruta('GET /api/socios', 'sesion', () => ({
  socios: repo.obtenerSocios(), plazosReingreso: PLAZOS_REINGRESO, motivosBaja: MOTIVOS_BAJA
}));

// ---- Altas, bajas y reingresos (sólo administrador) ----
ruta('POST /api/socios', 'admin', async ({ req, usuario }) => {
  const d = await leerJson(req);
  socios.altaIndividual(d, usuario.nombre);
  repo.bitacora(usuario.nombre, `Alta individual del socio ${String(d.numSocio).slice(0, 20)}`);
  return { ok: true };
});

ruta('POST /api/socios/baja', 'admin', async ({ req, usuario }) => {
  const d = await leerJson(req);
  const resultado = socios.darDeBaja(d, usuario.nombre);
  repo.bitacora(usuario.nombre, `Baja de ${resultado.procesados} socio(s): ${String(d.motivo).slice(0, 60)}, ${d.plazoReingreso}`);
  return resultado;
});

ruta('POST /api/socios/reingreso', 'admin', async ({ req, usuario }) => {
  const d = await leerJson(req);
  const socio = socios.reingresar(d, usuario.nombre);
  repo.bitacora(usuario.nombre, `Reingreso del socio ${socio.numSocio} con el mismo número`);
  return { ok: true };
});

// ---- Importación flexible de archivos (los 4 módulos) ------------------------------
//  1. analizar   sube el archivo, detecta hoja/encabezados/columnas y muestra el resultado
//  2. mapear     el usuario corrige qué columna corresponde a cada campo
//  3. confirmar  se guarda la información
const TIPOS_IMPORTACION = ['prestamos', 'morosos', 'altas', 'bajas'];

for (const tipo of TIPOS_IMPORTACION) {
  const esquema = ESQUEMAS[tipo];

  ruta(`POST /api/importar/${tipo}/analizar`, 'admin', async ({ req, sesion }) => {
    const contenido = await leerCuerpo(req, MAX_EXCEL);
    if (!contenido.length) throw new ErrorHttp(400, 'No se recibió ningún archivo.');
    let libro;
    try { libro = leerArchivoDeTabla(contenido); } catch (e) { throw new ErrorHttp(400, e.message); }
    if (!libro.hojas.some(h => h.filas.length)) throw new ErrorHttp(400, 'El archivo no tiene datos.');

    const archivo = path.basename(decodeURIComponent(req.headers['x-nombre-archivo'] || 'archivo')).slice(0, 120);
    sesion.importaciones = sesion.importaciones || {};

    // Morosos: si es el "Reporte de socios morosos" (agrupado por socio) se lee tal cual,
    // sin buscar encabezados ni pedir columnas.
    const hojaReporte = tipo === 'morosos' ? buscarReporteMorosos(libro.hojas) : -1;
    if (hojaReporte >= 0) {
      const reporte = leerReporteMorosos(libro.hojas[hojaReporte]);
      sesion.importaciones[tipo] = {
        archivo, formato: libro.formato + ' · Reporte de socios morosos', hojas: libro.hojas,
        indiceHoja: hojaReporte, filaEncabezado: 0, mapeo: Object.fromEntries(esquema.campos.map(c => [c.clave, null])),
        reporte, fechaCorteSugerida: reporte.fechaReporte || hoyIso()
      };
      return resumenImportacion(tipo, sesion.importaciones[tipo]);
    }

    const estructura = detectarEstructura(libro.hojas, esquema);
    sesion.importaciones[tipo] = { archivo, formato: libro.formato, hojas: libro.hojas, ...estructura, fechaCorteSugerida: hoyIso() };
    return resumenImportacion(tipo, sesion.importaciones[tipo]);
  });

  ruta(`POST /api/importar/${tipo}/mapear`, 'admin', async ({ req, sesion }) => {
    const d = await leerJson(req);
    const pendiente = sesion.importaciones?.[tipo];
    if (!pendiente) throw new ErrorHttp(400, 'Primero suba un archivo.');
    if (pendiente.reporte) throw new ErrorHttp(400, 'Este archivo es un reporte de morosos: el sistema detecta sus datos automáticamente.');

    const indiceHoja = Number.isInteger(d.indiceHoja) && pendiente.hojas[d.indiceHoja] ? d.indiceHoja : pendiente.indiceHoja;
    if (indiceHoja !== pendiente.indiceHoja) {
      // Cambió de hoja: se vuelve a detectar todo en la hoja elegida
      Object.assign(pendiente, detectarEstructura(pendiente.hojas, esquema, indiceHoja));
    } else {
      const filas = pendiente.hojas[indiceHoja].filas;
      if (Number.isInteger(d.filaEncabezado) && d.filaEncabezado >= 0 && d.filaEncabezado < filas.length) {
        pendiente.filaEncabezado = d.filaEncabezado;
      }
      if (d.mapeo && typeof d.mapeo === 'object') {
        const totalColumnas = Math.max(...filas.slice(0, 200).map(f => f.length), 0);
        for (const campo of esquema.campos) {
          const valor = d.mapeo[campo.clave];
          pendiente.mapeo[campo.clave] = Number.isInteger(valor) && valor >= 0 && valor < totalColumnas ? valor : null;
        }
      }
    }
    return resumenImportacion(tipo, pendiente);
  });

  ruta(`POST /api/importar/${tipo}/confirmar`, 'admin', async ({ req, sesion, usuario }) => {
    const d = await leerJson(req);
    const pendiente = sesion.importaciones?.[tipo];
    if (!pendiente) throw new ErrorHttp(400, 'No hay un archivo pendiente de confirmar.');
    // Morosos (carga automática): si no se indica fecha de corte se usa la detectada
    // (fecha del reporte o la de hoy). En préstamos siempre se pide, porque de ella
    // dependen los atrasos estimados.
    const fechaCorte = d.fechaCorte || (tipo === 'morosos' ? pendiente.fechaCorteSugerida : null);
    if (esquema.pideFechaCorte && !/^\d{4}-\d{2}-\d{2}$/.test(fechaCorte || '')) throw new ErrorHttp(400, 'Indique la fecha de corte.');
    const { registros } = convertirPendiente(tipo, pendiente, fechaCorte);
    if (!registros.length) throw new ErrorHttp(400, 'No hay filas válidas para guardar.');

    const respuesta = guardarImportacion(tipo, registros, pendiente, fechaCorte, usuario.nombre);
    delete sesion.importaciones[tipo];
    return respuesta;
  });

  // Plantilla vacía con las columnas que espera el sistema
  ruta(`GET /api/plantilla/${tipo}`, 'sesion', () => archivoExcel(`plantilla_${tipo}.xlsx`, {
    nombreHoja: esquema.hojaExportacion,
    columnas: esquema.campos.map(c => ({ titulo: c.columna, tipo: c.tipo })),
    filas: []
  }));
}

function convertirPendiente(tipo, pendiente, fechaCorte = pendiente.fechaCorteSugerida) {
  let resultado;
  if (pendiente.reporte) {
    // Reporte de morosos: ya viene leído por socio
    const { registros, errores, filasLeidas } = pendiente.reporte;
    resultado = { registros: registros.map(r => ({ ...r })), errores, filasLeidas, filasOmitidas: 0 };
  } else {
    const filas = pendiente.hojas[pendiente.indiceHoja].filas;
    resultado = convertirFilas(filas, pendiente.filaEncabezado, pendiente.mapeo, ESQUEMAS[tipo]);
  }
  if (tipo === 'morosos') {
    const empresaDe = empresasPorSocio();
    resultado.registros = resultado.registros.map(r => calcularMorosidad(r, fechaCorte, empresaDe));
  }
  return resultado;
}

/** No. de socio -> empresa, tomado de la cuenta corriente de préstamos y del padrón de socios. */
function empresasPorSocio() {
  const empresas = new Map();
  for (const s of repo.obtenerSocios()) if (s.empresa) empresas.set(s.numSocio, s.empresa);
  for (const p of repo.cargarPrestamos()?.prestamos || []) if (p.empresa) empresas.set(p.numSocio, p.empresa);
  return empresas;
}

/**
 * Completa la cuenta morosa y calcula el moratorio.
 * Si el archivo no trae empresa o días de atraso, se completan:
 *   empresa        = la del socio en la cuenta corriente o en el padrón
 *   días de atraso = fecha de corte − fecha del pago vencido más antiguo
 */
function calcularMorosidad(registro, fechaCorte, empresaDe) {
  let diasAtraso = registro.diasAtraso ?? null;
  if (diasAtraso === null && registro.fechaPrimerAtraso && fechaCorte) diasAtraso = diasEntre(registro.fechaPrimerAtraso, fechaCorte);
  return aplicarMoratorio({
    ...registro,
    empresa: registro.empresa || empresaDe.get(registro.numSocio) || null,
    diasAtraso
  }, fechaCorte);
}

/**
 * Interés moratorio (IMM) POR CADA PAGO ATRASADO (interés simple, no se compone):
 *   días                = fecha de corte − fecha de vencimiento del pago
 *   IMM del pago        = importe × 3 % mensual × (días / 30.4)    si días >= 10, si no 0
 *                         (importe sin centavos, igual que el sistema de estados de cuenta)
 *   morosidad del socio = suma del IMM de sus pagos
 *   total a pagar       = importe atrasado + morosidad
 * Ejemplo: pago de $1,000 con 40 días de atraso -> 1,000 × 0.03 × (40 / 30.4) = $39.47
 * Si el archivo sólo trae el importe atrasado total (sin el detalle de pagos), se usa
 * ese importe con sus días de atraso (o los del primer pago vencido).
 */
function aplicarMoratorio(registro, fechaCorte) {
  const pagos = (registro.pagosVencidos || []).map(pago => {
    const diasAtraso = fechaCorte && pago.fecha ? diasEntre(pago.fecha, fechaCorte) : null;
    const morosidad = interesMoratorio(pago.importe, diasAtraso);
    return {
      ...pago,
      diasAtraso,
      porcentajeMorosidad: TASA_MOROSIDAD,
      morosidad,
      totalAPagar: redondear(pago.importe + morosidad)
    };
  });
  const importeMorosidad = pagos.length
    ? redondear(pagos.reduce((suma, pago) => suma + pago.morosidad, 0))
    : interesMoratorio(registro.importeAtrasado, registro.diasAtraso ?? null);
  return {
    ...registro,
    ...(pagos.length ? { pagosVencidos: pagos } : {}),
    porcentajeMorosidad: TASA_MOROSIDAD,
    importeMorosidad,
    totalAPagar: redondear(registro.importeAtrasado + importeMorosidad)
  };
}

/** IMM de un importe con cierto atraso; sin días conocidos o con menos de 10 días no hay moratorio. */
function interesMoratorio(importe, diasAtraso) {
  if (diasAtraso === null || diasAtraso === undefined || diasAtraso < DIAS_MINIMOS_MORATORIO) return 0;
  // Igual que el sistema de estados de cuenta: la base es el importe sin centavos
  const base = IMM_SOBRE_PESOS_ENTEROS ? Math.floor(importe + 1e-9) : importe;
  return redondear(base * TASA_MOROSIDAD * (diasAtraso / DIAS_POR_MES));
}

function diasEntre(fechaInicial, fechaFinal) {
  return Math.max(0, Math.round((Date.parse(fechaFinal) - Date.parse(fechaInicial)) / 86400000));
}

/** Carga de morosos guardada, con el moratorio recalculado (corrige cargas hechas con el cálculo anterior). */
function cargarMorosos() {
  const carga = repo.cargarMorosos();
  if (!carga) return null;
  return { ...carga, tasaMorosidad: TASA_MOROSIDAD, morosos: carga.morosos.map(m => aplicarMoratorio(m, carga.fechaCorte)) };
}

/** Fecha de hoy (hora local) como AAAA-MM-DD. */
function hoyIso() {
  return new Date().toLocaleDateString('sv-SE');
}

/** Lo que ve el usuario antes de confirmar: columnas detectadas, errores y vista previa. */
function resumenImportacion(tipo, pendiente) {
  const esquema = ESQUEMAS[tipo];
  const filas = pendiente.hojas[pendiente.indiceHoja].filas;
  const encabezados = filas[pendiente.filaEncabezado] || [];
  const totalColumnas = Math.max(encabezados.length, ...filas.slice(0, 200).map(f => f.length), 0);
  const { registros, errores, filasLeidas, filasOmitidas } = convertirPendiente(tipo, pendiente);

  let vistaPrevia = registros;
  const totales = {};
  if (tipo === 'altas') {
    vistaPrevia = socios.clasificarAltas(registros);
    for (const r of vistaPrevia) totales[r.accion] = (totales[r.accion] || 0) + 1;
  } else if (tipo === 'bajas') {
    vistaPrevia = socios.clasificarBajas(registros);
    for (const r of vistaPrevia) totales[r.accion] = (totales[r.accion] || 0) + 1;
  } else if (tipo === 'prestamos') {
    totales.socios = new Set(registros.map(p => p.numSocio)).size;
    totales.montoOtorgado = redondear(registros.reduce((t, p) => t + p.montoOtorgado, 0));
    totales.saldoPendiente = redondear(registros.reduce((t, p) => t + p.saldoPendiente, 0));
  } else if (tipo === 'morosos') {
    totales.importeAtrasado = redondear(registros.reduce((t, m) => t + m.importeAtrasado, 0));
    totales.importeMorosidad = redondear(registros.reduce((t, m) => t + m.importeMorosidad, 0));
    totales.totalAPagar = redondear(registros.reduce((t, m) => t + m.totalAPagar, 0));
  }

  return {
    tipo, titulo: esquema.titulo, archivo: pendiente.archivo, formato: pendiente.formato,
    pideFechaCorte: esquema.pideFechaCorte, tasaMorosidad: TASA_MOROSIDAD,
    hojas: pendiente.hojas.map(h => h.nombre), indiceHoja: pendiente.indiceHoja,
    filaEncabezado: pendiente.filaEncabezado,
    columnasArchivo: Array.from({ length: totalColumnas }, (_, i) => ({
      indice: i, titulo: String(encabezados[i] ?? '').trim() || `Columna ${letraColumna(i)}`
    })),
    campos: esquema.campos.map(c => ({ clave: c.clave, titulo: c.titulo, tipo: c.tipo, requerido: !!c.requerido })),
    mapeo: pendiente.mapeo,
    filasLeidas, filasOmitidas, validos: registros.length,
    totalErrores: errores.length, errores: errores.slice(0, 200),
    vistaPrevia: vistaPrevia.slice(0, 10), totales,
    // Para la carga automática de morosos (sin pedir columnas)
    esReporte: !!pendiente.reporte,
    avisos: pendiente.reporte?.avisos || [],
    fechaCorteSugerida: pendiente.fechaCorteSugerida,
    // Se puede guardar sin preguntar si se reconocieron todos los campos obligatorios
    detectadoCompleto: registros.length > 0 &&
      (!!pendiente.reporte || esquema.campos.every(c => !c.requerido || pendiente.mapeo[c.clave] !== null))
  };
}

function guardarImportacion(tipo, registros, pendiente, fechaCorte, usuario) {
  const fechaCarga = new Date().toISOString();
  if (tipo === 'prestamos') {
    const carga = { fechaCarga, fechaCorte, usuario, archivo: pendiente.archivo, prestamos: registros };
    repo.guardarDatos('prestamos', carga, true);
    repo.bitacora(usuario, `Carga de cuenta corriente ${pendiente.archivo}: ${registros.length} préstamos, corte ${fechaCorte}`);
    return { guardados: registros.length };
  }
  if (tipo === 'morosos') {
    // Se recuerdan los campos que traía el archivo para exportar con ese mismo acomodo
    const camposPresentes = ESQUEMAS.morosos.campos
      .filter(c => registros.some(r => r[c.clave] !== null && r[c.clave] !== undefined))
      .map(c => c.clave);
    const carga = { fechaCarga, fechaCorte, usuario, archivo: pendiente.archivo, tasaMorosidad: TASA_MOROSIDAD, camposPresentes, morosos: registros };
    repo.guardarDatos('morosos', carga, true);
    repo.bitacora(usuario, `Carga de morosos ${pendiente.archivo}: ${registros.length} cuentas, corte ${fechaCorte}`);
    return { guardados: registros.length };
  }
  if (tipo === 'altas') {
    const conteo = socios.aplicarAltas(registros, usuario);
    repo.bitacora(usuario, `Carga de altas ${pendiente.archivo}: ${conteo.nuevos} nuevos, ${conteo.reingresos} reingresos, ${conteo.omitidos} ya activos`);
    return conteo;
  }
  const resultado = socios.aplicarBajas(registros, usuario);
  repo.bitacora(usuario, `Carga de bajas ${pendiente.archivo}: ${resultado.procesados} bajas, ${resultado.omitidos} omitidas`);
  return resultado;
}

// ---- Exportación a Excel (.xlsx) ----------------------------------------------------
//  El cuerpo puede traer { ids: [...] } para exportar sólo lo filtrado en pantalla.
const EXPORTACIONES = {
  // Mismo acomodo que el archivo actual "prestamos_actuales.xlsx"
  prestamos() {
    const carga = repo.cargarPrestamos();
    const campos = ESQUEMAS.prestamos.campos;
    return {
      archivo: `prestamos_actuales_${carga?.fechaCorte || 'sin_corte'}.xlsx`,
      nombreHoja: ESQUEMAS.prestamos.hojaExportacion,
      columnas: campos.map(c => ({ titulo: c.columna, tipo: c.tipo })),
      registros: (carga?.prestamos || []).map((p, i) => ({ id: String(i), valores: campos.map(c => p[c.clave]) }))
    };
  },
  morosos() {
    const carga = cargarMorosos();
    const presentes = carga?.camposPresentes || [];
    const campos = ESQUEMAS.morosos.campos.filter(c => presentes.includes(c.clave));
    return {
      archivo: `morosos_prestamos_${carga?.fechaCorte || 'sin_corte'}.xlsx`,
      nombreHoja: ESQUEMAS.morosos.hojaExportacion,
      columnas: [...campos.map(c => ({ titulo: c.columna, tipo: c.tipo })),
        { titulo: 'TASA_IMM_MENSUAL', tipo: 'porcentaje' }, { titulo: 'IMM', tipo: 'moneda' }, { titulo: 'TOTAL_A_PAGAR', tipo: 'moneda' }],
      registros: (carga?.morosos || []).map((m, i) => ({
        id: String(i), valores: [...campos.map(c => m[c.clave]), m.porcentajeMorosidad, m.importeMorosidad, m.totalAPagar]
      }))
    };
  },
  altas() {
    const lista = [...repo.obtenerSocios()].sort((a, b) => a.fechaIngreso.localeCompare(b.fechaIngreso) || a.numSocio.localeCompare(b.numSocio, 'es', { numeric: true }));
    return {
      archivo: 'altas_socios.xlsx', nombreHoja: 'Altas',
      columnas: [{ titulo: 'NUM_SOCIO', tipo: 'clave' }, { titulo: 'NOMBRE_COMPLETO', tipo: 'texto' }, { titulo: 'EMPRESA', tipo: 'texto' },
        { titulo: 'FECHA_INGRESO', tipo: 'fecha' }, { titulo: 'ESTATUS', tipo: 'texto' }, { titulo: 'FECHA_ULTIMO_REINGRESO', tipo: 'fecha' }],
      registros: lista.map(s => ({ id: s.numSocio, valores: [s.numSocio, s.nombre, s.empresa, s.fechaIngreso, s.estatus, s.fechaUltimoReingreso] }))
    };
  },
  bajas() {
    const lista = repo.obtenerSocios().filter(s => s.estatus === socios.ESTATUS_BAJA).sort((a, b) => b.baja.fecha.localeCompare(a.baja.fecha));
    return {
      archivo: 'bajas_socios.xlsx', nombreHoja: 'Bajas',
      columnas: [{ titulo: 'NUM_SOCIO', tipo: 'clave' }, { titulo: 'NOMBRE_COMPLETO', tipo: 'texto' }, { titulo: 'EMPRESA', tipo: 'texto' },
        { titulo: 'FECHA_INGRESO', tipo: 'fecha' }, { titulo: 'FECHA_BAJA', tipo: 'fecha' }, { titulo: 'MOTIVO', tipo: 'texto' },
        { titulo: 'PLAZO_REINGRESO', tipo: 'texto' }, { titulo: 'FECHA_ESTIMADA_REINGRESO', tipo: 'fecha' },
        { titulo: 'OBSERVACIONES', tipo: 'texto' }, { titulo: 'REGISTRO', tipo: 'texto' }],
      registros: lista.map(s => ({ id: s.numSocio, valores: [s.numSocio, s.nombre, s.empresa, s.fechaIngreso, s.baja.fecha, s.baja.motivo,
        s.baja.plazoReingreso, s.baja.fechaEstimadaReingreso, s.baja.observaciones, s.baja.usuario] }))
    };
  },
  movimientos() {
    const filas = [];
    for (const s of repo.obtenerSocios()) for (const m of s.movimientos) filas.push({ s, m });
    filas.sort((a, b) => b.m.fecha.localeCompare(a.m.fecha) || b.m.registrado.localeCompare(a.m.registrado));
    return {
      archivo: 'movimientos_socios.xlsx', nombreHoja: 'Movimientos',
      columnas: [{ titulo: 'FECHA', tipo: 'fecha' }, { titulo: 'MOVIMIENTO', tipo: 'texto' }, { titulo: 'NUM_SOCIO', tipo: 'clave' },
        { titulo: 'NOMBRE_COMPLETO', tipo: 'texto' }, { titulo: 'DETALLE', tipo: 'texto' }, { titulo: 'USUARIO', tipo: 'texto' }],
      registros: filas.map(({ s, m }, i) => ({ id: String(i), valores: [m.fecha, m.tipo, s.numSocio, s.nombre, m.detalle, m.usuario] }))
    };
  }
};

for (const [tipo, preparar] of Object.entries(EXPORTACIONES)) {
  ruta(`POST /api/exportar/${tipo}`, 'sesion', async ({ req, usuario }) => {
    const d = await leerJson(req);
    const datos = preparar();
    let registros = datos.registros;
    if (Array.isArray(d.ids)) {
      const elegidos = new Set(d.ids.map(String));
      registros = registros.filter(r => elegidos.has(r.id));
    }
    repo.bitacora(usuario.nombre, `Exportación a Excel (${tipo}): ${registros.length} filas`);
    return archivoExcel(datos.archivo, { nombreHoja: datos.nombreHoja, columnas: datos.columnas, filas: registros.map(r => r.valores) });
  });
}

/** Respuesta especial: el servidor la envía como archivo para descargar. */
// ---- Estado de cuenta de un socio moroso (Excel) -------------------------------------
//  Cuerpo: { id }  (id = posición de la cuenta en la carga de morosos, igual que en la tabla)
ruta('POST /api/morosos/estado-cuenta', 'sesion', async ({ req, usuario }) => {
  const d = await leerJson(req);
  const carga = cargarMorosos();
  const cuenta = carga?.morosos[Number(d.id)];
  if (!cuenta) throw new ErrorHttp(404, 'No se encontró la cuenta del socio.');
  repo.bitacora(usuario.nombre, `Estado de cuenta de morosidad: socio ${cuenta.numSocio}`);
  const nombre = `estado_cuenta_${cuenta.numSocio}_${carga.fechaCorte}.xlsx`.replace(/[^\w.-]/g, '_');
  return archivoExcel(nombre, estadoDeCuenta(cuenta, carga));
});

function estadoDeCuenta(cuenta, carga) {
  const prestamo = (repo.cargarPrestamos()?.prestamos || []).find(p => p.numSocio === cuenta.numSocio);
  const dato = (etiqueta, valor, tipo = 'texto') => [{ valor: etiqueta, estilo: 'etiqueta' }, { valor, tipo }];
  const encabezado = [
    [{ valor: 'CAI Futuro Activo A.C.', estilo: 'titulo' }],
    [{ valor: 'Estado de cuenta de morosidad', estilo: 'etiqueta' }],
    [],
    dato('No. de socio', cuenta.numSocio),
    dato('Socio', cuenta.socio),
    dato('Empresa', cuenta.empresa || '—'),
    dato('Fecha de corte', carga.fechaCorte, 'fecha')
  ];
  const fechaOtorgamiento = cuenta.fechaOtorgamiento || prestamo?.fechaOtorgamiento;
  const plan = cuenta.planPagos || prestamo?.planPagos;
  const montoOtorgado = cuenta.montoOtorgado ?? prestamo?.montoOtorgado;
  const saldoPendiente = cuenta.saldoPendiente ?? prestamo?.saldoPendiente;
  if (fechaOtorgamiento) encabezado.push(dato('Fecha de otorgamiento', fechaOtorgamiento, 'fecha'));
  if (plan) encabezado.push(dato('Plan de pagos', plan));
  if (montoOtorgado !== undefined && montoOtorgado !== null) encabezado.push(dato('Monto otorgado', montoOtorgado, 'moneda'));
  if (saldoPendiente !== undefined && saldoPendiente !== null) encabezado.push(dato('Saldo pendiente', saldoPendiente, 'moneda'));
  encabezado.push(
    dato('Pagos atrasados', cuenta.pagosVencidos?.length || cuenta.pagosAtrasados || 1, 'entero'),
    dato('Interés moratorio', `${textoTasa()} mensual por pago, desde ${DIAS_MINIMOS_MORATORIO} días de atraso (días / ${DIAS_POR_MES})`),
    dato('Saldo vencido', cuenta.importeAtrasado, 'moneda'),
    dato(`IMM ${textoTasa()}`, cuenta.importeMorosidad, 'moneda'),
    [{ valor: 'TOTAL A PAGAR', estilo: 'etiqueta' }, { valor: cuenta.totalAPagar, tipo: 'moneda', estilo: 'negrita' }]);

  // Una fila por cada pago atrasado (si el archivo sólo traía el total, una sola fila)
  const pagos = cuenta.pagosVencidos?.length ? cuenta.pagosVencidos : [{
    fecha: cuenta.fechaPrimerAtraso || null, descripcion: 'Importe atrasado', folio: null, diasAtraso: cuenta.diasAtraso,
    importe: cuenta.importeAtrasado, morosidad: cuenta.importeMorosidad, totalAPagar: cuenta.totalAPagar
  }];
  // Mismo acomodo que el estado de cuenta del sistema: Descripción, Fecha vencida, Folio, Importe, IMM, Importe IMM
  const conFolio = pagos.some(p => p.folio);
  const columnas = [
    { titulo: 'DESCRIPCION', tipo: 'texto', ancho: 26 }, { titulo: 'FECHA VENCIDA', tipo: 'fecha', ancho: 16 },
    ...(conFolio ? [{ titulo: 'FOLIO', tipo: 'texto', ancho: 14 }] : []),
    { titulo: 'DIAS DE ATRASO', tipo: 'entero', ancho: 15 },
    { titulo: 'IMPORTE', tipo: 'moneda', ancho: 15 }, { titulo: `IMM ${textoTasa()}`, tipo: 'moneda', ancho: 15 },
    { titulo: 'IMPORTE IMM', tipo: 'moneda', ancho: 16 }
  ];
  const fila = (descripcion, fecha, folio, dias, importe, imm, total) =>
    [descripcion, fecha, ...(conFolio ? [folio] : []), dias, importe, imm, total];
  return {
    nombreHoja: `Socio ${cuenta.numSocio}`,
    encabezado,
    columnas,
    filas: pagos.map(p => fila(p.descripcion.toUpperCase(), p.fecha, p.folio, p.diasAtraso, p.importe, p.morosidad, p.totalAPagar)),
    totales: fila('SALDO VENCIDO / TOTAL', '', '', '', cuenta.importeAtrasado, cuenta.importeMorosidad, cuenta.totalAPagar)
  };
}

/** "3.0%" */
function textoTasa() {
  return `${(TASA_MOROSIDAD * 100).toFixed(1)}%`;
}

function archivoExcel(nombre, libro) {
  return { __archivo: crearLibroExcel(libro), __nombre: nombre };
}

function letraColumna(indice) {
  let letras = '';
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) letras = String.fromCharCode(65 + ((n - 1) % 26)) + letras;
  return letras;
}

ruta('POST /api/bitacora/exportacion', 'sesion', async ({ req, usuario }) => {
  const d = await leerJson(req);
  repo.bitacora(usuario.nombre, 'Exportación CSV: ' + String(d.detalle || '').slice(0, 120));
  return { ok: true };
});

// ---- Usuarios (sólo administrador) ----
ruta('GET /api/usuarios', 'admin', () => ({
  usuarios: repo.obtenerUsuarios().map(seg.publico).sort((a, b) => a.nombre.localeCompare(b.nombre))
}));

ruta('POST /api/usuarios', 'admin', async ({ req, usuario }) => {
  const d = await leerJson(req);
  const lista = repo.obtenerUsuarios();
  const rol = d.rol === seg.ROLES.ADMIN ? seg.ROLES.ADMIN : seg.ROLES.CONSULTA;
  const u = nuevoUsuario(d, rol, d.temporal !== false, lista);
  lista.push(u);
  repo.guardarUsuarios(lista);
  repo.bitacora(usuario.nombre, `Alta de usuario ${u.nombre} (${u.rol})`);
  return { usuario: seg.publico(u) };
});

ruta('POST /api/usuarios/restablecer', 'admin', async ({ req, usuario }) => {
  const d = await leerJson(req);
  const lista = repo.obtenerUsuarios();
  const u = seg.buscar(lista, d.nombre);
  if (!u) throw new ErrorHttp(404, 'Usuario no encontrado.');
  const err = seg.validarPolitica(d.clave);
  if (err) throw new ErrorHttp(400, err);
  seg.establecerClave(u, d.clave);
  u.debeCambiarClave = true;
  u.intentosFallidos = 0;
  u.bloqueadoHasta = null;
  repo.guardarUsuarios(lista);
  seg.cerrarSesionesDe(u.nombre);
  repo.bitacora(usuario.nombre, 'Contraseña restablecida para ' + u.nombre);
  return { ok: true };
});

ruta('POST /api/usuarios/activo', 'admin', async ({ req, usuario }) => {
  const d = await leerJson(req);
  const lista = repo.obtenerUsuarios();
  const u = seg.buscar(lista, d.nombre);
  if (!u) throw new ErrorHttp(404, 'Usuario no encontrado.');
  const activar = !!d.activo;
  if (!activar) {
    if (u.nombre.toLowerCase() === usuario.nombre.toLowerCase()) throw new ErrorHttp(400, 'No puede desactivar su propio usuario.');
    if (u.rol === seg.ROLES.ADMIN && lista.filter(x => x.activo && x.rol === seg.ROLES.ADMIN).length <= 1) {
      throw new ErrorHttp(400, 'Debe existir al menos un administrador activo.');
    }
  }
  u.activo = activar;
  repo.guardarUsuarios(lista);
  if (!activar) seg.cerrarSesionesDe(u.nombre);
  repo.bitacora(usuario.nombre, (activar ? 'Usuario activado: ' : 'Usuario desactivado: ') + u.nombre);
  return { ok: true };
});

function nuevoUsuario(d, rol, temporal, lista) {
  const nombre = String(d.usuario ?? '').trim();
  let err = seg.validarNombreUsuario(nombre);
  if (!err && !String(d.nombreCompleto ?? '').trim()) err = 'Escriba el nombre completo.';
  if (!err) err = seg.validarPolitica(d.clave);
  if (!err && seg.buscar(lista, nombre)) err = 'Ese usuario ya existe.';
  if (err) throw new ErrorHttp(400, err);
  const u = {
    nombre, nombreCompleto: String(d.nombreCompleto).trim().slice(0, 100), rol, activo: true,
    debeCambiarClave: temporal, intentosFallidos: 0, bloqueadoHasta: null, ultimoAcceso: null
  };
  seg.establecerClave(u, d.clave);
  return u;
}

/**
 * Redondea a centavos. toPrecision corrige errores de punto flotante:
 * 1751.50 × 0.03 da 52.544999… en la computadora, y debe quedar 52.55.
 */
function redondear(n) { return Math.round(Number((n * 100).toPrecision(12))) / 100; }

// ---- Servidor --------------------------------------------------------------------------
const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (!url.pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return enviarJson(res, 405, { error: 'Método no permitido' });
    return servirEstatico(req, res, url.pathname);
  }

  try {
    const r = rutas.get(`${req.method} ${url.pathname}`);
    if (!r) throw new ErrorHttp(404, 'Ruta no encontrada.');

    // Protección CSRF: las peticiones que modifican datos deben traer este encabezado,
    // que un sitio ajeno no puede enviar sin permiso del servidor.
    if (req.method !== 'GET' && req.headers['x-cai'] !== '1') throw new ErrorHttp(403, 'Solicitud no permitida.');

    const ctx = { req, res };
    if (r.auth !== 'publica') {
      const token = leerCookies(req)[COOKIE];
      const s = seg.obtenerSesion(token);
      if (!s) throw new ErrorHttp(401, 'Su sesión terminó. Inicie sesión de nuevo.');
      if (r.auth === 'admin' && s.usuario.rol !== seg.ROLES.ADMIN) throw new ErrorHttp(403, 'Sólo un administrador puede hacer esto.');
      // Con contraseña temporal sólo se permite cambiarla o cerrar sesión
      if (s.usuario.debeCambiarClave && !['/api/cambiar-clave', '/api/sesion', '/api/logout'].includes(url.pathname)) {
        throw new ErrorHttp(403, 'Debe cambiar su contraseña temporal antes de continuar.');
      }
      Object.assign(ctx, { token, sesion: s.sesion, usuario: s.usuario });
    }
    const datos = await r.fn(ctx);
    if (datos && datos.__archivo) {
      res.writeHead(200, {
        ...CABECERAS_SEGURIDAD,
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${datos.__nombre.replace(/[^\w.-]/g, '_')}"`,
        'Cache-Control': 'no-store'
      });
      return res.end(datos.__archivo);
    }
    enviarJson(res, 200, datos);
  } catch (e) {
    const estado = e instanceof ErrorHttp ? e.estado : e instanceof socios.ErrorValidacion ? 400 : 500;
    if (estado === 500) {
      console.error(e);
      repo.bitacora('-', 'ERROR: ' + (e.stack || e).toString().replace(/\s+/g, ' '));
    }
    if (!res.headersSent) enviarJson(res, estado, { error: estado === 500 ? 'Error interno del servidor.' : e.message });
  }
});

repo.asegurarCarpetas();
servidor.listen(PORT, HOST, () => {
  console.log('CAI Futuro Activo - Cuenta Corriente');
  console.log(`Servidor listo en http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log('Datos en: ' + repo.CARPETA_DATOS);
});
