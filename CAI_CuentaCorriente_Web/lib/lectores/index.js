// ============================================================================
//  lectores/index.js : abre "cualquier Excel" sin importar su extensión.
//  El formato se reconoce por el contenido del archivo, no por el nombre:
//    - ZIP con xl/workbook.xml ........ Excel 2007+ (.xlsx, .xlsm, .xltx)
//    - ZIP con content.xml ............ OpenDocument (.ods)
//    - Archivo compuesto (D0 CF 11 E0)  Excel 97-2003 (.xls)
//    - Texto .......................... CSV / TXT / TSV o HTML con tabla
// ============================================================================
import { leerZip } from '../zip.js';
import { leerHojasXlsx } from './xlsx.js';
import { leerHojasXls } from './xls.js';
import { leerHojasOds } from './ods.js';
import { leerHojasTexto } from './texto.js';

/**
 * @param {Buffer} contenido  bytes del archivo
 * @returns {{formato: string, hojas: {nombre: string, filas: string[][]}[]}}
 */
export function leerArchivoDeTabla(contenido) {
  if (!contenido || contenido.length < 4) throw new Error('El archivo está vacío.');

  const esZip = contenido.readUInt32LE(0) === 0x04034b50;
  const esArchivoCompuesto = contenido.length > 512 && contenido.readUInt32LE(0) === 0xE011CFD0;

  if (esZip) {
    const archivos = leerZip(contenido);
    if (archivos.has('xl/workbook.xml') || [...archivos.keys()].some(k => k.toLowerCase() === 'xl/workbook.xml')) {
      return { formato: 'Excel (.xlsx)', hojas: leerHojasXlsx(archivos) };
    }
    if (archivos.has('xl/workbook.bin')) {
      throw new Error('Los libros binarios de Excel (.xlsb) no son compatibles. Ábralo en Excel y guárdelo como .xlsx.');
    }
    if (archivos.has('content.xml')) return { formato: 'OpenDocument (.ods)', hojas: leerHojasOds(archivos) };
    throw new Error('El archivo comprimido no contiene una hoja de cálculo.');
  }

  if (esArchivoCompuesto) return { formato: 'Excel 97-2003 (.xls)', hojas: leerHojasXls(contenido) };

  // Si no es binario conocido, se intenta como texto (CSV, TXT o HTML)
  const muestra = contenido.subarray(0, 4000);
  const bytesBinarios = [...muestra].filter(b => b === 0).length;
  const pareceUtf16 = (muestra[0] === 0xFF && muestra[1] === 0xFE) || (muestra[0] === 0xFE && muestra[1] === 0xFF);
  if (bytesBinarios > muestra.length / 10 && !pareceUtf16) {
    throw new Error('No se reconoce el formato del archivo. Use Excel (.xlsx o .xls), .ods o .csv.');
  }
  return { formato: 'Texto / CSV', hojas: leerHojasTexto(contenido) };
}
