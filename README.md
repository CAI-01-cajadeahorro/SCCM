# SCCM – Sistema de Cuenta Corriente y Morosidad
**CAI Futuro Activo A.C.**

Sistema para administrar el padrón de socios, la cuenta corriente de préstamos y las cuentas morosas
(con interés moratorio por pago y estado de cuenta por socio), a partir de los reportes que se extraen de **Microsip**.

## Contenido
| Carpeta | Descripción |
|---|---|
| `CAI_CuentaCorriente_Web/` | Versión web (Node.js + HTML/CSS/JS). Incluye los 4 módulos: altas, bajas, cuenta corriente de préstamos y morosos. Ver su `LEEME.md`. |
| `CAI_CuentaCorriente/` | Versión de escritorio en Visual Basic .NET (consulta de cuenta corriente). Ver su `LEEME.md`. |

## Inicio rápido (versión web)
1. Instalar [Node.js](https://nodejs.org).
2. Abrir `CAI_CuentaCorriente_Web/iniciar.bat`.
3. Entrar a http://localhost:3000 y crear el usuario Administrador la primera vez.

## Interés moratorio (IMM)
Por cada pago vencido: si tiene 10 días o más de atraso,
`IMM = importe (sin centavos) × 3 % mensual × (días / 30.4)`; total a pagar = saldo vencido + IMM.
Los parámetros están en `CAI_CuentaCorriente_Web/lib/esquemas.js`.

## Datos
La carpeta `datos/` (socios, préstamos, morosos, usuarios, historial y bitácora) y los archivos de Excel
**no se suben al repositorio** porque contienen información personal. Ver `.gitignore`.
