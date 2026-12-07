import { Request, Response } from 'express';
import pool from '../config/db';
import { ConfiguracionModel } from '../models/ConfiguracionModel';

export class ReportesController {
  static async getDashboardMetrics(req: Request, res: Response) {
    try {
      const tasa = await ConfiguracionModel.getTasaComision();

      // Inspeccionar columnas reales de ofertas para evitar ER_BAD_FIELD_ERROR
      const [cols]: any = await pool.query("DESCRIBE ofertas;");
      const colNames: string[] = cols.map((c: any) => c.Field);

      let montoCol = "precio_ofertado";
      if (colNames.includes("monto")) montoCol = "monto";
      else if (colNames.includes("monto_ofertado")) montoCol = "monto_ofertado";
      else if (colNames.includes("precio")) montoCol = "precio";
      else if (colNames.includes("tarifa")) montoCol = "tarifa";

      // 1. Usuarios reales (excluyendo admin)
      const [usuariosRows]: any = await pool.query("SELECT COUNT(*) AS total FROM usuarios WHERE rol != 'ADMIN' AND rol != 'ADMINISTRADOR'");
      const totalUsuarios = Number(usuariosRows[0]?.total || 0);

      // 2. Solicitudes vinculadas o finalizadas
      const [vinculacionesRows]: any = await pool.query("SELECT COUNT(*) AS total FROM solicitudes WHERE estado_solicitud IN ('VINCULADA', 'FINALIZADA')");
      const totalVinculaciones = Number(vinculacionesRows[0]?.total || 0);

      // 3. Comisiones generadas (priorizando comisión real registrada en vinculaciones)
      const [ingresosRows]: any = await pool.query(`
        SELECT COALESCE(SUM(COALESCE(v.comision_aplicada, o.${montoCol} * ${tasa / 100})), 0) AS total 
        FROM ofertas o
        LEFT JOIN vinculaciones v ON o.id_solicitud = v.id_solicitud AND o.id_prestador = v.id_prestador
        WHERE o.estado_oferta = 'ACEPTADA'
      `);
      const totalIngresos = parseFloat(Number(ingresosRows[0]?.total || 0).toFixed(2));

      // 4. Demanda por macrodistrito
      const [macroRows]: any = await pool.query(`
        SELECT COALESCE(macrodistrito, 'Cochabamba Cercado') AS macrodistrito, COUNT(*) AS cantidad 
        FROM solicitudes 
        GROUP BY macrodistrito
      `);

      // Inspeccionar columnas reales de solicitudes
      const [colsSol]: any = await pool.query("DESCRIBE solicitudes;");
      const solColNames: string[] = colsSol.map((c: any) => c.Field);

      let fechaCol = "fecha_solicitud";
      if (solColNames.includes("fecha_solicitud")) fechaCol = "fecha_solicitud";
      else if (solColNames.includes("fecha_creacion")) fechaCol = "fecha_creacion";
      else if (solColNames.includes("created_at")) fechaCol = "created_at";
      else if (solColNames.includes("fecha")) fechaCol = "fecha";

      // 5. Historial de transacciones (Últimas 100 ordenadas por fecha real de vinculación)
      const [txRows]: any = await pool.query(`
        SELECT s.id_solicitud AS id,
               COALESCE(v.fecha_vinculacion, o.fecha_oferta, s.${fechaCol}) AS fecha,
               CONCAT(u.nombres, ' ', u.apellidos) AS prestador,
               pr.especialidad AS prestador_especialidad,
               COALESCE(v.valor_acordado, o.${montoCol}) AS monto,
               COALESCE(v.comision_aplicada, o.${montoCol} * ${tasa / 100}) AS comision
        FROM ofertas o
        JOIN solicitudes s ON o.id_solicitud = s.id_solicitud
        JOIN prestadores pr ON o.id_prestador = pr.id_prestador
        JOIN usuarios u ON pr.id_usuario = u.id_usuario
        LEFT JOIN vinculaciones v ON o.id_solicitud = v.id_solicitud AND o.id_prestador = v.id_prestador
        WHERE o.estado_oferta = 'ACEPTADA'
        ORDER BY COALESCE(v.fecha_vinculacion, o.fecha_oferta, s.${fechaCol}) DESC LIMIT 100
      `);

      // 6. Ingresos diarios para el gráfico
      const [diariosRows]: any = await pool.query(`
        SELECT DATE(COALESCE(v.fecha_vinculacion, o.fecha_oferta, s.${fechaCol})) AS fecha,
               SUM(COALESCE(v.comision_aplicada, o.${montoCol} * ${tasa / 100})) AS total_comision,
               COUNT(*) AS total_vinculaciones
        FROM ofertas o
        JOIN solicitudes s ON o.id_solicitud = s.id_solicitud
        LEFT JOIN vinculaciones v ON o.id_solicitud = v.id_solicitud AND o.id_prestador = v.id_prestador
        WHERE o.estado_oferta = 'ACEPTADA'
        GROUP BY DATE(COALESCE(v.fecha_vinculacion, o.fecha_oferta, s.${fechaCol}))
        ORDER BY fecha DESC
        LIMIT 10
      `);

      const payload = {
        usuariosTotales: totalUsuarios,
        serviciosVinculados: totalVinculaciones,
        ingresosTotales: totalIngresos,
        tasaComision: tasa,
        macrodistritos: macroRows.length > 0 ? macroRows : [{ macrodistrito: 'Cercado', cantidad: totalVinculaciones || 1 }],
        transacciones: txRows,
        ingresosDiarios: diariosRows
      };

      return res.json({ success: true, ...payload });
    } catch (error: any) {
      console.error(">>> [ERROR CRITICO DB] En getReportesDashboard:", error);
      return res.status(500).json({ success: false, error: error.message });
    }
  }
}
