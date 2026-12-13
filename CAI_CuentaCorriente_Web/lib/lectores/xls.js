// ============================================================================
//  xls.js : lee libros de Excel 97-2003 (.xls, formato binario BIFF8)
//
//  Un .xls es un "archivo compuesto" (como un mini disco con su propia tabla
//  de asignación). Dentro hay un flujo llamado "Workbook" con registros BIFF:
//  [tipo de registro 2 bytes][largo 2 bytes][datos].
// ============================================================================
import { serialAFecha, esFormatoFecha, FORMATOS_FECHA_INTEGRADOS, numeroATexto } from './utilidades.js';

const FIN_DE_CADENA = 0xFFFFFFFA; // valores >= a este marcan fin de cadena o sector libre

// Tipos de registro BIFF8 que se usan
const REG = {
  BOF: 0x0809, EOF: 0x000A, HOJA: 0x0085, SST: 0x00FC, CONTINUE: 0x003C, FORMATO: 0x041E,
  XF: 0x00E0, FECHA1904: 0x0022, LABELSST: 0x00FD, LABEL: 0x0204, RSTRING: 0x00D6,
  NUMBER: 0x0203, RK: 0x027E, MULRK: 0x00BD, FORMULA: 0x0006, STRING: 0x0207, BOOLERR: 0x0205
};

/** @returns {{nombre: string, filas: string[][]}[]} */
export function leerHojasXls(contenido) {
  const flujoLibro = leerFlujoDelArchivoCompuesto(contenido);
  return leerLibroBiff8(flujoLibro);
}

// ---- 1) Archivo compuesto (Compound File Binary) -------------------------------------
function leerFlujoDelArchivoCompuesto(buf) {
  const tamanoSector = 1 << buf.readUInt16LE(30);
  const tamanoMiniSector = 1 << buf.readUInt16LE(32);
  const totalSectoresFat = buf.readUInt32LE(44);
  const sectorInicioDirectorio = buf.readUInt32LE(48);
  const limiteMiniFlujo = buf.readUInt32LE(56);
  const sectorInicioMiniFat = buf.readUInt32LE(60);
  let sectorDifat = buf.readUInt32LE(68);
  const totalSectoresDifat = buf.readUInt32LE(72);
  const posicionDeSector = numero => (numero + 1) * tamanoSector;

  // Lista de sectores que forman la FAT (los primeros 109 vienen en el encabezado)
  const sectoresFat = [];
  for (let i = 0; i < 109; i++) {
    const s = buf.readUInt32LE(76 + i * 4);
    if (s < FIN_DE_CADENA) sectoresFat.push(s);
  }
  for (let d = 0; d < totalSectoresDifat && sectorDifat < FIN_DE_CADENA; d++) {
    const base = posicionDeSector(sectorDifat);
    const porSector = tamanoSector / 4;
    for (let i = 0; i < porSector - 1; i++) {
      const s = buf.readUInt32LE(base + i * 4);
      if (s < FIN_DE_CADENA) sectoresFat.push(s);
    }
    sectorDifat = buf.readUInt32LE(base + (porSector - 1) * 4);
  }

  // FAT: para cada sector, cuál es el siguiente de la cadena
  const fat = [];
  for (const s of sectoresFat.slice(0, totalSectoresFat)) {
    const base = posicionDeSector(s);
    for (let i = 0; i < tamanoSector / 4 && base + i * 4 + 4 <= buf.length; i++) fat.push(buf.readUInt32LE(base + i * 4));
  }

  const seguirCadena = (inicio, tabla) => {
    const sectores = [];
    const visitados = new Set();
    for (let s = inicio; s < FIN_DE_CADENA; s = tabla[s]) {
      if (visitados.has(s) || s >= tabla.length) throw new Error('El archivo .xls está dañado.');
      visitados.add(s);
      sectores.push(s);
    }
    return sectores;
  };
  const leerCadena = inicio => Buffer.concat(seguirCadena(inicio, fat)
    .map(s => buf.subarray(posicionDeSector(s), posicionDeSector(s) + tamanoSector)));

  // Directorio: entradas de 128 bytes con nombre, tipo, sector inicial y tamaño
  const directorio = leerCadena(sectorInicioDirectorio);
  const entradas = [];
  for (let p = 0; p + 128 <= directorio.length; p += 128) {
    const largoNombre = directorio.readUInt16LE(p + 64);
    entradas.push({
      nombre: directorio.toString('utf16le', p, p + Math.max(0, largoNombre - 2)),
      tipo: directorio[p + 66],
      sectorInicio: directorio.readUInt32LE(p + 116),
      tamano: directorio.readUInt32LE(p + 120)
    });
  }

  if (entradas.some(e => e.nombre === 'EncryptedPackage')) {
    throw new Error('El archivo está protegido con contraseña. Quite la contraseña en Excel y vuelva a intentarlo.');
  }
  const libro = entradas.find(e => e.tipo === 2 && (e.nombre === 'Workbook' || e.nombre === 'Book'));
  if (!libro) throw new Error('El archivo no contiene un libro de Excel.');

  let datos;
  if (libro.tamano < limiteMiniFlujo) {
    // Flujos pequeños se guardan en el "mini flujo" de la entrada raíz
    const raiz = entradas.find(e => e.tipo === 5);
    const miniFatBytes = leerCadena(sectorInicioMiniFat);
    const miniFat = [];
    for (let i = 0; i + 4 <= miniFatBytes.length; i += 4) miniFat.push(miniFatBytes.readUInt32LE(i));
    const miniFlujo = leerCadena(raiz.sectorInicio);
    datos = Buffer.concat(seguirCadena(libro.sectorInicio, miniFat)
      .map(s => miniFlujo.subarray(s * tamanoMiniSector, (s + 1) * tamanoMiniSector)));
  } else {
    datos = leerCadena(libro.sectorInicio);
  }
  return datos.subarray(0, libro.tamano);
}

// ---- 2) Registros BIFF8 ------------------------------------------------------------------
function leerLibroBiff8(datos) {
  const registros = [];
  for (let p = 0; p + 4 <= datos.length;) {
    const tipo = datos.readUInt16LE(p);
    const largo = datos.readUInt16LE(p + 2);
    registros.push({ tipo, posicion: p, datos: datos.subarray(p + 4, p + 4 + largo) });
    p += 4 + largo;
  }
  if (!registros.length || registros[0].tipo !== REG.BOF) throw new Error('El archivo .xls no tiene un formato válido.');
  if (registros[0].datos.readUInt16LE(0) !== 0x0600) {
    throw new Error('Este .xls es de una versión muy antigua de Excel (95 o anterior). Ábralo en Excel y guárdelo como .xlsx.');
  }

  // Sección global del libro: hojas, textos compartidos, formatos y estilos
  const hojas = [];
  const formatos = new Map();
  const formatoPorEstilo = [];
  let textosCompartidos = [];
  let usaFechas1904 = false;

  for (let i = 1; i < registros.length && registros[i].tipo !== REG.EOF; i++) {
    const { tipo, datos: d } = registros[i];
    if (tipo === REG.HOJA) {
      const largoNombre = d[6];
      hojas.push({ posicionBof: d.readUInt32LE(0), tipoHoja: d[5], nombre: leerTextoSimple(d, 7, largoNombre) });
    } else if (tipo === REG.FORMATO) {
      formatos.set(d.readUInt16LE(0), leerTextoSimple(d, 4, d.readUInt16LE(2)));
    } else if (tipo === REG.XF) {
      formatoPorEstilo.push(d.readUInt16LE(2));
    } else if (tipo === REG.FECHA1904) {
      usaFechas1904 = d.readUInt16LE(0) === 1;
    } else if (tipo === REG.SST) {
      // El SST puede continuar en registros CONTINUE consecutivos
      const segmentos = [d];
      for (let j = i + 1; j < registros.length && registros[j].tipo === REG.CONTINUE; j++) segmentos.push(registros[j].datos);
      textosCompartidos = leerTablaDeTextos(segmentos);
    }
  }

  const esEstiloFecha = indiceEstilo => {
    const numeroFormato = formatoPorEstilo[indiceEstilo];
    return FORMATOS_FECHA_INTEGRADOS.has(numeroFormato) || esFormatoFecha(formatos.get(numeroFormato));
  };
  const valorNumerico = (numero, indiceEstilo) =>
    esEstiloFecha(indiceEstilo) ? serialAFecha(numero, usaFechas1904) : numeroATexto(numero);

  // Celdas de cada hoja de cálculo
  const resultado = [];
  for (const hoja of hojas.filter(h => h.tipoHoja === 0)) {
    let i = registros.findIndex(r => r.posicion === hoja.posicionBof);
    if (i < 0) continue;
    const filas = [];
    const poner = (fila, columna, valor) => { (filas[fila] ||= [])[columna] = valor; };
    let formulaPendiente = null; // fórmula cuyo resultado de texto viene en el siguiente registro STRING

    for (i++; i < registros.length && registros[i].tipo !== REG.EOF; i++) {
      const { tipo, datos: d } = registros[i];
      switch (tipo) {
        case REG.LABELSST:
          poner(d.readUInt16LE(0), d.readUInt16LE(2), textosCompartidos[d.readUInt32LE(6)] ?? '');
          break;
        case REG.LABEL: case REG.RSTRING:
          poner(d.readUInt16LE(0), d.readUInt16LE(2), leerTextoSimple(d, 8, d.readUInt16LE(6)));
          break;
        case REG.NUMBER:
          poner(d.readUInt16LE(0), d.readUInt16LE(2), valorNumerico(d.readDoubleLE(6), d.readUInt16LE(4)));
          break;
        case REG.RK:
          poner(d.readUInt16LE(0), d.readUInt16LE(2), valorNumerico(decodificarRk(d.readInt32LE(6)), d.readUInt16LE(4)));
          break;
        case REG.MULRK: {
          const fila = d.readUInt16LE(0);
          const primeraColumna = d.readUInt16LE(2);
          const cantidad = (d.length - 6) / 6;
          for (let k = 0; k < cantidad; k++) {
            const base = 4 + k * 6;
            poner(fila, primeraColumna + k, valorNumerico(decodificarRk(d.readInt32LE(base + 2)), d.readUInt16LE(base)));
          }
          break;
        }
        case REG.FORMULA: {
          const fila = d.readUInt16LE(0), columna = d.readUInt16LE(2);
          if (d.readUInt16LE(12) === 0xFFFF) {
            const tipoResultado = d[6];
            if (tipoResultado === 0) formulaPendiente = { fila, columna };
            else if (tipoResultado === 1) poner(fila, columna, d[8] ? 'VERDADERO' : 'FALSO');
          } else {
            poner(fila, columna, valorNumerico(d.readDoubleLE(6), d.readUInt16LE(4)));
          }
          break;
        }
        case REG.STRING:
          if (formulaPendiente) {
            poner(formulaPendiente.fila, formulaPendiente.columna, leerTextoSimple(d, 2, d.readUInt16LE(0)));
            formulaPendiente = null;
          }
          break;
        case REG.BOOLERR:
          if (d[7] === 0) poner(d.readUInt16LE(0), d.readUInt16LE(2), d[6] ? 'VERDADERO' : 'FALSO');
          break;
      }
    }
    resultado.push({ nombre: hoja.nombre, filas: Array.from(filas, f => f || []) });
  }
  return resultado;
}

/** Número RK: entero o decimal comprimido en 32 bits. */
function decodificarRk(rk) {
  let valor;
  if (rk & 0x02) {
    valor = rk >> 2; // entero con signo
  } else {
    const temporal = Buffer.alloc(8);
    temporal.writeInt32LE(rk & ~0x03, 4); // los 30 bits altos de un double
    valor = temporal.readDoubleLE(0);
  }
  return rk & 0x01 ? valor / 100 : valor;
}

/** Texto Unicode de Excel: [banderas 1 byte][caracteres de 1 o 2 bytes] (sin cruzar registros). */
function leerTextoSimple(d, posicion, numeroCaracteres) {
  const banderas = d[posicion];
  let p = posicion + 1;
  const tieneFormato = banderas & 0x08, tieneExtra = banderas & 0x04;
  if (tieneFormato) p += 2;
  if (tieneExtra) p += 4;
  return banderas & 0x01
    ? d.toString('utf16le', p, p + numeroCaracteres * 2)
    : d.toString('latin1', p, p + numeroCaracteres);
}

/** Tabla de textos compartidos (SST), que puede venir partida en varios registros. */
function leerTablaDeTextos(segmentos) {
  let indiceSegmento = 0, posicion = 0;
  const actual = () => segmentos[indiceSegmento];
  const avanzarSiTermino = () => {
    while (indiceSegmento < segmentos.length && posicion >= actual().length) { indiceSegmento++; posicion = 0; }
  };
  const leerByte = () => { avanzarSiTermino(); return indiceSegmento < segmentos.length ? actual()[posicion++] : 0; };
  const leerU16 = () => leerByte() | (leerByte() << 8);
  const leerU32 = () => leerU16() + leerU16() * 65536;
  const saltar = cantidad => {
    while (cantidad > 0 && indiceSegmento < segmentos.length) {
      avanzarSiTermino();
      if (indiceSegmento >= segmentos.length) return;
      const paso = Math.min(cantidad, actual().length - posicion);
      posicion += paso;
      cantidad -= paso;
    }
  };

  leerU32(); // total de usos (no se necesita)
  const totalTextos = leerU32();
  const textos = [];
  for (let n = 0; n < totalTextos && indiceSegmento < segmentos.length; n++) {
    let restantes = leerU16();
    let banderas = leerByte();
    const corridasFormato = banderas & 0x08 ? leerU16() : 0;
    const tamanoExtra = banderas & 0x04 ? leerU32() : 0;
    let texto = '';
    while (restantes > 0 && indiceSegmento < segmentos.length) {
      if (posicion >= actual().length) {
        // Si el texto continúa en otro registro, éste empieza con nuevas banderas
        indiceSegmento++;
        posicion = 0;
        if (indiceSegmento >= segmentos.length) break;
        banderas = actual()[posicion++];
      }
      const bytesPorLetra = banderas & 0x01 ? 2 : 1;
      const cabe = Math.min(restantes, Math.floor((actual().length - posicion) / bytesPorLetra));
      if (cabe === 0) { posicion = actual().length; continue; }
      const trozo = actual().subarray(posicion, posicion + cabe * bytesPorLetra);
      texto += bytesPorLetra === 2 ? trozo.toString('utf16le') : trozo.toString('latin1');
      posicion += cabe * bytesPorLetra;
      restantes -= cabe;
    }
    saltar(corridasFormato * 4 + tamanoExtra);
    textos.push(texto);
  }
  return textos;
}
