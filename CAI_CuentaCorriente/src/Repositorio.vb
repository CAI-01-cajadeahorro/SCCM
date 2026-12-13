' ============================================================================
'  Repositorio.vb : guarda y lee la información en la carpeta "Datos"
' ============================================================================
Imports System
Imports System.IO
Imports System.Text
Imports System.Windows.Forms
Imports System.Xml.Serialization

Public Module Repositorio

    Public Function CarpetaDatos() As String
        Return Path.Combine(Application.StartupPath, "Datos")
    End Function

    Private Function ArchivoPrestamos() As String
        Return Path.Combine(CarpetaDatos(), "prestamos.xml")
    End Function

    Private Function ArchivoBitacora() As String
        Return Path.Combine(CarpetaDatos(), "bitacora.txt")
    End Function

    Public Sub AsegurarCarpetas()
        Directory.CreateDirectory(CarpetaDatos())
        Directory.CreateDirectory(Path.Combine(CarpetaDatos(), "Historial"))
    End Sub

    ' ---- Préstamos --------------------------------------------------------
    Public Function CargarPrestamos() As CargaPrestamos
        If Not File.Exists(ArchivoPrestamos()) Then Return Nothing
        Return LeerXml(Of CargaPrestamos)(ArchivoPrestamos())
    End Function

    ''' <summary>Guarda la carga actual y deja una copia en Datos\Historial.</summary>
    Public Sub GuardarPrestamos(carga As CargaPrestamos)
        AsegurarCarpetas()
        EscribirXml(ArchivoPrestamos(), carga)
        Dim copia As String = Path.Combine(CarpetaDatos(), "Historial",
                                           "prestamos_" & carga.FechaCarga.ToString("yyyyMMdd_HHmmss") & ".xml")
        File.Copy(ArchivoPrestamos(), copia, True)
    End Sub

    ' ---- Bitácora de eventos ------------------------------------------------
    Public Sub Bitacora(evento As String)
        Try
            AsegurarCarpetas()
            Dim usr As String = If(Sesion.UsuarioActual Is Nothing, "-", Sesion.UsuarioActual.Nombre)
            Dim linea As String = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") & " | " & usr & " | " & evento
            File.AppendAllText(ArchivoBitacora(), linea & Environment.NewLine, Encoding.UTF8)
        Catch
            ' La bitácora nunca debe detener el sistema.
        End Try
    End Sub

    ' ---- XML genérico -------------------------------------------------------
    Public Function LeerXml(Of T)(ruta As String) As T
        Dim ser As New XmlSerializer(GetType(T))
        Using fs As New FileStream(ruta, FileMode.Open, FileAccess.Read, FileShare.Read)
            Return DirectCast(ser.Deserialize(fs), T)
        End Using
    End Function

    ''' <summary>Escribe primero a un archivo temporal para no dañar el original si algo falla.</summary>
    Public Sub EscribirXml(Of T)(ruta As String, datos As T)
        Dim tmp As String = ruta & ".tmp"
        Dim ser As New XmlSerializer(GetType(T))
        Using fs As New FileStream(tmp, FileMode.Create, FileAccess.Write)
            ser.Serialize(fs, datos)
        End Using
        If File.Exists(ruta) Then File.Delete(ruta)
        File.Move(tmp, ruta)
    End Sub

End Module
