// ============================================================================
//  ventanas.js : ventanas modales (estado de cuenta, usuarios y cambio de
//  contraseña). La carga de archivos está en importar.js
// ============================================================================
import { api } from './api.js';
import * as C from './calculos.js';
import { el, abrirModal, campo, descargarCsv, filasACsv, campoCsv } from './ui.js';
import { Tabla } from './tabla.js';

// ---- Estado de cuenta del socio ------------------------------------------------------
export function abrirEstadoCuenta(prestamosSocio, seleccionado, corteMs) {
  const prestamos = [...prestamosSocio].sort((a, b) => b.fechaOtorgamiento.localeCompare(a.fechaOtorgamiento));
  const s = prestamos[0];
  const m = abrirModal({ titulo: 'Estado de cuenta - ' + s.socio, clase: 'ancho', sinEncabezado: true });
  m.cuerpo.className = 'ec';

  const kpi = (titulo, valor, color = '') =>
    el('div', { class: 'kpi ' + color }, el('div', { class: 'titulo' }, titulo), el('div', { class: 'valor' }, valor));

  const tituloCalendario = el('div', { class: 'ec-seccion' });
  const contPrestamos = el('div', { class: 'ec-tabla prestamos' });
  const contCalendario = el('div', { class: 'ec-tabla calendario' });

  m.cuerpo.append(
    el('div', { class: 'ec-encabezado' },
      el('img', { src: 'img/emblema.png', alt: '' }),
      el('div', {}, el('h2', {}, s.socio),
        el('div', { class: 'datos' }, `Socio No. ${s.numSocio}   ·   ${s.empresa}   ·   Fecha de corte: ${C.fechaTexto(corteMs)}`)),
      el('button', { class: 'modal-cerrar', title: 'Cerrar', 'aria-label': 'Cerrar', onclick: () => m.cerrar() }, '×')),
    el('div', { class: 'indicadores' },
      kpi('Préstamos', String(prestamos.length)),
      kpi('Total otorgado', C.moneda(prestamos.reduce((t, p) => t + p.montoOtorgado, 0)), 'verde'),
      kpi('Saldo pendiente', C.moneda(prestamos.reduce((t, p) => t + p.saldoPendiente, 0)), 'verde'),
      kpi('Pagos realizados', `${prestamos.reduce((t, p) => t + C.pagosRealizados(p), 0)} de ` +
        `${prestamos.reduce((t, p) => t + p.plazo, 0)} (${C.porcentaje(C.avancePagos(prestamos))})`, 'verde'),
      kpi('Abono prom. restante', C.moneda(prestamos.reduce((t, p) => t + C.abonoPromedio(p), 0)))),
    el('div', { class: 'ec-seccion' }, 'Préstamos del socio'),
    contPrestamos,
    tituloCalendario,
    contCalendario
  );

  const tPrestamos = new Tabla(contPrestamos, [
    { id: 'fecha', titulo: 'Fecha otorg.', tipo: 'fecha', valor: p => p.fechaOtorgamiento, ordenable: false },
    { id: 'plan', titulo: 'Plan', tipo: 'centro', valor: p => p.planPagos, ordenable: false },
    { id: 'plazo', titulo: 'Plazo', tipo: 'entero', valor: p => p.plazo, ordenable: false },
    { id: 'hechos', titulo: 'Pagos hechos', tipo: 'entero', valor: p => C.pagosRealizados(p), ordenable: false },
    { id: 'pend', titulo: 'Pagos pend.', tipo: 'entero', valor: p => p.pagosPendientes, ordenable: false },
    { id: 'monto', titulo: 'Monto otorgado', tipo: 'moneda', valor: p => p.montoOtorgado, ordenable: false },
    { id: 'saldo', titulo: 'Saldo pendiente', tipo: 'monedaFuerte', valor: p => p.saldoPendiente, ordenable: false },
    { id: 'avance', titulo: '% Avance', tipo: 'barra', valor: p => C.avance(p), ordenable: false },
    { id: 'abono', titulo: 'Abono prom. restante', tipo: 'moneda', valor: p => C.abonoPromedio(p), ordenable: false },
    { id: 'prox', titulo: 'Próx. pago (est.)', tipo: 'fecha', valor: p => C.proximoPago(p), ordenable: false },
    { id: 'ultimo', titulo: 'Último pago (est.)', tipo: 'fecha', valor: p => (p.plazo ? C.fechaPago(p, p.plazo) : null), ordenable: false },
    { id: 'estatus', titulo: 'Estatus', tipo: 'estado', valor: p => C.estatus(p, corteMs), ordenable: false }
  ]);

  const tCalendario = new Tabla(contCalendario, [
    { id: 'n', titulo: 'No. pago', tipo: 'entero', valor: f => f.numero, ordenable: false },
    { id: 'fecha', titulo: 'Fecha estimada', tipo: 'fecha', valor: f => f.fecha, ordenable: false },
    { id: 'estado', titulo: 'Estado', tipo: 'estado', valor: f => f.estado, ordenable: false },
    { id: 'abono', titulo: 'Abono estimado', tipo: 'moneda', valor: f => f.abono, ordenable: false },
    { id: 'saldo', titulo: 'Saldo estimado después del pago', tipo: 'moneda', valor: f => f.saldo, ordenable: false }
  ]);

  tPrestamos.alSeleccionar = p => {
    const plural = p.planPagos.toLowerCase() + 'es';
    tituloCalendario.textContent = `Calendario estimado de pagos - préstamo del ${C.fechaTexto(p.fechaOtorgamiento)} ` +
      `por ${C.moneda(p.montoOtorgado)} (${p.plazo} pagos ${plural})`;
    tCalendario.mostrar(C.calendario(p, corteMs));
    // Llevar la vista al primer pago pendiente
    const hechos = C.pagosRealizados(p);
    if (hechos < p.plazo) tCalendario.seleccionar(hechos, true);
  };
  tPrestamos.mostrar(prestamos);
  tPrestamos.seleccionar(Math.max(0, prestamos.indexOf(seleccionado)));

  m.pie.append(
    el('span', { class: 'nota' }, 'Fechas y abonos estimados a partir de la fecha de otorgamiento, el plazo y el plan de pagos. ' +
      'El abono estimado reparte el saldo pendiente (incluye intereses) entre los pagos que faltan. No sustituye el estado de cuenta oficial.'),
    el('button', { class: 'btn btn-verde', onclick: exportar }, 'Exportar a CSV'),
    el('button', { class: 'btn btn-sec', onclick: () => m.cerrar() }, 'Cerrar'));

  function exportar() {
    const a = tPrestamos.datosCsv(), b = tCalendario.datosCsv();
    const texto = [
      'ESTADO DE CUENTA - CAI FUTURO ACTIVO A.C.',
      'Socio,' + campoCsv(s.socio), 'No. socio,' + campoCsv(s.numSocio), 'Empresa,' + campoCsv(s.empresa),
      'Fecha de corte,' + C.fechaTexto(corteMs), '', 'PRESTAMOS'
    ].join('\r\n') + '\r\n' + filasACsv(a.encabezados, a.filas) + '\r\n' + campoCsv(tituloCalendario.textContent) + '\r\n' +
      filasACsv(b.encabezados, b.filas) + '\r\nNota: fechas y abonos estimados; no sustituye el estado de cuenta oficial.\r\n';
    const nombre = `estado_cuenta_${s.numSocio}_${C.hoyIso().replace(/-/g, '')}.csv`;
    descargarCsv(nombre, texto);
    api('POST', '/api/bitacora/exportacion', { detalle: nombre }).catch(() => {});
  }
}

// ---- Cambiar contraseña (propia) -----------------------------------------------------------
export function abrirCambiarClave(manejarError) {
  const m = abrirModal({ titulo: 'Cambiar contraseña' });
  const actual = el('input', { type: 'password', autocomplete: 'current-password' });
  const nueva = el('input', { type: 'password', autocomplete: 'new-password' });
  const confirmar = el('input', { type: 'password', autocomplete: 'new-password' });
  const error = el('div', { class: 'error', role: 'alert' });
  m.cuerpo.append(campo('Contraseña actual', actual), campo('Nueva contraseña', nueva, 'Mínimo 8 caracteres, con letras y números.'),
    campo('Confirmar contraseña', confirmar), error);

  const guardar = el('button', {
    class: 'btn btn-verde', onclick: async () => {
      error.textContent = '';
      if (nueva.value !== confirmar.value) { error.textContent = 'Las contraseñas no coinciden.'; return; }
      guardar.disabled = true;
      try {
        await api('POST', '/api/cambiar-clave', { actual: actual.value, nueva: nueva.value });
        m.cerrar();
        const ok = abrirModal({ titulo: 'Cambiar contraseña' });
        ok.cuerpo.append(el('p', {}, 'Contraseña actualizada.'));
        ok.pie.append(el('button', { class: 'btn', onclick: () => ok.cerrar() }, 'Aceptar'));
      } catch (e) {
        if (e.estado === 401) return manejarError(e);
        error.textContent = e.message;
      } finally {
        guardar.disabled = false;
      }
    }
  }, 'Guardar');
  m.pie.append(el('button', { class: 'btn btn-sec', onclick: () => m.cerrar() }, 'Cancelar'), guardar);
  enterEnvia(m.cuerpo, guardar);
}

// ---- Administración de usuarios ------------------------------------------------------------
export function abrirUsuarios(manejarError) {
  const m = abrirModal({ titulo: 'Usuarios del sistema', clase: 'medio' });
  const cont = el('div', { class: 'ec-tabla usuarios' });
  m.cuerpo.append(cont);

  const tabla = new Tabla(cont, [
    { id: 'nombre', titulo: 'Usuario', tipo: 'texto', valor: u => u.nombre },
    { id: 'completo', titulo: 'Nombre completo', tipo: 'texto', valor: u => u.nombreCompleto },
    { id: 'rol', titulo: 'Rol', tipo: 'centro', valor: u => u.rol },
    { id: 'estado', titulo: 'Estado', tipo: 'estado', valor: u => (u.activo ? 'Activo' : 'Inactivo') },
    { id: 'acceso', titulo: 'Último acceso', tipo: 'centro',
      valor: u => (u.ultimoAcceso ? new Date(u.ultimoAcceso).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : 'Nunca') }
  ], { ordenInicial: { id: 'nombre', desc: false } });

  async function recargar() {
    try {
      const { usuarios } = await api('GET', '/api/usuarios');
      tabla.mostrar(usuarios);
    } catch (e) { manejarError(e, 'Usuarios'); }
  }

  function requiereSeleccion() {
    const u = tabla.seleccionada();
    if (!u) {
      const a = abrirModal({ titulo: 'Usuarios' });
      a.cuerpo.append(el('p', {}, 'Seleccione un usuario de la lista.'));
      a.pie.append(el('button', { class: 'btn', onclick: () => a.cerrar() }, 'Aceptar'));
    }
    return u;
  }

  m.pie.append(
    el('button', { class: 'btn btn-verde', onclick: () => nuevoUsuario(recargar) }, 'Nuevo usuario'),
    el('button', { class: 'btn', onclick: () => { const u = requiereSeleccion(); if (u) restablecer(u); } }, 'Restablecer contraseña'),
    el('button', {
      class: 'btn', onclick: async () => {
        const u = requiereSeleccion();
        if (!u) return;
        try {
          await api('POST', '/api/usuarios/activo', { nombre: u.nombre, activo: !u.activo });
          recargar();
        } catch (e) { manejarError(e, 'Usuarios'); }
      }
    }, 'Activar / Desactivar'),
    el('button', { class: 'btn btn-sec', onclick: () => m.cerrar() }, 'Cerrar'));
  recargar();

  function restablecer(u) {
    const r = abrirModal({ titulo: 'Restablecer contraseña de ' + u.nombre });
    const clave = el('input', { type: 'password', autocomplete: 'new-password' });
    const confirmar = el('input', { type: 'password', autocomplete: 'new-password' });
    const error = el('div', { class: 'error', role: 'alert' });
    r.cuerpo.append(el('p', { class: 'ayuda' }, `${u.nombre} deberá cambiarla al iniciar sesión.`),
      campo('Contraseña temporal', clave, 'Mínimo 8 caracteres, con letras y números.'), campo('Confirmar contraseña', confirmar), error);
    const guardar = el('button', {
      class: 'btn btn-verde', onclick: async () => {
        error.textContent = '';
        if (clave.value !== confirmar.value) { error.textContent = 'Las contraseñas no coinciden.'; return; }
        try {
          await api('POST', '/api/usuarios/restablecer', { nombre: u.nombre, clave: clave.value });
          r.cerrar();
        } catch (e) { if (e.estado === 401) manejarError(e); else error.textContent = e.message; }
      }
    }, 'Guardar');
    r.pie.append(el('button', { class: 'btn btn-sec', onclick: () => r.cerrar() }, 'Cancelar'), guardar);
    enterEnvia(r.cuerpo, guardar);
  }

  function nuevoUsuario(alGuardar) {
    const n = abrirModal({ titulo: 'Nuevo usuario' });
    const usuario = el('input', { autocomplete: 'off' });
    const nombre = el('input', { autocomplete: 'off' });
    const rol = el('select', {}, el('option', { value: 'Consulta' }, 'Consulta'), el('option', { value: 'Administrador' }, 'Administrador'));
    const clave = el('input', { type: 'password', autocomplete: 'new-password' });
    const confirmar = el('input', { type: 'password', autocomplete: 'new-password' });
    const temporal = el('input', { type: 'checkbox', checked: true });
    const error = el('div', { class: 'error', role: 'alert' });
    n.cuerpo.append(
      campo('Usuario (para iniciar sesión)', usuario), campo('Nombre completo', nombre),
      campo('Rol', rol, 'Consulta: sólo ve la información. Administrador: carga Excel y administra usuarios.'),
      campo('Contraseña', clave, 'Mínimo 8 caracteres, con letras y números.'), campo('Confirmar contraseña', confirmar),
      el('label', { class: 'check' }, temporal, 'Pedir que cambie la contraseña al iniciar sesión'), error);
    const guardar = el('button', {
      class: 'btn btn-verde', onclick: async () => {
        error.textContent = '';
        if (clave.value !== confirmar.value) { error.textContent = 'Las contraseñas no coinciden.'; return; }
        try {
          await api('POST', '/api/usuarios', {
            usuario: usuario.value.trim(), nombreCompleto: nombre.value.trim(), rol: rol.value,
            clave: clave.value, temporal: temporal.checked
          });
          n.cerrar();
          alGuardar();
        } catch (e) { if (e.estado === 401) manejarError(e); else error.textContent = e.message; }
      }
    }, 'Guardar');
    n.pie.append(el('button', { class: 'btn btn-sec', onclick: () => n.cerrar() }, 'Cancelar'), guardar);
    enterEnvia(n.cuerpo, guardar);
  }
}

// ---- Historial de altas, bajas y reingresos de un socio --------------------------------------
export function verMovimientos(socio) {
  const m = abrirModal({ titulo: `Socio ${socio.numSocio} · ${socio.nombre}`, clase: 'medio' });
  const cont = el('div', { class: 'ec-tabla usuarios' });
  m.cuerpo.append(
    el('ul', { class: 'resumen-carga' },
      el('li', {}, el('b', {}, 'Empresa: '), socio.empresa),
      el('li', {}, el('b', {}, 'Fecha de ingreso: '), C.fechaTexto(socio.fechaIngreso)),
      el('li', {}, el('b', {}, 'Estatus: '), socio.estatus,
        socio.baja ? ` desde el ${C.fechaTexto(socio.baja.fecha)} · ${socio.baja.motivo} · ${socio.baja.plazoReingreso}` : '')),
    cont);
  new Tabla(cont, [
    { id: 'fecha', titulo: 'Fecha', tipo: 'fecha', valor: x => x.fecha, ordenable: false },
    { id: 'tipo', titulo: 'Movimiento', tipo: 'estado', valor: x => x.tipo, ordenable: false },
    { id: 'detalle', titulo: 'Detalle', tipo: 'texto', valor: x => x.detalle, ordenable: false },
    { id: 'usuario', titulo: 'Usuario', tipo: 'centro', valor: x => x.usuario, ordenable: false }
  ]).mostrar([...socio.movimientos].reverse()); // del más reciente al más antiguo
  m.pie.append(el('button', { class: 'btn btn-sec', onclick: () => m.cerrar() }, 'Cerrar'));
}

/** Enter en cualquier campo de texto presiona el botón indicado. */
export function enterEnvia(contenedor, boton) {
  contenedor.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') {
      e.preventDefault();
      boton.click();
    }
  });
}
