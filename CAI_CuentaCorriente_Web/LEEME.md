# Sistema de Cuenta Corriente (versión web): CAI Futuro Activo A.C.

Hecho con:

- **Backend:** Node.js, solo con los módulos que ya trae Node. **No requiere `npm install`.**
- **Frontend:** HTML, CSS y JavaScript sin librerías externas, con los colores institucionales (azul #15578A, verde #8DB741).

## Cómo iniciar

Doble clic en **`iniciar.bat`**, o bien:

```powershell
cd <carpeta donde está el programa>\CAI_CuentaCorriente_Web
node server.js
```

Después abra **http://localhost:3000** en el navegador. La primera vez, el sistema pide crear el usuario **Administrador**.
Para detener el servidor, presione `Ctrl + C` en la terminal.

### Opciones (variables de entorno)

| Variable | Por defecto | Uso |
|---|---|---|
| `PORT` | `3000` | Puerto del servidor |
| `HOST` | `127.0.0.1` | Con `127.0.0.1` solo entra esta computadora. Con `0.0.0.0` también entran otras computadoras de la red local |
| `CAI_DATOS` | `.\datos` | Carpeta donde se guardan los datos |

> Si se abre a la red, use HTTPS (por ejemplo, detrás de IIS o nginx), porque las contraseñas viajan por la red.

## Menú principal

Después de iniciar sesión aparece el menú con 4 opciones (también en la barra azul de cada pantalla):

1. **Carga de altas**
   - Registro de socios: No. de socio, nombre completo, empresa donde labora y fecha de ingreso a la caja de ahorro.
   - La lista se muestra ordenada de la primera a la última fecha de ingreso.
   - Se da de alta subiendo un archivo o con **Alta individual**.
   - Si un socio del archivo estaba dado de baja, se **reactiva con el mismo número de socio** (reingreso).
2. **Carga de bajas**
   - **Dar de baja:** se marcan los socios (casillas) y se registra la baja con fecha, motivo, observaciones y el plazo en que podrán volver.
     - Plazos: **corto** (hasta 3 meses), **mediano** (3 a 12 meses), **largo** (más de 12 meses) o sin definir.
     - La fecha estimada de reingreso se calcula sola, pero se puede cambiar.
     - Avisa si el socio aún tiene saldo de préstamos.
   - **Bajas registradas:** se guardan todas las bajas. Desde aquí, **Reactivar** da de alta de nuevo al socio con su mismo número.
   - **Historial de movimientos:** todas las altas, bajas y reingresos, con fecha y usuario.
   - También se pueden dar bajas subiendo un archivo (No. de socio y, opcionalmente, fecha, motivo y plazo).
3. **Cuentas corriente préstamo**
   - Cartera, indicadores, filtros, estado de cuenta por socio y resumen por empresa.
   - **Exportar a Excel** genera un archivo con el mismo acomodo que `prestamos_actuales.xlsx` (mismas columnas, mismo orden y misma hoja), solo con los préstamos filtrados.
4. **Cuentas morosos préstamos**
   - **Carga automática:** al subir el archivo no se piden columnas.
     - Se guarda solo, con la fecha del reporte como fecha de corte.
     - No se descarga nada en automático: la ventana de resultado ofrece el botón "Descargar Excel" por si el usuario lo desea (también está "Exportar a Excel" en la pantalla).
     - La ventana de columnas solo aparece si el sistema no puede reconocer un dato obligatorio.
   - **"Reporte de socios morosos":** se reconoce aunque venga agrupado por socio (fila del socio, una fila por pago vencido "PAGO n DE m", subtotal y pie con la fecha). Ver `lib/reporteMorosos.js`.
     - Por cada socio se obtienen: pagos atrasados, primer y último pago vencido, importe atrasado (suma de sus pagos, comparada contra el subtotal del reporte) y días de atraso (fecha de corte menos el pago vencido más antiguo).
     - La empresa se completa con la de la cuenta corriente o el padrón de socios.
   - **Interés moratorio (IMM) por cada pago atrasado** (interés simple, no se compone):
     - días = fecha de corte − fecha de vencimiento del pago.
     - Si días >= 10: IMM = importe × 3 % mensual × (días / 30.4). Si no, IMM = 0.
     - Igual que el sistema de estados de cuenta, la base es el importe **sin centavos** (pago de $7,375.93 → base $7,375). Así coincide al centavo con sus estados de cuenta.
     - Importe IMM del pago = importe + IMM; el IMM del socio es la suma de sus pagos y **total a pagar = saldo vencido + IMM**.
     - Si el archivo solo trae el importe atrasado total (sin detalle de pagos), se usa ese importe con sus días de atraso.
     - En el reporte, el importe del pago es el primer número de la fila; si el reporte ya trae columnas de IMM, el sistema las ignora y lo calcula por su cuenta. El folio se conserva si viene.
   - **Estado de cuenta por socio:** al seleccionar un socio se habilitan "Ver detalle del socio" (también con doble clic) y "Estado de cuenta (Excel)".
     - El Excel trae los datos del socio y del préstamo, una fila por pago (Descripción, Fecha vencida, Folio, Días de atraso, Importe, IMM 3.0%, Importe IMM) y la fila de totales.
   - La exportación lleva las columnas del archivo cargado más `TASA_IMM_MENSUAL`, `IMM` y `TOTAL_A_PAGAR`.
   - Parámetros en `lib/esquemas.js`: `TASA_MOROSIDAD` (0.03 mensual), `DIAS_POR_MES` (30.4), `DIAS_MINIMOS_MORATORIO` (10) e `IMM_SOBRE_PESOS_ENTEROS` (true).

## Subir "cualquier Excel"

En los 4 módulos, **Subir archivo** acepta cualquier extensión y cualquier acomodo de columnas.

- **Formatos:** `.xlsx`, `.xlsm`, `.xls` (Excel 97-2003), `.ods`, `.csv`, `.txt` y `.tsv` (con `,` `;` tabulador o `|`), y los "Excel" que en realidad son páginas HTML.
  - El formato se reconoce por el contenido, no por la extensión.
  - No se aceptan `.xlsb` ni archivos con contraseña: guárdelos como `.xlsx`.
- **Acomodo:**
  - El sistema busca la hoja y la fila de encabezados aunque haya títulos arriba.
  - Reconoce las columnas por su nombre (p. ej. "No. de Socio", "Clave", "Saldo vencido", "Periodicidad").
  - El nombre del socio se toma completo de **una sola columna** (por ejemplo "Socio", "Nombre completo" o "Nombre y apellidos").
- **Revisión antes de guardar:** se muestra qué columna corresponde a cada campo (se puede corregir), cuántas filas son válidas, las filas con problemas y una vista previa.
- **Conversión:**
  - Montos con `$` y comas.
  - Fechas como `19/02/2026`, `2026-02-19` o `19-feb-2026`.
  - Planes `Q`/`Quincenal`/`M`/`Mensual`.
  - Se ignoran las filas de TOTAL.
- **Descargar plantilla** baja un Excel vacío con los encabezados que reconoce el sistema.

## Seguridad

- Hay dos perfiles:
  - **Administrador:** sube archivos, da altas, bajas y reingresos, y administra usuarios.
  - **Consulta:** solo ve y exporta.
- Las contraseñas se guardan con PBKDF2-SHA256 y sal; nunca en texto. Tras 5 intentos fallidos, el usuario se bloquea 10 minutos.
- Las contraseñas temporales se deben cambiar al entrar.
- La sesión usa una cookie HttpOnly y dura 8 horas. Hay protección CSRF y encabezados de seguridad (CSP).
- **Bitácora** en `datos\bitacora.txt`: accesos, cargas, altas, bajas, reingresos, exportaciones y cambios de usuarios.

## Cálculos de préstamos

Están en `public/js/calculos.js` (iguales a la versión VB):

- El saldo pendiente **incluye intereses**, así que el avance se mide por **pagos hechos / plazo**.
- **Abono prom.** = saldo pendiente ÷ pagos pendientes.
- El próximo pago, el atraso y el calendario son **estimaciones**. Un préstamo se marca con *Atraso estimado* cuando le faltan 2 o más pagos (`TOLERANCIA_ATRASO`).

## Estructura

```
server.js                 Servidor HTTP y API (/api/...)
lib/
  esquemas.js             Campos de cada módulo, sinónimos de encabezados, tasa de morosidad (3 %)
  importador.js           Detecta hoja/encabezados, relaciona columnas y convierte valores
  lectores/               Lectura de archivos: xlsx.js, xls.js, ods.js, texto.js (csv/txt/html), index.js
  escritorExcel.js        Genera los .xlsx de exportación
  socios.js               Altas, bajas y reingresos (padrón de socios)
  seguridad.js            Contraseñas, bloqueo y sesiones
  repositorio.js          Archivos JSON en datos/ y bitácora
  zip.js                  Lector de ZIP (un .xlsx es un ZIP)
public/
  login.html              Inicio de sesión / configuración inicial / cambio de clave temporal
  index.html              Menú principal
  altas.html, bajas.html, prestamos.html, morosos.html   Los 4 módulos
  css/estilos.css         Colores institucionales
  js/pagina.js            Encabezado, menú de navegación y sesión (común a todas las pantallas)
  js/importar.js          Ventana para subir archivos y relacionar columnas
  js/menu.js, altas.js, bajas.js, prestamos.js, morosos.js   Lógica de cada pantalla
  js/ventanas.js          Estado de cuenta, historial del socio, usuarios, cambio de contraseña
  js/tabla.js             Tabla ordenable con selección (casillas)
  js/calculos.js          Cálculos de préstamos y formatos
  js/api.js, js/ui.js     Llamadas al servidor, descargas y utilidades de interfaz
datos/                    (se crea solo) usuarios.json, socios.json, prestamos.json, morosos.json, historial/, bitacora.txt
```

## API

| Método y ruta | Acceso | Uso |
|---|---|---|
| `GET /api/estado` | público | ¿Ya hay usuarios? |
| `POST /api/configuracion-inicial` | público (solo una vez) | Crear el primer administrador |
| `POST /api/login` · `POST /api/logout` · `GET /api/sesion` | — | Sesión |
| `POST /api/cambiar-clave` | sesión | Cambiar la contraseña propia |
| `GET /api/resumen` | sesión | Números del menú principal |
| `GET /api/prestamos` · `GET /api/morosos` · `GET /api/socios` | sesión | Consultas |
| `POST /api/socios` · `/api/socios/baja` · `/api/socios/reingreso` | admin | Alta individual, bajas y reingresos |
| `POST /api/importar/{tipo}/analizar` · `/mapear` · `/confirmar` | admin | Subir archivo, corregir columnas y guardar (`tipo`: altas, bajas, prestamos, morosos) |
| `POST /api/exportar/{tipo}` | sesión | Excel (`tipo`: prestamos, morosos, altas, bajas, movimientos); `{ ids }` para exportar solo lo filtrado |
| `GET /api/plantilla/{tipo}` | sesión | Plantilla vacía |
| `GET/POST /api/usuarios`, `/api/usuarios/restablecer`, `/api/usuarios/activo` | admin | Administración de usuarios |

## Datos

La carpeta `datos\` contiene información personal de los socios: respáldela y protéjala. Está excluida en `.gitignore`.
Cada carga anterior queda copiada en `datos\historial\`.
