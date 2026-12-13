// ============================================================================
//  texto.js : lee archivos de texto (.csv, .txt, .tsv) y tablas HTML.
//  Muchos sistemas "exportan a Excel" generando en realidad un HTML con
//  extensión .xls; también se reconocen.
// ============================================================================
import { decodificarEntidades } from './utilidades.js';

/** Detecta la codificación (UTF-8, UTF-16 o Windows-1252) y devuelve el texto. */
export function decodificarTexto(buf) {
  if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) return buf.subarray(3).toString('utf8');
  if (buf[0] === 0xFF && buf[1] === 0xFE) return buf.subarray(2).toString('utf16le'); // "Texto Unicode" de Excel
  if (buf[0] === 0xFE && buf[1] === 0xFF) return Buffer.from(buf.subarray(2)).swap16().toString('utf16le');
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1252').decode(buf); // archivos guardados con acentos "de Windows"
  }
}

/** @returns {{nombre: string, filas: string[][]}[]} */
export function leerHojasTexto(buf) {
  const texto = decodificarTexto(buf);
  if (/<table[\s>]/i.test(texto)) return leerTablasHtml(texto);
  return [{ nombre: 'Datos', filas: leerCsv(texto, detectarSeparador(texto)) }];
}

/** Elige el separador que aparece la misma cantidad de veces en más líneas. */
function detectarSeparador(texto) {
  const lineas = texto.split(/\r?\n/).filter(l => l.trim()).slice(0, 20);
  let mejor = ',', mejorPuntaje = -1;
  for (const separador of ['\t', ';', ',', '|']) {
    const conteos = lineas.map(l => l.split(separador).length - 1);
    const frecuente = moda(conteos);
    if (frecuente === 0) continue;
    const puntaje = conteos.filter(c => c === frecuente).length * 100 + frecuente;
    if (puntaje > mejorPuntaje) { mejor = separador; mejorPuntaje = puntaje; }
  }
  return mejor;
}

function moda(numeros) {
  const veces = new Map();
  for (const n of numeros) veces.set(n, (veces.get(n) || 0) + 1);
  let resultado = 0, maximo = 0;
  for (const [n, v] of veces) if (n > 0 && v > maximo) { resultado = n; maximo = v; }
  return resultado;
}

/** Lector CSV que respeta comillas ("a, b" es un solo campo) y saltos de línea dentro de comillas. */
function leerCsv(texto, separador) {
  const filas = [];
  let fila = [], campo = '', entreComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (entreComillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') entreComillas = false;
      else campo += c;
    } else if (c === '"' && campo.trim() === '') {
      entreComillas = true;
      campo = '';
    } else if (c === separador) {
      fila.push(campo); campo = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo); filas.push(fila);
      fila = []; campo = '';
    } else {
      campo += c;
    }
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}

function leerTablasHtml(html) {
  const hojas = [];
  let numero = 1;
  for (const mTabla of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const filas = [];
    for (const mFila of mTabla[1].matchAll(/<tr\b[^>]*>([\s\S]*?)(?=<tr\b|<\/table>|$)/gi)) {
      const fila = [];
      for (const mCelda of mFila[1].matchAll(/<t([dh])\b([^>]*)>([\s\S]*?)(?=<t[dh]\b|<\/tr>|$)/gi)) {
        const valor = decodificarEntidades(mCelda[3].replace(/<\/t[dh]>[\s\S]*$/i, '')
          .replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
        fila.push(valor);
        const colspan = parseInt((mCelda[2].match(/colspan\s*=\s*["']?(\d+)/i) || [])[1] || '1', 10);
        for (let k = 1; k < Math.min(colspan, 50); k++) fila.push('');
      }
      filas.push(fila);
    }
    hojas.push({ nombre: 'Tabla ' + numero++, filas });
  }
  return hojas;
}
