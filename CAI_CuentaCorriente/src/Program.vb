' ============================================================================
'  Program.vb : punto de entrada
'  Flujo: (primer uso: crear administrador) -> Login -> Cuenta corriente
' ============================================================================
Imports System
Imports System.Threading
Imports System.Windows.Forms

Public Module Program

    <STAThread>
    Public Sub Main()
        Application.EnableVisualStyles()
        Application.SetCompatibleTextRenderingDefault(False)
        AddHandler Application.ThreadException, AddressOf ErrorNoControlado
        Thread.CurrentThread.CurrentCulture = Tema.Cultura

        Try
            Repositorio.AsegurarCarpetas()
        Catch ex As Exception
            MessageBox.Show("No se puede escribir en la carpeta de datos:" & Environment.NewLine &
                            Repositorio.CarpetaDatos() & Environment.NewLine & ex.Message &
                            Environment.NewLine & "Copie el programa a una carpeta con permisos de escritura.",
                            "CAI Futuro Activo", MessageBoxButtons.OK, MessageBoxIcon.Error)
            Return
        End Try

        ' Primera ejecución: no hay usuarios, se crea el administrador
        If Not Seguridad.ExistenUsuarios() Then
            Using f As New FrmUsuarioNuevo(True)
                If f.ShowDialog() <> DialogResult.OK Then Return
            End Using
        End If

        Do
            Sesion.UsuarioActual = Nothing
            Using login As New FrmLogin()
                If login.ShowDialog() <> DialogResult.OK Then Exit Do
            End Using

            Dim cerrarSesion As Boolean
            Using principal As New FrmPrincipal()
                principal.ShowDialog()
                cerrarSesion = principal.CerrarSesion
            End Using
            If Not cerrarSesion Then Exit Do
        Loop
    End Sub

    Private Sub ErrorNoControlado(sender As Object, e As ThreadExceptionEventArgs)
        Repositorio.Bitacora("ERROR: " & e.Exception.ToString().Replace(Environment.NewLine, " "))
        MessageBox.Show("Ocurrió un error inesperado:" & Environment.NewLine & e.Exception.Message,
                        "CAI Futuro Activo", MessageBoxButtons.OK, MessageBoxIcon.Error)
    End Sub

End Module
