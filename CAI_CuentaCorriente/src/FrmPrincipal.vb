' ============================================================================
'  FrmPrincipal.vb : pantalla de cuenta corriente (cartera de préstamos)
' ============================================================================
Imports System
Imports System.Collections.Generic
Imports System.Data
Imports System.Drawing
Imports System.IO
Imports System.Linq
Imports System.Windows.Forms

Public Class FrmPrincipal
    Inherits Form

    Private Const TODOS As String = "(Todos)"
    Private Const TODAS As String = "(Todas)"

    ''' <summary>True si el usuario eligió "Cerrar sesión" (se vuelve a mostrar el login).</summary>
    Public Property CerrarSesion As Boolean

    Private carga As CargaPrestamos
    Private filtrados As New List(Of Prestamo)
    Private actualizandoFiltros As Boolean
    Private ReadOnly fuenteNegrita As Font = Tema.Fuente(9.0F, FontStyle.Bold)

    ' Encabezado
    Private ReadOnly lblSubtitulo As New Label()
    Private ReadOnly lblUsuario As New Label()
    ' Botones
    Private btnCargar, btnExportar, btnEstado, btnUsuarios, btnClave, btnSalir As Button
    ' Indicadores
    Private kpiPrestamos, kpiSocios, kpiOtorgado, kpiSaldo, kpiRecuperado, kpiAtraso As Label
    ' Filtros
    Private ReadOnly txtBuscar As New TextBox()
    Private ReadOnly cboEmpresa As New ComboBox()
    Private ReadOnly cboPlan As New ComboBox()
    Private ReadOnly cboEstatus As New ComboBox()
    Private ReadOnly dtpCorte As New DateTimePicker()
    ' Contenido
    Private ReadOnly tabs As New TabControl()
    Private ReadOnly gridCartera As New DataGridView()
    Private ReadOnly gridEmpresas As New DataGridView()
    Private ReadOnly lblEstado As New Label()

    Public Sub New()
        Text = "CAI Futuro Activo A.C. - Cuenta Corriente de Préstamos"
        Icon = Tema.Icono()
        StartPosition = FormStartPosition.CenterScreen
        Size = New Size(1366, 820)
        MinimumSize = New Size(1150, 700)
        WindowState = FormWindowState.Maximized
        BackColor = Tema.Fondo
        Font = Tema.Fuente(9.5F)
        KeyPreview = True

        ConstruirInterfaz()
        AplicarPermisos()
        CargarDatosGuardados()
    End Sub

    ' =========================================================================
    '  Construcción de la interfaz
    ' =========================================================================
    Private Sub ConstruirInterfaz()
        Dim raiz As New TableLayoutPanel() With {.Dock = DockStyle.Fill, .ColumnCount = 1, .RowCount = 7}
        raiz.RowStyles.Add(New RowStyle(SizeType.Absolute, 86))   ' encabezado
        raiz.RowStyles.Add(New RowStyle(SizeType.Absolute, 5))    ' línea verde
        raiz.RowStyles.Add(New RowStyle(SizeType.Absolute, 58))   ' botones
        raiz.RowStyles.Add(New RowStyle(SizeType.Absolute, 92))   ' indicadores
        raiz.RowStyles.Add(New RowStyle(SizeType.Absolute, 58))   ' filtros
        raiz.RowStyles.Add(New RowStyle(SizeType.Percent, 100))   ' cuadrículas
        raiz.RowStyles.Add(New RowStyle(SizeType.Absolute, 30))   ' barra de estado

        raiz.Controls.Add(CrearEncabezado(), 0, 0)
        raiz.Controls.Add(New Panel() With {.Dock = DockStyle.Fill, .BackColor = Tema.Verde, .Margin = Padding.Empty}, 0, 1)
        raiz.Controls.Add(CrearBarraBotones(), 0, 2)
        raiz.Controls.Add(CrearIndicadores(), 0, 3)
        raiz.Controls.Add(CrearFiltros(), 0, 4)
        raiz.Controls.Add(CrearPestanas(), 0, 5)
        raiz.Controls.Add(CrearBarraEstado(), 0, 6)
        Controls.Add(raiz)
    End Sub

    Private Function CrearEncabezado() As Control
        Dim p As New TableLayoutPanel() With {.Dock = DockStyle.Fill, .BackColor = Color.White, .Margin = Padding.Empty,
                                              .ColumnCount = 3, .RowCount = 1, .Padding = New Padding(12, 4, 20, 4)}
        p.ColumnStyles.Add(New ColumnStyle(SizeType.Absolute, 170))
        p.ColumnStyles.Add(New ColumnStyle(SizeType.Percent, 100))
        p.ColumnStyles.Add(New ColumnStyle(SizeType.AutoSize))

        Dim logo As New PictureBox() With {.Image = Tema.Imagen("logo.png"), .SizeMode = PictureBoxSizeMode.Zoom,
                                           .Dock = DockStyle.Fill, .Margin = Padding.Empty}

        Dim titulos As New Panel() With {.Dock = DockStyle.Fill, .Padding = New Padding(18, 12, 0, 0)}
        Dim lblTitulo As New Label() With {.Text = "Cuenta Corriente de Préstamos", .AutoSize = True,
                                           .Font = Tema.Fuente(18.0F, FontStyle.Bold), .ForeColor = Tema.Azul,
                                           .Location = New Point(18, 10)}
        lblSubtitulo.AutoSize = True
        lblSubtitulo.ForeColor = Tema.TextoSuave
        lblSubtitulo.Location = New Point(21, 46)
        lblSubtitulo.Text = "Sin información cargada"
        titulos.Controls.Add(lblTitulo)
        titulos.Controls.Add(lblSubtitulo)

        lblUsuario.AutoSize = True
        lblUsuario.Anchor = AnchorStyles.Right
        lblUsuario.TextAlign = ContentAlignment.MiddleRight
        lblUsuario.ForeColor = Tema.Azul
        lblUsuario.Font = Tema.Fuente(10.0F, FontStyle.Bold)
        Dim u As Usuario = Sesion.UsuarioActual
        lblUsuario.Text = If(u Is Nothing, "", If(String.IsNullOrEmpty(u.NombreCompleto), u.Nombre, u.NombreCompleto) &
                          Environment.NewLine & "Perfil: " & u.Rol)

        p.Controls.Add(logo, 0, 0)
        p.Controls.Add(titulos, 1, 0)
        p.Controls.Add(lblUsuario, 2, 0)
        Return p
    End Function

    Private Function CrearBarraBotones() As Control
        Dim f As New FlowLayoutPanel() With {.Dock = DockStyle.Fill, .Padding = New Padding(16, 12, 16, 0),
                                             .Margin = Padding.Empty, .WrapContents = False}
        btnCargar = Tema.CrearBoton("Cargar Excel", Tema.Verde, 140)
        btnExportar = Tema.CrearBoton("Exportar a CSV", Tema.Azul, 140)
        btnEstado = Tema.CrearBoton("Estado de cuenta", Tema.Azul, 150)
        btnUsuarios = Tema.CrearBotonSecundario("Usuarios", 110)
        btnClave = Tema.CrearBotonSecundario("Cambiar contraseña", 165)
        btnSalir = Tema.CrearBotonSecundario("Cerrar sesión", 125)

        AddHandler btnCargar.Click, AddressOf CargarExcel
        AddHandler btnExportar.Click, AddressOf Exportar
        AddHandler btnEstado.Click, Sub() AbrirEstadoCuenta()
        AddHandler btnUsuarios.Click, Sub()
                                          Using fu As New FrmUsuarios()
                                              fu.ShowDialog(Me)
                                          End Using
                                      End Sub
        AddHandler btnClave.Click, Sub()
                                       Using fc As New FrmCambiarClave(Sesion.UsuarioActual, True)
                                           If fc.ShowDialog(Me) = DialogResult.OK Then
                                               MessageBox.Show(Me, "Contraseña actualizada.", "Cambiar contraseña",
                                                               MessageBoxButtons.OK, MessageBoxIcon.Information)
                                           End If
                                       End Using
                                   End Sub
        AddHandler btnSalir.Click, Sub()
                                       Repositorio.Bitacora("Cierre de sesión")
                                       CerrarSesion = True
                                       Close()
                                   End Sub

        Dim separador As New Panel() With {.Width = 24, .Height = 34, .Margin = Padding.Empty}
        f.Controls.AddRange(New Control() {btnCargar, btnExportar, btnEstado, separador, btnUsuarios, btnClave, btnSalir})
        Return f
    End Function

    Private Function CrearIndicadores() As Control
        Dim t As New TableLayoutPanel() With {.Dock = DockStyle.Fill, .ColumnCount = 6, .RowCount = 1,
                                              .Padding = New Padding(16, 4, 4, 8), .Margin = Padding.Empty}
        For i As Integer = 1 To 6
            t.ColumnStyles.Add(New ColumnStyle(SizeType.Percent, 100.0F / 6))
        Next
        t.Controls.Add(Tema.CrearTarjeta("Préstamos", Tema.Azul, kpiPrestamos), 0, 0)
        t.Controls.Add(Tema.CrearTarjeta("Socios", Tema.Azul, kpiSocios), 1, 0)
        t.Controls.Add(Tema.CrearTarjeta("Monto otorgado", Tema.Verde, kpiOtorgado), 2, 0)
        t.Controls.Add(Tema.CrearTarjeta("Saldo pendiente", Tema.Verde, kpiSaldo), 3, 0)
        t.Controls.Add(Tema.CrearTarjeta("Avance de pagos", Tema.Verde, kpiRecuperado), 4, 0)
        t.Controls.Add(Tema.CrearTarjeta("Con atraso estimado", Tema.Rojo, kpiAtraso), 5, 0)
        Return t
    End Function

    Private Function CrearFiltros() As Control
        Dim f As New FlowLayoutPanel() With {.Dock = DockStyle.Fill, .Padding = New Padding(16, 8, 16, 0),
                                             .Margin = Padding.Empty, .WrapContents = False}
        txtBuscar.Width = 230
        cboEmpresa.Width = 280
        cboPlan.Width = 120
        cboEstatus.Width = 150
        For Each c As ComboBox In New ComboBox() {cboEmpresa, cboPlan, cboEstatus}
            c.DropDownStyle = ComboBoxStyle.DropDownList
        Next
        cboEstatus.Items.AddRange(New Object() {TODOS, EstatusPrestamo.Vigente, EstatusPrestamo.PorLiquidar,
                                                EstatusPrestamo.Atraso, EstatusPrestamo.Liquidado})
        cboEstatus.SelectedIndex = 0
        dtpCorte.Format = DateTimePickerFormat.Short
        dtpCorte.Width = 110

        Dim btnLimpiar As Button = Tema.CrearBotonSecundario("Limpiar", 90)
        btnLimpiar.Height = 26
        AddHandler btnLimpiar.Click, AddressOf LimpiarFiltros

        f.Controls.Add(EtiquetaFiltro("Buscar socio:"))
        f.Controls.Add(txtBuscar)
        f.Controls.Add(EtiquetaFiltro("Empresa:"))
        f.Controls.Add(cboEmpresa)
        f.Controls.Add(EtiquetaFiltro("Plan:"))
        f.Controls.Add(cboPlan)
        f.Controls.Add(EtiquetaFiltro("Estatus:"))
        f.Controls.Add(cboEstatus)
        f.Controls.Add(EtiquetaFiltro("Fecha de corte:"))
        f.Controls.Add(dtpCorte)
        f.Controls.Add(btnLimpiar)

        For Each c As Control In f.Controls
            If Not TypeOf c Is Label Then c.Margin = New Padding(0, 6, 14, 0)
        Next

        AddHandler txtBuscar.TextChanged, Sub() AplicarFiltros()
        AddHandler cboEmpresa.SelectedIndexChanged, Sub() AplicarFiltros()
        AddHandler cboPlan.SelectedIndexChanged, Sub() AplicarFiltros()
        AddHandler cboEstatus.SelectedIndexChanged, Sub() AplicarFiltros()
        AddHandler dtpCorte.ValueChanged, Sub() AplicarFiltros()
        Return f
    End Function

    Private Function EtiquetaFiltro(texto As String) As Label
        Dim l As Label = Tema.CrearEtiqueta(texto, 9.25F, FontStyle.Bold)
        l.ForeColor = Tema.Azul
        l.Margin = New Padding(0, 10, 4, 0)
        Return l
    End Function

    Private Function CrearPestanas() As Control
        tabs.Dock = DockStyle.Fill
        tabs.Font = Tema.Fuente(9.75F, FontStyle.Bold)
        tabs.Padding = New Point(16, 6)

        Tema.EstilizarGrid(gridCartera)
        Tema.EstilizarGrid(gridEmpresas)
        AddHandler gridCartera.CellFormatting, AddressOf FormatoCartera
        AddHandler gridCartera.CellDoubleClick, Sub(s, e) If e.RowIndex >= 0 Then AbrirEstadoCuenta()
        AddHandler gridCartera.KeyDown, Sub(s, e)
                                            If e.KeyCode = Keys.Enter Then
                                                e.Handled = True
                                                AbrirEstadoCuenta()
                                            End If
                                        End Sub
        AddHandler gridEmpresas.CellDoubleClick, AddressOf FiltrarPorEmpresa
        Tema.AgregarBarraAvance(gridCartera, "% Avance")
        Tema.AgregarBarraAvance(gridEmpresas, "% Avance pagos")

        Dim pg1 As New TabPage("  Cartera de préstamos  ") With {.BackColor = Color.White, .Padding = New Padding(6)}
        pg1.Controls.Add(gridCartera)
        Dim pg2 As New TabPage("  Resumen por empresa  ") With {.BackColor = Color.White, .Padding = New Padding(6)}
        pg2.Controls.Add(gridEmpresas)
        tabs.TabPages.Add(pg1)
        tabs.TabPages.Add(pg2)

        Dim cont As New Panel() With {.Dock = DockStyle.Fill, .Padding = New Padding(16, 4, 16, 4), .Margin = Padding.Empty}
        cont.Controls.Add(tabs)
        Return cont
    End Function

    Private Function CrearBarraEstado() As Control
        Dim p As New Panel() With {.Dock = DockStyle.Fill, .BackColor = Tema.Azul, .Margin = Padding.Empty,
                                   .Padding = New Padding(16, 0, 16, 0)}
        lblEstado.Dock = DockStyle.Fill
        lblEstado.ForeColor = Color.White
        lblEstado.TextAlign = ContentAlignment.MiddleLeft
        lblEstado.Text = "Listo"
        Dim lblLema As New Label() With {.Dock = DockStyle.Right, .Width = 380, .ForeColor = Color.White,
                                         .TextAlign = ContentAlignment.MiddleRight,
                                         .Font = Tema.Fuente(8.5F, FontStyle.Italic),
                                         .Text = "Por una cultura de ahorro que active tu futuro"}
        p.Controls.Add(lblEstado)
        p.Controls.Add(lblLema)
        Return p
    End Function

    Private Sub AplicarPermisos()
        Dim esAdmin As Boolean = Sesion.UsuarioActual IsNot Nothing AndAlso Sesion.UsuarioActual.EsAdministrador()
        btnCargar.Visible = esAdmin
        btnUsuarios.Visible = esAdmin
    End Sub

    ' =========================================================================
    '  Datos
    ' =========================================================================
    Private Sub CargarDatosGuardados()
        Try
            carga = Repositorio.CargarPrestamos()
        Catch ex As Exception
            MessageBox.Show(Me, "No se pudo leer la información guardada: " & ex.Message, "Error",
                            MessageBoxButtons.OK, MessageBoxIcon.Error)
            carga = Nothing
        End Try
        MostrarCarga()
    End Sub

    Private Sub MostrarCarga()
        actualizandoFiltros = True
        cboEmpresa.Items.Clear()
        cboPlan.Items.Clear()
        cboEmpresa.Items.Add(TODAS)
        cboPlan.Items.Add(TODOS)

        If carga Is Nothing OrElse carga.Prestamos.Count = 0 Then
            lblSubtitulo.Text = "Sin información cargada." &
                If(Sesion.UsuarioActual IsNot Nothing AndAlso Sesion.UsuarioActual.EsAdministrador(),
                   "  Use ""Cargar Excel"" para subir el archivo prestamos_actuales.xlsx",
                   "  Solicite al administrador que cargue el archivo de préstamos.")
            dtpCorte.Value = DateTime.Today
        Else
            Dim fechaCorte As Date = If(carga.FechaCorte = Date.MinValue, carga.FechaCarga.Date, carga.FechaCorte)
            lblSubtitulo.Text = "Información al " & fechaCorte.ToString("dd/MM/yyyy") &
                                "   ·   Archivo: " & carga.Archivo & "   ·   Cargado el " &
                                carga.FechaCarga.ToString("dd/MM/yyyy HH:mm") & " por " & carga.Usuario
            For Each emp As String In carga.Prestamos.Select(Function(p) p.Empresa).Distinct().OrderBy(Function(x) x)
                cboEmpresa.Items.Add(emp)
            Next
            For Each pl As String In carga.Prestamos.Select(Function(p) p.PlanPagos).Distinct().OrderBy(Function(x) x)
                cboPlan.Items.Add(pl)
            Next
            dtpCorte.Value = fechaCorte
        End If
        cboEmpresa.SelectedIndex = 0
        cboPlan.SelectedIndex = 0
        actualizandoFiltros = False
        AplicarFiltros()
    End Sub

    Private Sub LimpiarFiltros(sender As Object, e As EventArgs)
        actualizandoFiltros = True
        txtBuscar.Clear()
        cboEmpresa.SelectedIndex = 0
        cboPlan.SelectedIndex = 0
        cboEstatus.SelectedIndex = 0
        actualizandoFiltros = False
        AplicarFiltros()
    End Sub

    Private Sub AplicarFiltros()
        If actualizandoFiltros Then Return
        Dim corte As Date = dtpCorte.Value.Date
        Dim universo As IEnumerable(Of Prestamo) = If(carga Is Nothing, New List(Of Prestamo), carga.Prestamos)

        Dim texto As String = LectorExcel.Normalizar(txtBuscar.Text).Replace("_", " ")
        Dim empresa As String = Convert.ToString(cboEmpresa.SelectedItem)
        Dim plan As String = Convert.ToString(cboPlan.SelectedItem)
        Dim estatus As String = Convert.ToString(cboEstatus.SelectedItem)

        filtrados = universo.Where(Function(p)
                                    If texto <> "" AndAlso
                                       Not LectorExcel.Normalizar(p.Socio).Replace("_", " ").Contains(texto) AndAlso
                                       Not p.NumSocio.Contains(texto) Then Return False
                                    If empresa <> TODAS AndAlso empresa <> "" AndAlso p.Empresa <> empresa Then Return False
                                    If plan <> TODOS AndAlso plan <> "" AndAlso p.PlanPagos <> plan Then Return False
                                    If estatus <> TODOS AndAlso estatus <> "" AndAlso p.Estatus(corte) <> estatus Then Return False
                                    Return True
                                End Function).ToList()

        LlenarCartera(corte)
        LlenarEmpresas(corte)
        ActualizarIndicadores(corte)
    End Sub

    Private Sub LlenarCartera(corte As Date)
        Dim numerico As Boolean = filtrados.All(Function(p)
                                                    Dim n As Long
                                                    Return Long.TryParse(p.NumSocio, n)
                                                End Function)
        Dim t As New DataTable()
        t.Columns.Add("Idx", GetType(Integer))
        t.Columns.Add("No. socio", If(numerico, GetType(Long), GetType(String)))
        t.Columns.Add("Socio", GetType(String))
        t.Columns.Add("Empresa", GetType(String))
        t.Columns.Add("Fecha otorg.", GetType(Date))
        t.Columns.Add("Plan", GetType(String))
        t.Columns.Add("Plazo", GetType(Integer))
        t.Columns.Add("Pagos hechos", GetType(Integer))
        t.Columns.Add("Pagos pend.", GetType(Integer))
        t.Columns.Add("Monto otorgado", GetType(Decimal))
        t.Columns.Add("Saldo pendiente", GetType(Decimal))
        t.Columns.Add("% Avance", GetType(Double))
        t.Columns.Add("Abono prom. restante", GetType(Decimal))
        t.Columns.Add("Próx. pago (est.)", GetType(Date))
        t.Columns.Add("Atraso (est.)", GetType(Integer))
        t.Columns.Add("Estatus", GetType(String))

        For i As Integer = 0 To filtrados.Count - 1
            Dim p As Prestamo = filtrados(i)
            Dim prox As Date? = p.ProximoPagoEstimado()
            Dim r As DataRow = t.NewRow()
            r("Idx") = i
            r("No. socio") = If(numerico, CObj(Long.Parse(p.NumSocio)), CObj(p.NumSocio))
            r("Socio") = p.Socio
            r("Empresa") = p.Empresa
            r("Fecha otorg.") = p.FechaOtorgamiento
            r("Plan") = p.PlanPagos
            r("Plazo") = p.Plazo
            r("Pagos hechos") = p.PagosRealizados()
            r("Pagos pend.") = p.PagosPendientes
            r("Monto otorgado") = p.MontoOtorgado
            r("Saldo pendiente") = p.SaldoPendiente
            r("% Avance") = p.Avance()
            r("Abono prom. restante") = p.AbonoPromedioRestante()
            If prox.HasValue Then r("Próx. pago (est.)") = prox.Value
            r("Atraso (est.)") = p.AtrasoEstimado(corte)
            r("Estatus") = p.Estatus(corte)
            t.Rows.Add(r)
        Next

        ' Conservar el orden elegido por el usuario
        Dim ordenCol As String = Nothing
        Dim ordenDir As System.ComponentModel.ListSortDirection = System.ComponentModel.ListSortDirection.Ascending
        If gridCartera.SortedColumn IsNot Nothing Then
            ordenCol = gridCartera.SortedColumn.Name
            ordenDir = If(gridCartera.SortOrder = SortOrder.Descending,
                          System.ComponentModel.ListSortDirection.Descending,
                          System.ComponentModel.ListSortDirection.Ascending)
        End If

        gridCartera.DataSource = t
        gridCartera.Columns("Idx").Visible = False
        Dim centro As DataGridViewContentAlignment = DataGridViewContentAlignment.MiddleCenter
        Dim izq As DataGridViewContentAlignment = DataGridViewContentAlignment.MiddleLeft
        Tema.FormatearColumna(gridCartera, "No. socio", "", centro, 55)
        Tema.FormatearColumna(gridCartera, "Socio", "", izq, 165)
        Tema.FormatearColumna(gridCartera, "Empresa", "", izq, 150)
        Tema.FormatearColumna(gridCartera, "Fecha otorg.", "dd/MM/yyyy", centro, 70)
        Tema.FormatearColumna(gridCartera, "Plan", "", centro, 82)
        Tema.FormatearColumna(gridCartera, "Plazo", "N0", centro, 42)
        Tema.FormatearColumna(gridCartera, "Pagos hechos", "N0", centro, 50)
        Tema.FormatearColumna(gridCartera, "Pagos pend.", "N0", centro, 50)
        Tema.FormatearColumna(gridCartera, "Monto otorgado", "C2", , 80)
        Tema.FormatearColumna(gridCartera, "Saldo pendiente", "C2", , 80)
        Tema.FormatearColumna(gridCartera, "% Avance", "P0", centro, 70)
        Tema.FormatearColumna(gridCartera, "Abono prom. restante", "C2", , 75)
        gridCartera.Columns("Abono prom. restante").HeaderText = "Abono prom."
        gridCartera.Columns("Abono prom. restante").ToolTipText = "Saldo pendiente (con intereses) entre pagos pendientes."
        Tema.FormatearColumna(gridCartera, "Próx. pago (est.)", "dd/MM/yyyy", centro, 70)
        Tema.FormatearColumna(gridCartera, "Atraso (est.)", "N0", centro, 50)
        Tema.FormatearColumna(gridCartera, "Estatus", "", centro, 108)
        gridCartera.Columns("Atraso (est.)").ToolTipText =
            "Pagos que, según el plan y la fecha de corte, ya debieron hacerse y no se reflejan como realizados."

        If ordenCol IsNot Nothing AndAlso gridCartera.Columns.Contains(ordenCol) Then
            gridCartera.Sort(gridCartera.Columns(ordenCol), ordenDir)
        End If
    End Sub

    Private Sub LlenarEmpresas(corte As Date)
        Dim t As New DataTable()
        t.Columns.Add("Empresa", GetType(String))
        t.Columns.Add("Préstamos", GetType(Integer))
        t.Columns.Add("Socios", GetType(Integer))
        t.Columns.Add("Monto otorgado", GetType(Decimal))
        t.Columns.Add("Saldo pendiente", GetType(Decimal))
        t.Columns.Add("Pagos hechos", GetType(Integer))
        t.Columns.Add("% Avance pagos", GetType(Double))
        t.Columns.Add("Con atraso est.", GetType(Integer))
        t.Columns.Add("% de la cartera", GetType(Double))

        Dim saldoTotal As Decimal = filtrados.Sum(Function(p) p.SaldoPendiente)
        For Each g As IGrouping(Of String, Prestamo) In filtrados.GroupBy(Function(p) p.Empresa).OrderByDescending(Function(x) x.Sum(Function(p) p.SaldoPendiente))
            Dim monto As Decimal = g.Sum(Function(p) p.MontoOtorgado)
            Dim saldo As Decimal = g.Sum(Function(p) p.SaldoPendiente)
            t.Rows.Add(g.Key, g.Count(), g.Select(Function(p) p.NumSocio).Distinct().Count(), monto, saldo,
                       g.Sum(Function(p) p.PagosRealizados()), Cartera.AvancePagos(g),
                       g.Count(Function(p) p.Estatus(corte) = EstatusPrestamo.Atraso),
                       If(saldoTotal > 0, CDbl(saldo / saldoTotal), 0.0))
        Next
        gridEmpresas.DataSource = t
        Dim centro As DataGridViewContentAlignment = DataGridViewContentAlignment.MiddleCenter
        Tema.FormatearColumna(gridEmpresas, "Empresa", "", DataGridViewContentAlignment.MiddleLeft, 220)
        Tema.FormatearColumna(gridEmpresas, "Préstamos", "N0", centro, 60)
        Tema.FormatearColumna(gridEmpresas, "Socios", "N0", centro, 60)
        Tema.FormatearColumna(gridEmpresas, "Monto otorgado", "C2", , 100)
        Tema.FormatearColumna(gridEmpresas, "Saldo pendiente", "C2", , 100)
        Tema.FormatearColumna(gridEmpresas, "Pagos hechos", "N0", centro, 70)
        Tema.FormatearColumna(gridEmpresas, "% Avance pagos", "P0", centro, 90)
        Tema.FormatearColumna(gridEmpresas, "Con atraso est.", "N0", centro, 70)
        Tema.FormatearColumna(gridEmpresas, "% de la cartera", "P1", centro, 70)
    End Sub

    Private Sub ActualizarIndicadores(corte As Date)
        Dim monto As Decimal = filtrados.Sum(Function(p) p.MontoOtorgado)
        Dim saldo As Decimal = filtrados.Sum(Function(p) p.SaldoPendiente)
        Dim atrasos As Integer = filtrados.Where(Function(p) p.Estatus(corte) = EstatusPrestamo.Atraso).Count()

        kpiPrestamos.Text = filtrados.Count.ToString("N0", Tema.Cultura)
        kpiSocios.Text = filtrados.Select(Function(p) p.NumSocio).Distinct().Count().ToString("N0", Tema.Cultura)
        kpiOtorgado.Text = Tema.Moneda(monto)
        kpiSaldo.Text = Tema.Moneda(saldo)
        kpiRecuperado.Text = Cartera.AvancePagos(filtrados).ToString("P1", Tema.Cultura)
        kpiAtraso.Text = atrasos.ToString("N0", Tema.Cultura)

        Dim total As Integer = If(carga Is Nothing, 0, carga.Prestamos.Count)
        lblEstado.Text = "Mostrando " & filtrados.Count & " de " & total & " préstamos   ·   Saldo filtrado: " &
                         Tema.Moneda(saldo) & "   ·   Doble clic en un préstamo para ver el estado de cuenta del socio"
    End Sub

    Private Sub FormatoCartera(sender As Object, e As DataGridViewCellFormattingEventArgs)
        If e.RowIndex < 0 Then Return
        Dim nombre As String = gridCartera.Columns(e.ColumnIndex).Name
        If nombre = "Estatus" Then
            Select Case Convert.ToString(e.Value)
                Case EstatusPrestamo.Atraso
                    e.CellStyle.ForeColor = Tema.Rojo
                    e.CellStyle.Font = fuenteNegrita
                Case EstatusPrestamo.PorLiquidar
                    e.CellStyle.ForeColor = Tema.VerdeOscuro
                    e.CellStyle.Font = fuenteNegrita
                Case EstatusPrestamo.Liquidado
                    e.CellStyle.ForeColor = Tema.TextoSuave
                Case Else
                    e.CellStyle.ForeColor = Tema.Azul
            End Select
        ElseIf nombre = "Atraso (est.)" Then
            If e.Value IsNot Nothing AndAlso Not Convert.IsDBNull(e.Value) AndAlso
               Convert.ToInt32(e.Value) >= EstatusPrestamo.ToleranciaAtraso Then
                e.CellStyle.ForeColor = Tema.Rojo
            End If
        ElseIf nombre = "Saldo pendiente" Then
            e.CellStyle.Font = fuenteNegrita
            e.CellStyle.ForeColor = Tema.Azul
        End If
        e.CellStyle.SelectionForeColor = e.CellStyle.ForeColor
    End Sub

    ' =========================================================================
    '  Acciones
    ' =========================================================================
    Private Function PrestamoSeleccionado() As Prestamo
        If gridCartera.CurrentRow Is Nothing Then Return Nothing
        Dim drv As DataRowView = TryCast(gridCartera.CurrentRow.DataBoundItem, DataRowView)
        If drv Is Nothing Then Return Nothing
        Dim i As Integer = CInt(drv("Idx"))
        If i < 0 OrElse i >= filtrados.Count Then Return Nothing
        Return filtrados(i)
    End Function

    Private Sub AbrirEstadoCuenta()
        Dim p As Prestamo = PrestamoSeleccionado()
        If p Is Nothing Then
            MessageBox.Show(Me, "Seleccione un préstamo de la pestaña ""Cartera de préstamos"".", "Estado de cuenta",
                            MessageBoxButtons.OK, MessageBoxIcon.Information)
            Return
        End If
        Dim delSocio As List(Of Prestamo) = carga.Prestamos.Where(Function(x) x.NumSocio = p.NumSocio).ToList()
        Using f As New FrmEstadoCuenta(delSocio, p, dtpCorte.Value.Date)
            f.ShowDialog(Me)
        End Using
    End Sub

    Private Sub FiltrarPorEmpresa(sender As Object, e As DataGridViewCellEventArgs)
        If e.RowIndex < 0 Then Return
        Dim emp As String = Convert.ToString(gridEmpresas.Rows(e.RowIndex).Cells("Empresa").Value)
        Dim i As Integer = cboEmpresa.Items.IndexOf(emp)
        If i >= 0 Then cboEmpresa.SelectedIndex = i
        tabs.SelectedIndex = 0
    End Sub

    Private Sub Exportar(sender As Object, e As EventArgs)
        Dim g As DataGridView = If(tabs.SelectedIndex = 0, gridCartera, gridEmpresas)
        Dim nombre As String = If(tabs.SelectedIndex = 0, "cartera_", "resumen_empresas_") &
                               DateTime.Now.ToString("yyyyMMdd") & ".csv"
        Try
            If Tema.GuardarCsv(Me, nombre, Tema.GridACsv(g)) Then
                Repositorio.Bitacora("Exportación CSV: " & nombre & " (" & g.Rows.Count & " filas)")
            End If
        Catch ex As Exception
            MessageBox.Show(Me, "No se pudo exportar: " & ex.Message, "Error", MessageBoxButtons.OK, MessageBoxIcon.Error)
        End Try
    End Sub

    ''' <summary>Pregunta a qué fecha corresponde la información (para estimar atrasos).</summary>
    Private Function PedirFechaCorte() As Date?
        Using f As New Form()
            f.Text = "Fecha de la información"
            f.Icon = Tema.Icono()
            f.FormBorderStyle = FormBorderStyle.FixedDialog
            f.MaximizeBox = False
            f.MinimizeBox = False
            f.StartPosition = FormStartPosition.CenterParent
            f.BackColor = Color.White
            f.Font = Tema.Fuente(9.75F)
            f.ClientSize = New Size(400, 180)

            Dim l As New Label() With {
                .Text = "¿A qué fecha corresponde la información del Excel (fecha de corte del reporte)? " &
                        "Se usa para estimar los pagos atrasados.",
                .Location = New Point(20, 16), .Size = New Size(360, 44)}
            Dim dtp As New DateTimePicker() With {.Format = DateTimePickerFormat.Long, .Location = New Point(20, 70),
                                                  .Width = 260, .Value = DateTime.Today}
            Dim ok As Button = Tema.CrearBoton("Aceptar", Tema.Verde, 130)
            ok.Location = New Point(20, 124)
            ok.DialogResult = DialogResult.OK
            Dim cancelar As Button = Tema.CrearBotonSecundario("Cancelar", 130)
            cancelar.Location = New Point(162, 124)
            cancelar.DialogResult = DialogResult.Cancel
            f.Controls.AddRange(New Control() {l, dtp, ok, cancelar})
            f.AcceptButton = ok
            f.CancelButton = cancelar
            If f.ShowDialog(Me) <> DialogResult.OK Then Return Nothing
            Return dtp.Value.Date
        End Using
    End Function

    Private Sub CargarExcel(sender As Object, e As EventArgs)
        Dim ruta As String
        Using dlg As New OpenFileDialog()
            dlg.Title = "Seleccione el archivo de préstamos"
            dlg.Filter = "Libro de Excel (*.xlsx)|*.xlsx"
            If dlg.ShowDialog(Me) <> DialogResult.OK Then Return
            ruta = dlg.FileName
        End Using

        Dim res As ResultadoLectura
        Cursor = Cursors.WaitCursor
        Try
            res = LectorExcel.LeerPrestamos(ruta)
        Catch ex As InvalidDataException
            MessageBox.Show(Me, "El archivo no es un Excel .xlsx válido." & Environment.NewLine & ex.Message,
                            "Cargar Excel", MessageBoxButtons.OK, MessageBoxIcon.Error)
            Return
        Catch ex As Exception
            MessageBox.Show(Me, "No se pudo leer el archivo: " & ex.Message, "Cargar Excel",
                            MessageBoxButtons.OK, MessageBoxIcon.Error)
            Return
        Finally
            Cursor = Cursors.Default
        End Try

        Dim errores As String = ""
        If res.Errores.Count > 0 Then
            errores = Environment.NewLine & Environment.NewLine & "Filas con problemas (" & res.Errores.Count & "):" &
                      Environment.NewLine & String.Join(Environment.NewLine, res.Errores.Take(12))
            If res.Errores.Count > 12 Then errores &= Environment.NewLine & "... y " & (res.Errores.Count - 12) & " más."
        End If

        If res.Prestamos.Count = 0 Then
            MessageBox.Show(Me, "No se encontraron préstamos válidos en el archivo." & errores, "Cargar Excel",
                            MessageBoxButtons.OK, MessageBoxIcon.Warning)
            Return
        End If

        Dim resumen As String =
            "Archivo: " & Path.GetFileName(ruta) & Environment.NewLine &
            "Préstamos válidos: " & res.Prestamos.Count & " de " & res.FilasLeidas & " filas" & Environment.NewLine &
            "Socios: " & res.Prestamos.Select(Function(p) p.NumSocio).Distinct().Count() & Environment.NewLine &
            "Monto otorgado: " & Tema.Moneda(res.Prestamos.Sum(Function(p) p.MontoOtorgado)) & Environment.NewLine &
            "Saldo pendiente: " & Tema.Moneda(res.Prestamos.Sum(Function(p) p.SaldoPendiente)) &
            errores & Environment.NewLine & Environment.NewLine &
            "¿Desea reemplazar la información actual con este archivo?"

        If MessageBox.Show(Me, resumen, "Confirmar carga", MessageBoxButtons.YesNo,
                           If(res.Errores.Count > 0, MessageBoxIcon.Warning, MessageBoxIcon.Question)) <> DialogResult.Yes Then
            Return
        End If

        Dim corte As Date? = PedirFechaCorte()
        If Not corte.HasValue Then Return

        Dim nueva As New CargaPrestamos() With {
            .FechaCarga = DateTime.Now, .FechaCorte = corte.Value, .Usuario = Sesion.UsuarioActual.Nombre,
            .Archivo = Path.GetFileName(ruta), .Prestamos = res.Prestamos}
        Try
            Repositorio.GuardarPrestamos(nueva)
        Catch ex As Exception
            MessageBox.Show(Me, "No se pudo guardar la información: " & ex.Message, "Error",
                            MessageBoxButtons.OK, MessageBoxIcon.Error)
            Return
        End Try
        Repositorio.Bitacora("Carga de Excel " & nueva.Archivo & ": " & res.Prestamos.Count & " préstamos, " &
                             res.Errores.Count & " filas con error")
        carga = nueva
        MostrarCarga()
    End Sub

End Class
