@echo off
REM ==========================================================================
REM  Compila el Sistema de Cuenta Corriente CAI Futuro Activo
REM  Usa el compilador de Visual Basic incluido en .NET Framework 4.8
REM  (no requiere instalar Visual Studio). Resultado: bin\CAI_CuentaCorriente.exe
REM ==========================================================================
setlocal
cd /d "%~dp0"
set VBC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\vbc.exe
if not exist "%VBC%" set VBC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\vbc.exe
if not exist bin mkdir bin

"%VBC%" /nologo /target:winexe /codepage:65001 /optionstrict+ /optionexplicit+ /optioninfer+ ^
  /main:Program /out:bin\CAI_CuentaCorriente.exe /win32icon:Recursos\app.ico ^
  /r:System.dll,System.Core.dll,System.Data.dll,System.Drawing.dll,System.Windows.Forms.dll,System.Xml.dll,System.IO.Compression.dll ^
  /resource:Recursos\logo.png,logo.png /resource:Recursos\emblema.png,emblema.png /resource:Recursos\app.ico,app.ico ^
  src\*.vb

if errorlevel 1 (
  echo.
  echo *** La compilacion fallo. Revise los errores anteriores. ***
  exit /b 1
)
echo.
echo Compilacion correcta: bin\CAI_CuentaCorriente.exe
