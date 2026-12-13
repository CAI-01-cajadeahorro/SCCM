// ============================================================================
//  escritorExcel.js : genera archivos .xlsx reales (sin librerías externas)
//  con encabezado en color institucional, formato de moneda y fecha,
//  filtros y la primera fila inmovilizada.
// ============================================================================
import zlib from 'node:zlib';

const AZUL_INSTITUCIONAL = 'FF15578A';

// Índice de estilo (cellXfs) para cada tipo de columna; ver estilosXml()
const ESTILO = { texto: 0, encabezado: 1, moneda: 2, fecha: 3, porcentaje: 4, entero: 5, clave: 0, plan: 0,
  // Estilos en negritas (títulos del estado de cuenta y fila de totales)
  titulo: 6, etiqueta: 7, monedaNegrita: 8, textoNegrita: 7, enteroNegrita: 9 };

/**
 * @param {object} opciones
 * @param {string} opciones.nombreHoja
 * @param {{titulo: string, tipo: string, ancho?: number}[]} opciones.columnas
 * @param {any[][]} opciones.filas  valores en el mismo orden que las columnas
 * @param {{valor: any, tipo?: string, estilo?: string}[][]} [opciones.encabezado]
 *        filas que van ANTES de la tabla (p. ej. datos del socio en un estado de cuenta)
 * @param {any[]} [opciones.totales]  fila de totales (en negritas) al final de la tabla
 * @returns {Buffer} contenido del archivo .xlsx
 */
export function crearLibroExcel({ nombreHoja, columnas, filas, encabezado = [], totales = null }) {
  const hoja = nombreHoja.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
  const ultimaColumna = letraDeColumna(columnas.length - 1);
  // Si hay encabezado se deja una fila en blanco entre éste y la tabla
  const filaTitulos = encabezado.length ? encabezado.length + 2 : 1;
  const ultimaFilaDatos = filaTitulos + filas.length;
  const rangoTabla = `A${filaTitulos}:${ultimaColumna}${ultimaFilaDatos}`;

  const filasXml = [];
  encabezado.forEach((renglon, i) => {
    const numeroFila = i + 1;
    const celdas = renglon.map((c, j) => celda(`${letraDeColumna(j)}${numeroFila}`, c.valor, c.tipo || 'texto', c.estilo)).join('');
    filasXml.push(`<row r="${numeroFila}">${celdas}</row>`);
  });
  filasXml.push(`<row r="${filaTitulos}">${columnas.map((c, i) => celdaDeTexto(`${letraDeColumna(i)}${filaTitulos}`, c.titulo, ESTILO.encabezado)).join('')}</row>`);
  filas.forEach((fila, indiceFila) => {
    const numeroFila = filaTitulos + indiceFila + 1;
    const celdas = columnas.map((columna, i) => celda(`${letraDeColumna(i)}${numeroFila}`, fila[i], columna.tipo)).join('');
    filasXml.push(`<row r="${numeroFila}">${celdas}</row>`);
  });
  if (totales) {
    const numeroFila = ultimaFilaDatos + 1;
    const celdas = columnas.map((columna, i) => celda(`${letraDeColumna(i)}${numeroFila}`, totales[i], columna.tipo, 'negrita')).join('');
    filasXml.push(`<row r="${numeroFila}">${celdas}</row>`);
  }

  const anchos = columnas.map((c, i) => {
    const ancho = c.ancho || Math.min(45, Math.max(c.titulo.length + 3, ...filas.slice(0, 300).map(f => String(f[i] ?? '').length + 2), 10));
    return `<col min="${i + 1}" max="${i + 1}" width="${ancho}" customWidth="1"/>`;
  }).join('');

  const hojaXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<dimension ref="A1:${ultimaColumna}${ultimaFilaDatos + (totales ? 1 : 0)}"/>` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${filaTitulos}" topLeftCell="A${filaTitulos + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/><cols>${anchos}</cols>` +
    `<sheetData>${filasXml.join('')}</sheetData>` +
    `<autoFilter ref="${rangoTabla}"/>` +
    `</worksheet>`;

  const libroXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="${escaparXml(hoja)}" sheetId="1" r:id="rId1"/></sheets>` +
    `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${escaparXml(hoja.replace(/'/g, "''"))}'!$A$${filaTitulos}:$${ultimaColumna}$${ultimaFilaDatos}</definedName></definedNames>` +
    `</workbook>`;

  return crearZip([
    { nombre: '[Content_Types].xml', texto:
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      `</Types>` },
    { nombre: '_rels/.rels', texto:
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>` },
    { nombre: 'xl/workbook.xml', texto: libroXml },
    { nombre: 'xl/_rels/workbook.xml.rels', texto:
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      `</Relationships>` },
    { nombre: 'xl/styles.xml', texto: estilosXml() },
    { nombre: 'xl/worksheets/sheet1.xml', texto: hojaXml }
  ]);
}

/**
 * @param {string} [estilo]  'negrita' (fila de totales), 'titulo' o 'etiqueta' (encabezado)
 */
function celda(referencia, valor, tipo, estilo) {
  if (valor === null || valor === undefined || valor === '') return '';
  if (estilo === 'titulo' || estilo === 'etiqueta') return celdaDeTexto(referencia, valor, ESTILO[estilo]);
  if (estilo === 'negrita') {
    if (tipo === 'moneda' && Number.isFinite(Number(valor))) return `<c r="${referencia}" s="${ESTILO.monedaNegrita}"><v>${Number(valor)}</v></c>`;
    if (tipo === 'entero' && Number.isFinite(Number(valor))) return `<c r="${referencia}" s="${ESTILO.enteroNegrita}"><v>${Number(valor)}</v></c>`;
    return celdaDeTexto(referencia, valor, ESTILO.textoNegrita);
  }
  switch (tipo) {
    case 'moneda': case 'entero': case 'porcentaje':
      return Number.isFinite(Number(valor)) ? `<c r="${referencia}" s="${ESTILO[tipo]}"><v>${Number(valor)}</v></c>` : celdaDeTexto(referencia, valor, 0);
    case 'fecha': {
      const numeroSerie = fechaANumeroDeSerie(valor);
      return numeroSerie === null ? celdaDeTexto(referencia, valor, 0) : `<c r="${referencia}" s="${ESTILO.fecha}"><v>${numeroSerie}</v></c>`;
    }
    default:
      // Números de socio puramente numéricos se guardan como número (igual que el archivo original)
      if (tipo === 'clave' && /^\d{1,15}$/.test(String(valor))) return `<c r="${referencia}"><v>${Number(valor)}</v></c>`;
      return celdaDeTexto(referencia, valor, 0);
  }
}

function celdaDeTexto(referencia, texto, estilo) {
  return `<c r="${referencia}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${escaparXml(String(texto))}</t></is></c>`;
}

/** "AAAA-MM-DD" -> número de serie de Excel */
function fechaANumeroDeSerie(fechaIso) {
  const m = String(fechaIso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return (Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000;
}

function estilosXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>` +
    `<fonts count="4"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>` +
    `<font><b/><sz val="14"/><color rgb="${AZUL_INSTITUCIONAL}"/><name val="Calibri"/><family val="2"/></font>` +   // título
    `<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>` +                                    // negritas

    `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="${AZUL_INSTITUCIONAL}"/><bgColor indexed="64"/></patternFill></fill></fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="10">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +                                        // 0 texto
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>` + // 1 encabezado
    `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +               // 2 moneda
    `<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +               // 3 fecha
    `<xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +                 // 4 porcentaje
    `<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +                 // 5 entero
    `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +                         // 6 título
    `<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +                         // 7 texto en negritas
    `<xf numFmtId="164" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/>` + // 8 moneda en negritas
    `<xf numFmtId="1" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/>` +   // 9 entero en negritas
    `</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
    `</styleSheet>`;
}

function escaparXml(texto) {
  return texto
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '') // caracteres no permitidos en XML
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function letraDeColumna(indice) {
  let letras = '';
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) letras = String.fromCharCode(65 + ((n - 1) % 26)) + letras;
  return letras;
}

// ---- ZIP mínimo (compresión deflate) ----------------------------------------------------
const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(datos) {
  let crc = 0xFFFFFFFF;
  for (const byte of datos) crc = TABLA_CRC[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function crearZip(archivos) {
  const ahora = new Date();
  const horaDos = (ahora.getHours() << 11) | (ahora.getMinutes() << 5) | (ahora.getSeconds() >> 1);
  const fechaDos = ((ahora.getFullYear() - 1980) << 9) | ((ahora.getMonth() + 1) << 5) | ahora.getDate();
  const partesLocales = [], partesCentrales = [];
  let desplazamiento = 0;

  for (const archivo of archivos) {
    const nombre = Buffer.from(archivo.nombre, 'utf8');
    const original = Buffer.from(archivo.texto, 'utf8');
    const comprimido = zlib.deflateRawSync(original);
    const crc = crc32(original);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8); local.writeUInt16LE(horaDos, 10); local.writeUInt16LE(fechaDos, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(comprimido.length, 18); local.writeUInt32LE(original.length, 22);
    local.writeUInt16LE(nombre.length, 26); local.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(8, 10); central.writeUInt16LE(horaDos, 12);
    central.writeUInt16LE(fechaDos, 14); central.writeUInt32LE(crc, 16); central.writeUInt32LE(comprimido.length, 20);
    central.writeUInt32LE(original.length, 24); central.writeUInt16LE(nombre.length, 28);
    central.writeUInt32LE(desplazamiento, 42);

    partesLocales.push(local, nombre, comprimido);
    partesCentrales.push(central, nombre);
    desplazamiento += local.length + nombre.length + comprimido.length;
  }

  const directorio = Buffer.concat(partesCentrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(archivos.length, 8); fin.writeUInt16LE(archivos.length, 10);
  fin.writeUInt32LE(directorio.length, 12); fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...partesLocales, directorio, fin]);
}
