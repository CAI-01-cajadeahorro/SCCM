# Sistema de Cuenta Corriente — CAI Futuro Activo A.C.

Aplicación de escritorio en **Visual Basic .NET (Windows Forms, .NET Framework 4.8)** para consultar la cartera de préstamos a partir del Excel `prestamos_actuales.xlsx`.

## Cómo compilar

- **Sin Visual Studio:** doble clic en `compilar.bat` → genera `bin\CAI_CuentaCorriente.exe`.
- **Con Visual Studio 2019/2022:** abrir `CAI_CuentaCorriente.vbproj` y compilar (F5).

No requiere tener Excel instalado: el archivo `.xlsx` se lee directamente.

## Primer uso

1. Ejecutar `bin\CAI_CuentaCorriente.exe`.
2. Como no hay usuarios, el sistema pide **crear el usuario Administrador**.
3. Iniciar sesión con ese usuario.
4. Botón **Cargar Excel** → elegir `prestamos_actuales.xlsx` → confirmar → indicar la **fecha de corte** del reporte.

## Perfiles

| Perfil | Puede |
|---|---|
| Administrador | Cargar Excel, dar de alta usuarios, restablecer contraseñas, activar/desactivar usuarios, consultar y exportar |
| Consulta | Consultar la cartera, ver estados de cuenta y exportar a CSV |

Seguridad: las contraseñas se guardan cifradas con hash PBKDF2 y sal (nunca en texto). Deben tener mínimo 8 caracteres, con letras y números. Si alguien falla 5 veces seguidas, su usuario se bloquea 10 minutos. Las contraseñas temporales que asigna el administrador se deben cambiar en el siguiente inicio de sesión.

## Pantallas

- **Login**: usuario y contraseña.
- **Cuenta corriente** (principal):
  - Indicadores: préstamos, socios, monto otorgado, saldo pendiente, avance de pagos y préstamos con atraso estimado. Todos respetan los filtros.
  - Filtros: búsqueda por nombre o número de socio, empresa, plan de pagos, estatus y fecha de corte.
  - Pestaña *Cartera de préstamos*: se ordena con un clic en el encabezado. Doble clic o Enter sobre un préstamo abre el estado de cuenta.
  - Pestaña *Resumen por empresa*: doble clic en una empresa filtra la cartera por esa empresa.
  - Exportar a CSV (se abre en Excel).
- **Estado de cuenta del socio**: sus préstamos y el calendario estimado de pagos (pagados, vencidos y pendientes) con abono y saldo estimados.

## Formato del Excel

Primera hoja, con estos encabezados (el orden no importa):

`NUM_SOCIO, SOCIO, EMPRESA, FECHA_OTORGAMIENTO, PLAZO, PLAN_PAGOS, MONTO_OTORGADO, PAGOS_PEND, SALDO_PENDIENTE`

Planes reconocidos: SEMANAL, CATORCENAL, QUINCENAL, MENSUAL y BIMESTRAL. Las filas con datos inválidos se reportan antes de confirmar la carga.

## Cálculos (importante)

- El **saldo pendiente incluye intereses** y puede ser mayor que el monto otorgado. Por eso el avance se mide por **pagos hechos / plazo**.
- **Abono prom.** = saldo pendiente ÷ pagos pendientes.
- **Próximo pago, atraso y calendario son estimaciones.** Se calculan a partir de la fecha de otorgamiento, el plazo y el plan. Un préstamo se marca como *Atraso estimado* cuando le faltan 2 o más pagos respecto a lo esperado a la fecha de corte. Esa tolerancia está en `EstatusPrestamo.ToleranciaAtraso`, en `src\Modelos.vb`. No sustituyen el estado de cuenta oficial.

## Datos

Todo se guarda junto al programa, en la carpeta `bin\Datos\`:

- `usuarios.xml`: usuarios y hashes de contraseña.
- `prestamos.xml`: última carga.
- `Historial\`: copia de cada carga anterior.
- `bitacora.txt`: inicios de sesión, cargas, exportaciones y cambios de usuarios.

Contiene datos personales de los socios: respalde y proteja esta carpeta. El programa necesita permiso de escritura en ella (no lo instale en *Archivos de programa*).

## Código fuente (`src\`)

| Archivo | Contenido |
|---|---|
| `Program.vb` | Inicio: primer administrador → login → pantalla principal |
| `Tema.vb` | Colores institucionales (azul #15578A, verde #8DB741), estilos y exportación CSV |
| `Modelos.vb` | Préstamo, usuarios, estatus y cálculos |
| `LectorExcel.vb` | Lectura y validación del .xlsx |
| `Seguridad.vb` | Contraseñas, inicio de sesión y bloqueo |
| `Repositorio.vb` | Guardado en la carpeta Datos y bitácora |
| `Frm*.vb` | Pantallas |
