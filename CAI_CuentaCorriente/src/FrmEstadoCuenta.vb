' ============================================================================
'  FrmEstadoCuenta.vb : estado de cuenta de un socio
'  Muestra sus préstamos y el calendario estimado de pagos del préstamo elegido.
' ============================================================================
Imports System
Imports System.Collections.Generic
Imports System.Data
Imports System.Drawing
Imports System.Linq
Imports System.Text
Imports System.Windows.Forms

Public Class FrmEstadoCuenta
    Inherits Form

    Private ReadOnly prestamos As List(Of Prestamo)
    Private ReadOnly corte As Date
    Private ReadOnly gridPrestamos As New DataGridView()
    Private ReadOnly gridCalendario As New DataGridView()
    Private ReadOnly lblCalendario As New Label()
    Private ReadOnly fuenteNegrita As Font = Tema.Fuente(9.0F, FontStyle.Bold)

    Public Sub New(prestamosSocio As List(Of Prestamo), seleccionado As Prestamo, fechaCorte As Date)
        prestamos = prestamosSocio.OrderByDescending(Function(p) p.FechaOtorgamiento).ToList()
        corte = fechaCorte
        Dim socio As Prestamo = prestamos(0)

        Text = "Estado de cuenta - " & socio.Socio
        Icon = Tema.Icono()
        StartPosition = FormStartPosition.CenterParent
        Size = New Size(1180, 780)
        MinimumSize = New Size(950, 620)
        BackColor = Tema.Fondo
        Font = Tema.Fuente(9.5F)

        Dim raiz As New TableLayoutPanel() With {.Dock = DockStyle.Fill, .ColumnCount = 1, .RowCount = 7}
        raiz.RowStyles.Add(New RowStyle(SizeType.Absolute, 78))    ' encabezado azul
        raiz.RowStyles.Add(New RowStyle(SizeType.Absolute, 5))     ' línea verde
        raiz.RowStyles.Add(New RowStyle(SizeType.Absolute, 92))    ' tarjetas
        raiz.RowStyles.Add(New RowStyle(SizeType.Percent, 38))     ' préstamos
        raiz.RowStyles.Add(New RowStyle(SizeType.Absolute, 30))    ' título calendario
        raiz.RowStyles.Add(New RowStyle(SizeType.Percent, 62))     ' calendario
        raiz.RowStyles.Add(New RowStyle(SizeType.Absolute, 64))    ' nota y botones

        ' --- Encabezado --------------------------------------------------------
        Dim enc As New Panel() With {.Dock = DockStyle.Fill, .BackColor = Tema.Azul, .Margin = Padding.Empty}
        Dim emblema As New PictureBox() With {.Image = Tema.Imagen("emblema.png"), .SizeMode = PictureBoxSizeMode.Zoom,
                                              .BackColor = Color.White, .Location = New Point(16, 11), .Size = New Size(56, 56)}
        Dim lblNombre As New Label() With {.Text = socio.Socio, .AutoSize = True, .ForeColor = Color.White,
                                           .Font = Tema.Fuente(16.0F, FontStyle.Bold), .Location = New Point(84, 8)}
        Dim lblDatos As New Label() With {.AutoSize = True, .ForeColor = Color.FromArgb(220, 232, 245),
                                          .Location = New Point(87, 44),
                                          .Text = "Socio No. " & socio.NumSocio & "   ·   " & socio.Empresa &
                                                  "   ·   Fecha de corte: " & corte.ToString("dd/MM/yyyy")}
        enc.Controls.AddRange(New Control() {emblema, lblNombre, lblDatos})
        raiz.Controls.Add(enc, 0, 0)
        raiz.Controls.Add(New Panel() With {.Dock = DockStyle.Fill, .BackColor = Tema.Verde, .Margin = Padding.Empty}, 0, 1)

        ' --- Tarjetas ------------------------------------------------------------
        Dim kPrest, kOtorg, kSaldo, kRecup, kAbono As Label
        kPrest = Nothing : kOtorg = Nothing : kSaldo = Nothing : kRecup = Nothing : kAbono = Nothing
        Dim tarjetas As New TableLayoutPanel() With {.Dock = DockStyle.Fill, .ColumnCount = 5, .RowCount = 1,
                                                     .Padding = New Padding(16, 10, 4, 8), .Margin = Padding.Empty}
        For i As Integer = 1 To 5
            tarjetas.ColumnStyles.Add(New ColumnStyle(SizeType.Percent, 20))
        Next
        tarjetas.Controls.Add(Tema.CrearTarjeta("Préstamos", Tema.Azul, kPrest), 0, 0)
        tarjetas.Controls.Add(Tema.CrearTarjeta("Total otorgado", Tema.Verde, kOtorg), 1, 0)
        tarjetas.Controls.Add(Tema.CrearTarjeta("Saldo pendiente", Tema.Verde, kSaldo), 2, 0)
        tarjetas.Controls.Add(Tema.CrearTarjeta("Pagos realizados", Tema.Verde, kRecup), 3, 0)
        tarjetas.Controls.Add(Tema.CrearTarjeta("Abono prom. restante", Tema.Azul, kAbono), 4, 0)
        kPrest.Text = prestamos.Count.ToString()
        kOtorg.Text = Tema.Moneda(prestamos.Sum(Function(p) p.MontoOtorgado))
        kSaldo.Text = Tema.Moneda(prestamos.Sum(Function(p) p.SaldoPendiente))
        kRecup.Text = prestamos.Sum(Function(p) p.PagosRealizados()) & " de " & prestamos.Sum(Function(p) p.Plazo) &
                      "  (" & Cartera.AvancePagos(prestamos).ToString("P0", Tema.Cultura) & ")"
        kRecup.Font = Tema.Fuente(14.0F, FontStyle.Bold)
        kAbono.Text = Tema.Moneda(prestamos.Sum(Function(p) p.AbonoPromedioRestante()))
        raiz.Controls.Add(tarjetas, 0, 2)

        ' --- Préstamos del socio -------------------------------------------------
        Tema.EstilizarGrid(gridPrestamos)
        Tema.EstilizarGrid(gridCalendario)
        Tema.AgregarBarraAvance(gridPrestamos, "% Avance")
        raiz.Controls.Add(Envolver(gridPrestamos, New Padding(16, 4, 16, 4)), 0, 3)

        lblCalendario.Dock = DockStyle.Fill
        lblCalendario.Font = Tema.Fuente(10.5F, FontStyle.Bold)
        lblCalendario.ForeColor = Tema.Azul
        lblCalendario.TextAlign = ContentAlignment.BottomLeft
        lblCalendario.Padding = New Padding(16, 0, 0, 2)
        raiz.Controls.Add(lblCalendario, 0, 4)
        raiz.Controls.Add(Envolver(gridCalendario, New Padding(16, 4, 16, 4)), 0, 5)

        ' --- Nota y botones --------------------------------------------------------
        Dim pie As New TableLayoutPanel() With {.Dock = DockStyle.Fill, .ColumnCount = 2, .RowCount = 1,
                                                .Padding = New Padding(16, 8, 16, 8), .Margin = Padding.Empty}
        pie.ColumnStyles.Add(New ColumnStyle(SizeType.Percent, 100))
        pie.ColumnStyles.Add(New ColumnStyle(SizeType.AutoSize))
        Dim nota As New Label() With {
            .Dock = DockStyle.Fill, .ForeColor = Tema.TextoSuave, .Font = Tema.Fuente(8.5F, FontStyle.Italic),
            .Text = "Fechas y abonos estimados a partir de la fecha de otorgamiento, el plazo y el plan de pagos. " &
                    "El abono estimado reparte el saldo pendiente (incluye intereses) entre los pagos que faltan. " &
                    "No sustituye el estado de cuenta oficial."}
        Dim botones As New FlowLayoutPanel() With {.AutoSize = True, .WrapContents = False, .Margin = Padding.Empty}
        Dim btnExportar As Button = Tema.CrearBoton("Exportar a CSV", Tema.Verde, 150)
        Dim btnCerrar As Button = Tema.CrearBotonSecundario("Cerrar", 110)
        btnCerrar.DialogResult = DialogResult.Cancel
        btnCerrar.Margin = Padding.Empty
        botones.Controls.Add(btnExportar)
        botones.Controls.Add(btnCerrar)
        pie.Controls.Add(nota, 0, 0)
        pie.Controls.Add(botones, 1, 0)
        raiz.Controls.Add(pie, 0, 6)
        CancelButton = btnCerrar

        Controls.Add(raiz)

        AddHandler btnExportar.Click, AddressOf Exportar
        AddHandler gridPrestamos.SelectionChanged, Sub() MostrarCalendario()
        AddHandler gridCalendario.CellFormatting, AddressOf FormatoCalendario

        LlenarPrestamos()
        ' Seleccionar el préstamo desde el que se abrió la ventana
        Dim idx As Integer = prestamos.IndexOf(seleccionado)
        AddHandler Shown, Sub()
                              If idx >= 0 AndAlso idx < gridPrestamos.Rows.Count Then
                                  gridPrestamos.CurrentCell = gridPrestamos.Rows(idx).Cells(1)
                              End If
                              MostrarCalendario()
                          End Sub
    End Sub

    Private Function Envolver(c As Control, relleno As Padding) As Control
        Dim p As New Panel() With {.Dock = DockStyle.Fill, .Padding = relleno, .Margin = Padding.Empty}
        p.Controls.Add(c)
        Return p
    End Function

    Private Sub LlenarPrestamos()
        Dim t As New DataTable()
        t.Columns.Add("Idx", GetType(Integer))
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
        t.Columns.Add("Último pago (est.)", GetType(Date))
        t.Columns.Add("Estatus", GetType(String))
        For i As Integer = 0 To prestamos.Count - 1
            Dim p As Prestamo = prestamos(i)
            Dim r As DataRow = t.NewRow()
            r("Idx") = i
            r("Fecha otorg.") = p.FechaOtorgamiento
            r("Plan") = p.PlanPagos
            r("Plazo") = p.Plazo
            r("Pagos hechos") = p.PagosRealizados()
            r("Pagos pend.") = p.PagosPendientes
            r("Monto otorgado") = p.MontoOtorgado
            r("Saldo pendiente") = p.SaldoPendiente
            r("% Avance") = p.Avance()
            r("Abono prom. restante") = p.AbonoPromedioRestante()
            Dim prox As Date? = p.ProximoPagoEstimado()
            If prox.HasValue Then r("Próx. pago (est.)") = prox.Value
            If p.Plazo > 0 Then r("Último pago (est.)") = p.FechaPago(p.Plazo)
            r("Estatus") = p.Estatus(corte)
            t.Rows.Add(r)
        Next
        gridPrestamos.DataSource = t
        gridPrestamos.Columns("Idx").Visible = False
        Dim centro As DataGridViewContentAlignment = DataGridViewContentAlignment.MiddleCenter
        For Each n As String In New String() {"Fecha otorg.", "Próx. pago (est.)", "Último pago (est.)"}
            Tema.FormatearColumna(gridPrestamos, n, "dd/MM/yyyy", centro, 80)
        Next
        For Each n As String In New String() {"Plan", "Plazo", "Pagos hechos", "Pagos pend.", "Estatus"}
            Tema.FormatearColumna(gridPrestamos, n, "", centro, 65)
        Next
        For Each n As String In New String() {"Monto otorgado", "Saldo pendiente", "Abono prom. restante"}
            Tema.FormatearColumna(gridPrestamos, n, "C2", , 90)
        Next
        Tema.FormatearColumna(gridPrestamos, "% Avance", "P0", centro, 80)
        Tema.FormatearColumna(gridPrestamos, "Plan", "", centro, 85)
        Tema.FormatearColumna(gridPrestamos, "Estatus", "", centro, 110)
        For Each c As DataGridViewColumn In gridPrestamos.Columns
            c.SortMode = DataGridViewColumnSortMode.NotSortable   ' el índice de fila = índice en la lista
        Next
    End Sub

    Private Function PrestamoActual() As Prestamo
        If gridPrestamos.CurrentRow Is Nothing Then Return Nothing
        Dim drv As DataRowView = TryCast(gridPrestamos.CurrentRow.DataBoundItem, DataRowView)
        If drv Is Nothing Then Return Nothing
        Return prestamos(CInt(drv("Idx")))
    End Function

    ''' <summary>Calendario de pagos estimado del préstamo seleccionado.</summary>
    Private Sub MostrarCalendario()
        Dim p As Prestamo = PrestamoActual()
        If p Is Nothing Then Return
        lblCalendario.Text = "Calendario estimado de pagos - préstamo del " & p.FechaOtorgamiento.ToString("dd/MM/yyyy") &
                             " por " & Tema.Moneda(p.MontoOtorgado) & " (" & p.Plazo & " pagos " &
                             p.PlanPagos.ToLowerInvariant() & "es)"

        Dim t As New DataTable()
        t.Columns.Add("No. pago", GetType(Integer))
        t.Columns.Add("Fecha estimada", GetType(Date))
        t.Columns.Add("Estado", GetType(String))
        t.Columns.Add("Abono estimado", GetType(Decimal))
        t.Columns.Add("Saldo estimado después del pago", GetType(Decimal))

        Dim hechos As Integer = p.PagosRealizados()
        Dim saldo As Decimal = p.SaldoPendiente
        Dim abono As Decimal = p.AbonoPromedioRestante()
        For k As Integer = 1 To p.Plazo
            Dim r As DataRow = t.NewRow()
            Dim fecha As Date = p.FechaPago(k)
            r("No. pago") = k
            r("Fecha estimada") = fecha
            If k <= hechos Then
                r("Estado") = "Pagado"
            Else
                Dim esUltimo As Boolean = (k = p.Plazo)
                Dim monto As Decimal = If(esUltimo, saldo, Math.Min(abono, saldo))
                saldo -= monto
                r("Estado") = If(fecha <= corte, "Vencido (est.)", "Pendiente")
                r("Abono estimado") = monto
                r("Saldo estimado después del pago") = saldo
            End If
            t.Rows.Add(r)
        Next
        gridCalendario.DataSource = t
        Dim centro As DataGridViewContentAlignment = DataGridViewContentAlignment.MiddleCenter
        Tema.FormatearColumna(gridCalendario, "No. pago", "", centro, 60)
        Tema.FormatearColumna(gridCalendario, "Fecha estimada", "dd/MM/yyyy", centro, 100)
        Tema.FormatearColumna(gridCalendario, "Estado", "", centro, 100)
        Tema.FormatearColumna(gridCalendario, "Abono estimado", "C2", , 100)
        Tema.FormatearColumna(gridCalendario, "Saldo estimado después del pago", "C2", , 140)

        ' Llevar la vista al primer pago pendiente
        If hechos < gridCalendario.Rows.Count AndAlso hechos >= 0 Then
            gridCalendario.FirstDisplayedScrollingRowIndex = Math.Max(0, hechos - 2)
            gridCalendario.ClearSelection()
            gridCalendario.Rows(hechos).Selected = True
        End If
    End Sub

    Private Sub FormatoCalendario(sender As Object, e As DataGridViewCellFormattingEventArgs)
        If e.RowIndex < 0 OrElse gridCalendario.Columns(e.ColumnIndex).Name <> "Estado" Then Return
        Select Case Convert.ToString(e.Value)
            Case "Pagado"
                e.CellStyle.ForeColor = Tema.VerdeOscuro
                e.CellStyle.Font = fuenteNegrita
            Case "Vencido (est.)"
                e.CellStyle.ForeColor = Tema.Rojo
                e.CellStyle.Font = fuenteNegrita
            Case Else
                e.CellStyle.ForeColor = Tema.Azul
        End Select
        e.CellStyle.SelectionForeColor = e.CellStyle.ForeColor
    End Sub

    Private Sub Exportar(sender As Object, e As EventArgs)
        Dim p0 As Prestamo = prestamos(0)
        Dim sb As New StringBuilder()
        sb.AppendLine("ESTADO DE CUENTA - CAI FUTURO ACTIVO A.C.")
        sb.AppendLine("Socio," & Tema.CampoCsv(p0.Socio))
        sb.AppendLine("No. socio," & Tema.CampoCsv(p0.NumSocio))
        sb.AppendLine("Empresa," & Tema.CampoCsv(p0.Empresa))
        sb.AppendLine("Fecha de corte," & corte.ToString("dd/MM/yyyy"))
        sb.AppendLine()
        sb.AppendLine("PRESTAMOS")
        sb.Append(Tema.GridACsv(gridPrestamos))
        sb.AppendLine()
        sb.AppendLine(Tema.CampoCsv(lblCalendario.Text))
        sb.Append(Tema.GridACsv(gridCalendario))
        sb.AppendLine()
        sb.AppendLine("Nota: fechas y abonos estimados; no sustituye el estado de cuenta oficial.")
        Try
            If Tema.GuardarCsv(Me, "estado_cuenta_" & p0.NumSocio & "_" & DateTime.Now.ToString("yyyyMMdd") & ".csv",
                               sb.ToString()) Then
                Repositorio.Bitacora("Exportación de estado de cuenta del socio " & p0.NumSocio)
            End If
        Catch ex As Exception
            MessageBox.Show(Me, "No se pudo exportar: " & ex.Message, "Error", MessageBoxButtons.OK, MessageBoxIcon.Error)
        End Try
    End Sub

End Class
