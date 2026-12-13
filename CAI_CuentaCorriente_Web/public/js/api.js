// ============================================================================
//  api.js : llamadas al servidor
// ============================================================================

export class ErrorApi extends Error {
  constructor(estado, mensaje) { super(mensaje); this.estado = estado; }
}

/**
 * @param {string} metodo GET | POST
 * @param {string} ruta   /api/...
 * @param {object|Blob} [cuerpo] objeto (se envía como JSON) o archivo (binario)
 * @param {object} [cabeceras]
 */
export async function api(metodo, ruta, cuerpo, cabeceras = {}) {
  const opciones = { method: metodo, credentials: 'same-origin', headers: { 'X-CAI': '1', ...cabeceras } };
  if (cuerpo instanceof Blob) {
    opciones.body = cuerpo;
    opciones.headers['Content-Type'] = 'application/octet-stream';
  } else if (cuerpo !== undefined) {
    opciones.body = JSON.stringify(cuerpo);
    opciones.headers['Content-Type'] = 'application/json';
  }

  let resp;
  try {
    resp = await fetch(ruta, opciones);
  } catch {
    throw new ErrorApi(0, 'No hay conexión con el servidor. Verifique que esté encendido (node server.js).');
  }
  const datos = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new ErrorApi(resp.status, datos.error || 'Error ' + resp.status);
  return datos;
}

/**
 * Descarga un archivo Excel generado por el servidor (exportaciones y plantillas).
 * @param {string} ruta     /api/exportar/... o /api/plantilla/...
 * @param {object} [cuerpo] si se indica, se envía por POST (p. ej. { ids: [...] })
 */
export async function descargarArchivo(ruta, cuerpo) {
  const opciones = { method: cuerpo ? 'POST' : 'GET', credentials: 'same-origin', headers: { 'X-CAI': '1' } };
  if (cuerpo) {
    opciones.body = JSON.stringify(cuerpo);
    opciones.headers['Content-Type'] = 'application/json';
  }
  let resp;
  try {
    resp = await fetch(ruta, opciones);
  } catch {
    throw new ErrorApi(0, 'No hay conexión con el servidor. Verifique que esté encendido (node server.js).');
  }
  if (!resp.ok) {
    const datos = await resp.json().catch(() => ({}));
    throw new ErrorApi(resp.status, datos.error || 'Error ' + resp.status);
  }
  const nombre = (resp.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'exportacion.xlsx';
  const url = URL.createObjectURL(await resp.blob());
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return nombre;
}
