' ============================================================================
'  LectorExcel.vb : lee archivos .xlsx sin necesitar Excel instalado
'  (un .xlsx es un ZIP con XML dentro; aquí se lee la primera hoja).
' ============================================================================
Imports System
Imports System.Collections.Generic
Imports System.Globalization
Imports System.IO
Imports System.IO.Compression
Imports System.Linq
Imports System.Text
Imports System.Xml

Public Class ResultadoLectura
    Public Property Prestamos As New List(Of Prestamo)
    Public Property Errores As New List(Of String)
    Public Property FilasLeidas As Integer
End Class

Public Module LectorExcel

    Private Const NsMain As String = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    Private Const NsRel As String = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    Private Const NsPkg As String = "http://schemas.openxmlformats.org/package/2006/relationships"

    ' Columnas requeridas y nombres alternativos aceptados en el encabezado.
    Private ReadOnly Columnas As New Dictionary(Of String, String()) From {
        {"NUM_SOCIO", New String() {"NUM_SOCIO", "NO_SOCIO", "NUMERO_SOCIO", "NUM_DE_SOCIO", "ID_SOCIO"}},
        {"SOCIO", New String() {"SOCIO", "NOMBRE", "NOMBRE_SOCIO"}},
        {"EMPRESA", New String() {"EMPRESA"}},
        {"FECHA_OTORGAMIENTO", New String() {"FECHA_OTORGAMIENTO", "FECHA", "FECHA_DE_OTORGAMIENTO"}},
        {"PLAZO", New String() {"PLAZO"}},
        {"PLAN_PAGOS", New String() {"PLAN_PAGOS", "PLAN_DE_PAGOS", "PERIODICIDAD"}},
        {"MONTO_OTORGADO", New String() {"MONTO_OTORGADO", "MONTO"}},
        {"PAGOS_PEND", New String() {"PAGOS_PEND", "PAGOS_PENDIENTES"}},
        {"SALDO_PENDIENTE", New String() {"SALDO_PENDIENTE", "SALDO"}}
    }

    ''' <summary>Lee el Excel de préstamos y valida cada fila.</summary>
    Public Function LeerPrestamos(ruta As String) As ResultadoLectura
        Dim res As New ResultadoLectura()
        Dim filas As List(Of String()) = LeerPrimeraHoja(ruta)

        ' Buscar la fila de encabezados (la primera que contenga SOCIO)
        Dim filaEnc As Integer = -1
        For i As Integer = 0 To Math.Min(filas.Count, 20) - 1
            If filas(i).Any(Function(v) Normalizar(v) = "SOCIO" OrElse Normalizar(v) = "NUM_SOCIO") Then
                filaEnc = i
                Exit For
            End If
        Next
        If filaEnc < 0 Then
            res.Errores.Add("No se encontró la fila de encabezados (se esperaba una columna SOCIO).")
            Return res
        End If

        ' Ubicar cada columna requerida
        Dim enc As String() = filas(filaEnc).Select(Function(v) Normalizar(v)).ToArray()
        Dim idx As New Dictionary(Of String, Integer)
        For Each par As KeyValuePair(Of String, String()) In Columnas
            Dim pos As Integer = -1
            For Each alias_ As String In par.Value
                pos = Array.IndexOf(enc, alias_)
                If pos >= 0 Then Exit For
            Next
            If pos < 0 Then
                res.Errores.Add("Falta la columna " & par.Key & " en el archivo.")
            Else
                idx(par.Key) = pos
            End If
        Next
        If res.Errores.Count > 0 Then Return res

        For i As Integer = filaEnc + 1 To filas.Count - 1
            Dim f As String() = filas(i)
            Dim numFila As Integer = i + 1
            Dim celda As Func(Of String, String) = Function(col As String) As String
                                                       Dim ix As Integer = idx(col)
                                                       If ix < f.Length AndAlso f(ix) IsNot Nothing Then Return f(ix).Trim()
                                                       Return ""
                                                   End Function

            If f.All(Function(v) String.IsNullOrWhiteSpace(v)) Then Continue For
            res.FilasLeidas += 1

            Dim errs As New List(Of String)
            Dim p As New Prestamo()
            p.NumSocio = QuitarDecimalCero(celda("NUM_SOCIO"))
            p.Socio = celda("SOCIO")
            p.Empresa = celda("EMPRESA")
            p.PlanPagos = celda("PLAN_PAGOS").ToUpperInvariant()

            If p.NumSocio = "" Then errs.Add("número de socio vacío")
            If p.Socio = "" Then errs.Add("nombre de socio vacío")

            Dim fecha As Date
            If Not ConvertirFecha(celda("FECHA_OTORGAMIENTO"), fecha) Then errs.Add("fecha de otorgamiento inválida")
            p.FechaOtorgamiento = fecha

            Dim plazo, pend As Integer
            If Not ConvertirEntero(celda("PLAZO"), plazo) Then errs.Add("plazo inválido")
            If Not ConvertirEntero(celda("PAGOS_PEND"), pend) Then errs.Add("pagos pendientes inválidos")
            p.Plazo = plazo
            p.PagosPendientes = pend

            Dim monto, saldo As Decimal
            If Not ConvertirDecimal(celda("MONTO_OTORGADO"), monto) Then errs.Add("monto otorgado inválido")
            If Not ConvertirDecimal(celda("SALDO_PENDIENTE"), saldo) Then errs.Add("saldo pendiente inválido")
            p.MontoOtorgado = monto
            p.SaldoPendiente = saldo

            If errs.Count = 0 Then
                If pend > plazo Then errs.Add("pagos pendientes mayor que el plazo")
                If monto <= 0D Then errs.Add("monto otorgado debe ser mayor que cero")
                If saldo < 0D Then errs.Add("saldo pendiente negativo")
                ' Nota: el saldo puede ser mayor que el monto porque incluye intereses.
            End If

            If errs.Count > 0 Then
                res.Errores.Add("Fila " & numFila & " (" & If(p.Socio = "", "sin nombre", p.Socio) & "): " &
                                String.Join(", ", errs))
            Else
                res.Prestamos.Add(p)
            End If
        Next
        Return res
    End Function

    ' ---- Lectura del XML de la hoja ------------------------------------------
    ''' <summary>Devuelve todas las filas de la primera hoja como texto.</summary>
    Public Function LeerPrimeraHoja(ruta As String) As List(Of String())
        Using fs As New FileStream(ruta, FileMode.Open, FileAccess.Read, FileShare.ReadWrite)
            Using zip As New ZipArchive(fs, ZipArchiveMode.Read)
                Dim compartidas As List(Of String) = LeerCadenasCompartidas(zip)
                Dim estilosFecha As HashSet(Of Integer) = LeerEstilosFecha(zip)
                Dim rutaHoja As String = RutaPrimeraHoja(zip)

                Dim doc As XmlDocument = CargarXml(zip, rutaHoja)
                If doc Is Nothing Then Throw New InvalidDataException("El archivo no contiene hojas de cálculo.")
                Dim ns As New XmlNamespaceManager(doc.NameTable)
                ns.AddNamespace("m", NsMain)

                Dim filas As New List(Of String())
                For Each row As XmlElement In doc.SelectNodes("//m:sheetData/m:row", ns)
                    Dim valores As New SortedDictionary(Of Integer, String)
                    Dim siguienteCol As Integer = 0
                    For Each c As XmlElement In row.SelectNodes("m:c", ns)
                        Dim col As Integer = If(c.HasAttribute("r"), IndiceColumna(c.GetAttribute("r")), siguienteCol)
                        siguienteCol = col + 1
                        valores(col) = ValorCelda(c, ns, compartidas, estilosFecha)
                    Next
                    Dim n As Integer = If(valores.Count = 0, 0, valores.Keys.Max() + 1)
                    Dim arr(n - 1) As String
                    For Each kv As KeyValuePair(Of Integer, String) In valores
                        arr(kv.Key) = kv.Value
                    Next
                    filas.Add(arr)
                Next
                Return filas
            End Using
        End Using
    End Function

    Private Function ValorCelda(c As XmlElement, ns As XmlNamespaceManager, compartidas As List(Of String),
                                estilosFecha As HashSet(Of Integer)) As String
        Dim tipo As String = c.GetAttribute("t")
        Dim vNodo As XmlNode = c.SelectSingleNode("m:v", ns)
        Dim v As String = If(vNodo Is Nothing, "", vNodo.InnerText)
        Select Case tipo
            Case "s"
                Dim i As Integer
                If Integer.TryParse(v, i) AndAlso i >= 0 AndAlso i < compartidas.Count Then Return compartidas(i)
                Return ""
            Case "inlineStr"
                Dim sb As New StringBuilder()
                For Each t As XmlNode In c.SelectNodes(".//m:t", ns)
                    sb.Append(t.InnerText)
                Next
                Return sb.ToString()
            Case "str", "b", "e"
                Return v
            Case Else
                ' Número: si el estilo es de fecha, se convierte a fecha ISO
                Dim s As Integer
                If c.HasAttribute("s") AndAlso Integer.TryParse(c.GetAttribute("s"), s) AndAlso estilosFecha.Contains(s) Then
                    Dim d As Double
                    If Double.TryParse(v, NumberStyles.Float, CultureInfo.InvariantCulture, d) Then
                        Return DateTime.FromOADate(d).ToString("yyyy-MM-dd")
                    End If
                End If
                Return v
        End Select
    End Function

    Private Function LeerCadenasCompartidas(zip As ZipArchive) As List(Of String)
        Dim lista As New List(Of String)
        Dim doc As XmlDocument = CargarXml(zip, "xl/sharedStrings.xml")
        If doc Is Nothing Then Return lista
        Dim ns As New XmlNamespaceManager(doc.NameTable)
        ns.AddNamespace("m", NsMain)
        For Each si As XmlNode In doc.SelectNodes("//m:si", ns)
            Dim sb As New StringBuilder()
            For Each t As XmlNode In si.SelectNodes(".//m:t", ns)
                ' Se omite el texto fonético (rPh)
                If t.ParentNode IsNot Nothing AndAlso t.ParentNode.LocalName = "rPh" Then Continue For
                sb.Append(t.InnerText)
            Next
            lista.Add(sb.ToString())
        Next
        Return lista
    End Function

    ''' <summary>Índices de estilo (cellXfs) cuyo formato numérico es de fecha.</summary>
    Private Function LeerEstilosFecha(zip As ZipArchive) As HashSet(Of Integer)
        Dim res As New HashSet(Of Integer)
        Dim doc As XmlDocument = CargarXml(zip, "xl/styles.xml")
        If doc Is Nothing Then Return res
        Dim ns As New XmlNamespaceManager(doc.NameTable)
        ns.AddNamespace("m", NsMain)

        Dim formatosFecha As New HashSet(Of Integer)(New Integer() {14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47})
        For Each nf As XmlElement In doc.SelectNodes("//m:numFmts/m:numFmt", ns)
            Dim codigo As String = System.Text.RegularExpressions.Regex.Replace(nf.GetAttribute("formatCode"), "\[[^\]]*\]|""[^""]*""", "").ToLowerInvariant()
            If codigo.IndexOfAny(New Char() {"d"c, "m"c, "y"c}) >= 0 AndAlso codigo.IndexOf("0") < 0 Then
                formatosFecha.Add(Integer.Parse(nf.GetAttribute("numFmtId"), CultureInfo.InvariantCulture))
            End If
        Next

        Dim i As Integer = 0
        For Each xf As XmlElement In doc.SelectNodes("//m:cellXfs/m:xf", ns)
            Dim id As Integer
            If Integer.TryParse(xf.GetAttribute("numFmtId"), id) AndAlso formatosFecha.Contains(id) Then res.Add(i)
            i += 1
        Next
        Return res
    End Function

    Private Function RutaPrimeraHoja(zip As ZipArchive) As String
        Dim wb As XmlDocument = CargarXml(zip, "xl/workbook.xml")
        Dim rels As XmlDocument = CargarXml(zip, "xl/_rels/workbook.xml.rels")
        If wb Is Nothing OrElse rels Is Nothing Then Return "xl/worksheets/sheet1.xml"

        Dim ns As New XmlNamespaceManager(wb.NameTable)
        ns.AddNamespace("m", NsMain)
        Dim hoja As XmlElement = DirectCast(wb.SelectSingleNode("//m:sheets/m:sheet", ns), XmlElement)
        If hoja Is Nothing Then Return "xl/worksheets/sheet1.xml"
        Dim rid As String = hoja.GetAttribute("id", NsRel)

        Dim nsr As New XmlNamespaceManager(rels.NameTable)
        nsr.AddNamespace("p", NsPkg)
        For Each r As XmlElement In rels.SelectNodes("//p:Relationship", nsr)
            If r.GetAttribute("Id") = rid Then
                Dim destino As String = r.GetAttribute("Target").Replace("\", "/")
                If destino.StartsWith("/") Then Return destino.TrimStart("/"c)
                Return "xl/" & destino
            End If
        Next
        Return "xl/worksheets/sheet1.xml"
    End Function

    Private Function CargarXml(zip As ZipArchive, nombre As String) As XmlDocument
        Dim entrada As ZipArchiveEntry = zip.Entries.FirstOrDefault(
            Function(e) String.Equals(e.FullName, nombre, StringComparison.OrdinalIgnoreCase))
        If entrada Is Nothing Then Return Nothing
        Dim doc As New XmlDocument()
        doc.XmlResolver = Nothing
        Using s As Stream = entrada.Open()
            doc.Load(s)
        End Using
        Return doc
    End Function

    ''' <summary>"C12" → 2 (índice base 0 de la columna).</summary>
    Private Function IndiceColumna(referencia As String) As Integer
        Dim n As Integer = 0
        For Each ch As Char In referencia.ToUpperInvariant()
            If ch < "A"c OrElse ch > "Z"c Then Exit For
            n = n * 26 + (AscW(ch) - AscW("A"c) + 1)
        Next
        Return n - 1
    End Function

    ' ---- Conversión de valores ---------------------------------------------
    ''' <summary>Mayúsculas, sin acentos, espacios → guion bajo.</summary>
    Public Function Normalizar(texto As String) As String
        If texto Is Nothing Then Return ""
        Dim d As String = texto.Trim().ToUpperInvariant().Normalize(NormalizationForm.FormD)
        Dim sb As New StringBuilder()
        For Each ch As Char In d
            If CharUnicodeInfo.GetUnicodeCategory(ch) = UnicodeCategory.NonSpacingMark Then Continue For
            If ch = " "c OrElse ch = "-"c OrElse ch = "."c Then sb.Append("_"c) Else sb.Append(ch)
        Next
        Return sb.ToString()
    End Function

    Private Function QuitarDecimalCero(v As String) As String
        If v.EndsWith(".0") Then Return v.Substring(0, v.Length - 2)
        Return v
    End Function

    Private Function LimpiarNumero(v As String) As String
        Return v.Replace("$", "").Replace(",", "").Replace(" ", "").Trim()
    End Function

    Public Function ConvertirDecimal(v As String, ByRef resultado As Decimal) As Boolean
        If Not Decimal.TryParse(LimpiarNumero(v), NumberStyles.Float, CultureInfo.InvariantCulture, resultado) Then Return False
        resultado = Math.Round(resultado, 2)
        Return True
    End Function

    Public Function ConvertirEntero(v As String, ByRef resultado As Integer) As Boolean
        Dim d As Decimal
        If Not ConvertirDecimal(v, d) Then Return False
        If d <> Math.Truncate(d) OrElse d < 0 Then Return False
        resultado = CInt(d)
        Return True
    End Function

    Public Function ConvertirFecha(v As String, ByRef resultado As Date) As Boolean
        Dim formatos As String() = {"yyyy-MM-dd", "yyyy-MM-dd HH:mm:ss", "yyyy-MM-ddTHH:mm:ss", "dd/MM/yyyy",
                                    "d/M/yyyy", "dd-MM-yyyy", "dd/MM/yy", "yyyy/MM/dd"}
        If DateTime.TryParseExact(v, formatos, CultureInfo.InvariantCulture, DateTimeStyles.None, resultado) Then
            Return True
        End If
        ' Número serial de Excel (por si la celda no tenía formato de fecha)
        Dim serial As Double
        If Double.TryParse(v, NumberStyles.Float, CultureInfo.InvariantCulture, serial) AndAlso
           serial > 20000 AndAlso serial < 80000 Then
            resultado = DateTime.FromOADate(serial).Date
            Return True
        End If
        Return False
    End Function

End Module
