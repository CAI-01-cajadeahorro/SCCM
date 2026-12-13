' ============================================================================
'  FrmLogin.vb : pantalla de acceso con usuario y contraseña
' ============================================================================
Imports System
Imports System.Drawing
Imports System.Windows.Forms

Public Class FrmLogin
    Inherits Form

    Public Property UsuarioAutenticado As Usuario

    Private ReadOnly txtUsuario As New TextBox()
    Private ReadOnly txtClave As New TextBox()
    Private ReadOnly lblError As New Label()

    Public Sub New()
        Text = "Iniciar sesión - CAI Futuro Activo"
        Icon = Tema.Icono()
        FormBorderStyle = FormBorderStyle.FixedSingle
        MaximizeBox = False
        StartPosition = FormStartPosition.CenterScreen
        ClientSize = New Size(440, 560)
        BackColor = Color.White
        Font = Tema.Fuente(9.75F)

        Dim bandaSup As New Panel() With {.Dock = DockStyle.Top, .Height = 8, .BackColor = Tema.Azul}
        Dim bandaInf As New Panel() With {.Dock = DockStyle.Bottom, .Height = 8, .BackColor = Tema.Verde}

        Dim logo As New PictureBox() With {
            .Image = Tema.Imagen("logo.png"), .SizeMode = PictureBoxSizeMode.Zoom,
            .Location = New Point(60, 28), .Size = New Size(320, 155)}

        Dim lblTitulo As New Label() With {
            .Text = "Sistema de Cuenta Corriente", .Font = Tema.Fuente(15.0F, FontStyle.Bold),
            .ForeColor = Tema.Azul, .TextAlign = ContentAlignment.MiddleCenter,
            .Location = New Point(20, 195), .Size = New Size(400, 32)}

        Dim lblSub As New Label() With {
            .Text = "Ingrese su usuario y contraseña", .ForeColor = Tema.TextoSuave,
            .TextAlign = ContentAlignment.MiddleCenter, .Location = New Point(20, 228), .Size = New Size(400, 22)}

        Dim lblU As Label = Tema.CrearEtiqueta("Usuario", 9.5F, FontStyle.Bold)
        lblU.Location = New Point(70, 270)
        txtUsuario.Location = New Point(70, 292)
        txtUsuario.Size = New Size(300, 28)
        txtUsuario.Font = Tema.Fuente(11.0F)

        Dim lblC As Label = Tema.CrearEtiqueta("Contraseña", 9.5F, FontStyle.Bold)
        lblC.Location = New Point(70, 336)
        txtClave.Location = New Point(70, 358)
        txtClave.Size = New Size(300, 28)
        txtClave.Font = Tema.Fuente(11.0F)
        txtClave.UseSystemPasswordChar = True

        Dim chkMostrar As New CheckBox() With {
            .Text = "Mostrar contraseña", .AutoSize = True, .Location = New Point(70, 394), .ForeColor = Tema.TextoSuave}
        AddHandler chkMostrar.CheckedChanged, Sub() txtClave.UseSystemPasswordChar = Not chkMostrar.Checked

        lblError.Location = New Point(70, 420)
        lblError.Size = New Size(300, 40)
        lblError.ForeColor = Tema.Rojo

        Dim btnIngresar As Button = Tema.CrearBoton("INGRESAR", Tema.Azul, 300)
        btnIngresar.Location = New Point(70, 466)
        btnIngresar.Height = 42
        AddHandler btnIngresar.Click, AddressOf Ingresar

        Controls.AddRange(New Control() {bandaSup, bandaInf, logo, lblTitulo, lblSub, lblU, txtUsuario,
                                         lblC, txtClave, chkMostrar, lblError, btnIngresar})
        AcceptButton = btnIngresar
        AddHandler Shown, Sub() txtUsuario.Focus()
    End Sub

    Private Sub Ingresar(sender As Object, e As EventArgs)
        lblError.Text = ""
        If txtUsuario.Text.Trim() = "" OrElse txtClave.Text = "" Then
            lblError.Text = "Escriba su usuario y contraseña."
            Return
        End If

        Cursor = Cursors.WaitCursor
        Dim usr As Usuario = Nothing
        Dim mensaje As String = ""
        Dim res As ResultadoLogin
        Try
            res = Seguridad.Autenticar(txtUsuario.Text, txtClave.Text, usr, mensaje)
        Finally
            Cursor = Cursors.Default
        End Try

        If res <> ResultadoLogin.Correcto Then
            Repositorio.Bitacora("Intento de acceso fallido para '" & txtUsuario.Text.Trim() & "' (" & res.ToString() & ")")
            lblError.Text = mensaje
            txtClave.Clear()
            txtClave.Focus()
            Return
        End If

        ' Contraseña temporal asignada por el administrador: se obliga a cambiarla
        If usr.DebeCambiarClave Then
            MessageBox.Show(Me, "Su contraseña es temporal. Debe establecer una nueva para continuar.",
                            "Cambio de contraseña", MessageBoxButtons.OK, MessageBoxIcon.Information)
            Using f As New FrmCambiarClave(usr, False)
                If f.ShowDialog(Me) <> DialogResult.OK Then
                    txtClave.Clear()
                    Return
                End If
            End Using
        End If

        UsuarioAutenticado = usr
        Sesion.UsuarioActual = usr
        Repositorio.Bitacora("Inicio de sesión")
        DialogResult = DialogResult.OK
        Close()
    End Sub

End Class
