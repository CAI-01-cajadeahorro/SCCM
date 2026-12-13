// ============================================================================
//  ods.js : lee hojas de cálculo OpenDocument (.ods: LibreOffice / Excel)
// ============================================================================
import { leerAtributos, decodificarEntidades, numeroATexto } from './utilidades.js';

const MAXIMO_REPETICIONES = 1000; // evita expandir miles de filas/columnas vacías

/** @returns {{nombre: string, filas: string[][]}[]} */
export function leerHojasOds(archivosZip) {
  const contenido = archivosZip.get('content.xml');
  if (!contenido) throw new Error('El archivo .ods no tiene contenido.');
  const xml = contenido().toString('utf8');

  const hojas = [];
  for (const mTabla of xml.matchAll(/<table:table\b([^>]*)>([\s\S]*?)<\/table:table>/g)) {
    const filas = [];
    for (const mFila of mTabla[2].matchAll(/<table:table-row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:table-row>)/g)) {
      const fila = [];
      let columna = 0;
      for (const mCelda of (mFila[2] || '').matchAll(
        /<table:(?:covered-)?table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g)) {
        const atributos = leerAtributos(mCelda[1]);
        const repetir = parseInt(atributos['table:number-columns-repeated'] || '1', 10);
        const valor = valorDeCelda(atributos, mCelda[2] || '');
        if (valor !== '') {
          for (let k = 0; k < Math.min(repetir, MAXIMO_REPETICIONES); k++) fila[columna + k] = valor;
        }
        columna += repetir;
      }
      const repetirFila = parseInt(leerAtributos(mFila[1])['table:number-rows-repeated'] || '1', 10);
      const filaVacia = fila.every(v => v === undefined || v === '');
      if (filaVacia) {
        if (repetirFila < MAXIMO_REPETICIONES) for (let k = 0; k < repetirFila; k++) filas.push([]);
      } else {
        for (let k = 0; k < Math.min(repetirFila, MAXIMO_REPETICIONES); k++) filas.push([...fila]);
      }
    }
    hojas.push({ nombre: decodificarEntidades(leerAtributos(mTabla[1])['table:name'] || 'Hoja'), filas });
  }
  return hojas;
}

function valorDeCelda(atributos, contenido) {
  switch (atributos['office:value-type']) {
    case 'date': return (atributos['office:date-value'] || '').slice(0, 10);
    case 'float': case 'currency': case 'percentage':
      return numeroATexto(Number(atributos['office:value']));
    case 'boolean': return atributos['office:boolean-value'] === 'true' ? 'VERDADERO' : 'FALSO';
    default: {
      // Texto: párrafos <text:p>, con espacios <text:s/> y saltos
      const parrafos = [...contenido.matchAll(/<text:p\b[^>]*>([\s\S]*?)<\/text:p>/g)].map(m =>
        decodificarEntidades(m[1].replace(/<text:s\b[^>]*\/>/g, ' ').replace(/<text:tab\/>/g, '\t').replace(/<[^>]+>/g, '')));
      return parrafos.join('\n');
    }
  }
}
