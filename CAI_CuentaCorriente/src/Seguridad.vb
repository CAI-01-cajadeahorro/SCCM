' ============================================================================
'  Seguridad.vb : usuarios, contraseñas (PBKDF2 con sal) y bloqueo por intentos
' ============================================================================
Imports System
Imports System.Collections.Generic
Imports System.IO
Imports System.Linq
Imports System.Security.Cryptography
Imports System.Text.RegularExpressions

Public Enum ResultadoLogin
    Correcto
    Incorrecto
    Bloqueado
    Inactivo
End Enum

Public Module Seguridad

    Private Const Iteraciones As Integer = 20000
    Private Const MaxIntentos As Integer = 5
    Private Const MinutosBloqueo As Integer = 10

    Private Function ArchivoUsuarios() As String
        Return Path.Combine(Repositorio.CarpetaDatos(), "usuarios.xml")
    End Function

    Public Function ObtenerUsuarios() As List(Of Usuario)
        If Not File.Exists(ArchivoUsuarios()) Then Return New List(Of Usuario)
        Return Repositorio.LeerXml(Of List(Of Usuario))(ArchivoUsuarios())
    End Function

    Public Sub GuardarUsuarios(lista As List(Of Usuario))
        Repositorio.AsegurarCarpetas()
        Repositorio.EscribirXml(ArchivoUsuarios(), lista)
    End Sub

    Public Function ExistenUsuarios() As Boolean
        Return ObtenerUsuarios().Count > 0
    End Function

    Public Function Buscar(lista As List(Of Usuario), nombre As String) As Usuario
        Return lista.FirstOrDefault(Function(u) String.Equals(u.Nombre, nombre.Trim(), StringComparison.OrdinalIgnoreCase))
    End Function

    ' ---- Contraseñas ------------------------------------------------------
    Private Function CalcularHash(clave As String, salt As Byte()) As Byte()
        Using kdf As New Rfc2898DeriveBytes(clave, salt, Iteraciones)
            Return kdf.GetBytes(32)
        End Using
    End Function

    Public Sub EstablecerClave(u As Usuario, clave As String)
        Dim salt(15) As Byte
        Using rng As New RNGCryptoServiceProvider()
            rng.GetBytes(salt)
        End Using
        u.Salt = Convert.ToBase64String(salt)
        u.Hash = Convert.ToBase64String(CalcularHash(clave, salt))
    End Sub

    Public Function VerificarClave(u As Usuario, clave As String) As Boolean
        If String.IsNullOrEmpty(u.Salt) OrElse String.IsNullOrEmpty(u.Hash) Then Return False
        Dim esperado As Byte() = Convert.FromBase64String(u.Hash)
        Dim calculado As Byte() = CalcularHash(clave, Convert.FromBase64String(u.Salt))
        If esperado.Length <> calculado.Length Then Return False
        Dim dif As Integer = 0
        For i As Integer = 0 To esperado.Length - 1
            dif = dif Or (CInt(esperado(i)) Xor CInt(calculado(i)))
        Next
        Return dif = 0
    End Function

    ''' <summary>Regresa un mensaje de error, o cadena vacía si la contraseña es válida.</summary>
    Public Function ValidarPolitica(clave As String) As String
        If clave Is Nothing OrElse clave.Length < 8 Then Return "La contraseña debe tener al menos 8 caracteres."
        If Not Regex.IsMatch(clave, "[A-Za-zÁÉÍÓÚáéíóúÑñ]") Then Return "La contraseña debe incluir al menos una letra."
        If Not Regex.IsMatch(clave, "[0-9]") Then Return "La contraseña debe incluir al menos un número."
        Return ""
    End Function

    Public Function ValidarNombreUsuario(nombre As String) As String
        If Not Regex.IsMatch(If(nombre, ""), "^[A-Za-z0-9._-]{3,30}$") Then
            Return "El usuario debe tener de 3 a 30 caracteres: letras, números, punto, guion o guion bajo."
        End If
        Return ""
    End Function

    ' ---- Inicio de sesión ---------------------------------------------------
    Public Function Autenticar(nombre As String, clave As String, ByRef usuario As Usuario,
                               ByRef mensaje As String) As ResultadoLogin
        Dim lista As List(Of Usuario) = ObtenerUsuarios()
        Dim u As Usuario = Buscar(lista, If(nombre, ""))
        usuario = Nothing

        If u Is Nothing Then
            ' Se calcula un hash igualmente para no revelar si el usuario existe.
            CalcularHash(If(clave, ""), New Byte(15) {})
            mensaje = "Usuario o contraseña incorrectos."
            Return ResultadoLogin.Incorrecto
        End If

        If Not u.Activo Then
            mensaje = "El usuario está desactivado. Consulte al administrador."
            Return ResultadoLogin.Inactivo
        End If

        If u.BloqueadoHasta > DateTime.Now Then
            mensaje = "Usuario bloqueado por intentos fallidos. Intente de nuevo después de las " &
                      u.BloqueadoHasta.ToString("HH:mm") & "."
            Return ResultadoLogin.Bloqueado
        End If

        If Not VerificarClave(u, If(clave, "")) Then
            u.IntentosFallidos += 1
            If u.IntentosFallidos >= MaxIntentos Then
                u.BloqueadoHasta = DateTime.Now.AddMinutes(MinutosBloqueo)
                u.IntentosFallidos = 0
                mensaje = "Demasiados intentos fallidos. Usuario bloqueado " & MinutosBloqueo & " minutos."
                Repositorio.Bitacora("Usuario bloqueado por intentos fallidos: " & u.Nombre)
            Else
                mensaje = "Usuario o contraseña incorrectos. Intentos restantes: " &
                          (MaxIntentos - u.IntentosFallidos) & "."
            End If
            GuardarUsuarios(lista)
            Return ResultadoLogin.Incorrecto
        End If

        u.IntentosFallidos = 0
        u.BloqueadoHasta = Date.MinValue
        u.UltimoAcceso = DateTime.Now
        GuardarUsuarios(lista)
        usuario = u
        mensaje = ""
        Return ResultadoLogin.Correcto
    End Function

    ''' <summary>Actualiza un usuario existente en el archivo (busca por nombre).</summary>
    Public Sub ActualizarUsuario(u As Usuario)
        Dim lista As List(Of Usuario) = ObtenerUsuarios()
        Dim i As Integer = lista.FindIndex(Function(x) String.Equals(x.Nombre, u.Nombre, StringComparison.OrdinalIgnoreCase))
        If i >= 0 Then lista(i) = u Else lista.Add(u)
        GuardarUsuarios(lista)
    End Sub

End Module
