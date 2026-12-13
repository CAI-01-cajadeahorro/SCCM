// ============================================================================
//  utilidades.js : funciones compartidas por los lectores de archivos
// ============================================================================

/** Convierte un número de serie de Excel (días desde 1899-12-30) a "AAAA-MM-DD". */
export function serialAFecha(numeroSerie, sistema1904 = false) {
  const dias = numeroSerie + (sistema1904 ? 1462 : 0);
  const milisegundos = Date.UTC(1899, 11, 30) + Math.round(dias * 86400000);
  return new Date(milisegundos).toISOString().slice(0, 10);
}

/** Lee los atributos de una etiqueta XML:  r="A1" t="s"  ->  { r: 'A1', t: 's' } */
export function leerAtributos(textoEtiqueta) {
  const atributos = {};
  for (const m of textoEtiqueta.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    atributos[m[1]] = m[2] ?? m[3];
  }
  return atributos;
}

/** Reemplaza las entidades XML/HTML más comunes (&amp; &lt; &#225; &nbsp; ...). */
export function decodificarEntidades(texto) {
  const nombradas = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return texto.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (original, entidad) => {
    const clave = entidad.toLowerCase();
    if (clave in nombradas) return nombradas[clave];
    if (clave.startsWith('#x')) return String.fromCodePoint(parseInt(clave.slice(2), 16));
    if (clave.startsWith('#')) return String.fromCodePoint(parseInt(clave.slice(1), 10));
    return original;
  });
}

/** ¿El código de formato numérico de Excel corresponde a una fecha? (ej. "dd/mm/yyyy") */
export function esFormatoFecha(codigoFormato) {
  const limpio = String(codigoFormato || '').replace(/\[[^\]]*\]|"[^"]*"|\\./g, '').toLowerCase();
  return /[dmy]/.test(limpio) && !/[0#]/.test(limpio);
}

/** Formatos de fecha que Excel trae integrados (por número de formato). */
export const FORMATOS_FECHA_INTEGRADOS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

/** Convierte un número a texto sin notación científica ni decimales basura. */
export function numeroATexto(numero) {
  if (!Number.isFinite(numero)) return '';
  return String(Math.round(numero * 1e9) / 1e9);
}
