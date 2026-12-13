// ============================================================================
//  repositorio.js : guarda y lee la información en la carpeta "datos"
//
//  datos/
//    usuarios.json     usuarios del sistema (contraseñas cifradas)
//    socios.json       padrón de socios: altas, bajas y reingresos
//    prestamos.json    última carga de cuenta corriente de préstamos
//    morosos.json      última carga de cuentas morosas
//    historial/        copia de cada carga anterior
//    bitacora.txt      quién hizo qué y cuándo
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const carpetaProyecto = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CARPETA_DATOS = process.env.CAI_DATOS || path.join(carpetaProyecto, 'datos');
const CARPETA_HISTORIAL = path.join(CARPETA_DATOS, 'historial');
const ARCHIVO_BITACORA = path.join(CARPETA_DATOS, 'bitacora.txt');

export function asegurarCarpetas() {
  fs.mkdirSync(CARPETA_HISTORIAL, { recursive: true });
}

function rutaDe(nombre) {
  return path.join(CARPETA_DATOS, nombre + '.json');
}

/** Lee datos/<nombre>.json; si no existe devuelve el valor por defecto. */
export function leerDatos(nombre, valorPorDefecto) {
  const ruta = rutaDe(nombre);
  if (!fs.existsSync(ruta)) return valorPorDefecto;
  return JSON.parse(fs.readFileSync(ruta, 'utf8'));
}

/**
 * Guarda datos/<nombre>.json. Escribe primero a un temporal para no dañar
 * el archivo si algo falla a la mitad. Con guardarCopia deja una copia fechada.
 */
export function guardarDatos(nombre, datos, guardarCopia = false) {
  asegurarCarpetas();
  const ruta = rutaDe(nombre);
  const temporal = ruta + '.tmp';
  fs.writeFileSync(temporal, JSON.stringify(datos, null, 2), 'utf8');
  fs.renameSync(temporal, ruta);
  if (guardarCopia) {
    const sello = new Date().toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15);
    fs.copyFileSync(ruta, path.join(CARPETA_HISTORIAL, `${nombre}_${sello}.json`));
  }
}

// ---- Accesos directos ------------------------------------------------------------
export const cargarPrestamos = () => leerDatos('prestamos', null);
export const cargarMorosos = () => leerDatos('morosos', null);
export const obtenerSocios = () => leerDatos('socios', []);
export const guardarSocios = socios => guardarDatos('socios', socios, true);
export const obtenerUsuarios = () => leerDatos('usuarios', []);
export const guardarUsuarios = usuarios => guardarDatos('usuarios', usuarios);

// ---- Bitácora ---------------------------------------------------------------------------
export function bitacora(usuario, evento) {
  try {
    asegurarCarpetas();
    const fechaHora = new Date().toLocaleString('sv-SE'); // AAAA-MM-DD HH:mm:ss en hora local
    fs.appendFileSync(ARCHIVO_BITACORA, `${fechaHora} | ${usuario || '-'} | ${evento}\n`, 'utf8');
  } catch {
    // La bitácora nunca debe detener el sistema.
  }
}
