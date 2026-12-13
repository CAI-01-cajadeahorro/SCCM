' ============================================================================
'  FrmCambiarClave.vb : cambio de contraseña
'    pedirActual = True  -> el propio usuario cambia su contraseña
'    pedirActual = False -> contraseña temporal (primer acceso) o restablecida
'                           por el administrador
' ============================================================================
Imports System
Imports System.Drawing
Imports System.Windows.Forms

Public Class FrmCambiarClave
    Inherits Form

    Private ReadOnly usuario As Usuario
    Private ReadOnly pedirActual As Boolean
    Private ReadOnly esRestablecimiento As Boolean
    Private ReadOnly txtActual As New TextBox()
    Private ReadOnly txtNueva As New TextBox()
    Private ReadOnly txtConfirmar As New TextBox()
    Private ReadOnly lblError As New Label()

    ''' <param name="restablecer">True si un administrador asigna una contraseña temporal a otro usuario.</param>
    Public Sub New(u As Usuario, pedirActual As Boolean, Optional restablecer As Boolean = False)
        usuario = u
        Me.pedirActual = pedirActual
        esRestablecimiento = restablecer

        Text = If(restablecer, "Restablecer contraseña de " & u.Nombre, "Cambiar contraseña")
        Icon = Tema.Icono()
        FormBorderStyle = FormBorderStyle.FixedDialog
        MaximizeBox = False
        MinimizeBox = False
        StartPosition = FormStartPosition.CenterParent
        BackColor = Color.White
        Font = Tema.Fuente(9.75F)

        Dim y As Integer = 20
        Dim titulo As Label = Tema.CrearEtiqueta(If(restablecer, "Contraseña temporal para " & u.Nombre,
                                                    "Usuario: " & u.Nombre), 11.0F, FontStyle.Bold)
        titulo.ForeColor = Tema.Azul
        titulo.Location = New Point(24, y)
        Controls.Add(titulo)
        y += 36

        If pedirActual Then
            y = AgregarCampo("Contraseña actual", txtActual, y)
        End If
        y = AgregarCampo(If(restablecer, "Contraseña temporal", "Nueva contraseña"), txtNueva, y)
        y = AgregarCampo("Confirmar contraseña", txtConfirmar, y)

        Dim nota As Label = Tema.CrearEtiqueta("Mínimo 8 caracteres, con letras y números.", 8.5F)
        nota.ForeColor = Tema.TextoSuave
        nota.Location = New Point(24, y)
        Controls.Add(nota)
        y += 24

        lblError.Location = New Point(24, y)
        lblError.Size = New Size(320, 36)
        lblError.ForeColor = Tema.Rojo
        Controls.Add(lblError)
        y += 40

        Dim btnGuardar As Button = Tema.CrearBoton("Guardar", Tema.Verde, 150)
        btnGuardar.Location = New Point(24, y)
        AddHandler btnGuardar.Click, AddressOf Guardar
        Dim btnCancelar As Button = Tema.CrearBotonSecundario("Cancelar", 150)
        btnCancelar.Location = New Point(194, y)
        btnCancelar.DialogResult = DialogResult.Cancel
        Controls.Add(btnGuardar)
        Controls.Add(btnCancelar)

        AcceptButton = btnGuardar
        CancelButton = btnCancelar
        ClientSize = New Size(370, y + 56)
    End Sub

    Private Function AgregarCampo(etiqueta As String, txt As TextBox, y As Integer) As Integer
        Dim l As Label = Tema.CrearEtiqueta(etiqueta, 9.5F, FontStyle.Bold)
        l.Location = New Point(24, y)
        txt.Location = New Point(24, y + 22)
        txt.Size = New Size(320, 26)
        txt.UseSystemPasswordChar = True
        Controls.Add(l)
        Controls.Add(txt)
        Return y + 60
    End Function

    Private Sub Guardar(sender As Object, e As EventArgs)
        lblError.Text = ""
        If pedirActual AndAlso Not Seguridad.VerificarClave(usuario, txtActual.Text) Then
            lblError.Text = "La contraseña actual no es correcta."
            Return
        End If
        Dim err As String = Seguridad.ValidarPolitica(txtNueva.Text)
        If err <> "" Then
            lblError.Text = err
            Return
        End If
        If txtNueva.Text <> txtConfirmar.Text Then
            lblError.Text = "Las contraseñas no coinciden."
            Return
        End If
        If pedirActual AndAlso txtNueva.Text = txtActual.Text Then
            lblError.Text = "La nueva contraseña debe ser diferente a la actual."
            Return
        End If

        Seguridad.EstablecerClave(usuario, txtNueva.Text)
        usuario.DebeCambiarClave = esRestablecimiento
        usuario.IntentosFallidos = 0
        usuario.BloqueadoHasta = Date.MinValue
        Seguridad.ActualizarUsuario(usuario)
        Repositorio.Bitacora(If(esRestablecimiento, "Contraseña restablecida para " & usuario.Nombre,
                                "Cambio de contraseña de " & usuario.Nombre))
        DialogResult = DialogResult.OK
        Close()
    End Sub

End Class
