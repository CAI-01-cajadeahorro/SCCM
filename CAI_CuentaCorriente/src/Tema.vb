' ============================================================================
'  CAI Futuro Activo A.C. - Sistema de Cuenta Corriente
'  Tema.vb : colores institucionales, fuentes y utilidades visuales
' ============================================================================
Imports System
Imports System.Drawing
Imports System.Globalization
Imports System.IO
Imports System.Reflection
Imports System.Text
Imports System.Windows.Forms

Public Module Tema

    ' --- Colores institucionales (tomados del logotipo) ---------------------
    Public ReadOnly Azul As Color = Color.FromArgb(21, 87, 138)          ' #15578A
    Public ReadOnly AzulOscuro As Color = Color.FromArgb(13, 60, 97)     ' #0D3C61
    Public ReadOnly AzulClaro As Color = Color.FromArgb(234, 241, 248)   ' #EAF1F8
    Public ReadOnly Verde As Color = Color.FromArgb(141, 183, 65)        ' #8DB741
    Public ReadOnly VerdeOscuro As Color = Color.FromArgb(98, 135, 35)   ' #628723
    Public ReadOnly VerdeClaro As Color = Color.FromArgb(241, 247, 231)  ' #F1F7E7

    ' --- Colores de apoyo ----------------------------------------------------
    Public ReadOnly Fondo As Color = Color.FromArgb(244, 247, 250)
    Public ReadOnly Texto As Color = Color.FromArgb(33, 37, 41)
    Public ReadOnly TextoSuave As Color = Color.FromArgb(105, 115, 125)
    Public ReadOnly Borde As Color = Color.FromArgb(218, 225, 232)
    Public ReadOnly Rojo As Color = Color.FromArgb(192, 57, 43)
    Public ReadOnly Ambar As Color = Color.FromArgb(214, 137, 16)

    Public ReadOnly Cultura As CultureInfo = New CultureInfo("es-MX")
    Private ReadOnly FuenteBarra As Font = New Font("Segoe UI", 8.25F, FontStyle.Bold)

    Public Function Fuente(tamano As Single, Optional estilo As FontStyle = FontStyle.Regular) As Font
        Return New Font("Segoe UI", tamano, estilo)
    End Function

    Public Function Moneda(valor As Decimal) As String
        Return valor.ToString("C2", Cultura)
    End Function

    ' --- Recursos incrustados en el ejecutable -------------------------------
    Public Function Imagen(nombre As String) As Image
        Dim s As Stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(nombre)
        If s Is Nothing Then Return Nothing
        Return Image.FromStream(s)
    End Function

    Public Function Icono() As Icon
        Dim s As Stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("app.ico")
        If s Is Nothing Then Return SystemIcons.Application
        Return New Icon(s)
    End Function

    ' --- Controles con estilo ------------------------------------------------
    Public Function CrearBoton(texto As String, colorFondo As Color, Optional ancho As Integer = 150) As Button
        Dim b As New Button()
        b.Text = texto
        b.FlatStyle = FlatStyle.Flat
        b.FlatAppearance.BorderSize = 0
        b.FlatAppearance.MouseOverBackColor = ControlPaint.Dark(colorFondo, 0.1F)
        b.BackColor = colorFondo
        b.ForeColor = Color.White
        b.Font = Fuente(9.75F, FontStyle.Bold)
        b.Size = New Size(ancho, 34)
        b.Cursor = Cursors.Hand
        b.Margin = New Padding(0, 0, 8, 0)
        b.UseVisualStyleBackColor = False
        Return b
    End Function

    Public Function CrearBotonSecundario(texto As String, Optional ancho As Integer = 150) As Button
        Dim b As Button = CrearBoton(texto, Color.White, ancho)
        b.ForeColor = Azul
        b.FlatAppearance.BorderSize = 1
        b.FlatAppearance.BorderColor = Azul
        b.FlatAppearance.MouseOverBackColor = AzulClaro
        Return b
    End Function

    Public Function CrearEtiqueta(contenido As String, Optional tamano As Single = 9.5F,
                                 Optional estilo As FontStyle = FontStyle.Regular) As Label
        Dim l As New Label()
        l.Text = contenido
        l.AutoSize = True
        l.Font = Fuente(tamano, estilo)
        l.ForeColor = Texto
        Return l
    End Function

    ''' <summary>Aplica el estilo institucional a una cuadrícula de datos.</summary>
    Public Sub EstilizarGrid(g As DataGridView)
        g.BackgroundColor = Color.White
        g.BorderStyle = BorderStyle.None
        g.CellBorderStyle = DataGridViewCellBorderStyle.SingleHorizontal
        g.GridColor = Borde
        g.EnableHeadersVisualStyles = False
        g.ColumnHeadersBorderStyle = DataGridViewHeaderBorderStyle.None
        g.ColumnHeadersDefaultCellStyle.BackColor = Azul
        g.ColumnHeadersDefaultCellStyle.ForeColor = Color.White
        g.ColumnHeadersDefaultCellStyle.SelectionBackColor = Azul
        g.ColumnHeadersDefaultCellStyle.Font = Fuente(9.0F, FontStyle.Bold)
        g.ColumnHeadersDefaultCellStyle.Padding = New Padding(4, 0, 4, 0)
        g.ColumnHeadersDefaultCellStyle.WrapMode = DataGridViewTriState.True
        g.ColumnHeadersHeightSizeMode = DataGridViewColumnHeadersHeightSizeMode.DisableResizing
        g.ColumnHeadersHeight = 40
        g.DefaultCellStyle.Font = Fuente(9.0F)
        g.DefaultCellStyle.ForeColor = Texto
        g.DefaultCellStyle.SelectionBackColor = VerdeClaro
        g.DefaultCellStyle.SelectionForeColor = Texto
        g.DefaultCellStyle.Padding = New Padding(4, 0, 4, 0)
        g.AlternatingRowsDefaultCellStyle.BackColor = AzulClaro
        g.RowTemplate.Height = 28
        g.RowHeadersVisible = False
        g.AllowUserToAddRows = False
        g.AllowUserToDeleteRows = False
        g.AllowUserToResizeRows = False
        g.ReadOnly = True
        g.MultiSelect = False
        g.SelectionMode = DataGridViewSelectionMode.FullRowSelect
        g.AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill
        g.Dock = DockStyle.Fill
        ' Doble búfer para evitar parpadeo al desplazarse
        Dim pi As PropertyInfo = GetType(DataGridView).GetProperty("DoubleBuffered",
                                    BindingFlags.Instance Or BindingFlags.NonPublic)
        If pi IsNot Nothing Then pi.SetValue(g, True, Nothing)
    End Sub

    ''' <summary>Da formato a las columnas según su nombre (moneda, fecha, porcentaje).</summary>
    Public Sub FormatearColumna(g As DataGridView, nombre As String, formato As String,
                                Optional alineacion As DataGridViewContentAlignment = DataGridViewContentAlignment.MiddleRight,
                                Optional peso As Single = 100.0F)
        If Not g.Columns.Contains(nombre) Then Return
        Dim c As DataGridViewColumn = g.Columns(nombre)
        If formato <> "" Then c.DefaultCellStyle.Format = formato
        c.DefaultCellStyle.FormatProvider = Cultura
        c.DefaultCellStyle.Alignment = alineacion
        c.HeaderCell.Style.Alignment = DataGridViewContentAlignment.MiddleCenter
        c.FillWeight = peso
    End Sub

    ''' <summary>Dibuja una barra de avance (verde) en una columna de porcentaje 0..1.</summary>
    Public Sub AgregarBarraAvance(g As DataGridView, nombreColumna As String)
        AddHandler g.CellPainting,
            Sub(sender As Object, e As DataGridViewCellPaintingEventArgs)
                If e.RowIndex < 0 OrElse e.ColumnIndex < 0 Then Return
                If g.Columns(e.ColumnIndex).Name <> nombreColumna Then Return
                Dim seleccionada As Boolean = (e.State And DataGridViewElementStates.Selected) <> 0
                e.PaintBackground(e.CellBounds, seleccionada)
                Dim v As Double = 0
                If e.Value IsNot Nothing AndAlso Not Convert.IsDBNull(e.Value) Then v = Convert.ToDouble(e.Value)
                v = Math.Max(0, Math.Min(1, v))
                Dim r As New Rectangle(e.CellBounds.X + 6, e.CellBounds.Y + 6,
                                       e.CellBounds.Width - 12, e.CellBounds.Height - 12)
                Using fondoBarra As New SolidBrush(Color.FromArgb(222, 228, 234))
                    e.Graphics.FillRectangle(fondoBarra, r)
                End Using
                Dim ancho As Integer = CInt(Math.Round(r.Width * v))
                If ancho > 0 Then
                    Using b As New SolidBrush(Verde)
                        e.Graphics.FillRectangle(b, New Rectangle(r.X, r.Y, ancho, r.Height))
                    End Using
                End If
                TextRenderer.DrawText(e.Graphics, v.ToString("P0", Cultura), FuenteBarra, r,
                                      Texto, TextFormatFlags.HorizontalCenter Or TextFormatFlags.VerticalCenter)
                e.Handled = True
            End Sub
    End Sub

    ''' <summary>Tarjeta de indicador (KPI). Devuelve la etiqueta del valor para actualizarla.</summary>
    Public Function CrearTarjeta(titulo As String, colorBarra As Color, ByRef etiquetaValor As Label) As Panel
        Dim p As New Panel()
        p.BackColor = Color.White
        p.Dock = DockStyle.Fill
        p.Margin = New Padding(0, 0, 12, 0)
        p.Padding = New Padding(16, 10, 10, 8)
        AddHandler p.Paint,
            Sub(sender As Object, e As PaintEventArgs)
                Using b As New SolidBrush(colorBarra)
                    e.Graphics.FillRectangle(b, 0, 0, 5, p.Height)
                End Using
                Using pen As New Pen(Borde)
                    e.Graphics.DrawRectangle(pen, 0, 0, p.Width - 1, p.Height - 1)
                End Using
            End Sub

        Dim valor As New Label()
        valor.Dock = DockStyle.Fill
        valor.Font = Fuente(17.0F, FontStyle.Bold)
        valor.ForeColor = Azul
        valor.TextAlign = ContentAlignment.MiddleLeft
        valor.Text = "-"
        valor.AutoEllipsis = True

        Dim tit As New Label()
        tit.Dock = DockStyle.Top
        tit.Height = 20
        tit.Font = Fuente(9.0F, FontStyle.Bold)
        tit.ForeColor = TextoSuave
        tit.Text = titulo.ToUpper(Cultura)

        p.Controls.Add(valor)
        p.Controls.Add(tit)
        etiquetaValor = valor
        Return p
    End Function

    ' --- Exportación a CSV (se abre directo en Excel) -------------------------
    Public Function GridACsv(g As DataGridView) As String
        Dim sb As New StringBuilder()
        Dim cols As New System.Collections.Generic.List(Of DataGridViewColumn)
        For Each c As DataGridViewColumn In g.Columns
            If c.Visible Then cols.Add(c)
        Next
        cols.Sort(Function(a, b) a.DisplayIndex.CompareTo(b.DisplayIndex))

        Dim encabezados As New System.Collections.Generic.List(Of String)
        For Each c As DataGridViewColumn In cols
            encabezados.Add(CampoCsv(c.HeaderText))
        Next
        sb.AppendLine(String.Join(",", encabezados))

        For Each fila As DataGridViewRow In g.Rows
            Dim valores As New System.Collections.Generic.List(Of String)
            For Each c As DataGridViewColumn In cols
                Dim v As Object = fila.Cells(c.Index).Value
                Dim txt As String
                If v Is Nothing OrElse Convert.IsDBNull(v) Then
                    txt = ""
                ElseIf TypeOf v Is Date Then
                    txt = CDate(v).ToString("dd/MM/yyyy")
                ElseIf TypeOf v Is Decimal OrElse TypeOf v Is Double Then
                    txt = Convert.ToDecimal(v).ToString("0.00", CultureInfo.InvariantCulture)
                Else
                    txt = Convert.ToString(v, CultureInfo.InvariantCulture)
                End If
                valores.Add(CampoCsv(txt))
            Next
            sb.AppendLine(String.Join(",", valores))
        Next
        Return sb.ToString()
    End Function

    Public Function CampoCsv(valor As String) As String
        If valor Is Nothing Then Return ""
        If valor.IndexOfAny(New Char() {","c, """"c, ControlChars.Cr, ControlChars.Lf}) >= 0 Then
            Return """" & valor.Replace("""", """""") & """"
        End If
        Return valor
    End Function

    ''' <summary>Pide ruta al usuario y guarda el texto CSV en UTF-8 (con BOM para Excel).</summary>
    Public Function GuardarCsv(propietario As IWin32Window, nombreSugerido As String, contenido As String) As Boolean
        Using dlg As New SaveFileDialog()
            dlg.Filter = "Archivo CSV (*.csv)|*.csv"
            dlg.FileName = nombreSugerido
            If dlg.ShowDialog(propietario) <> DialogResult.OK Then Return False
            File.WriteAllText(dlg.FileName, contenido, New UTF8Encoding(True))
            MessageBox.Show(propietario, "Archivo exportado:" & Environment.NewLine & dlg.FileName,
                            "Exportar", MessageBoxButtons.OK, MessageBoxIcon.Information)
            Return True
        End Using
    End Function

End Module
