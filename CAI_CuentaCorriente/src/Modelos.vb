' ============================================================================
'  Modelos.vb : entidades del sistema (Préstamo, Carga, Usuario)
' ============================================================================
Imports System
Imports System.Collections.Generic

''' <summary>Un préstamo tal como viene en el Excel "prestamos_actuales".</summary>
Public Class Prestamo
    Public Property NumSocio As String
    Public Property Socio As String
    Public Property Empresa As String
    Public Property FechaOtorgamiento As Date
    Public Property Plazo As Integer
    Public Property PlanPagos As String
    Public Property MontoOtorgado As Decimal
    Public Property PagosPendientes As Integer
    Public Property SaldoPendiente As Decimal

    ' ---- Valores calculados (no se guardan) ------------------------------
    Public Function PagosRealizados() As Integer
        Return Math.Max(0, Plazo - PagosPendientes)
    End Function

    ''' <summary>Avance del préstamo por pagos realizados (0 a 1).
    ''' El saldo pendiente del Excel incluye intereses (puede ser mayor que el
    ''' monto otorgado), por eso el avance se mide por número de pagos.</summary>
    Public Function Avance() As Double
        If Plazo <= 0 Then Return 0
        Return PagosRealizados() / CDbl(Plazo)
    End Function

    ''' <summary>Saldo pendiente (con intereses) dividido entre los pagos que faltan.</summary>
    Public Function AbonoPromedioRestante() As Decimal
        If PagosPendientes <= 0 Then Return 0D
        Return Math.Round(SaldoPendiente / PagosPendientes, 2)
    End Function

    ''' <summary>Fecha estimada del pago número k según el plan de pagos.</summary>
    Public Function FechaPago(k As Integer) As Date
        Select Case PlanNormalizado()
            Case "SEMANAL" : Return FechaOtorgamiento.AddDays(7 * k)
            Case "CATORCENAL" : Return FechaOtorgamiento.AddDays(14 * k)
            Case "QUINCENAL" : Return FechaOtorgamiento.AddMonths(k \ 2).AddDays(If(k Mod 2 = 1, 15, 0))
            Case "BIMESTRAL" : Return FechaOtorgamiento.AddMonths(2 * k)
            Case Else : Return FechaOtorgamiento.AddMonths(k)   ' MENSUAL y otros
        End Select
    End Function

    Public Function PlanNormalizado() As String
        If PlanPagos Is Nothing Then Return ""
        Return PlanPagos.Trim().ToUpperInvariant()
    End Function

    ''' <summary>Pagos que, según el calendario, ya debieron cubrirse a la fecha de corte.</summary>
    Public Function PagosEsperados(fechaCorte As Date) As Integer
        Dim n As Integer = 0
        For k As Integer = 1 To Plazo
            If FechaPago(k) <= fechaCorte Then n += 1 Else Exit For
        Next
        Return n
    End Function

    ''' <summary>Pagos de diferencia entre lo esperado y lo realizado (estimación).</summary>
    Public Function AtrasoEstimado(fechaCorte As Date) As Integer
        Return Math.Max(0, PagosEsperados(fechaCorte) - PagosRealizados())
    End Function

    Public Function ProximoPagoEstimado() As Date?
        If PagosPendientes <= 0 Then Return Nothing
        Return FechaPago(PagosRealizados() + 1)
    End Function

    Public Function Estatus(fechaCorte As Date) As String
        If SaldoPendiente <= 0D OrElse PagosPendientes <= 0 Then Return EstatusPrestamo.Liquidado
        If AtrasoEstimado(fechaCorte) >= EstatusPrestamo.ToleranciaAtraso Then Return EstatusPrestamo.Atraso
        If PagosPendientes <= 3 Then Return EstatusPrestamo.PorLiquidar
        Return EstatusPrestamo.Vigente
    End Function
End Class

Public Module Cartera
    ''' <summary>Pagos realizados / pagos totales de un grupo de préstamos (0 a 1).</summary>
    Public Function AvancePagos(lista As IEnumerable(Of Prestamo)) As Double
        Dim total As Integer = 0
        Dim hechos As Integer = 0
        For Each p As Prestamo In lista
            total += p.Plazo
            hechos += p.PagosRealizados()
        Next
        If total = 0 Then Return 0
        Return hechos / CDbl(total)
    End Function
End Module

Public Module EstatusPrestamo
    Public Const Vigente As String = "Vigente"
    Public Const PorLiquidar As String = "Por liquidar"
    Public Const Atraso As String = "Atraso estimado"
    Public Const Liquidado As String = "Liquidado"
    ''' <summary>Pagos de diferencia a partir de los cuales se marca atraso.</summary>
    Public Const ToleranciaAtraso As Integer = 2
End Module

''' <summary>Información completa de una carga de Excel.</summary>
Public Class CargaPrestamos
    Public Property FechaCarga As Date
    ''' <summary>Fecha a la que corresponde la información del Excel (corte).</summary>
    Public Property FechaCorte As Date
    Public Property Usuario As String
    Public Property Archivo As String
    Public Property Prestamos As New List(Of Prestamo)
End Class

''' <summary>Usuario del sistema. La contraseña nunca se guarda: sólo su hash PBKDF2.</summary>
Public Class Usuario
    Public Property Nombre As String
    Public Property NombreCompleto As String
    Public Property Rol As String
    Public Property Salt As String
    Public Property Hash As String
    Public Property Activo As Boolean = True
    Public Property DebeCambiarClave As Boolean
    Public Property IntentosFallidos As Integer
    Public Property BloqueadoHasta As Date
    Public Property UltimoAcceso As Date

    Public Function EsAdministrador() As Boolean
        Return String.Equals(Rol, Roles.Administrador, StringComparison.OrdinalIgnoreCase)
    End Function
End Class

Public Module Roles
    Public Const Administrador As String = "Administrador"
    Public Const Consulta As String = "Consulta"
End Module

Public Module Sesion
    Public UsuarioActual As Usuario
End Module
