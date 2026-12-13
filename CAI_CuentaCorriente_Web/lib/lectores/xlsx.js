// ============================================================================
//  xlsx.js : lee libros de Excel 2007+ (.xlsx, .xlsm, .xltx)
//  Un .xlsx es un ZIP con archivos XML dentro; aquí se leen TODAS las hojas.
// ============================================================================
import { leerAtributos, decodificarEntidades, serialAFecha, esFormatoFecha,
         FORMATOS_FECHA_INTEGRADOS, numeroATexto } from './utilidades.js';

/**
 * @param {Map<string, () => Buffer>} archivosZip  entradas del ZIP (ver zip.js)
 * @returns {{nombre: string, filas: string[][]}[]}
 */
export function leerHojasXlsx(archivosZip) {
  const leerTexto = nombre => {
    const clave = [...archivosZip.keys()].find(k => k.toLowerCase() === nombre.toLowerCase());
    return clave ? archivosZip.get(clave)().toString('utf8') : null;
  };

  const libroXml = leerTexto('xl/workbook.xml');
  if (!libroXml) throw new Error('El archivo no contiene un libro de Excel.');
  const usaFechas1904 = /date1904\s*=\s*"(1|true)"/i.test(libroXml);
  const textosCompartidos = leerTextosCompartidos(leerTexto('xl/sharedStrings.xml'));
  const estilosDeFecha = leerEstilosDeFecha(leerTexto('xl/styles.xml'));
  const rutasPorId = leerRelaciones(leerTexto('xl/_rels/workbook.xml.rels'));

  const hojas = [];
  for (const m of libroXml.matchAll(/<(?:\w+:)?sheet\b([^>]*)\/?>/g)) {
    const atributos = leerAtributos(m[1]);
    const idRelacion = atributos['r:id'] || Object.entries(atributos).find(([k]) => k.endsWith(':id'))?.[1];
    const ruta = rutasPorId.get(idRelacion);
    const hojaXml = ruta ? leerTexto(ruta) : null;
    if (!hojaXml) continue; // hojas de gráfico u otras que no son tablas
    hojas.push({
      nombre: decodificarEntidades(atributos.name || 'Hoja' + (hojas.length + 1)),
      filas: leerFilasDeHoja(hojaXml, textosCompartidos, estilosDeFecha, usaFechas1904)
    });
  }
  return hojas;
}

function leerFilasDeHoja(hojaXml, textosCompartidos, estilosDeFecha, usaFechas1904) {
  const filas = [];
  const datosHoja = (hojaXml.match(/<(?:\w+:)?sheetData[^>]*>([\s\S]*?)<\/(?:\w+:)?sheetData>/) || [])[1] || '';
  let siguienteFila = 0;

  for (const mFila of datosHoja.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const atributosFila = leerAtributos(mFila[1]);
    const numeroFila = atributosFila.r ? parseInt(atributosFila.r, 10) - 1 : siguienteFila;
    siguienteFila = numeroFila + 1;

    const fila = [];
    let siguienteColumna = 0;
    for (const mCelda of (mFila[2] || '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const atributos = leerAtributos(mCelda[1]);
      const columna = atributos.r ? indiceDeColumna(atributos.r) : siguienteColumna;
      siguienteColumna = columna + 1;
      fila[columna] = valorDeCelda(atributos, mCelda[2] || '', textosCompartidos, estilosDeFecha, usaFechas1904);
    }
    filas[numeroFila] = fila; // se respetan las filas vacías intermedias
  }
  return Array.from(filas, f => f || []);
}

function valorDeCelda(atributos, contenido, textosCompartidos, estilosDeFecha, usaFechas1904) {
  const valor = decodificarEntidades((contenido.match(/<(?:\w+:)?v[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/) || [])[1] || '');
  switch (atributos.t) {
    case 's': return textosCompartidos[parseInt(valor, 10)] ?? '';
    case 'inlineStr': return juntarTextos(contenido);
    case 'str': case 'e': return valor;
    case 'b': return valor === '1' ? 'VERDADERO' : 'FALSO';
    case 'd': return valor.slice(0, 10); // fecha ISO guardada como texto
    default: {
      if (valor === '' || isNaN(Number(valor))) return valor;
      const estilo = parseInt(atributos.s, 10);
      if (estilosDeFecha.has(estilo)) return serialAFecha(Number(valor), usaFechas1904);
      return numeroATexto(Number(valor));
    }
  }
}

function leerTextosCompartidos(xml) {
  if (!xml) return [];
  return [...xml.matchAll(/<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>/g)]
    .map(m => juntarTextos(m[1].replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, ''))); // sin texto fonético
}

/** Índices de estilo de celda (cellXfs) cuyo formato numérico es una fecha. */
function leerEstilosDeFecha(xml) {
  const estilosFecha = new Set();
  if (!xml) return estilosFecha;
  const formatosFecha = new Set(FORMATOS_FECHA_INTEGRADOS);
  for (const m of xml.matchAll(/<(?:\w+:)?numFmt\b([^>]*)\/?>/g)) {
    const atributos = leerAtributos(m[1]);
    if (esFormatoFecha(decodificarEntidades(atributos.formatCode || ''))) formatosFecha.add(parseInt(atributos.numFmtId, 10));
  }
  const estilosCelda = (xml.match(/<(?:\w+:)?cellXfs\b[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/) || [])[1] || '';
  let indice = 0;
  for (const m of estilosCelda.matchAll(/<(?:\w+:)?xf\b([^>]*?)(?:\/>|>)/g)) {
    if (formatosFecha.has(parseInt(leerAtributos(m[1]).numFmtId, 10))) estilosFecha.add(indice);
    indice++;
  }
  return estilosFecha;
}

function leerRelaciones(xml) {
  const rutas = new Map();
  if (!xml) return rutas;
  for (const m of xml.matchAll(/<(?:\w+:)?Relationship\b([^>]*)\/?>/g)) {
    const r = leerAtributos(m[1]);
    const destino = (r.Target || '').replace(/\\/g, '/');
    rutas.set(r.Id, destino.startsWith('/') ? destino.slice(1) : 'xl/' + destino.replace(/^\.\//, ''));
  }
  return rutas;
}

function juntarTextos(xml) {
  return [...xml.matchAll(/<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(m => decodificarEntidades(m[1])).join('');
}

/** "C12" -> 2 (columna en base 0). */
function indiceDeColumna(referencia) {
  let numero = 0;
  for (const letra of referencia.toUpperCase()) {
    if (letra < 'A' || letra > 'Z') break;
    numero = numero * 26 + (letra.charCodeAt(0) - 64);
  }
  return numero - 1;
}
