// ============================================================================
//  login.js : inicio de sesión, configuración inicial y cambio de contraseña temporal
// ============================================================================
import { api } from './api.js';

const $ = id => document.getElementById(id);
let claveTemporal = '';

function mostrar(idForm) {
  for (const id of ['form-login', 'form-inicial', 'form-cambio']) $(id).classList.toggle('oculto', id !== idForm);
  const primero = $(idForm).querySelector('input');
  if (primero) primero.focus();
}

/** Ejecuta una acción del formulario mostrando errores y bloqueando el botón mientras tanto. */
async function enviar(form, idError, accion) {
  const boton = form.querySelector('button[type=submit]');
  $(idError).textContent = '';
  boton.disabled = true;
  try {
    await accion();
  } catch (e) {
    $(idError).textContent = e.message;
  } finally {
    boton.disabled = false;
  }
}

$('mostrar').addEventListener('change', e => { $('clave').type = e.target.checked ? 'text' : 'password'; });

$('form-login').addEventListener('submit', e => {
  e.preventDefault();
  enviar(e.target, 'error-login', async () => {
    const usuario = $('usuario').value.trim();
    const clave = $('clave').value;
    if (!usuario || !clave) throw new Error('Escriba su usuario y contraseña.');
    try {
      const r = await api('POST', '/api/login', { usuario, clave });
      if (r.usuario.debeCambiarClave) {
        claveTemporal = clave;
        mostrar('form-cambio');
      } else {
        location.replace('index.html');
      }
    } catch (err) {
      $('clave').value = '';
      $('clave').focus();
      throw err;
    }
  });
});

$('form-inicial').addEventListener('submit', e => {
  e.preventDefault();
  enviar(e.target, 'error-inicial', async () => {
    if ($('i-clave').value !== $('i-confirmar').value) throw new Error('Las contraseñas no coinciden.');
    await api('POST', '/api/configuracion-inicial', {
      usuario: $('i-usuario').value.trim(), nombreCompleto: $('i-nombre').value.trim(), clave: $('i-clave').value
    });
    $('usuario').value = $('i-usuario').value.trim();
    mostrar('form-login');
    $('clave').focus();
    $('error-login').textContent = '';
  });
});

$('form-cambio').addEventListener('submit', e => {
  e.preventDefault();
  enviar(e.target, 'error-cambio', async () => {
    if ($('c-nueva').value !== $('c-confirmar').value) throw new Error('Las contraseñas no coinciden.');
    await api('POST', '/api/cambiar-clave', { actual: claveTemporal, nueva: $('c-nueva').value });
    claveTemporal = '';
    location.replace('index.html');
  });
});

// Al abrir: ¿ya hay sesión? ¿el sistema ya tiene usuarios?
(async () => {
  try {
    const s = await api('GET', '/api/sesion').catch(() => null);
    if (s && !s.usuario.debeCambiarClave) return location.replace('index.html');
    const estado = await api('GET', '/api/estado');
    mostrar(estado.hayUsuarios ? 'form-login' : 'form-inicial');
  } catch (e) {
    mostrar('form-login');
    $('error-login').textContent = e.message;
  }
})();
