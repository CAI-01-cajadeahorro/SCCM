' ============================================================================
'  FrmUsuarios.vb : administración de usuarios (sólo rol Administrador)
'  FrmUsuarioNuevo : alta de usuario y configuración inicial del primer admin
' ============================================================================
Imports System
Imports System.Collections.Generic
Imports System.Data
Imports System.Drawing
Imports System.Linq
Imports System.Windows.Forms

Public Class FrmUsuarios
    Inherits Form

    Private ReadOnly grid As New DataGridView()

    Public Sub New()
        Text = "Usuarios del sistema"
        Icon = Tema.Icono()
        StartPosition = FormStartPosition.CenterParent
        Size = New Size(860, 480)
        MinimumSize = New Size(700, 380)
        BackColor = Tema.Fondo
        Font = Tema.Fuente(9.5F)

        Tema.EstilizarGrid(grid)

        Dim barra As New FlowLayoutPanel() With {.Dock = DockStyle.Bottom, .Height = 56,
                                                 .Padding = New Padding(12, 11, 12, 0), .BackColor = Color.White}
        Dim btnNuevo As Button = Tema.CrearBoton("Nuevo usuario", Tema.Verde, 150)
        Dim btnClave As Button = Tema.CrearBoton("Restablecer contraseña", Tema.Azul, 200)
        Dim btnActivar As Button = Tema.CrearBoton("Activar / Desactivar", Tema.Azul, 180)
        Dim btnCerrar As Button = Tema.CrearBotonSecundario("Cerrar", 120)
        btnCerrar.DialogResult = DialogResult.Cancel
        barra.Controls.AddRange(New Control() {btnNuevo, btnClave, btnActivar, btnCerrar})
        CancelButton = btnCerrar

        Dim contenedor As New Panel() With {.Dock = DockStyle.Fill, .Padding = New Padding(12)}
        contenedor.Controls.Add(grid)
        Controls.Add(contenedor)
        Controls.Add(barra)

        AddHandler btnNuevo.Click, AddressOf Nuevo
        AddHandler btnClave.Click, AddressOf Restablecer
        AddHandler btnActivar.Click, AddressOf ActivarDesactivar
        AddHandler grid.CellFormatting, AddressOf FormatoCelda
        Cargar()
    End Sub

    Private Sub Cargar()
        Dim t As New DataTable()
        t.Columns.Add("Usuario", GetType(String))
        t.Columns.Add("Nombre completo", GetType(String))
        t.Columns.Add("Rol", GetType(String))
        t.Columns.Add("Estado", GetType(String))
        t.Columns.Add("Último acceso", GetType(String))
        For Each u As Usuario In Seguridad.ObtenerUsuarios().OrderBy(Function(x) x.Nombre)
            t.Rows.Add(u.Nombre, u.NombreCompleto, u.Rol, If(u.Activo, "Activo", "Inactivo"),
                       If(u.UltimoAcceso = Date.MinValue, "Nunca", u.UltimoAcceso.ToString("dd/MM/yyyy HH:mm")))
        Next
        grid.DataSource = t
    End Sub

    Private Sub FormatoCelda(sender As Object, e As DataGridViewCellFormattingEventArgs)
        If grid.Columns(e.ColumnIndex).Name = "Estado" AndAlso Convert.ToString(e.Value) = "Inactivo" Then
            e.CellStyle.ForeColor = Tema.Rojo
        End If
    End Sub

    Private Function Seleccionado() As Usuario
        If grid.CurrentRow Is Nothing Then Return Nothing
        Dim nombre As String = Convert.ToString(grid.CurrentRow.Cells("Usuario").Value)
        Return Seguridad.Buscar(Seguridad.ObtenerUsuarios(), nombre)
    End Function

    Private Sub Nuevo(sender As Object, e As EventArgs)
        Using f As New FrmUsuarioNuevo(False)
            If f.ShowDialog(Me) = DialogResult.OK Then Cargar()
        End Using
    End Sub

    Private Sub Restablecer(sender As Object, e As EventArgs)
        Dim u As Usuario = Seleccionado()
        If u Is Nothing Then Return
        Using f As New FrmCambiarClave(u, False, True)
            If f.ShowDialog(Me) = DialogResult.OK Then
                MessageBox.Show(Me, "Contraseña temporal asignada. " & u.Nombre &
                                " deberá cambiarla al iniciar sesión.", "Usuarios",
                                MessageBoxButtons.OK, MessageBoxIcon.Information)
            End If
        End Using
    End Sub

    Private Sub ActivarDesactivar(sender As Object, e As EventArgs)
        Dim lista As List(Of Usuario) = Seguridad.ObtenerUsuarios()
        If grid.CurrentRow Is Nothing Then Return
        Dim u As Usuario = Seguridad.Buscar(lista, Convert.ToString(grid.CurrentRow.Cells("Usuario").Value))
        If u Is Nothing Then Return

        If u.Activo Then
            If String.Equals(u.Nombre, Sesion.UsuarioActual.Nombre, StringComparison.OrdinalIgnoreCase) Then
                MessageBox.Show(Me, "No puede desactivar su propio usuario.", "Usuarios",
                                MessageBoxButtons.OK, MessageBoxIcon.Warning)
                Return
            End If
            If u.EsAdministrador() AndAlso lista.Where(Function(x) x.Activo AndAlso x.EsAdministrador()).Count() <= 1 Then
                MessageBox.Show(Me, "Debe existir al menos un administrador activo.", "Usuarios",
                                MessageBoxButtons.OK, MessageBoxIcon.Warning)
                Return
            End If
        End If

        u.Activo = Not u.Activo
        Seguridad.GuardarUsuarios(lista)
        Repositorio.Bitacora(If(u.Activo, "Usuario activado: ", "Usuario desactivado: ") & u.Nombre)
        Cargar()
    End Sub

End Class


Public Class FrmUsuarioNuevo
    Inherits Form

    Private ReadOnly primerAdmin As Boolean
    Private ReadOnly txtUsuario As New TextBox()
    Private ReadOnly txtNombre As New TextBox()
    Private ReadOnly cboRol As New ComboBox()
    Private ReadOnly txtClave As New TextBox()
    Private ReadOnly txtConfirmar As New TextBox()
    Private ReadOnly chkTemporal As New CheckBox()
    Private ReadOnly lblError As New Label()

    ''' <param name="primerAdministrador">True en la configuración inicial (no hay usuarios).</param>
    Public Sub New(primerAdministrador As Boolean)
        primerAdmin = primerAdministrador
        Text = If(primerAdmin, "Configuración inicial - CAI Futuro Activo", "Nuevo usuario")
        Icon = Tema.Icono()
        FormBorderStyle = FormBorderStyle.FixedDialog
        MaximizeBox = False
        MinimizeBox = False
        StartPosition = If(primerAdmin, FormStartPosition.CenterScreen, FormStartPosition.CenterParent)
        BackColor = Color.White
        Font = Tema.Fuente(9.75F)

        Dim banda As New Panel() With {.Dock = DockStyle.Top, .Height = 6, .BackColor = Tema.Azul}
        Controls.Add(banda)

        Dim y As Integer = 22
        Dim titulo As Label = Tema.CrearEtiqueta(If(primerAdmin, "Crear usuario administrador", "Datos del usuario"),
                                                 12.0F, FontStyle.Bold)
        titulo.ForeColor = Tema.Azul
        titulo.Location = New Point(24, y)
        Controls.Add(titulo)
        y += 32
        If primerAdmin Then
            Dim info As New Label() With {
                .Text = "Es la primera vez que se abre el sistema. Cree el usuario administrador, " &
                        "que podrá cargar el Excel de préstamos y dar de alta a otros usuarios.",
                .Location = New Point(24, y), .Size = New Size(340, 54), .ForeColor = Tema.TextoSuave}
            Controls.Add(info)
            y += 58
        End If

        y = Campo("Usuario (para iniciar sesión)", txtUsuario, y)
        y = Campo("Nombre completo", txtNombre, y)

        cboRol.DropDownStyle = ComboBoxStyle.DropDownList
        cboRol.Items.AddRange(New Object() {Roles.Consulta, Roles.Administrador})
        cboRol.SelectedIndex = If(primerAdmin, 1, 0)
        cboRol.Enabled = Not primerAdmin
        y = Campo("Rol", cboRol, y)

        Dim ayudaRol As Label = Tema.CrearEtiqueta("Consulta: sólo ve la información.  Administrador: carga Excel y usuarios.", 8.0F)
        ayudaRol.ForeColor = Tema.TextoSuave
        ayudaRol.Location = New Point(24, y - 8)
        Controls.Add(ayudaRol)
        y += 14

        txtClave.UseSystemPasswordChar = True
        txtConfirmar.UseSystemPasswordChar = True
        y = Campo("Contraseña", txtClave, y)
        y = Campo("Confirmar contraseña", txtConfirmar, y)

        If Not primerAdmin Then
            chkTemporal.Text = "Pedir que cambie la contraseña al iniciar sesión"
            chkTemporal.Checked = True
            chkTemporal.AutoSize = True
            chkTemporal.Location = New Point(24, y - 4)
            Controls.Add(chkTemporal)
            y += 26
        End If

        lblError.Location = New Point(24, y)
        lblError.Size = New Size(340, 36)
        lblError.ForeColor = Tema.Rojo
        Controls.Add(lblError)
        y += 40

        Dim btnGuardar As Button = Tema.CrearBoton("Guardar", Tema.Verde, 160)
        btnGuardar.Location = New Point(24, y)
        AddHandler btnGuardar.Click, AddressOf Guardar
        Dim btnCancelar As Button = Tema.CrearBotonSecundario("Cancelar", 160)
        btnCancelar.Location = New Point(204, y)
        btnCancelar.DialogResult = DialogResult.Cancel
        Controls.Add(btnGuardar)
        Controls.Add(btnCancelar)
        AcceptButton = btnGuardar
        CancelButton = btnCancelar
        ClientSize = New Size(390, y + 56)
    End Sub

    Private Function Campo(etiqueta As String, ctl As Control, y As Integer) As Integer
        Dim l As Label = Tema.CrearEtiqueta(etiqueta, 9.5F, FontStyle.Bold)
        l.Location = New Point(24, y)
        ctl.Location = New Point(24, y + 22)
        ctl.Width = 340
        Controls.Add(l)
        Controls.Add(ctl)
        Return y + 60
    End Function

    Private Sub Guardar(sender As Object, e As EventArgs)
        lblError.Text = ""
        Dim nombre As String = txtUsuario.Text.Trim()
        Dim err As String = Seguridad.ValidarNombreUsuario(nombre)
        If err = "" AndAlso txtNombre.Text.Trim() = "" Then err = "Escriba el nombre completo."
        If err = "" Then err = Seguridad.ValidarPolitica(txtClave.Text)
        If err = "" AndAlso txtClave.Text <> txtConfirmar.Text Then err = "Las contraseñas no coinciden."

        Dim lista As List(Of Usuario) = Seguridad.ObtenerUsuarios()
        If err = "" AndAlso Seguridad.Buscar(lista, nombre) IsNot Nothing Then err = "Ese usuario ya existe."
        If err <> "" Then
            lblError.Text = err
            Return
        End If

        Dim u As New Usuario() With {
            .Nombre = nombre, .NombreCompleto = txtNombre.Text.Trim(),
            .Rol = Convert.ToString(cboRol.SelectedItem), .Activo = True,
            .DebeCambiarClave = (Not primerAdmin) AndAlso chkTemporal.Checked}
        Seguridad.EstablecerClave(u, txtClave.Text)
        lista.Add(u)
        Seguridad.GuardarUsuarios(lista)
        Repositorio.Bitacora("Alta de usuario " & u.Nombre & " (" & u.Rol & ")")
        DialogResult = DialogResult.OK
        Close()
    End Sub

End Class
