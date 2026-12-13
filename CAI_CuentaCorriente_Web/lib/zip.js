// ============================================================================
//  zip.js : lector mínimo de archivos ZIP (un .xlsx es un ZIP con XML dentro)
//  Usa sólo zlib de Node; no requiere librerías externas.
// ============================================================================
import zlib from 'node:zlib';

const FIRMA_FIN = 0x06054b50;       // End of central directory
const FIRMA_CENTRAL = 0x02014b50;   // Central directory file header
const FIRMA_LOCAL = 0x04034b50;     // Local file header
const MAX_DESCOMPRIMIDO = 100 * 1024 * 1024; // protección contra "zip bombs"

/**
 * Lee las entradas de un ZIP.
 * @param {Buffer} buf
 * @returns {Map<string, () => Buffer>} nombre -> función que devuelve el contenido
 */
export function leerZip(buf) {
  // Buscar el registro de fin de directorio (está al final, con comentario opcional)
  let fin = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === FIRMA_FIN) { fin = i; break; }
  }
  if (fin < 0) throw new Error('El archivo no es un Excel .xlsx válido (no es un ZIP).');

  const total = buf.readUInt16LE(fin + 10);
  let pos = buf.readUInt32LE(fin + 16);
  const entradas = new Map();

  for (let n = 0; n < total; n++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== FIRMA_CENTRAL) {
      throw new Error('El archivo .xlsx está dañado (directorio central inválido).');
    }
    const metodo = buf.readUInt16LE(pos + 10);
    const tamComprimido = buf.readUInt32LE(pos + 20);
    const tamReal = buf.readUInt32LE(pos + 24);
    const largoNombre = buf.readUInt16LE(pos + 28);
    const largoExtra = buf.readUInt16LE(pos + 30);
    const largoComentario = buf.readUInt16LE(pos + 32);
    const offsetLocal = buf.readUInt32LE(pos + 42);
    const nombre = buf.toString('utf8', pos + 46, pos + 46 + largoNombre).replace(/\\/g, '/');
    pos += 46 + largoNombre + largoExtra + largoComentario;

    entradas.set(nombre, () => {
      if (buf.readUInt32LE(offsetLocal) !== FIRMA_LOCAL) throw new Error('Entrada ZIP dañada: ' + nombre);
      const inicio = offsetLocal + 30 + buf.readUInt16LE(offsetLocal + 26) + buf.readUInt16LE(offsetLocal + 28);
      const datos = buf.subarray(inicio, inicio + tamComprimido);
      if (tamReal > MAX_DESCOMPRIMIDO) throw new Error('El archivo es demasiado grande.');
      if (metodo === 0) return datos;
      if (metodo === 8) return zlib.inflateRawSync(datos, { maxOutputLength: MAX_DESCOMPRIMIDO });
      throw new Error('Método de compresión no soportado en ' + nombre);
    });
  }
  return entradas;
}
